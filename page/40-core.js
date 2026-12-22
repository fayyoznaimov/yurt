  /* ---------- константы ---------- */
  var ADMIN = new URLSearchParams(location.search).get("admin") === "1";
  var BATCH = window.matchMedia("(max-width: 899.98px)").matches ? 16 : 48;     // карточек за раз; дальше — бесконечная прокрутка
  var BRAND_TOP = 15;      // больше брендов — список сворачивается до самых крупных + поиск по брендам
  var SIZE_TOP = 16;       // свёрнутый список размеров — самые ходовые под текущие фильтры
  var sizesOpen = false;
  var OTHER = "другое";
  var TYPE_ORDER = ["обувь", "сумки", "нижнее бельё", "джинсы", "футболки и поло", "толстовки",
    "пиджаки и костюмы", "платья", "юбки", "шорты", "рубашки", "свитеры и кардиганы",
    "куртки и пальто", "брюки", "аксессуары"];
  var GENDERS = { women: "Женское", men: "Мужское", kids: "Детское" };
  var GENDER_ORDER = ["men", "women", "kids"];     // «Все / Мужское / Женское» — в сегменте и плитках главной
  // сортировка каталога: [значение, подпись] в порядке списка; новый порядок — строка здесь + ключи в SORT_KEYS и SORTS
  var SORT_OPTIONS = [
    ["rec", "Рекомендуем"],
    ["disc", "Сначала большие скидки"],
    ["new", "Новинки"],
    ["asc", "Сначала дешевле"],
    ["desc", "Сначала дороже"]
  ];
  // порядок без ?sort= в адресе: «Рекомендуем» (столбец r индекса). Старая сборка без r — «по скидке» (решает start)
  var DEFAULT_SORT = "rec";
  // группы цвета (manifest.dict.cgroup; здесь — запасная копия для products.json без манифеста), порядок фиксирован
  var DEFAULT_CGROUP = [
    { name: "чёрный", hex: "#1d1d1f" }, { name: "белый", hex: "#ffffff" }, { name: "серый", hex: "#a3a5aa" }, { name: "синий", hex: "#2f4e8c" },
    { name: "бежевый", hex: "#d8c3a2" }, { name: "коричневый", hex: "#7b5236" }, { name: "зелёный", hex: "#5b7f52" }, { name: "красный", hex: "#b83a32" },
    { name: "розовый", hex: "#e8a7b8" }, { name: "жёлтый/оранжевый", hex: "#e8a53c" }, { name: "фиолетовый", hex: "#7d5698" }, { name: "разноцветный", hex: "#b7a4d6" }
  ];
  var ORIGIN = { IT: "Италия", TR: "Турция" };
  var LETTER_SIZES = ["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL", "5XL"];
  var NBSP = " ";
  var DAY = new Date().toISOString().slice(0, 10);   // «число дня» — ленты меняются раз в сутки, а не при каждом обновлении

  // что носят вместе: тип товара -> подходящие типы по порядку важности
  var WEAR_WITH = {
    "брюки": ["рубашки", "футболки и поло", "свитеры и кардиганы", "пиджаки и костюмы", "обувь", "аксессуары"],
    "джинсы": ["футболки и поло", "рубашки", "толстовки", "свитеры и кардиганы", "куртки и пальто", "обувь"],
    "шорты": ["футболки и поло", "рубашки", "обувь", "аксессуары"],
    "рубашки": ["брюки", "пиджаки и костюмы", "джинсы", "свитеры и кардиганы", "обувь", "аксессуары"],
    "футболки и поло": ["джинсы", "шорты", "брюки", "толстовки", "куртки и пальто", "обувь"],
    "толстовки": ["джинсы", "брюки", "футболки и поло", "куртки и пальто", "обувь"],
    "свитеры и кардиганы": ["рубашки", "брюки", "джинсы", "куртки и пальто", "обувь"],
    "куртки и пальто": ["свитеры и кардиганы", "брюки", "джинсы", "рубашки", "обувь", "аксессуары"],
    "пиджаки и костюмы": ["рубашки", "брюки", "обувь", "аксессуары", "свитеры и кардиганы"],
    "обувь": ["брюки", "джинсы", "рубашки", "футболки и поло", "аксессуары"],
    "аксессуары": ["рубашки", "футболки и поло", "куртки и пальто", "обувь"],
    "сумки": ["обувь", "аксессуары", "куртки и пальто", "рубашки"],
    "нижнее бельё": ["футболки и поло", "толстовки", "нижнее бельё"],
    "платья": ["обувь", "сумки", "аксессуары"],
    "юбки": ["рубашки", "свитеры и кардиганы", "обувь"]
  };
  var WEAR_DEFAULT = ["футболки и поло", "рубашки", "брюки", "обувь"];

  // информационные страницы: маршрут -> заголовок и поле content.json
  var PAGES = {
    about: { title: "О нас" },
    delivery: { title: "Доставка", field: "delivery" },
    payment: { title: "Оплата", field: "payment" },
    contacts: { title: "Контакты" },
    faq: { title: "Вопросы и ответы" }
  };
  var PAGE_ORDER = ["about", "delivery", "payment", "faq", "contacts"];

  // тексты по умолчанию, если content.js нет или поле пустое
  var DEFAULT_CONTENT = {
    name: "", tagline: "Брендовая одежда из Италии и Турции", announcement: "",
    hero_eyebrow: "Италия и Турция → Ташкент · по шёлковому пути",
    hero_title: "Итальянские бренды по ценам распродаж",
    hero_text: "Оригинальные вещи из Италии и Турции со скидками. Выберите вещь и размер, напишите нам — привезём.",
    about: "", authenticity: "Только оригинал — вещи с бирками бренда.", delivery: "", payment: "",
    // три коротких факта под ценой в окне товара и строкой в герое (content.json → trust_short)
    trust_short: ["Оригинал — вещи с бирками бренда", "Предоплата 50%, остаток при получении", "Доставка до 10 дней"],
    steps_text: "",
    order_steps: [
      { title: "Выбираете вещь", text: "Выберите размер и нажмите «Заказать в Telegram» — текст заказа уже готов. Несколько вещей — через корзину.", visual: "cart" },
      { title: "Предоплата 50%", text: "Подтверждаем наличие размера — вы вносите половину суммы.", visual: "prepay" },
      { title: "Заказываем у бренда", text: "Сразу после оплаты выкупаем вашу вещь в Италии или Турции.", visual: "order" },
      { title: "Доставка до 10 дней", text: "Привозим заказ в Ташкент в течение 10 дней.", visual: "delivery" }
    ],
    contacts: {}, faq: []
  };

  var ICON_X = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  var ICON_SHARE = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10.5V2M4.8 5L8 1.8 11.2 5M3 8.5v4.2c0 .7.6 1.3 1.3 1.3h7.4c.7 0 1.3-.6 1.3-1.3V8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_PHOTO = '<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="3" width="13" height="10.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8.3" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  var ICON_PREV = '<svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M11 3.5L5.5 9l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_NEXT = '<svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M7 3.5L12.5 9 7 14.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_TG = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M17.6 3.2L2.9 8.9c-.8.3-.8 1.4 0 1.7l3.6 1.3 1.4 4.4c.2.7 1.1.9 1.6.4l2-1.9 3.7 2.7c.6.4 1.4.1 1.6-.6l2.4-12.3c.2-.9-.7-1.6-1.6-1.4zM8 11.7l7.3-5.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  var ICON_PHONE = '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M6.6 2.8l2 3.6c.3.5.2 1.1-.2 1.5l-1.3 1.2c.9 1.9 2.4 3.4 4.3 4.3l1.2-1.3c.4-.4 1-.5 1.5-.2l3.6 2c.5.3.7.9.5 1.4l-.7 1.8c-.3.7-1 1.1-1.8 1C9.3 17.6 2.4 10.7 1.9 4.4c-.1-.8.3-1.5 1-1.8l1.8-.7c.6-.2 1.2 0 1.5.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  var ICON_RULER = '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><rect x="1.8" y="6.5" width="16.4" height="7" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5 6.5v2.6M8 6.5v1.6M11 6.5v2.6M14 6.5v1.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  var TRUST_ICONS = {
    authenticity: '<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3l10 4v8c0 6.5-4.3 11.6-10 14-5.7-2.4-10-7.5-10-14V7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M11.5 16.2l3.2 3.2 6-6.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    delivery: '<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path d="M4 9.5L16 4l12 5.5v13L16 28 4 22.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M4 9.5L16 15l12-5.5M16 15v13M10 6.8l12 5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    payment: '<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect x="3.5" y="7.5" width="25" height="17" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 12.5h25M8 19.5h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    demo: $("demoBadge"), meta: $("metaLine"), adminHead: $("adminHead"), catTitle: $("catTitle"), crumbCat: $("crumbCat"),
    filters: $("filters"), openFilters: $("openFilters"), closeFilters: $("closeFilters"), scrim: $("scrim"),
    fBrand: $("fBrand"), brandQ: $("brandQ"), brandMore: $("brandMore"), brandNone: $("brandNone"), fType: $("fType"), fGender: $("fGender"), fSize: $("fSize"), sizeMore: $("sizeMore"),
    sizeHint: $("sizeHint"), fColor: $("fColor"), gColor: $("gColor"), searchNote: $("searchNote"),
    pmin: $("pmin"), pmax: $("pmax"), disc: $("disc"), sort: $("sort"), quick: $("quick"), fOrigin: $("fOrigin"),
    resetSide: $("resetSide"), resetSheet: $("resetSheet"), applySheet: $("applySheet"),
    toolbar: $("toolbar"), count: $("resultCount"), activeCount: $("activeCount"), pills: $("pills"),
    grid: $("grid"), empty: $("empty"), more: $("more"), progress: $("progress"), moreBtn: $("moreBtn"),
    toast: $("toast"),
    pv: $("pv"), pvBox: $("pvBox"), pvClose: $("pvClose"), pvStage: $("pvStage"), pvTrack: $("pvTrack"),
    pvPrev: $("pvPrev"), pvNext: $("pvNext"), pvUnfull: $("pvUnfull"), pvExpand: $("pvExpand"), pvDots: $("pvDots"), pvCounter: $("pvCounter"), pvBadge: $("pvBadge"),
    pvThumbs: $("pvThumbs"), pvInfo: $("pvInfo"),
    viewHome: $("viewHome"), viewCatalog: $("viewCatalog"), viewPage: $("viewPage"), viewColl: $("viewColl"),
    drawer: $("drawer"), drawerPanel: $("drawerPanel"), drawerBody: $("drawerBody"), menuBtn: $("menuBtn"),
    mSearch: $("mSearch"), searchToggle: $("searchToggle"), hq: $("hq"), mq: $("mq"),
    announce: $("announce"), adminNote: $("adminNote")
  };

  var SITE = {}, SUMMARY = {}, CONTENT = {}, products = [], filtered = [], shown = 0, byId = new Map();
  var baseTitle = document.title, lastFilterKey = null, isDemo = false;
  var options = { brands: [], types: [], genders: [], sizes: [] };
  var soldCount = 0;       // товары «Нет в наличии» (in_stock: false) — скрыты, пока не включён переключатель
  var brandsOpen = false;
  var READY = false, curView = null, homeDone = false;
  // каталог частями (data/manifest.json): MAN — манифест, FACETS — бренды/типы/размеры всего каталога (из манифеста),
  // ALL — пришли все части, COMPLETE — и ни одна не потерялась (только тогда «нет в каталоге» — правда)
  var MAN = null, FACETS = null, ALL = false, COMPLETE = false, START_DONE = false;
  // новые столбцы индекса (P1/P2): r — «Рекомендуем», zk — ключи размеров, cg — группа цвета. В старой сборке их нет:
  // HAS_* = false — сортировка «по скидке», размеры как есть, без фильтра цвета (всё решает start по данным)
  var HAS_R = false, HAS_ZK = false, HAS_CG = false, R_KNOWN = false, R_MAX = 1, CGROUP = DEFAULT_CGROUP;
  var EMPTY = [];          // общий пустой список (размеры, пункты описания) — не изменяется
  var state = freshState();

  function freshState() {
    // origin — "IT" | "TR" (адрес origin=it|tr), season — ключ SEASONS (season=autumn…), kw — основы dict.kw (kw=кашемир&kw=шерст, любая из)
    return { brands: new Set(), types: new Set(), gender: "", origin: "", season: "", kw: new Set(), sizes: new Set(), colors: new Set(), pmin: null, pmax: null, disc: 0, sort: DEFAULT_SORT, q: "", soldout: false };
  }

  /* ---------- утилиты ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function group(intStr) { return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP); }
  function fmt(n) { n = Math.round(Number(n) || 0); return (n < 0 ? "-" : "") + group(String(Math.abs(n))); }
  function plural(n, forms) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }
  function items(n) { return fmt(n) + NBSP + plural(n, ["товар", "товара", "товаров"]); }
  function discShown(d) { return Math.floor(Math.round((Number(d) || 0) * 10) / 10); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function digits(s) { var d = String(s || "").replace(/\D/g, ""); return d ? parseInt(d, 10) : null; }
  function str(v) { return typeof v === "string" ? v.trim() : ""; }
  // свой хост фото (manifest.img / products.json → img, см. img_map.py): в данных вместо адреса фото — токен
  // из 16 знаков [a-z2-7]; адрес строится здесь: <base>/p/<токен>.960.webp (окно товара), карточкам — 480,
  // миниатюрам — 160 (cardSrc / thumbSrc). Старые сборки (адреса как есть) — без изменений.
  // self.__IMG ставят setManifest / start / Worker (normalize работает и в Worker — там свой self)
  var IMG_TOK = /^[a-z2-7]{16}$/;
  function imgTok(u) {
    var I = typeof self !== "undefined" ? self.__IMG : null;
    if (!I || !I.base || typeof u !== "string" || !IMG_TOK.test(u)) return u;
    return String(I.base).replace(/\/+$/, "") + "/p/" + u + "." + (I.full || 960) + ".webp";
  }
  function safeUrl(u, isImg) {
    if (typeof u !== "string") return "";
    u = u.trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u) || u.indexOf("//") === 0) return u;
    if (isImg && /^data:image\//i.test(u)) return u;
    if (!isImg && /^(tg:|mailto:|tel:)/i.test(u)) return u;
    if (/^[a-z][a-z0-9+.\-]*:/i.test(u)) return "";   // javascript: и прочие схемы — нельзя
    return u;                                          // относительный путь, например img/1.jpg
  }
  function monogram(brand) {
    var w = String(brand || "").split(/[\s\-]+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || "?").slice(0, 2)).toUpperCase();
  }
  function hash32(s) {
    var h = 2166136261;
    for (var k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  // ключ сортировки размера; размеров в каталоге — сотни разных, поэтому ключи запоминаются
  var SIZE_KEYS = new Map();
  function sizeKey(s) {
    var r = SIZE_KEYS.get(s);
    if (r) return r;
    var u = s.toUpperCase().replace(/\s+/g, "");
    var li = LETTER_SIZES.indexOf(u);
    var n = parseFloat(u.replace(",", "."));
    r = li >= 0 ? [0, li, u] : /^\d/.test(u) && isFinite(n) ? [1, n, u] : [2, 0, u];
    SIZE_KEYS.set(s, r);
    return r;
  }
  function cmpSize(a, b) {
    var x = sizeKey(a), y = sizeKey(b);
    return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0);
  }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { s.remove(); reject(new Error("не загрузился " + src)); };
      document.head.appendChild(s);
    });
  }
  var idle = window.requestIdleCallback ? function (fn) { window.requestIdleCallback(fn, { timeout: 600 }); } : function (fn) { setTimeout(fn, 30); };
  // отдать главный поток браузеру между шагами (не setTimeout: в фоновой вкладке он ждёт до секунды)
  var nextTask = function () {
    if (window.scheduler && typeof window.scheduler.yield === "function") return window.scheduler.yield();
    return new Promise(function (r) { var c = new MessageChannel(); c.port1.onmessage = function () { r(); }; c.port2.postMessage(0); });
  };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* приватный режим */ } }
  var toastTimer;
  // msg — обычный текст; {code} в нём подставляется неразрывно и жирным
  function toast(msg, code) {
    els.toast.innerHTML = esc(msg).replace("{code}", "<b>" + esc(code || "") + "</b>");
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove("show"); }, 2600);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  function debounce(fn, ms) {
    var t;
    return function () { clearTimeout(t); t = setTimeout(fn, ms); };
  }
  // текст продавца -> HTML: абзацы через пустую строку, строки «- …» — список; всё экранируется
  function richText(s) {
    s = str(s);
    if (!s) return "";
    return s.replace(/\r/g, "").split(/\n\s*\n/).map(function (block) {
      var out = "", para = [], list = [];
      var flushP = function () { if (para.length) { out += "<p>" + para.map(esc).join("<br>") + "</p>"; para = []; } };
      var flushL = function () { if (list.length) { out += "<ul>" + list.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"; list = []; } };
      block.split("\n").forEach(function (l) {
        l = l.trim();
        if (!l) return;
        var m = /^[-•–]\s+(.*)$/.exec(l);
        if (m) { flushP(); list.push(m[1]); } else { flushL(); para.push(l); }
      });
      flushP(); flushL();
      return out;
    }).join("");
  }
  function firstPara(s) {
    s = str(s);
    if (!s) return "";
    return s.replace(/\r/g, "").split(/\n\s*\n/)[0].split("\n").map(function (l) { return l.replace(/^[-•–]\s+/, "").trim(); }).filter(Boolean).join(" ");
  }

