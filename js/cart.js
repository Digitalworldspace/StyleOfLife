/* Cart: items are kept in this browser (localStorage). Checkout happens on /cart.html. */
(function () {
  var K = 'sol_cart';
  function get() { try { return JSON.parse(localStorage.getItem(K)) || []; } catch (e) { return []; } }
  function set(a) { try { localStorage.setItem(K, JSON.stringify(a)); } catch (e) {} badge(); }
  function count() { return get().reduce(function (n, i) { return n + (i.qty || 1); }, 0); }
  function num(s) { var m = String(s || '').replace(/,/g, '').match(/[0-9]+(\.[0-9]+)?/); return m ? parseFloat(m[0]) : 0; }
  function add(it) {
    var a = get(), f = a.filter(function (x) { return x.sku === it.sku && x.variant === it.variant; })[0];
    if (f) f.qty = Math.min(10, (f.qty || 1) + (it.qty || 1)); else a.push({ sku: it.sku, name: it.name, img: it.img, url: it.url, variant: it.variant || '', price: it.price || '', qty: it.qty || 1, size: '' });
    set(a);
  }
  function badge() {
    var nav = document.querySelector('.nav-right'); if (!nav) return;
    var a = nav.querySelector('.cart-link');
    if (!count()) { if (a) a.remove(); return; }
    if (!a) { a = document.createElement('a'); a.className = 'cart-link'; a.href = '/cart.html'; a.setAttribute('aria-label', 'Cart'); nav.insertBefore(a, nav.firstChild); }
    var n = count();
    a.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L19 8H6.2"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/></svg>' + (n ? '<span class="cart-n">' + n + '</span>' : '');
  }
  // ship window: 5 to 8 working days from today (Saturday and Sunday are skipped)
  function wd(n) { var d = new Date(), i = 0; while (i < n) { d.setDate(d.getDate() + 1); var w = d.getDay(); if (w !== 0 && w !== 6) i++; } return d; }
  var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmt(d) { return d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear(); }
  function ship(a, b) { var x = document.getElementById(a), y = document.getElementById(b); if (x) x.textContent = fmt(wd(5)); if (y) y.textContent = fmt(wd(8)); }
  window.SOLCart = { get: get, set: set, add: add, count: count, num: num, ship: ship, badge: badge };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge); else badge();
})();
