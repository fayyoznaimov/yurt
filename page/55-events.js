  /* ---------- события ---------- */
  function bindChrome() {
    els.menuBtn.addEventListener("click", openDrawer);
    els.drawer.addEventListener("click", function (e) {
      if (e.target.closest("[data-dclose]")) { requestCloseDrawer(); return; }
      var a = e.target.closest("a[href]");
      if (!a) return;
      var href = a.getAttribute("href");
      // ссылка внутри сайта: сначала убрать запись меню («назад»), потом перейти — в истории не остаётся лишнего шага
      if (href.charAt(0) === "#" && !a.target && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button)) {
        e.preventDefault();
        var go = a.getAttribute("data-goto");
        requestCloseDrawer(function () {
          closeDrawer(false);
          // «Как заказать»: главная, раздел «Как мы работаем». Чуть позже — после «назад» браузер ещё возвращает
          // прокрутку той записи и сбросил бы переход к разделу
          if (go) setTimeout(goSteps, 60);
          else if (href !== (location.hash || "#/")) location.hash = href;
        });
        return;
      }
      requestCloseDrawer(function () { closeDrawer(false); });     // Telegram, телефон: откроются сами
    });
    els.drawer.addEventListener("submit", function (e) {
      var f = e.target.closest("[data-dsearch]");
      if (!f) return;
      e.preventDefault();
      var q = f.querySelector("input").value;
      requestCloseDrawer(function () { closeDrawer(false); goSearch(q); });
    });
    els.drawer.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { requestCloseDrawer(); return; }
      if (e.key === "Tab") trapTab(e, els.drawerPanel);
    });
    els.searchToggle.addEventListener("click", function () { toggleMSearch(els.mSearch.hidden); });
    $("hSearch").addEventListener("submit", function (e) { e.preventDefault(); goSearch(els.hq.value); });
    $("mSearchForm").addEventListener("submit", function (e) { e.preventDefault(); goSearch(els.mq.value); });
    bindSuggest();
    // карточки в лентах, фото героя: открыть товар поверх страницы
    document.addEventListener("click", function (e) {
      var g = !e.defaultPrevented && e.target.closest && e.target.closest("a[data-goto]");
      if (g && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button)) { e.preventDefault(); goSteps(); return; }
      var a = e.target.closest && e.target.closest("[data-open]");
      if (a && READY && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button)) {
        var p = byId.get(a.getAttribute("data-open"));
        if (p) { e.preventDefault(); openProduct(p, false, a.querySelector(".media")); }
        return;
      }
      var rb = e.target.closest && e.target.closest("[data-rail]");
      if (rb) {
        var rail = rb.closest("section").querySelector(".rail");
        var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        rail.scrollBy({ left: +rb.getAttribute("data-rail") * rail.clientWidth * 0.85, behavior: reduce ? "auto" : "smooth" });
        return;
      }
      var j = e.target.closest && e.target.closest("[data-jump]");
      if (j) {   // буквы на странице брендов: якорь без смены адреса
        e.preventDefault();
        var t = document.getElementById(j.getAttribute("data-jump"));
        if (t) t.scrollIntoView({ block: "start" });
      }
    });
    // наведение на карточку ленты / героя — подробности товара заранее (описание, все фото)
    document.addEventListener("pointerover", function (e) {
      var a = READY && e.target.closest && e.target.closest("[data-open]");
      var p = a && byId.get(a.getAttribute("data-open"));
      if (p && !p._full) ensureDetail(p).catch(function () { /* откроется без описания */ });
    }, { passive: true });
    // битые фото в лентах, плитках и герое — следующее фото товара или монограмма.
    // Здесь же (для всех фото товаров: и в сетке, и в окне товара) — счёт ошибок по хостам (imgFailed)
    document.addEventListener("error", function (e) {
      var img = e.target;
      if (img && img.tagName === "IMG" && img.closest(".blogo")) { onLogoError(img); return; }
      if (!img || img.tagName !== "IMG") return;
      if (img.closest(".media, .pv-track, .pv-thumbs")) imgFailed(img.getAttribute("src"));
      if (!img.isConnected || !img.closest("[data-pid]") || img.closest("#grid")) return;
      if (img.classList.contains("b")) { img.remove(); return; }    // второй ракурс героя — просто без смены
      if (tryOrig(img)) return;
      var p = productOf(img), media = img.closest(".media");
      if (!p || !media) return;
      markBad(p, origSrc(img));
      var good = goodImgs(p);
      if (good.length) setImg(img, good[0]);
      else { img.remove(); media.classList.remove("ld"); media.classList.add("noimg"); }
    }, true);
    // фото загрузилось — убрать мерцающую заглушку (load не всплывает, ловим на погружении); хост живой — счёт с нуля
    document.addEventListener("load", function (e) {
      var img = e.target, m = img && img.tagName === "IMG" ? img.parentNode : null;
      if (m) imgLoaded(img.getAttribute("src"));
      if (m && m.classList && m.classList.contains("ld") && !img.classList.contains("alt") && !img.classList.contains("b")) m.classList.remove("ld");
    }, true);
  }

  function bind() {
    // чипы бренда / типа / размера — в панели и в ленте над сеткой (#quick на телефоне) один обработчик
    var onChip = function (e) {
      var chip = e.target.closest(".chip, .sw");
      if (!chip || chip.disabled || !chip.getAttribute("data-kind")) return;
      var kind = chip.getAttribute("data-kind"), v = chip.getAttribute("data-value");
      if (kind === "color") v = +v;                // цвет — номер группы (manifest.dict.cgroup)
      var set = kind === "brand" ? state.brands : kind === "type" ? state.types : kind === "color" ? state.colors : state.sizes;
      if (set.has(v)) set.delete(v); else set.add(v);
      apply({ push: kind === "type" });     // смена категории — своя запись в истории («Назад» возвращает прежний выбор)
    };
    els.filters.addEventListener("click", onChip);
    els.quick.addEventListener("click", onChip);
    els.fGender.addEventListener("change", function (e) {
      state.gender = e.target.value || "";
      apply({ push: true });                // пол — тоже своя запись в истории; поиск и прочие фильтры — replaceState
    });
    els.fOrigin.addEventListener("change", function (e) {
      state.origin = e.target.value || "";
      apply({ push: true });
    });
    els.sizeMore.addEventListener("click", function () {
      toggleSizes(!sizesOpen);
    });
    els.brandMore.addEventListener("click", function () {
      brandsOpen = !brandsOpen;
      layoutBrands();
    });
    els.brandQ.addEventListener("input", layoutBrands);
    els.brandQ.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      // Enter — выбрать единственный найденный бренд
      e.preventDefault();
      var hits = Array.prototype.filter.call(els.fBrand.querySelectorAll(".chip"), function (c) { return !c.hidden && !c.disabled; });
      if (hits.length === 1) { hits[0].click(); els.brandQ.value = ""; layoutBrands(); }
    });
    var onPrice = debounce(function () {
      state.pmin = digits(els.pmin.value);
      state.pmax = digits(els.pmax.value);
      apply();
    }, 300);
    [els.pmin, els.pmax].forEach(function (inp) {
      inp.addEventListener("input", onPrice);
      inp.addEventListener("blur", function () {
        var v = digits(inp.value);
        inp.value = v != null ? fmt(v) : "";
      });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") inp.blur(); });
    });
    els.disc.addEventListener("change", function () { state.disc = parseInt(els.disc.value, 10) || 0; apply(); });
    els.sort.addEventListener("change", function () { state.sort = els.sort.value; apply(); });
    els.resetSide.addEventListener("click", resetAll);
    els.resetSheet.addEventListener("click", resetAll);
    els.pills.addEventListener("click", function (e) {
      var pill = e.target.closest(".pill");
      if (pill) removeFilter(pill.getAttribute("data-kind"), pill.getAttribute("data-value"));
    });
    els.empty.addEventListener("click", function (e) {
      if (e.target.closest("[data-action=reset]")) resetAll();
      else if (e.target.closest("[data-action=clearq]")) removeFilter("q");
    });
    // «Размер 48 есть у N вещей — выберите категорию»: категория из подсказки над сеткой
    els.searchNote.addEventListener("click", function (e) {
      var c = e.target.closest("[data-ntype]");
      if (!c) return;
      state.types.add(c.getAttribute("data-ntype"));
      apply({ push: true });
    });
    els.moreBtn.addEventListener("click", function () { renderMore(); });
    // бесконечная прокрутка: следующая порция подгружается заранее, кнопка остаётся как запасной путь
    if ("IntersectionObserver" in window) {
      var near = function () {
        return curView === "catalog" && !els.more.hidden && els.more.getBoundingClientRect().top < window.innerHeight + 900;
      };
      new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return;
        var guard = 0;
        (function step() {
          if (!near() || guard++ > 4) return;
          renderMore();
          requestAnimationFrame(step);
        })();
      }, { rootMargin: "0px 0px 900px 0px" }).observe(els.more);
    }

    // мобильная панель
    // мобильная панель: закрытие — через «назад» (своя запись в истории, см. closeLayer)
    els.openFilters.addEventListener("click", openSheet);
    els.closeFilters.addEventListener("click", function () { requestCloseSheet(); });
    els.applySheet.addEventListener("click", function () {
      requestCloseSheet(function () {
        closeSheet(false);
        els.toolbar.scrollIntoView({ block: "start" });
        els.openFilters.focus({ preventScroll: true });
      });
    });
    els.scrim.addEventListener("click", function () { requestCloseSheet(); });
    els.filters.addEventListener("keydown", trapFocus);
    var onMedia = function () {
      if (!mobile.matches && els.filters.classList.contains("open")) requestCloseSheet(function () { closeSheet(false); });
    };
    if (mobile.addEventListener) mobile.addEventListener("change", onMedia); else mobile.addListener(onMedia);

    // карточки
    els.grid.addEventListener("error", onImgError, true);
    els.grid.addEventListener("load", onImgLoad, true);
    els.grid.addEventListener("pointerover", warmSecond);
    els.grid.addEventListener("focusin", warmSecond);
    els.grid.addEventListener("click", function (e) {
      var ord = e.target.closest("a.order");
      if (ord) { onCardOrder(e, ord); return; }         // один размер — ссылка в Telegram с готовым текстом откроется сама
      var link = e.target.closest(".card-link");
      // клик с Ctrl/Cmd/Shift или средней кнопкой — пусть откроется в новой вкладке по ссылке
      if (link && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button)) {
        e.preventDefault();
        var card = link.closest(".card");
        openProduct(productOf(link), false, card && card.querySelector(".media"));
      }
    });
    bindProductView();

    // тень под липкой панелью на телефоне
    if ("IntersectionObserver" in window) {
      var sentinel = document.createElement("div");
      els.toolbar.parentNode.insertBefore(sentinel, els.toolbar);
      new IntersectionObserver(function (en) {
        els.toolbar.classList.toggle("stuck", !en[0].isIntersecting);
      }, { rootMargin: "-" + (parseInt(getComputedStyle(document.documentElement).getPropertyValue("--hdr"), 10) || 56) + "px 0px 0px 0px" }).observe(sentinel);
    }
  }

