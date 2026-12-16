/* Cart page: list, change, remove, then send all items as one order request. */
(function () {
  var C = window.SOLCart, cfg = window.SOL_CONFIG || {};
  var list = document.getElementById('cart-list'), empty = document.getElementById('cart-empty'), wrap = document.getElementById('cart-wrap');
  var sub = document.getElementById('cart-sub'), form = document.getElementById('cart-form'), msg = form.querySelector('.of-msg'), done = document.getElementById('cart-done');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  // 16 Dec 2026 (owner): delivery time by option (American Diamond 7 to 10 working days; ready piece TOIMOI-S925 7 to 10 working days; others 7 to 8 days manufacturing, then 7 to 10 working days delivery)
  function delNote(a) {
    var e = document.getElementById('del-est'); if (!e) return;
    var m = 0, d = 0, r = 0, t = [];
    a.forEach(function (it) { if (it.sku === 'TOIMOI-S925') r = 1; else if (/american diamond|^AD\b/i.test(it.variant || '')) d = 1; else m = 1; });
    if (m) t.push('Made to order: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time.');
    if (d) t.push('American Diamond option: delivery time 7 to 10 working days.');
    if (r) t.push('Ready in stock: delivery time 7 to 10 working days.');
    e.innerHTML = t.join('<br>') + (t.length ? '<br>' : '') + 'Tracked delivery worldwide.';
  }
  function draw() {
    var a = C.get();
    delNote(a);
    wrap.hidden = !a.length; empty.hidden = !!a.length;
    list.innerHTML = a.map(function (it, i) {
      var line = C.num(it.price) * (it.qty || 1);
      return '<li class="ci" data-i="' + i + '">' +
        (it.img ? '<a href="' + esc(it.url) + '"><img src="' + esc(it.img) + '" alt="' + esc(it.name) + '" width="96" height="96"></a>' : '') +
        '<div class="ci-main"><a class="ci-name" href="' + esc(it.url) + '">' + esc(it.name) + '</a>' +
        '<div class="ci-meta">' + (it.variant ? esc(it.variant) + ' &middot; ' : '') + esc(it.price || '') + ' each</div>' +
        '<label class="ci-size">Size or length (if needed)<input data-f="size" maxlength="40" value="' + esc(it.size || '') + '" placeholder="ring size, wrist size, chain length"></label>' +
        '<div class="ci-row"><div class="qty"><button type="button" data-q="-1" aria-label="Decrease quantity">&minus;</button><input data-f="qty" type="number" min="1" max="10" value="' + (it.qty || 1) + '" aria-label="Quantity"><button type="button" data-q="1" aria-label="Increase quantity">+</button></div>' +
        '<b class="ci-line">' + (line ? money(line) : '') + '</b><button type="button" class="ci-rm" data-rm="1">Remove</button></div></div></li>';
    }).join('');
    var t = a.reduce(function (s, it) { return s + C.num(it.price) * (it.qty || 1); }, 0);
    sub.textContent = t ? money(t) : '';
    var sh = a.reduce(function (s2, it) { return s2 + C.num(it.ship) * (it.qty || 1); }, 0);
    var e1 = document.getElementById('cart-ship'), e2 = document.getElementById('cart-disc'), e3 = document.getElementById('cart-total');
    if (e1) e1.textContent = t ? (sh ? money(sh) : 'Free') : '';
        if (e3) e3.textContent = t ? money(t + sh) : '';
    C.badge();
  }
  list.addEventListener('click', function (e) {
    var li = e.target.closest('.ci'); if (!li) return;
    var a = C.get(), it = a[+li.dataset.i]; if (!it) return;
    var q = e.target.closest('[data-q]'), rm = e.target.closest('[data-rm]');
    if (q) { it.qty = Math.max(1, Math.min(10, (it.qty || 1) + parseInt(q.dataset.q, 10))); C.set(a); draw(); }
    if (rm) { li.classList.add('ci-out'); setTimeout(function () { a.splice(+li.dataset.i, 1); C.set(a); draw(); }, 220); }
  });
  list.addEventListener('change', function (e) {
    var li = e.target.closest('.ci'); if (!li) return;
    var a = C.get(), it = a[+li.dataset.i]; if (!it) return;
    if (e.target.dataset.f === 'size') { it.size = e.target.value.trim(); C.set(a); }
    if (e.target.dataset.f === 'qty') { it.qty = Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 1)); C.set(a); draw(); }
  });
  function val(n) { var e = form.elements[n]; return e ? String(e.value || '').trim() : ''; }
  // 15 Dec 2026 (owner: optimise ads): Meta and GA4 events for checkout, order request and PayPal purchase (no personal data)
  function ids(a) { return a.map(function (it) { return String(it.sku || ''); }); }
  function nItems(a) { return a.reduce(function (n, it) { return n + (it.qty || 1); }, 0); }
  function track(fbName, gaName, a, value, extra, evId) {
    try {
      var v = Math.round(value * 100) / 100;
      if (typeof fbq === 'function') { var p = { content_ids: ids(a), content_type: 'product', num_items: nItems(a), value: v, currency: 'USD' }; if (evId) fbq('track', fbName, p, { eventID: evId }); else fbq('track', fbName, p); }
      if (typeof gtag === 'function') { var g = { currency: 'USD', value: v }; for (var k in (extra || {})) g[k] = extra[k]; gtag('event', gaName, g); }
    } catch (e) {}
  }
  var icSent = false;
  form.addEventListener('focusin', function () { if (icSent) return; var a = C.get(); if (!a.length) return; icSent = true; track('InitiateCheckout', 'begin_checkout', a, totals().tot / 100); });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (val('website')) return;
    var a = C.get(); if (!a.length) return;
    if (!form.checkValidity()) { msg.textContent = 'Please fill your name, email and country.'; form.reportValidity && form.reportValidity(); return; }
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) { msg.textContent = 'Sorry, ordering is not available right now. Please use WhatsApp.'; return; }
    var ref = 'C' + Date.now().toString(36).toUpperCase();
    var rows = a.map(function (it) {
      var note = 'Cart ' + ref + (a.length > 1 ? ' (' + a.length + ' items)' : '') + (it.qty > 1 ? '. Quantity: ' + it.qty : '') + (val('note') ? '. ' + val('note') : '');
      return { sku: it.sku || 'NA', product_name: it.name || 'NA', metal: it.variant || null, size: it.size || null, customer_name: val('name'), email: val('email'), whatsapp: val('whatsapp') || null, country: val('country'), address: val('address') || null, note: note };
    });
    var btn = form.querySelector('button[type=submit]'); btn.disabled = true; msg.textContent = 'Sending…';
    fetch(cfg.SUPABASE_URL + '/rest/v1/order_requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY, Prefer: 'return=minimal' },
      body: JSON.stringify(rows)
    }).then(function (r) {
      if (!r.ok) throw new Error('bad');
      var lines = a.map(function (it) { return it.name + ' (' + it.sku + ')' + (it.variant ? ', ' + it.variant : '') + (it.size ? ', size ' + it.size : '') + ', qty ' + (it.qty || 1); });
      var t = a.reduce(function (s, it) { return s + C.num(it.price) * (it.qty || 1); }, 0);
      track('Lead', 'generate_lead', a, t, null, ref);
      C.set([]);
      wrap.hidden = true; done.hidden = false;
      document.getElementById('cart-ref').textContent = ref;
      var pp = document.getElementById('cart-paypal'); if (pp && cfg.PAYPAL_URL) { pp.href = cfg.PAYPAL_URL; pp.hidden = false; }
      var wa = document.getElementById('cart-wa');
      wa.href = wa.dataset.base + '?text=' + encodeURIComponent('Hi, I just sent an order request on your website (ref ' + ref + '). Items: ' + lines.join('; ') + (t ? '. Total: ' + money(t) : '') + '. Name: ' + val('name') + '.');
      done.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }).catch(function () { btn.disabled = false; msg.textContent = 'Sorry, we could not send your request. Please try again or use WhatsApp.'; });
  });
  /* ---- PayPal checkout (card or PayPal balance), order saved after capture ---- */
  function cents(x) { return Math.round(x * 100); }
  function usd(c) { return (c / 100).toFixed(2); }
  function totals() {
    var a = C.get(), sub = 0, sh = 0;
    a.forEach(function (it) { var q = it.qty || 1; sub += cents(C.num(it.price)) * q; sh += cents(C.num(it.ship)) * q; });
    return { a: a, sub: sub, sh: sh, tot: sub + sh };
  }
  function saveOrder(rows, tries) {
    return fetch(cfg.SUPABASE_URL + '/rest/v1/order_requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY, Prefer: 'return=minimal' },
      body: JSON.stringify(rows)
    }).then(function (r) { if (!r.ok) throw new Error('bad'); }).catch(function (err) {
      if (tries > 1) return new Promise(function (res) { setTimeout(res, 1500); }).then(function () { return saveOrder(rows, tries - 1); });
      throw err;
    });
  }
  function initPayPal() {
    var box = document.getElementById('paypal-box'); if (!box || !cfg.PAYPAL_CLIENT_ID) { if (box) box.hidden = true; return; }
    var s = document.createElement('script');
    s.src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(cfg.PAYPAL_CLIENT_ID) + '&currency=USD&intent=capture&components=buttons&disable-funding=venmo,paylater';
    s.onerror = function () { box.innerHTML = '<p class="pp-load">Online payment is not available right now. Please send an order request below or use WhatsApp.</p>'; };
    s.onload = function () {
      if (!window.paypal || !paypal.Buttons) { s.onerror(); return; }
      var ref = 'C' + Date.now().toString(36).toUpperCase();
      box.innerHTML = '';
      paypal.Buttons({
        style: { layout: 'vertical', shape: 'pill', label: 'pay', height: 48 },
        onClick: function (data, actions) {
          if (val('website')) return actions.reject();
          if (!form.checkValidity()) { msg.textContent = 'Please fill your name, email, country and delivery address first.'; form.reportValidity && form.reportValidity(); return actions.reject(); }
          msg.textContent = ''; return actions.resolve();
        },
        createOrder: function (data, actions) {
          var t = totals();
          return actions.order.create({
            purchase_units: [{
              reference_id: ref, custom_id: ref, description: 'Style Of Life order ' + ref,
              amount: { currency_code: 'USD', value: usd(t.tot), breakdown: { item_total: { currency_code: 'USD', value: usd(t.sub) }, shipping: { currency_code: 'USD', value: usd(t.sh) } } },
              items: t.a.map(function (it) { return { name: String((it.name || 'Item') + (it.variant ? ' - ' + it.variant : '')).slice(0, 127), sku: String(it.sku || '').slice(0, 127), quantity: String(it.qty || 1), unit_amount: { currency_code: 'USD', value: usd(cents(C.num(it.price))) }, category: 'PHYSICAL_GOODS' }; })
            }],
            application_context: { shipping_preference: 'NO_SHIPPING', brand_name: 'Style Of Life', user_action: 'PAY_NOW' }
          });
        },
        onApprove: function (data, actions) {
          msg.textContent = 'Confirming your payment…';
          return actions.order.capture().then(function (d) {
            var t = totals(), a = t.a;
            var cap = ((((d.purchase_units || [])[0] || {}).payments || {}).captures || [])[0] || {};
            var capId = cap.id || d.id;
            var paidNote = 'PAID with PayPal $' + usd(t.tot) + ' (capture ' + capId + ', order ' + d.id + ')';
            var rows = a.map(function (it, i) {
              var note = 'Cart ' + ref + (a.length > 1 ? ' (' + a.length + ' items)' : '') + (it.qty > 1 ? '. Quantity: ' + it.qty : '') + '. ' + paidNote + (val('note') ? '. ' + val('note') : '');
              var row = { sku: it.sku || 'NA', product_name: it.name || 'NA', metal: it.variant || null, size: it.size || null, customer_name: val('name'), email: val('email'), whatsapp: val('whatsapp') || null, country: val('country'), address: val('address') || null, note: note };
              if (i === 0) { row.amount = t.tot / 100; row.external_id = String(capId); }
              return row;
            });
            var lines = a.map(function (it) { return it.name + ' (' + it.sku + ')' + (it.variant ? ', ' + it.variant : '') + (it.size ? ', size ' + it.size : '') + ', qty ' + (it.qty || 1); });
            track('Purchase', 'purchase', a, t.tot / 100, { transaction_id: String(capId) }, String(capId));
            function finish(saved) {
              C.set([]); wrap.hidden = true; done.hidden = false;
              document.getElementById('cart-ref').textContent = ref;
              document.getElementById('done-title').textContent = 'Thank you, your payment is received.';
              document.getElementById('done-text').textContent = saved ? 'We will start making your piece and send tracking details to your email.' : 'Your payment went through. If you do not hear from us within a day, message us on WhatsApp with this reference.';
              var pp = document.getElementById('cart-paypal'); if (pp) pp.hidden = true;
              var wa = document.getElementById('cart-wa');
              wa.href = wa.dataset.base + '?text=' + encodeURIComponent('Hi, I just paid on your website (ref ' + ref + ', PayPal ' + capId + '). Items: ' + lines.join('; ') + '. Total: $' + usd(t.tot) + '. Name: ' + val('name') + '.');
              done.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            return saveOrder(rows, 3).then(function () { finish(true); }, function () { finish(false); });
          });
        },
        onError: function (err) { var m = ''; try { m = String((err && (err.message || err.name)) || err || '').replace(/\s+/g, ' ').slice(0, 300); } catch (x) {} try { console.error('PayPal error', err); } catch (x) {} msg.textContent = 'The payment could not be completed. You were not charged. Please try again, or send an order request below.' + (m ? ' (' + m + ')' : ''); },
        onCancel: function () { msg.textContent = 'Payment cancelled. Your bag is saved.'; }
      }).render('#paypal-box');
    };
    document.head.appendChild(s);
  }
  draw(); initPayPal();
})();
