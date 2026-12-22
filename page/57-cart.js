  /* ====================================================================
     КОРЗИНА — localStorage (shop.cart.v1): [{id, size, qty, brand, title, price, img, was?}].
     Снимок названия/цены/фото нужен, чтобы показать вещь, даже если она пропала из каталога.
     После загрузки каталога каждая строка сверяется с текущими данными.
     ==================================================================== */
  var CART_KEY = "shop.cart.v1", CART_MAX = 30, QTY_MAX = 10;   // те же пределы, что у order_api.py
  var cart = readCart();
  function clampQty(n) { n = Math.round(Number(n) || 1); return Math.max(1, Math.min(QTY_MAX, n)); }
  function readCart() {
    try {
      var a = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (!Array.isArray(a)) return [];
      return a.filter(function (l) { return l && typeof l.id === "string" && /^[A-Za-z0-9]{1,16}$/.test(l.id); }).slice(0, CART_MAX).map(function (l) {
        return { id: l.id, size: typeof l.size === "string" ? l.size.slice(0, 20) : "", qty: clampQty(l.qty),
          brand: str(l.brand), title: str(l.title), price: Number(l.price) || 0, img: safeUrl(l.img || "", true), was: Number(l.was) || 0 };
      });
    } catch (e) { return []; }
  }
  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* приватный режим — корзина живёт до закрытия вкладки */ }
    updateCartBadge();
    cartSyncSoon();                        // Mini App: корзина на сервер через 3 с (если изменилась)
  }
  function cartPieces() { return cart.reduce(function (a, l) { return a + l.qty; }, 0); }
  function updateCartBadge(bump) {
    var n = cartPieces(), el = $("cartN"), btn = $("cartBtn");
    el.textContent = n > 99 ? "99+" : String(n);
    el.hidden = !n;
    btn.setAttribute("aria-label", n ? "Корзина, " + n + " шт." : "Корзина");
    if (bump && MO) { btn.classList.remove("bump"); void btn.offsetWidth; btn.classList.add("bump"); }
  }
  function findProduct(id) { return byId.get(id) || byId.get(String(id).toUpperCase()) || null; }
  // состояние строки: ok | gone (нет в каталоге) | out (распродано) | size (нужно выбрать размер) | wait (каталог ещё грузится)
  // «нет в каталоге» — только когда пришли все части каталога и ни одна не потерялась
  function lineState(l) {
    if (!READY) return { p: null, st: "wait" };
    var p = findProduct(l.id);
    if (!p) return { p: null, st: COMPLETE ? "gone" : "wait" };
    if (p._out) return { p: p, st: "out" };
    if (p._sizes.length && (!l.size || p._sizes.indexOf(l.size) < 0)) return { p: p, st: "size" };
    return { p: p, st: "ok" };
  }
  // после загрузки каталога: цены и названия — текущие; изменившуюся цену запоминаем, чтобы показать
  // вызывается при каждой новой части каталога: сверяются только найденные строки (их цена — уже правда)
  function revalidateCart() {
    if (!READY) return false;
    var changed = false;
    cart.forEach(function (l) {
      var p = findProduct(l.id);
      if (!p || l._ok === p) return;
      if (l.price && l.price !== p._price) l.was = l.price;
      l.id = p._code; l.price = p._price; l.brand = p._brand; l.title = p._title;
      l.img = goodImgs(p)[0] || l.img;
      Object.defineProperty(l, "_ok", { value: p, enumerable: false, writable: true, configurable: true });   // не в localStorage
      changed = true;
    });
    if (changed) saveCart();
    return changed;
  }
  function cartWaiting() { return cart.some(function (l) { return lineState(l).st === "wait"; }); }
  // quiet — значок корзины «подпрыгнет» позже (когда долетит снимок вещи, flyToCart)
  function addToCart(p, size, qty, quiet) {
    size = size || "";
    var line = cart.filter(function (l) { return l.id === p._code && l.size === size; })[0];
    if (line) line.qty = clampQty(line.qty + qty);
    else {
      if (cart.length >= CART_MAX) { toast("В корзине уже " + CART_MAX + " позиций — оформите заказ или уберите лишнее"); return false; }
      cart.push({ id: p._code, size: size, qty: clampQty(qty), brand: p._brand, title: p._title, price: p._price, img: goodImgs(p)[0] || "", was: 0 });
    }
    saveCart();
    track({ t: "cart", id: p._code, size: size });   // воронка: в корзину
    updateCartBadge(!quiet);
    if (curView === "cart") renderCartPage();
    tgHaptic("light");                     // внутри Telegram — лёгкий отклик вибрацией
    tgSoon();
    return true;
  }
  function inCartQty(p) { return cart.reduce(function (a, l) { return a + (l.id === p._code ? l.qty : 0); }, 0); }
  function qtyHtml(val, attrs, label) {
    return '<div class="qty" role="group" aria-label="' + esc(label || "Количество") + '">' +
      '<button type="button" ' + attrs + ' data-q="-1" aria-label="Меньше"' + (val <= 1 ? " disabled" : "") + ">−</button>" +
      "<span aria-live=\"polite\">" + val + "</span>" +
      '<button type="button" ' + attrs + ' data-q="1" aria-label="Больше"' + (val >= QTY_MAX ? " disabled" : "") + ">+</button></div>";
  }
  // размер для людей: «--», «one size», «UNI» и т. п. — «единый размер»
  function sizeText(z) { return /^([-–—]+|one ?size|onesize|uni|unica|tu|os|единый( размер)?)$/i.test(String(z || "").trim()) ? "единый размер" : z; }
  // «размер M» / «единый размер» — для текста заказа и сводки
  function sizePhrase(z) { return sizeText(z) === z ? "размер " + z : sizeText(z); }
  function plainMoney(n) { return fmt(n).replace(/ /g, " "); }

  // итоги: только строки, которые можно заказать; blockers — сколько строк мешают оформлению
  function cartTotals() {
    var sum = 0, pcs = 0, blockers = 0;
    cart.forEach(function (l) {
      var s = lineState(l);
      if (s.st === "ok" || s.st === "wait") { sum += l.price * l.qty; pcs += l.qty; } else blockers++;
    });
    return { sum: sum, pcs: pcs, blockers: blockers };
  }

  // путь покупки: Корзина → Оформление → Готово
  function shopSteps(n) {
    return '<ol class="shop-steps" aria-label="Шаги заказа">' + ["Корзина", "Оформление", "Готово"].map(function (t, i) {
      return "<li" + (i + 1 === n ? ' class="on" aria-current="step"' : i + 1 < n ? ' class="past"' : "") + "><span>" + (i + 1) + "</span>" + t + "</li>";
    }).join("") + "</ol>";
  }
  function emptyState(title, text) {
    return '<div class="empty-state"><svg class="es-art" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" stroke-width="1" opacity=".25"/>' +
      '<circle cx="60" cy="60" r="40" fill="none" stroke="currentColor" stroke-width="1" opacity=".18"/>' +
      '<path d="M38 50h44l-3.6 33.3a4 4 0 0 1-4 3.7H45.6a4 4 0 0 1-4-3.7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M50 56V45a10 10 0 0 1 20 0v11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
      "<h1>" + esc(title) + "</h1><p>" + esc(text) + '</p><div class="es-acts"><a class="btn lg" href="#/catalog">Перейти в каталог</a>' +
      '<a class="btn ghost lg" href="#/catalog?sort=new">Новинки</a></div></div>';
  }
  function cartLineHtml(l, k) {
    var s = lineState(l), p = s.p, bad = s.st === "gone" || s.st === "out";
    var href = p ? "#/cart?p=" + encodeURIComponent(p._code) : "";
    var img = l.img;
    var media = '<div class="media' + (img ? " ld" : " noimg") + '" data-mono="' + esc(monogram(l.brand)) + '">' +
      (img ? '<img src="' + esc(IMG_W.test(img) ? thumbSrc(img) : img) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : "") + "</div>";
    var note = "";
    if (s.st === "gone") note = "Этой вещи больше нет в каталоге — уберите её из корзины.";
    else if (s.st === "out") note = "Нет в наличии — вещь уже распродана.";
    else if (s.st === "size") note = l.size ? "Размера " + l.size + " больше нет — выберите другой." : "Выберите размер.";
    else if (l.was && l.was !== l.price) note = "Цена изменилась: была " + fmt(l.was) + NBSP + "сум.";
    var sizeCtl = "";
    if (s.st === "size") {
      sizeCtl = '<label class="cl-size">Размер: <select data-cart="size" data-k="' + k + '"><option value="">выберите</option>' +
        p._sizes.map(function (z) { return '<option value="' + esc(z) + '">' + esc(z) + "</option>"; }).join("") + "</select></label>";
    }
    var meta = "Код " + esc(l.id) + (l.size && s.st !== "size" ? " · " + esc(cap(sizePhrase(l.size))) : "");
    return '<li class="cart-line' + (bad ? " bad" : "") + '" data-k="' + k + '">' +
      (p ? '<a href="' + esc(href) + '" data-open="' + esc(p._code) + '" data-pid="' + esc(p._code) + '" tabindex="-1" aria-hidden="true">' + media + "</a>" : media) +
      '<div class="cl-info"><span class="cl-brand">' + esc(l.brand) + '</span><span class="cl-title">' +
      (p ? '<a href="' + esc(href) + '" data-open="' + esc(p._code) + '">' + esc(l.title) + "</a>" : esc(l.title)) + "</span>" +
      '<span class="cl-meta">' + meta + "</span>" + sizeCtl + (note ? '<p class="cl-note">' + esc(note) + "</p>" : "") +
      '<div class="cl-tools">' + (bad ? "" : qtyHtml(l.qty, 'data-cart="qty" data-k="' + k + '"', "Количество: " + l.title)) +
      '<button type="button" class="cl-rm" data-cart="rm" data-k="' + k + '">Убрать</button></div></div>' +
      '<div class="cl-price">' + (bad ? "<small>—</small>" : "<span>" + fmt(l.price * l.qty) + NBSP + "сум</span>" +
        (l.qty > 1 ? "<small>" + fmt(l.price) + " × " + l.qty + "</small>" : "") +
        (l.was && l.was !== l.price ? "<s>" + fmt(l.was * l.qty) + " сум</s>" : "")) + "</div></li>";
  }

  function renderCartPage() {
    tgSoon();                              // «Оформить заказ» кнопкой Telegram — когда корзину можно оформить
    var html = '<div class="wrap page">' + crumbs("Корзина");
    if (!cart.length) {
      els.viewPage.innerHTML = html + emptyState("Корзина пока пуста", "Выберите вещь и размер в каталоге и нажмите «В корзину» — она появится здесь.") + "</div>";
      return;
    }
    var t = cartTotals();
    var focusSel = cartFocusKey();
    html += shopSteps(1) + '<div class="shop-grid"><div><h1>Корзина</h1><p class="meta">' + cart.length + " " + plural(cart.length, ["позиция", "позиции", "позиций"]) +
      (READY && !cartWaiting() ? "" : " · сверяем с каталогом…") + '</p><ul class="cart-list">' + cart.map(cartLineHtml).join("") + "</ul>" +
      '<p style="margin-top:16px"><a href="#/catalog">← Продолжить покупки</a></p></div>' +
      '<aside class="sum-box" aria-labelledby="sumTitle"><h2 id="sumTitle">Итого</h2>' + payRowsHtml(t.sum, t.pcs) +
      (t.blockers ? '<p class="warn">' + (t.blockers === 1 ? "Одна позиция требует внимания" : t.blockers + " позиции требуют внимания") + " — выберите размер или уберите недоступное.</p>" : "") +
      (t.blockers || !READY || !t.pcs || cartWaiting() ? '<button type="button" class="btn lg" disabled>Оформить заказ</button>' : '<a class="btn lg" href="#/checkout">Оформить заказ</a>') +
      '<p class="note">' + PAY_NOTE + "</p></aside></div></div>";
    els.viewPage.innerHTML = html;
    cartSig = cart.map(function (l) { return lineState(l).st + l.price; }).join();
    restoreCartFocus(focusSel);
  }
  // после перерисовки корзины фокус остаётся на той же кнопке
  function cartFocusKey() {
    var a = document.activeElement;
    if (!a || !els.viewPage.contains(a) || !a.getAttribute("data-cart")) return null;
    return '[data-cart="' + a.getAttribute("data-cart") + '"][data-k="' + a.getAttribute("data-k") + '"]' + (a.getAttribute("data-q") ? '[data-q="' + a.getAttribute("data-q") + '"]' : "");
  }
  function restoreCartFocus(sel) {
    if (!sel) return;
    var el = els.viewPage.querySelector(sel);
    if (el && !el.disabled) el.focus({ preventScroll: true });
    else { var h = els.viewPage.querySelector("h1"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  }
  function onCartClick(e) {
    var b = e.target.closest("[data-cart]");
    if (!b || b.tagName === "SELECT") return;
    var k = +b.getAttribute("data-k"), l = cart[k];
    if (!l) return;
    var act = b.getAttribute("data-cart");
    if (act === "qty") { l.qty = clampQty(l.qty + (+b.getAttribute("data-q"))); saveCart(); renderCartPage(); }
    else if (act === "rm") {
      var li = b.closest(".cart-line");
      var drop = function () { cart.splice(k, 1); saveCart(); renderCartPage(); toast("Убрано из корзины"); };
      if (MO && li) { li.classList.add("leaving"); setTimeout(drop, 200); } else drop();
    }
  }
  function onCartChange(e) {
    var sel = e.target.closest('select[data-cart="size"]');
    if (!sel || !sel.value) return;
    var k = +sel.getAttribute("data-k"), l = cart[k];
    if (!l) return;
    var twin = cart.filter(function (x, i) { return i !== k && x.id === l.id && x.size === sel.value; })[0];
    if (twin) { twin.qty = clampQty(twin.qty + l.qty); cart.splice(k, 1); }   // такой размер уже в корзине — объединяем
    else l.size = sel.value;
    saveCart();
    renderCartPage();
  }

