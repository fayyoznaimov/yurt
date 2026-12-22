  /* ---------- заставка и линия загрузки: прогресс и выход ---------- */
  // Прогресс честный: 0–80% — байты products.json (Content-Length бывает размером gzip или отсутствует —
  // тогда оценка по прошлому размеру из localStorage), 80–90% — разбор JSON в Worker (по прошлому времени),
  // 90–98% — приём и подготовка товаров порциями, 100% — витрина готова. В 99% не застревает: шаги конечны.
  var PL = (function () {
    var L = window.__YL || { mode: "none", t0: 0, rm: true, fail: true };
    var root = $("pl"), bar = $("plBar"), pct = $("plPct"), line = $("plLine");
    var lineBar = line ? line.firstElementChild : null;
    var mode = L.mode, shown = 0, raf = 0, timer = 0, finished = false, gone = mode !== "full", revealed = false;
    var overall = -1, keepLine = false;     // каталог частями: линия сверху — доля всех частей (overall), не только первой
    var est = +lsGet("shop.bytes") || 0, parseEst = +lsGet("shop.parseMs") || 400;
    var parseStart = 0, creepTau = 0, revealFns = [];
    function paint() {
      raf = 0;
      var s = "scaleX(" + shown.toFixed(4) + ")";
      if (bar) bar.style.transform = s;
      if (lineBar) lineBar.style.transform = overall >= 0 ? "scaleX(" + overall.toFixed(4) + ")" : s;
      if (pct) pct.textContent = Math.round(shown * 100) + "%";
    }
    function to(f) {
      f = Math.min(1, f);
      if (f <= shown) return;
      shown = f;
      if (L.gaps) (L.prog = L.prog || []).push([Math.round(performance.now()), Math.round(f * 1000) / 10]);   // ?perf=1
      if (!raf) raf = requestAnimationFrame(paint);
      if (document.hidden) paint();
    }
    function tick() {
      var now = performance.now();
      if (parseStart) to(0.8 + 0.1 * (1 - Math.exp(-1.6 * (now - parseStart) / parseEst)));
      else if (creepTau) to(0.9 * (1 - Math.exp(-(now - L.t0) / creepTau)));
    }
    function ticking(on) {
      if (on && !timer) timer = setInterval(tick, 80);
      if (!on && timer) { clearInterval(timer); timer = 0; }
    }
    function status(text) { ["plStatus", "plLineStatus"].forEach(function (id) { var el = $(id); if (el) el.textContent = text; }); }
    function runReveal() {
      if (revealed) return;
      revealed = true;
      document.documentElement.classList.add("revealed");
      revealFns.splice(0).forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } });
    }
    function hideRoot() { if (root) { root.hidden = true; root.classList.remove("out", "quick", "done"); } gone = true; }
    // занавес вверх; afterMs — сколько ждать (дорисовать знак), quick — быстрый уход без хореографии
    function exitFull(quick) {
      if (gone || !root) { runReveal(); return; }
      if (L.rm) { hideRoot(); runReveal(); return; }
      if (quick) {
        root.classList.add("quick");
        runReveal();
        setTimeout(hideRoot, 220);
        return;
      }
      root.classList.add("done");
      setTimeout(function () {
        root.classList.add("out");
        setTimeout(runReveal, 110);          // герой начинает, пока занавес ещё поднимается
        setTimeout(hideRoot, 620);
      }, 40);
    }
    function exitLine() {
      if (!line) return;
      line.classList.add("done");
      setTimeout(function () { line.hidden = true; }, 700);
    }
    // клик или клавиша во время заставки — сразу к содержимому, остаётся линия
    function dismiss() {
      if (gone || finished || !root) return;
      line.classList.add("on");
      paint();
      exitFull(false);
    }
    if (root && mode === "full") {
      root.addEventListener("click", dismiss);
      document.addEventListener("keydown", function onKey(e) {
        if (gone) { document.removeEventListener("keydown", onKey); return; }
        if (e.key === "Tab" || e.key === "Escape" || e.key === "Enter" || e.key === " ") dismiss();
      });
    }
    return {
      mode: mode,
      busy: function () { return !gone; },              // заставка ещё закрывает страницу
      onReveal: function (fn) { if (revealed) fn(); else revealFns.push(fn); },
      head: function (len, enc, exact) {
        if (exact) { est = len; return; }                              // первая часть каталога: размер из манифеста
        if (!est) est = len && !enc ? len : len ? len * 12 : 24e6;   // gzip/br: распакованный ~ в 12–13 раз больше
        if (len && !enc && len > est) est = len;
      },
      bytes: function (n, done) {
        var e = est || 24e6, f = n / e;
        if (f > 0.95) f = 0.95 + 0.05 * (1 - Math.exp(-(n - 0.95 * e) / (0.3 * e)));   // оценка мала — плавно, без упора
        to(0.8 * Math.min(1, f));
        if (done) { to(0.8); parseStart = performance.now(); ticking(true); }
      },
      parsed: function (ms, bytes) {
        parseStart = 0; ticking(false); to(0.9);
        if (bytes) lsSet("shop.bytes", bytes);
        if (ms) lsSet("shop.parseMs", Math.round(ms));
      },
      chunk: function (k, n) { to(0.9 + 0.08 * (n ? k / n : 1)); },
      creep: function () { creepTau = Math.max(400, (+lsGet("shop.loadMs") || 1500) / 2); ticking(true); },   // products.js: байтов не видно
      step: function (f) { to(f); },
      // часть каталога ещё грузится (keep) — линия сверху остаётся и показывает общий прогресс до bgDone()
      overall: function (f) {
        if (f <= overall) return;
        overall = f;
        if (!raf) raf = requestAnimationFrame(paint);
      },
      bgDone: function () {
        if (!keepLine) return;
        keepLine = false;
        overall = 1;
        paint();
        status("Каталог загружен");
        exitLine();
      },
      finish: function (failed, keep) {
        if (finished) return;
        finished = true;
        ticking(false);
        to(1);
        paint();
        var ms = Math.round(performance.now() - L.t0);
        if (!failed) lsSet("shop.loadMs", ms);
        keepLine = !!keep && !failed && !!line;
        status(failed ? "Каталог не загрузился" : keepLine ? "Загружаем остальной каталог…" : "Каталог загружен");
        if (keepLine) line.classList.add("on"); else exitLine();
        if (mode === "full" && !gone) {
          if (ms < 300) { exitFull(true); return; }                    // кэш и быстрый разбор — заставку не показываем
          var wait = Math.max(0, L.t0 + 620 - performance.now());      // нить и название успевают прорисоваться: всё ≈ 1,2 с
          setTimeout(function () { exitFull(false); }, wait);
        } else runReveal();
      },
      // знак магазина из content.logo_svg: нить рисуется штрихом, точки появляются следом
      setMark: function (svg) {
        var rot = $("plMark"), key = svg ? svg.length + svg.slice(-40) : "";
        if (!rot || rot.getAttribute("data-k") === key) return;
        rot.setAttribute("data-k", key);
        rot.innerHTML = svg;
        var el = rot.querySelector("svg");
        if (!el) return;
        el.setAttribute("class", "pl-mark");
        // линии (нить) рисуются штрихом по очереди, точки (начало и конец пути) появляются после
        var lines = el.querySelectorAll("path, line, polyline, ellipse, rect"), t = 0;
        Array.prototype.forEach.call(lines, function (n, k) {
          n.setAttribute("pathLength", "1");
          n.setAttribute("class", "d");
          n.style.setProperty("--dd", k * 90 + "ms");
          n.style.setProperty("--dl", "440ms");
          t = k * 90 + 440;
        });
        Array.prototype.forEach.call(el.querySelectorAll("circle"), function (n, k) {
          n.setAttribute("class", "dot");
          n.style.setProperty("--dd", t - 140 + k * 80 + "ms");
        });
      },
      setWord: function (name) {
        var w = $("plWord");
        if (!w || w.textContent === name) return;
        w.hidden = !name;
        var chars = Array.from(name), c = (chars.length - 1) / 2;
        w.innerHTML = chars.map(function (ch, i) { return '<span style="--i:' + i + ";--c:" + c + '">' + esc(ch) + "</span>"; }).join("");
      }
    };
  })();

