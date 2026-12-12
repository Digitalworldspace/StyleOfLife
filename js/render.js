(function(){
  "use strict";
  var WA_NUMBER = "916352925472";
  var ETSY_URL = "https://styleoflifein.etsy.com";
  var CFG = window.SOL_CONFIG || {};
  var HAS_DB = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  var CAT_LABELS = {
    "initial-necklaces": "Initial Necklaces", "necklaces": "Necklaces", "custom-design": "Custom Design", "loose-diamonds": "Loose Diamonds",
    "bracelets": "Bracelets", "rings": "Rings", "earrings": "Earrings", "nose-pins": "Nose Pins", "signature-pieces": "Signature Pieces"
  };
  var CAT_ORDER = ["necklaces", "custom-design", "loose-diamonds", "bracelets", "rings", "earrings", "initial-necklaces", "nose-pins", "signature-pieces"];
  var LAST_CATS = ["initial-necklaces", "nose-pins"];  // shown at the very end; the main jewelry is mixed in "All"
  var MIX = null;  // random order of the main jewelry, picked once per visit

  function esc(s){
    return String(s==null?"":s).replace(/[&<>"']/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
    });
  }
  function labelFor(cat){
    if(CAT_LABELS[cat]) return CAT_LABELS[cat];
    return String(cat).replace(/[-_]/g,' ').replace(/\b\w/g, function(c){return c.toUpperCase();});
  }
  function waLink(text){ return "https://wa.me/"+WA_NUMBER+"?text="+encodeURIComponent(text); }

  // ---- data access: Supabase (read-only, anon key) with local JSON as a safety net ----
  function sbGet(path){
    var base = CFG.SUPABASE_URL.replace(/\/+$/, '');
    return fetch(base + '/rest/v1/' + path, {
      headers: { apikey: CFG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CFG.SUPABASE_ANON_KEY }
    }).then(function(r){ if(!r.ok) throw new Error('db ' + r.status); return r.json(); });
  }
  function localJson(file){
    return fetch(file, {cache:'no-store'}).then(function(r){ if(!r.ok) throw new Error('file'); return r.json(); });
  }

  // normalise a database row or an old-style json row into one shape
  function norm(p){
    return {
      id: p.id, category: p.category, type: p.type || 'photo', name: p.name, sku: p.sku,
      price: p.price, oldPrice: '', description: p.description,
      details: p.details, metal: p.metal, stone: p.stone,
      image: p.image_url || p.image, etsy: p.etsy_url || p.etsy, variants: Array.isArray(p.variants) ? p.variants : [], alt: p.alt || p.name, video: p.video_id || p.video, images: Array.isArray(p.images) ? p.images : []
    };
  }

  function specsHtml(p){
    var out = '';
    if(p.metal || p.stone){
      out += '<ul class="card-specs">';
      if(p.metal) out += '<li><span>Metal</span>'+esc(p.metal)+'</li>';
      if(p.stone) out += '<li><span>Stone</span>'+esc(p.stone)+'</li>';
      out += '</ul>';
    }
    if(p.details){
      var lines = String(p.details).split(/\r?\n/).map(function(l){return l.replace(/^[\s\-•*]+/, '').trim();}).filter(Boolean);
      if(lines.length){
        out += '<ul class="card-details">' + lines.map(function(l){return '<li>'+esc(l)+'</li>';}).join('') + '</ul>';
      }
    }
    return out;
  }
  function money(v){
    v = String(v == null ? '' : v).trim();
    return /^[\d.,]+$/.test(v) ? '$' + v : v;
  }
  function priceHtml(p){
    p = Object.assign({}, p, {price: money(p.price), oldPrice: ''});
    if(!p.price && !p.oldPrice) return '<div class="price price-ask"><span class="p-from">Price</span><span class="p-amt p-ask">On request</span></div>';
    var m = String(p.price||'').match(/^\s*(from|starting at|starts at)?\s*(.*)$/i);
    var pre = m && m[1] ? m[1] : '', amt = m ? m[2] : String(p.price||'');
    return '<div class="price">' + (p.oldPrice ? '<s class="old-price">'+esc(p.oldPrice)+'</s>' : '') +
      '<span class="p-from">' + esc(pre || 'Price') + '</span><span class="p-amt">' + esc(amt) + '</span><i class="p-rule"></i></div>';
  }
  function variantsHtml(p){
    if(!p.variants || !p.variants.length) return '';
    return '<div class="vars"><span class="vars-l">' + (p.category === 'loose-diamonds' ? 'Carat' : 'Metal') + '</span><div class="vars-pills">' + p.variants.map(function(v, i){
      return '<button type="button" class="vp' + (i === 0 ? ' on' : '') + '" data-i="' + i + '" data-price="' + esc(money(v.price)) + '">' + esc(v.label) + '</button>';
    }).join('') + '</div></div>';
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('.vp'); if(!b) return;
    var card = b.closest('.card'); if(!card) return;
    var price = card.querySelector('.price'); if(!price) return;
    card.querySelectorAll('.vp').forEach(function(x){ x.classList.toggle('on', x === b); });
    var from = price.querySelector('.p-from'), amt = price.querySelector('.p-amt'), old = price.querySelector('.old-price');
    if(!price.hasAttribute('data-def-amt')){ price.setAttribute('data-def-amt', amt.textContent); price.setAttribute('data-def-from', from.textContent); }
    function fit(){ amt.classList.toggle('long', amt.textContent.length > 12); }
    if(b.getAttribute('data-i') === '0'){ amt.textContent = price.getAttribute('data-def-amt'); from.textContent = price.getAttribute('data-def-from'); if(old) old.style.display = ''; }
    else { amt.textContent = b.getAttribute('data-price'); from.textContent = 'Price'; if(old) old.style.display = 'none'; }
    fit();
  });
  function cartBtn(p, cls){
    if(!p || p.type === 'video' || !window.SOLCart) return '';
    var v = (p.variants || []).filter(function(x){ return x && x.label; })[0];
    var pr = v ? money(v.price) : money(p.price);
    if(!/\d/.test(String(pr || ''))) return '';
    pr = String(pr).replace(/^\s*(from|starting at|starts at)\s*/i, '');
    var img = (p.images && p.images[0]) || p.image || '';
    if(img && typeof img === 'object') img = img.url || img.src || '';
    return '<button type="button" class="btn btn-sm card-add bag-btn ' + (cls || '') + '" data-sku="' + esc(p.sku || '') + '" data-name="' + esc(p.name) + '" data-img="' + esc(img) + '" data-url="/products/' + esc(resolveSlug(p)) + '.html" data-variant="' + esc(v ? v.label : '') + '" data-price="' + esc(pr) + '" data-ship="' + esc(v && v.ship ? v.ship : '') + '"><span class="bt">Add to bag</span><span class="bk" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></button>';
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest && e.target.closest('.card-add'); if(!b || !window.SOLCart) return;
    SOLCart.add({ sku: b.dataset.sku, name: b.dataset.name, img: b.dataset.img, url: b.dataset.url, variant: b.dataset.variant, price: b.dataset.price, ship: b.dataset.ship, qty: 1 });
    try{ SOLCart.badge(); }catch(err){}
    SOLCart.pop(b);
  });
  function ctasHtml(p, hasMore){
    var ref = p.name + (p.sku ? ' (' + p.sku + ')' : '') + (p.type==='video' && p.video ? ' - https://youtube.com/shorts/'+p.video : '');
    if(p.type === 'video'){
      var chat = "Hi Style Of Life, I just saw the " + ref + " on your website. I love it! Could you please share the price, sizing and options?";
      return '<div class="card-ctas"><a class="btn btn-whatsapp btn-sm" href="'+waLink(chat)+'" target="_blank" rel="noopener">Chat with us on WhatsApp</a></div>';
    }
    var enquire = "Hi Style Of Life, I'd like to enquire about the " + ref + ".";
    return '<div class="card-ctas">'+ cartBtn(p) +
      (cartBtn(p) ? '' : '<a class="btn btn-whatsapp btn-sm" href="'+waLink(enquire)+'" target="_blank" rel="noopener">Enquire on WhatsApp</a>')+
      (hasMore ? '<div class="card-links">'+pageLink(p)+'<a class="card-link" href="'+esc(p.etsy || ETSY_URL)+'" target="_blank" rel="noopener">View on Etsy \u2192</a></div>' : '<a class="card-link" href="'+esc(p.etsy || ETSY_URL)+'" target="_blank" rel="noopener">View on Etsy \u2192</a>')+
      '</div>';
  }
  function bodyHtml(p){
    var isVid = p.type === 'video';
    if(isVid){
      return '<div class="card-body"><h3>'+esc(p.name)+'</h3>'+(p.sku ? '<div class="sku-line">SKU: '+esc(p.sku)+'</div>' : '')+
        '<p class="card-chat">Love this piece? Tell us what you like, and we will share the price, sizing and options with you personally on WhatsApp.</p>'+ctasHtml(p)+'</div>';
    }
    return '<div class="card-body"><h3>'+esc(p.name)+'</h3>'+
      (p.sku ? '<div class="sku-line">SKU: '+esc(p.sku)+'</div>' : '')+
      priceHtml(p)+ctasHtml(p, true)+'</div>';
  }
  var slotN = 0;
  function slotHtml(p){
    var n = slotN++;
    var attrs = n === 0 ? ' fetchpriority="high"' : (n < 2 ? '' : ' loading="lazy" decoding="async"');
    return '<div class="slot">' + (p.image ? '<img src="'+esc(p.image)+'" alt="'+esc(p.alt)+'"'+attrs+'>' : '') + '</div>';
  }
  function photoCard(p){
    return '<div class="card"><div class="card-art card-art-photo">'+slotHtml(p)+'</div>'+bodyHtml(p)+'</div>';
  }
  function videoCard(p){
    return '<div class="card"><div class="vwrap"><iframe data-yt="'+esc(p.video)+'" title="'+esc(p.name)+'" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>'+bodyHtml(p)+'</div>';
  }

  var SLUGS = null;
  function slugOf(p){
    var s = String(p.name||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,70).replace(/-+$/,'');
    var k = String(p.sku||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    return s + (p.sku ? '-' + k : '');
  }
  function resolveSlug(p){
    var s = slugOf(p);
    if(!SLUGS || SLUGS.indexOf(s) > -1) return s;
    var k = String(p.sku||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    if(k){ for(var i = 0; i < SLUGS.length; i++){ var t = SLUGS[i]; if(t.length > k.length && t.slice(-(k.length + 1)) === '-' + k) return t; } }
    return s;
  }
  function pageLink(p){
    if(!SLUGS) return '';
    var s = resolveSlug(p);
    return SLUGS.indexOf(s) > -1 ? '<a class="card-link" href="/products/'+s+'.html">Full details \u2192</a>' : '';
  }
  function renderCatalog(products){
    if(SLUGS === null && window.fetch){
      fetch('/products/slugs.json').then(function(r){ return r.ok ? r.json() : []; }).catch(function(){ return []; })
        .then(function(a){ SLUGS = Array.isArray(a) ? a : []; renderCatalog2(products); });
      return;
    }
    renderCatalog2(products);
  }
  function renderCatalog2(products){
    var container = document.getElementById('product-catalog');
    if(!container) return;
    if(!products || !products.length){
      container.innerHTML = '<p class="catalog-loading reveal is-visible">New pieces are on their way — message us on WhatsApp for the latest collection.</p>';
      return;
    }
    ALL = products; ACTIVE = 'all'; QUERY = '';
    seoItemList(products);
    buildTools();
    drawCatalog();
  }

  var ALL = [], ACTIVE = 'all', QUERY = '';

  // Search engines read this list of products (built from the live catalog, so it is always current)
  function seoItemList(products){
    try{
      var num = function(s){ var m = String(s||'').replace(/,/g,'').match(/[0-9]+(\.[0-9]+)?/); return m ? parseFloat(m[0]) : null; };
      var items = [], pos = 0;
      products.forEach(function(p){
        if(p.type === 'video' || !p.etsy) return;
        var prices = (p.variants||[]).map(function(v){ return num(v.price); }).filter(function(x){ return x; });
        if(!prices.length){ var one = num(p.price); if(one) prices = [one]; }
        if(!prices.length) return;
        var prod = {'@type':'Product', name:p.name, sku:p.sku || undefined, description:(p.description||'').slice(0,300) || undefined,
          brand:{'@type':'Brand', name:'Style Of Life'}, category:labelFor(p.category),
          offers:{'@type':'AggregateOffer', priceCurrency:'USD', lowPrice:Math.min.apply(null,prices).toFixed(2), highPrice:Math.max.apply(null,prices).toFixed(2),
            offerCount:prices.length, availability:'https://schema.org/InStock', url:p.etsy}};
        if(p.image) prod.image = p.image;
        items.push({'@type':'ListItem', position:++pos, item:prod});
      });
      if(!items.length) return;
      var old = document.getElementById('ld-itemlist'); if(old) old.remove();
      var s = document.createElement('script'); s.type = 'application/ld+json'; s.id = 'ld-itemlist';
      s.text = JSON.stringify({'@context':'https://schema.org', '@type':'ItemList', name:'Style Of Life jewelry collection', itemListElement:items});
      document.head.appendChild(s);
    }catch(e){}
  }

  function catList(){
    var byCat = {}, order = [];
    ALL.forEach(function(p){ byCat[p.category] = (byCat[p.category] || 0) + 1; });
    CAT_ORDER.forEach(function(c){ if(byCat[c]) order.push(c); });
    Object.keys(byCat).forEach(function(c){ if(order.indexOf(c) === -1) order.push(c); });
    return order.map(function(c){ return {key:c, n:byCat[c]}; });
  }

  function buildTools(){
    var box = document.getElementById('catalog-tools');
    if(!box) return;
    var chips = '<button type="button" class="chip is-on" data-cat="all">All <span>'+ALL.length+'</span></button>';
    catList().forEach(function(c){ chips += '<button type="button" class="chip" data-cat="'+esc(c.key)+'">'+esc(labelFor(c.key))+' <span>'+c.n+'</span></button>'; });
    box.innerHTML =
      '<label class="search-box"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'+
      '<input type="search" id="catalog-search" placeholder="Search bracelet, necklace, ring\u2026" autocomplete="off" aria-label="Search jewelry"></label>'+
      '<div class="chips" role="tablist" aria-label="Jewelry categories">'+chips+'</div>';
    var inp = box.querySelector('#catalog-search');
    inp.addEventListener('input', function(){ QUERY = inp.value.trim().toLowerCase(); drawCatalog(); });
    box.querySelector('.chips').addEventListener('click', function(e){
      var b = e.target.closest('.chip'); if(!b) return;
      ACTIVE = b.getAttribute('data-cat');
      Array.prototype.forEach.call(box.querySelectorAll('.chip'), function(x){ x.classList.toggle('is-on', x === b); });
      drawCatalog();
    });
  }

  function matches(p){
    if(!QUERY) return true;
    var hay = [p.name, p.sku, p.metal, p.stone, p.description, p.details, labelFor(p.category)].join(' ').toLowerCase();
    return QUERY.split(/\s+/).every(function(w){ return hay.indexOf(w) !== -1; });
  }

  function drawCatalog(){
    var container = document.getElementById('product-catalog');
    var byCat = {};
    ALL.forEach(function(p){
      if(ACTIVE !== 'all' && p.category !== ACTIVE) return;
      if(!matches(p)) return;
      (byCat[p.category] = byCat[p.category] || []).push(p);
    });
    var order = catList().map(function(c){ return c.key; }).filter(function(c){ return byCat[c]; });
    var html = '';
    if(ACTIVE === 'all' && !QUERY){
      if(!MIX){
        MIX = ALL.filter(function(p){ return LAST_CATS.indexOf(p.category) === -1 && p.type !== 'video'; });
        for(var i = MIX.length - 1; i > 0; i--){ var j = Math.floor(Math.random() * (i + 1)); var tmp = MIX[i]; MIX[i] = MIX[j]; MIX[j] = tmp; }
      }
      if(MIX.length){
        html += '<div class="cat-head reveal" id="all-jewelry">Jewelry</div>\n<div class="grid4 reveal-stagger" style="margin-bottom:56px;">\n';
        MIX.forEach(function(p){ html += photoCard(p) + '\n'; });
        html += '</div>\n';
      }
      order = order.filter(function(c){ return LAST_CATS.indexOf(c) !== -1; });
    }
    order.forEach(function(cat){
      var items = byCat[cat];
      var hasVideo = items.some(function(p){ return p.type === 'video'; });
      html += '<div class="cat-head reveal" id="'+esc(cat)+'">'+esc(labelFor(cat))+'</div>\n';
      html += '<div class="'+(hasVideo ? 'grid-4v' : 'grid4')+' reveal-stagger" style="margin-bottom:56px;">\n';
      items.forEach(function(p){ html += (p.type === 'video' ? videoCard(p) : photoCard(p)) + '\n'; });
      html += '</div>\n';
    });
    if(!order.length){
      html = '<p class="catalog-loading reveal is-visible">No pieces match your search. Message us on <a href="'+waLink('Hi Style Of Life, I am looking for: '+(QUERY||'a custom piece'))+'" target="_blank" rel="noopener">WhatsApp</a> and we will make it for you.</p>';
    }
    container.removeAttribute('data-loading');
    container.innerHTML = html;
    if(window.SOL_initReveal) window.SOL_initReveal();
    if(window.SOL_initVideoAutoplay) window.SOL_initVideoAutoplay();
  }

  function loadCatalog(){
    if(!document.getElementById('product-catalog')) return;
    var get = HAS_DB
      ? sbGet('products?select=*&is_active=eq.true&order=sort_order.asc,created_at.asc')
          .catch(function(){ return localJson('data/products.json'); })
      : localJson('data/products.json');
    get.then(function(rows){ renderCatalog(rows.map(norm)); })
       .catch(function(){
         document.getElementById('product-catalog').innerHTML =
           '<p class="catalog-loading reveal is-visible">We could not load the collection right now — please message us on WhatsApp, or refresh the page.</p>';
       });
  }

  // ---- promo banner + badge ----
  function applyBanner(b){
    if(!b) return;
    var bar = document.querySelector('.promo-bar');
    if(bar){
      if(b.promoEnabled === false){ bar.style.display = 'none'; }
      else {
        // Fill only the 4-span pattern (text, sub 1, text, sub 2). Spans marked .xmas-after keep their own
        // text, so the sub 1 slot always lands on the .xmas-until span and still hides itself from Dec 11.
        [].filter.call(bar.querySelectorAll('.promo-track span'), function(sp){ return !sp.classList.contains('xmas-after'); }).forEach(function(sp, i){
          var slot = i % 4;
          if(slot === 0 || slot === 2) sp.textContent = '✦ ' + b.promoText + ' ✦';
          else if(slot === 1){ if(b.promoSubText1 && !/dec(ember)?\.? ?10/i.test(b.promoSubText1)) sp.textContent = b.promoSubText1; } // HK-20261211-1: keep the span's own text when the stored sub text is the past Dec 10 line
          else sp.textContent = b.promoSubText2;
        });
      }
    }
    var badge = document.querySelector('.discount-badge');
    if(badge){
      if(b.badgeEnabled === false){ badge.style.display = 'none'; }
      else {
        var span = badge.querySelector('span'), small = badge.querySelector('small');
        if(span) span.textContent = b.badgeText;
        if(small) small.textContent = b.badgeSubText;
      }
    }
  }
  function loadBanner(){
    if(!document.querySelector('.promo-bar') && !document.querySelector('.discount-badge')) return;
    var get = HAS_DB
      ? sbGet('site_settings?select=value&key=eq.promo').then(function(r){ if(!r.length) throw new Error('none'); return r[0].value; })
          .catch(function(){ return localJson('data/banners.json'); })
      : localJson('data/banners.json');
    get.then(applyBanner).catch(function(){ /* keep the markup already in the page */ });
  }

  // ---- site photos (logo, side-by-side sections, about photo) come from Supabase; nothing is stored in GitHub ----
  function applySlots(rows){
    var map = {};
    (rows || []).forEach(function(x){ if(x && x.url) map[x.key] = x; });
    document.querySelectorAll('[data-slot]').forEach(function(el){
      var x = map[el.getAttribute('data-slot')];
      if(!x || el.querySelector('img')) return;
      var im = document.createElement('img');
      im.alt = x.alt || el.getAttribute('data-alt') || ''; im.src = x.url; im.decoding = 'async';
      el.appendChild(im); el.classList.add('has');
      if(el.getAttribute('data-slot')==='hero-banner'){
        var hb=el.closest('.hero-banner');
        hb && hb.style.setProperty('--hb-img','url("'+x.url+'")');
        var setAr=function(){ if(hb && im.naturalWidth) hb.style.setProperty('--hb-ar', im.naturalWidth+' / '+im.naturalHeight); };
        im.addEventListener('load', setAr);
        // separate phone banner (uploaded in admin as "HOME PAGE BANNER - PHONE"): used on narrow screens
        var mob = map['hero-banner-mobile'], mq = window.matchMedia ? window.matchMedia('(max-width:760px)') : null;
        var pick = function(){
          var u = (mob && mq && mq.matches) ? mob.url : x.url;
          if(im.getAttribute('src') !== u){ im.src = u; }
          hb && hb.style.setProperty('--hb-img','url("'+u+'")');
          if(im.complete) setAr();
        };
        pick();
        if(mob && mq){ if(mq.addEventListener) mq.addEventListener('change', pick); else if(mq.addListener) mq.addListener(pick); }
      }
    });
    if(map.logo){
      document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]').forEach(function(l){ l.remove(); });
      ['icon','apple-touch-icon'].forEach(function(rel){ var l = document.createElement('link'); l.rel = rel; l.href = map.logo.url; document.head.appendChild(l); });
    }
  }
  function loadSlots(){
    if(!document.querySelector('[data-slot]') || !HAS_DB) return;
    sbGet('site_images?select=*').then(applySlots).catch(function(){});
  }

  // ---- trending carousel ----
  function loadTrending(){
    var track = document.getElementById('trTrack');
    if(!track) return;
    var get = HAS_DB
      ? sbGet('products?select=*&is_active=eq.true&order=sort_order.asc,created_at.asc').catch(function(){ return localJson('data/products.json'); })
      : localJson('data/products.json');
    var slugsP = (SLUGS !== null || !window.fetch) ? Promise.resolve() : fetch('/products/slugs.json').then(function(r){ return r.ok ? r.json() : []; }).catch(function(){ return []; }).then(function(a){ SLUGS = Array.isArray(a) ? a : []; });
    Promise.all([get, slugsP]).then(function(res){
      var rows = res[0];
      var items = rows.map(norm).filter(function(p){ return p.type !== 'video'; }).slice(0, 14);
      if(!items.length){ track.innerHTML = '<p class="catalog-loading">New pieces are on their way. Message us on WhatsApp for the latest collection.</p>'; return; }
      track.innerHTML = items.map(function(p){
        var m = String(p.price||'').match(/^\s*(from|starting at|starts at)?\s*(.*)$/i), amt = m ? m[2] : p.price;
        var enq = "Hi Style Of Life, I'd like to enquire about the " + p.name + (p.sku ? ' (' + p.sku + ')' : '') + '.';
        return '<div class="tr-card">' + '<div class="tr-img">' + (p.oldPrice ? '<span class="tr-badge">SALE</span>' : '') + slotHtml(p) + '</div>' +
          '<div class="tr-body"><div class="tr-name" title="'+esc(p.name)+'">'+esc(p.name)+'</div>' +
          '<div class="tr-price">' + (amt ? (p.oldPrice ? '<s>'+esc(p.oldPrice)+'</s>' : '') + '<small>From</small>' + esc(amt) : '<small>Price on request</small>') + '</div>' +
          (cartBtn(p, 'tr-add') || '<a class="btn btn-whatsapp btn-sm" href="'+waLink(enq)+'" target="_blank" rel="noopener">Enquire on WhatsApp</a>') + (pageLink(p) ? '<div class="tr-more">'+pageLink(p)+'</div>' : '') + '</div></div>';
      }).join('');
      initCarousel(track);
    }).catch(function(){ track.innerHTML = ''; });
  }
  function initCarousel(track){
    var wrap = track.parentNode, prev = wrap.querySelector('.tr-prev'), next = wrap.querySelector('.tr-next'), timer = null;
    function step(dir){
      var card = track.querySelector('.tr-card'); if(!card) return;
      var w = card.getBoundingClientRect().width + 20;
      if(dir > 0 && track.scrollLeft + track.clientWidth >= track.scrollWidth - 4) track.scrollTo({left:0});
      else if(dir < 0 && track.scrollLeft <= 4) track.scrollTo({left:track.scrollWidth});
      else track.scrollBy({left:dir * w});
    }
    prev.onclick = function(){ step(-1); }; next.onclick = function(){ step(1); };
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function play(){ if(reduce || timer) return; timer = setInterval(function(){ step(1); }, 4200); }
    function stop(){ clearInterval(timer); timer = null; }
    wrap.addEventListener('mouseenter', stop); wrap.addEventListener('mouseleave', play);
    wrap.addEventListener('touchstart', stop, {passive:true}); wrap.addEventListener('touchend', function(){ setTimeout(play, 6000); }, {passive:true});
    play();
  }

  // ---- reviews ----
  function starStr(n){ n = Math.max(0, Math.min(5, Math.round(n))); return '\u2605'.repeat(n) + '\u2606'.repeat(5 - n); }
  function cardHtml(r){
      return '<article class="rev-card reveal"><div class="rev-stars">' + starStr(r.rating) + '</div>' +
        (r.title ? '<h4>' + esc(r.title) + '</h4>' : '') +
        '<p>&ldquo;' + esc(r.body) + '&rdquo;</p>' +
        '<div class="rev-who"><span><strong>' + esc(r.name) + '</strong>' + (r.location ? ' · ' + esc(r.location) : '') + '</span><span class="src">' + esc(r.source || 'Website') + '</span></div>' +
        (r.proof_url ? '<a class="proof" href="' + esc(r.proof_url) + '" target="_blank" rel="noopener">View source</a>' : '') + '</article>';
    }
  function renderReviews(rows){
    var list = document.getElementById('reviewList');
    if(!list) return;
    if(!rows || !rows.length){ list.innerHTML = ''; return; }
    var sum = rows.reduce(function(t, r){ return t + (Number(r.rating) || 0); }, 0);
    var avg = sum / rows.length;
    var a = document.getElementById('revAvg'), st = document.getElementById('revStars'), c = document.getElementById('revCount');
    if(a) a.textContent = avg.toFixed(1);
    if(st) st.textContent = starStr(avg);
    if(c) c.textContent = 'Average of ' + rows.length + ' review' + (rows.length === 1 ? '' : 's') + ' · Rated 5.0 on Etsy';
    list.innerHTML = rows.map(cardHtml).join('');
    list.classList.remove('rev-marquee'); list.style.removeProperty('--rev-n');
    if(rows.length >= 4 && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)){
      var cards = rows.map(function(r, i){ return cardHtml(r).replace('class="rev-card reveal', 'class="rev-card reveal'); });
      function track(arr, cls){
        var one = arr.join('');
        return '<div class="rev-row"><div class="rev-track ' + cls + '">' + one + one.replace(/<article class="rev-card reveal/g, '<article aria-hidden="true" class="rev-card reveal') + '</div></div>';
      }
      list.innerHTML = track(cards, 'to-left') + track(cards.slice().reverse(), 'to-right');
      list.classList.add('rev-marquee'); list.style.setProperty('--rev-n', Math.max(rows.length, 5));
    }
    if(window.SOL_initReveal) window.SOL_initReveal();
  }
  function loadReviews(){
    if(!document.getElementById('reviewList')) return;
    var get = HAS_DB
      ? sbGet('reviews?select=*&is_approved=eq.true&order=sort_order.asc,created_at.desc').catch(function(){ return localJson('data/reviews.json'); })
      : localJson('data/reviews.json');
    get.then(renderReviews).catch(function(){});
  }
  function initReviewForm(){
    var f = document.getElementById('revForm');
    if(!f) return;
    var msg = document.getElementById('rf-msg'), btn = document.getElementById('rf-btn');
    function say(t, ok){ msg.textContent = t; msg.className = 'rev-msg ' + (ok ? 'ok' : 'bad'); }
    if(!HAS_DB){ f.style.display = 'none'; return; }
    f.addEventListener('submit', function(e){
      e.preventDefault();
      var rate = f.querySelector('input[name="rf-rate"]:checked');
      var body = {
        p_name: document.getElementById('rf-name').value, p_location: document.getElementById('rf-loc').value,
        p_rating: rate ? parseInt(rate.value, 10) : 5, p_body: document.getElementById('rf-body').value, p_source: document.getElementById('rf-src').value
      };
      btn.disabled = true; say('', true);
      fetch(CFG.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/rpc/submit_review', {
        method: 'POST', headers: { apikey: CFG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CFG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function(r){ return r.json(); }).then(function(r){
        btn.disabled = false;
        if(r && r.ok){ say('Thank you! Your review will appear after we approve it.', true); f.reset(); }
        else say((r && r.error) || 'Could not send your review. Please try again.', false);
      }).catch(function(){ btn.disabled = false; say('Could not send your review. Please try again.', false); });
    });
  }

  loadCatalog();
  loadBanner();
  loadReviews();
  initReviewForm();
  loadSlots();
  loadTrending();
})();
