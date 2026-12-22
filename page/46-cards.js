  /* ---------- адрес страницы ---------- */
  // #/ — главная; #/catalog?brand=…&size=… — каталог; #/brands, #/delivery … — страницы.
  // p=КОД на любом маршруте открывает карточку товара. Старые ссылки без «/» (#brand=…&p=…) — каталог.
  function parseRoute() {
    var h = location.hash.replace(/^#/, "");
    // параметры запуска Telegram (tgWebAppData=… и др.) — не маршрут; обычно их уже убрал скрипт в <head>
    if (h.indexOf("tgWebApp") >= 0 && window.__TG && window.__TG.strip) h = window.__TG.strip(h);
    var name, query;
    if (!h) { name = "home"; query = ""; }
    else if (h.charAt(0) === "/") {
      var i = h.indexOf("?");
      name = (i >= 0 ? h.slice(1, i) : h.slice(1)).replace(/\/+$/, "");
      query = i >= 0 ? h.slice(i + 1) : "";
      try { name = decodeURIComponent(name); } catch (e) { /* как есть */ }
      if (!name) name = "home";
    } else { name = "catalog"; query = h; }
    var redirect = false;
    if (name !== "home" && name !== "catalog" && name !== "brands" && name !== "cart" && name !== "checkout" && !ORIGIN_ROUTE[name] &&
        !(ADMIN && name === "admin/lookup") && !PAGES[name]) { name = "home"; redirect = true; }   // старые и неизвестные адреса (#/sizes и прочие) — на главную
    var params = new URLSearchParams(query);
    var id = (params.get("p") || "").trim();
    params.delete("p");
    return { name: name, params: params, id: id, redirect: redirect, key: name + "?" + (name === "catalog" || ORIGIN_ROUTE[name] ? params.toString() : "") };
  }

  function filterParams() {
    var h = new URLSearchParams();
    if (state.origin) h.set("origin", ROUTE_OF[state.origin]);
    state.brands.forEach(function (v) { h.append("brand", v); });
    state.types.forEach(function (v) { h.append("type", v); });
    if (state.gender) h.set("for", state.gender);
    if (state.season) h.set("season", state.season);
    state.kw.forEach(function (k) { h.append("kw", k); });
    state.sizes.forEach(function (v) { h.append("size", v); });
    state.colors.forEach(function (g) { h.append("color", colorName(g)); });
    if (state.pmin != null) h.set("from", state.pmin);
    if (state.pmax != null) h.set("to", state.pmax);
    if (state.disc) h.set("disc", state.disc);
    if (state.sort !== DEFAULT_SORT) h.set("sort", state.sort);
    if (state.q) h.set("q", state.q);
    if (state.soldout) h.set("sold", "1");
    return h;
  }
  function routeBase() {
    if (curView === "catalog") { var s = filterParams().toString(); return "#/catalog" + (s ? "?" + s : ""); }
    return !curView || curView === "home" ? "#/" : "#/" + curView;
  }
  function hashFor(p) {
    var b = routeBase();
    return b + (b.indexOf("?") >= 0 ? "&" : "?") + "p=" + encodeURIComponent(p._code);
  }
  // push — своя запись в истории (быстрые чипы «пол» и «категория»: системная «Назад» шаг за шагом возвращает прежний
  // выбор, а не уводит из каталога). Остальное (поиск по мере набора, цена, бренд, размер…) — replaceState.
  // Пока открыта панель фильтров или меню (их запись сверху) — тоже replaceState: «Назад» сначала закрывает их
  function writeHash(push) {
    if (curView === "catalog") lastFilterKey = "catalog?" + filterParams().toString();
    var url = pv.cur ? hashFor(pv.cur) : routeBase();
    if (url === "#/") url = location.pathname + location.search;
    var same = (location.hash || "#/") === url || location.pathname + location.search === url && !location.hash;
    try {
      if (push && !same && !pv.cur && !uiLayer && curView === "catalog") history.pushState({ cat: 1 }, "", url);
      else history.replaceState(history.state, "", url);
    } catch (e) { /* file:// в некоторых браузерах */ }
  }

  function readHash(h) {
    var st = freshState();
    h.getAll("brand").forEach(function (v) { if (options.brands.indexOf(v) >= 0) st.brands.add(v); });
    h.getAll("type").forEach(function (v) { if (options.types.indexOf(v) >= 0) st.types.add(v); });
    h.getAll("size").forEach(function (v) { sizeParam(v).forEach(function (k) { st.sizes.add(k); }); });
    h.getAll("color").forEach(function (v) { var c = colorIndex(v); if (c >= 0) st.colors.add(c); });
    var g = h.get("for");
    if (g && options.genders.indexOf(g) >= 0) st.gender = g;
    var og = (h.get("origin") || "").toLowerCase();
    if (ORIGIN_ROUTE[og]) st.origin = ORIGIN_ROUTE[og];
    var se = (h.get("season") || "").toLowerCase();
    if (SEASONS[se]) st.season = se;
    h.getAll("kw").forEach(function (k) { k = k.trim().toLowerCase().slice(0, 24); if (k) st.kw.add(k); });
    st.pmin = digits(h.get("from"));
    st.pmax = digits(h.get("to"));
    var d = parseInt(h.get("disc"), 10);
    if ([30, 40, 50, 60, 70].indexOf(d) >= 0) st.disc = d;
    var so = h.get("sort");
    if (so && SORTS[so] && (so !== "rec" || HAS_R)) st.sort = so;
    st.q = (h.get("q") || "").trim().slice(0, 80);
    st.soldout = h.get("sold") === "1";
    state = st;
  }

  /* ---------- карточки ---------- */
  // [{s, out}] — размеры в наличии и закончившиеся (out), по порядку размеров
  function sizeList(p) {
    var all = p._sizes.map(function (s) { return { s: s, out: false }; });
    if (!p._sizesOut.length) return all;
    return all.concat(p._sizesOut.map(function (s) { return { s: s, out: true }; }))
      .sort(function (a, b) { return cmpSize(a.s, b.s); });
  }
  function sizeLi(x, p) {
    return x.out ? '<li class="out" title="Размер закончился"><s>' + esc(x.s) + "</s></li>"
      : "<li" + (p && sizeHit(p, x.s) ? ' class="hit"' : "") + ">" + esc(x.s) + "</li>";
  }
  function sizesLabel(p) {
    return (p._sizes.length ? "Размеры в наличии: " + p._sizes.join(", ") : "Нет размеров в наличии") +
      (p._sizesOut.length ? ". Закончились: " + p._sizesOut.join(", ") : "");
  }
  function sizesHtml(p) {
    var all = sizeList(p);
    if (!all.length) return "";
    // размеры под фильтр или поиск («кроссовки 43») — первыми: под «+N» они не прячутся
    if (state.sizes.size || (SEARCH.Q && SEARCH.Q.sizes)) {
      var hits = all.filter(function (x) { return !x.out && sizeHit(p, x.s); });
      if (hits.length) all = hits.concat(all.filter(function (x) { return hits.indexOf(x) < 0; }));
    }
    var max = 6, list = all.slice(0, max);
    var html = list.map(function (x) { return sizeLi(x, p); }).join("");
    var rest = all.slice(max).filter(function (x) { return !x.out; }).map(function (x) { return x.s; });
    if (rest.length) {
      var hit = rest.some(function (s) { return sizeHit(p, s); });
      html += '<li class="extra' + (hit ? " hit" : "") + '" title="' + esc(rest.join(", ")) + '">+' + rest.length + "</li>";
    }
    return '<ul class="csizes" aria-label="' + esc(sizesLabel(p)) + '">' + html + "</ul>";
  }

  function originText(p) { return ORIGIN[p._origin] ? "Оригинал, " + ORIGIN[p._origin] : ""; }

  function productName(p) { return p._title.toLowerCase().indexOf(p._brand.toLowerCase()) >= 0 ? p._title : p._brand + ", " + p._title; }
  // готовое сообщение продавцу: код, бренд и название, размер, цена в сумах.
  // size — выбранный размер; не передан, а размер у вещи один — подставляем его; размеров несколько — «Размер: » в конце (допишет покупатель)
  function orderMessage(p, size) {
    if (!size && p._sizes.length === 1) size = p._sizes[0];
    var parts = [p._code + " — " + productName(p)];
    if (size) parts.push(sizePhrase(size));
    parts.push(plainMoney(p._price) + " сум");
    // метка источника (воронка) — отдельной строкой, только если она есть; «Размер: » остаётся последним
    var tag = srcInfo().last, ask = !size && p._sizes.length > 1;
    return "Здравствуйте! Хочу заказать " + parts.join(", ") +
      (tag ? (ask ? "." : "") + "\nИсточник: " + tag + (ask ? "\nРазмер: " : "") : ask ? ". Размер: " : "");
  }
  function contactHref(p, size) {
    return withText(contactBase(), orderMessage(p, size));
  }

  // кнопка карточки: нет контакта — нет и кнопки. Размеров несколько — ссылка ведёт в окно товара (не в Telegram):
  // там «Выберите размер» (см. onCardOrder); один размер или вещь без размера — сразу Telegram, размер уже в тексте
  function cardNeedsSize(p) { return p._sizes.length > 1; }
  function orderHtml(p, href) {
    if (p._out) return '<button type="button" class="order off" disabled>Нет в наличии</button>';
    var tg = contactHref(p);
    if (!tg) return "";
    if (cardNeedsSize(p)) return '<a class="order" href="' + esc(href) + '" data-pick="' + esc(p._code) + '">' + esc(contactLabel()) + "</a>";
    return '<a class="order" href="' + esc(tg) + '" target="_blank" rel="noopener noreferrer" data-code="' + esc(p._code) + '">' + esc(contactLabel()) + "</a>";
  }

  // «Код товара XXXXXXX» — только в окне товара; тап копирует код
  function codeBtnHtml(p) {
    return '<button type="button" class="code" data-code="' + esc(p._code) + '" title="Скопировать код товара">' +
      "<span>Код товара " + esc(p._code) + "</span></button>";
  }

  var hashBase = "";
  // первые карточки выдачи каталога (первый экран: 4 на телефоне, 8 от 640 px) — фото сразу и в первую очередь
  var wide640 = window.matchMedia("(min-width: 640px)");
  function eagerN() { return wide640.matches ? 8 : 4; }
  // k — место карточки в выдаче (renderMore); на главной сетка рисуется заранее и скрыта — там всё лениво
  function cardHtml(p, k) {
    var d = discShown(p._disc);
    var imgs = goodImgs(p);
    var main = imgs[0], second = imgs[1];
    var alt = esc(p._title);
    var n = p._full ? imgs.length : p._ni;       // запись из индекса: фото пока одно, всего их _ni
    var first = curView === "catalog" && k != null && k < eagerN();
    var media = '<div class="media' + (main ? " ld" : " noimg") + '" data-mono="' + esc(monogram(p._brand)) + '">' +
      (main ? '<img class="ph" ' + imgAttrs(main, cardSrc(main)) + ' alt="' + alt + '"' +
        (first ? ' loading="eager" fetchpriority="high"' : ' loading="lazy" fetchpriority="low"') + ' decoding="async" referrerpolicy="no-referrer">' : "") +
      (second ? '<img class="alt" data-src="' + esc(cardSrc(second)) + '" alt="" aria-hidden="true" decoding="async" referrerpolicy="no-referrer">' : "") +
      (n > 1 ? '<span class="pcount" aria-hidden="true">' + ICON_PHOTO + n + "</span>" : "") +
      (p._out ? '<span class="badge soldout">Нет в наличии</span>'
        : d > 0 ? '<span class="badge"><span class="sr">Скидка </span>−' + d + "%</span>" : "") +
      "</div>";
    var orig = originText(p);
    var href = "#/catalog?" + hashBase + "p=" + encodeURIComponent(p._code);
    var order = orderHtml(p, href);
    return '<article class="card rv' + (p._out ? " out" : "") + '" data-i="' + p._i + '">' + media +
      '<div class="info">' +
      '<p class="brand">' + esc(p._brand) + "</p>" +
      '<h3 class="title"><a class="card-link" href="' + esc(href) + '">' + esc(p._title) + "</a></h3>" +
      sizesHtml(p) +
      '<p class="price">' + fmt(p._price) + ' <span class="cur">сум</span></p>' +
      (orig ? '<p class="orig">' + esc(orig) + "</p>" : "") +
      (order ? '<div class="actions">' + order + "</div>" : "") +
      (ADMX ? ADMX.card(p) : "") +
      "</div></article>";
  }

  // quiet — перерисовка уже показанных карточек (пришла часть каталога): без анимации появления
  function renderMore(quiet, limit) {
    var next = filtered.slice(shown, shown + (limit || BATCH));
    var fp = filterParams().toString();
    hashBase = fp ? fp + "&" : "";
    var from = els.grid.children.length;
    if (next.length) els.grid.insertAdjacentHTML("beforeend", next.map(function (p, j) { return cardHtml(p, shown + j); }).join(""));
    var added = next.length ? Array.prototype.slice.call(els.grid.children, from) : [];
    if (quiet === true) added.forEach(function (el) { el.classList.add("in"); el._rv = true; });
    else if (added.length) armReveal(added);
    shown += next.length;
    moreBar();
    if (next.length) {
      if (ADMX) ADMX.forCards(next);
      if (from === 0) prefetchVisible();
    }
  }
  function moreBar() {
    var rest = filtered.length - shown;
    els.more.hidden = rest <= 0;
    if (rest > 0) {
      els.progress.textContent = "Показано " + fmt(shown) + " из " + fmt(filtered.length) + (ALL ? "" : "+");
      els.moreBtn.textContent = "Показать ещё " + Math.min(BATCH, rest);
    }
  }

  // карточка в ленте (главная, рекомендации): фото, бренд, название, цена
  function miniHtml(p) {
    var imgs = goodImgs(p), main = imgs[0], d = discShown(p._disc);
    return '<article class="mcard' + (p._out ? " out" : "") + '" role="listitem" data-pid="' + esc(p._code) + '">' +
      '<a class="mcard-link" href="#/?p=' + encodeURIComponent(p._code) + '" data-open="' + esc(p._code) + '">' +
      '<div class="media' + (main ? " ld" : " noimg") + '" data-mono="' + esc(monogram(p._brand)) + '">' +
      (main ? "<img " + imgAttrs(main, cardSrc(main)) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : "") +
      (p._out ? '<span class="badge soldout">Нет в наличии</span>' : d > 0 ? '<span class="badge"><span class="sr">Скидка </span>−' + d + "%</span>" : "") +
      "</div>" +
      '<span class="m-brand">' + esc(p._brand) + '</span><span class="m-title">' + esc(p._title) + "</span>" +
      '<span class="m-price">' + fmt(p._price) + ' <span class="cur">сум</span></span></a></article>';
  }

  // секция-лента: заголовок, «смотреть все», стрелки, карточки
  function railHtml(o) {
    if (!o.items || !o.items.length) return "";
    var id = "r" + hash32(o.title + (o.key || "")).toString(36);
    return '<section class="' + (o.cls || "sec") + ' rv" aria-labelledby="' + id + '"><div class="' + (o.inner || "wrap") + '">' +
      '<div class="sec-head"><div><h2 id="' + id + '">' + esc(o.title) + "</h2>" + (o.sub ? "<p>" + esc(o.sub) + "</p>" : "") + "</div>" +
      '<div class="sec-tools">' + (o.link ? '<a href="' + esc(o.link) + '">' + esc(o.linkText || "Смотреть все") + "</a>" : "") +
      '<button type="button" class="rail-btn" data-rail="-1" aria-label="Прокрутить назад">' + ICON_PREV + "</button>" +
      '<button type="button" class="rail-btn" data-rail="1" aria-label="Прокрутить вперёд">' + ICON_NEXT + "</button></div></div>" +
      '<div class="rail" role="list">' + o.items.map(miniHtml).join("") + "</div></div></section>";
  }
  function updateRailBtns(rail) {
    var max = rail.scrollWidth - rail.clientWidth - 2;
    rail.classList.toggle("fade-l", rail.scrollLeft > 2);      // края растворяются, где есть что листать
    rail.classList.toggle("fade-r", rail.scrollLeft < max);
    var sec = rail.closest("section");
    if (!sec) return;
    sec.querySelectorAll("[data-rail]").forEach(function (b) {
      b.disabled = b.getAttribute("data-rail") === "-1" ? rail.scrollLeft <= 2 : rail.scrollLeft >= max;
    });
  }
  function initRails(root) {
    root.querySelectorAll(".rail").forEach(function (r) {
      if (r._bound) return;
      r._bound = true;
      r.addEventListener("scroll", debounce(function () { updateRailBtns(r); }, 80), { passive: true });
      updateRailBtns(r);
    });
    armReveal(root.querySelectorAll(".rv:not(.in)"));
  }

