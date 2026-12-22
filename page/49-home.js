  /* ---------- главная ---------- */
  // не больше max вещей одного бренда — чтобы лента не состояла из одного бренда
  function diversify(list, max, n, keyFn) {
    keyFn = keyFn || function (p) { return p._brand; };
    var cnt = new Map(), out = [];
    for (var i = 0; i < list.length && out.length < n; i++) {
      var k = keyFn(list[i]), c = cnt.get(k) || 0;
      if (c >= max) continue;
      cnt.set(k, c + 1);
      out.push(list[i]);
    }
    return out;
  }
  function withPhoto(list) { return list.filter(function (p) { return !p._out && p._imgs.length; }); }
  function byDisc(a, b) { return b._disc - a._disc || a._rnd - b._rnd; }
  // «Рекомендуем» (r из сборки), при равных — по скидке; без r (старая сборка) — просто по скидке
  function byRec(a, b) { return b._r - a._r || byDisc(a, b); }
  // фото с нашего сайта (img/…) или своего хоста фото (IMG_W) грузятся быстрее
  function ownPhoto(p) { return p._imgs.length && (/^img\//.test(p._imgs[0]) || IMG_W.test(p._imgs[0])); }

  function renderHome() {
    if (!READY || homeDone) return;
    homeDone = true;
    renderEntry();
    renderBrandGrid();
    armReveal(document.querySelectorAll("#viewHome .rv:not(.in)"));
    // сезон, «Новинки» и «Скидки» — в простое, каждая своей задачей; «голова» каталога (часть 0) уже содержит лучшее
    // по r и самые новые вещи, после полной загрузки ленты тихо уточняются (homeRails)
    sortedProducts("new");      // сейчас (пока товаров — «голова»), дальше части вливаются слиянием
    runIdle([
      function () { var top = $("railsTop"); top.innerHTML = newHtml("", ""); initRails(top); newArm(top); },
      function () { renderSeason($("seasonHome"), "", ""); },
      function () { var m = $("railsMore"); m.innerHTML = HOME_RUBRICS.map(function (r) { return rubricSection(r, "", ""); }).join(""); initRails(m); }
    ]);
    if (ALL) homeRails(); else homePending = true;
  }
  var homePending = false;
  /* ---------- «Новинки»: полоса сразу после входа (главная) и после переключателя пола (коллекции) ----------
     newPick: вещи по дате появления (first_seen → _seen, список «new» по убыванию) за последние NEW_DAYS дней —
     в наличии, с фото, по стране/полу, ≤ 2 одного бренда; week — сколько таких всего (подпись «за неделю»).
     Меньше 8 за неделю — 12 самых новых независимо от даты (week = 0, подпись без числа). Нет first_seen ни у одной
     вещи — null (блок не показывается). Главная карточка — самая новая; по кругу (data-cycle) — первые NEW_CYCLE вещей,
     лента — следующие NEW_RAIL. Бренды недели — по числу вещей, для бегущей строки */
  var NEW_DAYS = 7, NEW_RAIL = 12, NEW_CYCLE = 5, NEW_EVERY = 8000;
  function newPick(origin, gender) {
    var list = sortedProducts("new"), since = Date.now() - NEW_DAYS * 864e5;
    if (!list.length || !list[0]._seen) return null;
    var ok = function (p) { return !p._out && p._imgs.length && p._seen > 0 && (!origin || p._origin === origin) && (!gender || p._gender === gender); };
    var pool = [], cnt = new Map(), brands = new Map(), week = 0, i, p, c;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (p._out || p._seen < since) break;               // по убыванию даты, распроданные — в конце
      if (!ok(p)) continue;
      week++;
      brands.set(p._brand, (brands.get(p._brand) || 0) + 1);
      c = cnt.get(p._brand) || 0;
      if (pool.length < 1 + NEW_RAIL && c < 2) { cnt.set(p._brand, c + 1); pool.push(p); }
    }
    if (week < 8) {
      pool = []; cnt = new Map(); brands = new Map(); week = 0;
      for (i = 0; i < list.length && pool.length < 12; i++) {
        p = list[i];
        if (p._out || !p._seen) break;
        if (!ok(p)) continue;
        c = cnt.get(p._brand) || 0;
        if (c >= 2) continue;
        cnt.set(p._brand, c + 1); pool.push(p);
        brands.set(p._brand, (brands.get(p._brand) || 0) + 1);
      }
    }
    if (pool.length < 2) return null;
    var bl = Array.from(brands.entries()).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
    return { pool: pool, week: week, brands: bl };
  }
  function newCopyHtml(p) {
    return '<span class="m-brand">' + esc(p._brand) + '</span><span class="m-title">' + esc(p._title) + "</span>" +
      '<span class="m-price">' + fmt(p._price) + ' <span class="cur">сум</span></span><span class="btn">Смотреть</span>';
  }
  // главная карточка: два слоя фото (второй — для перекрёстного растворения при смене, newSwap), текст, кнопка
  function newHeroHtml(p, cycle) {
    var src = goodImgs(p)[0];
    return '<article class="nw-hero" data-pid="' + esc(p._code) + '" data-cycle="' + esc(cycle.join(",")) + '">' +
      '<a class="mcard-link" href="#/?p=' + encodeURIComponent(p._code) + '" data-open="' + esc(p._code) + '">' +
      '<div class="media ld" data-mono="' + esc(monogram(p._brand)) + '">' +
      '<img class="on" src="' + esc(src) + '" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer">' +
      '<img alt="" decoding="async" referrerpolicy="no-referrer"></div>' +
      '<span class="nw-copy">' + newCopyHtml(p) + "</span></a></article>";
  }
  function newHtml(origin, gender) {
    var d = newPick(origin, gender);
    if (!d) return "";
    var hero = d.pool[0], rail = d.pool.slice(1, 1 + NEW_RAIL), cycle = d.pool.slice(0, NEW_CYCLE).map(function (p) { return p._code; });
    var where = origin ? ORIGIN[origin] + (gender ? " · " + GENDERS[gender].toLowerCase() : "") : "";
    // число за неделю показываем, только если это не весь каталог (после первичной сборки все вещи «новые»)
    var sub = d.week && d.week < products.length * 0.3
      ? "За неделю в каталоге " + (d.week % 10 === 1 && d.week % 100 !== 11 ? "появилась " : "появилось ") + '<span class="nw-n">' + fmt(d.week) + "</span>" + NBSP + esc(plural(d.week, ["новая вещь", "новые вещи", "новых вещей"])) + (where ? " — " + esc(where) : "")
      : "Самое свежее в каталоге" + (where ? " — " + esc(where) : "");
    var link = catHref({ sort: "new", origin: origin, gender: gender }), id = "nw" + hash32("new" + origin + gender).toString(36);
    return '<section class="sec nw rv" data-rk="new" aria-labelledby="' + id + '"><div class="wrap">' +
      '<div class="sec-head"><div><h2 id="' + id + '">Новинки</h2><p>' + sub + "</p></div>" +
      '<div class="sec-tools"><a href="' + esc(link) + '">Смотреть все</a>' +
      '<button type="button" class="rail-btn" data-rail="-1" aria-label="Прокрутить назад">' + ICON_PREV + '</button><button type="button" class="rail-btn" data-rail="1" aria-label="Прокрутить вперёд">' + ICON_NEXT + "</button></div></div>" +
      '<div class="nw-body">' + newHeroHtml(hero, cycle) + '<div class="nw-rail"><div class="rail" role="list">' + rail.map(miniHtml).join("") + "</div></div></div>" +
      '<div class="nw-mq" aria-hidden="true"><span class="nw-lead">' + (d.week ? "Бренды этой недели" : "Бренды новинок") + '</span><div class="ent-mq">' + marqueeHtml(d.brands) + "</div></div>" +
      "</div></section>";
  }
  // главная карточка меняет вещь раз в NEW_EVERY (перекрёстное растворение двух слоёв фото, текст — коротким
  // затуханием); только при движении, только пока блок на экране и вкладка видна (IntersectionObserver / visibilitychange);
  // за экраном — пауза, бегущая строка тоже стоит (.off)
  function newArm(root) {
    (root || document).querySelectorAll(".nw").forEach(function (sec) {
      if (sec._nw) return;
      sec._nw = true;
      var hero = sec.querySelector(".nw-hero");
      sec._nwCodes = hero ? hero.getAttribute("data-cycle").split(",").filter(Boolean) : [];
      sec._nwK = 0; sec._nwTok = 0; sec._nwOn = false;
      if (!MO || !("IntersectionObserver" in window)) return;
      new IntersectionObserver(function (en) {
        var on = en[0].isIntersecting;
        sec.classList.toggle("off", !on);
        sec._nwOn = on;
        if (on) newSchedule(sec); else clearTimeout(sec._nwT);
      }, { rootMargin: "40px 0px" }).observe(sec);
    });
  }
  function newSchedule(sec) {
    clearTimeout(sec._nwT);
    if (sec._nwCodes.length < 2 || !sec.isConnected) return;
    sec._nwT = setTimeout(function () { newSwap(sec); }, NEW_EVERY);
  }
  function newSwap(sec) {
    sec._nwT = 0;
    var hero = sec.querySelector(".nw-hero");
    if (!hero || !sec.isConnected) return;
    if (!sec._nwOn || document.hidden || !sec.classList.contains("in")) { newSchedule(sec); return; }
    var codes = sec._nwCodes, k = sec._nwK, p = null, tries = codes.length;
    while (tries-- > 0) {
      k = (k + 1) % codes.length;
      var q = byId.get(codes[k]);
      if (q && !q._out && goodImgs(q).length) { p = q; break; }
    }
    if (!p || k === sec._nwK) { newSchedule(sec); return; }
    var imgs = hero.querySelectorAll(".media img"), cur = hero.querySelector(".media img.on"), nxt = cur === imgs[0] ? imgs[1] : imgs[0];
    if (!cur || !nxt) return;
    var src = goodImgs(p)[0], tok = ++sec._nwTok;
    var show = function () {
      if (tok !== sec._nwTok || !hero.isConnected) return;
      sec._nwK = k;
      nxt.classList.add("on"); cur.classList.remove("on");
      hero.setAttribute("data-pid", p._code);
      hero.querySelector(".media").setAttribute("data-mono", monogram(p._brand));
      var a = hero.querySelector(".mcard-link");
      a.setAttribute("href", "#/?p=" + encodeURIComponent(p._code));
      a.setAttribute("data-open", p._code);
      var copy = hero.querySelector(".nw-copy");
      copy.classList.add("sw");
      setTimeout(function () { copy.innerHTML = newCopyHtml(p); copy.classList.remove("sw"); }, 240);
      newSchedule(sec);
    };
    var skip = function () { if (tok === sec._nwTok) newSchedule(sec); };
    if (nxt.getAttribute("src") !== src) nxt.setAttribute("src", src);
    if (nxt.complete && nxt.naturalWidth) { show(); return; }
    if (nxt.decode) nxt.decode().then(show, skip);
    else { nxt.onload = function () { nxt.onload = null; show(); }; nxt.onerror = function () { nxt.onerror = null; skip(); }; }
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    document.querySelectorAll(".nw").forEach(function (sec) { if (sec._nw && sec._nwOn) newSchedule(sec); });
  });
  // ленты — в простое браузера, каждая своей задачей (сортировка 150 тыс. — десятки мс)
  function runIdle(queue) {
    idle(function runQueue() {
      var f = queue.shift();
      if (!f) return;
      var t = performance.now();
      f(queue);
      var L = window.__YL;
      if (L && L.gaps) (L.idle = L.idle || []).push(Math.round((performance.now() - t) * 10) / 10);
      idle(runQueue);
    });
  }
  // весь каталог пришёл: «Новинки», сезон и «Скидки» — по всему каталогу (тихо, без повторного появления)
  function homeRails() {
    homePending = false;
    runIdle([
      function () { refreshRubrics($("railsTop"), "", ""); },
      function () { refreshRubrics($("seasonHome"), "", ""); },
      function () { refreshRubrics($("railsMore"), "", ""); },
      function () {
        ["IT", "TR"].forEach(function (o) {
          var el = $("ent" + o), st = originStats(o, "");
          if (!el || !st.count) return;
          el.querySelector("[data-sub]").textContent = originSub(st, "");
          var mq = el.querySelector(".ent-mq .mq"), fresh = marqueeHtml(st.brands);
          if (!mq || mq.textContent !== fresh.replace(/<[^>]+>/g, "")) el.querySelector(".ent-mq").innerHTML = fresh;
        });
      }
    ]);
  }

  /* ====================================================================
     ВИТРИНА (редизайн): вход «Италия / Турция», страницы коллекций #/it и #/tr (?for=men|women), сезоны, рубрики.
     Всё — только из каталога: вещи в наличии с фото, по порядку «Рекомендуем» (r). Рубрика короче RUBRIC_MIN не показывается.
     Конфигурация рубрик — RUBRICS (ниже), сезонов — SEASONS; стили появления — data-motion (CSS «движение рубрик»).
     ==================================================================== */
  var ORIGIN_ROUTE = { it: "IT", tr: "TR" };             // маршрут -> код страны в данных
  var ROUTE_OF = { IT: "it", TR: "tr" };
  var GENDER_KEY = "shop.gender.v1";                     // последний выбор «Мужское / Женское» (для #/it без ?for=)
  // сезоны (Ташкент, UTC+5): месяц -> сезон. types — и рубрика «по сезону», и фильтр каталога ?season=;
  // shoes — летняя обувь по словам названия (сандалии, эспадрильи…)
  // prefer — слова названия, которые для ленты сезона берутся первыми (осень — куртки и кардиганы, зима — пальто и пуховики:
  // иначе у соседних сезонов с общими категориями лента была бы одна и та же); extra — категории вне types, из которых
  // подходят только вещи с такими словами (летняя обувь — сандалии и эспадрильи, зимние аксессуары — шарфы и перчатки)
  var SEASONS = {
    autumn: { title: "Осень", sub: "Куртки, пальто, свитеры", types: ["куртки и пальто", "свитеры и кардиганы"],
      prefer: /куртк|тренч|бомбер|кардиган|джемпер|жилет/i },
    winter: { title: "Зима", sub: "Пальто, пуховики, свитеры, толстовки", types: ["куртки и пальто", "свитеры и кардиганы", "толстовки"],
      prefer: /пухов|пальто|парк|дублён|свитер|водолазк|худи|толстовк|шерст|кашемир/i, extra: { "аксессуары": /шарф|перчатк|шапк/i } },
    spring: { title: "Весна", sub: "Рубашки, пиджаки, платья, обувь", types: ["рубашки", "пиджаки и костюмы", "платья", "обувь"],
      prefer: /рубашк|блузк|пиджак|платье|кроссовк|лофер|мокасин|плащ|тренч/i },
    summer: { title: "Лето", sub: "Футболки и поло, шорты, платья, юбки, сандалии", types: ["футболки и поло", "шорты", "платья", "юбки"],
      prefer: /футболк|поло|шорт|топ|юбк|сандал|эспадриль|шлёпан|мюли|лён|льнян/i,
      extra: { "обувь": /сандал|босонож|шлёпан|шлепан|эспадриль|мюли|вьетнам|сабо|слайд/i, "аксессуары": /солнцезащитн|панам|пляжн/i } }
  };
  var SEASON_ORDER = ["autumn", "winter", "spring", "summer"];
  function currentSeason() {
    var m = new Date(Date.now() + 5 * 3600e3).getUTCMonth() + 1;
    return m >= 9 && m <= 11 ? "autumn" : m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : "summer";
  }
  function seasonOk(p, s) {
    var S = SEASONS[s];
    if (!S) return true;
    if (S.types.indexOf(p._type) >= 0) return true;
    var x = S.extra && S.extra[p._type];
    return !!(x && x.test(p._title));
  }
  // подписи основ kw (dict.kw) в пилюле фильтра «материал»
  var KW_LABEL = { "шерст": "шерсть", "кашемир": "кашемир", "меринос": "меринос", "альпак": "альпака", "кож": "кожа", "хлоп": "хлопок",
    "шелк": "шёлк", "лен": "лён", "льн": "лён", "замш": "замша", "мохер": "мохер" };
  function kwLabel(k) { return KW_LABEL[k] || k; }
  // бренды «первого ряда» для «Гардероба руководителя» (только для подбора вещей рубрики; «Смотреть все» ведёт по категориям)
  var TIER_BRANDS = ["Kiton", "Canali", "Giorgio Armani", "Tod's", "Boss", "Eleventy", "Barba Napoli", "Tombolini", "Doucal's", "Bally",
    "Gucci", "Dior", "Moorer", "Jacob Cohën", "Hackett", "Boggi Milano", "Emporio Armani", "Paul & Shark", "Gran Sasso",
    "Filippo De Laurentiis", "Tramarossa", "Harmont & Blaine", "Montecore"];
  // рубрики коллекций: ключ «страна|пол». f — фильтр: types (категории), kw (основы dict.kw — любая из), max (цена до, сум),
  // min (скидка от, %), tier (только TIER_BRANDS). motion — tilt | heavy | float | curtain | sway | pop | tick (CSS «движение рубрик»);
  // layout — rail | mosaic.
  // Ссылка «Смотреть все» строится из f (кроме tier). Порядок — порядок на странице; редактировать можно свободно
  var RUBRIC_MIN = 6, RUBRIC_N = 8;
  var RUBRICS = {
    "IT|men": [
      { id: "exec", title: "Гардероб руководителя", sub: "Костюмы, рубашки и обувь первых итальянских домов", f: { types: ["пиджаки и костюмы", "рубашки", "обувь"], tier: true }, motion: "curtain", layout: "mosaic" },
      { id: "shoes", title: "Обувь из Италии", f: { types: ["обувь"] }, motion: "tilt", layout: "rail" },
      { id: "wool", title: "Кашемир и шерсть", sub: "Натуральные волокна — свитеры, пиджаки, пальто", f: { kw: ["кашемир", "шерст", "меринос", "альпак"] }, motion: "float", layout: "rail" },
      { id: "outer", title: "Куртки и пальто", f: { types: ["куртки и пальто"] }, motion: "heavy", layout: "mosaic" },
      { id: "sale", title: "Скидки от 50%", f: { min: 50 }, motion: "tick", layout: "rail" }
    ],
    "IT|women": [
      { id: "dress", title: "Платья", f: { types: ["платья"] }, motion: "sway", layout: "mosaic" },
      { id: "bags", title: "Сумки и аксессуары", f: { types: ["сумки", "аксессуары"] }, motion: "pop", layout: "rail" },
      { id: "outer", title: "Верхняя одежда", f: { types: ["куртки и пальто"] }, motion: "heavy", layout: "mosaic" },
      { id: "shoes", title: "Обувь", f: { types: ["обувь"] }, motion: "tilt", layout: "rail" },
      { id: "sale", title: "Скидки от 50%", f: { min: 50 }, motion: "tick", layout: "rail" }
    ],
    "TR|men": [
      { id: "shirts", title: "Рубашки и поло до 1 млн", f: { types: ["рубашки", "футболки и поло"], max: 1000000 }, motion: "pop", layout: "mosaic" },
      { id: "suits", title: "Костюмы", f: { types: ["пиджаки и костюмы"] }, motion: "curtain", layout: "rail" },
      { id: "shoes", title: "Обувь", f: { types: ["обувь"] }, motion: "tilt", layout: "rail" },
      { id: "sale", title: "Скидки от 50%", f: { min: 50 }, motion: "tick", layout: "mosaic" }
    ],
    "TR|women": [
      { id: "dress", title: "Платья и юбки", f: { types: ["платья", "юбки"] }, motion: "sway", layout: "mosaic" },
      { id: "outer", title: "Верхняя одежда", f: { types: ["куртки и пальто"] }, motion: "heavy", layout: "rail" },
      { id: "cheap", title: "До 700 000 сум", f: { max: 700000 }, motion: "pop", layout: "mosaic" },
      { id: "shoes", title: "Обувь", f: { types: ["обувь"] }, motion: "tilt", layout: "rail" }
    ]
  };
  // главная: одна рубрика на обе страны (ленты «Новинки» и «Бренды» — прежние)
  var HOME_RUBRICS = [{ id: "sale", title: "Скидки от 50%", sub: "Италия и Турция", f: { min: 50 }, motion: "tick", layout: "rail" }];

  // проверка вещи под рубрику (страна и пол — снаружи; вещь без пола — только в рубрики без пола)
  function rubricTest(f, origin, gender) {
    var kwSet = f.kw ? new Set(f.kw) : null, tier = f.tier ? new Set(TIER_BRANDS) : null;
    return function (p) {
      if (p._out || !p._imgs.length) return false;
      if (origin && p._origin !== origin) return false;
      if (gender && p._gender !== gender) return false;
      if (f.types && f.types.indexOf(p._type) < 0) return false;
      if (f.max && p._price > f.max) return false;
      if (f.min && p._disc < f.min) return false;
      if (tier && !tier.has(p._brand)) return false;
      if (f.season && !seasonOk(p, f.season)) return false;
      if (kwSet) {
        var ok = false, k = p._kw;
        for (var i = 0; i < k.length; i++) if (kwSet.has(k[i])) { ok = true; break; }
        if (!ok) return false;
      }
      return true;
    };
  }
  // подбор: по порядку «Рекомендуем», не больше brandMax одного бренда, категории по очереди (если их несколько);
  // total — сколько вещей подходит всего (для «Смотреть все · N»). Один проход по витрине (~55 тыс.) — единицы мс
  // prefer (RegExp по названию) — такие вещи берутся первыми (первый проход), остальные добирают ленту вторым проходом
  function pickRubric(test, n, types, brandMax, prefer) {
    var list = sortedProducts("rec"), byType = types && types.length > 1 ? new Map() : null, cnt = new Map(), out = [], total = 0;
    var perType = byType ? Math.ceil(n / types.length) + 1 : n, bm = brandMax || 2;
    var passes = prefer ? [prefer, null] : [null];
    for (var pass = 0; pass < passes.length; pass++) {
      var pf = passes[pass];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (p._out) break;                     // распроданные — в конце списка
        if (!test(p)) continue;
        if (pass === 0) total++;
        if (out.length >= n) { if (pass === 0) continue; break; }
        if (pf && !pf.test(p._title)) continue;
        if (pass > 0 && out.indexOf(p) >= 0) continue;
        var c = cnt.get(p._brand) || 0;
        if (c >= bm) continue;
        if (byType) { var t = byType.get(p._type) || 0; if (t >= perType) continue; byType.set(p._type, t + 1); }
        cnt.set(p._brand, c + 1);
        out.push(p);
      }
    }
    out.total = total;
    return out;
  }
  // ссылка «Смотреть все» рубрики — каталог с теми же фильтрами (origin, for, type, kw, to, disc, season)
  function rubricLink(r, origin, gender) {
    var f = r.f || {};
    return catHref({ origin: origin, gender: gender, types: f.types, kw: f.kw, to: f.max, disc: f.min, season: f.season });
  }
  // карточка рубрики: .rk + что нужно её движению — float: своя фаза и период покачивания (по коду вещи — стабильно между
  // перерисовками); curtain: шёлковая линия над текстом; pop: слой блика поверх фото
  function rubCard(p, motion) {
    var h = miniHtml(p).replace('class="mcard', 'class="mcard rk');
    if (motion === "float") {
      var z = hash32(p._code);
      h = h.replace('<article class="mcard rk"', '<article class="mcard rk" style="--ph:' + ((z % 97) / 97).toFixed(2) + ';--sd:' + (4.2 + (z >> 7) % 23 / 10).toFixed(1) + 's"');
    } else if (motion === "curtain") h = h.replace('</div><span class="m-brand">', '</div><i class="ln" aria-hidden="true"></i><span class="m-brand">');
    else if (motion === "pop") h = h.replace('</div><span class="m-brand">', '<i class="gloss" aria-hidden="true"></i></div><span class="m-brand">');
    return h;
  }
  function rubricHtml(r, items, link) {
    var id = "rub" + hash32(r.id + r.title + (r.key || "")).toString(36);
    var cards = items.map(function (p) { return rubCard(p, r.motion); }).join("");
    var total = items.total || items.length, more = total > items.length ? " · " + fmt(total) : "";
    var body = r.layout === "mosaic"
      ? '<div class="mosaic" role="list">' + cards + '<a class="m-cta" href="' + esc(link) + '"><span>Смотреть все' + more + "</span></a></div>"
      : '<div class="rail" role="list">' + cards + "</div>";
    return '<section class="rub rv" data-motion="' + esc(r.motion || "float") + '" data-rk="' + esc(r.id) + '" aria-labelledby="' + id + '"><div class="wrap">' +
      '<div class="sec-head"><div><h2 id="' + id + '">' + esc(r.title) + "</h2>" + (r.sub ? "<p>" + esc(r.sub) + "</p>" : "") + "</div>" +
      '<div class="sec-tools"><a href="' + esc(link) + '">Смотреть все' + more + "</a>" +
      (r.layout !== "mosaic" ? '<button type="button" class="rail-btn" data-rail="-1" aria-label="Прокрутить назад">' + ICON_PREV + '</button><button type="button" class="rail-btn" data-rail="1" aria-label="Прокрутить вперёд">' + ICON_NEXT + "</button>" : "") +
      "</div></div>" + body + "</div></section>";
  }
  // рубрика целиком: вещи, ссылка; "" — если вещей меньше RUBRIC_MIN
  function rubricSection(r, origin, gender) {
    // у Турции брендов мало (7) — до 3 вещей одного бренда, у Италии — до 2
    var items = pickRubric(rubricTest(r.f || {}, origin, gender), RUBRIC_N, r.f && r.f.types, origin === "TR" ? 3 : 2);
    if (items.length < RUBRIC_MIN) return "";
    return rubricHtml(r, items, rubricLink(r, origin, gender));
  }
  // «Скидки»: цена отсчитывается вниз от старой (цена/(1−скидка)), только при движении; один раз на рубрику
  function tickPrices(sec) {
    if (!MO || sec._ticked) return;
    sec._ticked = true;
    var rows = [];
    sec.querySelectorAll(".mcard[data-pid]").forEach(function (c) {
      var p = byId.get(c.getAttribute("data-pid")), el = c.querySelector(".m-price");
      if (!p || !el || p._disc <= 0 || el.querySelector(".tk")) return;
      var was = Math.round(p._price / (1 - p._disc / 100) / 10000) * 10000;
      if (was <= p._price) return;
      el.innerHTML = '<span class="tk">' + fmt(p._price) + '</span> <span class="cur">сум</span><span class="was">' + fmt(was) + "</span>";
      rows.push({ el: el.querySelector(".tk"), from: was, to: p._price });
    });
    // ширина — по итоговой цене (соседи не дёргаются); сначала все замеры, потом все записи — одна компоновка, не восемь
    var ws = rows.map(function (r) { return r.el.getBoundingClientRect().width; });
    rows.forEach(function (r, i) { r.el.style.setProperty("--w", ws[i] + "px"); });
    if (!rows.length || document.hidden) return;
    var t0 = 0, dur = 1100, done = false;
    var finish = function () { if (done) return; done = true; rows.forEach(function (r) { r.el.textContent = fmt(r.to); }); };
    rows.forEach(function (r) { r.el.textContent = fmt(r.from); });
    var guard = setTimeout(finish, dur + 500);              // вкладка ушла в фон — кадры не идут, итог ставит таймер
    requestAnimationFrame(function tick(now) {
      if (done) return;
      if (!t0) t0 = now;
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      rows.forEach(function (r) { r.el.textContent = fmt(Math.round((r.from - (r.from - r.to) * e) / 1000) * 1000); });
      if (k < 1) requestAnimationFrame(tick); else { clearTimeout(guard); finish(); }
    });
  }

  if (window.__YL) window.__YL.tick = tickPrices;        // ?perf=1 / отладка: запустить отсчёт цен вручную

  /* ---------- сводка по стране (и полу): число вещей, бренды по убыванию ---------- */
  var _origStats = {};
  function originStats(origin, gender) {
    var key = origin + "|" + (gender || "") + "|" + products.length;
    if (_origStats[key]) return _origStats[key];
    var n = 0, brands = new Map(), types = new Map(), list = availList();
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p._origin !== origin) continue;
      if (gender && p._gender && p._gender !== gender) continue;
      n++;
      brands.set(p._brand, (brands.get(p._brand) || 0) + 1);
      if (p._type && p._type !== OTHER) types.set(p._type, (types.get(p._type) || 0) + 1);
    }
    var sort = function (m) { return Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }); };
    _origStats = {};                                   // кэш на одну сборку списка
    return (_origStats[key] = { count: n, brands: sort(brands), types: sort(types) });
  }
  // кадры коллажа: 3 рамки, в каждой — две вещи (второй снимок проступает). Лучшие по r, разные бренды, своё фото — в приоритете
  function collageHtml(origin, gender, eager) {
    var pick = pickRubric(rubricTest({}, origin, gender), 9, null, 1).slice()
      .sort(function (a, b) { return ownPhoto(b) - ownPhoto(a); });
    if (!pick.length) return '<span class="fr sk"></span><span class="fr sk"></span><span class="fr sk"></span>';
    return [0, 1, 2].map(function (i) {
      var a = pick[i] || pick[0], b = pick[i + 3];
      return '<span class="fr" data-pid="' + esc(a._code) + '"><img ' + imgAttrs(goodImgs(a)[0], cardSrc(goodImgs(a)[0])) + ' alt=""' +
        ' loading="eager" fetchpriority="' + (eager && i === 0 ? "high" : "auto") + '" decoding="async" referrerpolicy="no-referrer">' +
        (b && MO ? '<img class="b" ' + imgAttrs(goodImgs(b)[0], cardSrc(goodImgs(b)[0])) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : "") + "</span>";
    }).join("");
  }
  // рамки коллажа: фото проявляется, когда загрузилось (.ld на img, .on на рамке); уже загруженное (кэш) — сразу.
  // Все три первых снимка панели грузятся сразу (eager): ленивые ждали бы простоя главного потока при разборе каталога
  // Первый снимок не открылся — следующее фото вещи, иначе рамка остаётся «шёлком» (.err: второй снимок становится главным)
  function entryImgState(root) {
    (root || document).querySelectorAll(".ent-kb img").forEach(function (img) {
      if (img.complete && img.naturalWidth) { img.classList.add("ld"); img.parentNode.classList.add("on"); }
    });
  }
  document.addEventListener("load", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG" || !img.parentNode || !img.parentNode.classList || !img.parentNode.classList.contains("fr")) return;
    img.classList.add("ld");
    img.parentNode.classList.add("on");                      // .on — у рамки (у img .ld снимает общий обработчик load)
  }, true);
  document.addEventListener("error", function (e) {
    var img = e.target, fr = img && img.tagName === "IMG" && img.parentNode && img.parentNode.classList ? img.parentNode : null;
    if (!fr || !fr.classList.contains("fr") || img.classList.contains("b") || !img.isConnected) return;
    if (tryOrig(img)) return;
    var p = byId.get(fr.getAttribute("data-pid") || "");
    if (p) {
      markBad(p, origSrc(img));
      var good = goodImgs(p);
      if (good.length) { img.classList.remove("ld"); setImg(img, good[0]); return; }
    }
    fr.classList.add("err");
    img.remove();
  }, true);
  // буквы названия страны — по одной (поднимаются из-под шёлковой нити); доступное имя ссылки — прежний текст
  function lettersHtml(text) {
    return Array.from(text).map(function (ch, i) { return ch === " " ? " " : '<span class="ch" style="--i:' + i + '"><span>' + esc(ch) + "</span></span>"; }).join("");
  }
  function entryLetters(root) {
    if (!MO) return;
    (root || document).querySelectorAll(".ent-title").forEach(function (t) {
      if (t.querySelector(".ch")) return;
      var txt = t.textContent.trim();
      t.setAttribute("aria-label", txt);
      t.innerHTML = lettersHtml(txt);
    });
  }
  // глубина: кадры панели чуть следуют за мышью (--px/--py на панели, −1…1; CSS сдвигает рамки на разную глубину)
  function entryParallax(hero) {
    if (!MO || !hero || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    var raf = 0, ev = null;
    var frame = function () {
      raf = 0;
      if (!ev) return;
      var ent = ev.target.closest ? ev.target.closest(".ent") : null;
      hero.querySelectorAll(".ent").forEach(function (el) {
        if (el !== ent) { el.style.setProperty("--px", 0); el.style.setProperty("--py", 0); return; }
        var r = el.getBoundingClientRect();
        el.style.setProperty("--px", (((ev.clientX - r.left) / Math.max(1, r.width)) * 2 - 1).toFixed(3));
        el.style.setProperty("--py", (((ev.clientY - r.top) / Math.max(1, r.height)) * 2 - 1).toFixed(3));
      });
    };
    hero.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      ev = e;
      if (!raf) raf = requestAnimationFrame(frame);
    }, { passive: true });
    hero.addEventListener("pointerleave", function () {
      ev = null;
      hero.querySelectorAll(".ent").forEach(function (el) { el.style.setProperty("--px", 0); el.style.setProperty("--py", 0); });
    });
  }
  function marqueeHtml(brands) {
    var names = brands.slice(0, 24).map(function (b) { return "<span>" + esc(b[0]) + "</span>"; }).join("");
    return '<div class="mq" style="--marq:' + Math.max(40, Math.min(24, brands.length) * 3.2) + 's">' + names + names + "</div>";
  }
  function originSub(st, gender) {
    var top = st.brands.slice(0, 3).map(function (b) { return b[0]; }).join(", ");
    return fmt(st.count) + NBSP + plural(st.count, ["вещь", "вещи", "вещей"]) + (gender ? "" : "") + (top ? " · " + top : "");
  }

  /* ---------- главная: вход и сезон ---------- */
  function renderEntry() {
    if (!READY) return;
    ["IT", "TR"].forEach(function (o) {
      var el = $("ent" + o);
      if (!el) return;
      var st = originStats(o, "");
      el.hidden = !st.count;
      if (!st.count) return;
      el.querySelector(".ent-kb").innerHTML = collageHtml(o, "", o === "IT");
      entryImgState(el);
      el.querySelector(".ent-mq").innerHTML = marqueeHtml(st.brands);
      el.querySelector("[data-sub]").textContent = originSub(st, "");
    });
  }
  var seasonSel = currentSeason();
  // блок сезона: вкладки и рубрика по сезону (origin/gender — на странице коллекции; на главной — обе страны)
  function seasonHtml(origin, gender) {
    var S = SEASONS[seasonSel];
    var tabs = SEASON_ORDER.map(function (k) {
      return '<button type="button" class="stab" role="tab" data-season="' + k + '" aria-selected="' + (k === seasonSel ? "true" : "false") + '">' + esc(SEASONS[k].title) + "</button>";
    }).join("");
    var r = { id: "season", title: S.title + ": " + S.sub.charAt(0).toLowerCase() + S.sub.slice(1), f: { season: seasonSel }, motion: "season", layout: "rail" };
    var items = pickRubric(rubricTest(r.f, origin, gender), RUBRIC_N, S.types, origin === "TR" ? 3 : 2, S.prefer), link = rubricLink(r, origin, gender), id = "seasonTitle";
    var more = items.total > items.length ? " · " + fmt(items.total) : "";
    var body = items.length >= RUBRIC_MIN ? '<div class="rail" role="list">' + items.map(function (p) { return rubCard(p, "season"); }).join("") + "</div>"
      : '<p class="coll-empty">В этом сезоне пока мало вещей — посмотрите другие вкладки.</p>';
    return '<section class="rub season rv" data-motion="season" data-rk="season" data-origin="' + esc(origin || "") + '" data-gender="' + esc(gender || "") + '" aria-labelledby="' + id + '"><div class="wrap">' +
      '<div class="sec-head"><div><h2 id="' + id + '"><span class="st-txt">' + esc(r.title) + '</span></h2><p>Сейчас в Ташкенте — ' + esc(S.title.toLowerCase()) + '</p><div class="stabs" role="tablist"><span class="stab-ind" aria-hidden="true"></span>' + tabs + "</div></div>" +
      '<div class="sec-tools"><a href="' + esc(link) + '">Смотреть все' + more + "</a>" +
      '<button type="button" class="rail-btn" data-rail="-1" aria-label="Прокрутить назад">' + ICON_PREV + '</button><button type="button" class="rail-btn" data-rail="1" aria-label="Прокрутить вперёд">' + ICON_NEXT + "</button></div></div>" +
      '<div class="season-body">' + body + "</div></div></section>";
  }
  function renderSeason(root, origin, gender) {
    if (!root || !READY) return;
    root.innerHTML = seasonHtml(origin, gender);
    initRails(root);
    seasonInd(root.querySelector(".season"));
  }
  // черта под выбранной вкладкой: положение и ширина — переменными (--x, --w), двигается только transform
  function seasonInd(sec) {
    if (!sec) return;
    var tabs = sec.querySelector(".stabs"), ind = sec.querySelector(".stab-ind"), cur = sec.querySelector('.stab[aria-selected="true"]');
    if (!tabs || !ind || !cur || !tabs.isConnected) return;
    var w = cur.offsetWidth;
    if (!w) return;                                            // ещё не в потоке (скрытая страница) — черта статичная (::after)
    ind.style.setProperty("--x", cur.offsetLeft);
    ind.style.setProperty("--w", w);
    tabs.classList.add("has-ind");
  }
  window.addEventListener("resize", debounce(function () { document.querySelectorAll(".season").forEach(seasonInd); }, 150));
  // смена вкладки: лента перестраивается по фильтру сезона (категории + слова названия); при движении — старая лента
  // схлопывается шторкой, заголовок уходит вверх, новая лента въезжает (CSS .season.swap / .swapin), черта переезжает
  var seasonTimer = 0;
  document.addEventListener("click", function (e) {
    var tab = e.target.closest(".stab");
    if (!tab) return;
    var sec = tab.closest(".season"), key = tab.getAttribute("data-season");
    if (!sec || !SEASONS[key] || tab.getAttribute("aria-selected") === "true" && key === seasonSel) return;
    seasonSel = key;
    sec.querySelectorAll(".stab").forEach(function (b) { b.setAttribute("aria-selected", b === tab ? "true" : "false"); });
    seasonInd(sec);
    var tmp = document.createElement("div");
    tmp.innerHTML = seasonHtml(sec.getAttribute("data-origin"), sec.getAttribute("data-gender"));
    var fresh = tmp.firstChild, body = sec.querySelector(".season-body"), h2 = sec.querySelector("h2");
    var swap = function () {
      h2.innerHTML = fresh.querySelector("h2").innerHTML;
      sec.querySelector(".sec-tools a").outerHTML = fresh.querySelector(".sec-tools a").outerHTML;
      body.innerHTML = fresh.querySelector(".season-body").innerHTML;
      initRails(sec);
    };
    clearTimeout(seasonTimer);
    sec.classList.remove("swapin");
    if (!MO || !sec.classList.contains("in") || !inView(sec) || document.hidden) { sec.classList.remove("swap"); swap(); return; }
    sec.style.setProperty("--bw", body.clientWidth + 2 * (parseFloat(getComputedStyle(sec).getPropertyValue("--gutter")) || 16));
    sec.classList.add("swap");
    seasonTimer = setTimeout(function () {
      swap();
      sec.classList.remove("swap");
      void sec.offsetWidth;                                    // перезапуск анимаций въезда
      sec.classList.add("swapin");
      seasonTimer = setTimeout(function () { sec.classList.remove("swapin"); }, 1400);
    }, 380);
  });
  // вход: тап по панели (не по кнопке) — на страницу страны; выбор «Мужское / Женское» запоминается
  document.addEventListener("click", function (e) {
    var g = e.target.closest("a[data-g]");
    if (g) lsSet(GENDER_KEY, g.getAttribute("data-g"));
    var ent = e.target.closest(".ent[data-href]");
    if (!ent || e.target.closest("a, button") || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    location.hash = ent.getAttribute("data-href");
  });

  /* ---------- страница коллекции ---------- */
  var coll = { key: "", gender: "", origin: "" };
  function collGender(params) {
    var g = params.get("for");
    if (g !== "men" && g !== "women") g = lsGet(GENDER_KEY) === "women" ? "women" : "men";
    return g;
  }
  function collHref(name, gender) { return "#/" + name + (gender ? "?for=" + gender : ""); }
  function renderCollection(r) {
    var name = r.name, origin = ORIGIN_ROUTE[name], g = collGender(r.params);
    var key = name + "|" + g + "|" + (READY ? products.length : "pre"), page = name + "|" + g;
    coll.gender = g; coll.origin = origin;
    if (key === coll.key) return;
    // first — страница рисуется целиком (другая страна/пол или до этого были только заглушки до загрузки каталога)
    var first = !(coll.full && coll.page === page);
    coll.key = key; coll.page = page; coll.full = READY;
    var box = els.viewColl, st = READY ? originStats(origin, g) : null;
    var adj = g === "women" ? "Женская коллекция" : "Мужская коллекция";
    var sub = st ? adj + " · " + fmt(st.count) + NBSP + plural(st.count, ["вещь", "вещи", "вещей"]) + " · " + st.brands.length + NBSP + plural(st.brands.length, ["бренд", "бренда", "брендов"]) : adj;
    var head = '<section class="coll-hero" aria-labelledby="collTitle"><div class="ent-kb" aria-hidden="true">' +
      (READY ? collageHtml(origin, g, true) : '<span class="fr sk"></span><span class="fr sk"></span><span class="fr sk"></span>') + "</div>" +
      '<div class="ent-veil" aria-hidden="true"></div><div class="ent-copy wrap">' +
      '<h1 class="ent-title" id="collTitle"' + (MO ? ' aria-label="' + esc(ORIGIN[origin]) + '"' : "") + '>' + (MO ? lettersHtml(ORIGIN[origin]) : esc(ORIGIN[origin])) + "</h1><p class=\"ent-sub\">" + esc(sub) + "</p>" +
      '<div class="ent-mq" aria-hidden="true">' + (st ? marqueeHtml(st.brands) : "") + "</div></div></section>" +
      '<nav class="gsw" aria-label="Для кого"><div class="wrap">' +
      '<a href="' + collHref(name, "men") + '" data-g="men"' + (g === "men" ? ' aria-current="true"' : "") + ">Мужское</a>" +
      '<a href="' + collHref(name, "women") + '" data-g="women"' + (g === "women" ? ' aria-current="true"' : "") + ">Женское</a>" +
      '<span class="gsw-n">' + (st ? esc(ORIGIN[origin]) + " · " + esc(GENDERS[g]) : "") + "</span></div></nav>";
    var all = catHref({ origin: origin, gender: g });
    var tail = '<section class="coll-all"><div class="wrap"><a class="btn lg mag" href="' + esc(all) + '">Весь каталог ' + esc(ORIGIN[origin]) + " · " + esc(GENDERS[g]) + "</a>" +
      (st ? "<p>" + fmt(st.count) + NBSP + plural(st.count, ["вещь", "вещи", "вещей"]) + " с фильтрами по категории, размеру и цене</p>" : "") + "</div></section>";
    if (!first && READY) {
      // та же страница, пришли новые части каталога: обновить только то, что изменилось (без повторного появления)
      box.querySelector(".coll-hero .ent-sub").textContent = sub;
      refreshRubrics(box, origin, g);
      return;
    }
    box.className = "view coll coll-" + name;
    box.innerHTML = head + '<div class="coll-new"></div><div class="coll-season"></div><div class="coll-rubs"></div><div class="coll-cats"></div>' + tail;
    entryImgState(box);
    if (!READY) return;
    var rubs = box.querySelector(".coll-rubs"), list = RUBRICS[origin + "|" + g] || [];
    // «Новинки», сезон, рубрики — по одной задаче в простое браузера (каждая — проход по витрине и разметка)
    runIdle([function () {
      if (coll.page !== page || !box.isConnected) return;
      var nw = box.querySelector(".coll-new");
      nw.innerHTML = newHtml(origin, g); initRails(nw); newArm(nw);
    }, function () {
      if (coll.page !== page || !box.isConnected) return;
      renderSeason(box.querySelector(".coll-season"), origin, g);
    }].concat(list.map(function (r) {
      return function () {
        if (coll.page !== page || !rubs.isConnected) return;   // страница сменилась — старые задачи не нужны
        var html = rubricSection(r, origin, g);
        if (html) { rubs.insertAdjacentHTML("beforeend", html); initRails(rubs); }
      };
    })).concat([function () {
      if (coll.page !== page || !box.isConnected) return;
      renderCollCats(box.querySelector(".coll-cats"), origin, g);
    }]));
    armReveal(box.querySelectorAll(".rv:not(.in)"));
  }
  // категории коллекции — чипы с числом вещей
  function renderCollCats(root, origin, g) {
    var st = originStats(origin, g), types = st.types.filter(function (t) { return t[1] >= 5; });
    if (!root) return;
    root.innerHTML = types.length ? '<div class="wrap"><div class="sec-head"><h2>Категории</h2></div><div class="ccats">' + types.map(function (t) {
      return '<a class="ccat" href="' + esc(catHref({ origin: origin, gender: g, type: t[0] })) + '">' + esc(cap(t[0])) + '<span class="n">' + fmt(t[1]) + "</span></a>";
    }).join("") + "</div></div>" : "";
    root.classList.add("rv");
    armReveal([root]);
  }
  // пришли части каталога: рубрики, у которых изменился набор вещей, перерисовываются на месте (без анимации), счётчики — тоже
  // Каждая рубрика — своей задачей в простое (проход по витрине ~55 тыс. — десятки мс). Уже показанная рубрика
  // перерисовывается сразу в показанном виде (.in), ещё не показанная — появится как обычно при прокрутке
  function refreshRubrics(box, origin, g) {
    var ids = function (h) { return (h.match(/data-pid="[^"]*"/g) || []).join(); };
    var one = function (sec) {
      if (!sec.isConnected) return;
      var id = sec.getAttribute("data-rk"), season = id === "season", nw = id === "new";
      var r = season || nw ? null : (RUBRICS[origin + "|" + g] || HOME_RUBRICS).filter(function (x) { return x.id === id; })[0];
      if (!season && !nw && !r) return;
      var html = season ? seasonHtml(sec.getAttribute("data-origin"), sec.getAttribute("data-gender")) : nw ? newHtml(origin, g) : rubricSection(r, origin, g);
      if (!html) { sec.remove(); return; }
      if (ids(html) === ids(sec.outerHTML)) {
        var tmp2 = document.createElement("div"); tmp2.innerHTML = html;
        var a = sec.querySelector(".sec-tools a"), b = tmp2.querySelector(".sec-tools a");
        if (a && b) a.textContent = b.textContent;
        if (nw) {      // «Новинки», те же вещи: обновить только подпись «за неделю» и бренды недели
          var sp = sec.querySelector(".sec-head p"), sq = tmp2.querySelector(".sec-head p");
          if (sp && sq && sp.innerHTML !== sq.innerHTML) sp.innerHTML = sq.innerHTML;
          var mp = sec.querySelector(".nw-mq .ent-mq"), mq = tmp2.querySelector(".nw-mq .ent-mq");
          if (mp && mq && mp.textContent !== mq.textContent) mp.innerHTML = mq.innerHTML;
        }
        return;
      }
      var wasIn = sec.classList.contains("in"), parent = sec.parentNode;
      sec.outerHTML = html;
      var fresh = parent.querySelector('[data-rk="' + id + '"]');
      if (fresh && wasIn) { fresh.classList.add("in"); fresh._rv = true; }
      initRails(parent);
      if (season) seasonInd(fresh);
      if (nw) newArm(parent);
    };
    runIdle(Array.prototype.map.call(box.querySelectorAll(".rub[data-rk], .nw[data-rk]"), function (sec) { return function () { one(sec); }; }).concat([function () {
      var cats = box.querySelector(".coll-cats");
      if (cats && cats.isConnected) renderCollCats(cats, origin, g);
    }]));
  }

