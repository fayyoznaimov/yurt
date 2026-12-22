  /* ====================================================================
     TELEGRAM MINI APP — только внутри Telegram: есть window.Telegram.WebApp и непустой initData. Параметры запуска
     в адресе разбирает и убирает скрипт в <head> (он же подключает telegram-web-app.js и открывает товар из
     start_param). Здесь: ready + expand; шапка, фон и нижняя панель окна Telegram — фон IPAK (--paper) в теме
     Telegram (colorScheme → классы tg-dark / tg-light, вся страница в той же теме); высота видимой части
     (viewportStableHeight) — CSS-переменная --tg-vh вместо 100vh; «Назад» Telegram — когда открыто окно товара,
     фильтры, меню или страница не главная; главная кнопка Telegram повторяет главную кнопку страницы (кнопки
     страницы остаются): окно товара с выбранным размером — «Заказать · цена сум» (в корзину и к оформлению),
     корзина — «Оформить заказ», оформление — «Отправить заказ», в остальных местах скрыта; ссылки t.me —
     openTelegramLink (в самом Telegram), другие внешние — openLink. В обычном браузере TG.on = false и все tg*
     ничего не делают. Каждый вызов Telegram — в tgCall: ошибка API не ломает сайт.
     ==================================================================== */
  var TG = { on: false, W: null, back: null, backOk: false, hapticOk: false, mainSig: null, mainAct: null, q: false, colors: null, backTimer: 0 };
  function tgVer(v) { try { return !!(TG.W && TG.W.isVersionAtLeast && TG.W.isVersionAtLeast(v)); } catch (e) { return false; } }
  function tgCall(fn) { try { fn(); } catch (e) { if (window.console) console.warn("[telegram]", (e && e.message) || e); } }
  // telegram-web-app.js ещё грузится — подождать; нет его или initData пуст — обычный сайт (снять классы из <head>)
  function tgBoot() {
    var T = window.__TG || {};
    var go = function () {
      var W = window.Telegram && window.Telegram.WebApp;
      if (W && typeof W.initData === "string" && W.initData) tgInit(W); else tgOff();
    };
    if (T.loading) T.cb = go; else go();
  }
  function tgOff() {
    TG.on = false;
    var d = document.documentElement;
    d.classList.remove("tg", "tg-dark", "tg-light");
    d.style.removeProperty("--tg-vh");
  }
  function tgInit(W) {
    if (TG.on) return;
    TG.on = true;
    TG.W = W;
    TG.backOk = tgVer("6.1") && !!W.BackButton;
    TG.hapticOk = tgVer("6.1") && !!W.HapticFeedback;
    document.documentElement.classList.add("tg");
    tgCall(function () { W.ready(); });
    tgCall(function () { W.expand(); });
    tgTheme();
    tgViewport();
    tgCall(function () {
      W.onEvent("themeChanged", tgTheme);
      W.onEvent("viewportChanged", function (ev) { if (!ev || ev.isStateStable !== false) tgViewport(); });
    });
    window.addEventListener("resize", debounce(tgViewport, 120));
    tgCall(function () { W.MainButton.onClick(tgMainClick); });
    if (TG.backOk) tgCall(function () { W.BackButton.onClick(tgBack); });
    document.addEventListener("click", tgOnLink);
    // параметры Telegram остались в адресе (в <head> не было sessionStorage) — убрать теперь, скрипт Telegram их прочёл
    if (location.hash.indexOf("tgWebApp") >= 0 && window.__TG && window.__TG.strip) {
      var h = window.__TG.strip(location.hash.replace(/^#/, ""));
      try { history.replaceState(history.state, "", location.pathname + location.search + (h ? "#" + h : "")); } catch (e) { /* file:// */ }
    }
    var nm = $("coName");                  // форма оформления уже открыта, имя пустое — из профиля Telegram
    if (nm && !nm.value) nm.value = tgFirstName();
    tgStartParam(W);
    tgSync();
  }
  // start_param «p_КОД» — тот же путь, что #/catalog?p=КОД. Обычно товар уже открыл скрипт в <head> (по адресу);
  // здесь — если параметр пришёл только в initDataUnsafe. Один раз за сессию
  function tgStartParam(W) {
    var sp = "", m, done = null;
    try { sp = String((W.initDataUnsafe && W.initDataUnsafe.start_param) || ""); } catch (e) { sp = ""; }
    srcStart(sp);                          // «s_метка» / «p_КОД-s_метка» — метка источника (воронка)
    if (!(m = /^p_([A-Za-z0-9]{7})(?:-s_[A-Za-z0-9_]{1,32})?$/.exec(sp)) || (window.__TG && window.__TG.start === sp)) return;
    try { done = sessionStorage.getItem("shop.tgStart.v1"); } catch (e) { done = null; }
    if (done === sp) return;
    try { sessionStorage.setItem("shop.tgStart.v1", sp); } catch (e) { /* без sessionStorage — откроется и после перезагрузки */ }
    var url = "#/catalog?p=" + m[1];
    try { history.replaceState(history.state, "", url); } catch (e) { location.hash = url; return; }
    syncFromUrl();
  }
  function tgHex(v) {
    v = String(v || "").trim();
    if (/^#[0-9a-f]{3}$/i.test(v)) v = "#" + v.charAt(1) + v.charAt(1) + v.charAt(2) + v.charAt(2) + v.charAt(3) + v.charAt(3);
    return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : "";
  }
  // тема Telegram (colorScheme): классы tg-dark / tg-light — страница в той же теме (см. блок тёмной темы в CSS);
  // шапка, фон и нижняя панель окна Telegram — фон страницы (--paper), главная кнопка — кобальт (--cobalt / --on-cobalt)
  function tgTheme() {
    if (!TG.on) return;
    var W = TG.W, d = document.documentElement, dark = W.colorScheme === "dark";
    d.classList.toggle("tg-dark", dark);
    d.classList.toggle("tg-light", !dark);
    var cs = getComputedStyle(d), paper = tgHex(cs.getPropertyValue("--paper"));
    TG.colors = { btn: tgHex(cs.getPropertyValue("--cobalt")), text: tgHex(cs.getPropertyValue("--on-cobalt")) };
    if (paper && tgVer("6.1")) {
      // до версии 6.9 шапка принимает только ключ темы Telegram, не цвет
      tgCall(function () { W.setHeaderColor(tgVer("6.9") ? paper : "bg_color"); });
      tgCall(function () { W.setBackgroundColor(paper); });
    }
    if (paper && tgVer("7.10") && W.setBottomBarColor) tgCall(function () { W.setBottomBarColor(paper); });
    TG.mainSig = null;                     // цвета главной кнопки — заново
    tgSync();
  }
  // видимая часть не бывает выше самого окна: больше window.innerHeight — значит, высота устарела (клавиатура и т. п.)
  function tgViewport() {
    if (!TG.on) return;
    var h = Number(TG.W.viewportStableHeight) || 0, ih = window.innerHeight || 0;
    if (ih && (!h || h > ih)) h = ih;
    if (h > 0) document.documentElement.style.setProperty("--tg-vh", Math.round(h) + "px");
  }
  // состояние кнопок Telegram — после текущих изменений страницы (одна сверка на задачу)
  function tgSoon() {
    if (!TG || !TG.on || TG.q) return;
    TG.q = true;
    Promise.resolve().then(function () { TG.q = false; tgSync(); });
  }
  function tgSync() {
    if (!TG.on) return;
    var W = TG.W;
    var back = !!pv.cur || els.filters.classList.contains("open") || !els.drawer.hidden || !!(curView && curView !== "home");
    if (TG.backOk && back !== TG.back) {
      TG.back = back;
      tgCall(function () { if (back) W.BackButton.show(); else W.BackButton.hide(); });
    }
    var m = tgMain(), c = TG.colors || {};
    TG.mainAct = m ? m.act : null;
    var sig = m ? [m.text, m.busy ? 1 : 0, c.btn, c.text].join("|") : "";
    if (sig === TG.mainSig) return;
    TG.mainSig = sig;
    tgCall(function () {
      var B = W.MainButton;
      if (!m) { B.hideProgress(); B.hide(); return; }
      var p = { text: m.text, is_active: !m.busy, is_visible: true };
      if (c.btn) p.color = c.btn;
      if (c.text) p.text_color = c.text;
      B.setParams(p);
      if (m.busy) B.showProgress(false); else B.hideProgress();
    });
  }
  // что делает главная кнопка Telegram сейчас (null — скрыта): те же условия, что у главной кнопки страницы
  function tgMain() {
    if (!els.drawer.hidden || els.filters.classList.contains("open")) return null;
    if (pv.cur) {
      var p = pv.cur;
      if (p._out || els.pvStage.classList.contains("full")) return null;
      if (pv.added) return { text: "Оформить заказ · " + cartPieces() + NBSP + "шт.", act: function () { location.hash = checkoutHref(); } };
      if (sizeMissing(p)) return null;     // размер не выбран — кнопки нет (выбор размера — на странице)
      return { text: "Заказать · " + fmt(p._price * pv.qty) + NBSP + "сум", act: tgOrderNow };
    }
    if (curView === "cart") {
      var t = cartTotals();
      return cart.length && READY && t.pcs && !t.blockers && !cartWaiting() ? { text: "Оформить заказ", act: function () { location.hash = "#/checkout"; } } : null;
    }
    if (curView === "checkout" && !co.result && $("coForm") && ordersOpen()) {
      return { text: "Отправить заказ", busy: co.busy, act: function () { var b = $("coSubmit"); if (b && !b.disabled && !co.busy) b.click(); } };
    }
    return null;
  }
  function tgMainClick() { if (TG.mainAct) TG.mainAct(); }
  // «Заказать · цена»: эта вещь с выбранным размером — в корзину (если её там ещё нет) и сразу к оформлению
  function tgOrderNow() {
    var p = pv.cur;
    if (!p || p._out) return;
    if (sizeMissing(p)) { needSize(); return; }
    var size = pv.size || "";
    var has = cart.some(function (l) { return l.id === p._code && l.size === size; });
    if (has) tgHaptic("light");
    else if (!addToCart(p, size, pv.qty)) return;
    location.hash = cartTotals().blockers ? "#/cart" : "#/checkout";
  }
  // «Назад» Telegram: фото во весь экран → окно товара → фильтры → меню (у них своя запись в истории — закрываются
  // через history.back()), иначе history.back(). С первой записи Mini App (tg0 — ставит скрипт в <head>) назад
  // некуда (а в веб-версии Telegram history.back() увёл бы чат) — на главную
  function tgBack() {
    if (els.pvStage.classList.contains("full")) { requestUnfull(); return; }
    if (pv.cur) { requestClose(); return; }
    if (els.filters.classList.contains("open")) { requestCloseSheet(); return; }
    if (!els.drawer.hidden) { requestCloseDrawer(); return; }
    if (!curView || curView === "home") return;
    var st = history.state;
    if (st && st.tg0) { tgHome(); return; }
    var at = location.href;
    history.back();
    clearTimeout(TG.backTimer);
    TG.backTimer = setTimeout(function () { if (location.href === at && curView !== "home") tgHome(); }, 450);
  }
  function tgHome() {
    try { history.replaceState(history.state, "", location.pathname + location.search); } catch (e) { location.hash = "#/"; return; }
    syncFromUrl();
  }
  // ссылки внутри Telegram: t.me — в самом Telegram (openTelegramLink, Mini App не закрывается), другие внешние — openLink
  function tgOnLink(e) {
    if (!TG.on || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var href = a.href || "";
    if (/^https?:\/\/(www\.)?(t|telegram)\.me\//i.test(href)) { e.preventDefault(); tgOpenTg(href); return; }
    if (/^https?:/i.test(href) && a.target === "_blank" && a.origin !== location.origin) {
      e.preventDefault();
      tgCall(function () { TG.W.openLink(href); });
    }
  }
  function tgOpenTg(href) {
    var u = String(href).replace(/^https?:\/\/(www\.)?(t|telegram)\.me\//i, "https://t.me/");
    try { TG.W.openTelegramLink(u); return true; } catch (e) {
      tgCall(function () { TG.W.openLink(u); });
      return false;
    }
  }
  function tgHaptic(kind) {
    if (!TG || !TG.on || !TG.hapticOk) return;
    tgCall(function () {
      var H = TG.W.HapticFeedback;
      if (kind === "success" || kind === "error" || kind === "warning") H.notificationOccurred(kind); else H.impactOccurred(kind || "light");
    });
  }
  // имя из профиля Telegram (только подсказка в пустом поле — покупатель может исправить)
  function tgFirstName() {
    if (!TG || !TG.on) return "";
    try {
      var u = TG.W.initDataUnsafe && TG.W.initDataUnsafe.user;
      return u && typeof u.first_name === "string" ? u.first_name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    } catch (e) { return ""; }
  }
  // сырой initData для order_api.py (tg_init_data): сервер проверяет подпись; initDataUnsafe не отправляем
  function tgInitData() {
    if (!TG || !TG.on) return "";
    var d = TG.W.initData;
    return typeof d === "string" && d.length > 0 && d.length <= 4096 ? d : "";
  }

