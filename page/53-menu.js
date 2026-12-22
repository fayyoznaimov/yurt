  /* ---------- мобильная панель фильтров ---------- */
  var mobile = window.matchMedia("(max-width: 899.98px)");
  var lastFocus = null;

  /* ---------- «Назад» на телефоне: панель фильтров и меню — своя запись в истории ----------
     Открытие добавляет запись (тот же адрес, state.ui); системная «Назад» закрывает панель, а не уводит со страницы.
     Крестик, фон, Esc, «Показать» — тоже через history.back() (запись не остаётся висеть), с запасным таймером,
     как у окна товара. Закрытие доделывает onPopState: uiAfter — что сделать после закрытия (фокус, прокрутка, переход) */
  var uiLayer = "", uiAfter = null, uiTimer = 0;
  function pushLayer(kind) {
    if (uiLayer) return;
    try { history.pushState({ ui: kind }, "", location.href); uiLayer = kind; } catch (e) { /* file:// — без записи */ }
  }
  function closeLayer(kind, fn) {
    var st = history.state;
    if (uiLayer === kind && st && st.ui === kind) {
      uiAfter = fn;
      clearTimeout(uiTimer);
      // «назад» не сработал (нет записи) — закрываем сами
      uiTimer = setTimeout(function () { if (uiAfter === fn) { uiAfter = null; uiLayer = ""; fn(); } }, 450);
      history.back();
      return;
    }
    uiLayer = "";
    fn();
  }
  // popstate, пока открыта панель или меню: закрыть их и остаться на странице. Под записью панели лежит адрес
  // до её открытия — вернуть в него текущие фильтры (выбранные в панели не теряются)
  function popLayer() {
    var sheetOpen = els.filters.classList.contains("open"), drawerOpen = !els.drawer.hidden;
    if (!sheetOpen && !drawerOpen && !uiAfter) return false;
    var fn = uiAfter;
    uiAfter = null; uiLayer = ""; clearTimeout(uiTimer);
    if (fn) fn();
    else { if (sheetOpen) closeSheet(); if (drawerOpen) closeDrawer(); }
    if (sheetOpen) writeHash();
    return true;
  }
  function requestCloseSheet(fn) { closeLayer("sheet", fn || function () { closeSheet(); }); }
  function requestCloseDrawer(fn) { closeLayer("drawer", fn || function () { closeDrawer(); }); }

  function openSheet() {
    if (els.filters.classList.contains("open")) return;
    lastFocus = document.activeElement;
    els.filters.classList.add("open");
    els.filters.setAttribute("role", "dialog");
    els.filters.setAttribute("aria-modal", "true");
    els.openFilters.setAttribute("aria-expanded", "true");
    els.scrim.hidden = false;
    requestAnimationFrame(function () { els.scrim.classList.add("show"); });
    document.body.classList.add("lock");
    els.closeFilters.focus();
    pushLayer("sheet");
    tgSoon();
  }

  function closeSheet(restoreFocus) {
    if (!els.filters.classList.contains("open")) return;
    els.filters.classList.remove("open");
    els.filters.removeAttribute("role");
    els.filters.removeAttribute("aria-modal");
    els.openFilters.setAttribute("aria-expanded", "false");
    els.scrim.classList.remove("show");
    els.scrim.hidden = true;
    document.body.classList.remove("lock");
    tgSoon();
    if (restoreFocus !== false) {
      var f = lastFocus && lastFocus !== document.body && document.contains(lastFocus) ? lastFocus : els.openFilters;
      if (f && f.focus) f.focus({ preventScroll: true });
    }
  }

  function trapFocus(e) {
    if (e.key === "Escape") { if (els.filters.classList.contains("open")) requestCloseSheet(); return; }
    if (e.key !== "Tab" || !els.filters.classList.contains("open")) return;
    var f = Array.prototype.filter.call(
      els.filters.querySelectorAll("button, input, select, a[href]"),
      function (x) { return !x.disabled && x.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- меню и поиск в шапке ---------- */
  var drawerFocus = null;
  function openDrawer() {
    if (!els.drawer.hidden) return;
    drawerFocus = document.activeElement;
    els.drawer.hidden = false;
    els.menuBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("lock");
    els.drawerPanel.focus({ preventScroll: true });
    pushLayer("drawer");
    tgSoon();
  }
  function closeDrawer(restore) {
    if (els.drawer.hidden) return;
    els.drawer.hidden = true;
    els.menuBtn.setAttribute("aria-expanded", "false");
    document.body.classList.remove("lock");
    tgSoon();
    if (restore !== false && drawerFocus && drawerFocus.focus) drawerFocus.focus({ preventScroll: true });
  }
  function toggleMSearch(open) {
    els.mSearch.hidden = !open;
    els.searchToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) els.mq.focus();
  }
  function goSearch(q) {
    q = String(q || "").trim().slice(0, 80);
    toggleMSearch(false);
    sgClose();
    if (q) saveRecent(q);
    if (curView === "catalog" && READY) {
      state.q = q;
      els.hq.value = q;
      els.mq.value = q;
      apply();
      // набрали слово при старых фильтрах («обувь» + «рубашка») и вышло пусто — ищем по всему каталогу, фильтры снимаем
      if (q && !filtered.length && ALL && activeCount() > 1) {
        var so = state.sort;
        state = freshState(); state.sort = so; state.q = q;
        syncControls();
        apply();
        if (filtered.length) toast("С прежними фильтрами ничего не нашлось — показываем по всему каталогу");
      }
      $("main").scrollIntoView({ block: "start" });
      return;
    }
    location.hash = "#/catalog" + (q ? "?q=" + encodeURIComponent(q) : "");
  }

  /* ---------- подсказки под полем поиска ----------
     С 2 букв: бренды (и по-русски: «бо» -> Boss, Boggi Milano) с числом вещей в наличии, категории и виды вещей,
     пары «бренд · категория», последние 3 запроса (localStorage). Выбор подсказки ставит фильтры (бренд, категорию),
     а не набранный текст. Пустое поле — последние запросы. До 8 строк по 44 px. */
  var RECENT_KEY = "shop.recentQ.v1";
  function recentList() {
    try {
      var a = JSON.parse(lsGet(RECENT_KEY) || "[]");
      return Array.isArray(a) ? a.filter(function (x) { return typeof x === "string" && x; }).slice(0, 3) : [];
    } catch (e) { return []; }
  }
  function saveRecent(q) {
    q = String(q || "").trim().slice(0, 80);
    if (!q) return;
    var a = recentList().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    a.unshift(q);
    lsSet(RECENT_KEY, JSON.stringify(a.slice(0, 3)));
  }
  var SGD = { n: -1 };
  function sgData() {
    if (SGD.n === products.length && SGD.brands) return SGD;
    var counts = new Map(brandCounts()), list = [], bt = new Map();
    options.brands.forEach(function (b) {
      var w = brandWords(b), keys = [w.join(" "), w.join("")].concat(w);
      ALIAS.forEach(function (canon, k) { if (canon.every(function (c) { return w.indexOf(c) >= 0 || w.join("") === c; })) keys.push(k); });
      list.push({ brand: b, keys: keys, n: counts.get(b) || 0 });
    });
    availList().forEach(function (p) { var k = p._brand + "\u0001" + p._type; bt.set(k, (bt.get(k) || 0) + 1); });
    SGD = { n: products.length, brands: list, bt: bt, kind: new Map(), types: new Map(typeCounts()) };
    return SGD;
  }
  // бренды по началу ключа (exact — ключ целиком); больше вещей — выше
  function sgBrands(D, q, exact) {
    return D.brands.filter(function (b) {
      return b.n > 0 && b.keys.some(function (k) { return exact ? k === q : k.indexOf(q) === 0; });
    }).sort(function (a, b) { return b.n - a.n; });
  }
  // категории (по началу слова названия) и виды вещей (по словам запроса синонимов)
  function sgKinds(D, q) {
    var out = [], seen = {};
    options.types.forEach(function (t) {
      if (t === OTHER || !D.types.get(t)) return;
      var n = normQ(t);
      if (n.indexOf(q) === 0 || n.split(" ").some(function (w) { return w.length > 2 && w.indexOf(q) === 0; })) { out.push({ type: t, label: cap(t) }); seen[t] = 1; }
    });
    SYN_ENT.forEach(function (e) {
      if (!e.keys.some(function (k) { return k.indexOf(q) === 0; })) return;
      var type = e.types.length === 1 && options.types.indexOf(e.types[0]) >= 0 ? e.types[0] : "";
      if (!e.stems.length || (type && stemRu(normQ(type)) === stemRu(normQ(e.label)))) {     // слово = вся категория
        if (type && !seen[type] && D.types.get(type)) { out.push({ type: type, label: cap(type) }); seen[type] = 1; }
        return;
      }
      if (!out.some(function (x) { return x.ent === e; })) out.push({ type: type, q: e.label, label: cap(e.label), ent: e });
    });
    return out;
  }
  // сколько вещей в наличии у вида (по основам названий), у бренда — только его
  function sgCount(D, x, brand) {
    if (!x.ent) return brand ? D.bt.get(brand + "\u0001" + x.type) || 0 : D.types.get(x.type) || 0;
    var key = x.ent.n + "\u0001" + (brand || ""), c = D.kind.get(key);
    if (c != null) return c;
    buildTokens();
    var ids = [];
    x.ent.stems.forEach(function (s) { var id = TK.get(s); if (id != null) ids.push(id); });
    var m = maskOf(ids), list = availList();
    c = 0;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (brand && p._brand !== brand) continue;
      if (x.type && p._type !== x.type) continue;
      var tk = p._tk || tokensOf(p);
      for (var j = 0; j < tk.length; j++) if (m[tk[j]]) { c++; break; }
    }
    D.kind.set(key, c);
    return c;
  }
  function suggestFor(raw) {
    var q = normQ(raw), rec = recentList(), rows = [];
    if (q.length < 2) return rec.map(function (r) { return { kind: "recent", label: r, q: r }; });
    rec.forEach(function (r) { var n = normQ(r); if (rows.length < 2 && n !== q && n.indexOf(q) === 0) rows.push({ kind: "recent", label: r, q: r }); });
    if (!READY || !options.brands.length) return rows;
    var D = sgData(), words = q.split(" "), pairs = [], k;
    // «boss обу», «кроссовки boss»: бренд целиком с одной стороны, категория — с другой
    for (k = 1; k < words.length; k++) {
      [[words.slice(0, k).join(" "), words.slice(k).join(" ")], [words.slice(k).join(" "), words.slice(0, k).join(" ")]].forEach(function (sp) {
        if (sp[1].length < 2) return;
        var bs = sgBrands(D, sp[0], true);
        if (!bs.length) return;
        var ks = sgKinds(D, sp[1]);
        bs.slice(0, 2).forEach(function (b) {
          ks.slice(0, 3).forEach(function (x) {
            pairs.push({ kind: "pair", brand: b.brand, type: x.type, q: x.q || "", label: b.brand, sub: x.label, n: sgCount(D, x, b.brand) });
          });
        });
      });
    }
    var brands = sgBrands(D, q, false);
    // бренд набран целиком — его самые большие категории
    if (!pairs.length && brands.length && sgBrands(D, q, true)[0] === brands[0]) {
      var b0 = brands[0];
      options.types.filter(function (t) { return t !== OTHER; }).map(function (t) { return [t, D.bt.get(b0.brand + "\u0001" + t) || 0]; })
        .filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3)
        .forEach(function (x) { pairs.push({ kind: "pair", brand: b0.brand, type: x[0], q: "", label: b0.brand, sub: cap(x[0]), n: x[1] }); });
    }
    brands.slice(0, pairs.length ? 2 : 4).forEach(function (b) { rows.push({ kind: "brand", brand: b.brand, label: b.brand, sub: "бренд", n: b.n }); });
    pairs.filter(function (x) { return x.n > 0; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 3).forEach(function (x) { rows.push(x); });
    if (!pairs.length) sgKinds(D, q).forEach(function (x) {
      var n = sgCount(D, x, "");
      if (n > 0) rows.push({ kind: x.ent ? "kind" : "type", type: x.type, q: x.q || "", label: x.label, sub: x.ent ? (x.type ? cap(x.type) : "") : "категория", n: n });
    });
    return rows.slice(0, 8);
  }

  var SG = { input: null, list: null, rows: [], idx: -1, t: 0 };
  var SG_ICON = {
    recent: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.8V8l2.2 1.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
    brand: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8.6V2.8c0-.4.4-.8.8-.8h5.8L14 7.4 8.6 14z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="5.4" cy="5.4" r="1.1" fill="currentColor"/></svg>',
    type: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="5" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="9" y="2" width="5" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="2" y="9" width="5" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="9" y="9" width="5" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'
  };
  SG_ICON.kind = SG_ICON.type;
  SG_ICON.pair = SG_ICON.brand;
  function sgRender(input) {
    var rows = suggestFor(input.value);
    if (!rows.length || document.activeElement !== input) { if (SG.input === input || !rows.length) sgClose(); return; }
    var form = input.form || input.parentNode;
    if (!SG.list || SG.list.parentNode !== form) {
      sgClose();
      SG.list = document.createElement("ul");
      SG.list.className = "sugg";
      SG.list.id = "sugg";
      SG.list.setAttribute("role", "listbox");
      SG.list.setAttribute("aria-label", "Подсказки поиска");
      form.appendChild(SG.list);
    }
    SG.input = input;
    SG.rows = rows;
    SG.idx = -1;
    SG.list.innerHTML = rows.map(function (r, i) {
      return '<li role="option" id="sg' + i + '" data-i="' + i + '" aria-selected="false"><span class="s-ic">' + SG_ICON[r.kind] + "</span>" +
        '<span class="s-t">' + esc(r.label) + (r.sub ? "<small>" + (r.kind === "pair" ? "· " : "") + esc(r.sub) + "</small>" : "") + "</span>" +
        (r.n ? '<span class="s-n">' + fmt(r.n) + "</span>" : "") + "</li>";
    }).join("");
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", "sugg");
    input.removeAttribute("aria-activedescendant");
  }
  function sgClose() {
    if (SG.list) { SG.list.remove(); SG.list = null; }
    if (SG.input) { SG.input.setAttribute("aria-expanded", "false"); SG.input.removeAttribute("aria-activedescendant"); SG.input.removeAttribute("aria-controls"); }
    SG.rows = [];
    SG.idx = -1;
  }
  function sgMove(d) {
    if (!SG.list) return;
    var n = SG.rows.length;
    SG.idx += d;
    if (SG.idx < -1) SG.idx = n - 1;
    if (SG.idx >= n) SG.idx = -1;
    Array.prototype.forEach.call(SG.list.children, function (li, i) { li.setAttribute("aria-selected", i === SG.idx ? "true" : "false"); });
    if (SG.idx >= 0) { SG.input.setAttribute("aria-activedescendant", "sg" + SG.idx); SG.list.children[SG.idx].scrollIntoView({ block: "nearest" }); }
    else SG.input.removeAttribute("aria-activedescendant");
  }
  function sgPick(i) {
    var r = SG.rows[i], input = SG.input;
    sgClose();
    if (r && input) pickSuggestion(r, input);
  }
  // выбор: бренд / категория / вид — фильтры каталога (адрес #/catalog?brand=…&type=…), последний запрос — поиск
  function pickSuggestion(r, input) {
    var inDrawer = !!input.closest("#drawer");
    var go = function (fn) { if (inDrawer) requestCloseDrawer(function () { closeDrawer(false); fn(); }); else fn(); };
    input.blur();
    if (r.kind === "recent") { go(function () { goSearch(r.q); }); return; }
    saveRecent(r.sub && r.kind === "pair" ? r.label + " " + r.sub : r.label);
    var h = new URLSearchParams();
    if (r.brand) h.append("brand", r.brand);
    if (r.type) h.append("type", r.type);
    if (state.sort !== DEFAULT_SORT) h.set("sort", state.sort);
    if (r.q) h.set("q", r.q);
    var href = "#/catalog?" + h.toString();
    input.value = "";
    go(function () {
      toggleMSearch(false);
      if (location.hash === href) { lastFilterKey = null; syncFromUrl(); } else location.hash = href;
      if (curView === "catalog") $("main").scrollIntoView({ block: "start" });
    });
  }
  function bindSuggest() {
    var isSg = function (t) { return t && t.nodeType === 1 && t.hasAttribute("data-sugg"); };
    document.addEventListener("input", function (e) {
      var t = e.target;
      if (!isSg(t)) return;
      clearTimeout(SG.t);
      SG.t = setTimeout(function () { sgRender(t); }, 90);
    });
    document.addEventListener("focusin", function (e) { if (isSg(e.target)) sgRender(e.target); });
    document.addEventListener("focusout", function (e) {
      if (e.target !== SG.input) return;
      setTimeout(function () { if (SG.input && document.activeElement !== SG.input) sgClose(); }, 160);
    });
    document.addEventListener("keydown", function (e) {
      if (e.target !== SG.input || !SG.list) return;
      if (e.key === "ArrowDown") { e.preventDefault(); sgMove(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sgMove(-1); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); sgClose(); }
      else if (e.key === "Enter" && SG.idx >= 0) { e.preventDefault(); sgPick(SG.idx); }
    }, true);
    // нажатие на подсказку не уводит фокус из поля (иначе список закроется раньше щелчка)
    ["pointerdown", "mousedown"].forEach(function (ev) {
      document.addEventListener(ev, function (e) { if (SG.list && SG.list.contains(e.target)) e.preventDefault(); });
    });
    document.addEventListener("click", function (e) {
      var li = SG.list && e.target.closest && e.target.closest(".sugg li");
      if (li && SG.list.contains(li)) sgPick(+li.getAttribute("data-i"));
    });
  }

