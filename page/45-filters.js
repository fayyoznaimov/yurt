  /* ---------- сводки по каталогу (для главной, меню, подвала) ---------- */
  // пока каталог догружается частями, счётчики — из манифеста (FACETS: по всему каталогу), потом — по товарам
  var _typeCounts = null, _brandCounts = null, _avail = null;
  function availList() { return _avail || (_avail = products.filter(function (p) { return !p._out; })); }
  function availCount() { return FACETS && !ALL ? FACETS.avail : availList().length; }
  function facetCounts2(obj) {
    var m = new Map();
    Object.keys(obj || {}).forEach(function (k) { if (obj[k][1] > 0) m.set(k, obj[k][1]); });
    return m;
  }
  function typeCounts() {
    if (_typeCounts) return _typeCounts;
    var m = new Map();
    if (FACETS && !ALL) m = facetCounts2(FACETS.types);
    else availList().forEach(function (p) { m.set(p._type, (m.get(p._type) || 0) + 1); });
    m.delete(OTHER);
    return (_typeCounts = Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1]; }));
  }
  function brandCounts() {
    if (_brandCounts) return _brandCounts;
    var m = new Map();
    if (FACETS && !ALL) m = facetCounts2(FACETS.brands);
    else availList().forEach(function (p) { m.set(p._brand, (m.get(p._brand) || 0) + 1); });
    return (_brandCounts = Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], "ru"); }));
  }
  // ссылка на каталог: {type, brand, gender, sort, disc, from, to}; порядок параметров — как в filterParams
  function catHref(o) {
    var h = new URLSearchParams();
    if (o.origin && ROUTE_OF[o.origin]) h.set("origin", ROUTE_OF[o.origin]);
    if (o.brand) h.append("brand", o.brand);
    if (o.type) h.append("type", o.type);
    (o.types || []).forEach(function (t) { h.append("type", t); });
    if (o.gender && GENDERS[o.gender]) h.set("for", o.gender);
    if (o.season && SEASONS[o.season]) h.set("season", o.season);
    (o.kw || []).forEach(function (k) { h.append("kw", k); });
    if (o.q) h.set("q", o.q);
    if (o.from) h.set("from", o.from);
    if (o.to) h.set("to", o.to);
    if (o.disc) h.set("disc", o.disc);
    if (o.sort && o.sort !== DEFAULT_SORT) h.set("sort", o.sort);
    var s = h.toString();
    return "#/catalog" + (s ? "?" + s : "");
  }

  /* ---------- шапка каталога ---------- */
  function totals() {
    var t = SUMMARY.total;
    if (t && t.count) return t;
    var avail = availList();
    if (!avail.length) return null;
    var prices = avail.map(function (p) { return p._price; });
    var disc = avail.map(function (p) { return p._disc; });
    return { count: avail.length, price_min: Math.min.apply(null, prices), price_max: Math.max.apply(null, prices),
      discount_max: Math.max.apply(null, disc) };
  }

  function renderHeader(demo) {
    els.demo.hidden = !demo;
    renderMeta();
    if (!ADMIN) return;
    if (!ADMX) { els.adminHead.hidden = true; return; }
    els.adminHead.innerHTML = ADMX.header();          // ?admin=1: курсы, сводки, разбор заказа (site/admin/admin.js)
    els.adminHead.hidden = false;
  }
  // строка под заголовком каталога. Без фильтров — весь каталог: «Обновлено …, N товаров, от … до … сум, скидки до …%»;
  // с фильтрами — только «Обновлено …» (число товаров выборки — в счётчике над сеткой, противоречить ему нечему)
  function renderMeta() {
    var t = totals(), parts = [], filteredView = activeCount() > 0;
    if (SUMMARY.generated_at) parts.push("обновлено " + SUMMARY.generated_at);
    if (t && !filteredView) {
      parts.push(items(t.count));
      parts.push("от " + fmt(t.price_min) + " до " + fmt(t.price_max) + NBSP + "сум");
      if (discShown(t.discount_max) > 0) parts.push("скидки до " + discShown(t.discount_max) + "%");
    }
    els.meta.hidden = false;
    if (parts.length) els.meta.innerHTML = parts.map(function (x, i) { return "<span>" + esc(i ? x : cap(x)) + "</span>"; }).join(", ");
    else if (filteredView) { els.meta.textContent = ""; els.meta.hidden = true; }
    else els.meta.textContent = "Скоро здесь появятся новые скидки.";
  }

  /* ---------- фильтры: построение ---------- */
  var brandRank = new Map();
  function buildOptions() {
    var b = new Map(), t = new Set(), g = new Set(), s = new Set();
    if (FACETS && !ALL) {
      // каталог ещё догружается: варианты фильтров — сразу по всему каталогу (манифест)
      Object.keys(FACETS.brands).forEach(function (k) { b.set(k, FACETS.brands[k][0]); });
      Object.keys(FACETS.types).forEach(function (k) { t.add(k); });
      FACETS.genders.forEach(function (x) { g.add(x); });
      // размеры: ключи фильтра (facets.zk.all: [номер dict.zk, всего, в наличии]); старая сборка — сырые размеры
      if (HAS_ZK && FACETS.zk && FACETS.zk.all) FACETS.zk.all.forEach(function (x) { if (x[2] > 0 && MAN.dict.zk[x[0]] != null) s.add(MAN.dict.zk[x[0]]); });
      else FACETS.sizes.forEach(function (x) { s.add(x); });
    } else {
      products.forEach(function (p) {
        b.set(p._brand, (b.get(p._brand) || 0) + 1); t.add(p._type);
        if (p._gender) g.add(p._gender);
        p._zk.forEach(function (x) { s.add(x); });        // _zk — ключи фильтра (старая сборка: размеры как есть)
      });
    }
    // много брендов — сначала самые крупные (их видно в свёрнутом списке), иначе по алфавиту
    // сортировка «по бренду» — по заранее посчитанному номеру бренда, без localeCompare на 25 000 товаров
    var abc = Array.from(b.keys()).sort(new Intl.Collator("ru").compare), rank = brandRank = new Map();
    abc.forEach(function (x, i) { rank.set(x, i); });
    products.forEach(function (p) { p._brandRank = rank.has(p._brand) ? rank.get(p._brand) : abc.length; });
    var many = b.size > BRAND_TOP;
    options.brands = Array.from(b.keys()).sort(function (x, y) {
      return (many ? b.get(y) - b.get(x) : 0) || x.localeCompare(y, "ru");
    });
    options.types = Array.from(t).sort(function (x, y) {
      var i = TYPE_ORDER.indexOf(x), j = TYPE_ORDER.indexOf(y);
      return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || x.localeCompare(y, "ru");
    });
    options.genders = GENDER_ORDER.filter(function (x) { return g.has(x); });
    options.sizes = Array.from(s).sort(HAS_ZK ? cmpZk : cmpSize);
    soldCount = FACETS && !ALL ? FACETS.sold : products.filter(function (p) { return p._out; }).length;
  }

  // порядок ключей размеров: номер в manifest.dict.zk (уже порядок показа); без манифеста — те же правила, что sizes_norm.sort_key
  var ZK_ORDER = null, ZK_LET = ["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL", "6XL"];
  function zkSortKey(k) {
    var d = MAN && MAN.dict && MAN.dict.zk;
    if (d) {
      if (!ZK_ORDER) { ZK_ORDER = new Map(); d.forEach(function (x, i) { if (x != null) ZK_ORDER.set(x, i); }); }
      if (ZK_ORDER.has(k)) return [0, ZK_ORDER.get(k), ""];
    }
    var li = ZK_LET.indexOf(k);
    if (li >= 0) return [1, li, ""];
    var m = /^(\d{1,3})([½⅓⅔])?$/.exec(k);
    if (m) return [2, +m[1] + (m[2] === "½" ? 0.5 : m[2] === "⅓" ? 0.33 : m[2] === "⅔" ? 0.67 : 0), ""];
    m = /^(\d{1,3})–(\d{1,3})$/.exec(k);
    if (m) return [2, +m[1] + 0.01, k];
    var pre = [["W", 3], ["ворот ", 4], ["см ", 5]];
    for (var i = 0; i < pre.length; i++) if (k.indexOf(pre[i][0]) === 0 && /^\d+$/.test(k.slice(pre[i][0].length))) return [pre[i][1], +k.slice(pre[i][0].length), ""];
    return k === "Единый размер" ? [7, 0, ""] : [6, 0, k];
  }
  function cmpZk(a, b) {
    var x = zkSortKey(a), y = zkSortKey(b);
    return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0);
  }
  // сырой размер товара («EU40/IT39», «48-6 Drop», «30») -> ключи фильтра: [по словарю (dict.szk), запасные по числу]
  var RAW_KEYS = new Map(), SIZE_IDX = null;
  function rawKeys(raw) {
    var hit = RAW_KEYS.get(raw);
    if (hit) return hit;
    var D = MAN && MAN.dict, base = [], extra = [], add = function (list, k) { if (k != null && list.indexOf(k) < 0) list.push(k); };
    if (D && D.szk && D.size && D.zk) {
      if (!SIZE_IDX) { SIZE_IDX = new Map(); D.size.forEach(function (x, i) { if (x != null) SIZE_IDX.set(x, i); }); }
      var i = SIZE_IDX.get(raw);
      if (i != null) (D.szk[i] || EMPTY).forEach(function (n) { add(base, D.zk[n]); });
    }
    add(base, LETTER_Q[String(raw).toLowerCase()]);
    add(base, raw);
    var m = /^(\d{2,3})/.exec(raw);
    if (m) ["", "W", "ворот ", "см "].forEach(function (pre) { add(extra, pre + m[1]); });
    hit = [base, extra];
    RAW_KEYS.set(raw, hit);
    return hit;
  }
  // этот размер товара подходит под выбранные в фильтре ключи (подсветка в карточке и в окне товара).
  // Ключи по словарю, если они есть у товара; иначе — по числу (у товара свои ключи: талия «W30», пиджак «48»)
  function sizeHit(p, raw) {
    var qs = SEARCH.Q && SEARCH.Q.sizes;           // размер из запроса («кроссовки 43») — тоже выбранный
    if (!state.sizes.size && !qs) return false;
    var on = function (k) { return state.sizes.has(k) || !!(qs && qs.has(k)); };
    if (!HAS_ZK) return on(raw);
    var rk = rawKeys(raw), z = p._zk, own = rk[0].filter(function (k) { return z.indexOf(k) >= 0; });
    var ks = own.length ? own : rk[1].filter(function (k) { return z.indexOf(k) >= 0; });
    for (var i = 0; i < ks.length; i++) if (on(ks[i])) return true;
    return false;
  }
  // значение size= из адреса -> ключи фильтра (старые ссылки с сырым размером — через dict.szk)
  function sizeParam(v) {
    if (options.sizes.indexOf(v) >= 0) return [v];
    if (!HAS_ZK) return [];
    var rk = rawKeys(v), ks = rk[0].filter(function (k) { return options.sizes.indexOf(k) >= 0; });
    return ks.length ? ks : rk[1].filter(function (k) { return options.sizes.indexOf(k) >= 0; }).slice(0, 1);
  }
  // группа цвета по значению color= (название группы или номер)
  function colorIndex(v) {
    if (!HAS_CG) return -1;
    if (/^\d{1,2}$/.test(v) && +v < CGROUP.length) return +v;
    var n = normQ(v);
    for (var i = 0; i < CGROUP.length; i++) if (normQ(CGROUP[i].name) === n) return i;
    return -1;
  }
  function colorName(g) { return CGROUP[g] ? CGROUP[g].name : ""; }

  function chipHtml(kind, value, label, withCount, hide) {
    return '<button type="button" class="chip" aria-pressed="false" data-kind="' + kind + '" data-value="' + esc(value) + '"' + (hide ? " hidden" : "") + ">" +
      (kind === "brand" ? brandMark(value, "clogo") : "") + "<span>" + esc(label) + "</span>" + (withCount ? '<span class="n"></span>' : "") + "</button>";
  }

  function buildFilters() {
    // брендов могут быть тысячи: сразу видны только первые (как их покажет layoutBrands) — без раскладки остальных
    var many = options.brands.length > BRAND_TOP;
    els.fBrand.innerHTML = options.brands.map(function (b, i) { return chipHtml("brand", b, b, true, many && i >= BRAND_TOP && !brandsOpen && !state.brands.has(b)); }).join("");
    els.fType.innerHTML = options.types.map(function (t) { return chipHtml("type", t, cap(t), true); }).join("");
    els.fSize.innerHTML = options.sizes.map(function (s) { return chipHtml("size", s, s, false); }).join("");
    $("gBrand").hidden = options.brands.length < 2;
    els.brandQ.hidden = options.brands.length <= BRAND_TOP;
    $("gType").hidden = options.types.length < 2;
    $("gSize").hidden = !options.sizes.length;
    // цвет: 12 кружков (manifest.dict.cgroup), число — сколько вещей под остальные фильтры (updateFacets)
    els.gColor.hidden = !HAS_CG;
    els.fColor.innerHTML = HAS_CG ? CGROUP.map(function (c, i) {
      var hex = /^#[0-9a-f]{3,8}$/i.test(c.hex || "") ? c.hex : "#cccccc", multi = /разноцвет|многоцвет/.test(c.name || "");
      return '<button type="button" class="sw" data-kind="color" data-value="' + i + '" aria-pressed="false">' +
        '<span class="sw-dot' + (multi ? " multi" : "") + '" style="--c:' + hex + '" aria-hidden="true"></span>' +
        '<span class="sw-name">' + esc(cap(c.name)).replace("/", "/<wbr>") + '</span><span class="n" aria-hidden="true"></span></button>';
    }).join("") : "";

    var g = [["", "Все"]].concat(options.genders.map(function (x) { return [x, GENDERS[x]]; }));
    els.fGender.innerHTML = g.map(function (o) {
      return '<label><input type="radio" name="gender" value="' + o[0] + '"' + (o[0] === "" ? " checked" : "") +
        "><span>" + esc(o[1]) + "</span></label>";
    }).join("");
    $("gGender").hidden = options.genders.length < 2;
    // «Откуда»: Италия / Турция — по странам, которые есть в данных (поле origin)
    options.origins = ["IT", "TR"].filter(function (o) { return products.some(function (p) { return p._origin === o; }); });
    var og = [["", "Все"]].concat(options.origins.map(function (x) { return [x, ORIGIN[x]]; }));
    els.fOrigin.innerHTML = og.map(function (o) {
      return '<label><input type="radio" name="origin" value="' + o[0] + '"' + (o[0] === "" ? " checked" : "") +
        "><span>" + esc(o[1]) + "</span></label>";
    }).join("");
    $("gOrigin").hidden = options.origins.length < 2;
    // распроданные в выдаче — только по ссылке (?sold=1, пилюля «С распроданными»): переключателя в панели нет

    var t = totals();
    if (t) {
      els.pmin.placeholder = fmt(t.price_min);
      els.pmax.placeholder = fmt(t.price_max);
    }
  }
  // список сортировки — из SORT_OPTIONS (не из разметки): новый порядок добавляется одной строкой
  function renderSortOptions() {
    // «Рекомендуем» — только если в данных есть r (пока данных нет — показываем: у новых сборок он есть)
    els.sort.innerHTML = SORT_OPTIONS.filter(function (o) { return SORTS[o[0]] && (o[0] !== "rec" || HAS_R || !R_KNOWN); }).map(function (o) {
      return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + "</option>";
    }).join("");
    els.sort.value = state.sort;
  }
  // телефон: «Для кого» и «Категория» — над сеткой (#quick), вне панели; компьютер — в боковой колонке, как раньше.
  // Переезжают те же элементы: состояние, счётчики и обработчики общие
  function placeQuick() {
    var gG = $("gGender"), gT = $("gType"), gO = $("gOrigin"), body = els.filters.querySelector(".sheet-body");
    if (mobile.matches) {
      if (gG.parentNode !== els.quick) { els.quick.appendChild(gO); els.quick.appendChild(gG); els.quick.appendChild(gT); revealPressedChip(); }
    } else if (gG.parentNode !== body) {
      body.insertBefore(gT, $("gSize"));
      body.insertBefore(gG, $("gSize"));
      body.insertBefore(gO, $("gSize"));
    }
  }
  // выбранная категория в ленте над сеткой — в поле зрения (лента прокручивается вбок)
  // Меряем в следующем кадре: замер сразу после вставки карточек заставлял браузер считать всю страницу дважды
  var chipRaf = 0;
  function revealPressedChip() {
    if (chipRaf) return;
    chipRaf = requestAnimationFrame(function () { chipRaf = 0; chipInView(); });
  }
  function chipInView() {
    if (!mobile.matches || els.fType.parentNode.parentNode !== els.quick) return;
    var row = els.fType, chip = row.querySelector('.chip[aria-pressed="true"]');
    if (!chip) return;
    var l = chip.offsetLeft, pad = 16;           // лента — position: relative, offsetLeft считается от её начала
    if (l < row.scrollLeft + pad || l + chip.offsetWidth > row.scrollLeft + row.clientWidth - pad) row.scrollLeft = Math.max(0, l - pad);
  }

  /* ---------- фильтры: логика ---------- */
  // Один проход по всем товарам (их может быть 25 000+): для каждого товара — битовая маска
  // непройденных фильтров. Маска 0 — товар в выдаче; «все, кроме бренда» — считается в счётчик бренда и т. д.
  var F_BRAND = 1, F_TYPE = 2, F_SIZE = 4, F_REST = 8, F_COLOR = 16;
  function failMask(p, Q) {
    var m = 0, i;
    if (Q && Q.code) return p._code === Q.code ? 0 : F_REST;       // код товара — ровно этот товар, без других фильтров
    if (p._out && !state.soldout) return F_REST;
    if (state.brands.size && !state.brands.has(p._brand)) m |= F_BRAND;
    if (state.types.size && !state.types.has(p._type)) m |= F_TYPE;
    if (state.sizes.size) {                    // ключи фильтра размеров (zk); старая сборка — размеры как есть
      var hit = false, z = p._zk;
      for (i = 0; i < z.length; i++) if (state.sizes.has(z[i])) { hit = true; break; }
      if (!hit) m |= F_SIZE;
    }
    if (state.colors.size && !state.colors.has(p._cg)) m |= F_COLOR;
    // товары без пола показываем только при выборе «Все»: у источника пол не указан, угадывать нельзя
    if (state.gender && p._gender !== state.gender) return m | F_REST;
    if (state.origin && p._origin !== state.origin) return m | F_REST;
    if (state.season && !seasonOk(p, state.season)) return m | F_REST;
    if (state.kw.size) {                       // материал: любая из основ (kw=кашемир&kw=шерст)
      var kwHit = false, kw = p._kw;
      for (i = 0; i < kw.length; i++) if (state.kw.has(kw[i])) { kwHit = true; break; }
      if (!kwHit) return m | F_REST;
    }
    if (state.pmin != null && p._price < state.pmin) return m | F_REST;
    if (state.pmax != null && p._price > state.pmax) return m | F_REST;
    if (state.disc && p._disc < state.disc) return m | F_REST;
    if (Q && !queryOk(p, Q)) return m | F_REST;
    return m;
  }

  // каждый порядок сортировки считается один раз; фильтр идёт по уже отсортированному списку и сохраняет порядок
  var sortedCache = {};
  function sortedProducts(mode) {
    if (!SORTS[mode]) mode = DEFAULT_SORT;
    var k = SORT_KEYS[mode];
    // распроданные — всегда в конце
    return sortedCache[mode] || (sortedCache[mode] = keySort(products, k[0], k[1], function (p) { return p._out ? 1 : 0; }));
  }

  // Быстрая сортировка 22 тыс. товаров: ключи читаются из объектов один раз в типизированные массивы,
  // сравнение идёт по числам (в ~5 раз быстрее компаратора по полям). Порядок тот же, что у SORTS.
  function keySort(list, k1, k2, k0) {
    var n = list.length, A = new Float64Array(n), B = new Float64Array(n), Z = k0 ? new Float64Array(n) : null, idx = new Array(n), i;
    for (i = 0; i < n; i++) { var p = list[i]; A[i] = k1(p); B[i] = k2(p); if (Z) Z[i] = k0(p); idx[i] = i; }
    idx.sort(Z ? function (x, y) { return Z[x] - Z[y] || A[x] - A[y] || B[x] - B[y] || x - y; }
      : function (x, y) { return A[x] - A[y] || B[x] - B[y] || x - y; });
    var out = new Array(n);
    for (i = 0; i < n; i++) out[i] = list[idx[i]];
    return out;
  }
  // пришла новая часть каталога: она сортируется отдельно и вливается в уже отсортированные списки
  // (слияние — один линейный проход, без пересортировки 150 тыс.); равные — по порядку в products (_i)
  function mergeSorted(added) {
    var k0 = function (p) { return p._out ? 1 : 0; };
    var keys = function (list, k) {
      var n = list.length, Z = new Float64Array(n), A = new Float64Array(n), B = new Float64Array(n);
      for (var i = 0; i < n; i++) { var p = list[i]; Z[i] = k0(p); A[i] = k[0](p); B[i] = k[1](p); }
      return [Z, A, B];
    };
    Object.keys(sortedCache).forEach(function (mode) {
      var k = SORT_KEYS[mode], a = sortedCache[mode], b = keySort(added, k[0], k[1], k0);
      var x = keys(a, k), y = keys(b, k), out = new Array(a.length + b.length), i = 0, j = 0, o = 0;
      while (i < a.length && j < b.length) {
        // при равных ключах раньше — уже загруженный товар (у него _i меньше), как в keySort по всему списку
        var c = x[0][i] - y[0][j] || x[1][i] - y[1][j] || x[2][i] - y[2][j] || a[i]._i - b[j]._i;
        out[o++] = c <= 0 ? a[i++] : b[j++];
      }
      while (i < a.length) out[o++] = a[i++];
      while (j < b.length) out[o++] = b[j++];
      sortedCache[mode] = out;
    });
  }

  var facetCounts = { brand: new Map(), type: new Map(), size: new Map(), color: new Map() };
  // что сделал поиск в последней выдаче: разбор (Q), исправленные слова, отброшенные слова (для подсказки над сеткой)
  var SEARCH = { Q: null, fixed: [], dropped: [] };
  function filterPass(Q) {
    var cb = new Map(), ct = new Map(), cs = new Map(), cc = new Map(), out = [];
    var list = sortedProducts(state.sort);
    for (var k = 0; k < list.length; k++) {
      var p = list[k], m = failMask(p, Q);
      if (m & F_REST) continue;
      if (!m) out.push(p);
      if (!(m & ~F_BRAND)) cb.set(p._brand, (cb.get(p._brand) || 0) + 1);
      if (!(m & ~F_TYPE)) ct.set(p._type, (ct.get(p._type) || 0) + 1);
      if (!(m & ~F_SIZE)) for (var j = 0; j < p._zk.length; j++) cs.set(p._zk[j], (cs.get(p._zk[j]) || 0) + 1);
      if (!(m & ~F_COLOR)) cc.set(p._cg, (cc.get(p._cg) || 0) + 1);
    }
    facetCounts = { brand: cb, type: ct, size: cs, color: cc };
    return out;
  }
  function runFilters() {
    var Q = null;
    if (state.q) { buildTokens(); Q = queryInfo(state.q); }
    var out = filterPass(Q), dropped = [];
    // ничего не нашлось по запросу из нескольких слов — убираем слова с конца, пока что-то не найдётся
    if (Q && !out.length && Q.parts.length > 1 && !Q.code) {
      var parts = Q.parts.slice(), Q2 = Q;
      while (!out.length && parts.length > 1) {
        dropped.unshift(parts.pop().raw);
        Q2 = buildQ(parts);
        out = filterPass(Q2);
      }
      if (out.length) Q = Q2;
      else { dropped = []; out = filterPass(Q); }
    }
    SEARCH = { Q: Q, dropped: dropped, fixed: Q ? Q.parts.filter(function (x) { return x.fixed; }).map(function (x) { return x.fixed; }) : [] };
    return Q ? ownFirst(out, Q) : out;
  }
  // вещи, где есть само набранное слово, — раньше найденных только по синонимам; внутри — выбранный порядок
  function ownFirst(list, Q) {
    var own = Q.words.filter(function (w) { return w.own; });
    if (!own.length) return list;
    var a = [], b = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i], tk = p._tk || tokensOf(p), ok = true;
      for (var j = 0; j < own.length && ok; j++) {
        var m = own[j].own, hit = false;
        for (var k = 0; k < tk.length; k++) if (m[tk[k]]) { hit = true; break; }
        ok = hit;
      }
      (ok ? a : b).push(p);
    }
    return a.length && b.length ? a.concat(b) : list;
  }

  // ключи для keySort: [первый, второй] по возрастанию — то же, что компараторы SORTS
  var SORT_KEYS = {
    // «Рекомендуем»: место из сборки (r, больше — раньше; ranking.py); без r — как «по скидке»
    rec: [function (p) { return -p._r; }, function (p) { return -p._disc; }],
    disc: [function (p) { return -p._disc; }, function (p) { return p._price; }],
    "new": [function (p) { return -p._seen; }, function (p) { return p._rnd; }],
    asc: [function (p) { return p._price; }, function (p) { return -p._disc; }],
    desc: [function (p) { return -p._price; }, function (p) { return -p._disc; }]
  };
  var SORTS = {
    rec: function (a, b) { return b._r - a._r || b._disc - a._disc || a._price - b._price; },
    disc: function (a, b) { return b._disc - a._disc || a._price - b._price; },
    // новинки: кто позже появился на сайте; среди появившихся одновременно — порядок «числа дня»
    "new": function (a, b) { return b._seen - a._seen || a._rnd - b._rnd; },
    asc: function (a, b) { return a._price - b._price || b._disc - a._disc; },
    desc: function (a, b) { return b._price - a._price || b._disc - a._disc; }
  };

  function activeCount() {
    return state.brands.size + state.types.size + state.sizes.size + state.colors.size + (state.gender ? 1 : 0) +
      (state.origin ? 1 : 0) + (state.season ? 1 : 0) + (state.kw.size ? 1 : 0) + (state.pmin != null ? 1 : 0) + (state.pmax != null ? 1 : 0) + (state.disc ? 1 : 0) + (state.q ? 1 : 0) + (state.soldout ? 1 : 0);
  }

  function apply(opts) {
    catalogStale = false;
    // покупатель у начала сетки — рисуем то, что видно (телефон — 6, компьютер — 12), остаток порции — следующим кадром;
    // прокручен ниже — порция сразу, чтобы страница не «подпрыгнула»
    var first = window.scrollY > 400 ? BATCH : mobile.matches ? 6 : 12;
    filtered = runFilters();
    shown = 0;
    els.grid.innerHTML = "";
    renderMore(false, first);
    if (first < BATCH && filtered.length > first) fillBatch(filtered, first);
    updateFacets();
    updateSummary();
    updateCatTitle();
    renderMeta();                          // строка под заголовком: с фильтрами — только «Обновлено …»
    revealPressedChip();
    if (state.q) evSearchSoon();           // воронка: итоговый поисковый запрос и число найденного
    if (!(opts && opts.keepHash)) writeHash(opts && opts.push);
  }

  function fillBatch(list, n) {
    var run = function () { if (filtered === list && shown === n) renderMore(false, BATCH - n); };
    if (document.hidden) { nextTask().then(run); return; }
    requestAnimationFrame(function () { setTimeout(run, 0); });
  }

  // пол + категория в заголовке: «Мужская обувь», «Женские платья», «Детское нижнее бельё»;
  // категория вне списка — «Мужское · Другое». Род категории: обувь — ж., нижнее бельё — ср., остальные — мн. ч.
  var GENDER_ADJ = { men: ["Мужская", "Мужское", "Мужские"], women: ["Женская", "Женское", "Женские"], kids: ["Детская", "Детское", "Детские"] };
  var TYPE_GRAM = { "обувь": 0, "нижнее бельё": 1 };
  function genderTypeTitle(g, t) {
    var adj = GENDER_ADJ[g];
    if (!adj) return cap(t);
    var k = TYPE_GRAM[t] != null ? TYPE_GRAM[t] : t !== OTHER && TYPE_ORDER.indexOf(t) >= 0 ? 2 : -1;
    return k >= 0 ? adj[k] + " " + t : GENDERS[g] + " · " + cap(t);
  }
  // заголовок каталога по выбору: одна категория — «Рубашки» (с полом — «Мужские рубашки»), один бренд — «Boss»
  // страна (origin) — приставкой: «Италия · Мужские рубашки», «Турция · Осень», просто «Италия»
  function catTitleText() {
    var t = state.types.size === 1 ? Array.from(state.types)[0] : "";
    var b = state.brands.size === 1 ? Array.from(state.brands)[0] : "";
    var g = state.gender, tt = t ? (g ? genderTypeTitle(g, t) : cap(t)) : "", base = "";
    var n = activeCount() - (state.origin ? 1 : 0), gs = g ? " · " + GENDERS[g] : "";
    if (t && b && state.types.size + state.brands.size === 2) base = tt + " " + b;
    else if (t && !state.brands.size) base = tt;
    else if (b && !state.types.size) base = b + gs;
    else if (state.season && !state.types.size && !state.brands.size && !state.kw.size) base = SEASONS[state.season].title + gs;
    else if (state.kw.size && !state.types.size && !state.brands.size) base = cap(kwNames(state.kw)) + gs;
    else if (g && n === 1) base = GENDERS[g];
    else if (state.sort === "new" && !n) base = "Новинки";
    else if (state.disc >= 50 && n === 1) base = "Скидки от " + state.disc + "%";
    else if (state.q && n === 1) base = "Поиск: «" + state.q + "»";
    if (state.origin) return ORIGIN[state.origin] + (base ? " · " + base : "");
    return base || "Каталог";
  }
  function kwNames(set) { return Array.from(set).map(kwLabel).join(", "); }
  function updateCatTitle() {
    var t = catTitleText();
    els.catTitle.textContent = t;
    els.crumbCat.textContent = t;
    if (curView === "catalog") setTitleFor("catalog");
  }

  function updateFacets() {
    var facet = function (kind, key, container) {
      var counts = facetCounts[kind];
      var set = kind === "brand" ? state.brands : kind === "type" ? state.types : state.sizes;
      container.querySelectorAll(".chip").forEach(function (chip) {
        var v = chip.getAttribute("data-value"), n = counts.get(v) || 0, on = set.has(v);
        chip.setAttribute("aria-pressed", on ? "true" : "false");
        chip.disabled = !n && !on && ALL;          // пока каталог догружается, «0» ещё может стать больше
        // категории без вещей под текущий выбор (пол, бренд, размер…) не показываем совсем — кроме выбранной
        if (kind === "type") chip.hidden = !n && !on && ALL;
        var nEl = chip.querySelector(".n");
        if (nEl) nEl.textContent = n;
        chip.title = n + " " + plural(n, ["товар", "товара", "товаров"]);
      });
    };
    facet("brand", "_brand", els.fBrand);
    facet("type", "_type", els.fType);
    facet("size", null, els.fSize);
    els.fColor.querySelectorAll(".sw").forEach(function (b) {
      var g = +b.getAttribute("data-value"), n = facetCounts.color.get(g) || 0, on = state.colors.has(g);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.disabled = !n && !on && ALL;
      b.querySelector(".n").textContent = n ? fmt(n) : "";
      b.setAttribute("aria-label", cap(colorName(g)) + ", " + n + " " + plural(n, ["товар", "товара", "товаров"]));
    });
    layoutBrands();
    layoutSizes();
  }

  // размеры имеют смысл внутри категории или пола: «48» у пиджаков и у обуви — разное. Без них — подсказка
  function sizeCtx() {
    var Q = SEARCH.Q;
    return !HAS_ZK || state.types.size > 0 || !!state.gender || !!(Q && (Q.gender || Q.typed));
  }
  // размеры: только те, под которые сейчас есть товары (и выбранные); свёрнуто — SIZE_TOP самых ходовых.
  // Пока каталог догружается — ещё и те, что есть в категории по манифесту (facets.zk[тип]), их число — оттуда
  function layoutSizes() {
    var counts = facetCounts.size, avail = [], ctx = sizeCtx(), fz = null;
    if (!ALL && HAS_ZK && FACETS && FACETS.zk && MAN.dict.zk) {
      fz = new Map();
      var keys = state.types.size ? Array.from(state.types) : ["all"];
      keys.forEach(function (t) {
        (FACETS.zk[t] || EMPTY).forEach(function (x) { var k = MAN.dict.zk[x[0]]; if (x[2] > 0 && k != null) fz.set(k, (fz.get(k) || 0) + x[2]); });
      });
      if (!state.types.size && !state.gender) fz = null;          // без категории — только по загруженным
    }
    els.fSize.querySelectorAll(".chip").forEach(function (chip) {
      var v = chip.getAttribute("data-value"), n = counts.get(v) || 0;
      if (fz && fz.has(v)) n = Math.max(n, fz.get(v));
      if (ctx && n || state.sizes.has(v)) avail.push({ chip: chip, v: v, n: n });
      else chip.hidden = true;
    });
    var top = null;
    if (!sizesOpen && avail.length > SIZE_TOP)
      top = new Set(avail.slice().sort(function (a, b) { return b.n - a.n; }).slice(0, SIZE_TOP).map(function (x) { return x.v; }));
    avail.forEach(function (x) { x.chip.hidden = !!top && !top.has(x.v) && !state.sizes.has(x.v); });
    $("gSize").hidden = !options.sizes.length || (ctx && !avail.length);
    els.sizeHint.hidden = ctx;
    els.sizeMore.hidden = !ctx || avail.length <= SIZE_TOP;
    els.sizeMore.setAttribute("aria-expanded", sizesOpen ? "true" : "false");
    els.sizeMore.textContent = sizesOpen ? "Свернуть" : "Все размеры (" + avail.length + ")";
  }

  // поиск по брендам в фильтре: по названию и по-русски («босс», «армани», «тодс» — BRAND_ALIAS)
  var BQ_KEYS = new Map();
  function brandQMatch(b, q) {
    var keys = BQ_KEYS.get(b);
    if (!keys) {
      var w = brandWords(b);
      keys = [w.join(" "), w.join("")];
      ALIAS.forEach(function (canon, k) { if (canon.every(function (c) { return w.indexOf(c) >= 0 || w.join("") === c; })) keys.push(k); });
      BQ_KEYS.set(b, keys);
    }
    return keys[0].indexOf(q) >= 0 || keys[1].indexOf(q.replace(/ /g, "")) >= 0 || keys.some(function (k) { return k.indexOf(q) === 0; });
  }
  // свёрнутый список брендов: выбранные + первые BRAND_TOP из тех, что есть под текущие фильтры;
  // поиск по брендам показывает все совпадения
  function layoutBrands() {
    var q = normQ(els.brandQ.value);
    var many = options.brands.length > BRAND_TOP;
    var shownN = 0, topN = 0;
    els.fBrand.querySelectorAll(".chip").forEach(function (chip) {
      var v = chip.getAttribute("data-value");
      var show;
      if (q) show = brandQMatch(v, q);
      else if (!many || brandsOpen || state.brands.has(v)) show = true;
      else show = !chip.disabled && topN++ < BRAND_TOP;
      chip.hidden = !show;
      if (show) shownN++;
    });
    els.brandNone.hidden = !q || shownN > 0;
    var rest = options.brands.length - shownN;
    els.brandMore.hidden = !many || !!q || (!brandsOpen && rest <= 0);
    els.brandMore.setAttribute("aria-expanded", brandsOpen ? "true" : "false");
    els.brandMore.textContent = brandsOpen ? "Свернуть" : "Ещё " + rest + NBSP + plural(rest, ["бренд", "бренда", "брендов"]);
  }

  function updateSummary() {
    var n = filtered.length, a = activeCount();
    els.count.textContent = !a && (!ALL || n === products.length - soldCount) ? items(n) : "Найдено: " + items(n);
    els.applySheet.textContent = n ? "Показать " + items(n) : "Ничего не найдено";
    els.activeCount.hidden = !a;
    els.activeCount.textContent = a;
    els.resetSide.disabled = !a;
    els.resetSheet.disabled = !a;
    renderPills();

    updateLoadNote();
    if (!products.length) {
      els.empty.innerHTML = "<h2>Скоро здесь появятся скидки</h2><p>" +
        (ADMIN ? "Товаров нет: запустите <code>python run.py</code> и обновите страницу." : "Загляните чуть позже — каталог обновляется регулярно.") + "</p>";
      els.empty.hidden = false;
    } else if (!n && !ALL) {
      els.empty.innerHTML = "<h2>Ищем…</h2><p>Каталог ещё загружается — подходящие вещи появятся здесь.</p>";
      els.empty.hidden = false;
    } else if (!n && state.q) {
      // по запросу ничего (и после исправления опечатки, и без последних слов): что сделать дальше
      var ex = ["Boss", "кроссовки", "белая рубашка"].map(function (x) { return '<a href="#/catalog?q=' + encodeURIComponent(x) + '">' + esc(x) + "</a>"; }).join(", ");
      els.empty.innerHTML = "<h2>По запросу «" + esc(state.q) + "» ничего не нашлось</h2>" +
        '<p class="ex">Проверьте написание или попробуйте иначе, например: ' + ex + ".</p>" +
        '<div class="empty-acts"><button type="button" class="btn" data-action="clearq">Сбросить поиск</button>' +
        (activeCount() > 1 ? '<button type="button" class="btn ghost" data-action="reset">Сбросить все фильтры</button>' : "") + "</div>";
      els.empty.hidden = false;
    } else if (!n) {
      els.empty.innerHTML = "<h2>Под эти фильтры ничего нет</h2><p>Уберите часть фильтров или расширьте диапазон цены.</p>" +
        '<button type="button" class="btn" data-action="reset">Сбросить фильтры</button>';
      els.empty.hidden = false;
    } else {
      els.empty.hidden = true;
    }
    renderSearchNote();
  }

  // над сеткой: как понят запрос — исправленная опечатка, отброшенные слова, размер без категории
  function renderSearchNote() {
    var Q = SEARCH.Q, parts = [];
    if (Q && filtered.length) {
      var q = function (s) { return "«" + esc(s) + "»"; };
      if (SEARCH.fixed.length) parts.push("<p>Показываем " + SEARCH.fixed.map(function (f) { return q(f[1]); }).join(", ") +
        " вместо " + SEARCH.fixed.map(function (f) { return q(f[0]); }).join(", ") + "</p>");
      if (SEARCH.dropped.length) parts.push("<p>По запросу " + q(state.q) + " ничего не нашлось — показываем без " +
        SEARCH.dropped.map(q).join(", ") + "</p>");
      if (Q.sizeOnly && !state.types.size) {
        var label = Q.parts.filter(function (x) { return x.kind === "size"; }).map(function (x) { return LETTER_Q[x.raw] || x.raw.toUpperCase(); }).join(", ");
        var byType = new Map();
        filtered.forEach(function (p) { if (p._type !== OTHER) byType.set(p._type, (byType.get(p._type) || 0) + 1); });
        var top = Array.from(byType.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
        parts.push("<p>Размер <b>" + esc(label) + "</b> есть у " + fmt(filtered.length) + NBSP + plural(filtered.length, ["вещи", "вещей", "вещей"]) +
          " — выберите категорию</p>" + (top.length ? '<div class="chips">' + top.map(function (t) {
            return '<button type="button" class="chip" data-ntype="' + esc(t[0]) + '"><span>' + esc(cap(t[0])) + '</span><span class="n">' + fmt(t[1]) + "</span></button>";
          }).join("") + "</div>" : ""));
      }
    }
    els.searchNote.innerHTML = parts.join("");
    els.searchNote.hidden = !parts.length;
  }

  function renderPills() {
    var pills = [];
    var add = function (label, kind, value) { pills.push({ label: label, kind: kind, value: value }); };
    state.brands.forEach(function (b) { add(b, "brand", b); });
    state.types.forEach(function (t) { add(cap(t), "type", t); });
    if (state.origin) add(ORIGIN[state.origin], "origin", "");
    if (state.gender) add(GENDERS[state.gender], "gender", "");
    if (state.season) add(SEASONS[state.season].title, "season", "");
    if (state.kw.size) add(cap(kwNames(state.kw)), "kw", "");
    state.sizes.forEach(function (s) { add("Размер " + s, "size", s); });
    state.colors.forEach(function (g) { add("Цвет: " + colorName(g), "color", String(g)); });
    if (state.pmin != null) add("от " + fmt(state.pmin) + " сум", "pmin", "");
    if (state.pmax != null) add("до " + fmt(state.pmax) + " сум", "pmax", "");
    if (state.disc) add("скидка от " + state.disc + "%", "disc", "");
    if (state.q) add("«" + state.q + "»", "q", "");
    if (state.soldout) add("С распроданными", "soldout", "");
    var html = '<p class="count-m" aria-hidden="true">' + items(filtered.length) + "</p>" + pills.map(function (p) {
      return '<button type="button" class="pill" data-kind="' + p.kind + '" data-value="' + esc(p.value) + '" aria-label="Убрать фильтр: ' + esc(p.label) + '">' +
        "<span>" + esc(p.label) + "</span>" + ICON_X + "</button>";
    }).join("");
    if (pills.length > 1) html += '<button type="button" class="pill clear" data-kind="all"><span>Сбросить всё</span></button>';
    els.pills.innerHTML = html;
  }

  function removeFilter(kind, value) {
    if (kind === "brand") state.brands.delete(value);
    else if (kind === "type") state.types.delete(value);
    else if (kind === "size") state.sizes.delete(value);
    else if (kind === "color") state.colors.delete(+value);
    else if (kind === "gender") state.gender = "";
    else if (kind === "origin") state.origin = "";
    else if (kind === "season") state.season = "";
    else if (kind === "kw") state.kw = new Set();
    else if (kind === "pmin") state.pmin = null;
    else if (kind === "pmax") state.pmax = null;
    else if (kind === "disc") state.disc = 0;
    else if (kind === "q") state.q = "";
    else if (kind === "soldout") state.soldout = false;
    else if (kind === "all") { var sort = state.sort; state = freshState(); state.sort = sort; }
    syncControls();
    apply();
  }

  function resetAll() { removeFilter("all"); }

  // состояние -> элементы управления
  function syncControls() {
    els.hq.value = state.q;                // поиск — в шапке (поля в панели фильтров больше нет)
    els.mq.value = state.q;
    els.pmin.value = state.pmin != null ? fmt(state.pmin) : "";
    els.pmax.value = state.pmax != null ? fmt(state.pmax) : "";
    els.disc.value = String(state.disc);
    if (els.disc.value !== String(state.disc)) els.disc.value = "0";
    els.sort.value = state.sort;
    els.fGender.querySelectorAll("input").forEach(function (r) { r.checked = r.value === state.gender; });
    els.fOrigin.querySelectorAll("input").forEach(function (r) { r.checked = r.value === state.origin; });
  }

  function toggleSizes(open) {
    sizesOpen = open;
    layoutSizes();
  }

