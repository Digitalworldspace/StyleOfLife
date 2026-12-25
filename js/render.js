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
      image: p.image_url || p.image, etsy: p.etsy_url || p.etsy, variants: Array.isArray(p.variants) ? p.variants : [], alt: p.alt || p.name, video: p.video_id || p.video, images: Array.isArray(p.images) ? p.images : [], created: p.created_at || ''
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
  function cartBtn(p, cls, vv){
    if(!p || p.type === 'video' || !window.SOLCart) return '';
    var v = vv || (p.variants || []).filter(function(x){ return x && x.label; })[0];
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
  function ctasHtml(p, hasMore, vv){
    var ref = p.name + (p.sku ? ' (' + p.sku + ')' : '') + (p.type==='video' && p.video ? ' - https://youtube.com/shorts/'+p.video : '');
    if(p.type === 'video'){
      var chat = "Hi Style Of Life, I just saw the " + ref + " on your website. I love it! Could you please share the price, sizing and options?";
      return '<div class="card-ctas"><a class="btn btn-whatsapp btn-sm" href="'+waLink(chat)+'" target="_blank" rel="noopener">Chat with us on WhatsApp</a></div>';
    }
    var enquire = "Hi Style Of Life, I'd like to enquire about the " + ref + ".";
    var cb = cartBtn(p, '', vv);
    return '<div class="card-ctas">'+ cb +
      (cb ? '' : '<a class="btn btn-whatsapp btn-sm" href="'+waLink(enquire)+'" target="_blank" rel="noopener">Enquire on WhatsApp</a>')+
      // 20 Dec 2026 (owner): no "View on Etsy" on the cards; the card links to its own page on this website
      (pageLink(p) ? '<div class="card-links">'+pageLink(p)+'</div>' : '')+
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
      container.innerHTML = '<p class="catalog-loading">New pieces are on their way — message us on WhatsApp for the latest collection.</p>';
      return;
    }
    ALL = products;
    seoItemList(products);
    shopInit();
  }

  var ALL = [];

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

  // =====================================================================
  //  Shop filters (owner, 13 Dec 2026): Amazon-style filters at the side on a computer,
  //  a full-screen filter panel on a phone. Stone, metal, price and delivery are checked
  //  option by option, so "Moissanite + 14K Gold" only shows pieces that have that exact option.
  // =====================================================================
  var STONES = [['lab-grown-diamond', 'Lab Grown Diamond'], ['moissanite', 'Moissanite'], ['american-diamond', 'American Diamond (simulant)'], ['colorstone', 'Colorstone'], ['plain-metal', 'Plain metal, no stone']];
  var METALS = [['925-silver', '925 Sterling Silver'], ['9k-gold', '9K Gold'], ['14k-gold', '14K Gold'], ['18k-gold', '18K Gold'], ['alloy', 'Alloy']];
  var PRICES = [['0-100', 'Under $100', 0, 100], ['100-500', '$100 to $500', 100, 500], ['500-1000', '$500 to $1,000', 500, 1000], ['1000-2500', '$1,000 to $2,500', 1000, 2500], ['2500-', '$2,500 and above', 2500, Infinity]];
  var SORTS = [['featured', 'Featured'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['new', 'Newest arrivals']];
  var F = { cat: [], stone: [], metal: [], price: [], min: '', max: '', free: false, sort: 'featured', q: '' };
  var ORDER_IX = null, sfOpen = false, sfPushed = false;

  function numOf(s){ var m = String(s == null ? '' : s).replace(/,/g, '').match(/[0-9]+(\.[0-9]+)?/); return m ? parseFloat(m[0]) : null; }
  function stonesIn(t){
    t = String(t || ''); var o = [];
    if(/american diamond|^\s*AD\b/i.test(t)) o.push('american-diamond');
    if(/lab[\s-]*grown/i.test(t)) o.push('lab-grown-diamond');
    if(/moissanite/i.test(t)) o.push('moissanite');
    if(/colou?rstone|gemstone|sapphire|ruby|emerald|topaz|amethyst/i.test(t)) o.push('colorstone');
    return o;
  }
  function metalsIn(t){
    t = String(t || ''); var o = [];
    if(/925|sterling|\bsilver\b/i.test(t)) o.push('925-silver');
    if(/\b9\s?k\b/i.test(t)) o.push('9k-gold');
    if(/\b14\s?k\b/i.test(t)) o.push('14k-gold');
    if(/\b18\s?k\b/i.test(t)) o.push('18k-gold');
    if(/\balloy\b/i.test(t)) o.push('alloy');
    return o;
  }
  // every way a piece can be bought: its options, or the piece itself when it has none
  function offersOf(p){
    if(p._offers) return p._offers;
    var plain = /^\s*none\b|plain metal|polished metal/i.test(p.stone || '');
    var base = plain ? ['plain-metal'] : stonesIn(p.stone).filter(function(s){ return s !== 'american-diamond'; });
    var vs = (p.variants || []).filter(function(v){ return v && v.label; });
    p._offers = vs.length ? vs.map(function(v){
      var st = stonesIn(v.label), mt = metalsIn(v.label);
      return { v: v, price: numOf(v.price), stones: st.length ? st : base, metals: mt.length ? mt : metalsIn(p.metal), free: !(numOf(v.ship) > 0) };
    }) : [{ v: null, price: numOf(p.price), stones: base, metals: metalsIn(p.metal), free: true }];
    return p._offers;
  }
  function anyIn(a, b){ for(var i = 0; i < a.length; i++){ if(b.indexOf(a[i]) !== -1) return true; } return false; }
  function offerOk(o, f){
    if(f.stone.length && !anyIn(o.stones, f.stone)) return false;
    if(f.metal.length && !anyIn(o.metals, f.metal)) return false;
    if(f.price.length || f.min !== '' || f.max !== ''){
      if(o.price == null) return false;
      if(f.price.length && !PRICES.some(function(r){ return f.price.indexOf(r[0]) !== -1 && o.price >= r[2] && o.price < r[3]; })) return false;
      if(f.min !== '' && o.price < +f.min) return false;
      if(f.max !== '' && o.price > +f.max) return false;
    }
    if(f.free && !o.free) return false;
    return true;
  }
  function textOk(p, q){
    if(!q) return true;
    var hay = [p.name, p.sku, p.metal, p.stone, p.description, p.details, labelFor(p.category), (p.variants || []).map(function(v){ return v && v.label; }).join(' ')].join(' ').toLowerCase();
    return q.split(/\s+/).every(function(w){ return hay.indexOf(w) !== -1; });
  }
  function matchOffers(p, f){
    if(f.cat.length && f.cat.indexOf(p.category) === -1) return null;
    if(!textOk(p, f.q)) return null;
    var m = offersOf(p).filter(function(o){ return offerOk(o, f); });
    return m.length ? m : null;
  }
  function optFilters(f){ return !!(f.stone.length || f.metal.length || f.price.length || f.min !== '' || f.max !== '' || f.free); }
  function countWith(g, val){
    var f = { cat: F.cat, stone: F.stone, metal: F.metal, price: F.price, min: F.min, max: F.max, free: F.free, q: F.q };
    if(g === 'free') f.free = true; else f[g] = [val];
    if(g === 'price'){ f.min = ''; f.max = ''; }
    var n = 0; ALL.forEach(function(p){ if(matchOffers(p, f)) n++; }); return n;
  }
  function activeCount(){ return F.cat.length + F.stone.length + F.metal.length + F.price.length + (F.min !== '' || F.max !== '' ? 1 : 0) + (F.free ? 1 : 0); }

  // ---- URL: filters stay in the address, so a filtered page can be shared and old #category links still work ----
  function readUrl(){
    var q = new URLSearchParams(location.search), list = function(k){ return (q.get(k) || '').split(',').filter(Boolean); };
    var cats = catList().map(function(c){ return c.key; });
    F.cat = list('cat').filter(function(c){ return cats.indexOf(c) !== -1; });
    F.stone = list('stone').filter(function(s){ return STONES.some(function(x){ return x[0] === s; }); });
    F.metal = list('metal').filter(function(s){ return METALS.some(function(x){ return x[0] === s; }); });
    F.price = list('price').filter(function(s){ return PRICES.some(function(x){ return x[0] === s; }); });
    F.min = /^\d+$/.test(q.get('min') || '') ? q.get('min') : '';
    F.max = /^\d+$/.test(q.get('max') || '') ? q.get('max') : '';
    F.free = q.get('free') === '1';
    F.sort = SORTS.some(function(s){ return s[0] === q.get('sort'); }) ? q.get('sort') : 'featured';
    F.q = (q.get('q') || '').trim().toLowerCase().slice(0, 80);
    var h = decodeURIComponent((location.hash || '').slice(1));
    if(h && cats.indexOf(h) !== -1 && !F.cat.length) F.cat = [h];
  }
  function writeUrl(){
    var q = new URLSearchParams();
    ['cat', 'stone', 'metal', 'price'].forEach(function(k){ if(F[k].length) q.set(k, F[k].join(',')); });
    if(F.min !== '') q.set('min', F.min); if(F.max !== '') q.set('max', F.max);
    if(F.free) q.set('free', '1'); if(F.sort !== 'featured') q.set('sort', F.sort); if(F.q) q.set('q', F.q);
    var s = q.toString();
    try{ history.replaceState(history.state, '', location.pathname + (s ? '?' + s : '')); }catch(e){}
  }

  function sortList(rows){
    if(!ORDER_IX){
      // featured: the main jewelry mixed once per visit, initial necklaces and nose pins after it (same as before)
      var mix = ALL.filter(function(p){ return LAST_CATS.indexOf(p.category) === -1; });
      for(var i = mix.length - 1; i > 0; i--){ var j = Math.floor(Math.random() * (i + 1)); var t = mix[i]; mix[i] = mix[j]; mix[j] = t; }
      var rest = []; LAST_CATS.forEach(function(c){ ALL.forEach(function(p){ if(p.category === c) rest.push(p); }); });
      ORDER_IX = new Map(); mix.concat(rest).forEach(function(p, k){ ORDER_IX.set(p, k); });
    }
    var low = function(r){ var ps = r.offers.map(function(o){ return o.price; }).filter(function(x){ return x != null; }); return ps.length ? Math.min.apply(null, ps) : null; };
    rows.forEach(function(r){ r.low = low(r); });
    return rows.sort(function(a, b){
      if(F.sort === 'price-asc' || F.sort === 'price-desc'){
        if(a.low == null && b.low == null) return ORDER_IX.get(a.p) - ORDER_IX.get(b.p);
        if(a.low == null) return 1; if(b.low == null) return -1;
        return F.sort === 'price-asc' ? a.low - b.low : b.low - a.low;
      }
      if(F.sort === 'new') return String(b.p.created || '').localeCompare(String(a.p.created || ''));
      return ORDER_IX.get(a.p) - ORDER_IX.get(b.p);
    });
  }
  function shopCard(p, v){
    var slug = resolveSlug(p), href = SLUGS && SLUGS.indexOf(slug) > -1 ? '/products/' + slug + '.html' : '';
    var art = href ? '<a class="card-art card-art-photo" href="' + href + '" aria-label="' + esc(p.name) + '">' + slotHtml(p) + '</a>' : '<div class="card-art card-art-photo">' + slotHtml(p) + '</div>';
    return '<div class="card">' + art + '<div class="card-body"><h3>' + (href ? '<a href="' + href + '">' + esc(p.name) + '</a>' : esc(p.name)) + '</h3>' +
      (p.sku ? '<div class="sku-line">SKU: ' + esc(p.sku) + '</div>' : '') + (v && v.label ? '<div class="opt-line">' + esc(v.label) + '</div>' : '') +
      priceHtml(p) + ctasHtml(p, true, v) + '</div></div>';
  }
  function optRow(g, val, text, on, n){
    return '<label class="sf-o"><input type="checkbox" data-g="' + g + '" value="' + esc(val) + '"' + (on ? ' checked' : '') + '><span class="sf-l">' + esc(text) + '</span><span class="sf-n">' + n + '</span></label>';
  }
  function sideHtml(nRes){
    var h = '<div class="sf-head"><b>Filters</b><button type="button" class="sf-x" data-sf="close" aria-label="Close filters">&times;</button></div><div class="sf-body">';
    h += '<div class="sf-g"><h3>Category</h3>' + catList().map(function(c){ var n = countWith('cat', c.key), on = F.cat.indexOf(c.key) !== -1; return (n || on) ? optRow('cat', c.key, labelFor(c.key), on, n) : ''; }).join('') + '</div>';
    h += '<div class="sf-g"><h3>Stone</h3>' + STONES.map(function(s){ var n = countWith('stone', s[0]), on = F.stone.indexOf(s[0]) !== -1; return (n || on) ? optRow('stone', s[0], s[1], on, n) : ''; }).join('') + '</div>';
    h += '<div class="sf-g"><h3>Metal</h3>' + METALS.map(function(s){ var n = countWith('metal', s[0]), on = F.metal.indexOf(s[0]) !== -1; return (n || on) ? optRow('metal', s[0], s[1], on, n) : ''; }).join('') + '</div>';
    h += '<div class="sf-g"><h3>Price</h3>' + PRICES.map(function(s){ var n = countWith('price', s[0]), on = F.price.indexOf(s[0]) !== -1; return (n || on) ? optRow('price', s[0], s[1], on, n) : ''; }).join('') +
      '<div class="sf-range"><label><span>$</span><input type="number" inputmode="numeric" min="0" step="1" placeholder="Min" data-r="min" value="' + esc(F.min) + '" aria-label="Lowest price in dollars"></label><span>to</span>' +
      '<label><span>$</span><input type="number" inputmode="numeric" min="0" step="1" placeholder="Max" data-r="max" value="' + esc(F.max) + '" aria-label="Highest price in dollars"></label><button type="button" class="sf-go" data-sf="go">Go</button></div></div>';
    var nf = countWith('free');
    if(nf || F.free) h += '<div class="sf-g"><h3>Delivery</h3>' + optRow('free', '1', 'Free tracked delivery', F.free, nf) + '</div>';
    h += '</div><div class="sf-foot"><button type="button" class="sf-clear" data-sf="clear">Clear all</button><button type="button" class="sf-show" data-sf="close">Show ' + nRes + ' result' + (nRes === 1 ? '' : 's') + '</button></div>';
    return h;
  }
  function chipsHtml(){
    var c = [];
    F.cat.forEach(function(k){ c.push(['cat', k, labelFor(k)]); });
    F.stone.forEach(function(k){ c.push(['stone', k, (STONES.filter(function(s){ return s[0] === k; })[0] || [k, k])[1]]); });
    F.metal.forEach(function(k){ c.push(['metal', k, (METALS.filter(function(s){ return s[0] === k; })[0] || [k, k])[1]]); });
    F.price.forEach(function(k){ c.push(['price', k, (PRICES.filter(function(s){ return s[0] === k; })[0] || [k, k])[1]]); });
    if(F.min !== '' || F.max !== '') c.push(['range', '', (F.min !== '' ? '$' + F.min : '$0') + ' to ' + (F.max !== '' ? '$' + F.max : 'any')]);
    if(F.free) c.push(['free', '1', 'Free tracked delivery']);
    if(F.q) c.push(['q', '', '"' + F.q + '"']);
    if(!c.length) return '';
    return c.map(function(x){ return '<button type="button" class="af" data-af="' + x[0] + '" data-v="' + esc(x[1]) + '">' + esc(x[2]) + ' <span aria-hidden="true">&times;</span><span class="vh"> remove</span></button>'; }).join('') +
      (c.length > 1 ? '<button type="button" class="af af-all" data-sf="clear">Clear all</button>' : '');
  }
  function shopInit(){
    readUrl();
    var tools = document.getElementById('catalog-tools');
    tools.innerHTML =
      '<div class="sh-top"><label class="search-box"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      '<input type="search" id="catalog-search" placeholder="Search bracelet, necklace, ring…" autocomplete="off" aria-label="Search jewelry"></label></div>' +
      '<div class="sh-bar"><button type="button" class="sh-filter" data-sf="open" aria-controls="shop-filters"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filters<span class="sh-n" id="sh-n"></span></button>' +
      '<span class="sh-count" id="sh-count" aria-live="polite"></span>' +
      '<label class="sh-sort"><span>Sort by</span><select id="sh-sort" aria-label="Sort by">' + SORTS.map(function(s){ return '<option value="' + s[0] + '">' + s[1] + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="chips sh-cats" id="sh-cats" aria-label="Categories"></div>' +
      '<div class="sh-active" id="sh-active"></div>';
    var inp = document.getElementById('catalog-search'), t = null;
    inp.value = F.q;
    // 20 Dec 2026 (owner): the search icon in the phone header opens this page with #search and puts the cursor here
    var goSearch = function(){ if(location.hash === '#search'){ try{ inp.focus({ preventScroll: true }); }catch(e){ inp.focus(); } inp.scrollIntoView({ block: 'center' }); } };
    goSearch(); window.addEventListener('hashchange', goSearch);
    inp.addEventListener('input', function(){ clearTimeout(t); t = setTimeout(function(){ F.q = inp.value.trim().toLowerCase().slice(0, 80); shopRender(); }, 150); });
    document.getElementById('sh-sort').value = F.sort;
    document.getElementById('sh-sort').addEventListener('change', function(){ F.sort = this.value; shopRender(); track('sort', F.sort); });
    document.getElementById('sh-cats').addEventListener('click', function(e){
      var b = e.target.closest('.chip'); if(!b) return;
      var k = b.getAttribute('data-cat'); F.cat = k === 'all' ? [] : [k]; shopRender(); track('cat', k);
    });
    document.getElementById('sh-active').addEventListener('click', onActive);
    tools.addEventListener('click', function(e){ var b = e.target.closest('[data-sf]'); if(b) onSf(b.getAttribute('data-sf')); });
    var side = document.getElementById('shop-filters');
    if(side){
      side.addEventListener('change', function(e){
        var el = e.target, g = el.getAttribute('data-g'); if(!g) return;
        if(g === 'free') F.free = el.checked;
        else { var arr = F[g], i = arr.indexOf(el.value); if(el.checked && i === -1) arr.push(el.value); if(!el.checked && i !== -1) arr.splice(i, 1); }
        shopRender(); track(g, el.value);
      });
      side.addEventListener('click', function(e){ var b = e.target.closest('[data-sf]'); if(b) onSf(b.getAttribute('data-sf')); });
      side.addEventListener('keydown', function(e){ if(e.key === 'Enter' && e.target.getAttribute('data-r')){ e.preventDefault(); onSf('go'); } if(e.key === 'Escape' && sfOpen) onSf('close'); });
    }
    window.addEventListener('popstate', function(){ if(sfOpen){ panel(false, true); writeUrl(); } });
    shopRender();
  }
  function onActive(e){
    var b = e.target.closest('[data-af],[data-sf]'); if(!b) return;
    if(b.getAttribute('data-sf')) return onSf(b.getAttribute('data-sf'));
    var g = b.getAttribute('data-af'), v = b.getAttribute('data-v');
    if(g === 'range'){ F.min = ''; F.max = ''; }
    else if(g === 'free') F.free = false;
    else if(g === 'q'){ F.q = ''; document.getElementById('catalog-search').value = ''; }
    else { var i = F[g].indexOf(v); if(i !== -1) F[g].splice(i, 1); }
    shopRender();
  }
  function onSf(a){
    if(a === 'open') panel(true);
    else if(a === 'close') panel(false);
    else if(a === 'clear'){ F.cat = []; F.stone = []; F.metal = []; F.price = []; F.min = ''; F.max = ''; F.free = false; F.q = ''; var s = document.getElementById('catalog-search'); if(s) s.value = ''; shopRender(); }
    else if(a === 'go'){
      var side = document.getElementById('shop-filters'), mn = side.querySelector('[data-r="min"]'), mx = side.querySelector('[data-r="max"]');
      var a1 = String(Math.max(0, Math.round(+mn.value || 0))), b1 = String(Math.max(0, Math.round(+mx.value || 0)));
      F.min = mn.value === '' ? '' : a1; F.max = mx.value === '' ? '' : b1;
      if(F.min !== '' && F.max !== '' && +F.min > +F.max){ var t = F.min; F.min = F.max; F.max = t; }
      shopRender(); track('price_range', (F.min || '0') + '-' + (F.max || ''));
    }
  }
  // phone: the filters open as a full-screen panel; the phone's back button closes it
  function panel(open, fromHistory){
    var side = document.getElementById('shop-filters'); if(!side || open === sfOpen) return;
    sfOpen = open;
    side.classList.toggle('open', open);
    document.documentElement.classList.toggle('sf-lock', open);
    if(open){ try{ history.pushState({ sf: 1 }, '', location.href); sfPushed = true; }catch(e){} var x = side.querySelector('.sf-x'); if(x) try{ x.focus({ preventScroll: true }); }catch(e){} }
    else {
      if(sfPushed && !fromHistory){ sfPushed = false; try{ history.back(); }catch(e){} }
      sfPushed = false;
      var r = document.getElementById('shop'); if(r && r.getBoundingClientRect().top < 0) r.scrollIntoView();
    }
  }
  function track(g, v){ try{ if(typeof gtag === 'function') gtag('event', 'shop_filter', { filter_group: g, filter_value: String(v).slice(0, 60) }); }catch(e){} }
  function shopRender(){
    var rows = [];
    ALL.forEach(function(p){ var m = matchOffers(p, F); if(m) rows.push({ p: p, offers: m }); });
    sortList(rows);
    var opt = optFilters(F), html = '';
    rows.forEach(function(r){
      var best = null;
      if(opt){ r.offers.forEach(function(o){ if(o.v && (!best || (o.price != null && (best.price == null || o.price < best.price)))) best = o; }); }
      html += shopCard(r.p, best && best.v) + '\n';
    });
    var container = document.getElementById('product-catalog');
    container.removeAttribute('data-loading');
    container.innerHTML = rows.length ? '<div class="grid4 shop-grid">' + html + '</div>' :
      '<div class="shop-empty"><p>No pieces match these filters.</p><p><button type="button" class="btn btn-outline" data-sf="clear">Clear all filters</button></p><p>Looking for something special? Message us on <a href="' + waLink('Hi Style Of Life, I am looking for: ' + (F.q || 'a custom piece')) + '" target="_blank" rel="noopener">WhatsApp</a> and we will make it for you.</p></div>';
    var emp = container.querySelector('.shop-empty [data-sf]'); if(emp) emp.addEventListener('click', function(){ onSf('clear'); });
    var side = document.getElementById('shop-filters');
    if(side){
      // keep the panel where the customer was, and keep keyboard focus on the same box
      var body0 = side.querySelector('.sf-body'), top0 = side.scrollTop, btop0 = body0 ? body0.scrollTop : 0, ae = document.activeElement;
      var fg = ae && side.contains(ae) ? ae.getAttribute('data-g') : null, fv = fg ? ae.value : null;
      side.innerHTML = sideHtml(rows.length);
      side.scrollTop = top0; var body1 = side.querySelector('.sf-body'); if(body1) body1.scrollTop = btop0;
      if(fg){ var again = side.querySelector('input[data-g="' + fg + '"][value="' + String(fv).replace(/"/g, '') + '"]'); if(again) try{ again.focus({ preventScroll: true }); }catch(e){} }
    }
    var n = activeCount();
    document.getElementById('sh-n').textContent = n ? ' (' + n + ')' : '';
    document.getElementById('sh-count').textContent = rows.length + ' result' + (rows.length === 1 ? '' : 's') + (F.q ? ' for "' + F.q + '"' : '');
    document.getElementById('sh-sort').value = F.sort;
    var cats = catList();
    document.getElementById('sh-cats').innerHTML = '<button type="button" class="chip' + (F.cat.length ? '' : ' is-on') + '" data-cat="all">All</button>' +
      cats.map(function(c){ return '<button type="button" class="chip' + (F.cat.length === 1 && F.cat[0] === c.key ? ' is-on' : '') + '" data-cat="' + esc(c.key) + '">' + esc(labelFor(c.key)) + '</button>'; }).join('');
    document.getElementById('sh-active').innerHTML = chipsHtml();
    writeUrl();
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
  // SEO-20261225-1: alt text describes the photo. The admin slot labels ("HOME PAGE BIG BANNER - DESKTOP (...)", "Logo") were
  // used as alt text; the page's own data-alt description is used instead of such a label.
  function slotAlt(x, el){
    var a = String((x && x.alt) || '').trim(), own = el.getAttribute('data-alt') || '';
    if(!a || /BANNER|DESKTOP|PHONE|top of the home page|changes automatically|^logo$/i.test(a)) return own || a;
    return a;
  }
  function applySlots(rows){
    var map = {};
    (rows || []).forEach(function(x){ if(x && x.url) map[x.key] = x; });
    document.querySelectorAll('[data-slot]').forEach(function(el){
      var x = map[el.getAttribute('data-slot')];
      // SEO-20261225-1: the home banner photo can already be in the page (written by the build, for a fast first view)
      var pre = el.getAttribute('data-slot')==='hero-banner' ? el.querySelector('img.hb-main') : null;
      if(!x || (!pre && el.querySelector('img'))) return;
      var im = pre;
      if(!im){
        im = document.createElement('img');
        im.alt = slotAlt(x, el); im.src = x.url; im.decoding = 'async';
        el.appendChild(im); el.classList.add('has');
      }
      if(el.getAttribute('data-slot')==='hero-banner'){
        var hb=el.closest('.hero-banner');
        hb && hb.style.setProperty('--hb-img','url("'+x.url+'")');
        var setAr=function(){ if(hb && im.naturalWidth) hb.style.setProperty('--hb-ar', im.naturalWidth+' / '+im.naturalHeight); };
        im.addEventListener('load', setAr);
        // separate phone banner (uploaded in admin as "HOME PAGE BANNER - PHONE"): used on narrow screens
        var mob = map['hero-banner-mobile'], mq = window.matchMedia ? window.matchMedia('(max-width:760px)') : null;
        if(pre){
          // the photos in the page come from the last build; a photo changed in admin since then is shown instead
          var pic = pre.parentNode && pre.parentNode.tagName === 'PICTURE' ? pre.parentNode : null;
          var so = pic ? pic.querySelector('source') : null;
          if(pre.getAttribute('src') !== x.url){ pre.removeAttribute('width'); pre.removeAttribute('height'); pre.src = x.url; }
          if(so && !mob){ so.parentNode.removeChild(so); so = null; }
          if(so && so.getAttribute('srcset') !== mob.url){ so.removeAttribute('width'); so.removeAttribute('height'); so.setAttribute('srcset', mob.url); }
          if(!so && mob && pic && mob.url !== x.url){ so = document.createElement('source'); so.media = '(max-width:760px)'; so.setAttribute('srcset', mob.url); pic.insertBefore(so, pre); }
        }
        var pick = function(){
          var u = (mob && mq && mq.matches) ? mob.url : x.url;
          if(!pre && im.getAttribute('src') !== u){ im.src = u; }
          hb && hb.style.setProperty('--hb-img','url("'+u+'")');
          if(im.complete) setAr();
        };
        pick();
        if(mob && mq){ if(mq.addEventListener) mq.addEventListener('change', pick); else if(mq.addListener) mq.addListener(pick); }
        heroRotate(el, map, mq);
      }
    });
    if(map.logo){
      document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]').forEach(function(l){ l.remove(); });
      ['icon','apple-touch-icon'].forEach(function(rel){ var l = document.createElement('link'); l.rel = rel; l.href = map.logo.url; document.head.appendChild(l); });
    }
  }
  // ---- home banner slides (20 Dec 2026, owner): banners 2 to 4 from admin turn automatically with banner 1 ----
  // Each slide fades in over banner 1 every 5 seconds. Banners 2 to 4 are finished designs with their own text, so while
  // one of them shows, the home headline fades out. A tap on any banner opens its own page.
  // A slide shows only where it has its own photo: phones need its phone photo (a wide banner cut to a phone shape
  // hides its text), computers need its desktop photo. Extra photos load after banner 1; a tap on a dot shows that
  // banner and stops the turning.
  function heroRotate(slot, map, mq){
    var slides = [];
    [2, 3, 4].forEach(function(n){
      var d = map['hero-banner-' + n], m = map['hero-banner-' + n + '-mobile'];
      if(d || m) slides.push({ d: (d || m).url, m: (m || d).url, hasD: !!d, hasM: !!m, href: (d && d.link) || (m && m.link) || '/jewelry.html' });
    });
    // 20 Dec 2026 (owner): a tap anywhere on a banner opens its page (set in admin; banner 1 defaults to the bracelets page)
    var hb = slot.closest('.hero-banner') || slot;
    var first = map['hero-banner'] || {}, href0 = first.link || '/diamond-bracelets.html';
    var link = hb.querySelector('.hb-link');
    if(!link){ link = document.createElement('a'); link.className = 'hb-link'; link.setAttribute('aria-label', 'Shop now'); hb.appendChild(link); }
    link.href = href0;
    if(!slides.length || slot.querySelector('.hb-alt')) return;
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var phone = function(){ return !!(mq && mq.matches); };
    var urlFor = function(sl){ return phone() ? sl.m : sl.d; };
    var total = slides.length + 1, cur = 0, timer = null, stopped = reduce, loaded = false;
    var ok = function(i){ if(i === 0) return true; var sl = slides[i - 1]; return phone() ? sl.hasM : sl.hasD; };
    var avail = function(){ var n = 0; for(var i = 0; i < total; i++) if(ok(i)) n++; return n; };
    var imgs = slides.map(function(){
      var im = document.createElement('img');
      im.className = 'hb-alt'; im.alt = ''; im.decoding = 'async'; im.setAttribute('aria-hidden', 'true');
      slot.appendChild(im); return im;
    });
    var dots = document.createElement('div'); dots.className = 'hb-dots';
    for(var i = 0; i < total; i++){ var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Show banner ' + (i + 1)); dots.appendChild(b); }
    hb.appendChild(dots);
    function load(){ if(loaded) return; loaded = true; imgs.forEach(function(im, k){ if(ok(k + 1)) im.src = urlFor(slides[k]); }); }
    function syncDots(){
      for(var k = 0; k < dots.children.length; k++){
        dots.children[k].hidden = !ok(k);
        if(k === cur) dots.children[k].setAttribute('aria-current', 'true'); else dots.children[k].removeAttribute('aria-current');
      }
      dots.hidden = avail() < 2;
    }
    function show(n){
      n = (n + total) % total;
      for(var t = 0; t < total && !ok(n); t++) n = (n + 1) % total;
      cur = n; load();
      imgs.forEach(function(im, k){ if(k + 1 === cur && !im.getAttribute('src')) im.src = urlFor(slides[k]); im.classList.toggle('on', k + 1 === cur); });
      hb.classList.toggle('hb-alt-on', cur !== 0);
      link.href = cur === 0 ? href0 : slides[cur - 1].href;
      syncDots();
    }
    syncDots();
    if(mq){
      var re = function(){
        if(loaded) imgs.forEach(function(im, k){ if(!ok(k + 1)) return; var u = urlFor(slides[k]); if(im.getAttribute('src') !== u) im.src = u; });
        show(ok(cur) ? cur : 0);
      };
      if(mq.addEventListener) mq.addEventListener('change', re); else if(mq.addListener) mq.addListener(re);
    }
    function start(){ if(stopped || timer) return; timer = setInterval(function(){ if(!document.hidden && avail() > 1) show(cur + 1); }, 5000); }
    dots.addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b) return;
      stopped = true; clearInterval(timer); timer = null;
      show([].indexOf.call(dots.children, b));
    });
    var first = slot.querySelector('img:not(.hb-alt)');
    var go = function(){ setTimeout(function(){ load(); start(); }, 1500); };
    if(first && !first.complete) first.addEventListener('load', go, { once: true }); else go();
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
