  /* ---------- окно товара ---------- */
  // pv.cur — открытый товар; pv.depth — сколько записей в истории добавили карточки (переходы по рекомендациям)
  var pv = { cur: null, idx: 0, n: 0, depth: 0, lastFocus: null, backTimer: 0, recTimer: 0, tok: 0, size: "", qty: 1, added: false, fsHist: false, fsTimer: 0 };

  /* ---------- окно товара: размер, количество, «В корзину» ---------- */
  // вместо таблиц соответствия — живой ответ продавца: «Помочь с размером» открывает Telegram с кодом и названием вещи
  // «Помочь с размером» — когда есть что выбирать (у вещи единого размера не нужна)
  function wantsSizeHelp(p) { return !p._out && p._sizes.length > 0 && !(p._sizes.length === 1 && sizeText(p._sizes[0]) !== p._sizes[0]); }
  function sizeHelpHtml(p) {
    var base = contactBase();
    if (!base) return "";                  // контакта нет — некуда и писать
    var name = p._title.toLowerCase().indexOf(p._brand.toLowerCase()) >= 0 ? p._title : p._brand + " " + p._title;
    var href = withText(base, "Помогите выбрать размер: " + p._code + " " + name);
    return '<a class="btn ghost pv-sizehelp" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' +
      ICON_RULER + "<span>Помочь с размером</span></a>";
  }
  // «Оформить заказ»: одна позиция и ничего не мешает — сразу оформление, иначе — корзина (проверить несколько вещей)
  function checkoutHref() { return cart.length === 1 && !cartTotals().blockers ? "#/checkout" : "#/cart"; }
  function inCartHtml(n) { return "В корзине: " + n + ' шт. · <a href="' + checkoutHref() + '">Оформить заказ</a>'; }
  // панель заказа в окне товара. Обычно: «Заказать в Telegram» (главная, с размером и ценой в тексте) + «Позвонить» (если задан
  // телефон) + «В корзину». После «В корзину»: «Оформить заказ · N шт.» + «Выбрать ещё» (закрывает окно)
  function pvActionsHtml(p) {
    var html = '<p class="pv-bar-price" aria-hidden="true">' + fmt(p._price) + ' <span class="cur">сум</span></p>';
    if (p._out) return html + '<button type="button" class="order off" disabled>Нет в наличии</button>';
    if (pv.added) {
      return html + '<a class="btn pv-go" href="' + checkoutHref() + '">Оформить заказ · ' + cartPieces() + NBSP + "шт.</a>" +
        '<button type="button" class="btn ghost pv-more" data-close>Выбрать ещё</button>';
    }
    var href = contactHref(p, pv.size), tel = phoneHref(), inCart = inCartQty(p);
    if (href || tel) {
      html += '<div class="pv-main">' +
        (href ? '<a class="btn pv-tg" data-tg href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + ICON_TG + "<span>" + esc(contactLabel()) + "</span></a>" : "") +
        (tel ? '<a class="btn ghost pv-call" href="' + esc(tel) + '" aria-label="Позвонить: ' + esc(str(contacts().phone)) + '">' + ICON_PHONE + "<span>Позвонить</span></a>" : "") +
        "</div>";
    }
    html += '<div class="pv-buy">' + qtyHtml(pv.qty, 'data-pvq="1"') + '<button type="button" class="btn ' + (href ? "ghost " : "") + 'add" data-add>В корзину</button></div>' +
      '<p class="pv-incart" id="pvInCart"' + (inCart ? "" : " hidden") + ">" + (inCart ? inCartHtml(inCart) : "") + "</p>";
    return html;
  }
  function renderPvActions(p) {
    var box = $("pvActions");
    if (box) box.innerHTML = pvActionsHtml(p);
    tgSoon();                              // главная кнопка Telegram повторяет главную кнопку окна
  }
  function pickSize(v) {
    var was = pv.size;
    pv.size = v;
    tgSoon();                              // размер выбран — у кнопки Telegram появляется «Заказать · цена»
    els.pvInfo.querySelectorAll(".sz").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-sz") === v ? "true" : "false"); });
    var need = $("pvNeed"), list = $("pvSizes");
    if (need) need.textContent = "";
    if (list) list.classList.remove("need");
    if (!pv.cur) return;
    if (pv.added && v !== was) { pv.added = false; renderPvActions(pv.cur); }   // другой размер — снова «Заказать» / «В корзину»
    else {
      var tg = els.pvInfo.querySelector("[data-tg]");
      if (tg) tg.href = contactHref(pv.cur, v);
    }
  }
  function sizeMissing(p) { return p._sizes.length > 0 && !pv.size; }
  // размер нужен, а не выбран: «Выберите размер», рамки подсвечены, список вздрагивает и прокручивается в середину экрана
  function needSize() {
    var need = $("pvNeed"), list = $("pvSizes");
    if (need) need.textContent = "Выберите размер";
    if (!list) return;
    list.classList.add("need");
    list.classList.remove("shake"); void list.offsetWidth; list.classList.add("shake");
    var first = list.querySelector(".sz");
    if (first) first.focus({ preventScroll: true });
    list.scrollIntoView({ block: "center", behavior: MO ? "smooth" : "auto" });
  }
  // «Заказать в Telegram»: без размера не уходим; с размером — ссылка с актуальным текстом
  function onTgClick(e, a) {
    var p = pv.cur;
    if (!p) return;
    if (sizeMissing(p)) { e.preventDefault(); needSize(); return; }
    a.href = contactHref(p, pv.size);
  }
  function refreshPvQty() {
    tgSoon();                              // «Заказать · цена» — за выбранное количество
    var box = els.pvInfo.querySelector(".pv-buy .qty");
    if (!box) return;
    var had = box.contains(document.activeElement) ? document.activeElement.getAttribute("data-q") : null;
    box.outerHTML = qtyHtml(pv.qty, 'data-pvq="1"');
    if (had) {
      var b = els.pvInfo.querySelector('.pv-buy [data-q="' + had + '"]');
      if (b && b.disabled) b = els.pvInfo.querySelector('.pv-buy [data-q="' + (-had) + '"]');
      if (b) b.focus({ preventScroll: true });
    }
  }
  function addFromSheet() {
    var p = pv.cur;
    if (!p || p._out) return;
    if (sizeMissing(p)) { needSize(); return; }
    var from = MO ? flyFrom() : null;      // откуда полетит снимок — до перерисовки панели (кнопка исчезнет)
    if (!addToCart(p, pv.size, pv.qty, !!from)) return;
    pv.added = true;
    pv.qty = 1;                            // следующая вещь — снова по одной
    renderPvActions(p);
    if (from && !flyToCart(p, from, function () { updateCartBadge(true); })) updateCartBadge(true);
    var go = els.pvInfo.querySelector(".pv-go");
    if (go) go.focus({ preventScroll: true });
    toast("Добавлено в корзину: {code}", p._brand + (pv.size ? ", " + pv.size : ""));
  }

  // «В корзину»: снимок вещи (фото галереи, если оно на экране, иначе кнопка) летит дугой к значку корзины в шапке;
  // если значок закрыт окном товара (телефон) — к кнопке «Оформить заказ» в окне. Долетел — значок подпрыгивает.
  // Внешний слой едет по горизонтали, внутренний — по вертикали с «замахом» (своя кривая): вместе — дуга
  function flyFrom() {
    var slide = els.pvTrack.children[pv.idx], img = slide && slide.querySelector("img");
    if (img && inView(img)) {
      var r = img.getBoundingClientRect(), s = Math.min(r.width, r.height) * 0.5;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, s: Math.max(1, Math.min(2.4, s / 64)) };
    }
    var b = els.pvInfo.querySelector("[data-add]");
    if (!b || !inView(b)) return null;
    var q = b.getBoundingClientRect();
    return { x: q.left + q.width / 2, y: q.top + q.height / 2, s: 0.8 };
  }
  function flyToCart(p, from, done) {
    var src = goodImgs(p)[0], cart = $("cartBtn"), to = null;
    if (!src || !MO || document.hidden || typeof document.body.animate !== "function") return false;
    var cr = cart.getBoundingClientRect();
    if (cr.width && cr.bottom > 0) {
      var hit = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
      if (!hit || !els.pvBox.contains(hit)) to = cr;
    }
    if (!to) { var go = els.pvInfo.querySelector(".pv-go"); if (go && inView(go)) to = go.getBoundingClientRect(); }
    if (!to) return false;
    var tx = to.left + to.width / 2, ty = to.top + to.height / 2, dur = 760, fin = false;
    var outer = document.createElement("div");
    outer.className = "fly";
    outer.setAttribute("aria-hidden", "true");
    outer.innerHTML = '<span class="fly-y"><img alt="" src="' + esc(cardSrc(src)) + '" decoding="async" referrerpolicy="no-referrer"></span>';
    document.body.appendChild(outer);
    var inner = outer.firstChild;
    var end = function () {
      if (fin) return;
      fin = true;
      outer.remove();
      done();
    };
    outer.animate([{ transform: "translate3d(" + (from.x - 32) + "px,0,0)" }, { transform: "translate3d(" + (tx - 32) + "px,0,0)" }],
      { duration: dur, easing: "cubic-bezier(.3, 0, .25, 1)", fill: "forwards" });
    inner.animate([{ transform: "translate3d(0," + (from.y - 32) + "px,0) scale(" + from.s + ")" }, { transform: "translate3d(0," + (ty - 32) + "px,0) scale(.3)" }],
      { duration: dur, easing: "cubic-bezier(.6, -0.3, .74, .05)", fill: "forwards" });
    var fade = inner.firstChild.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0.2 }], { duration: dur, fill: "forwards" });
    fade.onfinish = end;
    setTimeout(end, dur + 400);            // кадры не идут (фоновая вкладка) — не оставлять снимок на экране
    return true;
  }

  function pvSlidesHtml(p, imgs, from) {
    var alt = esc(p._title);
    return imgs.map(function (src, i) {
      if (i < (from || 0)) return "";
      return '<div class="pv-slide" role="group" aria-roledescription="фото" aria-label="' + (i + 1) + " из " + imgs.length + '">' +
        "<img " + imgAttrs(src, cardSrc(src)) + ' alt="' + (i === 0 ? alt : alt + ", фото " + (i + 1)) + '" decoding="async" referrerpolicy="no-referrer"' +
        (i === 0 ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"') + "></div>";
    }).join("");
  }

  function pvThumbsHtml(imgs) {
    return imgs.map(function (src, i) {
      return '<button type="button" class="pv-thumb" data-n="' + i + '" aria-label="Фото ' + (i + 1) + " из " + imgs.length + '"' +
        (i === 0 ? ' aria-current="true"' : "") + "><img " + imgAttrs(src, thumbSrc(src)) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></button>';
    }).join("");
  }

  function accHtml(icon, title, text, link) {
    if (!str(text)) return "";
    return "<details><summary>" + TRUST_ICONS[icon].replace(/width="32" height="32"/, 'width="20" height="20"') + "<span>" + esc(title) + "</span></summary>" +
      '<div class="acc-body">' + richText(text) + '<p><a href="#/' + link + '">Подробнее</a></p></div></details>';
  }

  function pvInfoHtml(p) {
    var d = discShown(p._disc);
    var price = fmt(p._price) + ' <span class="cur">сум</span>';
    var html = pvBrandHtml(p) +
      '<h2 class="pv-title" id="pvTitle">' + esc(p._title) + "</h2>" +
      '<div class="pv-pricebox"><p class="pv-price">' + price + "</p>" +
      (d > 0 && !p._out ? '<span class="pv-disc"><span class="sr">Скидка </span>−' + d + "%</span>" : "") + "</div>";
    // сразу под ценой — три коротких факта: оригинал, предоплата 50%, до 10 дней (content.json → trust_short)
    if (p._out) html += '<p class="pv-soldout">Нет в наличии — этот товар уже распродан</p>';
    else html += trustShortHtml();
    var sl = sizeList(p), pick = !p._out && p._sizes.length > 0;
    if (sl.length) {
      // размеры — ровно как у магазина; система (IT/EU/INT…) — только если она есть в данных. Никаких таблиц соответствия
      html += '<section class="pv-sec"><div class="pv-sec-head"><h3>Размеры' + (p._sizeSys ? " <small>(" + esc(p._sizeSys) + ")</small>" : "") + "</h3></div>" +
        '<ul class="pv-sizes" id="pvSizes" role="group" aria-label="' + esc((pick ? "Выберите размер. " : "") + sizesLabel(p)) + '">' +
        sl.map(function (x) {
          if (x.out || !pick) return sizeLi(x, p);
          return '<li class="pick' + (sizeHit(p, x.s) ? " hit" : "") + '"><button type="button" class="sz" data-sz="' + esc(x.s) + '" aria-pressed="' +
            (pv.size === x.s ? "true" : "false") + '">' + esc(x.s) + "</button></li>";
        }).join("") + '</ul><p class="pv-need" id="pvNeed" role="alert"></p>' +
        (wantsSizeHelp(p) ? sizeHelpHtml(p) : "") + "</section>";
    }
    // заказ: размер (если есть) → «Заказать в Telegram» одним тапом; «В корзину» — для нескольких вещей
    html += '<div class="pv-actions" id="pvActions">' + pvActionsHtml(p) + "</div>";
    html += '<div class="pv-tools">' + codeBtnHtml(p) +
      '<button type="button" class="pv-share" data-share>' + ICON_SHARE + "<span>Поделиться</span></button></div>";
    html += '<div id="pvAbout">' + pvAboutHtml(p) + "</div>";
    var payDel = [firstPara(C("delivery")), firstPara(C("payment"))].filter(Boolean).join("\n\n");
    var acc = accHtml("delivery", "Доставка и оплата", payDel, "delivery") +
      accHtml("authenticity", "Гарантия оригинальности", C("authenticity"), "about");
    if (acc) html += '<div class="pv-acc">' + acc + "</div>";
    if (ADMX) html += '<div id="pvAdm">' + ADMX.card(p) + "</div>";
    html += '<div class="pv-recs" id="pvRecs"></div>';
    return html;
  }
  // «О товаре»: цвет и пол есть в индексе сразу; состав, пункты и описание — из подробностей (пока грузятся — заглушка)
  function pvAboutHtml(p) {
    var props = [];
    if (p._color) props.push(["Цвет", p._color]);
    if (p._compo) props.push(["Состав", p._compo]);
    if (ORIGIN[p._origin]) props.push(["Откуда", ORIGIN[p._origin]]);
    if (GENDERS[p._gender]) props.push(["Для кого", GENDERS[p._gender]]);
    var about = "";
    if (props.length) about += '<dl class="pv-props">' + props.map(function (r) { return "<dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>";
    if (!p._full) return '<section class="pv-sec" aria-busy="true"><h3>О товаре</h3>' + about + '<div class="pv-ld" aria-hidden="true"><i></i><i></i><i></i></div></section>';
    if (p._details.length) about += '<ul class="pv-details">' + p._details.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>";
    if (p._desc) about += '<p class="pv-desc">' + esc(p._desc) + "</p>";
    return about ? '<section class="pv-sec"><h3>О товаре</h3>' + about + "</section>" : "";
  }
  // подробности пришли — дописать «О товаре» и галерею (все фото), не трогая выбранный размер и прокрутку
  function pvDetailArrived(p) {
    if (pv.cur !== p) return;
    var box = $("pvAbout");
    if (box) box.innerHTML = pvAboutHtml(p);
    var imgs = goodImgs(p);
    if (imgs.length === pv.n) return;
    var first = els.pvTrack.firstElementChild, img = first && first.querySelector("img");
    if (pv.n === 1 && img && origSrc(img) === imgs[0]) {
      // первое фото уже на экране — дописываем остальные, не пересоздавая его (без мигания)
      first.setAttribute("aria-label", "1 из " + imgs.length);
      els.pvTrack.insertAdjacentHTML("beforeend", pvSlidesHtml(p, imgs, 1));
      pv.n = imgs.length;
      els.pvThumbs.innerHTML = pvThumbsHtml(imgs);
      els.pvThumbs.hidden = pv.n < 2;
      pvSet(pv.idx);
    } else {
      var idx = pv.idx;
      pvRenderGallery(p);
      if (idx) pvGo(idx, false);
    }
  }

  function pvRenderGallery(p) {
    var imgs = goodImgs(p);
    pv.n = imgs.length;
    els.pvTrack.innerHTML = pvSlidesHtml(p, imgs);
    els.pvThumbs.innerHTML = pv.n > 1 ? pvThumbsHtml(imgs) : "";
    els.pvThumbs.hidden = pv.n < 2;
    els.pvStage.classList.toggle("noimg", !pv.n);
    els.pvStage.setAttribute("data-mono", monogram(p._brand));
    if (!pv.n) exitFull();
    galZoomReset(false);
    pvSet(Math.min(pv.idx, Math.max(pv.n - 1, 0)));
    galPos(pv.idx, false);
  }

  // Окно товара: сначала фото размером с карточку (обычно уже в кэше — видно сразу), затем тихо меняем на полное —
  // только у снимка на экране. Экономия трафика или медленная сеть — полное фото лишь при увеличении и во весь экран.
  function pvSharp(force) {
    var sl = els.pvTrack.children[pv.idx], img = sl && sl.querySelector("img"), o = img && img.getAttribute("data-o");
    if (!o || img._hi) return;
    var net = navigator.connection || {};
    if (!force && (net.saveData || /(^|-)[23]g$/.test(net.effectiveType || ""))) return;
    img._hi = true;
    var hi = new Image();
    hi.referrerPolicy = "no-referrer";
    var swap = function () {
      if (!img.isConnected || img.getAttribute("data-o") !== o) return;
      img.decoding = "sync";                 // уже раскодировано — замена без мигания
      img.removeAttribute("data-o");
      img.src = o;
    };
    hi.onload = function () { if (hi.decode) hi.decode().then(swap, swap); else swap(); };
    hi.src = o;                              // не открылось — остаётся лёгкое фото
  }

  function pvSet(i) {
    pv.idx = i;
    clearTimeout(pv.hiTimer);
    pv.hiTimer = setTimeout(pvSharp, 350);   // после анимации открытия; при быстром листании — только последнее
    var many = pv.n > 1;
    els.pvCounter.hidden = !many;
    els.pvCounter.textContent = many ? (i + 1) + " / " + pv.n : "";
    els.pvPrev.hidden = els.pvNext.hidden = !many;
    els.pvPrev.disabled = i <= 0;
    els.pvNext.disabled = i >= pv.n - 1;
    // точки (во весь экран) — до 12 фото; соседние снимки — грузятся заранее (lazy → eager)
    var dots = "";
    if (many && pv.n <= 12) for (var d = 0; d < pv.n; d++) dots += d === i ? '<i class="on"></i>' : "<i></i>";
    els.pvDots.innerHTML = dots;
    var slides = els.pvTrack.children;
    for (var j = Math.max(0, i - 1); j <= Math.min(pv.n - 1, i + 1); j++) {
      var im = slides[j] && slides[j].querySelector("img");
      if (im && im.loading === "lazy") im.loading = "eager";
    }
    var thumbs = els.pvThumbs.children;
    for (var k = 0; k < thumbs.length; k++) {
      if (k === i) {
        thumbs[k].setAttribute("aria-current", "true");
        var t = thumbs[k], box = els.pvThumbs;
        if (t.offsetLeft < box.scrollLeft || t.offsetLeft + t.offsetWidth > box.scrollLeft + box.clientWidth) {
          box.scrollLeft = t.offsetLeft - (box.clientWidth - t.offsetWidth) / 2;
        }
      } else thumbs[k].removeAttribute("aria-current");
    }
  }

  function pvGo(i, smooth, dur) {
    if (!pv.n) return;
    i = Math.max(0, Math.min(pv.n - 1, i));
    if (i !== pv.idx) galZoomReset(false);
    pvSet(i);
    galPos(i, smooth && MO, dur);
  }

