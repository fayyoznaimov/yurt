  /* ---------- жесты галереи: свайп, щипок, двойной тап, свайп вниз во весь экран ----------
     Только transform (лента — translate3d по X в процентах + сдвиг пальца в px; фото — translate + scale от угла 0 0),
     запись в кадре (rAF), слушатели move — passive, замеры (ширина сцены, размер снимка) — один раз при касании,
     will-change — только на время жеста (.drag / .zm). Пока фото увеличено, горизонтальный жест двигает снимок, а не ленту */
  var gal = { ptrs: new Map(), w: 0, h: 0, axis: "", dx: 0, dy: 0, sx: 0, sy: 0, samples: [], moved: false, raf: 0, write: null,
    z: { s: 1, tx: 0, ty: 0 }, img: null, box: null, pinch: null, pan0: null, tapT: 0, tapX: 0, tapY: 0, tapTimer: 0, endTimer: 0 };
  function galPos(i, smooth, dur) {
    var t = els.pvTrack;
    clearTimeout(gal.endTimer);
    t.classList.toggle("snap", !!smooth);
    if (smooth) t.style.setProperty("--gal-d", Math.round(dur || 380) + "ms");
    t.style.transform = "translate3d(" + (-i * 100) + "%, 0, 0)";
    if (smooth) gal.endTimer = setTimeout(galSettle, (dur || 380) + 60); else galSettle();
    els.pvStage.style.opacity = "";
  }
  function galSettle() { els.pvTrack.classList.remove("snap", "drag"); }
  function galSlideImg() { var sl = els.pvTrack.children[pv.idx]; return sl ? sl.querySelector("img") : null; }
  // замеры снимка в кадре (object-fit: contain): где лежит само изображение внутри слайда — для границ сдвига
  function galMeasure() {
    gal.w = els.pvStage.clientWidth; gal.h = els.pvStage.clientHeight;
    var img = galSlideImg(), W = gal.w, H = gal.h, nw = img && img.naturalWidth, nh = img && img.naturalHeight;
    gal.img = img;
    if (!img || !nw || !nh || !W || !H) { gal.box = null; return; }
    var r = nw / nh, iw, ih;
    if (W / H > r) { ih = H; iw = H * r; } else { iw = W; ih = W / r; }
    gal.box = { ox: (W - iw) / 2, oy: (H - ih) / 2, iw: iw, ih: ih };
  }
  function galClamp(z) {
    var b = gal.box, W = gal.w, H = gal.h;
    if (!b) return z;
    var s = z.s, tx = z.tx, ty = z.ty;
    if (b.iw * s <= W) tx = W / 2 - (b.ox + b.iw / 2) * s; else tx = Math.min(-b.ox * s, Math.max(W - (b.ox + b.iw) * s, tx));
    if (b.ih * s <= H) ty = H / 2 - (b.oy + b.ih / 2) * s; else ty = Math.min(-b.oy * s, Math.max(H - (b.oy + b.ih) * s, ty));
    return { s: s, tx: tx, ty: ty };
  }
  function galApplyZoom(z, anim) {
    var img = gal.img || galSlideImg();
    if (!img) return;
    gal.z = z;
    img.classList.toggle("snap", !!anim);
    img.style.transform = z.s === 1 && !z.tx && !z.ty ? "" : "translate3d(" + z.tx.toFixed(1) + "px, " + z.ty.toFixed(1) + "px, 0) scale(" + z.s.toFixed(3) + ")";
    els.pvTrack.classList.toggle("zoomed", z.s > 1.001);
    if (z.s > 1.001) pvSharp(true);
    if (anim) setTimeout(function () { img.classList.remove("snap", "zm"); }, 340);
  }
  function galZoomReset(anim) {
    if (gal.z.s === 1 && !gal.z.tx && !gal.z.ty) { els.pvTrack.classList.remove("zoomed"); return; }
    galApplyZoom({ s: 1, tx: 0, ty: 0 }, anim && MO);
  }
  // увеличить до s вокруг точки (fx, fy) в координатах слайда — точка под пальцем остаётся на месте
  function galZoomTo(s, fx, fy, anim) {
    var z = gal.z, k = s / z.s;
    galApplyZoom(galClamp({ s: s, tx: fx - (fx - z.tx) * k, ty: fy - (fy - z.ty) * k }), anim);
  }
  function galFrame() {
    gal.raf = 0;
    var w = gal.write;
    gal.write = null;
    if (w) w();
  }
  function galWrite(fn) { gal.write = fn; if (!gal.raf) gal.raf = requestAnimationFrame(galFrame); }
  function galRubber(d, w) { return d * (w ? Math.max(.18, 1 - Math.abs(d) / w) * .6 : .3); }
  function galPt(e) { var r = els.pvStage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function galDown(e) {
    if (!pv.n || (e.pointerType === "mouse" && e.button !== 0)) return;
    var t = els.pvTrack;
    try { t.setPointerCapture(e.pointerId); } catch (x) { /* указатель уже ушёл */ }
    gal.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gal.ptrs.size === 1) {
      galMeasure();                                    // один замер на жест (не в move)
      gal.axis = ""; gal.dx = gal.dy = 0; gal.sx = e.clientX; gal.sy = e.clientY; gal.samples = [[performance.now(), e.clientX, e.clientY]];
      gal.moved = false; gal.pinch = null; gal.pan0 = { tx: gal.z.tx, ty: gal.z.ty };
      gal.type = e.pointerType;
      clearTimeout(gal.endTimer);
      t.classList.remove("snap"); t.classList.add("drag");
      if (gal.img) { gal.img.classList.remove("snap"); if (gal.z.s > 1) gal.img.classList.add("zm"); }
    } else if (gal.ptrs.size === 2) {
      var pts = Array.from(gal.ptrs.values()), a = galPt({ clientX: pts[0].x, clientY: pts[0].y }), b = galPt({ clientX: pts[1].x, clientY: pts[1].y });
      gal.pinch = { d0: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)), s0: gal.z.s, tx0: gal.z.tx, ty0: gal.z.ty, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      gal.axis = "pinch"; gal.moved = true;
      clearTimeout(gal.tapTimer); gal.tapT = 0;
      if (gal.img) gal.img.classList.add("zm");
      galWrite(function () { els.pvTrack.style.transform = "translate3d(" + (-pv.idx * 100) + "%, 0, 0)"; });
    }
  }
  function galMove(e) {
    var pt = gal.ptrs.get(e.pointerId);
    if (!pt) return;
    pt.x = e.clientX; pt.y = e.clientY;
    if (gal.pinch && gal.ptrs.size >= 2) {
      var pts = Array.from(gal.ptrs.values()), a = galPt({ clientX: pts[0].x, clientY: pts[0].y }), b = galPt({ clientX: pts[1].x, clientY: pts[1].y });
      var P = gal.pinch, d = Math.hypot(b.x - a.x, b.y - a.y), s = Math.min(3.4, Math.max(.75, P.s0 * d / P.d0)), k = s / P.s0;
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      var z = { s: s, tx: mx - (P.cx - P.tx0) * k, ty: my - (P.cy - P.ty0) * k };
      galWrite(function () { galApplyZoom(z, false); });
      return;
    }
    if (gal.ptrs.size !== 1) return;
    var dx = e.clientX - gal.sx, dy = e.clientY - gal.sy;
    gal.dx = dx; gal.dy = dy;
    var smp = gal.samples; smp.push([performance.now(), e.clientX, e.clientY]); if (smp.length > 6) smp.shift();
    if (gal.z.s > 1.001) {                              // увеличено: палец двигает снимок (резинка за границей)
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) gal.moved = true;
      var raw = { s: gal.z.s, tx: gal.pan0.tx + dx, ty: gal.pan0.ty + dy }, c = galClamp(raw);
      var z2 = { s: raw.s, tx: c.tx + (raw.tx - c.tx) * .35, ty: c.ty + (raw.ty - c.ty) * .35 };
      galWrite(function () { galApplyZoom(z2, false); });
      return;
    }
    if (!gal.axis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      gal.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      gal.moved = true;
      clearTimeout(gal.tapTimer);
    }
    var full = els.pvStage.classList.contains("full");
    if (gal.axis === "x") {
      var edge = (pv.idx === 0 && dx > 0) || (pv.idx === pv.n - 1 && dx < 0), sh = edge ? galRubber(dx, gal.w) : dx;
      galWrite(function () { els.pvTrack.style.transform = "translate3d(calc(" + (-pv.idx * 100) + "% + " + sh.toFixed(1) + "px), 0, 0)"; });
    } else if (full) {                                  // во весь экран: тянем вниз — закрыть
      var sy = dy > 0 ? dy : dy * .2, op = Math.max(.25, 1 - Math.max(0, dy) / 520);
      galWrite(function () {
        els.pvTrack.style.transform = "translate3d(" + (-pv.idx * 100) + "%, " + sy.toFixed(1) + "px, 0)";
        els.pvStage.style.opacity = op.toFixed(3);
      });
    }
  }
  function galUp(e) {
    if (!gal.ptrs.has(e.pointerId)) return;
    gal.ptrs.delete(e.pointerId);
    try { els.pvTrack.releasePointerCapture(e.pointerId); } catch (x) { /* уже отпущен */ }
    var now = performance.now();
    if (gal.pinch) {
      if (gal.ptrs.size >= 1) {                         // один палец остался — дальше это сдвиг увеличенного снимка
        var rest = gal.ptrs.values().next().value;
        gal.sx = rest.x; gal.sy = rest.y; gal.pan0 = { tx: gal.z.tx, ty: gal.z.ty }; gal.pinch = null; gal.axis = "pan";
        if (gal.z.s < 1.05) galZoomReset(true); else galApplyZoom(galClamp(gal.z), true);
        return;
      }
      gal.pinch = null;
    }
    if (gal.ptrs.size) return;
    var full = els.pvStage.classList.contains("full"), t = els.pvTrack;
    if (gal.z.s > 1.001 || gal.axis === "pan" || gal.axis === "pinch") {
      if (gal.z.s < 1.05) galZoomReset(true); else galApplyZoom(galClamp(gal.z), true);
      t.classList.remove("drag");
      if (e.type === "pointerup" && !gal.moved) galTap(e, now);
      return;
    }
    if (gal.axis === "x") {
      var smp = gal.samples, a = smp[0], b = smp[smp.length - 1], dt = Math.max(1, b[0] - a[0]), v = (b[1] - a[1]) / dt;
      var target = pv.idx, w = gal.w || 1;
      if (gal.dx < -w * .22 || v < -.45) target++; else if (gal.dx > w * .22 || v > .45) target--;
      target = Math.max(0, Math.min(pv.n - 1, target));
      var left = Math.abs((target - pv.idx) * w - gal.dx), dur = Math.max(200, Math.min(440, left / Math.max(Math.abs(v), .9)));
      pvGo(target, true, dur);
      return;
    }
    if (gal.axis === "y" && full) {
      var sm = gal.samples, a2 = sm[0], b2 = sm[sm.length - 1], vy = (b2[2] - a2[2]) / Math.max(1, b2[0] - a2[0]);
      if (gal.dy > 90 || vy > .55) {
        t.classList.add("snap"); t.style.setProperty("--gal-d", "220ms");
        t.style.transform = "translate3d(" + (-pv.idx * 100) + "%, " + Math.round(gal.h || 600) + "px, 0)";
        els.pvStage.classList.add("leave"); els.pvStage.style.opacity = "0";
        gal.endTimer = setTimeout(function () { els.pvStage.classList.remove("leave"); requestUnfull(); }, 200);
        return;
      }
      galPos(pv.idx, true, 300);
      return;
    }
    t.classList.remove("drag");
    if (gal.axis === "y" || e.type !== "pointerup" || gal.moved) { galPos(pv.idx, false); return; }
    galTap(e, now);
  }
  // тап: второй за 320 мс рядом — двойной (2× вокруг точки / сброс); одиночный — во весь экран (палец — с паузой на
  // ожидание второго, мышь — сразу)
  function galTap(e, now) {
    var pt = galPt(e);
    if (gal.tapT && now - gal.tapT < 320 && Math.hypot(pt.x - gal.tapX, pt.y - gal.tapY) < 28) {
      clearTimeout(gal.tapTimer); gal.tapT = 0;
      if (gal.z.s > 1.001) galZoomReset(true);
      else { gal.img = galSlideImg(); if (gal.img) gal.img.classList.add("zm"); galZoomTo(2, pt.x, pt.y, MO); }
      return;
    }
    gal.tapT = now; gal.tapX = pt.x; gal.tapY = pt.y;
    var act = function () { if (!els.pvStage.classList.contains("full")) enterFull(); };
    clearTimeout(gal.tapTimer);
    if (e.pointerType === "mouse") act();                  // мышь: сразу (второй клик за 320 мс всё равно засчитается двойным)
    else gal.tapTimer = setTimeout(function () { gal.tapT = 0; act(); }, 300);
  }
  function galBind() {
    var t = els.pvTrack;
    t.addEventListener("pointerdown", galDown);
    t.addEventListener("pointermove", galMove, { passive: true });
    t.addEventListener("pointerup", galUp);
    t.addEventListener("pointercancel", galUp);
    t.addEventListener("lostpointercapture", function (e) { if (gal.ptrs.has(e.pointerId)) galUp({ pointerId: e.pointerId, type: "pointercancel", clientX: 0, clientY: 0, pointerType: "" }); });
    t.addEventListener("dragstart", function (e) { e.preventDefault(); });
  }

  function pvOnImgError(e) {
    var img = e.target;
    if (img.tagName !== "IMG" || !pv.cur || tryOrig(img)) return;
    var src = img.getAttribute("src"), p = pv.cur;
    markBad(p, src);
    var slide = img.closest(".pv-slide");
    var removedBefore = slide ? Array.prototype.indexOf.call(els.pvTrack.children, slide) < pv.idx : false;
    if (removedBefore) pv.idx--;
    pvRenderGallery(p);
  }

  function toggleFull(on) {
    if (on && !pv.n) return;
    if (els.pvStage.classList.contains("full") === !!on) return;
    clearTimeout(pv.fsTimer);
    galZoomReset(false);
    els.pvStage.classList.toggle("full", on);
    els.pvStage.classList.remove("leave");
    els.pvStage.style.opacity = "";
    if (!on) pv.fsHist = false;
    galPos(pv.idx, false);
    tgSoon();
    (on ? els.pvUnfull : els.pvClose).focus({ preventScroll: true });
  }
  function exitFull() { if (els.pvStage.classList.contains("full")) toggleFull(false); }
  // во весь экран — своя запись в истории (state.fs поверх записи товара): «Назад» браузера / Telegram закрывает
  // сначала просмотр; крестик и свайп вниз — тоже через history.back() (запись не остаётся), с запасным таймером
  function enterFull() {
    if (!pv.cur || !pv.n || els.pvStage.classList.contains("full")) return;
    toggleFull(true);
    pvSharp(true);
    try { history.pushState({ pv: pv.cur._code, d: pv.depth + 1, fs: 1 }, "", location.href); pv.depth++; pv.fsHist = true; }
    catch (e) { pv.fsHist = false; }
  }
  function requestUnfull() {
    if (!els.pvStage.classList.contains("full")) return;
    var st = history.state;
    if (pv.fsHist && st && st.fs) {
      clearTimeout(pv.fsTimer);
      pv.fsTimer = setTimeout(function () { if (els.pvStage.classList.contains("full")) toggleFull(false); }, 450);
      history.back();
      return;
    }
    toggleFull(false);
  }

  function setInert(on) {
    document.querySelectorAll(".skip, .admin-note, .announce, .site-header, #main, .site-foot").forEach(function (el) {
      if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
    });
  }

  // фото, которое «перелетит» в окно (и обратно при закрытии): карточка, лента, герой — что сейчас на экране
  function mediaFor(p) {
    var cand = [];
    if (curView === "catalog") { var c = els.grid.querySelector('.card[data-i="' + p._i + '"] .media'); if (c) cand.push(c); }
    var code = window.CSS && CSS.escape ? CSS.escape(p._code) : p._code.replace(/[^A-Za-z0-9_-]/g, "");
    Array.prototype.push.apply(cand, document.querySelectorAll('#main [data-pid="' + code + '"]:not(.tile) .media'));
    for (var i = 0; i < cand.length; i++) if (inView(cand[i])) return cand[i];
    return null;
  }
  // первое фото окна успело декодироваться — снимок нового состояния без пустого кадра (не дольше 160 мс)
  function firstSlideReady() {
    var img = els.pvTrack.querySelector("img");
    if (!img || img.complete || !img.decode) return null;
    return Promise.race([img.decode().catch(function () {}), new Promise(function (r) { setTimeout(r, 160); })]);
  }
  function endVT(kind, cleanup) {
    return function () {
      if (cleanup) cleanup();
      var de = document.documentElement;
      if (de.getAttribute("data-vt") === kind) de.removeAttribute("data-vt");
    };
  }

  // fromUrl: окно открывает адрес (прямая ссылка, «Назад/Вперёд») — запись в истории уже есть.
  // src — .media карточки, по которой кликнули: общий элемент для View Transitions (фото карточки → галерея окна)
  function openProduct(p, fromUrl, src) {
    if (!p || pv.cur === p) return;
    if (!pv.cur && src && !inVT && canVT() && inView(src)) {
      var de = document.documentElement;
      src.style.viewTransitionName = "pv-media";
      de.setAttribute("data-vt", "pv");
      els.pv.classList.add("vt-on");
      var vt = document.startViewTransition(function () {
        src.style.viewTransitionName = "";
        openProductNow(p, fromUrl);
        if (pv.n) els.pvStage.style.viewTransitionName = "pv-media";
        return firstSlideReady();
      });
      var done = endVT("pv", function () { els.pvStage.style.viewTransitionName = ""; src.style.viewTransitionName = ""; });
      vt.finished.then(done, done);
      if (vt.ready) vt.ready.catch(function () { /* переход пропущен (вкладка скрыта, перезагрузка) — это не ошибка */ });
      return;
    }
    if (!pv.cur) els.pv.classList.remove("vt-on");
    openProductNow(p, fromUrl);
  }

  function openProductNow(p, fromUrl) {
    if (!p) return;
    var was = pv.cur;
    if (was === p) return;
    if (!was) pv.lastFocus = document.activeElement;
    pv.tok++;                              // отменить ещё не случившееся скрытие от закрытия
    pv.qty = 1;
    pv.added = false;                      // панель заказа — в обычном состоянии («Заказать» / «В корзину»)
    // размер: единственный — выбран сразу; выбранный в фильтре и есть у вещи — тоже
    var mine = p._sizes.filter(function (z) { return sizeHit(p, z); });
    pv.size = p._out ? "" : p._sizes.length === 1 ? p._sizes[0] : mine.length === 1 ? mine[0] : "";
    els.pv.classList.remove("leaving");
    pv.cur = p;
    pv.idx = 0;
    if (evOnce("v:" + p._code)) track({ t: "view", id: p._code });   // воронка: просмотр товара, раз за сессию
    clearTimeout(pv.backTimer);
    clearTimeout(pv.recTimer);
    els.pvInfo.innerHTML = pvInfoHtml(p);
    els.pvInfo.scrollTop = 0;
    els.pvBox.scrollTop = 0;
    var d = discShown(p._disc);
    els.pvBadge.innerHTML = p._out ? '<span class="badge soldout" aria-hidden="true">Нет в наличии</span>'
      : d > 0 ? '<span class="badge" aria-hidden="true">−' + d + "%</span>" : "";
    els.pvStage.classList.toggle("out", !!p._out);
    els.pv.hidden = false;
    document.documentElement.classList.add("pvopen");
    setInert(true);
    pvRenderGallery(p);
    document.title = titled(p._title);
    if (!fromUrl) {
      var depth = (was ? pv.depth : 0) + 1;
      try { history.pushState({ pv: p._code, d: depth }, "", hashFor(p)); pv.depth = depth; } catch (e) { pv.depth = 0; }
    }
    // подробности (описание, все фото) — по корзине id, если их ещё нет; в ?admin=1 — и закрытый блок товара
    if (!p._full) ensureDetail(p).then(function () { pvDetailArrived(p); }, function () {
      if (pv.cur !== p) return;
      var box = $("pvAbout");
      if (box) box.innerHTML = '<section class="pv-sec"><h3>О товаре</h3><p class="pv-desc">Описание не загрузилось — проверьте связь и откройте товар ещё раз.</p></section>';
    });
    if (ADMX) ADMX.forProduct(p);
    // рекомендации — следующим кадром, чтобы окно открылось сразу
    pv.recTimer = setTimeout(function () {
      if (pv.cur !== p) return;
      var box = $("pvRecs");
      if (!box) return;
      box.innerHTML = recsHtml(p);
      initRails(box);
    }, 60);
    els.pvClose.focus({ preventScroll: true });
    // открыли кнопкой «Заказать в Telegram» на карточке, а размер не выбран — сразу «Выберите размер», как у кнопки окна
    if (pickOnOpen === p._code) { pickOnOpen = ""; if (sizeMissing(p)) needSize(); }
    tgSoon();
  }
  var pickOnOpen = "";                     // код товара, у которого при открытии окна подсветить выбор размера

  // «Заказать в Telegram» на карточке вещи с несколькими размерами: Telegram без размера не открываем —
  // открываем окно товара и подсвечиваем выбор размера (размер из фильтра, если он один у вещи, уже выбран)
  function onCardOrder(e, a) {
    var p = productOf(a);
    if (!p || !cardNeedsSize(p)) return false;
    e.preventDefault();
    if (pv.cur === p) { if (sizeMissing(p)) needSize(); return true; }
    pickOnOpen = p._code;
    var card = a.closest(".card");
    openProduct(p, false, card && card.querySelector(".media"));
    return true;
  }

  // состояние меняется сразу, а скрытие окна — в update-колбэке перехода (View Transitions) или после
  // короткой анимации ухода; открытие товара до этого момента отменяет скрытие (pv.tok)
  function closeProduct() {
    if (!pv.cur) return;
    clearTimeout(pv.backTimer);
    clearTimeout(pv.recTimer);
    var p = pv.cur;
    exitFull();
    pv.cur = null;
    pv.depth = 0;
    tgSoon();
    document.title = baseTitle;
    var tok = ++pv.tok;
    var hide = function () {
      if (tok !== pv.tok) return false;
      els.pv.hidden = true;
      els.pv.classList.remove("leaving");
      els.pvTrack.innerHTML = "";
      els.pvThumbs.innerHTML = "";
      els.pvInfo.innerHTML = "";
      document.documentElement.classList.remove("pvopen");
      setInert(false);
      var f = pv.lastFocus;
      if (!f || !document.contains(f) || f === document.body) {
        var card = els.grid.querySelector('.card[data-i="' + p._i + '"] .card-link');
        f = card || $("main");
      }
      if (f && f.focus) f.focus({ preventScroll: true });
      return true;
    };
    if (els.pv.hidden) { hide(); return; }
    if (!inVT && canVT()) {
      var target = null, withImg = pv.n > 0;
      document.documentElement.setAttribute("data-vt", "pv");
      if (withImg) els.pvStage.style.viewTransitionName = "pv-media";
      var vt = document.startViewTransition(function () {
        els.pvStage.style.viewTransitionName = "";
        if (!hide()) return;
        target = withImg ? mediaFor(p) : null;
        if (target) target.style.viewTransitionName = "pv-media";
      });
      var done = endVT("pv", function () { if (target) target.style.viewTransitionName = ""; els.pvStage.style.viewTransitionName = ""; });
      vt.finished.then(done, done);
      if (vt.ready) vt.ready.catch(function () { /* переход пропущен (вкладка скрыта, перезагрузка) — это не ошибка */ });
      return;
    }
    if (MO && !inVT) { els.pv.classList.add("leaving"); setTimeout(hide, 200); return; }
    hide();
  }

  // закрытие кнопкой / Esc / фоном: если карточки открывались кликом — назад на столько шагов, сколько добавили
  function requestClose() {
    if (!pv.cur) return;
    if (pv.depth > 0) {
      history.go(-pv.depth);
      // на случай, если «назад» не сработал (нет записи) — закрываем сами
      pv.backTimer = setTimeout(function () { if (pv.cur) { closeProduct(); writeHash(); } }, 450);
      return;
    }
    closeProduct();
    writeHash();
  }

  function shareUrl(p) {
    var u;
    try { u = new URL(location.href); } catch (e) { return location.href; }
    u.searchParams.delete("admin");
    u.hash = "/?p=" + encodeURIComponent(p._code);
    return u.toString();
  }

  function shareProduct(p) {
    var url = shareUrl(p);
    var copyLink = function () {
      copyText(url).then(function (ok) { toast(ok ? "Ссылка на товар скопирована" : "Ссылка: " + url); });
    };
    if (navigator.share) {
      navigator.share({ title: p._title, text: p._title + " — " + fmt(p._price) + " сум", url: url })
        .catch(function (e) { if (!e || e.name !== "AbortError") copyLink(); });
    } else copyLink();
  }

  // «Код товара XXXXXXX» в окне товара: тап — код в буфере, тост «Скопировано»
  function onCodeClick(codeBtn) {
    var code = codeBtn.getAttribute("data-code");
    copyText(code).then(function (ok) {
      if (!ok) { toast("Код товара: {code}", code); return; }
      toast("Скопировано");
      codeBtn.classList.add("done");
      setTimeout(function () { codeBtn.classList.remove("done"); }, 1600);
    });
  }

  function focusables(root) {
    return Array.prototype.filter.call(
      root.querySelectorAll("button, input, select, textarea, summary, a[href], [tabindex]:not([tabindex='-1'])"),
      function (x) { return !x.disabled && !x.hidden && x.getClientRects().length > 0; });
  }
  function trapTab(e, root) {
    var f = focusables(root);
    if (!f.length) { e.preventDefault(); return; }
    var first = f[0], last = f[f.length - 1];
    if (f.indexOf(document.activeElement) < 0) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function bindProductView() {
    els.pvClose.addEventListener("click", requestClose);
    els.pv.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) { requestClose(); return; }
      var sz = e.target.closest(".sz");
      if (sz) { pickSize(sz.getAttribute("data-sz")); return; }
      var q = e.target.closest("[data-pvq]");
      if (q) { pv.qty = clampQty(pv.qty + (+q.getAttribute("data-q"))); refreshPvQty(); return; }
      if (e.target.closest("[data-add]")) { addFromSheet(); return; }
      var tg = e.target.closest("[data-tg]");
      if (tg) { onTgClick(e, tg); return; }
      var codeBtn = e.target.closest(".code");
      if (codeBtn) { onCodeClick(codeBtn); return; }
      if (e.target.closest("[data-share]")) { shareProduct(pv.cur); return; }
      var th = e.target.closest(".pv-thumb");
      if (th) { pvGo(+th.getAttribute("data-n"), true); return; }
    });
    els.pvPrev.addEventListener("click", function () { pvGo(pv.idx - 1, true); });
    els.pvNext.addEventListener("click", function () { pvGo(pv.idx + 1, true); });
    els.pvUnfull.addEventListener("click", function () { requestUnfull(); });
    els.pvExpand.addEventListener("click", function () { enterFull(); });
    galBind();
    els.pvTrack.addEventListener("error", pvOnImgError, true);
    els.pvThumbs.addEventListener("error", function (e) {
      // миниатюра — уменьшенный вариант; не открылся — исходный адрес, не открылся и он — фото битое
      if (e.target.tagName === "IMG" && pv.cur && e.target.isConnected && !tryOrig(e.target)) { markBad(pv.cur, origSrc(e.target)); pvRenderGallery(pv.cur); }
    }, true);
    els.pv.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (els.pvStage.classList.contains("full")) requestUnfull(); else requestClose();
        return;
      }
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.altKey && !e.ctrlKey && !e.metaKey &&
          !(e.target.closest && e.target.closest(".pv-recs, .pv-info input"))) {
        e.preventDefault();
        pvGo(pv.idx + (e.key === "ArrowRight" ? 1 : -1), true);
        return;
      }
      if (e.key === "Tab") trapTab(e, els.pvStage.classList.contains("full") ? els.pvStage : els.pvBox);
    });
    window.addEventListener("resize", debounce(function () {
      if (pv.cur) els.pvTrack.scrollLeft = pv.idx * els.pvTrack.clientWidth;
    }, 120));
  }

