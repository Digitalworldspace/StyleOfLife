/* Cart: items are kept in this browser (localStorage). Checkout happens on /cart.html. */
(function () {
  var K = 'sol_cart';
  function get() { try { return JSON.parse(localStorage.getItem(K)) || []; } catch (e) { return []; } }
  function set(a) { try { localStorage.setItem(K, JSON.stringify(a)); } catch (e) {} badge(); }
  function count() { return get().reduce(function (n, i) { return n + (i.qty || 1); }, 0); }
  function num(s) { var m = String(s || '').replace(/,/g, '').match(/[0-9]+(\.[0-9]+)?/); return m ? parseFloat(m[0]) : 0; }
  function add(it) {
    var a = get(), f = a.filter(function (x) { return x.sku === it.sku && x.variant === it.variant; })[0];
    if (f) f.qty = Math.min(10, (f.qty || 1) + (it.qty || 1)); else a.push({ sku: it.sku, name: it.name, img: it.img, url: it.url, variant: it.variant || '', price: it.price || '', ship: it.ship || '', qty: it.qty || 1, size: '' });
    set(a);
    // 15 Dec 2026 (owner: optimise ads): tell Meta and GA4 that a piece went into the bag (no personal data)
    try {
      var v = Math.round(num(it.price) * (it.qty || 1) * 100) / 100, id = String(it.sku || '');
      if (typeof fbq === 'function') fbq('track', 'AddToCart', { content_ids: [id], content_name: String(it.name || ''), content_type: 'product', value: v, currency: 'USD' });
      if (typeof gtag === 'function') gtag('event', 'add_to_cart', { currency: 'USD', value: v, items: [{ item_id: id, item_name: String(it.name || ''), item_variant: String(it.variant || ''), price: num(it.price), quantity: it.qty || 1 }] });
    } catch (e) {}
  }
  // phone bottom bar (20 Dec 2026, owner): "View bag & checkout (n)" when the bag has items,
  // else "Shop Affordable Premium Jewelry" on the home page (owner, 20 Dec: words like affordable and premium); on the jewelry page the bar shows only with items in the bag
  function mbar() {
    var b = document.getElementById('mbar'); if (!b) return;
    var l = b.querySelector('a'); if (!l) return;
    var n = count();
    if (n) { l.href = '/cart.html'; l.textContent = 'View bag & checkout (' + n + ')'; b.classList.add('mb-bag'); b.hidden = false; }
    else if (l.dataset.shop) { l.href = '/jewelry.html'; l.textContent = 'Shop Affordable Premium Jewelry'; b.classList.remove('mb-bag'); b.hidden = false; }
    else { b.hidden = true; }
  }
  function badge() {
    mbar();
    var nav = document.querySelector('.nav-right'); if (!nav) return;
    var a = nav.querySelector('.cart-link');
    // 20 Dec 2026 (owner): the bag icon always shows in the header (with the number once the bag has items)
    if (!a) { a = document.createElement('a'); a.className = 'cart-link'; a.href = '/cart.html'; a.setAttribute('aria-label', 'Bag'); nav.insertBefore(a, nav.firstChild); }
    var n = count();
    a.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>' + (n ? '<span class="cart-n">' + n + '</span>' : '');
  }
  // ship window (16 Dec 2026, owner): made to order 7 to 8 days, counted here as working days from today (Saturday and Sunday are skipped)
  function wd(n) { var d = new Date(), i = 0; while (i < n) { d.setDate(d.getDate() + 1); var w = d.getDay(); if (w !== 0 && w !== 6) i++; } return d; }
  var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmt(d) { return d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear(); }
  function ship(a, b) { var x = document.getElementById(a), y = document.getElementById(b); if (x) x.textContent = fmt(wd(7)); if (y) y.textContent = fmt(wd(8)); }
  function pop(btn) {
    if (!btn || btn.classList.contains('went')) return;
    btn.classList.add('went');
    var t = btn.querySelector('.bt'); if (t) { btn.dataset.t = t.textContent; t.textContent = 'Added to bag'; }
    var k = btn.querySelector('.bk'); if (k) k.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    var src = btn.dataset.img, r = btn.getBoundingClientRect();
    var fly = document.createElement('div'); fly.className = 'bag-fly';
    fly.style.cssText = 'left:' + (r.right - 34) + 'px;top:' + (r.top + r.height / 2 - 17) + 'px;' + (src ? 'background-image:url("' + String(src).replace(/"/g, '') + '")' : '');
    document.body.appendChild(fly);
    setTimeout(function () {
      var a = document.querySelector('.cart-link'), q = a ? a.getBoundingClientRect() : { left: window.innerWidth - 60, top: 14, width: 30, height: 30 };
      fly.style.transform = 'translate(' + (q.left + q.width / 2 - r.right + 17) + 'px,' + (q.top + q.height / 2 - r.top - r.height / 2) + 'px) scale(.25)';
      fly.style.opacity = '.2';
    }, 30);
    setTimeout(function () { fly.remove(); var a = document.querySelector('.cart-link'); if (a) { a.classList.remove('bump'); void a.offsetWidth; a.classList.add('bump'); } }, 900);
    setTimeout(function () { btn.classList.remove('went'); if (t) t.textContent = btn.dataset.t || 'Add to bag'; if (k) k.innerHTML = ARROW; }, 2600);
  }
  var ARROW = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  window.SOLCart = { pop: pop, get: get, set: set, add: add, count: count, num: num, ship: ship, badge: badge };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge); else badge();
})();
