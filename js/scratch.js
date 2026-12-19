/* Scratch-to-reveal card: reveals a lucky 3%, 4% or 5% off for orders placed on WhatsApp (owner decision 2026-12-09, was a fixed 5% from 2026-11-24) plus the real gift perks. No data is collected or stored on a server.
   1) Bracelet product pages: card under the price (.scratch-slot).
   2) Home page: popup once per visit for visitors who arrive from an ad link (fbclid, gclid or paid utm params). */
(function(){
  'use strict';
  var WA='https://wa.me/916352925472';
  function ev(n,p){ try{ if(typeof gtag==='function'){ p=p||{}; p.transport_type='beacon'; gtag('event',n,p); } }catch(e){} }
  // Christmas scratch: shown only until the end of Christmas Day
  function xmasSeason(){ return new Date() < new Date(2026,11,26); }
  function perks(){
    var li=['Tracked delivery worldwide','Gift box included','Made to order: 7 to 8 days manufacturing, then 7 to 10 working days delivery'];
    return '<ul>'+li.map(function(t){return '<li>'+t+'</li>';}).join('')+'</ul>';
  }
  function money(n){ return '$'+n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,','); }
  function parse(t){ var m=/\$\s*([\d,]+(?:\.\d+)?)/.exec(t||''); return m?parseFloat(m[1].replace(/,/g,'')):null; }
  // lucky draw: 3%, 4% or 5% off (5% is the top prize); kept for the visit so a reload does not re-roll
  var PCT=(function(){ var v=0; try{ v=parseInt(sessionStorage.getItem('sol_pct'),10); }catch(e){} if(!(v>=3&&v<=5)){ v=3+Math.floor(Math.random()*3); try{ sessionStorage.setItem('sol_pct',String(v)); }catch(e){} } return v; })();
  function off(n){ return Math.round(n*(100-PCT)) /100; }
  // live price: Supabase (same source as the product cards), falls back to the data file; never cached
  function livePrice(sku){
    var C=window.SOL_CONFIG||{};
    function file(){ return fetch('/data/products.json',{cache:'no-store'}).then(function(r){return r.json();}).then(function(l){ for(var i=0;i<l.length;i++){ if(l[i].sku===sku) return l[i]; } return null; }); }
    if(!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY) return file();
    return fetch(C.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/products?select=name,price&is_active=eq.true&sku=eq.'+encodeURIComponent(sku)+'&limit=1',{cache:'no-store',headers:{apikey:C.SUPABASE_ANON_KEY,Authorization:'Bearer '+C.SUPABASE_ANON_KEY}})
      .then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(a){ if(!a.length) throw 0; return a[0]; }).catch(file);
  }
  // random active product with a price (same live source as the product cards); falls back to the data file
  function pick(l){ l=(l||[]).filter(function(p){ return p&&p.name&&p.sku&&parse(p.price); }); return l.length?l[Math.floor(Math.random()*l.length)]:null; }
  function randomProduct(){
    var C=window.SOL_CONFIG||{};
    function file(){ return fetch('/data/products.json',{cache:'no-store'}).then(function(r){return r.json();}).then(pick); }
    if(!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY) return file();
    return fetch(C.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/products?select=name,price,sku&is_active=eq.true&limit=300',{cache:'no-store',headers:{apikey:C.SUPABASE_ANON_KEY,Authorization:'Bearer '+C.SUPABASE_ANON_KEY}})
      .then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(a){ var p=pick(a); if(!p) throw 0; return p; }).catch(file);
  }
  // product page address from the sitemap (page slugs end with the SKU)
  function pageFor(sku){
    return fetch('/sitemap.xml',{cache:'force-cache'}).then(function(r){return r.text();}).then(function(t){
      var m=null, all=t.match(/<loc>[^<]+<\/loc>/g)||[], k=sku.toLowerCase();
      for(var i=0;i<all.length;i++){ var u=all[i].replace(/<\/?loc>/g,''); if(/\/products\//.test(u)&&u.toLowerCase().slice(-(k.length+6))==='-'+k+'.html'){ m=u; break; } }
      return m;
    }).catch(function(){ return null; });
  }
  function setAmt(root,price){
    var a=root.querySelector('.sc-amt'); if(!price) return;
    var h='<s>'+money(price)+'</s> <b>'+money(off(price))+'</b><small>starting price, '+PCT+'% off applied on WhatsApp</small>';
    if(a){ a.innerHTML=h; } else { var t=root.querySelector('.sc-title'); if(t){ var e=document.createElement('p'); e.className='sc-amt'; e.innerHTML=h; (root.querySelector('.sc-for')||t).insertAdjacentElement('afterend',e); } }
  }
  function waLink(msg){ return WA+'?text='+encodeURIComponent(msg); }
  function build(opts){
    var amt='';
    if(opts.price){ amt='<p class="sc-amt"><s>'+money(opts.price)+'</s> <b>'+money(off(opts.price))+'</b><small>'+(opts.priceNote||'from price')+'</small></p>'; }
    var root=document.createElement('div'); root.className='scratch-card';
    root.innerHTML='<div class="sc-under"><b class="sc-title">You won <span class="sc-pct">'+PCT+'%</span> off!</b>'+(opts.label?'<span class="sc-for">'+opts.label+'</span>':'')+amt+
      '<p class="sc-claim">'+(PCT===5?'Top prize! ':PCT===4?'Great luck! ':'Nice! ')+'Claim it when you order on WhatsApp. Lucky draw is 3% to 5%.</p>'+perks()+
      '<a class="btn btn-whatsapp sc-cta" target="_blank" rel="noopener" href="'+(opts.wa||WA)+'">Claim '+PCT+'% off on WhatsApp</a></div>'+
      '<canvas class="sc-foil" aria-hidden="true"></canvas>'+
      '<button type="button" class="sc-reveal">Tap to reveal</button>';
    return root;
  }
  function init(root, onReveal){
    var cv=root.querySelector('.sc-foil'), btn=root.querySelector('.sc-reveal'), done=false;
    var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    function reveal(){ if(done) return; done=true; root.classList.add('revealed'); ev('scratch_reveal'); if(onReveal) onReveal(); }
    btn.addEventListener('click', reveal);
    var probe=null; try{ probe=cv.getContext&&cv.getContext('2d'); }catch(e){}
    if(reduce||!probe){ reveal(); return; }
    var ctx, W, H, last=null, moves=0;
    function paint(){
      var r=root.getBoundingClientRect(); W=cv.width=Math.max(120,Math.round(r.width)); H=cv.height=Math.max(80,Math.round(r.height));
      ctx=cv.getContext('2d');
      var g=ctx.createLinearGradient(0,0,W,H); g.addColorStop(0,'#E7D2A9'); g.addColorStop(.5,'#C9A961'); g.addColorStop(1,'#E9DDBB');
      ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
      ctx.fillStyle='rgba(20,17,13,.78)'; ctx.font='600 '+Math.round(Math.min(W/11,22))+'px Georgia,serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText('SCRATCH TO REVEAL', W/2, H/2-10); ctx.font='500 '+Math.round(Math.min(W/20,13))+'px sans-serif'; ctx.fillText('your Christmas gift', W/2, H/2+14);
    }
    paint();
    function pos(e){ var r=cv.getBoundingClientRect(); return {x:(e.clientX-r.left)*W/r.width, y:(e.clientY-r.top)*H/r.height}; }
    function scratch(e){
      var p=pos(e); ctx.globalCompositeOperation='destination-out'; ctx.lineCap='round'; ctx.lineWidth=34;
      ctx.beginPath(); if(last){ ctx.moveTo(last.x,last.y); } else { ctx.moveTo(p.x,p.y); } ctx.lineTo(p.x+.1,p.y+.1); ctx.stroke(); last=p;
      if(++moves%6===0) check();
    }
    function check(){
      try{
        var d=ctx.getImageData(0,0,W,H).data, c=0, n=0;
        for(var i=3;i<d.length;i+=64){ n++; if(d[i]<20) c++; }
        if(c/n>.42) reveal();
      }catch(e){ reveal(); }
    }
    var down=false;
    cv.addEventListener('pointerdown',function(e){ down=true; last=null; try{cv.setPointerCapture(e.pointerId);}catch(x){} scratch(e); e.preventDefault(); });
    cv.addEventListener('pointermove',function(e){ if(down){ scratch(e); e.preventDefault(); } });
    function up(){ down=false; last=null; check(); }
    cv.addEventListener('pointerup',up); cv.addEventListener('pointercancel',up);
    window.addEventListener('resize',function(){ if(!done) paint(); });
  }
  // 1) product page card
  function productCard(){
    if(!xmasSeason()) return;
    var slot=document.querySelector('.scratch-slot'); if(!slot) return;
    var pe=document.querySelector('.prod-price'), h=document.querySelector('.prod-info h1'), sk=document.querySelector('.prod-sku');
    var price=pe?parse(pe.textContent):null, name=h?h.textContent.trim():'bracelet', sku=sk?sk.textContent.replace(/^SKU:\s*/,'').trim():'';
    var c=build({price:price, priceNote:'starting price, '+PCT+'% off applied on WhatsApp', wa:waLink('Hi, I won '+PCT+'% off on the website. Bracelet: '+name+(sku?' ('+sku+')':'')+'. Please confirm my price.')});
    slot.appendChild(c); init(c);
    if(sku){ livePrice(sku).then(function(p){ var v=p&&parse(p.price); if(v) setAmt(c,v); }).catch(function(){}); }
  }
  // 2) popup on the home page (the owner's Christmas offer).
  //    19 Dec 2026: a visitor from Google closed it at once, twice (it came 1.5 s after landing, and again in a new tab).
  //    Now it waits until the visitor has looked at the page for 20 seconds, and shows at most once per device in 7 days.
  function fromAd(){ return /[?&](fbclid|gclid|msclkid)=|[?&]utm_medium=(paid|cpc|ppc|social_paid)|[?&]utm_source=(facebook|fb|ig|instagram|meta)/i.test(location.search); }
  var SEEN='sol_scratch_seen', SEEN_MS=7*864e5, NEED_MS=20000;
  function seenRecently(){ try{ if(sessionStorage.getItem('sol_scratch')) return true; var t=parseInt(localStorage.getItem(SEEN),10); return t>0 && Date.now()-t < SEEN_MS; }catch(e){ return false; } }
  function markSeen(){ try{ sessionStorage.setItem('sol_scratch','1'); localStorage.setItem(SEEN,String(Date.now())); }catch(e){} }
  function popup(){
    if(!xmasSeason()) return;
    if(!(location.pathname==='/'||/\/index\.html$/.test(location.pathname))) return;
    if(seenRecently()) return;
    // count only the time the page is really on screen (a hidden tab does not count)
    var acc=0, since=0, timer=null, done=false;
    function arm(){ clearTimeout(timer); if(done||document.hidden) return; since=Date.now(); timer=setTimeout(show, Math.max(0, NEED_MS-acc)); }
    function onVis(){ if(document.hidden){ if(since){ acc+=Date.now()-since; since=0; } clearTimeout(timer); } else arm(); }
    document.addEventListener('visibilitychange', onVis);
    arm();
    function show(){
      if(done) return; done=true; document.removeEventListener('visibilitychange', onVis);
      if(seenRecently()) return; // already shown in another tab meanwhile
      markSeen();
      var ov=document.createElement('div'); ov.className='sc-overlay'; ov.setAttribute('role','dialog'); ov.setAttribute('aria-modal','true'); ov.setAttribute('aria-label','Scratch to reveal your Christmas offer');
      ov.innerHTML='<div class="sc-modal"><button type="button" class="sc-x" aria-label="Close">×</button><p class="sc-brand">STYLE OF LIFE</p><h2>Christmas Scratch Card</h2><p class="sc-sub">Scratch to win 3% to 5% off a Christmas piece picked for you</p><div class="sc-host"></div><a class="sc-shop" href="/jewelry.html">Shop all jewelry</a></div>';
      document.body.appendChild(ov);
      var host=ov.querySelector('.sc-host');
      function mount(o){ var c=build(o); host.appendChild(c); init(c); }
      var fallback={wa:waLink('Hi, I won '+PCT+'% off on the website. Please confirm my price.')};
      try{
        randomProduct().then(function(p){
          var pr=p?parse(p.price):null;
          if(!p||!pr){ mount(fallback); return; }
          mount({price:pr, priceNote:'starting price, '+PCT+'% off applied on WhatsApp', label:p.name, wa:waLink('Hi, I won '+PCT+'% off on the website. Piece: '+p.name+' ('+p.sku+'). Please confirm my price.')});
          pageFor(p.sku).then(function(u){ var a=ov.querySelector('.sc-shop'); if(a&&u){ a.href=u; a.textContent='See this piece'; } });
        }).catch(function(){ mount(fallback); });
      }catch(e){ mount(fallback); }
      function close(){ if(ov.parentNode) ov.parentNode.removeChild(ov); document.removeEventListener('keydown',key); }
      function key(e){ if(e.key==='Escape') close(); }
      ov.querySelector('.sc-x').addEventListener('click',close);
      ov.addEventListener('click',function(e){ if(e.target===ov) close(); });
      document.addEventListener('keydown',key);
      ev('scratch_popup_shown');
    }
  }
  function go(){ productCard(); popup(); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',go); else go();
})();
