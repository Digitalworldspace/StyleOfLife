/* Photo viewer for product pages (owner, 13 Dec 2026): tap a photo to see it big, swipe between photos,
   pinch or double-tap to zoom, swipe down, press back, Esc or the cross to close. No library, no tracking. */
(function () {
  'use strict';
  var main = document.getElementById('pmain');
  if (!main) return;
  var thumbs = [].slice.call(document.querySelectorAll('.prod-thumbs .pt'));
  var list = thumbs.length ? thumbs.map(function (b) { return b.getAttribute('data-src'); }) : [main.getAttribute('src')];
  list = list.filter(function (u) { return !!u; });
  if (!list.length) return;
  var n = list.length;
  var altBase = (main.getAttribute('alt') || 'Product photo').replace(/, photo \d+ of \d+$/, '');

  function curIndex() {
    for (var i = 0; i < thumbs.length; i++) if (thumbs[i].classList.contains('on')) return i;
    var k = list.indexOf(main.getAttribute('src'));
    return k < 0 ? 0 : k;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---- open from the product photo: a tap opens it, a swipe still changes the photo on the page ----
  var zb = document.createElement('button');
  zb.type = 'button'; zb.className = 'lb-open'; zb.setAttribute('aria-label', 'View photo full screen');
  zb.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M10.5 7.5v6M7.5 10.5h6"/></svg>';
  main.parentNode.appendChild(zb);
  main.style.cursor = 'zoom-in';
  var tx = null, ty = null, moved = false;
  main.addEventListener('touchstart', function (e) { var t = e.touches[0]; tx = t.clientX; ty = t.clientY; moved = false; }, { passive: true });
  main.addEventListener('touchmove', function (e) { if (tx === null) return; var t = e.touches[0]; if (Math.abs(t.clientX - tx) > 10 || Math.abs(t.clientY - ty) > 10) moved = true; }, { passive: true });
  main.addEventListener('click', function () { if (moved) { moved = false; return; } open(curIndex()); });
  zb.addEventListener('click', function () { open(curIndex()); });

  // ---- viewer ----
  var lb = null, stage, track, slides = [], countEl, xBtn, idx = 0, W = 0, H = 0, isOpen = false, pushed = false, lastFocus = null;
  var z = { s: 1, x: 0, y: 0 };
  var lastTouchAt = 0; // phones also send mouse events after a tap; ignore those so a double-tap zooms only once

  function build() {
    lb = document.createElement('div');
    lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', 'Photo viewer');
    lb.innerHTML = '<div class="lb-stage"><div class="lb-track"></div></div>' +
      '<div class="lb-top"><span class="lb-count"></span><button type="button" class="lb-x" aria-label="Close photo viewer">×</button></div>' +
      (n > 1 ? '<button type="button" class="lb-arr lb-prev" aria-label="Previous photo">‹</button><button type="button" class="lb-arr lb-next" aria-label="Next photo">›</button>' : '') +
      '<p class="lb-tip">' + (n > 1 ? 'Swipe for more photos · ' : '') + 'Pinch or double-tap to zoom</p>';
    document.body.appendChild(lb);
    stage = lb.querySelector('.lb-stage'); track = lb.querySelector('.lb-track');
    countEl = lb.querySelector('.lb-count'); xBtn = lb.querySelector('.lb-x');
    list.forEach(function (u, i) {
      var s = document.createElement('div'); s.className = 'lb-slide';
      var im = document.createElement('img'); im.alt = altBase + ', photo ' + (i + 1) + ' of ' + n; im.decoding = 'async'; im.draggable = false;
      im.setAttribute('data-src', u);
      s.appendChild(im); track.appendChild(s); slides.push(im);
    });
    xBtn.addEventListener('click', function () { close(); });
    var pv = lb.querySelector('.lb-prev'), nx = lb.querySelector('.lb-next');
    if (pv) pv.addEventListener('click', function () { go(idx - 1, true); });
    if (nx) nx.addEventListener('click', function () { go(idx + 1, true); });
    bindTouch(); bindMouse();
    window.addEventListener('resize', function () { if (isOpen) { measure(); setTrack(0, false); reset(false); } });
  }
  function measure() { W = stage.clientWidth || window.innerWidth; H = stage.clientHeight || window.innerHeight; }
  function load(i) { var im = slides[i]; if (im && !im.getAttribute('src')) im.src = im.getAttribute('data-src'); }
  function setTrack(px, anim) {
    track.style.transition = anim ? 'transform .3s cubic-bezier(.2,.7,.2,1)' : 'none';
    track.style.transform = 'translate3d(' + (-idx * W + px) + 'px,0,0)';
  }
  function cur() { return slides[idx]; }
  function apply(anim) {
    var im = cur(); if (!im) return;
    im.style.transition = anim ? 'transform .25s ease-out' : 'none';
    im.style.transform = (z.s === 1 && !z.x && !z.y) ? '' : 'translate3d(' + z.x + 'px,' + z.y + 'px,0) scale(' + z.s + ')';
  }
  function bound() {
    var im = cur(); if (!im) return;
    var w = im.offsetWidth * z.s, h = im.offsetHeight * z.s;
    var mx = Math.max(0, (w - W) / 2), my = Math.max(0, (h - H) / 2);
    z.x = clamp(z.x, -mx, mx); z.y = clamp(z.y, -my, my);
  }
  function reset(anim) { z.s = 1; z.x = 0; z.y = 0; apply(anim); }
  function zoomAt(px, py) {
    if (z.s > 1) { reset(true); return; }
    var r = stage.getBoundingClientRect();
    z.s = 2.5; z.x = (r.left + r.width / 2 - px) * (z.s - 1); z.y = (r.top + r.height / 2 - py) * (z.s - 1);
    bound(); apply(true);
  }
  function go(i, anim) {
    if (i < 0 || i >= n) { setTrack(0, true); return; }
    if (i !== idx) { reset(false); }
    idx = i; load(idx); load(idx + 1); load(idx - 1);
    setTrack(0, anim);
    countEl.textContent = n > 1 ? (idx + 1) + ' / ' + n : '';
    var pv = lb.querySelector('.lb-prev'), nx = lb.querySelector('.lb-next');
    if (pv) pv.disabled = idx === 0;
    if (nx) nx.disabled = idx === n - 1;
  }
  function open(i) {
    if (!lb) build();
    if (isOpen) return;
    isOpen = true; lastFocus = document.activeElement;
    document.documentElement.classList.add('lb-lock');
    lb.classList.add('on');
    measure(); idx = clamp(i, 0, n - 1); go(idx, false);
    try { history.pushState({ solLightbox: 1 }, ''); pushed = true; } catch (e) { pushed = false; }
    try { xBtn.focus({ preventScroll: true }); } catch (e) {}
    document.addEventListener('keydown', onKey);
    try { if (typeof gtag === 'function') gtag('event', 'photo_viewer_open', { page_path: location.pathname }); } catch (e) {}
  }
  function close(fromHistory) {
    if (!isOpen) return;
    isOpen = false;
    reset(false);
    lb.classList.remove('on');
    document.documentElement.classList.remove('lb-lock');
    document.removeEventListener('keydown', onKey);
    if (pushed && !fromHistory) { pushed = false; try { history.back(); } catch (e) {} }
    pushed = false;
    // show the same photo on the page
    if (thumbs[idx] && !thumbs[idx].classList.contains('on')) thumbs[idx].click();
    try { if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }
  window.addEventListener('popstate', function () { if (isOpen) close(true); });
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1, true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1, true); }
  }

  // ---- touch: swipe left/right, swipe down to close, pinch and double-tap to zoom, drag when zoomed ----
  function dist(t) { var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx * dx + dy * dy); }
  function mid(t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 }; }
  function bindTouch() {
    var mode = null, sx = 0, sy = 0, lx = 0, lt = 0, vx = 0, x0 = 0, y0 = 0, d0 = 1, s0 = 1, m0 = null, lastTap = 0, tapX = 0, tapY = 0;
    stage.addEventListener('touchstart', function (e) {
      lastTouchAt = Date.now();
      if (e.touches.length === 2) { mode = 'pinch'; d0 = dist(e.touches) || 1; s0 = z.s; x0 = z.x; y0 = z.y; m0 = mid(e.touches); return; }
      if (e.touches.length !== 1) return;
      var t = e.touches[0]; sx = lx = t.clientX; sy = t.clientY; lt = Date.now(); vx = 0; x0 = z.x; y0 = z.y;
      mode = z.s > 1 ? 'pan' : null;
    }, { passive: true });
    stage.addEventListener('touchmove', function (e) {
      if (!isOpen) return;
      e.preventDefault();
      if (mode === 'pinch' && e.touches.length === 2) {
        var m = mid(e.touches);
        z.s = clamp(s0 * dist(e.touches) / d0, 1, 4); z.x = x0 + (m.x - m0.x); z.y = y0 + (m.y - m0.y);
        bound(); apply(false); return;
      }
      if (e.touches.length !== 1) return;
      var t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (mode === 'pan') { z.x = x0 + dx; z.y = y0 + dy; bound(); apply(false); return; }
      if (!mode) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; mode = Math.abs(dx) >= Math.abs(dy) ? 'swipe' : 'down'; }
      var now = Date.now(); vx = (t.clientX - lx) / Math.max(1, now - lt); lx = t.clientX; lt = now;
      if (mode === 'swipe') { var edge = (idx === 0 && dx > 0) || (idx === n - 1 && dx < 0); setTrack(edge ? dx / 3 : dx, false); }
      else if (mode === 'down') { var im = cur(); if (im) { im.style.transition = 'none'; im.style.transform = 'translate3d(0,' + Math.max(0, dy) + 'px,0)'; } }
    }, { passive: false });
    stage.addEventListener('touchend', function (e) {
      if (mode === 'pinch') {
        if (e.touches.length === 1) { var r = e.touches[0]; sx = r.clientX; sy = r.clientY; x0 = z.x; y0 = z.y; mode = z.s > 1 ? 'pan' : null; return; }
        if (z.s < 1.05) reset(true);
        mode = null; return;
      }
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      var tap = Math.abs(dx) < 8 && Math.abs(dy) < 8;
      if (tap) {
        var now = Date.now();
        if (now - lastTap < 320 && Math.abs(t.clientX - tapX) < 30 && Math.abs(t.clientY - tapY) < 30) { zoomAt(t.clientX, t.clientY); lastTap = 0; }
        else { lastTap = now; tapX = t.clientX; tapY = t.clientY; }
      } else if (mode === 'swipe') {
        if ((dx < -W * 0.18 || vx < -0.35) && idx < n - 1) go(idx + 1, true);
        else if ((dx > W * 0.18 || vx > 0.35) && idx > 0) go(idx - 1, true);
        else setTrack(0, true);
      } else if (mode === 'down') {
        if (dy > 110) { close(); }
        else { var im = cur(); if (im) { im.style.transition = 'transform .2s ease-out'; im.style.transform = ''; } }
      }
      mode = null;
    }, { passive: true });
    stage.addEventListener('touchcancel', function () { mode = null; setTrack(0, true); if (z.s <= 1) reset(true); }, { passive: true });
  }
  // ---- mouse: double-click to zoom, drag when zoomed ----
  function bindMouse() {
    var drag = false, sx = 0, sy = 0, x0 = 0, y0 = 0;
    stage.addEventListener('dblclick', function (e) { if (Date.now() - lastTouchAt < 1000) return; zoomAt(e.clientX, e.clientY); });
    stage.addEventListener('mousedown', function (e) { if (z.s <= 1 || Date.now() - lastTouchAt < 1000) return; drag = true; sx = e.clientX; sy = e.clientY; x0 = z.x; y0 = z.y; e.preventDefault(); });
    window.addEventListener('mousemove', function (e) { if (!drag) return; z.x = x0 + e.clientX - sx; z.y = y0 + e.clientY - sy; bound(); apply(false); });
    window.addEventListener('mouseup', function () { drag = false; });
  }
})();
