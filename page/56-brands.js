  /* ====================================================================
     ЛОГОТИПЫ БРЕНДОВ — site/brands.json (на хостинге) или brands.js → window.BRANDS (файлом, file://).
     Ключ — название бренда точно как в products.json. logo: null — бренд пишется буквами.
     ==================================================================== */
  var BRANDS = window.BRANDS && typeof window.BRANDS === "object" ? window.BRANDS : {};
  var badLogos = new Set();
  function brandLogoSrc(name) {
    var b = BRANDS[name];
    if (!b || typeof b !== "object" || typeof b.logo !== "string" || badLogos.has(name)) return "";
    return safeUrl(b.logo, true);
  }
  // знак бренда (картинка) или "" — название рядом пишется всегда, поэтому alt пустой
  function brandMark(name, cls) {
    var src = brandLogoSrc(name);
    if (!src) return "";
    return '<span class="blogo ' + (BRANDS[name].invert_ok ? "inv" : "tile") + (cls ? " " + cls : "") + '" data-brand="' + esc(name) + '">' +
      '<img src="' + esc(src) + '" alt="" aria-hidden="true" decoding="async" loading="lazy"></span>';
  }
  function loadBrands() {
    var use = function (d) {
      if (!d || typeof d !== "object" || JSON.stringify(d) === JSON.stringify(BRANDS)) return;
      BRANDS = d;
      applyBrands();
    };
    var viaJs = function () { loadScript("brands.js").then(function () { use(window.BRANDS); }, function () { /* без логотипов */ }); };
    if (/^https?:$/.test(location.protocol) && window.fetch) {
      fetch("brands.json", { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(use, viaJs);
    } else viaJs();
  }
  // логотипы пришли или обновились — перерисовать места, где они есть
  function applyBrands() {
    if (!READY) return;
    renderBrandGrid();
    els.fBrand.querySelectorAll(".chip").forEach(function (chip) {
      var old = chip.querySelector(".blogo");
      if (old) old.remove();
      var m = brandMark(chip.getAttribute("data-value"), "clogo");
      if (m) chip.insertAdjacentHTML("afterbegin", m);
    });
    if (curView === "brands") renderBrandsPage();
    if (pv.cur) { var a = els.pvInfo.querySelector(".pv-brand"); if (a) a.outerHTML = pvBrandHtml(pv.cur); }
  }
  // логотип не загрузился — дальше без него
  function onLogoError(img) {
    var w = img.closest(".blogo");
    if (!w) return false;
    var name = w.getAttribute("data-brand") || "";
    badLogos.add(name);
    var m = w.closest(".bm-track a");
    if (m) {        // лента брендов: знак не пришёл — название буквами (и в копии ленты тоже)
      m.closest(".bm-track").querySelectorAll('.blogo[data-brand="' + (window.CSS && CSS.escape ? CSS.escape(name) : name) + '"]').forEach(function (x) { x.outerHTML = '<span class="bword">' + esc(name) + "</span>"; });
      return true;
    }
    var a = w.closest(".bgrid a");
    if (a) { a.classList.remove("has-logo"); w.outerHTML = '<span class="bword">' + esc(name) + "</span>"; var nm = a.querySelector(".bg-name"); if (nm) nm.textContent = nm.textContent.replace(name + " · ", ""); }
    else w.remove();
    return true;
  }
  function renderBrandGrid() {
    if (!READY) return;
    var bc = brandCounts(), bg = $("brandGrid");
    bg.classList.remove("sk");
    bg.removeAttribute("aria-busy");
    $("allBrandsLink").textContent = "Все бренды (" + bc.length + ")";
    if (MO && bc.length >= 6) { renderBrandMarquee(bg, bc.slice(0, 24)); return; }
    bg.className = "bgrid";
    bg.innerHTML = bc.slice(0, 24).map(function (b) {
      var logo = brandMark(b[0], "bg-mark");
      return '<a href="' + esc(catHref({ brand: b[0] })) + '"' + (logo ? ' class="has-logo"' : "") + ">" +
        (logo ? logo + '<span class="bg-name">' + esc(b[0]) + " · " + items(b[1]) + "</span>"
          : '<span class="bword">' + esc(b[0]) + "</span><span>" + items(b[1]) + "</span>") + "</a>";
    }).join("");
  }
  // лента брендов: список дважды подряд, дорожка едет на половину своей ширины — шов не виден. Вторая копия скрыта
  // от экранного диктора и клавиатуры. Скорость — около 3 с на бренд; за экраном лента стоит (.off)
  var marqIO = null;
  function renderBrandMarquee(bg, list) {
    var one = function (b, dup) {
      var logo = brandMark(b[0], "bm-mark").replace(' loading="lazy"', "");
      return '<a href="' + esc(catHref({ brand: b[0] })) + '"' + (dup ? ' aria-hidden="true" tabindex="-1"' : "") + ">" +
        (logo ? logo + '<span class="sr">' + esc(b[0]) + "</span>" : '<span class="bword">' + esc(b[0]) + "</span>") +
        '<span class="bm-n">' + items(b[1]) + "</span></a>";
    };
    bg.className = "bmarq";
    bg.innerHTML = '<div class="bm-track" style="--marq:' + list.length * 3 + 's">' +
      list.map(function (b) { return one(b, false); }).join("") + list.map(function (b) { return one(b, true); }).join("") + "</div>";
    if (!marqIO && "IntersectionObserver" in window) {
      marqIO = new IntersectionObserver(function (en) { en[0].target.classList.toggle("off", !en[0].isIntersecting); });
      marqIO.observe(bg);
    }
  }
  function pvBrandHtml(p) {
    return '<a class="pv-brand" href="' + esc(catHref({ brand: p._brand })) + '" title="Все вещи ' + esc(p._brand) + '">' +
      brandMark(p._brand, "pv-logo") + "<span>" + esc(p._brand) + "</span></a>";
  }

