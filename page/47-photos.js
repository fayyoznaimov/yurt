  /* ---------- картинки: запасные варианты и второе фото ---------- */
  function productOf(el) {
    var mini = el.closest("[data-pid]");
    if (mini) return byId.get(mini.getAttribute("data-pid")) || null;
    var card = el.closest(".card");
    return card ? products[+card.getAttribute("data-i")] : null;
  }

  // битая картинка: запоминаем (галерея её тоже пропустит) и ставим следующую рабочую
  function markBad(p, src) {
    var k = p._imgs.indexOf(src);
    if (k < 0) return;
    p._bad = p._bad || new Set();
    p._bad.add(k);
  }
  function goodImgs(p) {
    var bad = p._bad;
    if (!bad && !DEAD.size) return p._imgs;
    return p._imgs.filter(function (u, i) { return !(bad && bad.has(i)) && !(DEAD.size && DEAD.has(hostOf(u))); });
  }

  /* ---- фото: уменьшенные варианты, приоритет, соединение заранее, «мёртвый» хост ---- */
  // варианты по шаблону адреса (имён хостов в коде нет): миниатюра окна товара 165×210 / 160×240, карточка 480×720;
  // свой хост фото: <base>/p/<токен>.960.webp → .160.webp (миниатюра) / .480.webp (карточка)
  var IMG_W = /\/p\/([a-z2-7]{16})\.960\.webp$/;
  // снимок магазина <дата>/<номер>/<ключ>.jpg: рядом готовые варианты 378 и 610 px (≈12 и 25 КБ вместо ≈700 КБ)
  var IMG_V = /(\/products\/\d{4}\/\d\d\/\d\d\/\d+\/[0-9a-f-]{36})\.(jpe?g|png|webp)$/i;
  function thumbSrc(u) {
    if (IMG_V.test(u)) return u.replace(IMG_V, "$1_size378_quality70.$2");
    if (u.indexOf("/product(") >= 0) return u.replace("/product(", "/productcard(");
    if (IMG_W.test(u)) return u.replace(IMG_W, "/p/$1.160.webp");
    if (u.indexOf("width=464&height=591") >= 0) return u.replace("width=464&height=591", "width=165&height=210");
    if (u.indexOf("/mnresize/1200/1800/") >= 0) return u.replace("/mnresize/1200/1800/", "/mnresize/160/240/");
    return u;
  }
  function cardSrc(u) {
    if (IMG_V.test(u)) return u.replace(IMG_V, "$1_size610_quality70.$2");
    if (IMG_W.test(u)) return u.replace(IMG_W, "/p/$1.480.webp");
    return u.indexOf("/mnresize/1200/1800/") >= 0 ? u.replace("/mnresize/1200/1800/", "/mnresize/480/720/") : u;
  }
  // src (возможно, уменьшенный) + data-o — исходный адрес: он в p._imgs, на него откатываемся при ошибке варианта
  function imgAttrs(orig, src) { return 'src="' + esc(src) + '"' + (src !== orig ? ' data-o="' + esc(orig) + '"' : ""); }
  function origSrc(img) { return img.getAttribute("data-o") || img.getAttribute("src"); }
  // уменьшенный вариант не открылся — один раз пробуем исходный адрес (true — откатились, больше ничего не делать)
  function tryOrig(img) {
    var o = img.getAttribute("data-o");
    if (!o || o === img.getAttribute("src")) return false;
    img.removeAttribute("data-o");
    img.src = o;
    return true;
  }
  function hostOf(u) { var m = /^(?:https?:)?\/\/([^\/?#:]+)/i.exec(u || ""); return m ? m[1].toLowerCase() : ""; }
  // ошибки фото по хостам за сессию: 20 подряд с одного хоста — его фото больше не просим, сразу монограмма
  var IMG_ERR = new Map(), DEAD = new Set(), DEAD_KEY = "shop.deadImg.v1", PRECONNECTED = new Set();
  try { (sessionStorage.getItem(DEAD_KEY) || "").split(" ").forEach(function (h) { if (h) DEAD.add(h); }); } catch (e) { /* нет sessionStorage */ }
  function imgFailed(u) {
    var h = hostOf(u);
    if (!h || DEAD.has(h) || navigator.onLine === false) return;     // без сети ошибки — не вина хоста
    var n = (IMG_ERR.get(h) || 0) + 1;
    IMG_ERR.set(h, n);
    if (n >= 20) killHost(h);
  }
  function imgLoaded(u) { var h = hostOf(u); if (h && IMG_ERR.get(h)) IMG_ERR.set(h, 0); }
  function killHost(h) {
    DEAD.add(h);
    try { sessionStorage.setItem(DEAD_KEY, Array.from(DEAD).join(" ")); } catch (e) { /* нет sessionStorage */ }
    document.querySelectorAll(".media img").forEach(function (img) {
      if (hostOf(origSrc(img)) !== h && hostOf(img.getAttribute("src")) !== h) return;
      var media = img.closest(".media"), p = productOf(img), good = p ? goodImgs(p) : EMPTY;
      if (good.length && !img.classList.contains("alt") && !img.classList.contains("b")) { img.removeAttribute("data-o"); img.src = cardSrc(good[0]); return; }
      img.remove();
      if (media && !media.querySelector("img:not(.alt):not(.b)")) {
        media.querySelectorAll("img").forEach(function (x) { x.remove(); });
        var pc = media.querySelector(".pcount");
        if (pc) pc.remove();
        media.classList.remove("ld");
        media.classList.add("noimg");
      }
    });
    if (pv.cur) pvRenderGallery(pv.cur);
  }
  // соединение с хостами фото заранее (preconnect + dns-prefetch) — из данных, после прихода манифеста и частей
  function preconnect(urls) {
    (urls || EMPTY).forEach(function (u) {
      var m = /^(https?:)?\/\/([^\/?#]+)/i.exec(u || "");
      if (!m) return;
      var origin = (m[1] || location.protocol) + "//" + m[2];
      if (PRECONNECTED.has(origin) || PRECONNECTED.size >= 6 || DEAD.has(m[2].toLowerCase().replace(/:\d+$/, ""))) return;
      PRECONNECTED.add(origin);
      ["preconnect", "dns-prefetch"].forEach(function (rel) {
        var l = document.createElement("link");
        l.rel = rel;
        l.href = origin;
        document.head.appendChild(l);
      });
    });
  }
  // карточки, уже нарисованные на скрытой главной: при входе в каталог первые — сразу и в первую очередь
  function boostCards() {
    var imgs = els.grid.querySelectorAll(".card .media img.ph"), n = eagerN();
    for (var i = 0; i < imgs.length && i < n; i++) {
      if (imgs[i].getAttribute("fetchpriority") === "high") continue;
      imgs[i].setAttribute("fetchpriority", "high");
      imgs[i].setAttribute("loading", "eager");
    }
  }

  function onImgError(e) {
    var img = e.target;
    if (img.tagName !== "IMG" || !img.isConnected) return;
    if (tryOrig(img)) return;
    var media = img.closest(".media"), p = productOf(img);
    if (!media || !p) return;
    markBad(p, origSrc(img));
    if (img.classList.contains("alt")) { img.remove(); return; }
    var good = goodImgs(p);
    var altImg = media.querySelector(".alt");
    var pc = media.querySelector(".pcount");
    if (pc) { if (good.length > 1) pc.lastChild.textContent = good.length; else pc.remove(); }
    if (good.length) {
      if (altImg && (altImg.getAttribute("data-src") || altImg.getAttribute("src")) === good[0]) altImg.remove();
      setImg(img, good[0]);
    } else {
      img.remove();
      if (altImg) altImg.remove();
      media.classList.remove("ld");
      media.classList.add("noimg");
    }
  }

  // следующее рабочее фото — в размере карточки (с откатом на исходный адрес, см. tryOrig)
  function setImg(img, orig) {
    var src = cardSrc(orig);
    if (src !== orig) img.setAttribute("data-o", orig); else img.removeAttribute("data-o");
    img.src = src;
  }

  function onImgLoad(e) {
    if (e.target.classList && e.target.classList.contains("alt")) e.target.classList.add("ready");
  }

  var canHover = window.matchMedia("(hover: hover)").matches;
  // наведение на карточку: второе фото (если подробностей ещё нет — сначала они, там все фото) и подробности заранее
  function warmSecond(e) {
    var card = e.target.closest && e.target.closest(".card");
    if (!card) return;
    var p = productOf(card);
    if (p && !p._full) {
      ensureDetail(p).then(function () {
        if (!canHover || !card.isConnected || card.querySelector(".alt")) return;
        var media = card.querySelector(".media"), imgs = goodImgs(p);
        if (!media || !imgs[1] || !media.querySelector(".ph")) return;
        media.insertAdjacentHTML("beforeend", '<img class="alt" src="' + esc(cardSrc(imgs[1])) + '" alt="" aria-hidden="true" decoding="async" referrerpolicy="no-referrer">');
      }, function () { /* без второго фото */ });
      return;
    }
    if (!canHover) return;
    var altImg = card.querySelector(".alt[data-src]");
    if (altImg) { altImg.src = altImg.getAttribute("data-src"); altImg.removeAttribute("data-src"); }
  }

