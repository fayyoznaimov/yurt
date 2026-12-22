  /* ====================================================================
     ОФОРМЛЕНИЕ ЗАКАЗА — #/checkout. Есть content.order_endpoint → POST на сервер (order_api.py),
     иначе (или если сервер не ответил) — готовый текст заказа в Telegram (только настоящий контакт, не заглушка).
     Нет ни сервера, ни контакта — «Приём заказов скоро откроется», отправка неактивна: имя и телефон никуда не уходят.
     В заказе только код, бренд, название, размер, количество и цена в сумах.
     ==================================================================== */
  var CUST_KEY = "shop.customer.v1";
  var co = { busy: false, result: null, error: "", fallback: null, coid: "", coidSig: "" };
  // случайный id: crypto.randomUUID (https/localhost), иначе 32 hex из getRandomValues
  function randomId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* небезопасный контекст */ }
    var a = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else for (var i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }
  // анонимный id браузера для order_api.py (cid): только в заказе, никаких других запросов
  function browserId() {
    var v = lsGet("shop.cid.v1");
    if (!/^[A-Za-z0-9-]{20,40}$/.test(v || "")) { v = randomId(); lsSet("shop.cid.v1", v); }
    return v;
  }
  function orderEndpoint() {
    var u = str(CONTENT.order_endpoint);
    if (/^https:\/\/[^\s]+$/i.test(u)) return u;
    // для проверки на своём компьютере: страница и приёмник оба на localhost по http
    if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(u) && /^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return u;
    return "";
  }
  // куда уходит готовый текст заказа без сервера (или если сервер не ответил); заглушка — не контакт
  function ordersTelegram() {
    return realContact(tgUrl(CONTENT.orders_telegram_username)) || contactBase();
  }
  // заказы принимаются, если есть сервер заказов или настоящий контакт. Нет ни того ни другого — оформление показывает
  // «Приём заказов скоро откроется», кнопка отправки неактивна: имя и телефон никуда не уходят (ни запросом, ни ссылкой)
  function ordersOpen() { return !!orderEndpoint() || !!ordersTelegram(); }
  function readCustomer() { try { var c = JSON.parse(localStorage.getItem(CUST_KEY) || "{}"); return c && typeof c === "object" ? c : {}; } catch (e) { return {}; } }
  function saveCustomer(c) { try { localStorage.setItem(CUST_KEY, JSON.stringify({ name: c.name, phone: c.phone, telegram: c.telegram, city: c.city })); } catch (e) { /* не страшно */ } }
  function normTg(v) {
    return str(v).replace(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\//i, "").replace(/^@/, "").replace(/\/+$/, "");
  }
  function pageUrl() {
    try { var u = new URL(location.href); u.searchParams.delete("admin"); u.hash = ""; return u.toString(); } catch (e) { return ""; }
  }

  /* ---- телефон: «+998» — неизменяемая подпись в рамке поля, в самом поле — 9 цифр номера «90 123 45 67» ----
     Вставка «+998 90 123 45 67», «998901234567», «00998…», «901234567» — всё приводится к 9 цифрам. Номер другой
     страны («+7…», 11 цифр без 998) не принимается. Отправляется «+998» + 9 цифр (первая 9/8/7/6/5/3/2, как order_api) */
  var PHONE_FIRST = "9876532";
  var PHONE_FOREIGN = "Принимаем номера Узбекистана: 9 цифр после +998, например 90 123 45 67";
  function fmtNational(d) { return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" "); }
  // цифры номера без кода страны; null — номер другой страны или больше 9 цифр
  function nationalDigits(v) {
    var s = String(v == null ? "" : v), d = s.replace(/\D/g, "");
    if (d.indexOf("00998") === 0) d = d.slice(5);
    else if (/^\s*\+/.test(s)) {
      if (d.indexOf("998") === 0) d = d.slice(3);
      else if ("998".indexOf(d) === 0) d = "";                 // «+», «+9», «+99» — код ещё набирают
      else return null;                                        // другой код страны
    } else if (d.length > 9 && d.indexOf("998") === 0) d = d.slice(3);
    return d.length <= 9 ? d : null;
  }
  function phoneOk(d) { return !!d && d.length === 9 && PHONE_FIRST.indexOf(d.charAt(0)) >= 0; }
  // сохранённый телефон («+998901234567») -> значение поля «90 123 45 67»; чужой номер — пусто
  function phoneField(v) { var d = nationalDigits(v); return d ? fmtNational(d) : ""; }
  // для сводки заказа: «+998 90 123 45 67»
  function phoneDisplay(v) { var d = nationalDigits(v); return phoneOk(d) ? "+998 " + fmtNational(d) : str(v); }
  function setCaret(el, i) { try { el.setSelectionRange(i, i); } catch (e) { /* старый браузер */ } }
  // курсор — после n-й цифры в отформатированном значении
  function caretAfterDigits(out, n) {
    if (n <= 0) return 0;
    for (var j = 0, k = 0; j < out.length; j++) if (/\d/.test(out.charAt(j)) && ++k === n) return j + 1;
    return out.length;
  }
  // ввод по мере набора: только цифры, не больше 9 (лишняя цифра не печатается). Набрали полный номер с 998 —
  // код убирается сам. Автозаполнение браузера — всё значение целиком (nationalDigits)
  function phoneMask(el, ev) {
    var type = (ev && ev.inputType) || "", v = el.value, prev = el._prev != null ? el._prev : "";
    var pos = el.selectionStart == null ? v.length : el.selectionStart, d, nd;
    if (type === "insertText" || type === "insertCompositionText" || /^delete/.test(type)) {
      // стёрли пробел-разделитель — стираем и цифру перед ним, иначе «назад» как будто не работает
      if (/^delete/.test(type) && v.replace(/\D/g, "").length === prev.replace(/\D/g, "").length && pos > 0 && v.length < prev.length) {
        var cut = v.slice(0, pos).replace(/\d(\D*)$/, "$1");
        v = cut + v.slice(pos);
        pos = cut.length;
      }
      d = v.replace(/\D/g, "");
      nd = v.slice(0, pos).replace(/\D/g, "").length;
      if (d.length > 9 && d.indexOf("998") === 0 && !/^delete/.test(type)) { d = d.slice(3); nd = 99; }   // набрали «998 90 …» целиком
      if (d.length > 9) {                  // поле заполнено — лишняя цифра не печатается
        el.value = prev;
        setCaret(el, Math.max(0, Math.min(prev.length, pos - (v.length - prev.length))));
        return;
      }
    } else {
      d = nationalDigits(v);
      if (d == null) { el.value = prev; el._prev = prev; coError("coPhone", PHONE_FOREIGN); return; }
      nd = 99;
    }
    var out = fmtNational(d);
    el.value = out;
    el._prev = out;
    setCaret(el, caretAfterDigits(out, nd));
  }
  // вставка из буфера: полный номер (с +998 или без) заменяет поле целиком, кусок цифр — вставляется на место курсора
  function phonePaste(el, e) {
    var t = e.clipboardData && e.clipboardData.getData ? e.clipboardData.getData("text") : "";
    if (!t) return;                        // нечего разбирать — пусть разберёт phoneMask по событию input
    e.preventDefault();
    var d = nationalDigits(t);
    if (d == null) { coError("coPhone", PHONE_FOREIGN); return; }
    var v = el.value, a = el.selectionStart, b = el.selectionEnd;
    if (a == null) a = b = v.length;
    var nd, all;
    if (d.length === 9 || /^\s*(\+|00)/.test(t)) { all = d; nd = d.length; }
    else { all = (v.slice(0, a) + d + v.slice(b)).replace(/\D/g, ""); nd = v.slice(0, a).replace(/\D/g, "").length + d.length; }
    if (all.length > 9) { coError("coPhone", PHONE_FOREIGN); return; }
    var out = fmtNational(all);
    el.value = out;
    el._prev = out;
    setCaret(el, caretAfterDigits(out, nd));
    if (el.getAttribute("aria-invalid") === "true") coError("coPhone", "");
  }

  // предоплата 50%: половина суммы, округлённая вверх до 1 000 сум; остаток — при получении
  function prepayOf(sum) { return sum > 0 ? Math.min(sum, Math.ceil(Math.round(sum / 2) / 1000) * 1000) : 0; }
  function payRowsHtml(sum, pcs) {
    var pre = prepayOf(sum);
    return '<div class="sum-row"><span>Товары, ' + pcs + NBSP + "шт.</span><span>" + fmt(sum) + NBSP + "сум</span></div>" +
      '<div class="sum-row total"><span>Предоплата сейчас (50%)</span><span>' + fmt(pre) + NBSP + "сум</span></div>" +
      '<div class="sum-row rest"><span>Остаток при получении</span><span>' + fmt(sum - pre) + NBSP + "сум</span></div>";
  }
  var PAY_NOTE = "Подтвердим размер в Telegram — после этого предоплата 50%, остальное при получении.";

  // текст заказа для Telegram; short — без названий (если ссылка выходит слишком длинной)
  function orderText(c, orderNo, short) {
    var lines = [(siteName() ? "Заказ с сайта " + siteName() : "Заказ с сайта") + (orderNo ? " № " + orderNo : "")], sum = 0, pcs = 0, n = 0;
    cart.forEach(function (l) {
      var s = lineState(l);
      if (s.st !== "ok" && s.st !== "wait") return;
      sum += l.price * l.qty; pcs += l.qty;
      lines.push((++n) + ") " + [l.id, short ? "" : l.brand, short ? "" : l.title, l.size ? sizePhrase(l.size) : "", l.qty + " шт.",
        plainMoney(l.price * l.qty) + " сум"].filter(Boolean).join(" · "));
    });
    var pre = prepayOf(sum);
    lines.push("Итого: " + plainMoney(sum) + " сум (" + pcs + " шт.)",
      "Предоплата 50%: " + plainMoney(pre) + " сум, остаток при получении: " + plainMoney(sum - pre) + " сум", "");
    if (c.name) lines.push("Имя: " + c.name);
    if (c.phone) lines.push("Телефон: " + c.phone);
    if (c.telegram) lines.push("Telegram: @" + c.telegram);
    if (c.city) lines.push("Город: " + c.city);
    if (c.comment) lines.push("Комментарий: " + c.comment);
    var tag = srcInfo().last;                         // метка источника (воронка) — строка, только если она есть
    if (tag) lines.push("Источник: " + tag);
    return lines.join("\n");
  }
  function fallbackData(c, orderNo) {
    var full = orderText(c, orderNo, false);
    var text = encodeURIComponent(full).length > 6500 ? orderText(c, orderNo, true) : full;
    var base = ordersTelegram();
    return { text: full, link: base ? withText(base, text) : "" };
  }
  // что копирует «Скопировать текст заказа» (текст последнего показанного заказа)
  var coCopy = "";
  // большая кнопка «Открыть Telegram и отправить заказ»; нет контакта — вместо неё крупное «Скопировать текст заказа»
  function sendTgHtml(f) {
    return f.link ? '<a class="btn lg send-tg" href="' + esc(f.link) + '" target="_blank" rel="noopener noreferrer">' + ICON_TG + "<span>Открыть Telegram и отправить заказ</span></a>"
      : '<button type="button" class="btn lg send-tg" data-co="copy">Скопировать текст заказа</button>';
  }
  function fallbackHtml(f, lead) {
    coCopy = f.text;
    return '<div class="fallback"><p>' + esc(lead) + "</p>" + sendTgHtml(f) +
      (f.link ? '<p class="done-links"><button type="button" class="linkbtn" data-co="copy">Скопировать текст заказа</button></p>' : "") + "</div>";
  }
  // снимок заказа для экрана «Готово»: корзина может измениться в другой вкладке
  function cartSnapshot() {
    var lines = [], sum = 0, pcs = 0;
    cart.forEach(function (l) {
      var st = lineState(l).st;
      if (st !== "ok" && st !== "wait") return;
      lines.push({ id: l.id, brand: l.brand, title: l.title, size: l.size, qty: l.qty, sum: l.price * l.qty });
      sum += l.price * l.qty; pcs += l.qty;
    });
    return { lines: lines, sum: sum, pcs: pcs };
  }
  // понятная сводка вместо моноширинного текста: вещи, предоплата и остаток, контакты
  function orderSummaryHtml(r) {
    var s = r.snap || cartSnapshot(), c = r.customer || {};
    var rows = [["Имя", c.name], ["Телефон", phoneDisplay(c.phone)], ["Telegram", c.telegram ? "@" + c.telegram : ""], ["Город", c.city], ["Комментарий", c.comment]]
      .filter(function (x) { return str(x[1]); });
    return '<section class="order-sum" aria-labelledby="osTitle"><h2 id="osTitle">Ваш заказ</h2><ul>' + s.lines.map(function (l) {
      var meta = [l.size ? sizePhrase(l.size) : "", l.qty + NBSP + "шт.", "код " + l.id].filter(Boolean).join(" · ");
      return '<li><span class="os-name">' + esc(l.brand + " · " + l.title) + '</span><span class="os-price">' + fmt(l.sum) + NBSP + "сум</span>" +
        '<span class="os-meta">' + esc(meta) + "</span></li>";
    }).join("") + "</ul>" + payRowsHtml(s.sum, s.pcs) +
      (rows.length ? "<dl>" + rows.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + "</dl>" : "") + "</section>";
  }

  function checkoutSummaryHtml() {
    var t = cartTotals();
    return '<aside class="sum-box" aria-labelledby="coSum"><h2 id="coSum">Ваш заказ</h2><ul class="sum-items">' +
      cart.map(function (l) {
        var s = lineState(l);
        if (s.st !== "ok" && s.st !== "wait") return "";
        return "<li><span>" + esc(l.brand + " · " + l.title + (l.size ? ", " + sizeText(l.size) : "") + (l.qty > 1 ? " × " + l.qty : "")) + "</span><span>" + fmt(l.price * l.qty) + "</span></li>";
      }).join("") + "</ul>" + payRowsHtml(t.sum, t.pcs) +
      '<p><a href="#/cart">Изменить корзину</a></p></aside>';
  }

  // города доставки: список вместо поля (Ташкент — по умолчанию); «Другой город» открывает поле для названия
  var CITIES = ["Ташкент", "Самарканд", "Бухара", "Фергана", "Андижан", "Наманган", "Навои", "Карши", "Нукус", "Ургенч", "Термез", "Джизак", "Гулистан"];
  var CITY_OTHER = "Другой город";

  function renderCheckout() {
    tgSoon();                              // кнопка Telegram: «Отправить заказ» на форме, на экране «Готово» — скрыта
    var head = '<div class="wrap page">' + crumbs("Оформление заказа");
    if (co.result) { els.viewPage.innerHTML = head + shopSteps(3) + doneHtml() + "</div>"; return; }
    if (!cart.length) {
      els.viewPage.innerHTML = head + emptyState("Корзина пуста", "Чтобы оформить заказ, добавьте в корзину хотя бы одну вещь.") + "</div>";
      return;
    }
    var t = cartTotals();
    if (READY && (t.blockers || !t.pcs)) {
      els.viewPage.innerHTML = head + '<div class="cart-empty prose"><h1>Оформление заказа</h1><p>В корзине есть вещи, которые сейчас нельзя заказать: выберите размер или уберите их.</p><a class="btn lg" href="#/cart">Вернуться в корзину</a></div></div>';
      return;
    }
    var c = Object.assign({ city: "Ташкент" }, readCustomer(), co.form || {});
    if (!str(c.name)) c.name = tgFirstName();       // внутри Telegram: имя из профиля, если поле пустое (можно исправить)
    var known = CITIES.indexOf(c.city) >= 0;
    var citySel = known ? c.city : CITY_OTHER;
    var other = c.cityOther != null ? str(c.cityOther) : known || c.city === CITY_OTHER ? "" : str(c.city);
    var f = function (id, label, type, val, extra, hint) {
      return '<label class="f" for="' + id + '"><span>' + label + (hint ? " <small>" + hint + "</small>" : "") + "</span>" +
        '<input type="' + type + '" id="' + id + '" name="' + id + '" value="' + esc(val || "") + '" ' + (extra || "") + '>' +
        '<p class="err" id="' + id + 'Err" hidden></p></label>';
    };
    // нет ни сервера заказов, ни настоящего контакта: спокойная плашка вместо отправки, кнопка неактивна (ordersOpen)
    var open = ordersOpen();
    // Telegram-ник в форме больше не спрашиваем: сохранённый раньше — уходит с заказом как прежде
    els.viewPage.innerHTML = head + shopSteps(2) + '<div class="shop-grid"><div><h1>Оформление заказа</h1>' +
      '<p class="meta">Телефон и имя — этого достаточно: подтвердим размер и наличие.</p>' +
      (open ? "" : '<p class="co-closed" id="coClosed" role="status">Приём заказов скоро откроется — загляните чуть позже. Корзина сохранится на этом устройстве.</p>') +
      '<form class="form" id="coForm" novalidate style="margin-top:20px">' +
      // телефон: «+998» — подпись в рамке поля (не стирается), в поле — 9 цифр номера
      '<label class="f" for="coPhone"><span>Телефон</span><span class="tel-box"><span class="tel-cc" aria-hidden="true">+998</span>' +
      '<input type="tel" id="coPhone" name="coPhone" value="' + esc(phoneField(c.phone)) + '" autocomplete="tel-national" inputmode="tel" placeholder="90 123 45 67" aria-describedby="coPhoneCc" required></span>' +
      '<span class="sr" id="coPhoneCc">Код страны +998 уже указан — введите 9 цифр номера</span>' +
      '<p class="err" id="coPhoneErr" hidden></p></label>' +
      f("coName", "Имя", "text", c.name, 'autocomplete="given-name" maxlength="80" required', "как к вам обращаться") +
      '<label class="f" for="coCity"><span>Город</span><select id="coCity" name="coCity">' +
      CITIES.concat(CITY_OTHER).map(function (x) { return "<option" + (x === citySel ? " selected" : "") + ">" + esc(x) + "</option>"; }).join("") + "</select></label>" +
      '<label class="f city-other" for="coCityOther"' + (citySel === CITY_OTHER ? "" : " hidden") + '><span>Какой город? <small>необязательно</small></span>' +
      '<input type="text" id="coCityOther" name="coCityOther" value="' + esc(other) + '" maxlength="60" autocomplete="address-level2"></label>' +
      '<details class="co-more"' + (c.comment ? " open" : "") + '><summary>Добавить комментарий</summary>' +
      '<label class="f" for="coComment"><span>Комментарий <small>удобное время, адрес — что важно</small></span><textarea id="coComment" name="coComment" maxlength="500">' + esc(c.comment || "") + "</textarea></label></details>" +
      '<div class="hp" aria-hidden="true"><label for="coWebsite">Сайт</label><input type="text" id="coWebsite" name="website" tabindex="-1" autocomplete="off"></div>' +
      '<label class="consent" for="coConsent"><input type="checkbox" id="coConsent" required' + (c.consent ? " checked" : "") + ">" +
      "<span>Согласен(на) на обработку моего имени и телефона — только для оформления и доставки заказа</span></label>" +
      '<p class="err" id="coConsentErr" hidden></p>' +
      // второе согласие — необязательное, по умолчанию выключено (order_api.py: consent_marketing)
      '<label class="consent" for="coMarketing"><input type="checkbox" id="coMarketing"' + (c.marketing ? " checked" : "") + ">" +
      "<span>Присылать в Telegram новинки моего размера (не чаще раза в неделю)</span></label>" +
      '<button type="submit" class="btn lg" id="coSubmit"' + (open ? "" : ' disabled aria-describedby="coClosed"') + ">Отправить заказ</button>" +
      '<p class="note">' + PAY_NOTE + "</p>" +
      '<p class="form-status" id="coStatus" role="status" aria-live="polite">' + esc(co.error || "") + "</p>" +
      (co.fallback ? fallbackHtml(co.fallback, co.fallbackLead) : "") +
      "</form></div>" + checkoutSummaryHtml() + "</div></div>";
  }

  function doneHtml() {
    var r = co.result, c = r.customer;
    var how = c.telegram && c.phone ? "в Telegram или по телефону" : c.telegram ? "в Telegram" : "по телефону";
    var html = '<div class="done-box" tabindex="-1" id="coDone">' +
      '<svg class="ok-mark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="none" stroke="currentColor" stroke-width="2" opacity=".25"/>' +
      (r.orderNo ? '<path d="M19 33.5l9 9 18-20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>'
        : '<path d="M17 31.5l29-11.5-6 26-9.5-7.5M31 38.5l-3.5 7.5-1-10.5L46 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>') + "</svg>";
    if (r.orderNo) {
      html += "<h1>Спасибо! Заказ принят</h1><p>Номер заказа:</p><span class=\"order-no\">" + esc(r.orderNo) + "</span>" +
        "<p>Мы свяжемся с вами " + how + ", подтвердим наличие, размер и срок доставки.</p>" +
        "<p>Предоплата 50% — после подтверждения размера, остальное при получении.</p>";
      if (r.unavailable && r.unavailable.length) html += '<p class="meta">Уточним наличие: ' + esc(r.unavailable.join(", ")) + ".</p>";
      // бот заказов: только bot_url из ответа сервера (ссылка с подписью); внутри Telegram открывается в нём же (tgOnLink)
      if (r.botUrl) html += '<p style="margin-top:16px"><a class="btn ghost lg" href="' + esc(r.botUrl) + '" target="_blank" rel="noopener noreferrer">' + ICON_TG + "<span>Получать статус заказа в Telegram</span></a></p>";
      if (!r.notified && r.fallback && r.fallback.link) html += fallbackHtml(r.fallback, "Уведомление о заказе не дошло до нас автоматически. Чтобы не ждать, отправьте его в Telegram — номер заказа уже в тексте:");
      return html + '<p style="margin-top:22px"><a class="btn" href="#/catalog">Вернуться в каталог</a></p></div>';
    }
    // без сервера заказов: одна большая кнопка — Telegram с готовым текстом; копирование и «Я отправил(а)» — мелкие ссылки
    coCopy = r.fallback.text;
    html += "<h1>Осталось отправить заказ</h1>" +
      "<p>" + (r.fallback.link ? (r.tgOpened ? "Открыли чат с нами — текст заказа уже готов, осталось нажать «Отправить». Чат не открылся — нажмите кнопку."
        : "Нажмите кнопку — откроется Telegram с готовым текстом заказа. Останется нажать «Отправить».")
        : "Скопируйте текст заказа и отправьте его нам — контакты на странице «Контакты».") + "</p>" +
      sendTgHtml(r.fallback) +
      '<p class="done-links">' + (r.fallback.link ? '<button type="button" class="linkbtn" data-co="copy">Скопировать текст заказа</button>' : "") +
      '<button type="button" class="linkbtn quiet" data-co="clear">Я отправил(а) заказ</button></p>' +
      orderSummaryHtml(r);
    return html + "</div>";
  }

  function coField(id) { var el = $(id); return el ? el.value : ""; }
  function coError(id, msg) {
    var inp = $(id), err = $(id + "Err");
    if (inp && inp.type !== "checkbox") inp.setAttribute("aria-invalid", msg ? "true" : "false");
    if (err) { err.textContent = msg || ""; err.hidden = !msg; if (inp) inp.setAttribute("aria-errormessage", id + "Err"); }
    return !msg;
  }
  function submitOrder(e) {
    e.preventDefault();
    if (co.busy) return;
    // заказы ещё не принимаются (ни сервера, ни контакта): ничего не отправляем и никуда не переходим
    if (!ordersOpen()) { var cb = $("coSubmit"); if (cb) cb.disabled = true; return; }
    var cityVal = coField("coCity"), cityOther = str(coField("coCityOther")).replace(/\s+/g, " ");
    var tgSaved = normTg(readCustomer().telegram);
    // телефон — только Узбекистан: «+998» + ровно 9 цифр (первая 9/8/7/6/5/3/2 — как order_api.py norm_phone)
    var nat = nationalDigits(coField("coPhone")), telOk = phoneOk(nat);
    var c = {
      name: str(coField("coName")).replace(/\s+/g, " "), phone: telOk ? "+998" + nat : "",
      telegram: /^[A-Za-z0-9_]{4,32}$/.test(tgSaved) ? tgSaved : "",
      city: cityVal === CITY_OTHER ? cityOther || CITY_OTHER : cityVal || "Ташкент", comment: str(coField("coComment"))
    };
    var mk = $("coMarketing"), marketing = !!(mk && mk.checked);
    co.form = Object.assign({ consent: $("coConsent").checked, marketing: marketing, cityOther: cityVal === CITY_OTHER ? cityOther : "" }, c,
      { phone: telOk ? c.phone : nat || "" });       // набранное, даже неполное, остаётся в поле при перерисовке
    var ok = [
      coError("coPhone", nat == null ? PHONE_FOREIGN : !nat ? "Укажите телефон" : !telOk ? "Проверьте номер: после +998 — 9 цифр, например 90 123 45 67" : ""),
      coError("coName", c.name.length < 2 ? "Укажите имя — как к вам обращаться" : ""),
      coError("coConsent", $("coConsent").checked ? "" : "Отметьте согласие — без него мы не можем принять заказ")
    ];
    if (ok.indexOf(false) >= 0) {
      var first = els.viewPage.querySelector('[aria-invalid="true"]') || $("coConsent");
      if (first) first.focus();
      tgHaptic("error");
      return;
    }
    if (coField("coWebsite")) return;                  // ловушка для ботов заполнена — молча ничего
    saveCustomer(c);
    var endpoint = orderEndpoint();
    if (!endpoint) {                                   // без сервера: экран с одной кнопкой «Открыть Telegram и отправить заказ»
      co.result = { orderNo: "", customer: c, fallback: fallbackData(c, ""), snap: cartSnapshot() };
      // внутри Telegram чат с готовым текстом открывается сразу (Telegram.WebApp.openTelegramLink, Mini App не закрывается);
      // экран с кнопкой остаётся — если чат не открылся или покупатель вернулся
      if (TG.on && co.result.fallback.link) co.result.tgOpened = tgOpenTg(co.result.fallback.link);
      renderCheckout();
      focusDone();
      return;
    }
    co.busy = true;
    tgSoon();                                          // кнопка Telegram — «Отправить заказ» с индикатором
    var btn = $("coSubmit"), status = $("coStatus");
    btn.disabled = true;
    btn.innerHTML = '<span class="spin" aria-hidden="true"></span>Отправляем…';
    status.textContent = "Отправляем заказ…";
    var payload = {
      items: cart.filter(function (l) { var s = lineState(l).st; return s === "ok" || s === "wait"; })
        .map(function (l) { return { id: l.id.toUpperCase(), size: l.size || "", qty: l.qty }; }),
      customer: c, consent: true, website: "", page_url: pageUrl(), lang: "ru"   // consent — флажок формы (order_api.py без него не примет)
    };
    // повтор той же корзины (сеть упала, нажали ещё раз) — тот же client_order_id: второго заказа сервер не создаст
    var sig = cart.map(function (l) { return l.id + "/" + l.size + "/" + l.qty; }).join(",");
    if (!co.coid || co.coidSig !== sig) { co.coid = randomId(); co.coidSig = sig; }
    payload.client_order_id = co.coid;
    payload.cid = browserId();
    payload.city = c.city;                             // то же, что customer.city (order_api.py берёт любое)
    payload.consent_marketing = marketing;             // второй флажок, по умолчанию выключен
    var initData = tgInitData();                       // внутри Telegram: сырой initData — сервер проверит подпись
    if (initData) payload.tg_init_data = initData;
    srcPayload(payload);                               // воронка: src_first, src_last, ref (только непустые)
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
    // text/plain — «простой» запрос без предварительного OPTIONS; order_api.py принимает и его
    fetch(endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(payload),
      mode: "cors", credentials: "omit", cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: "HTTP " + r.status }; }); })
      .then(function (d) {
        if (d && d.ok && d.order_no) {
          var no = String(d.order_no).slice(0, 40);
          // «Получать статус в Telegram» — только по ссылке сервера (bot_url с подписью); сами ссылку на бота не строим
          var bot = typeof d.bot_url === "string" && /^https:\/\/t\.me\/[A-Za-z0-9_]{4,32}\?start=[A-Za-z0-9_-]{1,64}$/.test(d.bot_url) ? d.bot_url : "";
          co.result = { orderNo: no, notified: d.notified !== false, unavailable: Array.isArray(d.unavailable) ? d.unavailable.map(String).slice(0, 30) : [],
            customer: c, fallback: fallbackData(c, no), snap: cartSnapshot(), botUrl: d.telegram_linked === true ? "" : bot };
          co.coid = "";                            // заказ принят — следующая корзина получит новый id
          cart = [];
          saveCart();
          cartSyncNow();                           // Mini App: корзина пуста (items: []) — сразу
          track({ t: "order", no: no });
          evFlush();
          renderCheckout();
          focusDone();
          tgHaptic("success");
        } else failOrder(c, d && d.error ? humanError(String(d.error).slice(0, 200)) : "Сервер не принял заказ.");
      }, function () { failOrder(c, "Не удалось связаться с сервером заказов."); })
      .then(function () { clearTimeout(timer); co.busy = false; tgSoon(); });
  }
  // ответ order_api.py вида «customer.phone: неверный номер» — по-человечески
  function humanError(m) {
    var names = { "customer.name": "Имя", "customer.phone": "Телефон", "customer.telegram": "Telegram", "customer.city": "Город", "customer.comment": "Комментарий", customer: "Контакты", items: "Корзина" };
    m = m.replace(/^(customer\.[a-z]+|customer|items(?:\[\d+\](?:\.[a-z]+)?)?)\s*:\s*/, function (all, k) { return (names[k] || (k.indexOf("items") === 0 ? "Корзина" : k)) + ": "; });
    return /[.!?]$/.test(m) ? m : m + ".";
  }
  function failOrder(c, msg) {
    co.busy = false;
    tgHaptic("error");
    var fb = fallbackData(c, "");
    // запасной путь — Telegram с готовым текстом, только если есть настоящий контакт; нет — просто «попробуйте ещё раз»
    co.error = msg + (fb.link ? " Можно отправить заказ в Telegram — текст уже готов." : " Попробуйте отправить ещё раз чуть позже.");
    co.fallback = fb.link ? fb : null;
    co.fallbackLead = "Отправьте заказ нам в Telegram:";
    renderCheckout();
    var st = $("coStatus");
    if (st) { st.tabIndex = -1; st.focus(); }
  }
  function focusDone() {
    window.scrollTo(0, 0);
    var d = $("coDone");
    if (d) d.focus({ preventScroll: true });
  }
  function onCheckoutClick(e) {
    var b = e.target.closest("[data-co]");
    if (!b) return;
    var act = b.getAttribute("data-co");
    if (act === "copy") {
      copyText(coCopy).then(function (ok) { toast(ok ? "Текст заказа скопирован" : "Не получилось скопировать — напишите нам в Telegram"); });
    } else if (act === "clear") {
      cart = []; saveCart(); co.result = null; toast("Спасибо! Мы ответим вам в Telegram"); location.hash = "#/catalog";
    }
  }
  // поля оформления: маска телефона, «Другой город», ошибка исчезает, как только поле исправили
  function onCheckoutInput(e) {
    var t = e.target;
    if (t.getAttribute && t.getAttribute("aria-invalid") === "true") coError(t.id, "");
    if (t.id === "coPhone") phoneMask(t, e);          // чужой номер — маска сама покажет ошибку
  }
  function onCheckoutChange(e) {
    var t = e.target;
    if (t.id === "coCity") {
      var box = els.viewPage.querySelector(".city-other");
      if (box) {
        box.hidden = t.value !== CITY_OTHER;
        if (!box.hidden) { var inp = $("coCityOther"); if (inp) inp.focus(); }
      }
    } else if (t.id === "coConsent" && t.checked) coError("coConsent", "");
  }

  function bindShop() {
    els.viewPage.addEventListener("click", function (e) {
      if (curView === "cart") onCartClick(e);
      else if (curView === "checkout") onCheckoutClick(e);
    });
    els.viewPage.addEventListener("change", function (e) { if (curView === "cart") onCartChange(e); else if (curView === "checkout") onCheckoutChange(e); });
    // телефон: запоминаем значение, чтобы маска понимала, что стёрли; вставку из буфера разбираем сами (phonePaste)
    els.viewPage.addEventListener("focusin", function (e) { if (e.target.id === "coPhone") e.target._prev = e.target.value; });
    els.viewPage.addEventListener("paste", function (e) { if (e.target.id === "coPhone") phonePaste(e.target, e); });
    els.viewPage.addEventListener("submit", function (e) { if (e.target.id === "coForm") submitOrder(e); });
    els.viewPage.addEventListener("input", function (e) {
      if (e.target.id === "lkText") { if (ADMX) ADMX.lookupInput(); }
      else if (curView === "checkout") onCheckoutInput(e);
    });
    // корзина изменилась в другой вкладке
    window.addEventListener("storage", function (e) {
      if (e.key !== CART_KEY) return;
      cart = readCart();
      updateCartBadge();
      if (curView === "cart") renderCartPage();
    });
  }

