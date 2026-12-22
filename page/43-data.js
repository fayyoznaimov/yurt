  /* ---------- загрузка данных ---------- */
  // Каталог частями (catalog_files.py): data/manifest.json — оглавление, словари и счётчики по всему каталогу;
  // data/i/*.js — индекс (часть 0 — «голова»: первые экраны витрины и новинки), data/d/*.js — подробности по
  // корзинам id (по открытию карточки). Витрина работает с первой части, остальные дописываются по мере прихода.
  function valid(d) { return d && typeof d === "object" && Array.isArray(d.products); }

  var HTTP = /^https?:$/.test(location.protocol) && !!window.fetch;
  // файлы частей — JSON в обёртке «__DS("ключ",\n{...}\n);»: по http текст разбирается как JSON,
  // по file:// файл подключается <script> и сам вызывает window.__DS
  var DS_WAIT = {};
  window.__DS = function (key, obj) { var w = DS_WAIT[key]; if (w) { delete DS_WAIT[key]; w(obj); } };
  function loadDS(src, key) {
    return new Promise(function (resolve, reject) {
      DS_WAIT[key] = resolve;
      loadScript(src).then(function () {
        if (DS_WAIT[key] === resolve) { delete DS_WAIT[key]; reject(new Error("в " + src + " нет данных")); }
      }, function (e) { if (DS_WAIT[key] === resolve) delete DS_WAIT[key]; reject(e); });
    });
  }
  function unwrapText(t) { return t.lastIndexOf("__DS(", 0) === 0 ? t.slice(t.indexOf("\n") + 1, t.lastIndexOf("\n)")) : t; }
  // один файл данных; bust — без кэша (закрытые файлы site/admin/ меняются при каждой сборке и имён с хэшем не имеют)
  function getData(path, key, bust) {
    var url = path + (bust ? "?t=" + Date.now() : "");
    if (!HTTP) return loadDS(url, key);
    return fetch(url, bust ? { cache: "no-store" } : undefined).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " " + path);
      return r.text();
    }).then(function (t) { return JSON.parse(unwrapText(t)); });
  }

  function loadData() {
    if (valid(window.DEALS)) return Promise.resolve({ data: window.DEALS, demo: false });
    var L = window.__YL;
    if (L && !L.fail) {
      return viaWorker(L).catch(function (err) {
        if (window.console) console.warn("Каталог через Worker не загрузился, беру products.js:", err && err.message);
        return viaScript();
      });
    }
    return viaScript();
  }

  // старый путь: file:// и браузеры без Worker/потоков — products.js: весь каталог (≤ 30 тыс.) или оглавление частей
  // (window.DEALS_MANIFEST) — тогда части подключаются <script> по одной; затем products.json, затем пример
  function viaScript() {
    PL.creep();
    var viaJs = loadScript("products.js").then(function () {
      if (valid(window.DEALS)) return { data: window.DEALS, demo: false };
      if (window.DEALS_MANIFEST && window.DEALS_MANIFEST.shards) return viaScriptShards(window.DEALS_MANIFEST);
      throw new Error("products.js без window.DEALS");
    });
    return viaJs.catch(function () { return loadJsonOrSample(); });
  }

  /* ---- поток частей каталога: общий для Worker и для <script> ---- */
  var DECODE_SLICE = 2500;     // строк индекса за одну задачу главного потока (~5–10 мс)
  var FEED = { total: 0, nDone: 0, failed: 0, done: {}, queue: [], busy: false, pending: [], bytes: {}, bytesTotal: 0,
    resolve0: null, reject0: null, ask: null, prioK: -1, prefetchId: "" };
  var loadStats = { via: "", chunks: 0, chunkMax: 0 };

  function setManifest(m) {
    MAN = m;
    FACETS = m.facets || null;
    FEED.total = m.shards.length;
    FEED.bytesTotal = m.shards.reduce(function (a, s) { return a + (s.bytes || 0); }, 0) || 1;
    loadStats.shards = m.shards.length;
    loadStats.indexBytes = FEED.bytesTotal;
    // хосты фото — соединение заранее (из словаря; в частях индекса — ещё и по их префиксам, см. decodeRows)
    if (m.dict && m.dict.imgpre) preconnect(m.dict.imgpre);
    self.__IMG = m.img && m.img.base ? m.img : null;            // свой хост фото: токены → адреса (imgTok)
    if (self.__IMG) preconnect([self.__IMG.base + "/"]);
    // товар из прямой ссылки: его подробности — сразу, параллельно с частями индекса
    var pm = /[?&]p=([A-Za-z0-9]{4,16})(&|$)/.exec(location.hash);
    if (pm) FEED.prefetchId = pm[1].toUpperCase();
    if (FEED.prefetchId) prefetchDetailId(FEED.prefetchId);
  }
  function shardIndexFor(id) {
    if (!MAN) return -1;
    var b = hash32(id) & ((MAN.buckets || 256) - 1);
    for (var k = 1; k < MAN.shards.length; k++) { var r = MAN.shards[k].b; if (r && b >= r[0] && b <= r[1]) return k; }
    return -1;
  }
  // товар из ссылки, которого ещё нет: его часть — вне очереди (и в Worker, и в очереди разбора)
  function askShard(id) {
    var k = shardIndexFor(id);
    if (k < 0 || FEED.done[k]) return;
    FEED.prioK = k;
    if (FEED.ask) FEED.ask(k);
    for (var i = 1; i < FEED.queue.length; i++) if (FEED.queue[i].k === k) { FEED.queue.unshift(FEED.queue.splice(i, 1)[0]); break; }
    pumpFeed();
  }
  // Части, кроме первой, качаются и разбираются, когда заставка ушла: иначе на телефоне разбор 22 тыс. товаров
  // держал её на экране ещё секунды. Часть с товаром из прямой ссылки (prioK) не ждёт.
  FEED.calm = false;
  function feedCalm() {
    if (FEED.calm) return;
    FEED.calm = true;
    if (FEED.go) FEED.go();
    pumpFeed();
  }
  // обычная задача в общей очереди: таймеры и касания не ждут (nextTask через scheduler.yield идёт впереди них).
  // Не «background»: на занятой странице такая задача может не дождаться очереди
  var bgTask = window.scheduler && typeof window.scheduler.postTask === "function"
    ? function () { return window.scheduler.postTask(function () {}, { priority: "user-visible" }); } : function () { return nextTask(); };
  function bytesDone() { var n = 0; for (var k in FEED.bytes) n += FEED.bytes[k]; return n; }
  function bgProgress() { PL.overall(Math.min(1, bytesDone() / FEED.bytesTotal)); }

  function feedShard(k, sh) {
    var job = { k: k, sh: sh };
    if (k === 0 || k === FEED.prioK) FEED.queue.unshift(job); else FEED.queue.push(job);
    if (k === 0) FEED.queue.sort(function (a, b) { return (a.k === 0 ? 0 : 1) - (b.k === 0 ? 0 : 1); });
    pumpFeed();
  }
  // часть (столбцы) -> товары: порциями, каждая — своя задача; между порциями браузер рисует и отвечает
  function pumpFeed() {
    if (FEED.busy) return;
    var job = FEED.queue.shift();
    if (!job) return;
    var bg = job.k !== 0 && job.k !== FEED.prioK;
    if (bg && !FEED.calm) { FEED.queue.unshift(job); return; }     // продолжит feedCalm()
    FEED.busy = true;
    var out = [], i = 0, n = job.sh.n || 0;
    (function step() {
      // порциями по 250 строк, пока задача не заняла ~10 мс (на медленном телефоне — меньше строк за задачу)
      var t = performance.now(), stop = Math.min(n, i + DECODE_SLICE);
      try {
        while (i < stop) {
          var e2 = Math.min(stop, i + 250);
          decodeRows(job.sh, i, e2, out);
          i = e2;
          if (performance.now() - t > 10) break;
        }
      } catch (e) { if (window.console) console.error(e); i = n; }
      var end = i;
      var dt = performance.now() - t;
      loadStats.chunks++;
      loadStats.chunkMax = Math.max(loadStats.chunkMax, Math.round(dt * 10) / 10);
      (loadStats.slices = loadStats.slices || []).push([job.k, end, Math.round(dt * 10) / 10]);
      if (job.k === 0) PL.chunk(i, n);
      if (i < n) { (bg ? bgTask() : nextTask()).then(step); return; }
      job.sh = null;
      FEED.busy = false;
      shardDecoded(job.k, out);
      (bg ? bgTask() : nextTask()).then(pumpFeed);
    })();
  }
  // строки индекса -> те же объекты, что из products.json, и через тот же normalize
  var IDX_SETS = new Map(), IDX_ZK = new Map(), IDX_KW = new Map();
  // ключи фильтра размеров строки (P2): 0 — «как у размеров строки» (dict.szk по её размерам), иначе — список номеров
  // dict.zk. Номера = порядок показа. Одинаковые наборы — один общий список строк
  function zkOfRow(sh, i, key, D) {
    var z = sh.zk[i], ck = z === 0 ? "d" + key : "l" + (z && z.join ? z.join(",") : ""), hit = IDX_ZK.get(ck);
    if (hit) return hit;
    var nums = [], j, idx;
    if (z === 0) {
      if (sh.so) { idx = []; for (j = sh.so[i]; j < sh.so[i + 1]; j++) idx.push(sh.sv[j]); } else idx = sh.s[i] || EMPTY;
      for (j = 0; j < idx.length; j++) ((D.szk && D.szk[idx[j]]) || EMPTY).forEach(function (k) { if (nums.indexOf(k) < 0) nums.push(k); });
    } else if (z && z.length) nums = z.slice();
    nums.sort(function (x, y) { return x - y; });
    hit = [];
    for (j = 0; j < nums.length; j++) { var k = D.zk[nums[j]]; if (k != null && hit.indexOf(k) < 0) hit.push(k); }
    if (!hit.length) hit = EMPTY;
    IDX_ZK.set(ck, hit);
    return hit;
  }
  // основы для поиска (P2): основы цвета строки (dict.ckw) + свои (kw) -> строки dict.kw
  function kwOfRow(sh, i, D) {
    var own = sh.kw[i] || EMPTY, c = sh.c[i], ck = c + "|" + own.join(","), hit = IDX_KW.get(ck);
    if (hit) return hit;
    var nums = ((D.ckw && D.ckw[c]) || EMPTY).concat(own), out = [];
    for (var j = 0; j < nums.length; j++) { var k = D.kw && D.kw[nums[j]]; if (k && out.indexOf(k) < 0) out.push(k); }
    hit = out.length ? out : EMPTY;
    IDX_KW.set(ck, hit);
    return hit;
  }
  function decodeRows(sh, from, to, out) {
    var D = MAN.dict, unit = MAN.price_unit || 1, scale = MAN.disc_scale || 10, ep = MAN.seen_epoch || 0, su = MAN.seen_unit || 1;
    var pre = sh.ipd || D.imgpre || [null], suf = D.imgsuf || [null], SZ = D.size || [null], td = sh.td, i, j;
    if (!sh._out) {
      sh._out = new Set(sh.out || []);
      sh._sov = new Map();
      (sh.soi || []).forEach(function (r, k) { sh._sov.set(r, sh.sov[k]); });
      if (sh.ipd) preconnect(sh.ipd);
    }
    var hasZk = !!(sh.zk && D.zk), hasKw = !!(sh.kw && D.kw);
    for (i = from; i < to; i++) {
      var sizes, d = sh.d[i], f = sh.f[i], ni = sh.ni[i], so = sh._sov.get(i), key = "", a, b;
      // набор размеров -> общий отсортированный список (по номерам словаря, без промежуточных массивов строк)
      if (sh.so) { a = sh.so[i]; b = sh.so[i + 1]; for (j = a; j < b; j++) key += sh.sv[j] + ","; }
      else { var si = sh.s[i]; for (j = 0; j < si.length; j++) key += si[j] + ","; }
      sizes = IDX_SETS.get(key);
      if (!sizes) {
        var raw = [];
        if (sh.so) for (j = a; j < b; j++) raw.push(SZ[sh.sv[j]]);
        else for (j = 0; j < si.length; j++) raw.push(SZ[si[j]]);
        sizes = sizeSet(raw);
        IDX_SETS.set(key, sizes);
      }
      // все поля сразу (и те, что допишет normalize): объект создаётся одним куском, без перестроек
      var p = {
        id: sh.id[i], brand: D.brand[sh.b[i]], title: td ? td[sh.t[i]] : sh.t[i], type: D.type[sh.ty[i]],
        gender: D.gender[sh.g[i]], origin: D.origin[sh.o[i]], price_uzs: sh.p[i] * unit,
        discount_pct: d == null || d !== d ? null : d / scale,
        sizes: sizes, sizes_out: so ? so.map(function (x) { return SZ[x]; }) : EMPTY,
        size_system: D.sys[sh.ss[i]], color: D.color[sh.c[i]], in_stock: !sh._out.has(i),
        first_seen: f == null || f !== f ? null : (ep + f * su) * 1000,
        images: ni ? [(pre[sh.ip[i]] || "") + sh.im[i] + (suf[sh.is[i]] || "")] : EMPTY, n_img: ni,
        composition: null, details: null, description: null, fetched_at: null,
        // r, cg, zk, kw — новые столбцы (P1/P2); в старой сборке их нет — normalize даст «как раньше»
        r: sh.r ? sh.r[i] : 0, cg: sh.cg ? sh.cg[i] : -1, zk: hasZk ? zkOfRow(sh, i, key, D) : null, kw: hasKw ? kwOfRow(sh, i, D) : null,
        _code: "", _brand: "", _title: "", _type: "", _gender: null, _sizes: EMPTY, _sizesOut: EMPTY, _out: false, _price: 0,
        _disc: 0, _origin: null, _imgs: EMPTY, _compo: "", _details: EMPTY, _desc: "", _full: false, _ni: 0, _sizeSys: "",
        _color: "", _seen: 0, _rnd: 0, _search: null, _i: 0, _brandRank: 0, _adm: null, _bad: null, _noun: null,
        _r: 0, _cg: -1, _zk: EMPTY, _kw: EMPTY, _tk: null
      };
      p = normalize(p, i);
      if (!p) continue;
      p.sizes = p._sizes; p.sizes_out = p._sizesOut; p.images = p._imgs;   // сырые списки больше не нужны — общие
      out.push(p);
    }
  }
  function shardDecoded(k, list) {
    FEED.done[k] = true;
    FEED.nDone++;
    if (k === 0) { var r = FEED.resolve0; FEED.resolve0 = null; if (r) r(list); }
    else if (START_DONE) addProducts(list);
    else FEED.pending.push(list);
    checkAll();
  }
  function shardFailed(k, msg) {
    if (window.console) console.warn("Часть каталога " + k + " не загрузилась:", msg);
    if (k === 0) { var rj = FEED.reject0; FEED.reject0 = null; if (rj) rj(new Error(msg)); return; }
    FEED.failed++;
    FEED.done[k] = true;
    FEED.nDone++;
    checkAll();
  }
  function checkAll() {
    if (ALL || !MAN || !START_DONE || FEED.nDone < FEED.total || FEED.pending.length || FEED.busy || FEED.queue.length) return;
    allLoaded();
  }

  // товары приходят частями из Worker (столбцы — типизированными массивами); старый products.json — порциями объектов
  function viaWorker(L) {
    return new Promise(function (resolve, reject) {
      var meta = null, list = [], ended = false;
      var stop = function () {
        ended = true;
        L.on = function () {};
        try { L.worker.terminate(); URL.revokeObjectURL(L.src); } catch (e) { /* уже закрыт */ }
      };
      FEED.resolve0 = function (head) {
        resolve({ data: { summary: MAN.summary || {}, site: MAN.site || {}, products: head }, demo: false, normalized: true, sharded: true });
      };
      FEED.reject0 = function (e) { stop(); reject(e); };
      FEED.ask = function (k) { if (!ended) try { L.worker.postMessage({ prio: k }); } catch (e) { /* закрыт */ } };
      FEED.go = function () { if (!ended) try { L.worker.postMessage({ go: 1 }); } catch (e) { /* закрыт */ } };
      if (FEED.calm) FEED.go();
      var handle = function (m) {
        if (ended || !m) return;
        var t = m.t;
        if (t === "manifest") { setManifest(m.m); PL.head(MAN.shards[0].bytes, "", true); loadStats.via = "shards"; }
        else if (t === "sp") { FEED.bytes[m.k] = m.n; if (m.k === 0) PL.bytes(m.n, m.done); bgProgress(); }
        else if (t === "shard") {
          FEED.bytes[m.k] = MAN.shards[m.k].bytes;
          loadStats.parseMax = Math.max(loadStats.parseMax || 0, Math.round(m.parseMs));
          if (m.k === 0) { PL.parsed(m.parseMs, 0); loadStats.headDlMs = Math.round(m.dlMs); loadStats.headParseMs = Math.round(m.parseMs); }
          bgProgress();
          feedShard(m.k, m.sh);
        }
        else if (t === "serr") shardFailed(m.k, m.m);
        else if (t === "send") stop();                     // всё скачано; разбор идёт на главном потоке
        else if (t === "nomanifest") { if (window.console) console.info("Нет data/manifest.json (" + m.m + ") — беру products.json"); }
        // старый формат: products.json целиком
        else if (t === "head") PL.head(m.len, m.enc);
        else if (t === "p") PL.bytes(m.n, m.done);
        else if (t === "meta") {
          meta = m;
          if (m.img && m.img.base) self.__IMG = m.img;
          PL.parsed(m.parseMs, m.bytes);
          Object.assign(loadStats, { via: "worker", bytes: m.bytes, dlMs: Math.round(m.dlMs), parseMs: Math.round(m.parseMs) });
        } else if (t === "chunk") {
          var t0 = performance.now(), items = m.items;
          if (m.ready) for (var j = 0; j < items.length; j++) list.push(items[j]);          // уже подготовлены в Worker
          else for (var k = 0; k < items.length; k++) { var p = normalize(items[k], m.at + k); if (p) list.push(p); }
          var dt = performance.now() - t0;
          loadStats.chunks++;
          loadStats.chunkMax = Math.max(loadStats.chunkMax, Math.round(dt * 10) / 10);
          PL.chunk(m.at + (m.n || items.length), meta ? meta.n : 0);
        } else if (t === "end") {
          stop();
          if (!meta) { reject(new Error("нет данных")); return; }
          resolve({ data: { summary: meta.summary, site: meta.site, products: list }, demo: false, normalized: true });
        } else if (t === "err") { stop(); reject(new Error(m.m)); }
      };
      try { L.worker.postMessage({ norm: normalizeSource() }); } catch (e) { /* подготовим здесь */ }
      // то, что пришло до запуска этого скрипта, — по одному сообщению за задачу
      (function drain() {
        var m = L.q.shift();
        if (!m) { L.on = handle; return; }
        handle(m);
        nextTask().then(drain);
      })();
    });
  }

  // file:// и старые браузеры при большом каталоге: части по одной через <script> (разбор — на главном потоке)
  function viaScriptShards(M) {
    setManifest(M);
    loadStats.via = "script-shards";
    return new Promise(function (resolve, reject) {
      FEED.resolve0 = function (head) {
        resolve({ data: { summary: M.summary || {}, site: M.site || {}, products: head }, demo: false, normalized: true, sharded: true });
      };
      FEED.reject0 = reject;
      var order = M.shards.map(function (_, k) { return k; });
      var pm = /[?&]p=([A-Za-z0-9]{4,16})(&|$)/.exec(location.hash), pk = pm ? shardIndexFor(pm[1].toUpperCase()) : -1;
      if (pk > 0) { order.splice(order.indexOf(pk), 1); order.splice(1, 0, pk); }
      FEED.ask = function (k) { var i = order.indexOf(k); if (i > 0) { order.splice(i, 1); order.unshift(k); } };
      (function next() {
        var k = order.shift();
        if (k == null) return;
        loadDS("data/" + M.shards[k].file, "i/" + k).then(function (sh) {
          FEED.bytes[k] = M.shards[k].bytes;
          bgProgress();
          feedShard(k, sh);
          nextTask().then(next);
        }, function (e) { shardFailed(k, e && e.message); if (k !== 0) next(); });
      })();
    });
  }

  function loadJsonOrSample() {
    var viaJson = fetch("products.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) { if (!valid(d)) throw new Error("нет products"); return { data: d, demo: false }; });
    return viaJson.catch(function () {
      return loadScript("sample-products.js").then(function () {
        if (!valid(window.DEALS)) throw new Error("sample-products.js без window.DEALS");
        return { data: window.DEALS, demo: true };
      });
    });
  }

  // новая часть каталога после запуска витрины: дописать товары, влить в сортировки, обновить видимое
  function addProducts(list) {
    var added = [];
    for (var j = 0; j < list.length; j++) {
      var p = list[j];
      if (byId.has(p._code)) continue;
      p._i = products.length;
      products.push(p);
      added.push(p);
      byId.set(p._code, p);
      var up = p._code.toUpperCase();
      if (!byId.has(up)) byId.set(up, p);
      p._brandRank = brandRank.has(p._brand) ? brandRank.get(p._brand) : brandRank.size;
      if (ADMX) ADMX.apply(p);
    }
    if (!added.length) return;
    _avail = null; _typeCounts = null; _brandCounts = null; REC = null;
    mergeSorted(added);
    revalidateCart();
    if (waitId) {
      var w = findProduct(waitId);
      if (w) { waitId = ""; var st = history.state; openProduct(w, true); pv.depth = st && st.pv === w._code && st.d ? st.d : 0; }
    }
    scheduleRefresh();
  }

  // обновить то, что на экране, — отдельной задачей после части (не таймером: таймеры ждут, пока идёт разбор,
  // а в фоновой вкладке ещё и до секунды); несколько частей подряд — одно обновление
  var refreshQueued = false;
  function scheduleRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    nextTask().then(function () { refreshQueued = false; refreshViews(); });
  }
  var cartSig = "";
  var catalogStale = false;        // пришли товары, пока каталог был скрыт: при входе в него — пересчитать выдачу
  function refreshViews() {
    if (!READY) return;
    if (curView === "catalog") refreshCatalog(); else { catalogStale = true; updateLoadNote(); }
    if (curView === "cart") {
      var sig = cart.map(function (l) { return lineState(l).st + l.price; }).join();
      if (sig !== cartSig) renderCartPage();
    }
    if (curView === "admin/lookup" && ADMX) ADMX.refreshLookup();
  }
  // выдача каталога с новыми товарами: если уже показанные карточки остались первыми — только дописываем
  // счётчики (и добираем карточки до полной порции); иначе перерисовываем столько же карточек на тех же местах
  function refreshCatalog() {
    var next = runFilters(), same = shown <= next.length;
    for (var i = 0; same && i < shown; i++) if (next[i] !== filtered[i]) same = false;
    filtered = next;
    if (same) { if (shown < BATCH) renderMore(true, BATCH - shown); else moreBar(); }
    else redrawCards();
    updateFacets();
    updateSummary();
  }
  // перерисовать столько же карточек на тех же местах (без анимации появления)
  function redrawCards() {
    var keep = Math.max(shown, BATCH);
    els.grid.innerHTML = "";
    shown = 0;
    while (shown < keep && shown < filtered.length) renderMore(true);
    if (!shown) moreBar();
  }
  function updateLoadNote() {
    var el = $("loadNote");
    if (!el) return;
    if (!MAN || ALL) {
      el.hidden = COMPLETE || !MAN;
      if (!el.hidden) el.textContent = "Часть каталога не загрузилась — обновите страницу, чтобы увидеть все товары.";
      el.classList.toggle("off", true);
      return;
    }
    var rest = Math.max(0, (MAN.count || 0) - products.length);
    el.hidden = !rest;
    el.classList.remove("off");
    el.textContent = "Загружаем ещё " + items(rest) + "…";
  }

  // каталог скрыт, а товары уже все — рисуем его первые карточки в простое: переход в него мгновенный
  function prepCatalog() {
    if (curView === "catalog" || !READY) return;
    if (lastFilterKey === null) { apply({ keepHash: true }); lastFilterKey = "catalog?"; }
    else if (catalogStale) { catalogStale = false; refreshCatalog(); }
  }

  // все части пришли: окончательные варианты фильтров, корзина, ленты главной, «нет в каталоге» — теперь правда
  function allLoaded() {
    ALL = true;
    COMPLETE = !FEED.failed;
    var L = window.__YL;
    loadStats.allMs = Math.round(performance.now() - (L ? L.t0 : 0));
    _avail = null; _typeCounts = null; _brandCounts = null;
    // по шагу за задачу — ни одной долгой паузы под пальцем
    var steps = [function () {
      if (waitId) {
        var w = findProduct(waitId), id = waitId;
        waitId = "";
        if (w) openProduct(w, true);
        else if (parseRoute().id) { closeProduct(); writeHash(); toast("Товара {code} уже нет в каталоге", id.slice(0, 20)); }
      }
      revalidateCart();
      updateLoadNote();
      PL.bgDone();
    }, function () {
      var before = JSON.stringify(options);
      buildOptions();
      if (JSON.stringify(options) !== before) {
        sortedCache = {};
        buildFilters();
        syncControls();
        if (curView === "catalog") layoutBrands();
      }
    }, function () {
      refreshViews();
      if (curView === "checkout" && !co.result && !co.busy && !$("coForm")) renderCheckout();
    }, function () {
      renderFooter();
      renderDrawer();
    }, function () {
      idle(warmTokens);                         // основы для поиска у дошедших частей — в простое
      if (homePending && homeDone) homeRails();
      idle(function () { if (ORIGIN_ROUTE[curView]) renderCollection(parseRoute()); });   // страница коллекции — по всему каталогу
      idle(function () { idle(prepCatalog); });
      if (ADMX) { renderHeader(isDemo); ADMX.all(); }
      perfReport();
    }];
    (function run() {
      var f = steps.shift();
      if (!f) return;
      try { f(); } catch (e) { if (window.console) console.error(e); }
      bgTask().then(run);
    })();
  }

  /* ---- подробности карточки: data/d/<корзина>.<хэш>.js ---- */
  var DETAIL = new Map(), DETAIL_MAX = 80, manifestCheck = null;
  function detailFile(id) { return MAN.detail.files[hash32(id) & (MAN.detail.shards - 1)]; }
  function loadDetailFile(file) {
    var hit = DETAIL.get(file);
    if (hit) return hit;
    var pr = getData("data/" + file, file.replace(/\.[0-9a-f]{8}\.js$/, ""));
    DETAIL.set(file, pr);
    pr.catch(function () { DETAIL.delete(file); });
    if (DETAIL.size > DETAIL_MAX) DETAIL.delete(DETAIL.keys().next().value);
    return pr;
  }
  // файла нет (сайт обновился, пока страница открыта) — перечитать оглавление и взять новые имена подробностей
  function refreshManifest() {
    if (!HTTP) return Promise.resolve(false);
    if (manifestCheck) return manifestCheck;
    manifestCheck = fetch("data/manifest.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) {
        if (!m || !m.detail || m.version === MAN.version) return false;
        MAN.detail = m.detail;
        MAN.version = m.version;
        return true;
      }, function () { return false; });
    manifestCheck.then(function () { setTimeout(function () { manifestCheck = null; }, 10000); });
    return manifestCheck;
  }
  var detailWait = new Map();
  function ensureDetail(p) {
    if (p._full || !MAN || !MAN.detail) return Promise.resolve(p);
    var w = detailWait.get(p._code);
    if (w) return w;
    var go = function (retried) {
      return loadDetailFile(detailFile(p._code)).then(function (obj) { applyDetail(p, obj); return p; }, function (err) {
        if (retried) throw err;
        return refreshManifest().then(function (changed) { if (!changed) throw err; return go(true); });
      });
    };
    w = go(false);
    detailWait.set(p._code, w);
    w.then(function () { detailWait.delete(p._code); }, function () { detailWait.delete(p._code); });
    return w;
  }
  function applyDetail(p, obj) {
    if (p._full) return;
    var rec = obj && obj.items ? obj.items[p._code] : null;
    if (rec) {
      var flat = rec[3] || [], pre = obj.pre || [""], suf = obj.suf || [""], imgs = [];
      for (var j = 0; j + 2 < flat.length; j += 3) imgs.push((pre[flat[j]] || "") + flat[j + 1] + (suf[flat[j + 2]] || ""));
      p.description = rec[0]; p.details = rec[1]; p.composition = rec[2]; p.fetched_at = rec[4];
      if (imgs.length) p.images = imgs;
      normDetail(p);
      p._ni = p._imgs.length;
    }
    p._full = true;
  }
  function prefetchDetailId(id) {
    if (!MAN) { FEED.prefetchId = id; return; }
    FEED.prefetchId = "";
    if (MAN.detail) loadDetailFile(detailFile(id)).catch(function () { /* откроется без описания */ });
  }
  // первые видимые карточки выдачи — подробности заранее (на медленной связи и в режиме экономии — нет)
  function prefetchVisible() {
    if (!MAN || !MAN.detail) return;
    var c = navigator.connection;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))) return;
    idle(function () {
      var n = canHover ? 8 : 4, cards = els.grid.querySelectorAll(".card"), k = 0;
      for (var i = 0; i < cards.length && k < n; i++) {
        if (!inView(cards[i])) continue;
        var p = productOf(cards[i]);
        if (p && !p._full) { ensureDetail(p).catch(function () { /* потом */ }); k++; }
      }
    });
  }

  // от чего зависят кнопки заказа: контакт и сервер заказов
  function orderSig() { return contactBase() + "|" + ordersTelegram() + "|" + orderEndpoint(); }
  // кнопки заказа на уже нарисованных карточках, в окне товара и на оформлении — по новым настройкам
  function redrawOrderBits() {
    if (!READY) return;
    redrawCards();
    if (pv.cur) {
      renderPvActions(pv.cur);
      var help = els.pvInfo.querySelector(".pv-sizehelp"), sec = $("pvSizes");
      if (help) help.remove();
      if (sec && wantsSizeHelp(pv.cur)) sec.parentNode.insertAdjacentHTML("beforeend", sizeHelpHtml(pv.cur));
    }
    if (curView === "checkout" && !co.result && !co.busy) { coKeep(); renderCheckout(); }
  }
  // введённое в форму оформления — в co.form (перерисовка формы его не теряет)
  function coKeep() {
    if (!$("coForm")) return;
    var cityVal = coField("coCity"), mk = $("coMarketing"), cs = $("coConsent"), nat = nationalDigits(coField("coPhone"));
    co.form = { name: coField("coName"), phone: phoneOk(nat) ? "+998" + nat : nat || "", city: cityVal === CITY_OTHER ? CITY_OTHER : cityVal,
      cityOther: coField("coCityOther"), comment: coField("coComment"), consent: !!(cs && cs.checked), marketing: !!(mk && mk.checked) };
  }

  // на хостинге перечитываем content.json: правка видна сразу, даже если content.js не пересобран
  function refreshContent() {
    if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
    fetch("content.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        if (!d || typeof d !== "object" || JSON.stringify(d) === JSON.stringify(CONTENT)) return;
        var was = orderSig();
        CONTENT = d;
        renderChrome();
        if (curView === "home" || curView == null) setTitleFor(curView || "home");
        if (orderSig() !== was) redrawOrderBits();   // контакт или сервер заказов появились/пропали — кнопки заказа заново
      })
      .catch(function () { /* нет content.json — остаётся content.js */ });
  }

  // ?admin=1: закрытый модуль site/admin/admin.js (не публикуется) — подключается тегом <script> только в этом режиме
  // (по http и по file://). Ему передаются функции витрины (adminApi), он возвращает крючки (ADMX): блок товара,
  // шапка каталога, поиск по закрытым полям, разбор заказа #/admin/lookup. Покупатель этот файл не загружает
  var ADMX = null, admLoad = null, admFailed = false;
  function adminApi() {
    return {
      $: $, els: els, esc: esc, fmt: fmt, safeUrl: safeUrl, hash32: hash32, idle: idle, getData: getData, loadScript: loadScript,
      normQ: normQ, discShown: discShown, goodImgs: goodImgs, monogram: monogram, findProduct: findProduct, str: str,
      debounce: debounce, crumbs: crumbs, NBSP: NBSP,
      products: function () { return products; }, byId: function () { return byId; }, summary: function () { return SUMMARY; },
      state: function () { return state; }, view: function () { return curView; }, ready: function () { return READY; },
      complete: function () { return COMPLETE; }, pvCur: function () { return pv.cur; },
      renderHeader: function () { renderHeader(isDemo); }, refreshCatalog: refreshCatalog
    };
  }
  function loadAdminModule() {
    if (!ADMIN) return Promise.resolve();
    if (admLoad) return admLoad;
    return (admLoad = loadScript("admin/admin.js?t=" + Date.now()).then(function () {
      ADMX = typeof window.IPAK_ADMIN === "function" ? window.IPAK_ADMIN(adminApi()) : null;
      if (!ADMX) throw new Error("в admin/admin.js нет window.IPAK_ADMIN");
    }).catch(function (e) {
      ADMX = null;
      admFailed = true;
      if (window.console) console.warn("Админ-модуль не загрузился:", e && e.message);
    }).then(function () {
      renderAdminNote();
      if (curView === "admin/lookup") renderLookupView();
    }));
  }
  // при запуске (до сортировок): модуль, затем его закрытые данные
  function loadAdminExtra() {
    return loadAdminModule().then(function () { return ADMX ? ADMX.loadExtra() : null; });
  }
  function renderLookupView() {
    if (ADMX) { ADMX.renderLookup(); return; }
    els.viewPage.innerHTML = '<div class="wrap page">' + crumbs("Разбор заказа") + '<div class="prose"><h1>Разбор заказа</h1><p>' +
      (admFailed ? "Админ-модуль site/admin/admin.js не загрузился." : "Загружаем…") + "</p></div></div>";
  }

  // запасной код, если в данных нет id: короткий, без намёка на магазин
  function fallbackId(p, i) {
    var s = [p.brand, p.title, p.color, p.price_uzs, i].join("|");
    return ("0000000" + hash32(s).toString(36).toUpperCase()).slice(-7);
  }

  function strList(a) {
    var out = [];
    (Array.isArray(a) ? a : []).forEach(function (s) {
      s = String(s == null ? "" : s).trim();
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  // одинаковые наборы размеров (их немного разных) — один общий отсортированный список на все товары
  var SIZE_SETS = new Map();
  function sizeSet(list) {
    if (!list || !list.length) return EMPTY;
    if (list._norm) return list;                 // уже общий отсортированный список (части каталога)
    var key = list.join("\u0001"), hit = SIZE_SETS.get(key);
    if (hit) return hit;
    hit = strList(list).sort(cmpSize);
    if (!hit.length) hit = EMPTY;
    else hit._norm = true;
    SIZE_SETS.set(key, hit);
    return hit;
  }
  // подробности карточки (описание, состав, пункты, все фото) — из products.js/json сразу, из частей — по открытию
  function normDetail(p) {
    var src = Array.isArray(p.images) ? p.images : EMPTY, imgs = [];
    for (var i = 0; i < src.length; i++) { var u = safeUrl(imgTok(src[i]), true); if (u && imgs.indexOf(u) < 0) imgs.push(u); }
    p._imgs = imgs;
    p._compo = typeof p.composition === "string" ? p.composition.trim() : "";
    p._details = Array.isArray(p.details) && p.details.length ? strList(p.details) : EMPTY;
    p._desc = typeof p.description === "string" ? p.description.trim() : "";
  }
  function normalize(p, i) {
    if (!p || typeof p !== "object") return null;
    var price = Number(p.price_uzs);
    if (!isFinite(price) || price <= 0) return null;
    var id = String(p.id == null ? "" : p.id).trim() || fallbackId(p, i);
    var disc = Number(p.discount_pct);
    if (!isFinite(disc) || disc <= 0) disc = 0;
    var out = p.in_stock === false;                    // распродан: размеров в наличии нет
    var sizes = out ? EMPTY : sizeSet(p.sizes);
    var sizesOut = out || (p.sizes_out && p.sizes_out.length) ? sizeSet((out ? [].concat(p.sizes_out || [], p.sizes || []) : p.sizes_out)
      .filter(function (s) { return sizes.indexOf(String(s).trim()) < 0; })) : EMPTY;
    var brand = String(p.brand || "").trim() || "Без бренда";
    var title = String(p.title || "").trim();
    // старое поле code (с префиксом магазина) намеренно не используется — только нейтральный id
    var origin = ORIGIN[p.origin] ? p.origin : ORIGIN[p.country] ? p.country : null;     // страна — только из поля origin
    var color = typeof p.color === "string" ? p.color.trim() : "";
    var type = typeof p.type === "string" && p.type.trim() ? p.type.trim() : OTHER;
    // first_seen: строка ISO (products.json) или миллисекунды (части каталога)
    var seen = typeof p.first_seen === "number" ? p.first_seen : p.first_seen ? Date.parse(p.first_seen) : NaN;
    // поля дописываются в сам объект (он наш: копия из Worker или из products.js) — вдвое меньше памяти и сборок мусора
    p._code = id; p._brand = brand; p._title = title || brand;
    p._type = type;
    p._gender = GENDERS[p.gender] ? p.gender : null;
    p._sizes = sizes; p._sizesOut = sizesOut; p._out = out; p._price = price; p._disc = disc; p._origin = origin;
    normDetail(p);
    // _full — подробности уже есть (в записи из части индекса их нет: n_img — сколько всего фото)
    p._full = p.n_img == null;
    p._ni = p._full ? p._imgs.length : Math.max(p._imgs.length, +p.n_img || 0);
    p._sizeSys = typeof p.size_system === "string" ? p.size_system.trim() : "";
    p._color = color;
    p._seen = isFinite(seen) ? seen : 0;
    p._rnd = hash32(id + DAY) / 4294967296;
    p._search = null;                    // строка поиска режима ?admin=1 (site/admin/admin.js)
    p._i = i; p._brandRank = 0;          // поля, которые заполнятся позже, — сразу: форма объекта не меняется
    p._adm = null; p._bad = null; p._noun = null;   // _noun — первое слово названия для «Похожих» (titleNoun)
    // «Рекомендуем» (r: больше — раньше), группа цвета, ключи фильтра размеров (старые сборки — размеры как есть),
    // основы для поиска; _tk — номера основ товара для поиска (считаются при первом поиске, tokensOf)
    p._r = +p.r > 0 ? +p.r : 0;
    p._cg = typeof p.cg === "number" && p.cg >= 0 ? p.cg : -1;
    p._zk = out ? EMPTY : Array.isArray(p.zk) ? (p.zk.length ? p.zk : EMPTY) : sizes;
    p._kw = Array.isArray(p.kw) && p.kw.length ? p.kw : EMPTY;
    p._tk = null;
    return p;
  }
  // normalize и всё, что ему нужно, — текстом для Worker (там нет доступа к этому скрипту)
  function normalizeSource() {
    return "var GENDERS = " + JSON.stringify(GENDERS) + ", ORIGIN = " + JSON.stringify(ORIGIN) + ", OTHER = " + JSON.stringify(OTHER) +
      ", DAY = " + JSON.stringify(DAY) + ", LETTER_SIZES = " + JSON.stringify(LETTER_SIZES) + ", EMPTY = [], SIZE_KEYS = new Map(), SIZE_SETS = new Map()" +
      ", IMG_TOK = /^[a-z2-7]{16}$/;\n" +
      [sizeKey, cmpSize, strList, imgTok, safeUrl, hash32, fallbackId, sizeSet, normDetail, normalize].map(String).join("\n") + "\nreturn normalize;";
  }
