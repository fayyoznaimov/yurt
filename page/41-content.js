  /* ---------- тексты продавца, контакты, знак ---------- */
  // поле есть в content.json — берём как есть (пустое "" скрывает блок); поля нет — текст по умолчанию.
  // Заголовок и текст героя пустыми не бывают.
  function C(k) {
    var v = CONTENT[k];
    if (typeof v === "string") return v.trim() || (/^hero_/.test(k) ? DEFAULT_CONTENT[k] : "");
    if (v != null) return v;
    return DEFAULT_CONTENT[k];
  }
  // название и знак магазина — только из content.json (name, tagline, logo_svg / logo_file), затем config.json site.name.
  // Своего названия в коде нет: пока его не задали, видны знак и подпись.
  function siteName() { return str(CONTENT.name) || str(SITE.name) || ""; }
  function titled(t) { var n = siteName(); return n ? t + " — " + n : t; }
  // свой знак: logo_svg (разметка SVG) или logo_file (путь/ссылка на картинку). Показывается как <img> — скрипты из SVG не выполняются
  function customMarkSrc() {
    var svg = typeof CONTENT.logo_svg === "string" ? CONTENT.logo_svg.trim() : "";
    if (/^<svg[\s>]/i.test(svg) && svg.length < 60000) {
      if (!/xmlns=/.test(svg)) svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
      return "data:image/svg+xml," + encodeURIComponent(svg);
    }
    return typeof CONTENT.logo_file === "string" ? safeUrl(CONTENT.logo_file, true) : "";
  }
  // logo_svg вставляется в страницу (цвет — currentColor = кобальт), но только после чистки:
  // без script/foreignObject, обработчиков on* и внешних ссылок
  var svgCache = { src: null, out: "" };
  function cleanSvg(src) {
    if (svgCache.src === src) return svgCache.out;
    var out = "";
    try {
      if (/^<svg[\s>]/i.test(src) && src.length < 60000 && window.DOMParser) {
        var doc = new DOMParser().parseFromString(/xmlns=/.test(src) ? src : src.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"'), "image/svg+xml");
        var root = doc.documentElement;
        if (root && root.nodeName.toLowerCase() === "svg" && !doc.getElementsByTagName("parsererror").length) {
          Array.prototype.slice.call(root.querySelectorAll("script, foreignObject, iframe, image, use, a, style, animate, set")).forEach(function (n) { n.remove(); });
          [root].concat(Array.prototype.slice.call(root.querySelectorAll("*"))).forEach(function (n) {
            Array.prototype.slice.call(n.attributes).forEach(function (at) {
              var k = at.name.toLowerCase();
              if (k.indexOf("on") === 0 || /href$/.test(k) || /javascript:|url\(/i.test(at.value)) n.removeAttribute(at.name);
            });
          });
          root.setAttribute("aria-hidden", "true");
          root.setAttribute("focusable", "false");
          root.removeAttribute("width"); root.removeAttribute("height");
          out = new XMLSerializer().serializeToString(root);
        }
      }
    } catch (e) { out = ""; }
    svgCache = { src: src, out: out };
    return out;
  }
  function logoSvg() { return typeof CONTENT.logo_svg === "string" ? cleanSvg(CONTENT.logo_svg.trim()) : ""; }
  function markHtml() {
    var svg = logoSvg();
    if (svg) return '<span class="mark mark-svg">' + svg + "</span>";
    var src = typeof CONTENT.logo_file === "string" ? safeUrl(CONTENT.logo_file, true) : "";
    return src ? '<img class="mark mark-img" src="' + esc(src) + '" alt="" aria-hidden="true">' : "";
  }
  var favDefault = null;
  function applyFavicon() {
    var file = typeof CONTENT.logo_file === "string" ? safeUrl(CONTENT.logo_file, true) : "";
    var link = document.querySelector('link[rel="icon"]'), src = file || customMarkSrc();
    if (!link) return;
    if (favDefault === null) favDefault = link.getAttribute("href");
    link.setAttribute("href", src || favDefault);
    if (src && !/\.svg(\?|$)|^data:image\/svg/i.test(src)) link.removeAttribute("type"); else link.setAttribute("type", "image/svg+xml");
  }
  function siteTagline() { return str(CONTENT.tagline) || str(SITE.tagline) || DEFAULT_CONTENT.tagline; }
  function contacts() { return CONTENT.contacts && typeof CONTENT.contacts === "object" ? CONTENT.contacts : {}; }
  function tgUrl(v) {
    v = str(v);
    if (!v) return "";
    if (/^https?:\/\//i.test(v)) return safeUrl(v, false);
    v = v.replace(/^@/, "").replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, "");
    return /^[A-Za-z0-9_]{3,64}$/.test(v) ? "https://t.me/" + v : "";
  }
  function igUrl(v) {
    v = str(v);
    if (!v) return "";
    if (/^https?:\/\//i.test(v)) return safeUrl(v, false);
    v = v.replace(/^@/, "").replace(/^(www\.)?instagram\.com\//i, "").replace(/\/$/, "");
    return /^[A-Za-z0-9_.]{2,64}$/.test(v) ? "https://instagram.com/" + v : "";
  }
  function handleOf(url) { var m = /\/([^\/?#]+)\/?(?:[?#].*)?$/.exec(url || ""); return m ? "@" + m[1] : url; }
  function telUrl(v) { var d = str(v).replace(/[^\d+]/g, ""); return d.replace(/\D/g, "").length >= 7 ? "tel:" + d : ""; }
  // заглушка из примера настроек (t.me/your_username, example.com) — это не контакт: никуда не пишем и ничего не отправляем
  function contactIsPlaceholder(u) { return /your_username|example/i.test(u || ""); }
  function realContact(u) { return u && !contactIsPlaceholder(u) ? u : ""; }
  // куда пишет покупатель: Telegram из content.json, иначе site.contact_url из config.json. Пусто или заглушка — "":
  // тогда ссылок «Заказать в Telegram» / «Написать» нет нигде, а без order_endpoint закрыто и оформление (ordersOpen)
  function contactBase() { return realContact(tgUrl(contacts().telegram)) || realContact(safeUrl(SITE.contact_url || "", false)); }
  // то, что сейчас вписано в настройках (с заглушкой) — только для предупреждения в ?admin=1
  function contactRaw() { return tgUrl(contacts().telegram) || safeUrl(SITE.contact_url || "", false); }
  function withText(base, msg) {
    if (!base) return "";
    // t.me/username и wa.me/номер умеют подставлять текст сообщения
    if (/^https?:\/\/(t\.me|telegram\.me|wa\.me|api\.whatsapp\.com)\//i.test(base)) {
      base += (base.indexOf("?") >= 0 ? "&" : "?") + "text=" + encodeURIComponent(msg);
    }
    return base;
  }
  function isTgUrl(u) { return /^https?:\/\/(t\.me|telegram\.me)\//i.test(u || ""); }
  function contactLabel() {
    if (isTgUrl(contactBase())) return "Заказать в Telegram";
    return str(SITE.contact_label) || "Заказать";
  }
  // «Позвонить»: tel: из content.json → contacts.phone (пусто — кнопок нет)
  function phoneHref() { return telUrl(contacts().phone); }
  // три коротких факта доверия: content.json → trust_short (поля нет — тексты по умолчанию, [] — не показывать)
  function trustShort() {
    var v = C("trust_short");
    if (!Array.isArray(v)) v = DEFAULT_CONTENT.trust_short;
    return v.map(str).filter(Boolean).slice(0, 3);
  }
  var TRUST_SHORT_ICONS = ["authenticity", "payment", "delivery"];
  function trustShortHtml() {
    var list = trustShort();
    if (!list.length) return "";
    return '<ul class="pv-trust" aria-label="Условия заказа">' + list.map(function (t, i) {
      return "<li>" + TRUST_ICONS[TRUST_SHORT_ICONS[i] || "authenticity"] + "<span>" + esc(t) + "</span></li>";
    }).join("") + "</ul>";
  }
  function logoHtml(withTag) {
    var tag = siteTagline();
    var name = siteName();
    return markHtml() + (name ? '<span class="wordmark">' + esc(name) + "</span>" : "") +
      (withTag && tag ? '<span class="tag">' + esc(tag) + "</span>" : "");
  }

  // всё, что зависит от content.json и config.json site: шапка, герой, доверие, шаги, подвал, меню
  function renderChrome() {
    var name = siteName();
    document.querySelectorAll("[data-logo]").forEach(function (a) {
      a.innerHTML = logoHtml(true);
      a.setAttribute("aria-label", name ? name + " — на главную" : "На главную");
    });
    var ann = str(CONTENT.announcement);
    els.announce.textContent = ann;
    els.announce.hidden = !ann;
    heroPrep();
    PL.setWord(name);
    PL.setMark(logoSvg());
    applyFavicon();
    var tel = phoneHref(), hcall = $("hdrCall");
    hcall.hidden = !tel;
    if (tel) { hcall.href = tel; hcall.setAttribute("aria-label", "Позвонить: " + str(contacts().phone)); }
    // «Написать» в шапке и «Остались вопросы?» в «Как мы работаем» — только при настоящем контакте (заглушка — не контакт).
    // На ширине < 430 px «Написать» — значок (подпись остаётся для экранного диктора), внутри Telegram кнопки нет (CSS)
    var base = contactBase(), tg = isTgUrl(base);
    var hc = $("hdrContact");
    hc.hidden = !base;
    if (base) { hc.href = base; hc.target = "_blank"; } else { hc.href = "#/contacts"; hc.removeAttribute("target"); }
    hc.querySelector("span").textContent = "Написать";
    hc.setAttribute("aria-label", tg ? "Написать нам в Telegram" : "Написать нам");
    var sc = $("stepsCta");
    sc.closest(".how-cta").hidden = !base;
    if (base) { sc.href = withText(base, "Здравствуйте! У меня вопрос."); sc.target = "_blank"; sc.textContent = tg ? "Написать в Telegram" : "Написать нам"; }
    else { sc.href = "#/contacts"; sc.removeAttribute("target"); }
    renderTrust();
    renderSteps();
    renderFooter();
    renderDrawer();
    renderAdminNote();
    if (curView && PAGES[curView]) renderPage(curView);
  }
  // ?admin=1: жёлтая строка сверху — что продавцу поправить в настройках
  function renderAdminNote() {
    if (!ADMIN) return;
    var notes = [];
    if (CONTENT._draft) notes.push("Тексты сайта — черновик: отредактируйте <code>site/content.json</code>, затем поставьте <code>\"_draft\": false</code> и запустите <code>python content.py</code>.");
    if (!window.SITE_CONTENT) notes.push("Нет <code>site/content.js</code> — запустите <code>python content.py</code>.");
    // пусто или заглушка t.me/your_username — «не задан»: кнопок заказа на сайте нет, без order_endpoint закрыто и оформление
    if (!contactBase()) {
      var raw = contactRaw();
      notes.push("Не задан контакт для заказов: впишите ник в <code>contacts.telegram</code> (content.json) или <code>site.contact_url</code> в config.json" +
        (raw ? " (сейчас там заглушка <code>" + esc(raw) + "</code>)" : "") + ". Пока его нет, кнопок «Заказать в Telegram» и «Написать» на сайте нет" +
        (orderEndpoint() ? "" : ", а оформление заказа показывает «Приём заказов скоро откроется»") + ".");
    }
    if (admFailed) notes.push("Не загрузился <code>site/admin/admin.js</code> — режим ?admin=1 без закрытых данных и разбора заказа.");
    els.adminNote.innerHTML = notes.join(" ");
    els.adminNote.hidden = !notes.length;
  }

  function renderTrust() {
    var cards = [
      ["authenticity", "Только оригинал", "about"],
      ["delivery", "Доставка из Италии и Турции", "delivery"],
      ["payment", "Оплата в сумах", "payment"]
    ].filter(function (c) { return firstPara(C(c[0])); });
    $("trust").hidden = !cards.length;
    $("trustGrid").innerHTML = cards.map(function (c) {
      return "<li>" + TRUST_ICONS[c[0]] + "<h3>" + esc(c[1]) + "</h3><p>" + esc(firstPara(C(c[0]))) + '</p><a href="#/' + c[2] + '">Подробнее</a></li>';
    }).join("");
  }

  // картинки шагов «Как мы работаем» (поле visual в content.json → order_steps)
  var ROUTE = "M14 56 C 30 8, 80 6, 98 40";
  var STEP_VIS = {
    cart: '<svg class="v-cart" viewBox="0 0 112 80" aria-hidden="true">' +
      '<g class="bag"><path d="M32 32h48l-4 40H36z"/><path d="M45 32v-5a11 11 0 0 1 22 0v5"/></g>' +
      '<path class="item" d="M49 6l5-3h4l5 3 5 4-3 5-3-2v12H50V13l-3 2-3-5z"/>' +
      '<g class="badge"><circle cx="82" cy="30" r="10"/><text x="82" y="33.5" text-anchor="middle">+1</text></g></svg>',
    prepay: '<svg class="v-pay" viewBox="0 0 112 80" aria-hidden="true">' +
      '<circle class="r-base" cx="56" cy="40" r="31"/><circle class="r-fill" cx="56" cy="40" r="31" pathLength="100" transform="rotate(-90 56 40)"/>' +
      '<text class="r-txt" x="56" y="42" text-anchor="middle" data-count="50" data-suffix="%">50%</text>' +
      '<text class="r-cap" x="56" y="54" text-anchor="middle">СЕЙЧАС</text></svg>',
    order: '<svg class="v-route" viewBox="0 0 112 80" aria-hidden="true">' +
      '<path class="rt-base" d="' + ROUTE + '"/><path class="rt-draw" pathLength="1" d="' + ROUTE + '"/>' +
      '<circle class="pt" cx="14" cy="56" r="4"/>' +
      '<path class="pin" d="M98 46c-5-6-7-9-7-12a7 7 0 0 1 14 0c0 3-2 6-7 12z"/>' +
      '<text class="lbl" x="2" y="72">IT · TR</text><text class="lbl" x="110" y="60" text-anchor="end">TAS</text>' +
      '<path class="plane" d="M7 0L-5 -5L-2 0L-5 5Z"><animateMotion dur="2.6s" begin="indefinite" repeatCount="indefinite" rotate="auto" path="' + ROUTE + '"/></path></svg>',
    delivery: '<svg class="v-days" viewBox="0 0 112 80" aria-hidden="true">' +
      '<text class="d-num" x="56" y="34" text-anchor="middle" data-count="10">10</text>' +
      '<text class="d-cap" x="56" y="48" text-anchor="middle">ДНЕЙ</text>' +
      Array.from({ length: 10 }, function (_, i) { return '<rect class="d" style="--i:' + i + '" x="' + (7 + i * 10) + '" y="58" width="7" height="16" rx="2"/>'; }).join("") +
      "</svg>"
  };

  function renderSteps() {
    var steps = (Array.isArray(CONTENT.order_steps) && CONTENT.order_steps.length ? CONTENT.order_steps : DEFAULT_CONTENT.order_steps)
      .filter(function (s) { return s && str(s.title); });
    $("steps").hidden = !steps.length;
    var sub = $("stepsSub");
    sub.textContent = str(C("steps_text"));
    $("stepsList").innerHTML = steps.map(function (s, i) {
      var vis = STEP_VIS[str(s.visual)] || "";
      return '<li class="how-step"><div><span class="how-num">' + (i < 9 ? "0" : "") + (i + 1) + "</span><h3>" + esc(s.title) + "</h3>" +
        (str(s.text) ? "<p>" + esc(s.text) + "</p>" : "") + "</div>" + (vis ? '<div class="how-vis">' + vis + "</div>" : "") + "</li>";
    }).join("");
    howArm();
  }

  // нить «Как мы работаем» дорисовывается вслед за прокруткой; шаг включается, когда нить до него дошла
  var howOn = false, howRaf = 0;
  function howStep(li) {
    if (li.classList.contains("on")) return;
    li.classList.add("on");
    li.querySelectorAll("[data-count]").forEach(function (t) {
      var to = +t.getAttribute("data-count"), suf = t.getAttribute("data-suffix") || "";
      if (!MO) { t.textContent = to + suf; return; }
      var t0 = performance.now(), dur = 1500;
      (function tick(now) {
        var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        t.textContent = Math.round(to * e) + suf;
        if (k < 1) requestAnimationFrame(tick);
      })(t0);
    });
    li.querySelectorAll("animateMotion").forEach(function (m) { if (MO) try { m.beginElement(); } catch (e) { /* нет SMIL */ } });
  }
  function howFrame() {
    howRaf = 0;
    var list = $("stepsList"), track = list.parentNode, vh = window.innerHeight;
    var r = track.getBoundingClientRect(), line = vh * 0.62;
    var p = Math.max(0, Math.min(1, (line - r.top) / Math.max(1, r.height)));
    track.style.setProperty("--how-off", (1 - p).toFixed(4));
    list.querySelectorAll(".how-step").forEach(function (li) {
      var b = li.getBoundingClientRect();
      if (b.top + b.height / 2 < line) howStep(li);
    });
  }
  function howTick() { if (!howRaf) howRaf = requestAnimationFrame(howFrame); }
  function howArm() {
    var list = $("stepsList");
    if (!MO || !("IntersectionObserver" in window)) {
      list.parentNode.style.setProperty("--how-off", "0");
      list.querySelectorAll(".how-step").forEach(howStep);
      return;
    }
    if (howOn) { howTick(); return; }
    howOn = true;
    new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) { window.addEventListener("scroll", howTick, { passive: true }); window.addEventListener("resize", howTick); howTick(); }
      else { window.removeEventListener("scroll", howTick); window.removeEventListener("resize", howTick); }
    }).observe($("steps"));
  }

  function faqList() {
    return (Array.isArray(CONTENT.faq) ? CONTENT.faq : []).filter(function (f) { return f && str(f.q) && str(f.a); });
  }
  function faqHtml(list) {
    return list.map(function (f) {
      return "<details><summary>" + esc(f.q) + '</summary><div class="ans">' + richText(f.a) + "</div></details>";
    }).join("");
  }

  function contactRows() {
    var c = contacts(), rows = [];
    var tg = realContact(tgUrl(c.telegram)), ig = igUrl(c.instagram), tel = telUrl(c.phone), base = contactBase();
    if (!tg && base) rows.push(["Для заказа", base, isTgUrl(base) ? handleOf(base) : "Написать нам"]);
    if (tg) rows.push(["Telegram", tg, handleOf(tg)]);
    if (ig) rows.push(["Instagram", ig, handleOf(ig)]);
    if (tel) rows.push(["Телефон", tel, str(c.phone)]);
    if (str(c.address)) rows.push(["Адрес", "", str(c.address)]);
    if (str(c.hours)) rows.push(["Время работы", "", str(c.hours)]);
    return rows;
  }

  function renderFooter() {
    $("footAbout").textContent = firstPara(C("about")) || siteTagline();
    $("footContacts").innerHTML = contactRows().map(function (r) {
      return "<li>" + (r[1] ? '<a href="' + esc(r[1]) + '"' + (/^https?:/i.test(r[1]) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" +
        esc(r[0] === "Адрес" || r[0] === "Время работы" ? r[2] : r[0] + ": " + r[2]) + "</a>" : esc(r[2])) + "</li>";
    }).join("") + '<li><a href="#/contacts">Все контакты</a></li>';
    $("footCopy").textContent = "© " + new Date().getFullYear() + (siteName() ? " " + siteName() : "");
    $("footUpdated").textContent = SUMMARY.generated_at ? "Каталог обновлён " + SUMMARY.generated_at : "";
    if (READY) {
      var types = typeCounts().slice(0, 6);
      $("footCats").innerHTML = '<li><a href="#/it">Италия</a></li><li><a href="#/tr">Турция</a></li><li><a href="#/catalog?sort=new">Новинки</a></li>' + types.map(function (t) {
        return '<li><a href="' + esc(catHref({ type: t[0] })) + '">' + esc(cap(t[0])) + "</a></li>";
      }).join("") + '<li><a href="#/brands">Все бренды</a></li><li><a href="#/catalog?disc=50">Скидки от 50%</a></li>';
    }
  }

  function renderDrawer() {
    var links = function (arr) {
      return "<ul>" + arr.map(function (x) {
        return '<li><a href="' + esc(x[1]) + '"' + (x[3] ? ' target="_blank" rel="noopener noreferrer"' : "") + (x[4] ? " " + x[4] : "") + "><span>" + esc(x[0]) + "</span>" +
          (x[2] != null ? '<span class="n">' + esc(x[2]) + "</span>" : "") + "</a></li>";
      }).join("") + "</ul>";
    };
    // поиск — первым (на телефоне он есть и значком в шапке)
    var html = '<form class="dsearch" role="search" data-dsearch><input type="search" name="q" placeholder="Например: Boss, кроссовки, белая рубашка" aria-label="Поиск по каталогу" autocomplete="off" spellcheck="false" enterkeyhint="search" role="combobox" aria-autocomplete="list" aria-expanded="false" data-sugg>' +
      '<button class="btn" type="submit">Найти</button></form>';
    html += links([["Главная", "#/"], ["Италия", "#/it"], ["Турция", "#/tr"], ["Как заказать", "#/", null, false, 'data-goto="steps"'], ["Корзина", "#/cart", cart.length ? cartPieces() + " шт." : null], ["Весь каталог", "#/catalog", READY ? fmt(availCount()) : null],
      ["Мужское", catHref({ gender: "men" })], ["Женское", catHref({ gender: "women" })], ["Новинки", "#/catalog?sort=new"],
      ["Скидки от 50%", "#/catalog?disc=50"], ["Бренды", "#/brands", READY ? brandCounts().length : null]]);
    if (READY) {
      html += "<h3>Категории</h3>" + links(typeCounts().map(function (t) { return [cap(t[0]), catHref({ type: t[0] }), fmt(t[1])]; }));
    }
    html += "<h3>Покупателям</h3>" + links(PAGE_ORDER.map(function (k) { return [PAGES[k].title, "#/" + k]; }));
    var base = contactBase(), tel = phoneHref();
    if (base) html += '<a class="btn lg" href="' + esc(base) + '" target="_blank" rel="noopener noreferrer">Написать нам</a>';
    if (tel) html += '<a class="btn ghost lg" href="' + esc(tel) + '">' + ICON_PHONE + "Позвонить</a>";
    els.drawerBody.innerHTML = html;
  }

