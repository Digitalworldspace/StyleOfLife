// ---- Scroll reveal (re-callable: safe to run again after new content is added) ----
window.SOL_initReveal = function(){
  try{
    var els = document.querySelectorAll('.reveal:not([data-reveal-bound]), .reveal-stagger:not([data-reveal-bound])');
    if(!('IntersectionObserver' in window)){
      els.forEach(function(el){ el.classList.add('is-visible'); el.setAttribute('data-reveal-bound','1'); });
      return;
    }
    if(!window.SOL_revealIO){
      window.SOL_revealIO = new IntersectionObserver(function(entries){
        entries.forEach(function(entry){
          if(entry.isIntersecting){
            entry.target.classList.add('is-visible');
            window.SOL_revealIO.unobserve(entry.target);
          }
        });
      }, { threshold: 0.15, rootMargin: '0px 0px -60px 0px' });
    }
    els.forEach(function(el){ el.setAttribute('data-reveal-bound','1'); window.SOL_revealIO.observe(el); });
  }catch(e){
    document.querySelectorAll('.reveal, .reveal-stagger').forEach(function(el){ el.classList.add('is-visible'); });
  }
};

// ---- Video / YouTube autoplay-on-scroll (re-callable for dynamically added cards) ----
window.SOL_initVideoAutoplay = function(){
  function ytSrc(id,ctl){return 'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&mute=1&loop=1&playlist='+id+'&controls='+ctl+'&playsinline=1&rel=0&modestbranding=1&enablejsapi=1';}
  function cmd(f,fn){try{f.contentWindow.postMessage(JSON.stringify({event:'command',func:fn,args:''}),'*');}catch(e){}}
  function load(el){
    if(el.tagName==='IFRAME'){ if(!el.getAttribute('src')){ el.src=ytSrc(el.dataset.yt, el.dataset.controls||'1'); } }
    else { if(!el.getAttribute('src')){ el.src=el.dataset.src; } el.muted=true; var p=el.play(); if(p&&p.catch){p.catch(function(){});} }
  }
  var els=document.querySelectorAll('iframe[data-yt]:not([data-vid-bound]), video[data-src]:not([data-vid-bound])');
  if(!els.length) return;
  if(!('IntersectionObserver' in window)){ els.forEach(function(el){load(el); el.setAttribute('data-vid-bound','1');}); return; }
  if(!window.SOL_videoIO){
    window.SOL_videoIO=new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        var el=en.target, on=en.isIntersecting, loaded=!!el.getAttribute('src');
        if(el.tagName==='VIDEO'){ if(on){load(el);} else if(loaded){el.pause();} }
        else if(on){ if(!loaded){load(el);} else {cmd(el,'playVideo');} }
        else if(loaded){ cmd(el,'pauseVideo'); }
      });
    },{threshold:0.35});
  }
  els.forEach(function(el){ el.setAttribute('data-vid-bound','1'); window.SOL_videoIO.observe(el); });
};

// Run both once for whatever is already in the page on load
window.SOL_initReveal();
window.SOL_initVideoAutoplay();

// ---- Hero header video rotator (started by render.js with the list from the database) ----
window.SOL_startHero = function(items){
  var box=document.querySelector('[data-items]'); if(!box || !items || !items.length) return;
  if(box.getAttribute('data-started')) return; box.setAttribute('data-started','1');
  var gap=parseInt(box.dataset.interval||'7000',10), base=box.dataset.base||'';
  var slots=box.querySelectorAll('.hslot'), label=document.getElementById('heroLabel'), cta=document.getElementById('heroCta');
  var cur=0, front=0;
  function ysrc(id){return 'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&mute=1&loop=1&playlist='+id+'&controls=0&playsinline=1&rel=0&modestbranding=1&enablejsapi=1';}
  function cmd(f,fn,a){try{f.contentWindow.postMessage(JSON.stringify({event:'command',func:fn,args:a||''}),'*');}catch(e){}}
  function load(slot,it){
    var f=slot.querySelector('iframe'), v=slot.querySelector('video');
    if(it[0]==='y'){ v.pause(); v.removeAttribute('src'); v.style.display='none'; f.style.display='block'; f.src=ysrc(it[1]); }
    else { f.src='about:blank'; f.style.display='none'; v.style.display='block'; v.muted=true; v.src=base+it[1]+'.mp4'; }
  }
  function play(slot,it){
    if(it[0]==='y'){ var f=slot.querySelector('iframe'); cmd(f,'seekTo',[0,true]); cmd(f,'playVideo'); }
    else { var v=slot.querySelector('video'); try{v.currentTime=0;}catch(e){} var p=v.play(); if(p&&p.catch){p.catch(function(){});} }
  }
  function stop(slot,it){ if(it[0]==='y'){cmd(slot.querySelector('iframe'),'pauseVideo');} else {slot.querySelector('video').pause();} }
  function caption(it){
    label.textContent=it[2];
    var t="Hi Style Of Life, I saw the "+it[2]+" video on your website and I'd like to enquire"+(it[0]==='y'?": https://youtube.com/shorts/"+it[1]:".");
    cta.href='https://wa.me/916352925472?text='+encodeURIComponent(t);
  }
  load(slots[0],items[0]); play(slots[0],items[0]); caption(items[0]);
  if(items.length < 2) return;
  function cycle(){
    var n=(cur+1)%items.length, back=1-front, it=items[n], oldIt=items[cur];
    setTimeout(function(){ load(slots[back],it); }, Math.max(gap-2500, 500));
    setTimeout(function(){
      play(slots[back],it);
      if(it[0]==='y'){ setTimeout(function(){play(slots[back],it);},500); }
      slots[back].classList.add('on'); slots[front].classList.remove('on'); caption(it);
      var oldSlot=slots[front]; setTimeout(function(){stop(oldSlot,oldIt);},900);
      front=back; cur=n; cycle();
    }, gap);
  }
  cycle();
};


// ---- Luxury motion: header shadow on scroll, count-up prices, tilt-free parallax on hero ----
(function(){
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hd = document.querySelector('header');
  function onScroll(){ if(hd) hd.classList.toggle('is-scrolled', window.scrollY > 12); }
  window.addEventListener('scroll', onScroll, {passive:true}); onScroll();

  var nums = document.querySelectorAll('[data-count]');
  function fmt(n){ return '$' + Math.round(n).toLocaleString('en-US'); }
  if(!nums.length) return;
  if(reduce || !('IntersectionObserver' in window)){ nums.forEach(function(el){ el.textContent = fmt(+el.dataset.count); }); return; }
  var io = new IntersectionObserver(function(es){
    es.forEach(function(e){
      if(!e.isIntersecting) return; io.unobserve(e.target);
      var el = e.target, end = +el.dataset.count, t0 = null;
      (function step(t){ if(t0 === null) t0 = t; var k = Math.min(1, (t - t0) / 1400), ease = 1 - Math.pow(1 - k, 3);
        el.textContent = fmt(end * ease); if(k < 1) requestAnimationFrame(step); })(performance.now());
    });
  }, {threshold: .4});
  nums.forEach(function(el){ el.textContent = '$0'; io.observe(el); });
})();

// ---- Side-by-side sections: curtain reveal + gentle parallax on scroll ----
(function(){
  var els = document.querySelectorAll('.dsplit');
  if(!els.length) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce || !('IntersectionObserver' in window)){ els.forEach(function(e){ e.classList.add('in'); }); return; }
  var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } }); }, {threshold:.25});
  els.forEach(function(e){ io.observe(e); });
  var ticking = false;
  function par(){
    ticking = false;
    els.forEach(function(e){
      var r = e.getBoundingClientRect(), vh = window.innerHeight;
      if(r.bottom < 0 || r.top > vh) return;
      var p = ((r.top + r.height / 2) - vh / 2) / vh;      // -1..1 around the middle of the screen
      var img = e.querySelector('.dsplit-img .slot'); if(img) img.style.setProperty('--py', (p * -46).toFixed(1) + 'px');
    });
  }
  window.addEventListener('scroll', function(){ if(!ticking){ ticking = true; requestAnimationFrame(par); } }, {passive:true});
  window.addEventListener('resize', par); par();
})();

// ---- Christmas touches: snow + offer strip, switched off automatically after data-xmas-until ----
(function(){
  try{
    var now = new Date(), on = false;
    if(now >= new Date(2026,11,11)){ document.querySelectorAll('.xmas-until').forEach(function(el){ el.style.display = 'none'; }); } // HK-20261126-2: Dec 10 text hides itself from Dec 11
    document.querySelectorAll('[data-xmas-text-until]').forEach(function(el){
      var e2 = new Date(el.getAttribute('data-xmas-text-until') + 'T23:59:59');
      if(now > e2 && el.getAttribute('data-after')){ el.textContent = el.getAttribute('data-after'); }
    });
    var els = document.querySelectorAll('[data-xmas-until]');
    els.forEach(function(el){
      var end = new Date(el.getAttribute('data-xmas-until') + 'T23:59:59');
      if(now > end){ el.parentNode.removeChild(el); } else { on = true; }
    });
    var snow = document.querySelector('.snow');
    if(!on || !snow) return;
    var n = window.innerWidth < 760 ? 18 : 34, h = '';
    for(var k = 0; k < n; k++){
      var sz = 8 + Math.random() * 12, d = 7 + Math.random() * 9;
      h += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;font-size:' + sz.toFixed(0) + 'px;animation-duration:' + d.toFixed(1) + 's;animation-delay:-' + (Math.random() * d).toFixed(1) + 's;--dx:' + ((Math.random() - .5) * 90).toFixed(0) + 'px">&#10053;</i>';
    }
    snow.innerHTML = h;
  }catch(e){}
})();

// ---- Simple privacy-friendly visit counter (no cookies, no personal data) ----
(function(){
  try{
    var c = window.SOL_CONFIG; if(!c || !c.SUPABASE_URL || /^\/admin/.test(location.pathname) || /admin\.html/.test(location.pathname)) return;
    if(/bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)) return;
    var isNew = false;
    try{ if(!localStorage.getItem('sol_v')){ localStorage.setItem('sol_v','1'); isNew = true; } }catch(e){}
    var src = 'direct', ref = document.referrer, q = location.search;
    var m = q.match(/[?&]utm_source=([^&]+)/);
    if(m) src = decodeURIComponent(m[1]).toLowerCase();
    else if(/fbclid=/.test(q)) src = 'facebook';
    else if(ref){ try{ var h = new URL(ref).hostname.replace(/^www\./,''); if(h && h !== location.hostname.replace(/^www\./,'')) src = h; else src = 'internal'; }catch(e){} }
    var TZ={'Asia/Calcutta':'IN','Asia/Kolkata':'IN','Asia/Dubai':'AE','Asia/Karachi':'PK','Asia/Dhaka':'BD','Asia/Colombo':'LK','Asia/Kathmandu':'NP','Asia/Singapore':'SG','Asia/Hong_Kong':'HK','Asia/Tokyo':'JP','Asia/Seoul':'KR','Asia/Shanghai':'CN','Asia/Manila':'PH','Asia/Bangkok':'TH','Asia/Jakarta':'ID','Asia/Riyadh':'SA','Asia/Qatar':'QA','Asia/Kuwait':'KW','Asia/Muscat':'OM','Asia/Jerusalem':'IL','Europe/London':'GB','Europe/Dublin':'IE','Europe/Stockholm':'SE','Europe/Berlin':'DE','Europe/Paris':'FR','Europe/Madrid':'ES','Europe/Rome':'IT','Europe/Amsterdam':'NL','Europe/Brussels':'BE','Europe/Zurich':'CH','Europe/Vienna':'AT','Europe/Oslo':'NO','Europe/Copenhagen':'DK','Europe/Helsinki':'FI','Europe/Warsaw':'PL','Europe/Lisbon':'PT','Europe/Athens':'GR','Europe/Istanbul':'TR','Europe/Moscow':'RU','Europe/Kiev':'UA','Europe/Kyiv':'UA','Australia/Sydney':'AU','Australia/Melbourne':'AU','Australia/Perth':'AU','Australia/Brisbane':'AU','Pacific/Auckland':'NZ','America/Toronto':'CA','America/Vancouver':'CA','America/Edmonton':'CA','America/Halifax':'CA','America/Winnipeg':'CA','America/Mexico_City':'MX','America/Sao_Paulo':'BR','America/Argentina/Buenos_Aires':'AR','America/Bogota':'CO','America/Santiago':'CL','America/Lima':'PE','Africa/Johannesburg':'ZA','Africa/Lagos':'NG','Africa/Nairobi':'KE','Africa/Cairo':'EG','Africa/Casablanca':'MA'};
    var ctry = 'XX';
    try{ var tzn = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; ctry = TZ[tzn] || (/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Indiana|Boise|Kentucky)/.test(tzn) || /^US\//.test(tzn) || tzn==='Pacific/Honolulu' ? 'US' : ''); if(!ctry){ var lm = (navigator.language||'').match(/-([A-Za-z]{2})$/); ctry = lm ? lm[1].toUpperCase() : 'XX'; } }catch(e){}
    var dev = window.matchMedia('(max-width:760px)').matches ? 'mobile' : 'desktop';
    fetch(c.SUPABASE_URL + '/rest/v1/rpc/track_visit', {
      method:'POST', keepalive:true,
      headers:{'Content-Type':'application/json', apikey:c.SUPABASE_ANON_KEY, Authorization:'Bearer '+c.SUPABASE_ANON_KEY},
      body: JSON.stringify({p_path: location.pathname, p_source: src, p_device: dev, p_new: isNew, p_country: ctry})
    }).catch(function(){});
  }catch(e){}
})();

/* 20 Dec 2026 (owner): phone menu. The menu button in the header opens a slide-in list of the page links
   and the categories; Esc, the close button, the shade or a link closes it. */
(function(){
  var btn = document.querySelector('.m-menu'); if(!btn) return;
  var drawer = null;
  var CATS = [['Bracelets', '/diamond-bracelets.html'], ['Initial Necklaces', '/diamond-initial-necklaces.html'], ['Necklaces', '/diamond-necklaces.html'], ['Earrings', '/diamond-earrings.html'], ['Rings', '/lab-grown-diamond-rings.html'], ['All Jewelry', '/jewelry.html']];
  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function build(){
    // 25 Dec 2026: the header now also lists the main categories (for Google sitelinks); in this menu they stay under
    // "Shop by category" only, so no link shows twice
    var catHref = CATS.map(function(c){ return c[1]; });
    var main = [].filter.call(document.querySelectorAll('header .navlinks a'), function(a){ return catHref.indexOf(a.getAttribute('href')) < 0; })
      .map(function(a){ return '<a href="' + esc(a.getAttribute('href')) + '">' + esc(a.textContent.trim()) + '</a>'; }).join('');
    drawer = document.createElement('div');
    drawer.className = 'm-drawer'; drawer.id = 'm-drawer';
    drawer.innerHTML = '<div class="m-back" data-close="1"></div>' +
      '<div class="m-panel" role="dialog" aria-modal="true" aria-label="Menu">' +
      '<div class="m-head"><b>Style Of Life</b><button type="button" class="m-close" data-close="1" aria-label="Close menu">&times;</button></div>' +
      '<nav class="m-links" aria-label="Pages">' + main + '</nav>' +
      '<div class="m-sub">Shop by category</div>' +
      '<nav class="m-links" aria-label="Categories">' + CATS.map(function(c){ return '<a href="' + c[1] + '">' + c[0] + '</a>'; }).join('') + '</nav>' +
      '<a class="m-wa" href="https://wa.me/916352925472" target="_blank" rel="noopener">Chat on WhatsApp</a></div>';
    document.body.appendChild(drawer);
    drawer.addEventListener('click', function(e){ if(e.target.closest('[data-close]') || e.target.closest('a')) close(); });
  }
  function open(){
    if(!drawer) build();
    drawer.classList.add('on'); document.body.classList.add('m-open'); btn.setAttribute('aria-expanded', 'true');
    var c = drawer.querySelector('.m-close'); if(c) c.focus();
  }
  function close(){
    if(!drawer) return;
    drawer.classList.remove('on'); document.body.classList.remove('m-open'); btn.setAttribute('aria-expanded', 'false');
  }
  btn.addEventListener('click', function(){ if(drawer && drawer.classList.contains('on')) close(); else open(); });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && drawer && drawer.classList.contains('on')){ close(); btn.focus(); } });
})();

/* 20 Dec 2026 (owner): top bar shows one message at a time, with arrows; it moves on every 4 seconds.
   The texts stay as they are in the page or as set in admin (Banner & Discount); repeated texts are shown once. */
(function(){
  var bar = document.querySelector('.promo-bar'); if(!bar) return;
  var track = bar.querySelector('.promo-track'); if(!track) return;
  var cur = 0, timer = null;
  function list(){
    var seen = {}, out = [];
    [].forEach.call(track.querySelectorAll('span'), function(sp){
      var t = sp.textContent.replace(/\s+/g, ' ').trim();
      if(!t || seen[t] || sp.style.display === 'none') return;
      seen[t] = 1; out.push(sp);
    });
    return out;
  }
  function show(i){
    var l = list(); if(!l.length) return;
    cur = (i + l.length) % l.length;
    [].forEach.call(track.querySelectorAll('span.pb-on'), function(sp){ sp.classList.remove('pb-on'); });
    l[cur].classList.add('pb-on');
  }
  function arrow(cls, label, txt, d){
    var b = document.createElement('button'); b.type = 'button'; b.className = 'pb-arrow ' + cls; b.setAttribute('aria-label', label); b.innerHTML = txt;
    b.addEventListener('click', function(){ show(cur + d); restart(); });
    bar.appendChild(b);
  }
  function restart(){ clearInterval(timer); timer = setInterval(function(){ if(!document.hidden) show(cur + 1); }, 4000); }
  arrow('pb-prev', 'Previous message', '&#8249;', -1);
  arrow('pb-next', 'Next message', '&#8250;', 1);
  track.setAttribute('aria-live', 'polite');
  bar.classList.add('pb-ready');
  show(0); restart();
})();
