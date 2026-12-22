  /* ---------- страницы: бренды, информация, размеры ---------- */
  function crumbs(title) {
    return '<nav class="crumbs" aria-label="Вы здесь"><a href="#/">Главная</a><span aria-hidden="true">/</span><span>' + esc(title) + "</span></nav>";
  }
  function pageCta(text) {
    var base = contactBase();
    if (!base) return "";
    return '<div class="page-cta"><p>' + esc(text || "Остались вопросы? Напишите нам — ответим.") + '</p><a class="btn" href="' +
      esc(withText(base, "Здравствуйте! У меня вопрос.")) + '" target="_blank" rel="noopener noreferrer">Написать нам</a></div>';
  }

  function renderBrandsPage() {
    var html = '<div class="wrap page">' + crumbs("Бренды");
    if (!READY) {
      els.viewPage.innerHTML = html + '<div class="prose"><h1>Бренды</h1><p>Загружаем каталог…</p></div></div>';
      return;
    }
    var bc = brandCounts().slice().sort(function (a, b) { return a[0].localeCompare(b[0], "ru", { sensitivity: "base" }); });
    var groups = new Map();
    bc.forEach(function (b) {
      var L = b[0].charAt(0).toUpperCase();
      if (!/[A-ZА-ЯЁ]/.test(L)) L = "#";
      if (!groups.has(L)) groups.set(L, []);
      groups.get(L).push(b);
    });
    var letters = Array.from(groups.keys());
    html += '<div class="prose" style="max-width:none"><h1>Бренды</h1><p>' + bc.length + " " + plural(bc.length, ["бренд", "бренда", "брендов"]) + " в каталоге.</p></div>" +
      '<nav class="az" aria-label="Буквы">' + letters.map(function (L) { return '<a href="#L-' + esc(L) + '" data-jump="L-' + esc(L) + '">' + esc(L) + "</a>"; }).join("") + "</nav>" +
      letters.map(function (L) {
        return '<section class="brand-letter" id="L-' + esc(L) + '"><h2>' + esc(L) + "</h2><ul>" + groups.get(L).map(function (b) {
          return '<li><a href="' + esc(catHref({ brand: b[0] })) + '"><span class="bl-name">' + brandMark(b[0], "bl-logo") + "<span>" + esc(b[0]) + "</span></span><span>" + fmt(b[1]) + "</span></a></li>";
        }).join("") + "</ul></section>";
      }).join("") + "</div>";
    els.viewPage.innerHTML = html;
  }

  function renderPage(name) {
    var pg = PAGES[name];
    var body = "";
    if (name === "about") {
      body = richText(C("about") || siteTagline());
      if (C("authenticity")) body += "<h2>Оригинальность</h2>" + richText(C("authenticity"));
      body += pageCta();
    } else if (name === "contacts") {
      var rows = contactRows();
      body = rows.length ? '<ul class="contact-list">' + rows.map(function (r) {
        return '<li><span class="k">' + esc(r[0]) + '</span><span class="v">' + (r[1] ? '<a href="' + esc(r[1]) + '"' +
          (/^https?:/i.test(r[1]) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + esc(r[2]) + "</a>" : esc(r[2])) + "</span></li>";
      }).join("") + "</ul>" : "<p>Контакты скоро появятся.</p>";
    } else if (name === "faq") {
      var list = faqList();
      body = list.length ? '<div class="faq">' + faqHtml(list) + "</div>" : "<p>Вопросов пока нет.</p>";
      body += pageCta();
    } else {
      var txt = C(pg.field);
      body = txt ? '<div class="lead-wrap">' + richText(txt).replace("<p>", '<p class="lead">') + "</div>" : "<p>Текст скоро появится.</p>";
      body += pageCta();
    }
    els.viewPage.innerHTML = '<div class="wrap page">' + crumbs(pg.title) + '<div class="page-grid"><nav class="page-nav" aria-label="Покупателям">' +
      PAGE_ORDER.map(function (k) { return '<a href="#/' + k + '"' + (k === name ? ' aria-current="page"' : "") + ">" + esc(PAGES[k].title) + "</a>"; }).join("") +
      '</nav><article class="prose"><h1>' + esc(pg.title) + "</h1>" + body + "</article></div></div>";
  }

  /* ---------- рекомендации ---------- */
  // индексы по типу и бренду с разбивкой по полу (только в наличии, с фото) — один раз, при первом открытии карточки
  // (пришла новая часть каталога — REC = null). Ключ пола: men / women / kids, «u» — без пола (унисекс)
  var REC = null;
  function recIndex() {
    if (REC) return REC;
    var byType = new Map(), byBrand = new Map();
    var put = function (map, key, p) {
      var m = map.get(key), g = p._gender || "u";
      if (!m) map.set(key, m = new Map());
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(p);
    };
    products.forEach(function (p) {
      if (p._out || !p._imgs.length) return;
      put(byType, p._type, p);
      put(byBrand, p._brand, p);
    });
    return (REC = { byType: byType, byBrand: byBrand, cache: new Map() });
  }
  // кандидаты для товара пола g: тот же пол + унисекс; у товара без пола — все
  function recList(map, key, g) {
    var ck = (map === REC.byType ? "t" : "b") + key + "\u0001" + (g || "*"), hit = REC.cache.get(ck);
    if (hit) return hit;
    var m = map.get(key), out = [];
    if (m) m.forEach(function (list, kg) { if (!g || kg === g || kg === "u") out = out.concat(list); });
    REC.cache.set(ck, out);
    return out;
  }
  // первое существительное названия: «Женские замшевые лоферы Tod's» → «лоферы» (пол и прилагательные пропускаются)
  var NOUN_SKIP = /^(женск|мужск|детск)/;
  var ADJ_END = /(ые|ие|ый|ий|ой|ая|яя|ое|ее)$/;
  function titleNoun(p) {
    if (p._noun != null) return p._noun;
    var words = p._title.toLowerCase().split(/[\s,()]+/), brand = p._brand.toLowerCase(), noun = "";
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (!w || !/[а-яё]/.test(w) || NOUN_SKIP.test(w) || ADJ_END.test(w) || brand.indexOf(w) >= 0) continue;
      noun = w;
      break;
    }
    return (p._noun = noun);
  }
  // близость цены: 1 — та же, 0 — втрое дороже/дешевле
  function priceAff(a, b) { return Math.max(0, 1 - Math.abs(Math.log(a / b)) / Math.log(3)); }
  function jitter(a, b) { return hash32(a._code + b._code) / 4294967296; }
  function topN(list, n, score) {
    var best = [];
    for (var i = 0; i < list.length; i++) {
      var s = score(list[i]);
      if (s == null) continue;
      if (best.length < n) { best.push([s, list[i]]); best.sort(function (x, y) { return y[0] - x[0]; }); }
      else if (s > best[n - 1][0]) { best[n - 1] = [s, list[i]]; best.sort(function (x, y) { return y[0] - x[0]; }); }
    }
    return best.map(function (x) { return x[1]; });
  }

  function recsFor(p) {
    var idx = recIndex(), used = new Set([p]), g = p._gender;
    var mySizes = new Set(p._sizes);
    // «С этим носят»: по подходящим типам вперемешку, только тот же пол (и унисекс); тот же бренд и близкая цена — выше
    var types = (WEAR_WITH[p._type] || WEAR_DEFAULT).filter(function (t) { return recList(idx.byType, t, g).length > 0; });
    var perType = types.map(function (t) {
      return topN(recList(idx.byType, t, g), 3, function (c) {
        if (c === p) return null;
        return (c._brand === p._brand ? 1.5 : 0) + priceAff(c._price, p._price) * 2 + (c._origin === p._origin ? 0.3 : 0) +
          (c._ni > 1 ? 0.2 : 0) + jitter(p, c) * 0.8;
      });
    });
    var wear = [];
    for (var round = 0; round < 3 && wear.length < 8; round++) {
      for (var k = 0; k < perType.length && wear.length < 8; k++) {
        var c = perType[k][round];
        if (c && !used.has(c)) { wear.push(c); used.add(c); }
      }
    }
    // «Похожие»: тот же тип и пол, цена ±30% (мало — ±60%); то же слово в названии (лоферы → лоферы, не сапоги),
    // общие размеры и цвет — выше; до 3 вещей одного бренда
    var same = recList(idx.byType, p._type, g), noun = titleNoun(p);
    var similar = [];
    [0.3, 0.6].some(function (band) {
      var lo = p._price * (1 - band), hi = p._price * (1 + band);
      var list = topN(same, 40, function (c) {
        if (used.has(c) || c._price < lo || c._price > hi) return null;
        var shared = 0;
        for (var i = 0; i < c._sizes.length; i++) if (mySizes.has(c._sizes[i])) { shared = 1; break; }
        return priceAff(c._price, p._price) * 2 + shared + (noun && titleNoun(c) === noun ? 0.6 : 0) +
          (c._color && c._color === p._color ? 0.5 : 0) + c._disc / 100 + jitter(p, c) * 0.6;
      });
      similar = diversify(list, 3, 12);
      return similar.length >= 6;
    });
    similar.forEach(function (c) { used.add(c); });
    // «Ещё от бренда»: тот же пол (и унисекс), вперемешку по типам, сначала с большей скидкой
    var brandList = recList(idx.byBrand, p._brand, g);
    var more = diversify(topN(brandList, 40, function (c) {
      if (used.has(c)) return null;
      return c._disc / 100 + (c._type === p._type ? 0.25 : 0) + jitter(p, c) * 0.4;
    }), 3, 12, function (c) { return c._type; });
    return { wear: wear, similar: similar, more: more, brandTotal: brandList.length };
  }

  function recsHtml(p) {
    var r = recsFor(p);
    var opts = { cls: "rec", inner: "rec-in" };
    var band = function (k) { return Math.round(p._price * k / 10000) * 10000; };
    return railHtml(Object.assign({ title: "С этим носят", key: "w" + p._code, items: r.wear }, opts)) +
      railHtml(Object.assign({ title: "Похожие", key: "s" + p._code, items: r.similar,
        link: catHref({ type: p._type !== OTHER ? p._type : "", gender: p._gender, from: band(0.7), to: band(1.3) }), linkText: "Все похожие" }, opts)) +
      railHtml(Object.assign({ title: "Ещё от " + p._brand, key: "b" + p._code, items: r.more,
        link: catHref({ brand: p._brand, gender: p._gender }), linkText: "Все " + fmt(r.brandTotal) }, opts));
  }

