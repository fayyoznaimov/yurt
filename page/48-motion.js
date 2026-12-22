  /* ---------- движение: появление при прокрутке, герой, View Transitions ---------- */
  var MO = !(window.__YL ? window.__YL.rm : window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var inVT = false;            // идёт update-колбэк перехода: вложенные переходы не запускаем
  function canVT() { return MO && typeof document.startViewTransition === "function" && !PL.busy() && !document.hidden; }
  function inView(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
  }
  // элементы .rv проявляются, когда въезжают в экран; пачка, пришедшая разом, — с задержкой лесенкой.
  // После появления наблюдение снимается — на 22 тыс. товаров наблюдаются только показанные карточки.
  var revealGate = PL.mode === "full" && MO, revealOpen = !revealGate;
  var revealIO = MO && "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    var ins = entries.filter(function (e) { return e.isIntersecting; });
    ins.sort(function (a, b) { return a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left; });
    ins.forEach(function (e, k) {
      e.target.style.setProperty("--rv-d", Math.min(k, 7) * 55 + "ms");
      e.target.classList.add("in");
      revealIO.unobserve(e.target);
      if (e.target.getAttribute("data-motion") === "tick") tickPrices(e.target);
    });
  }, { rootMargin: "0px 0px -4% 0px" }) : null;
  // бесконечное покачивание карточек «Кашемира» (float) — на паузе, пока блок за экраном (.off)
  var swayIO = revealIO ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { e.target.classList.toggle("off", !e.isIntersecting); });
  }, { rootMargin: "80px 0px" }) : null;
  function armReveal(nodes) {
    if (!revealOpen) return;                // заставка ещё закрывает страницу — включим всё разом после неё
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!revealIO) { el.classList.add("in"); continue; }
      if (el._rv) continue;
      el._rv = true;
      revealIO.observe(el);
      if (swayIO && el.getAttribute("data-motion") === "float") swayIO.observe(el);
    }
  }

  // герой: заголовок по строкам (слова одной строки — с общей задержкой), затем текст, кнопки, фото
  var heroPlayed = false;
  function heroPrep() {
    var h = $("heroTitle"), txt = C("hero_title");
    if (!h) return;                                   // вход «Италия / Турция» вместо героя: заголовка нет
    if (!MO || heroPlayed) { h.textContent = txt; return; }
    h.innerHTML = txt.split(/\s+/).filter(Boolean).map(function (w) { return '<span class="w"><span>' + esc(w) + "</span></span>"; }).join(" ");
  }
  function heroPlay() {
    var hero = $("hero");
    if (heroPlayed || !hero) return;
    if (!MO) { hero.classList.remove("pre"); heroPlayed = true; return; }
    if (curView !== "home" || PL.busy() && !document.documentElement.classList.contains("revealed")) return;
    heroPlayed = true;
    var top = null, ln = -1;
    document.querySelectorAll("#heroTitle .w").forEach(function (w) {
      var t = w.offsetTop;
      if (top === null || t > top + 4) { ln++; top = t; }
      w.style.setProperty("--ln", ln);
    });
    hero.classList.add("play");
    hero.classList.remove("pre");
    heroCount(320);
  }
  // цифры героя («55 112 вещей», «24 бренда», «до 80%») считаются от нуля вместе с появлением строки.
  // Ширина каждой цифры заранее — по итоговому значению (соседи не сдвигаются); итог ставится и таймером —
  // в фоновой вкладке (кадры не идут) цифры не останутся на нуле
  var heroCounted = false;
  function heroCount(delay) {
    var bs = document.querySelectorAll("#heroStats b[data-n]");
    if (heroCounted || !bs.length || !MO || !heroPlayed) return;
    heroCounted = true;
    if (document.hidden) return;                      // вкладка в фоне — сразу итоговые цифры (они уже в разметке)
    var dur = 1300, items = Array.prototype.map.call(bs, function (b) {
      var o = { b: b, n: +b.getAttribute("data-n"), pre: b.getAttribute("data-pre") || "", suf: b.getAttribute("data-suf") || "" };
      b.style.minWidth = b.getBoundingClientRect().width + "px";
      b.textContent = o.pre + "0" + o.suf;
      return o;
    });
    var put = function (k) { items.forEach(function (o) { o.b.textContent = o.pre + fmt(Math.round(o.n * k)) + o.suf; }); };
    var t0 = 0, end = setTimeout(function () { put(1); t0 = -1; }, delay + dur + 400);
    setTimeout(function () {
      requestAnimationFrame(function tick(now) {
        if (t0 < 0) return;
        if (!t0) t0 = now;
        var k = Math.min(1, (now - t0) / dur);
        put(1 - Math.pow(1 - k, 4));                      // как --ease-out: быстро в начале, мягко в конце
        if (k < 1) requestAnimationFrame(tick); else clearTimeout(end);
      });
    }, delay);
  }
  // параллакс фото героя: пока герой на экране — слушаем прокрутку, раз в кадр ставим --hp (0..1)
  var heroRaf = 0;
  function heroScrollFrame() {
    heroRaf = 0;
    var h = $("hero"), r = h.getBoundingClientRect(), k = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height)));
    if (k === heroK) return;
    heroK = k;
    // вход: коллажи отстают от прокрутки (translate) и чуть наклоняются от зрителя (rotateX в перспективе)
    h.querySelectorAll(".ent-kb").forEach(function (m) {
      m.style.translate = "0 " + (k * 12).toFixed(2) + "%";
      m.style.transform = k > 0.002 ? "perspective(1400px) rotateX(" + (k * 6).toFixed(2) + "deg)" : "";
    });
  }
  var heroK = 0;
  function heroScroll() { if (!heroRaf) heroRaf = requestAnimationFrame(heroScrollFrame); }
  // «магнит» главных кнопок (.btn.mag) — только мышь: кнопка смещается к курсору (до 6×4 px), уходит курсор —
  // мягко возвращается. Центр кнопки запоминается при входе (смещение не влияет на расчёт)
  function bindMagnet() {
    if (!MO || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    var cur = null, raf = 0, mx = 0, my = 0;
    var release = function () {
      if (!cur) return;
      cur.classList.remove("pull");
      cur.style.translate = "";
      cur = null;
    };
    var frame = function () {
      raf = 0;
      if (!cur) return;
      var r = cur._mr, dx = (mx - r.cx) / r.w, dy = (my - r.cy) / r.h;
      cur.style.translate = (Math.max(-1, Math.min(1, dx * 2)) * 6).toFixed(1) + "px " + (Math.max(-1, Math.min(1, dy * 2)) * 4).toFixed(1) + "px";
    };
    document.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var b = e.target.closest ? e.target.closest(".btn.mag") : null;
      if (b !== cur) {
        release();
        if (!b) return;
        var r = b.getBoundingClientRect();
        b._mr = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
        b.classList.add("pull");
        cur = b;
      }
      mx = e.clientX; my = e.clientY;
      if (!raf) raf = requestAnimationFrame(frame);
    }, { passive: true });
    window.addEventListener("scroll", release, { passive: true });
    document.addEventListener("pointerleave", release);
  }
  // второе фото в плитках героя (медленная смена ракурса) — только после показа и в простое
  function heroSecond() {
    if (!MO) return;
    setTimeout(function () {
      idle(function () {
        document.querySelectorAll("#heroArt img.b[data-src]").forEach(function (img) {
          img.src = img.getAttribute("data-src");
          img.removeAttribute("data-src");
        });
      });
    }, 1800);
  }

  PL.onReveal(function () {
    revealOpen = true;
    armReveal(document.querySelectorAll(".rv:not(.in)"));
    heroPlay();
    setTimeout(feedCalm, PL.mode === "full" ? 450 : 60);     // занавес поднялся — теперь остальной каталог
  });

