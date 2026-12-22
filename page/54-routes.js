  /* ---------- маршруты ---------- */
  function setTitleFor(name) {
    var n = siteName(), t;
    if (name === "catalog") t = titled(catTitleText());
    else if (name === "brands") t = titled("Бренды");
    else if (ORIGIN_ROUTE[name]) t = titled(ORIGIN[ORIGIN_ROUTE[name]] + (coll.gender ? " · " + GENDERS[coll.gender] : ""));
    else if (name === "cart") t = titled("Корзина");
    else if (name === "checkout") t = titled("Оформление заказа");
    else if (name === "admin/lookup") t = titled("Разбор заказа");
    else if (PAGES[name]) t = titled(PAGES[name].title);
    else t = n ? n + " — " + siteTagline() : siteTagline();
    baseTitle = isDemo ? t + " (демо)" : t;
    if (!pv.cur) document.title = baseTitle;
  }

  function markNav(r) {
    var key = r.name;
    if (r.name === "catalog") {
      var types = r.params.getAll("type"), keys = Array.from(r.params.keys()), og = (r.params.get("origin") || "").toLowerCase();
      if (ORIGIN_ROUTE[og]) key = og;                      // каталог одной страны — подсвечен её раздел
      else if (r.params.get("sort") === "new" && keys.length === 1) key = "new";
      else if (r.params.get("disc") && keys.length === 1) key = "sale";
      else if (types.length === 1 && keys.length === 1) key = "type:" + types[0];
    }
    document.querySelectorAll("#mainNav a").forEach(function (a) {
      if (a.getAttribute("data-nav") === key) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function showView(r, noScroll) {
    var name = r.name;
    if (r.redirect) {
      try { history.replaceState(history.state, "", r.id ? "#/?p=" + encodeURIComponent(r.id) : location.pathname + location.search); } catch (e) { /* file:// */ }
    }
    var changed = name !== curView && !noScroll;
    curView = name;
    els.viewHome.hidden = name !== "home";
    els.viewCatalog.hidden = name !== "catalog";
    els.viewColl.hidden = !ORIGIN_ROUTE[name];
    els.viewPage.hidden = name === "home" || name === "catalog" || !!ORIGIN_ROUTE[name];
    if (name === "home") { renderHome(); heroPlay(); }
    else if (ORIGIN_ROUTE[name]) renderCollection(r);
    else if (name === "catalog") boostCards();
    else if (name === "brands") renderBrandsPage();
    else if (name === "cart") renderCartPage();
    else if (name === "checkout") {
      if (changed) { co.error = ""; co.fallback = null; if (co.result && cart.length) co.result = null; }
      if (changed && cart.length && !co.result) track({ t: "co" });   // воронка: открыли оформление с вещами
      renderCheckout();
    }
    else if (name === "admin/lookup") renderLookupView();
    else if (PAGES[name]) renderPage(name);
    markNav(r);
    setTitleFor(name);
    if (changed) window.scrollTo(0, 0);
    if (gotoSteps && name === "home") { gotoSteps = false; scrollToSteps(false); }   // «Как заказать» с другой страницы
    else if (name !== "home") gotoSteps = false;
    tgSoon();                              // кнопки Telegram («Назад», главная) — под новую страницу
  }

  // «Как заказать» (шапка, меню): раздел «Как мы работаем» на главной. На главной — плавная прокрутка; с другой
  // страницы — переход на главную, и новая страница сразу открывается на разделе (смена страниц — тот же мягкий
  // переход View Transitions, без долгой прокрутки через всю главную). Фокус — на заголовок раздела.
  var gotoSteps = false;
  function goSteps() {
    if (curView === "home" && !routeVT) {
      if (pv.cur) requestClose();
      scrollToSteps(true);
      return;
    }
    gotoSteps = true;
    location.hash = "#/";
  }
  function scrollToSteps(smooth) {
    var sec = $("steps"), h = $("stepsTitle");
    if (!sec || sec.hidden) return;
    sec.scrollIntoView({ block: "start", behavior: smooth && MO ? "smooth" : "auto" });
    if (h) h.focus({ preventScroll: true });
    if (!smooth) holdSteps(sec);
  }
  // главная могла открыться впервые: ленты и плитки над разделом дорисовываются в простое и сдвигают его вниз —
  // до первого действия покупателя (колесо, касание, клавиша) или 4 с раздел держится на месте
  function holdSteps(sec) {
    if (!window.ResizeObserver) return;
    var t0 = performance.now(), ro = null;
    var stop = function () {
      if (ro) ro.disconnect();
      ro = null;
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (ev) { window.removeEventListener(ev, stop, true); });
    };
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (ev) { window.addEventListener(ev, stop, { capture: true, passive: true }); });
    ro = new ResizeObserver(function () {
      if (performance.now() - t0 > 4000 || curView !== "home") { stop(); return; }
      var top = sec.getBoundingClientRect().top, want = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      if (Math.abs(top - want) > 2) window.scrollBy(0, top - want);
    });
    ro.observe(els.viewHome);
  }

  // адрес изменился (Назад/Вперёд, ссылка, ручная правка): страница, фильтры и открытый товар — по адресу.
  // Смена страницы (главная ↔ каталог ↔ страницы) — мягкий переход через View Transitions, где он есть
  var routeVT = null;
  function syncFromUrl() {
    var r = parseRoute();
    if (curView && r.name !== curView && !pv.cur && !inVT && canVT()) {
      if (routeVT) return;                 // переход уже запрошен: колбэк прочтёт свежий адрес
      document.documentElement.setAttribute("data-vt", "route");
      var vt = routeVT = document.startViewTransition(function () {
        routeVT = null;
        inVT = true;
        try { syncNow(); } finally { inVT = false; }
      });
      var done = endVT("route");
      vt.finished.then(done, done);
      if (vt.ready) vt.ready.catch(function () { /* переход пропущен (вкладка скрыта, перезагрузка) — это не ошибка */ });
      return;
    }
    syncNow();
  }

  function syncNow() {
    var r = parseRoute();
    closeDrawer(false);
    if (r.redirect && r.name === curView) showView(r, true);
    if (r.name !== curView) showView(r);
    else { markNav(r); if (ORIGIN_ROUTE[r.name]) { renderCollection(r); setTitleFor(r.name); } }   // та же коллекция, другой пол
    if (!READY) return;
    if (r.name === "catalog" && r.key !== lastFilterKey) {
      lastFilterKey = r.key;
      readHash(r.params);
      syncControls();
      apply({ keepHash: true });
    } else if (r.name === "catalog" && catalogStale) {
      catalogStale = false;
      refreshCatalog();             // выдача, собранная по «голове» на главной, — по всему пришедшему каталогу
    }
    if (r.id) {
      var p = byId.get(r.id) || byId.get(r.id.toUpperCase());
      if (p) {
        waitId = "";
        openProduct(p, true);
        var st = history.state;
        pv.depth = st && st.pv === p._code && st.d ? st.d : 0;
        if (els.pvStage.classList.contains("full") && !(st && st.fs)) toggleFull(false);   // «Назад» из просмотра во весь экран
      } else if (!ALL) {
        // каталог ещё догружается: просим часть с этим товаром вне очереди и откроем его, как только придёт
        waitId = r.id.toUpperCase();
        askShard(waitId);
        prefetchDetailId(waitId);
      } else {
        waitId = "";
        closeProduct();
        writeHash();
        toast("Товара {code} уже нет в каталоге", r.id.slice(0, 20));
      }
    } else { waitId = ""; closeProduct(); }
  }
  var waitId = "";         // товар из ссылки, которого ещё нет среди загруженных частей

  function onPopState() {
    if (popLayer()) return;              // сначала закрываются панель фильтров и меню (как окно товара)
    syncFromUrl();
  }

