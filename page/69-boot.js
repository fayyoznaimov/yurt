  /* ---------- старт ---------- */
  // products.js (старый путь): normalize порциями, чтобы не добавлять к разбору скрипта ещё одну длинную задачу
  function normalizeAll(raw) {
    var out = [], i = 0;
    return new Promise(function (resolve) {
      (function step() {
        var end = Math.min(raw.length, i + 2000);
        for (; i < end; i++) { var p = normalize(raw[i], i); if (p) out.push(p); }
        if (i >= raw.length) { resolve(out); return; }
        nextTask().then(step);
      })();
    });
  }

  // запуск витрины — короткими шагами с передачей потока браузеру между ними (ни одной задачи > 100 мс)
  function start(res) {
    var data = res.data;
    isDemo = !!res.demo;
    SITE = data.site || {};
    SUMMARY = data.summary || {};
    if (data.img && data.img.base) self.__IMG = data.img;               // products.js / products.json со своим хостом фото
    if (!res.sharded) { ALL = true; COMPLETE = true; FACETS = null; }    // весь каталог пришёл одним файлом
    if (!loadStats.via) loadStats.via = "script";
    var L = window.__YL || {}, steps = L.steps = [];
    var timed = function (name, fn) {          // ?perf=1: длительность каждого шага (каждый — отдельная задача)
      return function (x) { var t = performance.now(), r = fn(x); steps.push([name, Math.round((performance.now() - t) * 10) / 10]); return r; };
    };
    return (res.normalized ? Promise.resolve(data.products) : normalizeAll(data.products)).then(timed("index", function (list) {
      products = list;
      products.forEach(function (p, i) {
        p._i = i;
        if (!byId.has(p._code)) byId.set(p._code, p);
        if (!byId.has(p._code.toUpperCase())) byId.set(p._code.toUpperCase(), p);
      });
      // что есть в этой сборке: r («Рекомендуем»), zk (ключи размеров), cg (группы цвета). Старая — как раньше
      var dict = MAN && MAN.dict;
      HAS_R = products.some(function (p) { return p._r > 0; });
      R_MAX = products.reduce(function (a, p) { return Math.max(a, p._r); }, 0) || 1;
      HAS_ZK = dict ? !!dict.zk : products.some(function (p) { return Array.isArray(p.zk); });
      HAS_CG = dict ? !!dict.cgroup : products.some(function (p) { return typeof p.cg === "number"; });
      if (dict && Array.isArray(dict.cgroup) && dict.cgroup.length) CGROUP = dict.cgroup;
      R_KNOWN = true;
      if (!HAS_R) { DEFAULT_SORT = "disc"; if (state.sort === "rec") state.sort = "disc"; }
      renderSortOptions();
      if (!MAN) preconnect(products.slice(0, 300).map(function (p) { return p._imgs[0]; }));
      return loadAdminExtra();
    })).then(nextTask).then(timed("options", function () {
      buildOptions();
      PL.step(0.985);
    })).then(nextTask).then(timed("header", function () {
      renderHeader(res.demo);
    })).then(nextTask).then(timed("filters", function () {
      buildFilters();
      bind();
    })).then(nextTask).then(timed("sort", function () {
      var r = parseRoute();
      if (r.name === "catalog") readHash(r.params);
      sortedProducts(state.sort);          // сортировка 22 тыс. — отдельным шагом
    })).then(nextTask).then(timed("chrome", function () {
      READY = true;
      revalidateCart();
      renderChrome();
      els.grid.removeAttribute("aria-busy");
      document.body.classList.remove("loading");
    })).then(nextTask).then(timed("catalog", function () {
      var r = parseRoute();
      if (r.name === "catalog") {
        readHash(r.params);
        syncControls();
        lastFilterKey = r.key;
        apply({ keepHash: true });
      } else {
        readHash(new URLSearchParams());   // каталог нарисуется при входе в него или в простое (prepCatalog)
        lastFilterKey = null;
      }
    })).then(nextTask).then(timed("view", function () {
      // части, разобранные за время запуска (часть товара из прямой ссылки — первой), — в каталог до показа
      START_DONE = true;
      FEED.pending.splice(0).forEach(addProducts);
      var r = parseRoute();
      showView(r, true);           // перерисовать текущую страницу уже с товарами, без прокрутки наверх
      if (r.id) syncFromUrl();     // прямая ссылка на товар: #/?p=K7F3Q2M (заставка уходит поверх открытого окна)
      loadStats.readyMs = Math.round(performance.now() - (L.t0 || 0));
      PL.finish(false, !ALL);
      updateLoadNote();
      if (ALL) perfReport(); else checkAll();
      idle(warmTokens);            // основы для поиска — заранее, в простое, порциями (первый поиск — без задержки)
    }));
  }

  // ?perf=1: сводка в консоль (и window.__YL.report) — первая отрисовка, готовность, длинные задачи
  function perfReport() {
    var L = window.__YL;
    if (!L || !L.gaps) return;
    setTimeout(function () {
      var paint = function (n) { var e = performance.getEntriesByName(n)[0]; return e ? Math.round(e.startTime) : null; };
      var msg = (L.msg || []).filter(function (x) { return x[0] === "chunk"; }).map(function (x) { return x[1]; });
      var mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e5) / 10 : null;
      L.report = {
        mode: L.mode, via: loadStats.via, readyMs: loadStats.readyMs, allMs: loadStats.allMs || loadStats.readyMs, products: products.length,
        heapMB: mem, fp: paint("first-paint"), fcp: paint("first-contentful-paint"),
        shards: loadStats.shards, indexBytes: loadStats.indexBytes, headDlMs: loadStats.headDlMs, headParseMs: loadStats.headParseMs, workerParseMaxMs: loadStats.parseMax,
        bytes: loadStats.bytes, dlMs: loadStats.dlMs, workerParseMs: loadStats.parseMs, chunks: loadStats.chunks,
        chunkNormalizeMaxMs: loadStats.chunkMax, chunkMessageMaxMs: msg.length ? Math.max.apply(null, msg) : null,
        slices: loadStats.slices, steps: L.steps, idle: L.idle, progress: L.prog, longTasks: L.lt, maxLongTask: (L.lt || []).reduce(function (a, g) { return Math.max(a, g[1]); }, 0),
        gaps: L.gaps, maxGap: L.gaps.reduce(function (a, g) { return Math.max(a, g[1]); }, 0)
      };
      if (window.console) console.info("[perf]", JSON.stringify(L.report));
    }, 2500);
  }

  function fail(err) {
    PL.finish(true);
    els.grid.innerHTML = "";
    els.grid.removeAttribute("aria-busy");
    els.meta.textContent = "Каталог не загрузился. Обновите страницу через минуту.";
    $("railsTop").innerHTML = "";
    $("seasonHome").innerHTML = "";
    $("brandGrid").closest("section").hidden = true;
    if (ADMIN) {
      els.empty.innerHTML = "<h2>Нет данных</h2><p>Рядом с index.html нет products.js / products.json. Запустите <code>python run.py</code>. " +
        "Ошибка: " + esc(err && err.message) + "</p>";
      els.empty.hidden = false;
    }
    if (window.console) console.error(err);
  }

  // первый экран — сразу: тексты продавца, знак, главная с заглушками; товары догружаются следом
  CONTENT = window.SITE_CONTENT && typeof window.SITE_CONTENT === "object" ? window.SITE_CONTENT : {};
  renderSortOptions();
  placeQuick();                // «Для кого» и категории: телефон — над сеткой, компьютер — в боковой колонке
  if (mobile.addEventListener) mobile.addEventListener("change", placeQuick); else mobile.addListener(placeQuick);
  renderChrome();
  bindChrome();
  bindShop();
  updateCartBadge();
  loadBrands();
  window.addEventListener("popstate", onPopState);
  funnelInit();                // метка источника из адреса (и убрать её из адреса) — до роутера; события, корзина Mini App
  window.addEventListener("hashchange", syncFromUrl);
  // герой за экраном — медленные анимации фото на паузе
  if (MO && "IntersectionObserver" in window) {
    new IntersectionObserver(function (en) {
      var on = en[0].isIntersecting;
      $("hero").classList.toggle("paused", !on);
      if (on) { window.addEventListener("scroll", heroScroll, { passive: true }); heroScroll(); }
      else window.removeEventListener("scroll", heroScroll);
    }).observe($("hero"));
    bindMagnet();
    entryParallax($("hero"));
  }
  entryLetters($("hero"));
  armReveal(document.querySelectorAll(".rv:not(.in)"));
  showView(parseRoute());
  tgBoot();                    // внутри Telegram — Mini App (кнопки, «Назад», тема); в браузере ничего не меняет
  refreshContent();
  loadAdminModule();           // только ?admin=1: site/admin/admin.js — параллельно с каталогом
  loadData().then(start).catch(fail);
})();
