  /* ---------- поиск: основы слов, синонимы, бренды по-русски, пол, цвет, размер, опечатки ----------
     У товара — номера «основ» (p._tk): основы слов названия, слова бренда (tod's -> tods), основы свойств (kw, P2)
     и основы цвета. Запрос разбирается на части: код товара (ровно этот товар), пол, цвет (группа cg), размер (ключи zk),
     бренд (в том числе по-русски: «босс» -> boss), слова. Слово совпадает, если у товара есть хоть одна из его основ:
     своя основа, основы синонимов («кеды» -> кроссовки), основы свойств («хлопковая» -> хлоп), начало слова
     (недопечатанное «рубаш»). Нет такого слова в каталоге — исправление опечатки на одну букву. Всё на месте. */
  var S_END = ["иями", "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими", "ой", "ей", "ый", "ий", "ая", "яя", "ое", "ее", "ые", "ие",
    "ую", "юю", "ах", "ях", "ам", "ям", "ов", "ев", "ом", "ем", "ы", "и", "а", "я", "о", "е", "у", "ю", "ь"];
  // основа слова: ё -> е, отрезать первое подходящее окончание, если остаётся не меньше 3 букв
  function stemRu(w) {
    w = String(w || "").replace(/ё/g, "е");
    if (!/[а-я]/.test(w)) return w;
    for (var i = 0; i < S_END.length; i++) {
      var e = S_END[i];
      if (w.length - e.length >= 3 && w.slice(-e.length) === e) return w.slice(0, -e.length);
    }
    return w;
  }
  // строка -> слова через пробел: нижний регистр, ё -> е, без диакритики латиницы (cohën), 40.5 -> 40½, без ' и точек (tod's, u.s.)
  function normQ(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/ё/g, "е")
      .replace(/[À-ɏ]/g, function (c) { return c.normalize ? c.normalize("NFD").charAt(0) : c; })
      .replace(/(\d)[.,]5(?!\d)/g, "$1½")
      .replace(/['’`ʼ.]/g, "")
      .replace(/[^a-z0-9а-я½]+/g, " ").trim();
  }
  // бренды по-русски и в другом написании -> слова бренда (как в normQ названия бренда)
  var BRAND_ALIAS = [
    ["хуго босс", "boss"], ["hugo boss", "boss"], ["босс", "boss"], ["бос", "boss"], ["хуго", "boss"], ["hugo", "boss"],
    ["эмпорио армани", "emporio armani"], ["джорджио армани", "giorgio armani"], ["джорджо армани", "giorgio armani"],
    ["армани эксчейндж", "armani exchange"], ["армани", "armani"], ["эмпорио", "emporio"], ["джорджио", "giorgio"], ["a x", "armani exchange"],
    ["еа7", "ea7"], ["эа7", "ea7"], ["еа 7", "ea7"], ["ea 7", "ea7"], ["эа 7", "ea7"],
    ["гуччи", "gucci"], ["гучи", "gucci"], ["кристиан диор", "dior"], ["christian dior", "dior"], ["диор", "dior"],
    ["дольче габбана", "dolce gabbana"], ["дольче и габбана", "dolce gabbana"], ["дольче", "dolce"], ["габбана", "gabbana"],
    ["d g", "dolce gabbana"], ["dg", "dolce gabbana"], ["дг", "dolce gabbana"],
    ["тодс", "tods"], ["тод с", "tods"], ["тодз", "tods"], ["tod s", "tods"],
    ["лакост", "lacoste"], ["лакоста", "lacoste"], ["лакосте", "lacoste"],
    ["майкл корс", "michael kors"], ["майкл", "michael"], ["корс", "kors"], ["mk", "michael kors"],
    ["карл лагерфельд", "karl lagerfeld"], ["лагерфельд", "lagerfeld"], ["лагерфелд", "lagerfeld"], ["карл", "karl"],
    ["лиу джо", "liu jo"], ["лю джо", "liu jo"], ["лиу", "liu"], ["liujo", "liu jo"],
    ["пьер карден", "pierre cardin"], ["пьер кардэн", "pierre cardin"], ["карден", "cardin"], ["пьер", "pierre"],
    ["качарел", "cacharel"], ["кашарель", "cacharel"], ["кашарел", "cacharel"], ["качарель", "cacharel"],
    ["поль шарк", "paul shark"], ["пол шарк", "paul shark"], ["пол энд шарк", "paul shark"], ["пол и шарк", "paul shark"],
    ["paul and shark", "paul shark"], ["шарк", "shark"],
    ["мурер", "moorer"], ["морер", "moorer"], ["моорер", "moorer"], ["китон", "kiton"], ["канали", "canali"],
    ["бали", "bally"], ["балли", "bally"], ["хакетт", "hackett"], ["хакет", "hackett"], ["элевенти", "eleventy"], ["eleventi", "eleventy"],
    ["якоб коэн", "jacob cohen"], ["джейкоб коэн", "jacob cohen"], ["джекоб коэн", "jacob cohen"], ["коэн", "cohen"],
    ["трамаросса", "tramarossa"], ["трамароса", "tramarossa"], ["хармонт блейн", "harmont blaine"], ["хармонт", "harmont"],
    ["гран сассо", "gran sasso"], ["грансассо", "gran sasso"], ["барба наполи", "barba napoli"], ["барба", "barba"],
    ["томболини", "tombolini"], ["монтекоре", "montecore"], ["бугатти", "bugatti"], ["бугати", "bugatti"],
    ["богги", "boggi"], ["боджи", "boggi"], ["юс поло", "us polo"], ["юэс поло", "us polo"], ["ю эс поло", "us polo"],
    ["поло ассн", "us polo"], ["polo assn", "us polo"], ["лафиан", "lufian"], ["луфиан", "lufian"], ["люфиан", "lufian"],
    ["кабани", "cabani"], ["кип", "kip"], ["рамси", "ramsey"], ["рамсей", "ramsey"], ["рэмси", "ramsey"],
    ["дукалс", "doucals"], ["дукал", "doucals"], ["doucal", "doucals"],
    ["филиппо де лаурентис", "filippo de laurentiis"], ["лаурентис", "laurentiis"], ["laurentis", "laurentiis"],
    ["он раннинг", "on"], ["on running", "on"]
  ];
  // виды вещей: [слова запроса], [слова в названиях — совпадение по ним], [категории — только если таких слов в каталоге нет]
  var SYN = [
    [["кроссовки", "кеды", "кроссы", "красовки", "сникерсы", "сникеры", "кросы", "sneakers", "слипоны"], ["кроссовки", "слипоны"], ["обувь"]],
    [["мокасины", "лоферы", "лофферы", "макасины", "мокасы", "loafers"], ["мокасины", "лоферы"], ["обувь"]],
    [["туфли", "оксфорды", "дерби", "броги", "лодочки"], ["туфли"], ["обувь"]],
    [["ботинки", "сапоги", "челси", "сапожки", "ботильоны", "боты"], ["ботинки", "сапоги"], ["обувь"]],
    [["сандалии", "босоножки", "сандали", "сандалеты"], ["сандалии"], ["обувь"]],
    [["шлепанцы", "шлепки", "сланцы", "вьетнамки", "тапочки", "тапки", "слайды"], ["шлёпанцы", "вьетнамки", "тапочки"], ["обувь"]],
    [["балетки"], ["балетки"], ["обувь"]], [["мюли"], ["мюли"], ["обувь"]], [["эспадрильи"], ["эспадрильи"], ["обувь"]],
    [["обувь"], [], ["обувь"]],
    [["пуховик", "дутик", "пуффер", "puffer"], ["пуховики", "парка"], ["куртки и пальто"]],
    [["парка"], ["парки", "пуховик"], ["куртки и пальто"]],
    [["пальто", "тренч", "плащ", "палто"], ["пальто", "тренч"], ["куртки и пальто"]],
    [["куртка", "ветровка", "бомбер", "дубленка", "косуха"], ["куртки", "бомбер", "дублёнка", "пуховик", "парка"], ["куртки и пальто"]],
    [["верхнее"], [], ["куртки и пальто"]],
    [["жилет", "жилетка", "безрукавка"], ["жилеты"], ["куртки и пальто"]],
    [["худи", "толстовка", "свитшот", "кенгуру", "олимпийка", "hoodie"], ["худи", "толстовки", "свитшот"], ["толстовки"]],
    [["свитер", "джемпер", "кардиган", "пуловер", "кофта", "свитр", "sweater"], ["свитеры", "джемпер", "кардиган"], ["свитеры и кардиганы"]],
    [["водолазка", "гольф", "бадлон"], ["водолазки"], ["свитеры и кардиганы"]],
    [["поло", "тениска", "polo"], ["поло"], ["футболки и поло"]],
    [["футболка", "тишка", "tshirt", "футболочка"], ["футболки"], ["футболки и поло"]],
    [["майка"], ["майки"], ["футболки и поло"]], [["топ"], ["топы"], ["футболки и поло"]],
    [["рубашка", "сорочка", "рубаха", "shirt"], ["рубашки"], ["рубашки"]],
    [["блузка", "блуза"], ["блузки"], ["рубашки"]],
    [["джинсы", "jeans"], ["джинсы"], ["джинсы"]],
    [["брюки", "штаны", "чиносы", "слаксы", "джоггеры", "pants"], ["брюки", "чиносы", "джоггеры"], ["брюки"]],
    [["леггинсы", "лосины"], ["леггинсы"], ["брюки"]],
    [["шорты", "бермуды", "шортики"], ["шорты", "бермуды"], ["шорты"]],
    [["пиджак", "жакет", "блейзер", "blazer"], ["пиджаки"], ["пиджаки и костюмы"]],
    [["костюм", "двойка", "тройка"], ["костюмы", "смокинг"], ["пиджаки и костюмы"]],
    [["смокинг"], ["смокинги"], ["пиджаки и костюмы"]],
    [["платье", "сарафан", "dress"], ["платья"], ["платья"]], [["комбинезон"], ["комбинезоны"], ["платья"]],
    [["юбка", "skirt"], ["юбки"], ["юбки"]],
    [["сумка", "сумочка", "шопер", "шоппер", "bag"], ["сумки", "клатч", "рюкзак", "портфель"], ["сумки"]],
    [["рюкзак", "ранец"], ["рюкзаки"], ["сумки"]], [["клатч"], ["клатчи"], ["сумки"]], [["портфель"], ["портфели"], ["сумки"]],
    [["косметичка"], ["косметички"], ["сумки"]],
    [["ремень", "ремни", "пояс", "belt"], ["ремни", "ремень"], ["аксессуары"]],
    [["шарф", "палантин", "платок", "кашне"], ["шарфы", "платок"], ["аксессуары"]],
    [["кепка", "бейсболка", "шапка", "панама", "шляпа", "головной"], ["головные уборы", "шапка"], ["аксессуары"]],
    [["очки"], ["очки", "оправа"], ["аксессуары"]], [["галстук", "бабочка"], ["галстуки", "бабочка"], ["аксессуары"]],
    [["кошелек", "портмоне", "бумажник", "картхолдер", "визитница", "монетница"], ["кошелёк", "картхолдер", "монетница"], ["аксессуары"]],
    [["перчатки"], ["перчатки"], ["аксессуары"]],
    [["украшения", "колье", "серьги", "браслет", "кольцо"], ["колье", "серьги", "браслет", "кольцо"], ["аксессуары"]],
    [["аксессуары", "аксессуар"], [], ["аксессуары"]],
    [["носки", "носок"], ["носки"], ["нижнее бельё"]], [["трусы", "боксеры"], ["трусы", "боксеры"], ["нижнее бельё"]],
    [["белье"], ["бельё", "трусы", "боксеры"], ["нижнее бельё"]], [["плавки", "плавательные"], ["плавательные"], ["нижнее бельё", "шорты"]],
    [["пижама"], ["пижамы"], ["нижнее бельё"]], [["халат"], ["халаты"], ["нижнее бельё"]]
  ];
  // фразы из нескольких слов -> одно слово запроса
  var PHRASES = { "для мужчин": "мужские", "для женщин": "женские", "нижнее белье": "белье", "солнечные очки": "очки",
    "солнцезащитные очки": "очки", "t shirt": "футболка", "головной убор": "кепка", "верхняя одежда": "верхнее" };
  var STOP = { "и": 1, "в": 1, "с": 1, "на": 1, "для": 1, "из": 1, "по": 1, "без": 1, "от": 1, "до": 1, "или": 1, "a": 1, "and": 1, "the": 1 };
  var GENDER_WORDS = { "мужск": "men", "мужчин": "men", "муж": "men", "men": "men", "mens": "men", "женск": "women", "женщин": "women",
    "жен": "women", "дамск": "women", "women": "women", "womens": "women", "детск": "kids" };
  // слова цвета -> группа cg (оттенки вроде «голубой», «молочный» ищутся как слово — точнее группы)
  var CG_WORDS = { "черн": 0, "бел": 1, "сер": 2, "син": 3, "бежев": 4, "коричнев": 5, "зелен": 6, "красн": 7, "розов": 8, "желт": 9,
    "оранжев": 9, "фиолетов": 10, "разноцветн": 11, "многоцветн": 11 };
  var LETTER_Q = { xxxs: "XXXS", "3xs": "XXXS", xxs: "XXS", "2xs": "XXS", xs: "XS", s: "S", m: "M", l: "L", xl: "XL", xxl: "XXL", "2xl": "XXL",
    xxxl: "3XL", "3xl": "3XL", xxxxl: "4XL", "4xl": "4XL", "5xl": "5XL", "6xl": "6XL" };
  // P2: основа свойства k совпадает со словом q (хлопковая -> хлоп, полоску -> полос; бельё не -> бел)
  var KW_END = /^(?:ок|ек|к|ков|ов|ев|ан|ян|ен|енн|н|ист|чат|ат)?(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ым|им|ых|их|ую|юю|ыми|ими|а|я|ы|и|у|ю|е|о|ом|ем|ей|ам|ям|ах|ях|ами|ями|ь|ью)?$/;
  function kwMatch(q, k) { return (q.length >= 3 && k.indexOf(q) === 0) || (q.indexOf(k) === 0 && KW_END.test(q.slice(k.length))); }

  var ALIAS = new Map(), SYN_MAP = new Map(), SYN_ENT = [];
  (function () {
    BRAND_ALIAS.forEach(function (a) { ALIAS.set(a[0], a[1].split(" ")); });
    SYN.forEach(function (s, n) {
      var e = { n: n, keys: s[0].map(normQ), stems: [], types: s[2], label: s[1][0] || s[2][0] };
      s[1].forEach(function (w) { normQ(w).split(" ").forEach(function (x) { var st = stemRu(x); if (e.stems.indexOf(st) < 0) e.stems.push(st); }); });
      e.keys.forEach(function (k) { if (!SYN_MAP.has(k)) SYN_MAP.set(k, e); var st = stemRu(k); if (!SYN_MAP.has(st)) SYN_MAP.set(st, e); });
      SYN_ENT.push(e);
    });
  })();

  // основы каталога: строка -> номер; по номеру — строка, у скольких вещей в наличии есть, как пишется в названии
  var TK = new Map(), TKS = [], TK_DF = [], TK_SURF = [], TK_N = 0, KW_SET = new Set();
  var TITLE_TK = new Map(), BRAND_TK = new Map(), COLOR_TK = new Map(), KW_TK = new Map();
  function tkId(s, surf) {
    var id = TK.get(s);
    if (id == null) { id = TKS.length; TK.set(s, id); TKS.push(s); TK_DF.push(0); TK_SURF.push(surf || s); }
    return id;
  }
  var WORD_TK = new Map();            // слово названия -> номер основы (разных слов в названиях — сотни)
  function wordsTk(text, cache) {
    var hit = cache.get(text);
    if (hit) return hit;
    hit = [];
    var ws = String(text || "").toLowerCase().split(/[^a-zа-яё0-9À-ɏ]+/);
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (!w) continue;
      var id = WORD_TK.get(w);
      if (id == null) {
        var n = normQ(w).replace(/ /g, "");
        id = n ? tkId(stemRu(n), w) : -1;
        WORD_TK.set(w, id);
      }
      if (id >= 0 && hit.indexOf(id) < 0) hit.push(id);
    }
    cache.set(text, hit);
    return hit;
  }
  // слова бренда: «Dolce&Gabbana» -> dolce, gabbana, dolcegabbana; «Tod's» -> tods; «U.S. Polo Assn.» -> us, polo, assn, uspoloassn
  function brandWords(b) { return normQ(b).split(" ").filter(Boolean); }
  function brandTk(b) {
    var hit = BRAND_TK.get(b);
    if (hit) return hit;
    var w = brandWords(b);
    if (w.length > 1) w.push(w.join(""));
    hit = [];
    w.forEach(function (x) { var id = tkId(x, b); if (hit.indexOf(id) < 0) hit.push(id); });
    BRAND_TK.set(b, hit);
    return hit;
  }
  function kwTk(list) {
    if (!list.length) return EMPTY;
    var hit = KW_TK.get(list);
    if (hit) return hit;
    hit = list.map(function (k) { KW_SET.add(k); return tkId(k); });
    KW_TK.set(list, hit);
    return hit;
  }
  var TK_STAMP = new Int32Array(1024), TK_TICK = 0;
  function tokensOf(p) {
    var parts = [wordsTk(p._title, TITLE_TK), brandTk(p._brand), p._color ? wordsTk(p._color, COLOR_TK) : EMPTY, kwTk(p._kw)], out = [];
    if (TK_STAMP.length < TKS.length) { var grown = new Int32Array(TKS.length * 2); grown.set(TK_STAMP); TK_STAMP = grown; }
    TK_TICK++;
    for (var a = 0; a < parts.length; a++) {
      var pa = parts[a];
      for (var b = 0; b < pa.length; b++) { var id = pa[b]; if (TK_STAMP[id] !== TK_TICK) { TK_STAMP[id] = TK_TICK; out.push(id); } }
    }
    if (!p._out) for (var c = 0; c < out.length; c++) TK_DF[out[c]]++;
    return (p._tk = out);
  }
  // основы всех товаров — перед поиском (товары только дописываются в конец, поэтому — с места, где остановились)
  function buildTokens() {
    for (var i = TK_N; i < products.length; i++) if (!products[i]._tk) tokensOf(products[i]);
    TK_N = products.length;
  }
  function warmTokens() {
    var end = Math.min(products.length, TK_N + 3000);
    for (var i = TK_N; i < end; i++) if (!products[i]._tk) tokensOf(products[i]);
    TK_N = end;
    if (TK_N < products.length) idle(warmTokens);
  }
  function maskOf(ids) { var m = new Uint8Array(TKS.length + 1); for (var i = 0; i < ids.length; i++) m[ids[i]] = 1; return m; }
  // одна правка: замена, вставка, удаление или перестановка соседних букв
  function lev1(a, b) {
    if (a === b) return false;
    var la = a.length, lb = b.length, i = 0;
    if (Math.abs(la - lb) > 1) return false;
    while (i < la && i < lb && a.charAt(i) === b.charAt(i)) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a.charAt(i) === b.charAt(i + 1) && a.charAt(i + 1) === b.charAt(i) && a.slice(i + 2) === b.slice(i + 2));
    return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  // все ключи фильтра размеров каталога (для размеров в запросе)
  var SIZE_ALL = null;
  function sizeAll() {
    if (SIZE_ALL && SIZE_ALL._n === products.length) return SIZE_ALL;
    var s = new Set(options.sizes);
    if (MAN && MAN.dict && MAN.dict.zk && HAS_ZK) MAN.dict.zk.forEach(function (k) { if (k != null) s.add(k); });
    s._n = products.length;
    return (SIZE_ALL = s);
  }
  function sizeKeysQ(w) {
    var c = null;
    if (LETTER_Q[w]) c = HAS_ZK ? [LETTER_Q[w]] : [LETTER_Q[w], w.toUpperCase()];
    else if (/^\d{2}½?$/.test(w) && +w.slice(0, 2) >= 20 && +w.slice(0, 2) <= 64) c = [w, "W" + w, "ворот " + w];
    else if (/^w\d{2}$/.test(w)) c = ["W" + w.slice(1)];
    if (!c) return null;
    var all = sizeAll();
    return c.filter(function (k) { return all.has(k); });
  }
  function kwList() {
    var d = MAN && MAN.dict && MAN.dict.kw;
    return d ? d.filter(Boolean) : Array.from(KW_SET);
  }
  // слово -> часть запроса: основы (сильное совпадение) или категории (если таких слов в каталоге нет)
  function textPart(w) {
    var s = stemRu(w), ids = [], syn = SYN_MAP.get(w) || SYN_MAP.get(s), i;
    var add = function (t) { var id = TK.get(t); if (id != null && ids.indexOf(id) < 0) ids.push(id); };
    if (syn) syn.stems.forEach(add);
    if (TK.has(s)) add(s);
    else if (s.length >= 3 && !syn) {        // недопечатанное слово: все основы, которые с него начинаются
      for (i = 0; i < TKS.length && ids.length < 40; i++) if (TKS[i].length > s.length && TKS[i].lastIndexOf(s, 0) === 0) ids.push(i);
    }
    kwList().forEach(function (k) { if (kwMatch(w, k)) add(k); });
    if (!ids.length && !(syn && syn.types.length)) return null;
    // own — само слово (без синонимов): такие вещи — первыми («пальто»: сначала пальто, потом тренчи)
    var own = syn && TK.has(s) && ids.length > 1 ? maskOf([TK.get(s)]) : null;
    return { kind: "text", raw: w, groups: [maskOf(ids)], types: ids.length ? null : new Set(syn.types), syn: syn || null, own: own };
  }
  function brandPart(words, raw) {
    var groups = [];
    for (var i = 0; i < words.length; i++) {
      var id = TK.get(words[i]);
      groups.push(maskOf(id != null ? [id] : []));
    }
    return { kind: "brand", raw: raw, groups: groups, words: words };
  }
  function classify(w, nWords) {
    if (/^[a-z2-7]{7}$/.test(w)) {
      var up = w.toUpperCase();
      if (byId.has(up) || (/\d/.test(w) && /[a-z]/.test(w))) return { kind: "code", raw: w, code: up };
    }
    var s = stemRu(w);
    var g = GENDER_WORDS[s] || GENDER_WORDS[w];
    if (g) return { kind: "gender", raw: w, g: g };
    var sk = sizeKeysQ(w);
    if (sk) return { kind: "size", raw: w, keys: sk };
    if (HAS_CG && CG_WORDS[s] != null) return { kind: "color", raw: w, cg: CG_WORDS[s] };
    if (w === "он" && nWords <= 2) return brandPart(["on"], w);     // «он» — бренд On, только в коротком запросе
    return textPart(w);
  }
  // неизвестное слово -> ближайшее (одна правка) из основ каталога и словарей; чаще встречающееся — лучше
  function correct(w) {
    if (w.length < 4 || /\d/.test(w)) return null;
    var s = stemRu(w), best = null, df = 0, i;
    for (i = 0; i < TKS.length; i++) {
      if (TK_DF[i] > df && Math.abs(TKS[i].length - s.length) <= 1 && lev1(s, TKS[i])) { df = TK_DF[i]; best = TK_SURF[i].toLowerCase(); }
    }
    var dict = function (k) { if (k.indexOf(" ") < 0 && Math.abs(k.length - w.length) <= 1 && lev1(w, k) && df < 1000) { df = 1000; best = k; } };
    SYN_ENT.forEach(function (e) { e.keys.forEach(dict); });
    ALIAS.forEach(function (_, k) { dict(k); });
    return best;
  }
  // строка запроса -> части по порядку (бренды из нескольких слов, фразы и стоп-слова — сразу)
  function parseParts(q) {
    var words = normQ(q).split(" ").filter(Boolean), list = [], i = 0, n, ph;
    while (i < words.length) {
      var hit = false;
      for (n = Math.min(3, words.length - i); n >= 1 && !hit; n--) {
        ph = words.slice(i, i + n).join(" ");
        if (ALIAS.has(ph)) { list.push({ alias: ALIAS.get(ph), raw: ph }); i += n; hit = true; }
        else if (n > 1 && PHRASES[ph]) { list.push({ w: PHRASES[ph], raw: ph }); i += n; hit = true; }
      }
      if (hit) continue;
      if (!STOP[words[i]] && (words[i].length > 1 || LETTER_Q[words[i]])) list.push({ w: words[i], raw: words[i] });
      i++;
    }
    var parts = [];
    list.forEach(function (x) {
      if (x.alias) { parts.push(brandPart(x.alias, x.raw)); return; }
      var pt = classify(x.w, list.length);
      if (!pt) {
        var fix = correct(x.w);
        if (fix) { pt = ALIAS.has(fix) ? brandPart(ALIAS.get(fix), fix) : classify(fix, list.length); if (pt) pt.fixed = [x.raw, fix]; }
      }
      if (!pt) pt = { kind: "text", raw: x.raw, groups: [new Uint8Array(0)], types: null, unknown: true };
      // «куртки пальто», «кеды кроссовки» — слова одной категории подряд: любое из них
      var prev = parts[parts.length - 1];
      if (prev && prev.kind === "text" && pt.kind === "text" && prev.syn && pt.syn && prev.syn !== pt.syn &&
          prev.syn.types.join() === pt.syn.types.join() && !prev.types && !pt.types) {
        var a = prev.groups[0], b = pt.groups[0], m = new Uint8Array(Math.max(a.length, b.length));
        for (var k = 0; k < m.length; k++) m[k] = a[k] || b[k] ? 1 : 0;
        prev.groups = [m]; prev.raw += " " + pt.raw; prev.own = null;
        if (pt.fixed) prev.fixed = pt.fixed;
        return;
      }
      parts.push(pt);
    });
    return parts;
  }
  function buildQ(parts) {
    var Q = { parts: parts, code: "", gender: "", colors: null, sizes: null, words: [], typed: false, sizeOnly: false };
    parts.forEach(function (pt) {
      if (pt.kind === "code") Q.code = pt.code;
      else if (pt.kind === "gender") Q.gender = Q.gender && Q.gender !== pt.g ? "-" : pt.g;
      else if (pt.kind === "color") (Q.colors = Q.colors || new Set()).add(pt.cg);
      else if (pt.kind === "size") { Q.sizes = Q.sizes || new Set(); pt.keys.forEach(function (k) { Q.sizes.add(k); }); }
      else { Q.words.push(pt); if (pt.syn) Q.typed = true; }
    });
    if (Q.gender === "-") Q.gender = "";
    Q.sizeOnly = !!Q.sizes && !Q.words.length && !Q.code && !Q.gender && !Q.colors;
    return Q;
  }
  var QCACHE = { key: "", q: null };
  function queryInfo(q) {
    if (!q) return null;
    var key = q + "\u0001" + products.length + "\u0001" + TKS.length + "\u0001" + options.sizes.length;
    if (QCACHE.key !== key) QCACHE = { key: key, q: buildQ(parseParts(q)) };
    return QCACHE.q;
  }
  function partOk(p, tk, pt) {
    for (var g = 0; g < pt.groups.length; g++) {
      var mask = pt.groups[g], ok = false;
      for (var i = 0; i < tk.length; i++) if (mask[tk[i]]) { ok = true; break; }
      if (ok) continue;
      if (g === 0 && pt.types && pt.types.has(p._type)) continue;      // слово-категория («обувь»): по категории
      if (ADMX && ADMX.textHit(p, pt.raw)) continue;        // ?admin=1: ещё и по закрытым полям (site/admin/admin.js)
      return false;
    }
    return true;
  }
  function queryOk(p, Q) {
    var i;
    if (Q.gender && p._gender !== Q.gender) return false;     // без пола — только при выборе «Все»
    if (Q.colors && !Q.colors.has(p._cg)) return false;
    if (Q.sizes) {
      var z = p._zk, ok = false;
      for (i = 0; i < z.length; i++) if (Q.sizes.has(z[i])) { ok = true; break; }
      if (!ok) return false;
    }
    var tk = p._tk || tokensOf(p);
    for (i = 0; i < Q.words.length; i++) if (!partOk(p, tk, Q.words[i])) return false;
    return true;
  }

