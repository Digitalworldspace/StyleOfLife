// ------------------------------------------------------------------
//  SEO page builder (runs automatically in GitHub Actions on every deploy)
//  Reads the live products from Supabase (falls back to data/products.json),
//  then writes static, crawlable pages that Google can read without JavaScript:
//    - category pages   (/lab-grown-diamond-rings.html, ...)
//    - one page per product  (/products/<name>-<sku>.html)
//    - sitemap.xml (with product images), products/slugs.json
//  Run locally:  node tools/build-seo.mjs   (from inside the site folder)
// ------------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDES } from './guides-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOMAIN = 'https://styleoflife.co';
const ETSY_SHOP = 'https://styleoflifein.etsy.com';
const WA = 'https://wa.me/916352925472';
const TODAY = new Date().toISOString().slice(0, 10);
// India date for date-bound shop text (the nightly build runs at 03:00 IST, when the UTC date is still the day before).
const TODAY_IST = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
// GEO: Christmas order-by text is written into the pages only until the order-by date has passed (the nightly build drops it after Dec 10, 2026 IST).
const XMAS_ON = TODAY_IST <= '2026-12-10';
const noXmasFaq = (f) => (XMAS_ON ? f : f.filter((q) => !/Christmas/i.test(q[0])));

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const dropExpiredXmas = (s) => (typeof s === 'string' && TODAY_IST > '2026-12-10' ? s.replace(/<(span|li|p|details) class="xmas-until">[\s\S]*?<\/\1>/g, '') : s);
const write = (f, s) => { s = dropExpiredXmas(s); fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), s); };
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const trim = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const num = (s) => { const m = String(s || '').replace(/,/g, '').match(/[0-9]+(\.[0-9]+)?/g); return m ? m.map(parseFloat) : []; };
const ld = (o) => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';

// ---------- 1. load data ----------
async function loadData() {
  let products = null, images = {};
  try {
    const cfg = read('js/config.js');
    const url = (cfg.match(/SUPABASE_URL:\s*"([^"]*)"/) || [])[1];
    const key = (cfg.match(/SUPABASE_ANON_KEY:\s*"([^"]*)"/) || [])[1];
    if (url && key) {
      const base = url.replace(/\/+$/, '') + '/rest/v1/';
      const h = { apikey: key, Authorization: 'Bearer ' + key };
      const r = await fetch(base + 'products?select=*&is_active=eq.true&order=sort_order.asc', { headers: h });
      if (r.ok) products = (await r.json()).map(norm);
      const ri = await fetch(base + 'site_images?select=key,url', { headers: h });
      if (ri.ok) (await ri.json()).forEach((x) => { images[x.key] = x.url; });
      console.log('Loaded from Supabase:', products ? products.length : 0, 'products');
    }
  } catch (e) { console.log('Supabase not reachable, using data/products.json:', e.message); }
  if (!products || !products.length) { products = JSON.parse(read('data/products.json')); console.log('Using data/products.json:', products.length); }
  return { products, images };
}
// HK-20261126-1: forbidden word guard. The words handmade / hand-made never go on the site; say made to order instead.
const noHandmade = (t) => (typeof t === 'string' ? t.replace(/\bhand[- ]?made\b/gi, 'made to order').replace(/\bLab-([Gg])rown\b/g, 'Lab $1rown').replace(/\b([Cc])olour\b/g, '$1olor') : t); // HK-20261203-4; HK-20261210-1 US spelling: one spelling, Lab Grown
// HK-20261130-1: a variant with a shipping fee in the data charges that fee; every other piece has free delivery (owner, 30 Nov).
const shipFee = (v) => parseFloat(String((v && v.ship) || '').replace(/[^0-9.]/g, '')) || 0;
const hasShipFee = (p) => (Array.isArray(p.variants) ? p.variants : []).some((v) => shipFee(v) > 0);
const FEE_DELIVERY = 'Tracked worldwide delivery, shipping shown before you order';
// HK-20261203-1: one delivery wording in the details list: fee pieces say the fee is shown before ordering, all others say "free on most pieces" (same as the rest of the site).
const FREE_MOST_DELIVERY = 'Tracked delivery worldwide, free on most pieces';
// 2026-12-10 (owner chat): on a product's own page, a piece with no shipping fee says plainly that delivery is free (owner rule 30 Nov allows this; the cart adds no shipping for these pieces).
const FREE_DELIVERY = 'Free tracked delivery worldwide';
const feeDetails = (p) => (typeof p.details === 'string' ? p.details.replace(/free (tracked )?(worldwide )?delivery( worldwide)?/gi, hasShipFee(p) ? FEE_DELIVERY : FREE_DELIVERY) : p.details);
// 2026-12-10 (owner chat, 9 Dec): pieces that are already made and can ship the next business day. Quantity 1: remove the SKU here as soon as it sells.
const READY_TO_SHIP = { 'TOIMOI-S925': '2026-12-09' };
function norm(p) {
  p = { ...p, name: noHandmade(p.name), description: noHandmade(p.description), details: noHandmade(p.details), metal: noHandmade(p.metal), stone: noHandmade(p.stone) };
  return { id: p.id, category: p.category, type: p.type || 'photo', name: p.name, sku: p.sku, price: p.price, oldPrice: '',
    description: p.description, details: p.details, metal: p.metal, stone: p.stone, image: p.image_url || p.image, etsy: p.etsy_url || p.etsy,
    variants: Array.isArray(p.variants) ? p.variants : [], alt: noHandmade(p.alt) || p.name,
    images: Array.isArray(p.images) ? p.images.filter((u) => typeof u === 'string' && /^https?:\/\//.test(u)) : [],
    // SEO-20261225-4: the real date the product row last changed, for the sitemap lastmod (empty with the local data file)
    updated: /^\d{4}-\d{2}-\d{2}/.test(String(p.updated_at || '')) ? String(p.updated_at).slice(0, 10) : '' };
}

// ---------- 2. category copy (only true facts from the listings) ----------
const COMMON_FAQ_SHIP = ['How long does it take and how is it shipped?', 'Every piece is made to order : 7 to 8 days manufacturing time, then 7 to 10 working days delivery time. Every parcel ships worldwide with tracking. Delivery is free on most pieces; any shipping fee is shown before you order.'];
const CATS = {
  rings: {
    slug: 'lab-grown-diamond-rings', label: 'Lab Grown Diamond Rings', short: 'Rings',
    title: 'Lab Grown Diamond Engagement Rings, SGL Certified | Style Of Life',
    desc: 'SGL certified lab grown diamond engagement rings: halo, solitaire, pavé, toi et moi in 925 silver, 9K-18K gold. Made to order in Surat.',
    intro: [
      'Every ring in this collection is made to order in Surat, India, in your choice of 925 sterling silver, 9K, 14K or 18K gold, with yellow, white or rose tones. Our diamond rings are set with SGL certified lab grown diamonds, most in DEF color and VVS–VS clarity, and each order comes with its own SGL certificate. Selected designs use moissanite, clearly labeled on the ring page.',
      'Browse classic solitaires, halo engagement rings, pavé and split shank bands, three row rings, bow rings and toi et moi designs. Prices shown are starting prices (925 silver); open a ring to see the exact price for every metal.',
      'Please message us your ring size before ordering. Rings are made to order, so there are no returns, exchanges or resizing; you can also send a custom size request when you order.'
    ],
    faq: [
      ['Are your diamond rings certified?', 'Our lab grown diamond rings come with an individual SGL certificate for the diamond in your order. You can verify SGL reports at sgl-labs.com.'],
      ['Which metals can I choose?', '925 sterling silver, 9K gold, 14K gold and 18K gold, each in yellow, white or rose tone. Every option is described by its actual metal; tone finishes are never presented as solid gold.'],
      ['Do you have lab grown diamond engagement and proposal rings?', 'Yes. Our four prong solitaires, halo rings and slim pavé band rings are popular as engagement and proposal rings. Each is made to order in Surat in your choice of 925 silver, 9K, 14K or 18K gold, with an SGL certified lab grown diamond. Order early for a proposal date: made to order takes 7 to 8 days plus 7 to 10 working days of tracked delivery, and rings cannot be returned or resized.'],
      ['Can I get a custom ring size?', 'Yes. Message us your size or measurements on WhatsApp or add a custom size request when you order. Because rings are made to order, they cannot be returned, exchanged or resized.'],
      COMMON_FAQ_SHIP
    ]
  },
  'initial-necklaces': {
    slug: 'diamond-initial-necklaces', label: 'Diamond Initial Necklaces', short: 'Initial Necklaces',
    title: 'Diamond Initial Necklace, Letter Pendants A–Z | Style Of Life',
    desc: 'Diamond initial necklace with a solid gold or 925 silver letter pendant, A to Z, in 9K, 14K, 18K gold. Made to order in Surat, India.',
    intro: [
      'A diamond initial necklace is a personal piece: one letter for you, a partner, a child or someone you love. Choose any letter from A to Z, made to order in 925 sterling silver, 9K, 14K or 18K gold.',
      'Each pendant is available on a 16 inch close-fit chain or an 18 inch classic-fit chain. Prices shown are starting prices; open a letter to see the price for every metal.',
      'Looking for a letter M necklace, a letter S necklace or a K initial pendant? Every letter from A to Z is a lab diamond initial pendant, so you can pick the first letter of a name and open its page for the price in each metal.',
      'Initial necklaces make a thoughtful gift for birthdays, anniversaries, Valentine\'s Day and milestones. Every piece ships with tracking, and delivery is free on most pieces.',
      'Christmas gift: order by December 10 so your made-to-order letter necklace can reach you before Christmas.'
    ],
    faq: [
      ['Can I get an initial necklace before Christmas?', 'Order by December 10. Every piece is made to order (7 to 8 days manufacturing time) and ships with tracked delivery (7 to 10 working days) (free on most pieces).'],
      ['What chain lengths are available?', 'A 16 inch close fit or an 18 inch classic fit chain.'],
      ['Do you have every letter, like a letter M necklace or a K initial pendant?', 'Yes. Every letter from A to Z is available as a lab diamond initial pendant, made to order in 925 sterling silver, 9K, 14K or 18K gold. Open your letter to see its price for each metal.'],
      ['Which metals can I choose?', '925 sterling silver, 9K gold, 14K gold and 18K gold.'],
      ['Can I order a different letter or a custom design?', 'Yes. Message us on WhatsApp for a letter that is not listed, a different chain length or a custom design.'],
      COMMON_FAQ_SHIP
    ]
  },
  necklaces: {
    slug: 'diamond-necklaces', label: 'Diamond Necklaces & Pendants', short: 'Necklaces',
    title: 'Diamond & Moissanite Necklaces, Pendants | Style Of Life',
    desc: 'Lab grown diamond and moissanite bar, heart and tennis necklaces in 925 silver, 9K-18K gold. Diamond pieces SGL certified. Made to order in Surat.',
    intro: [
      'Delicate bar necklaces, heart charm pendants, bow pendants and more, set with lab grown diamonds or moissanite and made to order in 925 sterling silver, 9K, 14K or 18K gold. They suit everyday wear, layering and gifts for birthdays, anniversaries and milestones.',
      'Each piece shows its stone details on its own page. Prices shown are starting prices; open a necklace to see the price for every metal. For your preferred chain length, message us before you order.'
    ],
    faq: [
      ['Are the stones certified?', 'Lab grown diamond pieces are SGL certified, and the stone details are listed on each necklace page.'],
      ['Can I choose the chain length?', 'Yes. Message us your preferred length on WhatsApp before ordering.'],
      ['Which metals can I choose?', '925 sterling silver, 9K gold, 14K gold and 18K gold.'],
      COMMON_FAQ_SHIP
    ]
  },
  earrings: {
    slug: 'diamond-earrings', label: 'Diamond & Moissanite Earrings', short: 'Earrings',
    title: 'Lab Grown Diamond Stud Earrings, Moissanite | Style Of Life',
    desc: 'Lab grown diamond and moissanite stud, cluster and drop earrings in 925 silver, 9K-18K gold. Diamond pieces SGL certified. Made to order in Surat.',
    intro: [
      'From butterfly and flower studs to star clusters and drop earrings, every pair is made to order in 925 sterling silver, 9K, 14K or 18K gold, set with lab grown diamonds or moissanite. They are made for everyday wear, special occasions and gifts.',
      'Prices shown are starting prices; open a pair to see the price for every metal and the stone details. Every order ships with tracking, and delivery is free on most pieces.'
    ],
    faq: [
      ['Are the earrings SGL certified?', 'Lab grown diamond pieces are SGL certified; stone details are listed on each earring page.'],
      ['Which metals can I choose?', '925 sterling silver, 9K gold, 14K gold and 18K gold.'],
      ['Do you make lab grown diamond stud earrings in gold?', 'Yes. Stud earrings are made to order in 9K, 14K or 18K gold, or in 925 sterling silver, with lab grown diamonds or moissanite. Open any pair to see the price for each metal.'],
      ['Can I return or exchange earrings?', 'Because every pair is made to order just for you, we do not accept returns or exchanges on earrings. You are welcome to message us on WhatsApp at +91 63529 25472 before ordering with any question.'],
      COMMON_FAQ_SHIP
    ]
  },
  'nose-pins': {
    slug: 'nose-pins', label: 'Nose Pins & Nose Studs', short: 'Nose Pins',
    title: 'Gold & Moissanite Nose Pins, Nose Studs | Style Of Life',
    desc: 'Dainty moissanite and plain metal nose studs and nose pins in 925 silver, 9K, 14K and 18K gold. Made to order in Surat.',
    intro: [
      'Small, light nose studs and nose pins for a healed nose piercing, made to order in 925 sterling silver, 9K, 14K or 18K gold in yellow, white or rose tone. Choose a sparkling moissanite stud or a plain spiral nose pin for everyday wear, weddings and gifts.',
      'Prices shown are starting prices; open a nose pin to see the price for every metal. Every order ships with tracking, and delivery is free on most pieces.'
    ],
    faq: [
      ['Which metals can I choose?', '925 sterling silver, 9K gold, 14K gold and 18K gold, each in yellow, white or rose tone.'],
      ['Are these for a healed piercing?', 'Yes. They are made for a healed nose piercing and are sold as a single piece. Message us on WhatsApp at +91 63529 25472 if you need a specific post.'],
      COMMON_FAQ_SHIP
    ]
  },
  bracelets: {
    slug: 'diamond-bracelets', label: 'Diamond Tennis & Colorstone Bracelets', short: 'Bracelets',
    title: 'Diamond Tennis & Colorstone Bracelets | Style Of Life',
    desc: 'Lab grown diamond, moissanite and colorstone tennis bracelets in 925 silver, 9K-18K gold. Diamond pieces SGL certified. Made to order in Surat.',
    intro: [
      'Lab grown diamond tennis bracelets, blue and multicolor colorstone bracelets and diamond-accented designs, all made to order in 925 sterling silver, 9K, 14K or 18K gold. They suit everyday wear, weddings, anniversaries and gifts.',
      'Prices shown are starting prices; open a bracelet to see the price for every metal and the stone details. Please message us your wrist size before ordering so the fit is right.'
    ],
    faq: [
      ['How do I choose the right size?', 'Message us your wrist size on WhatsApp before ordering and we will confirm the fit.'],
      ['Are the diamonds certified?', 'Lab grown diamond pieces are SGL certified; stone details are listed on each bracelet page.'],
      ['Which metals can I choose?', '925 sterling silver, 9K gold, 14K gold and 18K gold.'],
      COMMON_FAQ_SHIP
    ]
  }
};
const CAT_LABEL = { rings: 'Rings', 'initial-necklaces': 'Initial Necklaces', necklaces: 'Necklaces', earrings: 'Earrings', bracelets: 'Bracelets', 'nose-pins': 'Nose Pins', 'custom-design': 'Custom Design', 'loose-diamonds': 'Loose Diamonds', 'signature-pieces': 'Signature Pieces' };

// ---------- 3. shared page chrome (copied from jewelry.html so edits there carry over) ----------
function chrome() {
  const j = read('jewelry.html');
  const abs = (s) => s.replace(/href="index\.html"/g, 'href="/"').replace(/href="jewelry\.html"/g, 'href="/jewelry.html"').replace(/href="about\.html"/g, 'href="/about.html"')
    .replace(/src="js\//g, 'src="/js/').replace(/href="css\//g, 'href="/css/');
  const header = abs(j.slice(j.indexOf('<header>'), j.indexOf('</header>') + 9));
  const tail = abs(j.slice(j.indexOf('<section class="cta-band"')));
  return { header, tail };
}
const FAV = '<link rel="icon" type="image/jpeg" sizes="192x192" href="https://swxpigyeadtggjoocnfi.supabase.co/storage/v1/object/public/product-images/fb20f659ba393e2be83110e8/1795144048771-3s3xvd.jpg"><link rel="apple-touch-icon" href="https://swxpigyeadtggjoocnfi.supabase.co/storage/v1/object/public/product-images/fb20f659ba393e2be83110e8/1795144048771-3s3xvd.jpg">';
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,500&family=Bodoni+Moda:ital,wght@0,500;0,600;0,700;1,500&family=Jost:wght@300;400;500;600&display=swap" rel="stylesheet">';

function page({ title, desc, urlPath, image, ogType, schema, body, ch, extraMeta }) {
  const url = DOMAIN + urlPath;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#15130F">
<meta property="og:site_name" content="Style Of Life">
<meta property="og:type" content="${ogType || 'website'}">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
${extraMeta || ''}
${image ? `<meta property="og:image" content="${esc(image)}">${IMGDIM.has(image) ? `\n<meta property="og:image:width" content="${IMGDIM.get(image).w}">\n<meta property="og:image:height" content="${IMGDIM.get(image).h}">` : ''}\n<meta name="twitter:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
${FAV}
${(schema || []).map(ld).join('\n')}
${FONTS}
<link rel="stylesheet" href="/css/style.css">
</head>
<body>
${ch.header}
${body}
${ch.tail}`;
}

// ---------- 4. building blocks ----------
const pSlug = (p) => slugify(p.name).slice(0, 70).replace(/-+$/, '') + (p.sku ? '-' + slugify(p.sku) : '');
// Variants that set metal and chain length together, like "14K Gold, 18 in" (letter pendants)
const chainOpts = (p) => (p.variants || []).some((v) => v && /,\s*1[68] in$/i.test(v.label || ''));
// 13 Dec 2026 (owner): pieces with an American Diamond option next to moissanite, colorstone or lab grown diamond options are shown variation by variation:
// each option names its stone, and the Metal and Stone lines on the page follow the option the customer picks.
const AD_RE = /(american diamond|^AD\b)/i;
const isAdVar = (v) => AD_RE.test((v && v.label) || '');
const adMix = (p) => { const vs = (p.variants || []).filter((v) => v && v.label); return vs.some(isAdVar) && vs.some((v) => !isAdVar(v)); };
// "American Diamond option: X. Moissanite option: Y" -> { ad: 'X', kind: 'Moissanite', main: 'Y' }
const optParts = (t) => { const m = String(t || '').match(/^\s*American Diamond option:\s*([\s\S]+?)\.\s+([A-Z][A-Za-z ]*?) option:\s*([\s\S]+?)\.?\s*$/); return m ? { ad: m[1].trim(), kind: m[2].trim(), main: m[3].trim() } : null; };
// 16 Dec 2026 (owner): delivery time by option (silver and gold made to order 7 to 8 days). American Diamond option: 7 to 10 working days. Every other option: 7 to 8 days manufacturing, then 7 to 10 working days delivery. The ready piece (TOIMOI-S925) is in stock: 7 to 10 working days.
const DEL_MADE = 'Made to order: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time.';
const DEL_AD = 'American Diamond option: delivery time 7 to 10 working days.';
const DEL_READY = 'Ready in stock: delivery time 7 to 10 working days.';
const delSpan = (p, v) => { if (READY_TO_SHIP[p.sku]) return DEL_READY; if (!adMix(p)) return DEL_MADE; return `<span class="js-del" data-made="${esc(DEL_MADE)}" data-ad="${esc(DEL_AD)}">${isAdVar(v) ? DEL_AD : DEL_MADE}</span>`; };
const STONE_PREFIX = /^(American Diamond|AD|Moissanite|Lab Grown Diamond|Colorstone and Moissanite),\s*/i;
const ucFirst = (t) => String(t || '').replace(/^./, (c) => c.toUpperCase());
const lcFirst = (t) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
const varMetal = (v, mt) => { const l = String((v && v.label) || ''); const r = l.replace(STONE_PREFIX, ''); return r && r !== l ? r : (isAdVar(v) ? ucFirst(mt.ad) : mt.main); };
const varStone = (v, st) => (isAdVar(v) ? 'American Diamond: ' + st.ad : ucFirst(st.main));
const optWord = (p) => (p.category === 'loose-diamonds' ? 'carat range' : adMix(p) ? 'stone and metal' : chainOpts(p) ? 'metal and chain length' : 'metal');
const lowPrice = (p) => { const n = [].concat(...(p.variants || []).map((v) => num(v.price)), num(p.price)); return n.length ? Math.min(...n) : null; };
// Owner request 2026-12-02: the "From" price is the lowest price of ANY option (incl. American Diamond / Alloy), so it matches the cheapest option shown on the page.
const fromPrice = (p) => lowPrice(p);
const highPrice = (p) => { const n = [].concat(...(p.variants || []).map((v) => num(v.price)), num(p.price)); return n.length ? Math.max(...n) : null; };
const money = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bullets = (d) => String(d || '').split(/\r?\n/).map((l) => l.replace(/^[\s\-•*]+/, '').trim()).filter(Boolean);
const breadcrumbLd = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it[0], item: DOMAIN + it[1] })) });
const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((q) => ({ '@type': 'Question', name: q[0], acceptedAnswer: { '@type': 'Answer', text: q[1] } })) });

// RND-20261206-2: length and clasp on bracelet cards, only when the product data states them (never guessed)
function fitFacts(p) {
  if (p.category !== 'bracelets') return '';
  const line = String(p.details || '').split(/\r?\n/).find((l) => /bracelet/i.test(l) && (/\b\d+(?:\.\d+)?\s*in\b/i.test(l) || /lobster clasp/i.test(l))) || '';
  const len = (line.match(/\b(\d+(?:\.\d+)?)\s*in\b/i) || [])[1];
  const bits = [len ? len + ' in' : '', /lobster clasp/i.test(line) ? 'lobster clasp' : ''].filter(Boolean);
  return bits.length ? bits.join(', ').replace(/^./, (c) => c.toUpperCase()) : '';
}
function card(p, priceHtml) {
  const lo = fromPrice(p);
  return `<article class="scard">
  <a class="scard-img" href="/products/${p.slug}.html">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.alt || p.name)}" loading="lazy" decoding="async" width="600" height="600">` : '<span class="scard-ph" aria-hidden="true"></span>'}</a>
  <div class="scard-body"><h2><a href="/products/${p.slug}.html">${esc(p.name)}</a></h2>
  ${priceHtml || (lo ? `<p class="scard-price">From ${money(lo)}</p>` : '<p class="scard-price">Enquire on WhatsApp</p>')}
  ${p.metal ? `<p class="scard-meta">${esc(p.metal)}</p>` : ''}
  ${fitFacts(p) ? `<p class="scard-meta scard-fit">${esc(fitFacts(p))}</p>` : ''}
  ${XMAS_ON && p.category === 'bracelets' && lo ? '<p class="scard-xmas xmas-until">Order by Dec 10, 2026 for Christmas</p>' : ''}
  <a class="card-link" href="/products/${p.slug}.html">View details →</a></div>
</article>`;
}


// Product questions and answers, built only from facts already in the product data and on the site (for search engines and AI assistants)
function productFaq(p, lo, hi) {
  const faq = [];
  const mx = adMix(p) ? { st: optParts(p.stone), mt: optParts(p.metal) } : null;
  const made = mx && mx.st && mx.mt
    ? `${mx.st.kind} options: ${mx.mt.main}, with ${lcFirst(mx.st.main)}. American Diamond option: ${mx.mt.ad}, with a ${mx.st.ad}.`
    : [p.metal ? 'Metal: ' + p.metal + '.' : '', p.stone ? 'Stone: ' + p.stone + '.' : ''].filter(Boolean).join(' ');
  const sqf = SQUARE_CUT[String(p.sku || '').toUpperCase()] && /square cut/i.test(p.stone || '') ? ' The stones are princess cut, also called square cut.' : '';
  if (made) faq.push([`What is the ${p.name} made of?`, made + ' Each option is described by its actual metal.' + sqf]);
  // 13 Dec 2026 (owner): no cost / price question in the FAQ of any product page (price stays shown on the page itself).
  // RND-20261202-1: certification answer follows the options of this piece. SGL only for lab grown diamond; American Diamond is a simulant without a certificate; no question at all for moissanite pieces.
  if (!/moissanite/i.test([p.name, p.stone].join(' '))) {
    const hasSgl = /SGL/i.test([p.stone, p.details, p.description].join(' '));
    const adLabels = (p.variants || []).map((v) => v && v.label).filter((l) => l && /(american diamond|^AD\b)/i.test(l));
    const adText = adLabels.length ? `The ${adLabels.join(' and ')} option${adLabels.length > 1 ? 's are' : ' is'} a diamond simulant and comes${adLabels.length > 1 ? '' : ''} without a certificate.` : '';
    if (hasSgl) faq.push(['Is this piece certified?', adText ? `The lab grown diamond options come with an SGL certificate for the diamond in your order, as described in the details on this page. You can verify SGL reports at sgl-labs.com. ${adText}` : 'Yes. This piece is SGL certified, as described in the details on this page. You can verify SGL reports at sgl-labs.com.']);
    else if (adText) faq.push(['Is this piece certified?', adText]);
  }
  if (!lo) faq.push(['How is it delivered?', 'Every parcel ships worldwide with tracking. Delivery is free on most pieces; any shipping fee is shown before you order. Message us on WhatsApp for the current price and availability.']);
  else if (READY_TO_SHIP[p.sku]) faq.push(['How fast will it ship?', `This piece is ready in stock in Surat, India, and its delivery time is 7 to 10 working days. ${hasShipFee(p) ? 'Delivery is worldwide with tracking; shipping is shown before you order.' : 'Delivery is free and tracked worldwide.'}`]);
  else faq.push(['How long does it take to make and deliver?', `${adMix(p) ? 'The American Diamond option has a delivery time of 7 to 10 working days. Every other option is made to order in Surat, India: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time.' : 'It is made to order in Surat, India: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time.'} ${hasShipFee(p) ? 'Delivery is worldwide with tracking. Shipping is shown on the product page and added at checkout.' : 'Delivery is free and tracked worldwide.'}`]);
  if (p.category === 'rings') faq.push(['Can I return, exchange or resize this ring?', 'No. Rings are made to order in your size, so there are no returns, exchanges or resizing. Please message us your ring size before ordering; custom sizes are welcome.']);
  if (['necklaces', 'initial-necklaces', 'earrings', 'bracelets'].includes(p.category)) faq.push([`Can I return or exchange the ${p.name}?`, 'Because each piece is made to order just for you, we do not accept returns or exchanges on necklaces, earrings or bracelets. Every detail is shown on this page, and you are always welcome to message us before ordering with any question or change request.']);
  if (p.category === 'bracelets') faq.push([`How do I find the right wrist size for the ${p.name}?`, 'Wrap a soft tape or a strip of paper around your wrist just below the wrist bone, mark where it meets and measure in inches. Our classic fit is your wrist plus 3/4 inch, rounded to the nearest 1/2 inch (see the size table on this page). Then message us your wrist size on WhatsApp before ordering and we will confirm the fit.']);
  faq.push(['How do I order?', `Add it to your bag and pay securely on this website with PayPal or a credit or debit card, or message Style Of Life on WhatsApp at +91 63529 25472${p.etsy ? '. It is also available in our Etsy shop' : ''}. You can also ask for sizing help or a custom request before ordering.`]);
  return faq;
}
const SHIPPING_LD = { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: '0', currency: 'USD' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'US' },
  deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 7, maxValue: 8, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 7, maxValue: 10, unitCode: 'DAY' } } };
const SHIPPING_LD_READY = { ...SHIPPING_LD, deliveryTime: { '@type': 'ShippingDeliveryTime', transitTime: SHIPPING_LD.deliveryTime.transitTime } };

// ---------- 5. main ----------

// RND-20261214-1: read image width and height from the first bytes of each product photo (JPEG, PNG, WebP; no packages). Only reports; never fails the build and never changes an image.
const IMGDIM = new Map();
function dimFromBytes(b) {
  try {
    if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const t = b.toString('ascii', 12, 16);
      if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (t === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (t === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch (e) { /* ignore */ }
  return null;
}
async function probeImages(list) {
  const urls = [...new Set(list.flatMap((p) => [p.image, ...(p.images || [])]).filter((u) => typeof u === 'string' && /^https:\/\//.test(u)))];
  const t0 = Date.now();
  let fail = 0;
  for (let i = 0; i < urls.length && Date.now() - t0 < 120000 && fail < 12; i += 12) {
    await Promise.all(urls.slice(i, i + 12).map(async (u) => {
      try {
        const r = await fetch(u, { headers: { Range: 'bytes=0-65535' }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) { fail++; return; }
        const d = dimFromBytes(Buffer.from(await r.arrayBuffer()));
        if (d && d.w > 0 && d.h > 0) IMGDIM.set(u, d);
      } catch (e) { fail++; }
    }));
  }
  const small = [...IMGDIM].filter(([, d]) => Math.min(d.w, d.h) < 800);
  console.log(`Image size check: ${IMGDIM.size} of ${urls.length} photos measured${fail >= 12 ? ' (stopped early, network)' : ''}; ${small.length} with a short side under 800 px`);
  small.slice(0, 40).forEach(([u, d]) => console.log(`  small image ${d.w}x${d.h}: ${u}`));
}
const { products: all, images: siteImages } = await loadData();
await probeImages(all);
// SEO-20261225-1: measure the two home banner photos as well, so the home page can reserve their exact space
await probeImages([{ image: siteImages['hero-banner'], images: [siteImages['hero-banner-mobile']].filter(Boolean) }].filter((x) => x.image));
const ch = chrome();
const LOOSE_SIZES = [['up to 0.80', '0.002'], ['0.80 – 0.90', '0.003'], ['0.90 – 1.00', '0.004'], ['1.00 – 1.10', '0.005'], ['1.10 – 1.15', '0.006'], ['1.15 – 1.20', '0.007'], ['1.20 – 1.25', '0.008'], ['1.25 – 1.30', '0.009'], ['1.30 – 1.35', '0.010'], ['1.35 – 1.40', '0.011'], ['1.40 – 1.45', '0.012'], ['1.45 – 1.50', '0.013'], ['1.50 – 1.55', '0.014'], ['1.55 – 1.60', '0.016'], ['1.60 – 1.70', '0.018'], ['1.70 – 1.80', '0.021'], ['1.80 – 1.90', '0.025'], ['1.90 – 2.00', '0.029'], ['2.00 – 2.10', '0.035'], ['2.10 – 2.20', '0.039'], ['2.20 – 2.30', '0.044'], ['2.30 – 2.40', '0.052'], ['2.40 – 2.50', '0.058'], ['2.50 – 2.60', '0.069'], ['2.60 – 2.70', '0.074'], ['2.70 – 2.80', '0.078'], ['2.80 – 2.90', '0.086'], ['2.90 – 3.00', '0.095'], ['3.00 – 3.10', '0.108'], ['3.10 – 3.20', '0.116'], ['3.20 – 3.30', '0.125'], ['3.30 – 3.40', '0.135'], ['3.40 – 3.50', '0.146'], ['3.50 – 3.60', '0.159'], ['3.60 – 3.70', '0.175'], ['3.80', '0.200'], ['4.10', '0.250'], ['4.50', '0.330'], ['4.80', '0.400'], ['5.20', '0.500'], ['5.80', '0.750'], ['6.50', '1.000']];  // [size mm, approx carat per stone] from the owner's sieve chart (2026-11-22)
const isEnquiry = (p) => !lowPrice(p) && p.category === 'loose-diamonds';  // loose stones: no fixed price, enquire on WhatsApp
const items = all.filter((p) => p.type !== 'video' && p.name && (lowPrice(p) || isEnquiry(p))).map((p) => ({ ...p, name: noHandmade(p.name), description: noHandmade(hasShipFee(p) && typeof p.description === 'string' ? p.description.replace(/free (tracked )?(worldwide )?delivery( worldwide)?/gi, (m) => (m[0] === 'F' ? 'Tracked delivery worldwide' : 'tracked delivery worldwide')) : p.description), details: noHandmade(feeDetails(p)), metal: noHandmade(p.metal), stone: noHandmade(p.stone) }));
const used = new Set();
// Keep the original page address for these products even though their titles changed (owner decision 2026-11-29).
const PIN_SLUG = { RNG33: 'marquise-moissanite-engagement-ring-crossover-bypass-pave-band-rng33', BRC04: 'lab-grown-diamond-tennis-bracelet-mixed-shape-brc04', BRC05: 'lab-grown-diamond-princess-cut-tennis-bracelet-brc05', BRC07: 'lab-grown-diamond-wavy-cuff-bangle-brc07', BRC08: 'lab-grown-diamond-open-heart-bracelet-brc08', BRC19: 'multi-shape-lab-grown-diamond-heart-link-bracelet-brc19', BRC21: 'oval-lab-grown-diamond-tennis-bracelet-brc21', EAR01: 'lab-grown-diamond-butterfly-stud-earrings-ear01', EAR02: 'lab-grown-diamond-flower-cluster-threader-earrings-ear02', EAR03: 'lab-grown-diamond-star-cluster-threader-earrings-ear03', EAR04: 'lab-grown-diamond-dolphin-stud-earrings-ear04', EAR05: 'lab-grown-diamond-flower-stud-earrings-ear05', NCK02: 'diamond-bar-necklace-nck02', NCK04: 'lab-grown-diamond-heart-charm-necklace-nck04' };
items.forEach((p) => { let s = PIN_SLUG[p.sku] || pSlug(p), n = 2, b = s; while (used.has(s)) s = b + '-' + n++; used.add(s); p.slug = s; });

fs.rmSync(path.join(ROOT, 'products'), { recursive: true, force: true });
// alias pages: the name-based URL also works and forwards to the real page
items.forEach((p) => { const a = pSlug(p); if (a !== p.slug) { write(`products/${a}.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(p.name)} | Style Of Life</title><meta name="robots" content="noindex"><link rel="canonical" href="${DOMAIN}/products/${p.slug}.html"><meta http-equiv="refresh" content="0;url=/products/${p.slug}.html"></head><body><p><a href="/products/${p.slug}.html">${esc(p.name)}</a></p><script>location.replace('/products/${p.slug}.html')</script></body></html>`); } });
const urls = [['/', 1.0, 'weekly'], ['/jewelry.html', 0.9, 'weekly'], ['/about.html', 0.6, 'monthly']];
const imgMap = {};
const siteOg = siteImages['hero-banner'] || '';

// RND-20261122-3: ring size chart (US size to inner diameter, ANSI formula d = 0.8128 x size + 11.63 mm) and chain length note
const RING_SIZES = [5, 6, 7, 8, 9, 10].map((n) => [n, (0.8128 * n + 11.63).toFixed(1)]);
const ringGuide = (id) => `<details class="size-guide"${id ? ` id="${id}"` : ''}><summary>Ring size guide</summary><table class="prod-table"><caption>US ring size and inner diameter</caption><thead><tr><th scope="col">US size</th><th scope="col">Inner diameter</th></tr></thead><tbody>${RING_SIZES.map((r) => `<tr><th scope="row">${r[0]}</th><td>${r[1]} mm</td></tr>`).join('')}</tbody></table><p>Charts vary slightly between brands. Between sizes? Message us and we will help you choose.</p></details>`;
const chainGuide = () => `<details class="size-guide"><summary>Chain length guide</summary><p>16 in sits close at the collarbone, 18 in sits just below it. Message us if you would like a different length.</p></details>`;
// RND-20261123-1 / RND-20261124-3: Christmas order-by text. The .xmas-until span hides itself from Dec 11 2026 (local time) by a date check; also delete it when it is stale.
const XMAS_JS = `<script>(function(){if(new Date()>=new Date(2026,11,11)){[].forEach.call(document.querySelectorAll('.xmas-until'),function(e){e.style.display='none';});}})();</script>`;
const faqItem = (q) => `<details${/Christmas/i.test(q[0]) ? ' class="xmas-until"' : ''}><summary>${esc(q[0])}</summary><p>${q[2] || esc(q[1])}</p></details>`;
const xmasLine = () => !XMAS_ON ? '' : `<p class="xmas-line">Made to order. <span class="xmas-until">Order by Dec 10 for Christmas.</span> Free tracked delivery on most pieces. Gift box included.</p>${XMAS_JS}`;
// RND-20261223-2: real shop rating line, read from the same review data as the home page (data/reviews.json fallback). Only Etsy reviews with a 1 to 5 rating count; no data means no line.
const REVIEW_QUOTE = 'The pendant came out beautifully and precisely as I had envisioned.';
const shopRating = (() => {
  try {
    const rows = JSON.parse(read('data/reviews.json')).filter((r) => r && /etsy/i.test(String(r.source || '')) && Number(r.rating) >= 1 && Number(r.rating) <= 5);
    if (!rows.length) return '';
    const avg = rows.reduce((t, r) => t + Number(r.rating), 0) / rows.length;
    // RND-20261225-3: ONE real quote, the same sentence the home page shows (index.html Reviews). Shown only when that exact sentence is in the real review text; labelled as a shop review, not a review of this piece.
    const q = rows.find((r) => r.body && String(r.body).includes(REVIEW_QUOTE));
    const quote = q ? `<p class="prod-quote"><span>From our Etsy shop reviews:</span> &ldquo;${esc(REVIEW_QUOTE.replace(/\.$/, ''))}.&rdquo; <i>${esc(q.name || 'Etsy buyer')}</i></p>` : '';
    return `<p class="prod-rate">Shop rating: <a href="https://styleoflifein.etsy.com" target="_blank" rel="noopener">${avg.toFixed(1)} on Etsy (${rows.length} review${rows.length === 1 ? '' : 's'} so far)</a></p>${quote}`;
  } catch (e) { return ''; }
})();
// RND-20261225-2: last order date for Valentine's Day. Empty = nothing is shown. The owner fills it (for example 'Jan 20') after he gives real US transit days; never invent a date. Hidden by itself after Feb 14, 2027.
const VALENTINES_ORDER_BY = '';
const valOrderBy = (cls) => (VALENTINES_ORDER_BY && TODAY_IST <= '2027-02-14') ? `<p class="${cls}">Order by ${esc(VALENTINES_ORDER_BY)} for Valentine&rsquo;s Day.</p>` : '';
// RND-20261226-2: plain "order early" line for Valentine's Day. Shown only while the owner has not set VALENTINES_ORDER_BY (then the date line above replaces it) and until Feb 14, 2027. No date, no day count.
const valEarly = (cls, waText) => (!VALENTINES_ORDER_BY && TODAY_IST <= '2027-02-14') ? `<p class="${cls}">Every piece is made to order, so we suggest ordering early for Valentine&rsquo;s Day. <a href="${WA}?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener">Message us on WhatsApp</a> and we will confirm timing for your date.</p>` : '';
// RND-20261124-1: wrist size helper for bracelet pages
const wristGuide = (name) => `<details class="size-guide wrist-guide"><summary>Find your wrist size</summary><ol><li>Wrap a soft tape or a strip of paper around your wrist, just below the wrist bone.</li><li>Mark the spot where it meets.</li><li>Measure the length in inches.</li></ol><table class="prod-table wrist-table"><caption>Classic fit: wrist plus 3/4 inch, rounded to the nearest 1/2 inch</caption><thead><tr><th>Your wrist</th><th>Bracelet length</th></tr></thead><tbody>${[[5.5, 6.5], [6, 7], [6.5, 7.5], [7, 8], [7.5, 8.5]].map(([w, l]) => `<tr><td>${w} in</td><td>${l} in</td></tr>`).join('')}</tbody></table><p>Tap your wrist size to ask us which length fits:</p><div class="wrist-btns">${[6.5, 7, 7.5, 8].map((x) => `<a class="btn btn-whatsapp" href="${WA}?text=${encodeURIComponent('Hi, I like ' + name + ' and my wrist is about ' + x + ' inch. Which length do you suggest?')}" target="_blank" rel="noopener">${x} in</a>`).join('')}</div><p>Not sure? Message us your wrist size and we will confirm.</p><a class="btn btn-whatsapp" href="${WA}?text=${encodeURIComponent('Hi, my wrist size is ___ inches. Bracelet: ' + name)}" target="_blank" rel="noopener">Send my wrist size</a></details>`;

// category pages
// RND-20261129-2: link to the tennis bracelet gift guide from bracelet pages
// RND-20261130-3: one-tap size help (WhatsApp) above the first card on the pages where size matters
const sizeHelpLine = `<p class="size-help">Not sure of her size? <a href="${WA}?text=${encodeURIComponent('Hi Style Of Life, I need help with sizing.')}" target="_blank" rel="noopener">Message us on WhatsApp</a> and we confirm the fit.</p>`;
const wristHelpLine = `<p class="size-help">Not sure of her wrist size? <a href="${WA}?text=${encodeURIComponent('Hi Style Of Life, I need help with her wrist size.')}" target="_blank" rel="noopener">Message us on WhatsApp</a> and we will help. <a href="/guides/tennis-bracelet-gift-for-her.html">How to measure a wrist</a></p>`;
const giftGuideLine = '<p class="gift-guide-link">Shopping for a gift? <a href="/guides/tennis-bracelet-gift-for-her.html">Read how to choose size, stone and metal</a></p>';
// SEO-20261225-4: newest real change date among a page's pieces (sitemap lastmod); empty when the dates are unknown
const lastOf = (list) => list.map((p) => p.updated).filter(Boolean).sort().pop() || '';
// RND-20261226-1: "Layering ideas" block for the necklaces page. The three linked pieces are found in the product data (NCK09, one initial necklace, one lariat); if any is missing the block is not written. No price, chain length, stone count or delivery claim.
const layeringBlock = (() => {
  const ok = (p) => p && p.slug && p.name && lowPrice(p);
  const flower = items.find((p) => String(p.sku || '').toUpperCase() === 'NCK09' && ok(p));
  const ini = items.filter((p) => p.category === 'initial-necklaces' && ok(p)).sort((a, b) => String(a.sku).localeCompare(String(b.sku)))[0];
  const lar = items.find((p) => /lariat/i.test(p.name) && ok(p));
  if (!flower || !ini || !lar) return '';
  const lk = (p) => `<a href="/products/${p.slug}.html">${esc(p.name)}</a>`;
  return `<div class="layer-ideas"><h2>Layering ideas</h2><p>Wear a short initial pendant with a longer dainty pendant, and keep each piece a different length so they sit apart. A branch pendant and a lariat are easy partners for an initial.</p><p>Start with: ${lk(flower)} &middot; ${lk(ini)} &middot; ${lk(lar)}</p></div>`;
})();
// RND-20261229-1: "Silver and cuff picks" block on the bracelets page. The three cuffs (BRC07, BRC10, BRC15) are read from the product data; if any is missing the block is not written. All three have a 925 Silver option. No price, stone count, carat or delivery claim.
const cuffPicks = (() => {
  const ok = (p) => p && p.slug && p.name && lowPrice(p);
  const pick = ['BRC07', 'BRC10', 'BRC15'].map((k) => items.find((p) => String(p.sku || '').toUpperCase() === k && ok(p)));
  return pick.every(Boolean) ? pick : null;
})();
const cuffBlock = cuffPicks ? `<div class="layer-ideas silver-cuffs" id="silver-cuffs"><h2>Silver and cuff picks</h2><p>A cuff is the quickest bracelet to put on. Pair it with a simple chain bracelet. Each of these can be made in 925 Silver.</p><p>${cuffPicks.map((p) => `<a href="/products/${p.slug}.html">${esc(p.name)}</a>`).join(' &middot; ')}</p></div>` : '';
// RND-20261229-2: "Wear it with" line on the three cuff pages only: one necklace (NCK05), one earring (first earring by SKU) and the Valentine's page. Text only, no price. Written only when all targets exist.
const wearWithLine = (p) => {
  if (!cuffPicks || !cuffPicks.some((c) => c.sku === p.sku)) return '';
  const ok = (x) => x && x.slug && x.name && lowPrice(x);
  const nck = items.find((x) => String(x.sku || '').toUpperCase() === 'NCK05' && ok(x));
  const ear = items.filter((x) => x.category === 'earrings' && ok(x)).sort((a, b) => String(a.sku).localeCompare(String(b.sku)))[0];
  if (!nck || !ear || !valPage) return '';
  return `<p class="prod-explore wear-with"><b>Wear it with:</b> <a href="/products/${nck.slug}.html">${esc(nck.name)}</a> &middot; <a href="/products/${ear.slug}.html">${esc(ear.name)}</a> &middot; <a href="${valPage.url}">Valentine&rsquo;s Day gift ideas</a></p>`;
};
const catPages = [];
for (const [key, cfg] of Object.entries(CATS)) {
  const list = items.filter((p) => p.category === key);
  if (list.length < 2) continue;
  catPages.push({ key, cfg, list });
  const faq = noXmasFaq(cfg.faq);
  const ogImg = (list.find((p) => p.image) || {}).image || siteOg;
  const body = `<section class="section cat-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/jewelry.html">Jewelry</a> › <span>${esc(cfg.short)}</span></nav>
  <div class="section-head"><h1>${esc(cfg.label)}</h1></div>
  ${xmasLine()}${key === 'bracelets' ? wristHelpLine : key === 'rings' ? sizeHelpLine : ''}
  <div class="cat-intro">${cfg.intro.filter((t) => XMAS_ON || !/^Christmas gift:/.test(t)).map((t) => `<p${/^Christmas gift:/.test(t) ? ' class="xmas-until"' : ''}>${esc(t)}</p>`).join('')}${key === 'bracelets' ? giftGuideLine : ''}</div>
  ${key === 'necklaces' ? layeringBlock : ''}${key === 'bracelets' ? cuffBlock : ''}
  <div class="sgrid">${list.map(card).join('\n')}</div>
  ${key === 'rings' ? ringGuide('ring-size-guide') : ''}
  <div class="cat-more">${catNav(key)}</div>
  <div class="cat-faq"><h2>${esc(cfg.short)} questions, answered</h2>${faq.map(faqItem).join('')}</div>${XMAS_JS}
</section>`;
  const schema = [breadcrumbLd([['Home', '/'], ['Jewelry', '/jewelry.html'], [cfg.short, '/' + cfg.slug + '.html']]),
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: cfg.label, url: DOMAIN + '/' + cfg.slug + '.html', description: cfg.desc, isPartOf: { '@id': DOMAIN + '/#website' }, about: { '@id': DOMAIN + '/#store' } },
    { '@context': 'https://schema.org', '@type': 'ItemList', name: cfg.label, itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: DOMAIN + '/products/' + p.slug + '.html', name: p.name })) },
    faqLd(faq)];
  write(cfg.slug + '.html', page({ title: cfg.title, desc: cfg.desc, urlPath: '/' + cfg.slug + '.html', image: ogImg, schema, body, ch }));
  urls.push(['/' + cfg.slug + '.html', 0.8, 'weekly', lastOf(list)]);
}
// RND-20261129-1 / RND-20261204-1: generated gift pages by budget; starting prices are read from the product data (never typed by hand)
const GIFT_TIERS = [50, 100, 500];
const giftPages = [];
for (const GIFT_MAX of GIFT_TIERS) {
  const gItems = items.filter((p) => !['loose-diamonds', 'custom-design'].includes(p.category) && lowPrice(p) && fromPrice(p) <= GIFT_MAX)
    .sort((a, b) => (a.category === 'bracelets' ? 0 : 1) - (b.category === 'bracelets' ? 0 : 1) || fromPrice(a) - fromPrice(b));
  if (gItems.length < 3) continue; // fewer than 3 pieces: skip this tier
  const gUrl = `/gifts-under-${GIFT_MAX}.html`;
  giftPages.push({ max: GIFT_MAX, url: gUrl, label: `Gifts under $${GIFT_MAX}` });
  const bf = (CATS.bracelets && CATS.bracelets.faq) || [];
  const pick = (q) => bf.find((x) => x[0] === q);
  const gfaq = [pick('How do I choose the right size?'), ['How long does it take to receive my order?', 'Every piece is made to order in Surat, India: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time. Every parcel ships worldwide with tracking. Delivery is free on most pieces; any shipping fee is shown before you order.'], pick('Which metals can I choose?')].filter(Boolean);
  const gdesc = `Jewelry gifts with starting prices under $${GIFT_MAX} from Style Of Life: made to order in Surat, India. Tracked delivery worldwide, free on most pieces.`;
  const gname = `Jewelry gifts with starting prices under $${GIFT_MAX}`;
  const body = `<section class="section cat-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/jewelry.html">Jewelry</a> › <span>Gifts under $${GIFT_MAX}</span></nav>
  <div class="section-head"><h1>Jewelry Gifts With Starting Prices Under $${GIFT_MAX}</h1></div>
  ${valOrderBy('val-orderby')}${xmasLine()}<p class="xmas-line valentine-line">Valentine&rsquo;s Day is Sunday, February 14, 2027. Order a gift now: we send a printable gift card with a photo of your piece the same day. Made to order (7 to 8 days manufacturing time, then 7 to 10 working days delivery time), tracked delivery.</p>${sizeHelpLine}
  <div class="cat-intro"><p>Every piece here has a starting price of $${GIFT_MAX} or less, with bracelets first. The final price depends on the metal you choose. Pieces with an AD (American Diamond) option use a diamond simulant, sold without a certificate.</p><p>Each piece is made to order in Surat, India, with tracked delivery worldwide (free on most pieces; any shipping fee is shown before you order) and a gift box included. <a href="/guides/tennis-bracelet-gift-for-her.html">How to choose a tennis bracelet gift</a></p></div>
  <div class="sgrid">${gItems.map(card).join('\n')}</div>
  <div class="cat-more">${catNav('')}</div>
  <div class="cat-faq"><h2>Gift questions, answered</h2>${gfaq.map(faqItem).join('')}</div>${XMAS_JS}
</section>`;
  const gschema = [breadcrumbLd([['Home', '/'], ['Jewelry', '/jewelry.html'], [`Gifts under $${GIFT_MAX}`, gUrl]]),
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: gname, url: DOMAIN + gUrl, description: gdesc, isPartOf: { '@id': DOMAIN + '/#website' }, about: { '@id': DOMAIN + '/#store' } },
    { '@context': 'https://schema.org', '@type': 'ItemList', name: gname, itemListElement: gItems.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: DOMAIN + '/products/' + p.slug + '.html', name: p.name })) },
    faqLd(gfaq)];
  write(gUrl.slice(1), page({ title: `Jewelry Gifts With Starting Prices Under $${GIFT_MAX} | Style Of Life`, desc: gdesc, urlPath: gUrl, image: (gItems.find((p) => p.image) || {}).image || siteOg, schema: gschema, body, ch }));
  urls.push([gUrl, 0.8, 'weekly', lastOf(gItems)]);
}
const giftsOk = giftPages.some((g) => g.max === 500);
// RND-20261213-1: Valentine's gift guide page. Picks, photos, names, From prices and links all come from the product data (never typed by hand). No discount, no arrival date promise, no certificate wording.
const VAL_URL = '/valentines-day-jewelry-gifts.html';
let valPage = null;
{
  const ok = (p) => p.name && lowPrice(p) && !/^RNG33$/i.test(String(p.sku || ''));
  const pickFrom = (cat, not) => { const l = items.filter((p) => p.category === cat && ok(p) && !not.includes(p)); return l.find((p) => p.image) || l[0]; };
  const brc = items.find((p) => String(p.sku || '').toUpperCase() === 'BRC18' && ok(p));
  const picks = [];
  if (brc) picks.push(['Tennis bracelet', brc]);
  const b2 = pickFrom('bracelets', [brc]); if (b2) picks.push(['Another bracelet', b2]);
  const n1 = pickFrom('initial-necklaces', []); if (n1) picks.push(['Initial necklace', n1]);
  const e1 = pickFrom('earrings', []); if (e1) picks.push(['Earrings', e1]);
  const r1 = pickFrom('rings', []); if (r1) picks.push(['Ring', r1]);
  // RND-20261221-1: the Toi et Moi necklace (second ad product) is a 6th pick, same card code, only if it is in the data.
  const tem = items.find((p) => String(p.sku || '').toUpperCase() === 'TOIMOI-S925' && ok(p) && p.slug);
  if (tem) picks.push(['Toi et Moi necklace', tem]);
  if (picks.length >= 4) {
    const gl = (max) => giftPages.find((g) => g.max === max);
    const budget = [gl(100), gl(500)].filter(Boolean).map((g) => `<a href="${g.url}">${esc(g.label)}</a>`).join(' · ');
    const vfaq = [
      ['How do I choose the right size?', 'For a bracelet, wrap a soft tape around her wrist just below the wrist bone and message us the number in inches. For a ring, send us her ring size. If you are not sure, message us on WhatsApp and we help you work it out before you order.'],
      ['Which metals can I choose?', 'Most pieces are made in 925 silver, 9K gold, 14K gold or 18K gold, and each product page lists the price for every metal it comes in.'],
      ['Is every piece made to order?', 'Yes. Every piece is made to order in Surat, India: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time. We send a printable gift card with a photo of your piece the same day you order.'],
      ['How is it delivered?', 'Every parcel ships worldwide with tracking and a gift box is included. Delivery is free on most pieces; any shipping fee is shown before you order.'],
      // RND-20261227-2: Galentine's Day question. Plain text goes to FAQPage JSON-LD, the 3rd item is the same answer with links. No date promise.
      ['Do you have a gift for a friend for Galentine\'s Day?', 'Yes, our necklaces and earrings are easy gifts for a friend. Every piece is made to order, so message us on WhatsApp early and we will confirm timing for Galentine\'s Day (Saturday, February 13, 2027).', `Yes, our <a href="/diamond-necklaces.html">necklaces</a> and <a href="/diamond-earrings.html">earrings</a> are easy gifts for a friend. Every piece is made to order, so <a href="${WA}?text=${encodeURIComponent('Hi Style Of Life, I would like a gift for a friend for Galentine\'s Day. Can you confirm timing?')}" target="_blank" rel="noopener">message us on WhatsApp</a> early and we will confirm timing for Galentine&rsquo;s Day (Saturday, February 13, 2027).`]
    ];
    // RND-20261215-1: one true gift sentence per style and a clear price label per stone family. Every number is read from the product data; nothing is typed by hand.
    const GIFT_WHY = { bracelets: 'A bracelet she can wear every day. Made to order, gift box included.', 'initial-necklaces': 'Carries her letter, so it feels personal. Made to order, gift box included.', earrings: 'A pair she can wear with anything. Made to order, gift box included.', rings: 'Made in her size: message us her ring size before you order. Gift box included.' };
    const valPrice = (p) => {
      const lo = fromPrice(p);
      if (!lo) return '';
      if (adMix(p)) {
        const vs = (p.variants || []).filter((v) => v && v.label && num(v.price).length);
        const minOf = (l) => (l.length ? Math.min(...[].concat(...l.map((v) => num(v.price)))) : null);
        const ad = minOf(vs.filter(isAdVar)), other = minOf(vs.filter((v) => !isAdVar(v)));
        const kind = (optParts(p.stone) || {}).kind;
        if (ad && other && kind && /^(moissanite|lab grown diamond)$/i.test(kind)) return `<p class="scard-price val-price">${esc(kind)} from ${money(other)}</p><p class="scard-meta val-price-ad">American Diamond option (diamond simulant) from ${money(ad)}</p>`;
      }
      return '';
    };
    // RND-20261227-1: the same picks, grouped by who the gift is for. Groups without a pick are dropped; no price, stone count or delivery promise in the group text.
    const pickHtml = ([lab, p]) => `<div class="val-pick"><p class="val-label">${esc(lab)}</p>${card(p, valPrice(p))}${GIFT_WHY[p.category] ? `<p class="val-why"><b>Why it makes a gift:</b> ${esc(GIFT_WHY[p.category])}</p>` : ''}</div>`;
    const byLab = (...labs) => picks.filter((x) => labs.includes(x[0]));
    const vGroups = [
      ['for-partner', 'For your partner', 'Pieces to give the person you love.', byLab('Tennis bracelet', 'Ring', 'Toi et Moi necklace')],
      ['for-mom', 'For mom', 'A personal piece she can wear every day.', byLab('Initial necklace')],
      ['for-daughter', 'For your daughter', 'A bracelet she can keep and wear.', byLab('Another bracelet')],
      ['for-friend', 'For a friend (Galentine&rsquo;s Day, Sat 13 Feb 2027)', 'A small gift to share with a friend.', byLab('Earrings')]
    ].filter((g) => g[3].length);
    const toc = [['picks', 'Gift picks'], ['choose', 'How to choose'], ['faq', 'Quick answers']];
    const body = `<section class="section cat-page guide-page val-guide">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/jewelry.html">Jewelry</a> › <span>Valentine&rsquo;s Day gifts</span></nav>
  <div class="section-head"><h1>Valentine&rsquo;s Day Jewelry Gifts</h1></div>
  ${valOrderBy('val-orderby')}${valEarly('val-early', 'Hi Style Of Life, I would like to order a Valentine\'s Day gift. Can you confirm timing for my date?')}<p class="val-updated">Updated: ${TODAY}</p>
  <div class="guide-body"><p class="guide-answer"><b>Valentine&rsquo;s Day is Sunday, February 14, 2027. Every piece below is made to order in Surat, India, with 7 to 8 days manufacturing time and 7 to 10 working days delivery time, with tracked delivery worldwide and a gift box included.</b></p>
  <p class="val-plan"><b>Plan ahead for Valentine&rsquo;s Day.</b> Pieces are made to order: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time. <a href="${WA}?text=${encodeURIComponent('Hi Style Of Life, can you tell me the delivery date for a Valentine\'s Day gift?')}" target="_blank" rel="noopener">Message us on WhatsApp for your delivery date</a>.</p>
  ${brc || tem ? `<p>Popular picks: ${[brc, tem].filter(Boolean).map((p) => `<a href="/products/${p.slug}.html">${esc(p.name)}</a>`).join(' · ')}.</p>` : ''}
  <nav class="val-toc" aria-label="On this page"><ul>${toc.map((t) => `<li><a href="#${t[0]}">${t[1]}</a></li>`).join('')}</ul></nav></div>
  <h2 id="picks" class="val-h2">Gift picks</h2>
  ${vGroups.length ? `<nav class="val-jump" aria-label="Gifts by recipient"><ul>${vGroups.map((g) => `<li><a href="#${g[0]}">${g[1]}</a></li>`).join('')}</ul></nav>` : ''}
  ${vGroups.map((g) => `<div class="val-group" id="${g[0]}"><h3>${g[1]}</h3><p class="val-group-note">${g[2]}</p><div class="sgrid">${g[3].map(pickHtml).join('\n')}</div></div>`).join('\n')}
  <div class="guide-body">
    <h2 id="choose">How to choose</h2>
    <p><b>By budget:</b> ${budget || '<a href="/jewelry.html">see all jewelry</a>'}. Each piece lists its starting price and the price for every metal.</p>
    <p><b>By size:</b> for a bracelet, measure her wrist as shown in our <a href="/guides/tennis-bracelet-gift-for-her.html">tennis bracelet gift guide</a>. For a ring, see <a href="/guides/how-to-measure-ring-size-at-home.html">how to measure ring size at home</a>. For a necklace, an <a href="/guides/how-to-choose-an-initial-necklace-gift.html">initial necklace</a> is a personal choice.</p>
    <p><b>By metal:</b> <a href="/guides/925-silver-vs-9k-14k-18k-gold.html">925 silver or 9K, 14K and 18K gold</a> explained in plain words.</p>
    <p><b>By style:</b> <a href="/diamond-bracelets.html">bracelets</a>, <a href="/diamond-initial-necklaces.html">initial necklaces</a>, <a href="/diamond-earrings.html">earrings</a> and <a href="/diamond-necklaces.html">necklaces</a>. Questions? <a href="${WA}?text=${encodeURIComponent('Hi Style Of Life, I need help choosing a Valentine\'s Day gift.')}" target="_blank" rel="noopener">Message us on WhatsApp</a>.</p>
  </div>
  <div class="cat-faq" id="faq"><h2>Quick answers</h2>${vfaq.map(faqItem).join('')}</div>
  <div class="cat-more">${catNav('')}</div>
</section>`;
    const vdesc = 'Valentine\'s Day jewelry gifts from Style Of Life: bracelets, initial necklaces, earrings and rings, made to order in Surat, India, with tracked delivery worldwide.';
    const vtitle = 'Valentine\'s Day Jewelry Gifts | Style Of Life';
    const vschema = [breadcrumbLd([['Home', '/'], ['Jewelry', '/jewelry.html'], ['Valentine\'s Day gifts', VAL_URL]]),
      { '@context': 'https://schema.org', '@type': 'Article', headline: 'Valentine\'s Day Jewelry Gifts', description: vdesc, datePublished: '2026-12-13', dateModified: TODAY, mainEntityOfPage: DOMAIN + VAL_URL, author: { '@type': 'Organization', name: 'Style Of Life', url: DOMAIN + '/' }, publisher: { '@type': 'Organization', name: 'Style Of Life', url: DOMAIN + '/' } },
      { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Valentine\'s Day jewelry gift picks', itemListElement: picks.map(([, p], i) => ({ '@type': 'ListItem', position: i + 1, url: DOMAIN + '/products/' + p.slug + '.html', name: p.name })) },
      faqLd(vfaq)];
    write(VAL_URL.slice(1), page({ title: vtitle, desc: vdesc, urlPath: VAL_URL, image: (picks[0][1] || {}).image || siteOg, schema: vschema, body, ch }));
    urls.push([VAL_URL, 0.7, 'weekly']);
    valPage = { url: VAL_URL, label: 'Valentine\'s Day gifts' };
  }
}
const giftTilesHtml = (giftPages.length || valPage) ? '<ul class="gift-tiles">' + [...(valPage ? [valPage] : []), ...giftPages].map((g) => `<li><a href="${g.url}">${esc(g.label)}</a></li>`).join('') + '</ul>' : '';
// RND-20261229-3: two extra link tiles on /jewelry.html only (friend gifts on the Valentine's page, silver and cuffs on the bracelets page). Each is written only when its target exists. No date in the text, so nothing goes stale.
const jewelryTilesHtml = (() => {
  if (!giftTilesHtml) return giftTilesHtml;
  const extra = (valPage ? `<li><a href="${valPage.url}#for-friend">Gifts for a friend</a></li>` : '') + (cuffBlock ? '<li><a href="/diamond-bracelets.html#silver-cuffs">Silver and cuffs</a></li>' : '');
  return giftTilesHtml.replace(/<\/ul>$/, () => extra + '</ul>');
})();
function catNav(current) {
  return '<h2>Shop other categories</h2><ul>' + Object.entries(CATS).filter(([k]) => k !== current && items.some((p) => p.category === k)).map(([k, c]) => `<li><a href="/${c.slug}.html">${esc(c.label)}</a></li>`).join('') + '<li><a href="/jewelry.html">All jewelry</a></li></ul>';
}

// product pages
// RND-20261213-3: BRC18 uses the phrase buyers search for (square cut); the stones are princess cut, also called square cut (stated in the product data)
const SQUARE_CUT = { BRC18: { title: 'Square Cut Moissanite Tennis Bracelet, Princess Cut | Style Of Life', lead: 'Square cut moissanite tennis bracelet (princess cut)' } };
{ const b = items.find((x) => String(x.sku || '').toUpperCase() === 'BRC18'); if (b && typeof b.description === 'string' && /^Moissanite Princess Cut Tennis Bracelet\b/i.test(b.description) && /square cut/i.test(`${b.stone || ''}`)) b.description = b.description.replace(/^Moissanite Princess Cut Tennis Bracelet/i, SQUARE_CUT.BRC18.lead); }
for (const p of items) {
  const cat = CATS[p.category];
  const catLabel = cat ? cat.short : (CAT_LABEL[p.category] || 'Jewelry');
  const catUrl = cat ? '/' + cat.slug + '.html' : '/jewelry.html';
  const lo = lowPrice(p), hi = highPrice(p), from = fromPrice(p);
  const bl = bullets(p.details);
  const gal = [p.image, ...(p.images || [])].filter((u, i, a) => u && a.indexOf(u) === i);
  const ready = !!READY_TO_SHIP[p.sku], freeShip = !hasShipFee(p);
  // RND-20261213-2: one plain line when only some options carry a shipping fee (labels and fee read from the data; no price changed)
  const shipNote = (() => {
    if (freeShip) return '';
    const vs = (p.variants || []).filter((v) => v.label);
    const fee = vs.filter((v) => shipFee(v) > 0), free = vs.filter((v) => !(shipFee(v) > 0));
    if (!fee.length || !free.length) return '';
    const list = (a) => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0];
    const fees = [...new Set(fee.map((v) => money(shipFee(v))))];
    const feeSentence = fee.length === 1 ? `The ${esc(fee[0].label)} option ships for ${fees[0]}, added at checkout.` : `The ${esc(list(fee.map((v) => v.label)))} options carry a shipping fee (${esc(list(fees))}), added at checkout.`;
    return `<p class="ship-note">Free tracked shipping on the ${esc(list(free.map((v) => v.label)))} ${free.length > 1 ? 'options' : 'option'}. ${feeSentence}</p>`;
  })();
  const descTail = lo ? `${hi && hi > from ? 'From ' : ''}${money(from)}. ${ready ? 'Ready to ship' : 'Made to order'}, ${freeShip ? 'free ' : ''}tracked worldwide delivery.` : 'Enquire on WhatsApp for today\'s price. Free delivery on most pieces.';
  const descBase = (p.description || '').replace(/\s+/g, ' ').replace(/\.+$/, '').replace(/[,.]?\s*Made to order in (your choice of )?(925|metal).*$/i, '').trim();
  let desc = descBase ? trim(descBase, 158 - descTail.length - 2).replace(/…$/, '') + '. ' + descTail : trim(descTail, 158);
  // RND-20261207-1: metal wording in title and meta description, taken only from the product data (p.metal)
  const metalPhrase = (() => {
    const m = String(p.metal || '');
    if (!m.trim()) return '';
    const silver = /925/.test(m), golds = (m.match(/\b(9|14|18|22)\s?K\b/gi) || []).map((x) => x.replace(/\s/g, '').toUpperCase());
    if (silver && golds.length > 1) return '925 silver or 9K to 18K gold';
    if (silver && golds.length === 1) return `925 silver or ${golds[0]} gold`;
    if (silver) return '925 sterling silver';
    if (golds.length) return `${golds.join(', ')} gold`;
    return '';
  })();
  const oldTitle = trim(`${p.name} | Style Of Life`, 62);
  const shortMetal = /^925 silver or/.test(metalPhrase) ? '925 silver and gold' : metalPhrase;
  const titleTry = [metalPhrase, shortMetal].filter(Boolean).map((m) => `${p.name} in ${m} | Style Of Life`).find((t) => t.length <= 72);
  let title = titleTry || oldTitle;
  const metalDesc = metalPhrase && lo ? `${p.name} in ${metalPhrase}. ${descTail}` : '';
  if (metalDesc && metalDesc.length <= 160) desc = metalDesc;
  const sqc = SQUARE_CUT[String(p.sku || '').toUpperCase()];
  const sqOk = !!(sqc && /square cut/i.test(`${p.stone || ''}`));
  if (sqOk) title = sqc.title;
  if (sqOk && lo) { const d = `${sqc.lead}${metalPhrase ? ' in ' + metalPhrase : ''}. ${descTail}`; if (d.length <= 160) desc = d; }
  let related = items.filter((q) => q.category === p.category && q !== p);
  if (p.category === 'bracelets') {
    // RND-20261129-3: nearest alternatives first: same stone family (lab grown diamond vs moissanite/colorstone), then closest starting price. Prices come from the data.
    const fam = (x) => (/lab grown diamond/i.test(`${x.name} ${x.stone || ''}`) && !/moissanite/i.test(`${x.name} ${x.stone || ''}`) ? 'diamond' : 'other');
    const base = fromPrice(p), myFam = fam(p);
    const dist = (x) => (base && fromPrice(x) ? Math.abs(fromPrice(x) - base) : Infinity);
    related.sort((a, b) => (fam(a) === myFam ? 0 : 1) - (fam(b) === myFam ? 0 : 1) || dist(a) - dist(b));
  }
  related = related.slice(0, 4);
  const waText = encodeURIComponent(`Hi Style Of Life, I'm interested in ${p.name}${p.sku ? ' (SKU ' + p.sku + ')' : ''}.${p.category === 'bracelets' ? ' My wrist size is ___ inches.' : ''}`);
  const askText = encodeURIComponent(`Hi, I have a question about ${p.name} (${DOMAIN}/products/${p.slug}.html)`);
  const pfaq = productFaq(p, from, hi);
  // RND-20261203-2: descriptive photo alt text built from the product data (stone word only when exactly one of moissanite / lab grown diamond applies; no certificate words)
  const altBase = (() => {
    if (p.alt && p.alt !== p.name) return p.alt;
    const src = `${p.name} ${p.stone || ''}`.toLowerCase();
    const moi = /moissanite/.test(src), lab = /lab[ -]grown diamond/.test(src);
    const stoneWord = moi && !lab ? 'moissanite' : lab && !moi ? 'lab grown diamond' : '';
    let base = p.name;
    if (stoneWord && !p.name.toLowerCase().includes(stoneWord)) base += ', ' + stoneWord;
    if (metalPhrase) base += ' in ' + metalPhrase;
    return base;
  })();
  // RND-20261201-1: plain text link to Pinterest's save page (no script, no widget, no tracking). Text comes from the product data; no certificate words.
  const pinDesc = trim(`${p.name}, made to order jewelry gift from Style Of Life.${p.metal ? ' Metals: ' + p.metal + '.' : ''}`.replace(/\b(SGL|certified|certificate)\b/gi, '').replace(/\s{2,}/g, ' '), 480);
  const pinLink = gal.length ? `<p class="pin-save"><a href="https://www.pinterest.com/pin/create/button/?url=${encodeURIComponent(DOMAIN + '/products/' + p.slug + '.html')}&amp;media=${encodeURIComponent(gal.find((u) => { const d = IMGDIM.get(u); return d && d.h >= 1.3 * d.w; }) || gal[0])}&amp;description=${encodeURIComponent(desc)}" target="_blank" rel="noopener">Save to Pinterest</a></p>` : '';
  // RND-20261201-2: product tags that Pinterest rich pins read; price is the same From price shown on the page
  // RND-20261209-1: meta price = price of the option shown selected on landing (first option, same as the page script); falls back to the From price. Prices come only from the data.
  const defVar = (p.variants || []).filter((v) => v.label)[0];
  const dl = delSpan(p, defVar);
  const vsp = adMix(p) ? { st: optParts(p.stone), mt: optParts(p.metal) } : null;
  const defPrice = defVar && num(defVar.price).length ? num(defVar.price)[0] : from;
  const pinMeta = lo ? `<meta property="product:price:amount" content="${Number(defPrice).toFixed(2)}">\n<meta property="product:price:currency" content="USD">\n<meta property="product:availability" content="in stock">` : '';  // RND-20261228-1: same value as the JSON-LD offer (InStock)
  // RND-20261122-1: only lines that are true for this piece (certificate line only for SGL certified lab grown diamond pieces)
  const trustLines = [];
  if (/SGL/i.test(p.stone || '') && /diamond/i.test(p.stone || '') && !/moissanite|colorstone/i.test(p.stone || '')) trustLines.push((p.variants || []).some((v) => v && /(american diamond|^AD\b|alloy)/i.test(v.label || '')) ? 'SGL certificate with the lab grown diamond options' : 'SGL certified lab grown diamond');
  trustLines.push(ready ? 'Made in Surat, India' : 'Made to order in Surat, India');
  const chainNote = ['necklaces', 'initial-necklaces'].includes(p.category) && /chain/i.test(p.details || '');
  const rows = (p.variants || []).map((v) => `<tr><th scope="row">${esc(v.label)}${/(american diamond|^AD\b)/i.test(v.label || "") ? ' (diamond simulant)' : ''}</th><td>${esc(v.price)}</td></tr>`).join('');
  const body = `<section class="section prod-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/jewelry.html">Jewelry</a> › <a href="${catUrl}">${esc(catLabel)}</a> › <span>${esc(p.name)}</span></nav>
  <div class="prod-grid">
    <div class="prod-media">${gal.length ? `<img id="pmain" fetchpriority="high" src="${esc(gal[0])}" alt="${esc(gal.length > 1 ? `${altBase}, photo 1 of ${gal.length}` : altBase)}" width="900" height="900">` : '<div class="prod-ph" aria-hidden="true"></div>'}${gal.length > 1 ? `
      <div class="prod-thumbs">${gal.map((u, i) => `<button type="button" class="pt${i ? '' : ' on'}" data-src="${esc(u)}" aria-label="Show photo ${i + 1} of ${gal.length}"><img src="${esc(u)}" alt="${esc(altBase)}, photo ${i + 1} of ${gal.length}" width="120" height="120" loading="lazy" decoding="async"></button>`).join('')}</div>
      <script>(function(){var m=document.getElementById('pmain');if(!m)return;var bs=[].slice.call(document.querySelectorAll('.prod-thumbs .pt')),cur=0,timer=null,resume=null,vis=true,reduce=window.matchMedia&&(matchMedia('(prefers-reduced-motion: reduce)').matches||matchMedia('(min-width:821px)').matches);bs.forEach(function(b){try{(new Image()).src=b.getAttribute('data-src');}catch(e){}});var wrap=m.parentNode,ov=document.createElement('div');ov.className='pg-ov';var cnt=document.createElement('span');cnt.className='pg-count';ov.appendChild(cnt);var dots=document.createElement('div');dots.className='pg-dots';bs.forEach(function(b,i){var d=document.createElement('button');d.type='button';d.className='pg-dot';d.setAttribute('aria-label','Photo '+(i+1));d.addEventListener('click',function(){show(i,i>cur?1:-1);pause();});dots.appendChild(d);});ov.appendChild(dots);var pv=document.createElement('button');pv.type='button';pv.className='pg-arr pg-prev';pv.setAttribute('aria-label','Previous photo');pv.textContent='\u2039';pv.addEventListener('click',function(){show(cur-1,-1);pause();});var nx=document.createElement('button');nx.type='button';nx.className='pg-arr pg-next';nx.setAttribute('aria-label','Next photo');nx.textContent='\u203a';nx.addEventListener('click',function(){show(cur+1,1);pause();});ov.appendChild(pv);ov.appendChild(nx);var hint=document.createElement('span');hint.className='pg-hint';hint.textContent='Swipe for more photos';ov.appendChild(hint);setTimeout(function(){hint.style.opacity='0';},5000);wrap.appendChild(ov);function upd(){cnt.textContent=(cur+1)+' / '+bs.length;[].slice.call(dots.children).forEach(function(d,i){d.classList.toggle('on',i===cur);});}upd();var busy=null;function show(i,dir,ax){dir=dir||1;ax=ax||'Y';cur=(i+bs.length)%bs.length;var src=bs[cur].getAttribute('data-src');m.src=src;bs.forEach(function(x){x.classList.remove('on');});bs[cur].classList.add('on');upd();try{var t=bs[cur].parentNode;t.scrollTo?t.scrollTo({left:bs[cur].offsetLeft-t.offsetLeft,behavior:'smooth'}):0;}catch(e){}}function stop(){clearInterval(timer);timer=null;}function start(){stop();if(reduce||!vis||document.hidden)return;timer=setInterval(function(){show(cur+1,1);},3500);}function pause(){stop();clearTimeout(resume);resume=setTimeout(start,7000);}bs.forEach(function(b,i){b.addEventListener('click',function(){show(i,i>cur?1:-1);pause();});});var x0=null,y0=null;m.addEventListener('touchstart',function(e){stop();clearTimeout(resume);x0=e.touches[0].clientX;y0=e.touches[0].clientY;},{passive:true});m.addEventListener('touchend',function(e){if(x0!==null){var dx=e.changedTouches[0].clientX-x0,dy=e.changedTouches[0].clientY-y0;x0=null;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.5){show(dx<0?cur+1:cur-1,dx<0?1:-1,'X');}}pause();},{passive:true});m.addEventListener('touchcancel',function(){x0=null;pause();},{passive:true});m.addEventListener('mouseenter',stop);m.addEventListener('mouseleave',start);document.addEventListener('visibilitychange',function(){document.hidden?stop():start();});if('IntersectionObserver' in window){new IntersectionObserver(function(en){vis=en[0].isIntersecting;vis?start():stop();},{threshold:.4}).observe(m);}else{start();}})();</script>` : ''}${pinLink}${gal.length ? '<script src="/js/lightbox.js" defer></script>' : ''}</div>
    <div class="prod-info">
      <h1>${esc(p.name)}</h1>
      ${p.sku ? `<p class="prod-sku">SKU: ${esc(p.sku)}</p>` : ''}
      ${lo ? `<p class="prod-price">${hi && hi > from ? 'From ' : ''}${money(from)}${hi && hi > from ? ` <span>– up to ${money(hi)} depending on ${optWord(p)}</span>` : ''}</p>${ready ? '<p class="ready-badge">Ready in stock · delivery in 7 to 10 working days</p>' : ''}` : '<p class="prod-price">Enquire on WhatsApp <span>for today\'s price</span></p>'}
      ${p.category === 'bracelets' && lo ? valOrderBy('prod-orderby') : ''}
      ${p.category === 'bracelets' && lo ? valEarly('prod-orderby prod-early', 'Hi Style Of Life, I like ' + p.name + ' (' + DOMAIN + '/products/' + p.slug + '.html). Can you confirm timing for Valentine\'s Day?') : ''}
      ${lo && (p.variants || []).filter((v) => v.label).length ? `<div class="v-chips" role="radiogroup" aria-label="Choose your option"><p class="v-title">${p.category === 'loose-diamonds' ? 'Choose Your Carat' : adMix(p) ? 'Choose Your Stone and Metal' : chainOpts(p) ? 'Choose Your Metal and Chain Length' : 'Choose Your Metal'}</p><div class="v-list">${(p.variants || []).filter((v) => v.label).map((v, k) => `<button type="button" role="radio" aria-checked="${k ? 'false' : 'true'}" class="v-chip${k ? '' : ' on'}" data-i="${k}" data-label="${esc(v.label)}" data-price="${esc(v.price || '')}" data-ship="${esc(v.ship || '')}"${adMix(p) && isAdVar(v) ? ' data-ad="1"' : ''}${vsp && vsp.st ? ` data-stone="${esc(varStone(v, vsp.st))}"` : ''}${vsp && vsp.mt ? ` data-metal="${esc(varMetal(v, vsp.mt))}"` : ''}><span class="vc-l">${esc(v.label)}</span>${v.price ? `<span class="vc-p">${esc(v.price)}</span>` : ''}${shipFee(v) > 0 ? `<span class="vc-s">+ ${esc(money(shipFee(v)))} shipping</span>` : ''}</button>`).join('')}</div><p class="v-note">Price updates automatically when you select an option.</p></div>` : ''}
      ${lo ? shopRating : ''}
      ${lo ? `<p class="prod-del">${dl}</p>` : ''}
      ${p.category === 'bracelets' && lo ? '<div class="scratch-slot"></div><script src="/js/scratch.js" defer></script>' : ''}
      ${trustLines.length ? `<ul class="prod-trust">${trustLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${p.description ? `<p class="prod-desc">${esc(p.description)}</p>` : ''}
      ${rows ? `<table class="prod-table"><caption>Price by ${optWord(p)}</caption><tbody>${rows}</tbody></table>` : ''}
      ${p.category === 'bracelets' ? wristGuide(p.name) : ''}
      ${(p.metal || p.stone) ? `<ul class="prod-specs">${p.metal ? `<li><b>Metal</b> ${vsp && vsp.mt ? `<span id="spec-metal">${esc(varMetal(defVar, vsp.mt))}</span>` : esc(p.metal)}</li>` : ''}${p.stone ? `<li><b>Stone</b> ${vsp && vsp.st ? `<span id="spec-stone">${esc(varStone(defVar, vsp.st))}</span>` : esc(p.stone)}</li>` : ''}</ul>` : ''}
      ${!lo ? `<table class="prod-table"><caption>Details</caption><tbody><tr><th scope="row">Product</th><td>${esc(p.name)}</td></tr>${p.stone ? `<tr><th scope="row">Stone</th><td>${esc(p.stone)}</td></tr>` : ''}${p.sku ? `<tr><th scope="row">SKU</th><td>${esc(p.sku)}</td></tr>` : ''}<tr><th scope="row">Price</th><td>Enquire on WhatsApp</td></tr><tr><th scope="row">Delivery</th><td>Ships worldwide with tracking</td></tr></tbody></table><details class="prod-sizes-d"><summary>Diamond size</summary><div class="size-pick"><label>Size (mm)<select id="sz-mm"><option value="">Choose mm</option>${LOOSE_SIZES.map((z, i) => `<option value="${i}">${z[0]} mm</option>`).join('')}</select></label><label>Weight (carat) per stone, approx.<select id="sz-ct"><option value="">Choose carat</option>${LOOSE_SIZES.map((z, i) => `<option value="${i}">${z[1]} ct</option>`).join('')}</select></label></div><table class="prod-table prod-sizes"><caption>Size and approx. weight per stone</caption><thead><tr><th scope="col">No.</th><th scope="col">mm</th><th scope="col">Weight (carat) per stone, approx.</th></tr></thead><tbody>${LOOSE_SIZES.map((z, i) => `<tr><td>${i + 1}</td><td>${z[0]} mm</td><td>${z[1]}</td></tr>`).join('')}</tbody></table></details><script>(function(){var a=document.getElementById("sz-mm"),b=document.getElementById("sz-ct");if(!a||!b)return;var rows=document.querySelectorAll(".prod-sizes tbody tr");function hi(v){for(var i=0;i<rows.length;i++)rows[i].style.background=(String(i)===v)?"#f6efe0":"";}a.onchange=function(){b.value=a.value;hi(a.value);};b.onchange=function(){a.value=b.value;hi(b.value);};})();</script>` : ''}
      ${bl.length ? `<h2>Details</h2><ul class="prod-list">${bl.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${lo ? (ready ? `<p class="prod-gift">${dl} ${freeShip ? 'Free tracked' : 'Tracked'} delivery worldwide. Gift box included.</p>` : `<p class="prod-gift">${dl} ${freeShip ? 'Free tracked' : 'Tracked'} delivery worldwide. Gift box included.${XMAS_ON ? ' <span class="xmas-until">Order by Dec 10 for Christmas.</span>' : ''}</p>${XMAS_ON ? XMAS_JS : ''}`) : ''}
      ${lo ? `<p class="prod-giftcard"><b>Order a gift now:</b> we send you a printable gift card with a photo of your piece the same day. ${dl} Tracked delivery.</p>` : ''}
      ${lo ? `${(p.variants || []).filter((v) => v.label).length ? `<input type="hidden" id="v-sel-fallback">` : ''}<div class="pers-box"><label for="pers">Add personalisation <span>(optional)</span></label><textarea id="pers" rows="2" maxlength="200" placeholder="Engraving, initials, ring size or any note"></textarea></div><div class="buy-row"><div class="qty"><button type="button" data-q="-1" aria-label="Decrease quantity">&minus;</button><input id="qty" type="number" min="1" max="10" value="1" inputmode="numeric" aria-label="Quantity"><button type="button" data-q="1" aria-label="Increase quantity">+</button></div><button type="button" class="btn-cart bag-btn" id="add-cart" data-sku="${esc(p.sku || '')}" data-name="${esc(p.name)}" data-img="${esc(gal[0] || '')}" data-url="/products/${esc(p.slug)}.html" data-price="${esc(lo ? money(lo) : '')}"><span class="bt">Add to bag</span><span class="bk" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></button></div><p class="v-note pay-note">Secure checkout with PayPal or a credit or debit card.</p>
      <p class="ship-est" id="ship-est"><span id="se-fb">${dl}${ready || !XMAS_ON ? '' : '<span class="xmas-until"> Order by Dec 10 for Christmas.</span>'}</span></p><p class="ship-line" id="ship-line"${freeShip ? ' data-free="1"' : ''}>${(() => { const v0 = (p.variants || []).filter((v) => v.label)[0]; if (freeShip || !v0) return ''; return shipFee(v0) > 0 ? `Shipping: <b>${esc(money(shipFee(v0)))}</b> tracked worldwide, added at checkout.` : 'Free tracked shipping on this option.'; })()}</p>${shipNote}<p class="ask-q"><a href="${WA}?text=${askText}" target="_blank" rel="noopener">${ready ? 'Ask on WhatsApp for more photos or a video of this piece' : 'Ask a question on WhatsApp'}</a></p><ol class="ship-steps" aria-label="How your order arrives">${ready ? '' : '<li class="xmas-until">Order by Dec 10 for Christmas</li>'}<li>${dl}</li><li>Tracked delivery worldwide, gift box included. <a href="${WA}?text=${askText}" target="_blank" rel="noopener">Ask us on WhatsApp for your delivery date.</a></li></ol>${XMAS_JS}
      ${lo ? `<div class="after-order" aria-label="What happens after you order"><p class="ao-title">What happens after you order</p><ol><li><b>1</b><span>Order and get your gift card the same day.</span></li><li><b>2</b><span>${dl}</span></li><li><b>3</b><span>Tracked delivery, shipping shown before you pay.</span></li></ol></div>` : ''}
      <script src="/js/cart.js"></script><script>(function(){var q=document.getElementById('qty'),add=document.getElementById('add-cart'),chips=[].slice.call(document.querySelectorAll('.v-chip')),cur=chips[0]||null;chips.forEach(function(c){c.addEventListener('click',function(){chips.forEach(function(x){x.classList.remove('on');x.setAttribute('aria-checked','false');});c.classList.add('on');c.setAttribute('aria-checked','true');cur=c;sl();up();vs();dv();});});function up(){var pe=document.querySelector('.prod-price');if(!pe||!cur||!cur.getAttribute('data-price'))return;pe.innerHTML=cur.getAttribute('data-price')+'<span class="sel-line">'+cur.getAttribute('data-label')+' \u00b7 Selected</span>';}up();function vs(){if(!cur)return;var a=cur.getAttribute('data-stone'),b=cur.getAttribute('data-metal'),x=document.getElementById('spec-stone'),y=document.getElementById('spec-metal');if(x&&a)x.textContent=a;if(y&&b)y.textContent=b;}vs();function dv(){if(!cur)return;var k=cur.getAttribute('data-ad')?'data-ad':'data-made';[].forEach.call(document.querySelectorAll('.js-del'),function(e){var t=e.getAttribute(k);if(t)e.textContent=t;});}dv();function sl(){var e=document.getElementById('ship-line');if(!e)return;var h=cur?cur.getAttribute('data-ship'):'';e.innerHTML=h?'Shipping: <b>'+h+'</b> tracked worldwide, added at checkout.':(e.getAttribute('data-free')?'':'Free tracked shipping on this option.');}sl();[].forEach.call(document.querySelectorAll('.qty button'),function(x){x.addEventListener('click',function(){var v=parseInt(q.value,10)||1;v+=parseInt(x.getAttribute('data-q'),10);q.value=Math.max(1,Math.min(10,v));});});if(window.SOLCart){SOLCart.ship('se-a','se-b');var sa=document.getElementById('se-a'),sf=document.getElementById('se-fb'),slive=document.getElementById('se-live');if(sa&&sf&&slive&&sa.textContent){sf.hidden=true;slive.hidden=false;}}if(add)add.addEventListener('click',function(){if(!window.SOLCart)return;SOLCart.add({sku:add.dataset.sku,name:add.dataset.name,img:add.dataset.img,url:add.dataset.url,variant:(cur?cur.getAttribute('data-label'):'')+((document.getElementById('pers')||{}).value?' | Note: '+document.getElementById('pers').value.trim():''),price:cur?cur.getAttribute('data-price'):add.dataset.price,ship:cur?cur.getAttribute('data-ship'):'',qty:parseInt(q.value,10)||1});if(SOLCart.pop)SOLCart.pop(add);setTimeout(function(){location.href='/cart.html';},1100);});})();</script>` : ''}
      <div class="prod-cta"${lo ? ' hidden' : ''}>
        ${lo ? '' : '<a class="btn btn-primary" href="#order-online">Order online</a>'}
        <a class="btn btn-whatsapp" href="${WA}?text=${waText}" target="_blank" rel="noopener">${lo ? 'Order on WhatsApp' : 'Enquire on WhatsApp'}</a>
        ${p.etsy ? `<a class="btn btn-secondary" href="${esc(p.etsy)}" target="_blank" rel="noopener">Buy on Etsy</a>` : ''}
        ${false ? `<a class="btn btn-primary" href="${esc(p.etsy)}" target="_blank" rel="noopener">Buy on Etsy</a>` : ''}
      </div>

      <section class="order-box" id="order-online" aria-label="Order online" ${lo ? 'hidden data-off' : ''}>
        <h2>Checkout</h2>
        <p class="of-intro">Send your order request. We confirm the details with you, then you pay securely with PayPal. Your details are used only to process your order.</p>
        <form id="order-form" data-sku="${esc(p.sku || '')}" data-name="${esc(p.name)}" novalidate>
          ${(p.variants || []).length ? `<label>${adMix(p) ? 'Stone and metal' : chainOpts(p) ? 'Metal and chain length' : 'Metal'}<select name="metal" required>${(p.variants || []).filter((v) => v.label).map((v) => `<option>${esc(v.label)}${v.price ? ' – ' + esc(v.price) : ''}</option>`).join('')}</select></label>` : ''}
          <label>${p.category === 'rings' ? 'Ring size' : p.category === 'bracelets' ? 'Wrist size (inches)' : 'Size or length (if needed)'}<input name="size" maxlength="40" placeholder="${p.category === 'bracelets' ? 'for example 6.5' : ''}"></label>
          <label>Your name<input name="name" required maxlength="120" autocomplete="name"></label>
          <label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label>
          <label>WhatsApp number (optional)<input name="whatsapp" maxlength="40" autocomplete="tel"></label>
          <label>Country<input name="country" required maxlength="80" autocomplete="country-name"></label>
          <label>Delivery address (optional now, we can ask later)<textarea name="address" maxlength="500" rows="2"></textarea></label>
          <label>Note (optional)<textarea name="note" maxlength="800" rows="2"></textarea></label>
          <input class="of-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button class="btn btn-primary" type="submit">Send order request</button>
          <p class="of-msg" role="status"></p>
        </form>
        <div id="order-done" hidden>
          <p><b>Thank you, your order request is received.</b> We will check the details with you shortly. Made to order, tracked delivery worldwide.</p>
          <p><a id="order-paypal" class="btn btn-primary" href="#" target="_blank" rel="noopener" hidden>Pay with PayPal</a> <a id="order-wa" class="btn btn-whatsapp" data-base="${WA}" href="${WA}" target="_blank" rel="noopener">Message us on WhatsApp</a></p>
        </div>
      </section>
      <script src="/js/config.js"></script><script src="/js/order.js" defer></script>
      ${lo ? '' : `<div class="mobile-bar mb-prod" id="mb-prod" aria-label="Order options"><a class="mb-wa" href="${WA}?text=${waText}" target="_blank" rel="noopener">${lo ? 'Order on WhatsApp' : 'Enquire on WhatsApp'}</a>${p.etsy ? `<a class="mb-etsy" href="${esc(p.etsy)}" target="_blank" rel="noopener">Buy on Etsy</a>` : ''}</div>`}
      ${lo ? `<div class="swipe-bar" id="swipe-bar"><div class="sw-track" id="sw-track"><span class="sw-label">Swipe to add to bag</span><div class="sw-fill" id="sw-fill"></div><div class="sw-knob" id="sw-knob" role="slider" tabindex="0" aria-label="Swipe right to add to bag" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></div></div></div><script>(function(){var tr=document.getElementById('sw-track'),kn=document.getElementById('sw-knob'),fl=document.getElementById('sw-fill'),add=document.getElementById('add-cart');if(!tr||!kn||!add)return;var x0=0,dx=0,drag=false,max=0,done=false;function lim(){max=tr.clientWidth-kn.offsetWidth-8;}function set(v,anim){dx=Math.max(0,Math.min(max,v));kn.style.transition=fl.style.transition=anim?'transform .3s cubic-bezier(.2,.8,.2,1),width .3s ease':'none';kn.style.transform='translateX('+dx+'px)';fl.style.width=(dx+kn.offsetWidth+4)+'px';tr.style.setProperty('--p',max?dx/max:0);kn.setAttribute('aria-valuenow',Math.round(max?dx/max*100:0));}function finish(){if(done)return;done=true;set(max,true);tr.classList.add('sw-done');if(navigator.vibrate)try{navigator.vibrate(20);}catch(e){}setTimeout(function(){add.click();},260);}kn.addEventListener('pointerdown',function(e){if(done)return;lim();drag=true;x0=e.clientX-dx;try{kn.setPointerCapture(e.pointerId);}catch(_){}tr.classList.add('sw-on');});kn.addEventListener('pointermove',function(e){if(!drag)return;set(e.clientX-x0,false);});function end(){if(!drag)return;drag=false;tr.classList.remove('sw-on');if(dx>max*0.85)finish();else set(0,true);}kn.addEventListener('pointerup',end);kn.addEventListener('pointercancel',end);kn.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '||e.key==='ArrowRight'){e.preventDefault();lim();finish();}});window.addEventListener('pageshow',function(){done=false;tr.classList.remove('sw-done');lim();set(0,false);});lim();set(0,false);})();</script>` : ''}
      <script>(function(){var b=document.getElementById('mb-prod'),c=document.querySelector('.prod-cta'),f=document.querySelector('footer');if(!b||!c)return;var t=false;function u(){t=false;var past=c.getBoundingClientRect().bottom<0,near=f&&f.getBoundingClientRect().top<window.innerHeight;b.classList.toggle('on',past&&!near);}function s(){if(!t){t=true;requestAnimationFrame(u);}}window.addEventListener('scroll',s,{passive:true});window.addEventListener('resize',s);u();})();</script>
      <p class="prod-note">${lo ? (ready ? `${dl} ${freeShip ? 'Free tracked delivery worldwide.' : 'Tracked delivery worldwide; shipping is shown before you order.'} Message us on WhatsApp with any question before you order.` : `Made in Surat, India. ${dl} ${freeShip ? 'Free tracked delivery worldwide.' : 'Tracked delivery worldwide. Shipping is shown before you order.'} Message us for sizing, custom requests or a private quote.`) : 'Tracked delivery worldwide. Shipping, if any, is shown before you order. Message us on WhatsApp for today\'s price and availability.'}</p>
      ${p.category === 'rings' ? ringGuide() : ''}${chainNote ? chainGuide() : ''}
    </div>
  </div>
  <div class="cat-faq prod-faq"><h2>Questions about this piece, answered</h2>${pfaq.map((q) => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</div>
  ${['bracelets', 'necklaces', 'initial-necklaces', 'earrings'].includes(p.category) ? '<p class="prod-care"><b>Care:</b> keep it in the gift box when not worn, wipe with a soft dry cloth, and take it off before swimming or bathing.</p>' : ''}
  ${p.category === 'bracelets' ? giftGuideLine : ''}
  ${wearWithLine(p)}
  ${(() => { if (String(p.sku || '').toUpperCase() !== 'TOIMOI-S925') return ''; const b = items.find((x) => String(x.sku || '').toUpperCase() === 'BRC18' && x.slug && x !== p); return b ? `<p class="prod-explore">Looking for a different gift? See the <a href="/products/${b.slug}.html">${esc(b.name)}</a>, browse all <a href="/diamond-bracelets.html">diamond and moissanite bracelets</a>, or compare <a href="/diamond-necklaces.html">more necklaces</a>.</p>` : ''; })()}
  <p class="prod-explore">Explore more: <a href="/lab-grown-diamond-rings.html">lab grown diamond rings</a> · <a href="/diamond-initial-necklaces.html">diamond initial necklaces</a> · <a href="/diamond-necklaces.html">diamond necklaces</a> · <a href="/diamond-earrings.html">diamond earrings</a> · <a href="/guides/">gift guides</a></p>
  ${related.length ? `<div class="prod-related"><h2>More ${esc(catLabel.toLowerCase())}</h2><div class="sgrid">${related.map(card).join('\n')}</div></div>` : ''}
  <script>/* Scroll reveal for the lower part only. The photo, title, price and buy buttons are never hidden: in the Facebook and Instagram in-app browser, or a tab that is hidden right after it opens, the observer may not fire and the page looked empty. */(function(){if(!('IntersectionObserver' in window)||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)||document.visibilityState==='hidden')return;var vh=window.innerHeight||700,q=[['.prod-faq','u'],['.prod-related h2','u'],['.prod-related .card, .prod-related .sgrid > *','z']],n=[];q.forEach(function(a){[].forEach.call(document.querySelectorAll(a[0]),function(el,i){if(el.className&&String(el.className).indexOf('rv')>-1)return;if(el.getBoundingClientRect().top<vh)return;el.classList.add('rv','rv-'+a[1]);el.style.transitionDelay=Math.min(i,6)*90+'ms';n.push(el);});});if(!n.length)return;var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('rv-in');io.unobserve(e.target);}});},{threshold:.12,rootMargin:'0px 0px -6% 0px'});n.forEach(function(el){io.observe(el);});setTimeout(function(){n.forEach(function(el){el.classList.add('rv-in');});},4000);})();</script>
</section>`;
  const offer = !lo ? null : { '@type': 'AggregateOffer', priceCurrency: 'USD', lowPrice: lo.toFixed(2), highPrice: hi.toFixed(2), offerCount: Math.max(1, (p.variants || []).length), availability: 'https://schema.org/InStock', url: DOMAIN + '/products/' + p.slug + '.html', seller: { '@id': DOMAIN + '/#store' }, ...(hasShipFee(p) ? {} : { shippingDetails: ready ? SHIPPING_LD_READY : SHIPPING_LD }) };  // RND-20261228-2: ready-in-stock pieces carry only the 7 to 10 working days delivery time, no made-to-order handling time
  const schema = [breadcrumbLd([['Home', '/'], ['Jewelry', '/jewelry.html'], [catLabel, catUrl], [p.name, '/products/' + p.slug + '.html']]),
    // SEO-20261225-5: a piece with no price (loose stones, enquire on WhatsApp) gets no Product block: Google needs an offer for it
    ...(!offer ? [] : [{ '@context': 'https://schema.org', '@type': 'Product', '@id': DOMAIN + '/products/' + p.slug + '.html#product', name: p.name, ...(p.sku ? { sku: p.sku } : {}), description: p.description || desc, brand: { '@type': 'Brand', name: 'Style Of Life' }, category: catLabel,
      ...(p.metal ? { material: p.metal } : {}), ...(gal.length ? { image: gal } : {}), url: DOMAIN + '/products/' + p.slug + '.html', countryOfOrigin: { '@type': 'Country', name: 'India' },
      ...(p.stone ? { additionalProperty: [{ '@type': 'PropertyValue', name: 'Stone', value: p.stone }] } : {}), offers: offer }]),
    faqLd(pfaq)];
  write('products/' + p.slug + '.html', page({ title, desc, urlPath: '/products/' + p.slug + '.html', image: p.image || siteOg, ogType: 'product', schema, body, ch, extraMeta: pinMeta }));
  urls.push(['/products/' + p.slug + '.html', 0.7, 'weekly', p.updated]);
  if (gal.length) imgMap['/products/' + p.slug + '.html'] = { imgs: gal, title: p.name };
}
write('products/slugs.json', JSON.stringify(items.map((p) => p.slug)));
// SEO-20261225-3: /products/ was a 404 in Search Console (Google tried the folder address). It is now a plain A to Z page with a
// link to every piece, grouped by category, so every product page has one more plain link Google can follow (names only, no prices).
{
  const AZ_ORDER = ['bracelets', 'initial-necklaces', 'necklaces', 'earrings', 'rings', 'nose-pins', 'loose-diamonds', 'custom-design', 'signature-pieces'];
  const groups = {};
  items.forEach((p) => { (groups[p.category] = groups[p.category] || []).push(p); });
  const keys = [...AZ_ORDER.filter((k) => groups[k]), ...Object.keys(groups).filter((k) => !AZ_ORDER.includes(k)).sort()];
  const head = (k) => { const label = CAT_LABEL[k] || ucFirst(String(k || 'Jewelry').replace(/-/g, ' ')); return CATS[k] && catPages.some((c) => c.key === k) ? `<a href="/${CATS[k].slug}.html">${esc(label)}</a>` : esc(label); };
  const body = `<section class="section cat-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/jewelry.html">Jewelry</a> › <span>All pieces A to Z</span></nav>
  <div class="section-head"><h1>All Style Of Life Jewelry, A to Z</h1></div>
  <div class="cat-intro"><p>Every piece on this website in one list, grouped by category. Each link opens the piece's own page with its photos, metal and stone options and delivery time.</p></div>
  <div class="guide-body az-list">${keys.map((k) => `<h2>${head(k)}</h2><ul>${[...groups[k]].sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<li><a href="/products/${p.slug}.html">${esc(p.name)}</a></li>`).join('')}</ul>`).join('\n')}</div>
  <div class="cat-more">${catNav('')}</div>
</section>`;
  const azDesc = 'Every Style Of Life piece in one list: lab grown diamond and moissanite bracelets, initial necklaces, necklaces, earrings, rings and nose pins, made to order in Surat, India.';
  write('products/index.html', page({ title: 'All Jewelry Pieces A to Z | Style Of Life', desc: azDesc, urlPath: '/products/', image: siteOg, schema: [breadcrumbLd([['Home', '/'], ['Jewelry', '/jewelry.html'], ['All pieces A to Z', '/products/']])], body, ch }));
  urls.push(['/products/', 0.5, 'weekly', lastOf(items)]);
}

// ---------- 6. patch the hand-written pages: category links + og:image ----------
// RND-20261123-3: BRC18 gift card (price, photo, name and link all come from the product data; hides itself from Dec 11 2026)
const giftCardHtml = (() => {
  return ''; // removed by owner 2026-11-29
  const g = items.find((p) => String(p.sku || '').toUpperCase() === 'BRC18');
  if (!g) return '';
  const glo = lowPrice(g), img = [g.image, ...(g.images || [])].find(Boolean);
  if (!XMAS_ON || !glo || !img) return '';
  const wa = `${WA}?text=${encodeURIComponent('Hi, I want the ' + g.name + ' (BRC18) as a Christmas gift')}`;
  return `<section class="gift-card xmas-until" aria-label="Christmas gift pick"><a class="gc-img" href="/products/${g.slug}.html"><img src="${esc(img)}" alt="${esc(g.name)} BRC18" width="320" height="320" loading="lazy" decoding="async"></a><div class="gc-body"><span class="gc-kicker">Christmas gift pick</span><h2>${esc(g.name)}</h2><p class="gc-price">From ${money(glo)}</p><p class="gc-note">Made to order. Order by Dec 10 for Christmas. Free tracked delivery on most pieces. Gift box included.</p><div class="gc-btns"><a class="btn btn-primary btn-sm" href="/products/${g.slug}.html">View bracelet</a><a class="btn btn-whatsapp btn-sm" href="${wa}" target="_blank" rel="noopener">Ask on WhatsApp</a></div><p class="gc-links"><a href="/diamond-bracelets.html">See all bracelets</a> <span aria-hidden="true">·</span> <a href="/guides/tennis-bracelet-gift-for-her.html">How to choose a tennis bracelet gift</a>${giftsOk ? ' <span aria-hidden="true">·</span> <a href="/gifts-under-500.html">Gifts under $500</a>' : ''}</p></div></section>${XMAS_JS}`;
})();
const catLinksHtml = catPages.length ? '<ul class="catlinks">' + catPages.map((c) => `<li><a href="/${c.cfg.slug}.html">${esc(c.cfg.label)}</a></li>`).join('') + '</ul>' : '';
// RND-20261128-1: bracelets first, photo tiles (first product photo of each category, read from the data)
const TILE_ORDER = ['bracelets', 'initial-necklaces', 'necklaces', 'earrings', 'rings', 'nose-pins'];
const catTilesHtml = catPages.length ? '<ul class="cat-tiles">' + [...catPages].filter((c) => c.key !== 'rings').sort((a, b) => (TILE_ORDER.indexOf(a.key) + 1 || 99) - (TILE_ORDER.indexOf(b.key) + 1 || 99)).map((c) => {
  const im = (c.list.find((p) => p.image) || {}).image;
  return `<li><a href="/${c.cfg.slug}.html">${im ? `<img src="${esc(im)}" alt="${esc(c.cfg.label)}" width="300" height="300" loading="lazy" decoding="async">` : ''}<span>${esc(c.cfg.label)}</span></a></li>`;
}).join('') + '</ul>' + ((giftPages.length || valPage) ? '<p class="gifts-link">Shopping for a gift?</p>' + giftTilesHtml : '') : '';
// 20 Dec 2026 (owner, "aa ritnu banavo"): rounded category photos right under the home banner, first product photo of each category
const ROW_ORDER = ['bracelets', 'initial-necklaces', 'necklaces', 'earrings', 'rings', 'nose-pins'];
const catRowHtml = catPages.length ? '<ul class="cat-row-list">' + [...catPages].sort((a, b) => (ROW_ORDER.indexOf(a.key) + 1 || 99) - (ROW_ORDER.indexOf(b.key) + 1 || 99)).map((c) => {
  const im = c.list.map((x) => [x.image, ...(Array.isArray(x.images) ? x.images : [])].find((u) => typeof u === 'string' && u)).find(Boolean);
  const name = CAT_LABEL[c.key] || c.cfg.short || c.cfg.label;
  return `<li><a href="/${c.cfg.slug}.html">${im ? `<img src="${esc(im)}" alt="${esc(name)}" width="240" height="240" loading="lazy" decoding="async">` : '<span class="cr-ph"></span>'}<span class="cr-name">${esc(name)}</span></a></li>`;
}).join('') + '</ul>' : '';
// RND-20261128-3: bracelet starting price card, price read from the product data (never typed by hand)
const braceletPriceHtml = (() => {
  const lows = items.filter((p) => p.category === 'bracelets').map(fromPrice).filter(Boolean);
  if (!lows.length) return '';
  const lo = Math.min(...lows);
  return `<div class="price-card"><h3>Bracelets</h3><span class="from">From</span><span class="amt">${money(lo)}</span><p>Diamond tennis and colorstone bracelets, made to order in 925 silver or gold.</p><a class="btn btn-primary btn-sm" href="/diamond-bracelets.html">View bracelets</a></div>`;
})();
// SEO-20261225-1 (owner 25 Dec: "SEO strong kro"): the home banner photo is written into the page itself. Before, it came only
// after a database call, so PageSpeed (25 Dec, phone) found the biggest image late (LCP 7.4 s) and the banner jumped to its photo
// size when it arrived (CLS 0.30). The photo now has its width and height, the phone photo is chosen by the browser, and the
// page script still swaps in a newer photo chosen in admin. The alt text describes the photo (the admin label is not alt text).
const HERO_ALT = 'Style Of Life lab grown diamond and moissanite fine jewelry';
const heroSlotHtml = (() => {
  const d = siteImages['hero-banner'], m = siteImages['hero-banner-mobile'];
  if (!d) return `<div class="slot hb-slot" data-slot="hero-banner" data-alt="${HERO_ALT}"></div>`;
  const wh = (u) => (IMGDIM.has(u) ? ` width="${IMGDIM.get(u).w}" height="${IMGDIM.get(u).h}"` : '');
  return `<div class="slot hb-slot has" data-slot="hero-banner" data-alt="${HERO_ALT}"><picture>${m && m !== d ? `<source media="(max-width:760px)" srcset="${esc(m)}"${wh(m)}>` : ''}<img class="hb-main" src="${esc(d)}" alt="${HERO_ALT}"${wh(d)} fetchpriority="high" decoding="async"></picture></div>`;
})();
const prodLinksHtml = '<!--PRODLINKS--><noscript><ul class="plain-links">' + items.map((p) => `<li><a href="/products/${p.slug}.html">${esc(p.name)}</a></li>`).join('') + '</ul></noscript><!--/PRODLINKS-->';
for (const f of ['index.html', 'jewelry.html', 'about.html']) {
  let s = read(f);
  // RND-20261209-3: plain product links (names only, no prices) for crawlers and visitors without scripts; the script grid replaces the container content
  if (prodLinksHtml) s = s.replace(/<!--PRODLINKS-->[\s\S]*?<!--\/PRODLINKS-->/g, () => prodLinksHtml);
  s = s.replace(/<!--CATLINKS-->/g, catLinksHtml);
  if (f === 'index.html') s = s.replace(/<!--HEROSLOT-->[\s\S]*?<!--\/HEROSLOT-->/g, () => '<!--HEROSLOT-->' + heroSlotHtml + '<!--/HEROSLOT-->');
  if (catTilesHtml) s = s.replace(/<!--CATTILES-->[\s\S]*?<!--\/CATTILES-->/g, () => catTilesHtml);
  if (catRowHtml) s = s.replace(/<!--CATROW-->[\s\S]*?<!--\/CATROW-->/g, () => '<!--CATROW-->' + catRowHtml + '<!--/CATROW-->');
  s = s.replace(/<!--BRCPRICE-->/g, () => braceletPriceHtml);
  s = s.replace(/<!--GIFTCARD-->/g, giftCardHtml);
  // RND-20261216-1: gift row under the H1 of the jewelry page (links read from the generated gift pages)
  if (f === 'jewelry.html') s = s.replace(/<!--GIFTROW-->[\s\S]*?<!--\/GIFTROW-->/g, () => '<!--GIFTROW-->' + ((giftPages.length || valPage) ? '<div class="gift-row"><p class="gifts-link">Shopping for a gift?</p>' + jewelryTilesHtml + '</div>' : '') + '<!--/GIFTROW-->');
  if (siteOg && !/property="og:image"/.test(s)) s = s.replace('</head>', `<meta property="og:image" content="${esc(siteOg)}">\n<meta name="twitter:image" content="${esc(siteOg)}">\n</head>`);
  write(f, s);
}

// ---------- 6b. Shipping & returns page (needed for Google Merchant Center; facts confirmed by the owner) ----------
{
  const faq = [
    ['How long does it take to receive my order?', 'Every piece is made to order in Surat, India: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time. Every parcel ships worldwide with tracking. Delivery is free on most pieces; any shipping fee is shown before you order.'],
    ['Do you accept returns or exchanges?', 'Because each piece is made to order just for you, we do not accept returns or exchanges on rings, necklaces, earrings or bracelets. Every detail is shown on the product page, and you are always welcome to message us before ordering with any question or change request.'],
    ['Can a ring be resized?', 'Rings are made to order in your size and cannot be resized later, so please send us your ring size before you order. Custom sizes are welcome.'],
    ['Can I cancel my order?', 'Yes. Cancellation is free within 5 hours of placing your order.'],
    ['How do I order or ask a question?', 'Add pieces to your bag and pay securely on this website with PayPal or a credit or debit card, or message Style Of Life on WhatsApp at +91 63529 25472. Our Etsy shop is also open.']
  ];
  const body = `<section class="section cat-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Shipping &amp; Returns</span></nav>
  <div class="section-head"><h1>Shipping &amp; Returns</h1></div>
  <div class="cat-intro">
    <p>Every Style Of Life piece is made to order in Surat, India. That is why we take a little time to make it right, and why we ask you to check the details before you order.</p>
    <p><b>Shipping.</b> Your order has 7 to 8 days manufacturing time, then 7 to 10 working days delivery time. Every parcel ships worldwide with tracking. Delivery is free on most pieces; any shipping fee is shown before you order. Pieces with an American Diamond option, and pieces we keep ready in stock, have a delivery time of 7 to 10 working days.</p>
${XMAS_ON ? `<p class="xmas-until"><b>Christmas 2026.</b> Order by Dec 10, 2026 for Christmas. Three steps: order by Dec 10; your piece is made to order in Surat : 7 to 8 days manufacturing time, then 7 to 10 working days delivery time; it ships with tracking.</p>` : ''}
    <p><b>Returns and exchanges.</b> Because each piece is made to order for you, we do not accept returns or exchanges on rings, necklaces, earrings or bracelets. All details are shown on each product page, and you can message us before ordering with any question or change request.</p>
    <p><b>Ring sizes.</b> Rings are made in your size and cannot be resized, so please send us your ring size before you order.</p>
    <p><b>Cancellations.</b> You can cancel free within 5 hours of placing your order.</p>
  </div>
  <div class="cat-faq"><h2>Shipping and returns questions, answered</h2>${faq.map(faqItem).join('')}</div>${XMAS_JS}
</section>`;
  const desc = 'Made to order in Surat, India. 7 to 8 days manufacturing time, then 7 to 10 working days delivery time, tracked and free on most pieces. No returns or exchanges on made-to-order pieces.';
  write('shipping-returns.html', page({ title: 'Shipping & Returns | Style Of Life', desc, urlPath: '/shipping-returns.html', image: siteOg, schema: [breadcrumbLd([['Home', '/'], ['Shipping & Returns', '/shipping-returns.html']]), faqLd(faq)], body, ch }));
  urls.push(['/shipping-returns.html', 0.5, 'monthly']);
}

// ---------- 6c. Privacy page (tools used on the site: GA4, Meta Pixel, Microsoft Clarity) ----------
{
  const body = `<section class="section cat-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Privacy</span></nav>
  <div class="section-head"><h1>Privacy</h1></div>
  <div class="cat-intro">
    <p>This page explains in plain words what happens to information when you visit styleoflife.co. Last updated ${TODAY}.</p>
    <p><b>What this website does not do.</b> This website has no accounts, no sign-up forms and no checkout. We do not ask for your name, address or payment details here, and we do not sell your information.</p>
    <p><b>Orders.</b> You can order on this website. Payment is taken by PayPal, which processes your card or PayPal details under its own privacy policy; we never see or store your card number. We keep your name, email, country, delivery address and order details only to make and ship your order. You can also order through our Etsy shop, where Etsy handles payment under its own privacy policy. If you message us on WhatsApp, we use what you send only to answer you and to make your order.</p>
    <p><b>Tools we use to understand our visitors.</b></p>
    <ul>
      <li><b>Google Analytics</b> counts visits and shows us which pages are used, what kind of device you have, your approximate location (country and city) and how you found the site.</li>
      <li><b>Meta Pixel</b> (Facebook and Instagram) tells Meta when a page is opened or when someone taps a link to Etsy or WhatsApp, so we can measure and improve our ads.</li>
      <li><b>Microsoft Clarity</b> shows us how visitors scroll and tap on our pages, as heatmaps and anonymous session recordings, so we can fix confusing pages. Clarity hides sensitive text and does not record what you type into other websites.</li>
    </ul>
    <p>These tools use cookies or similar technology and may receive your IP address, browser and device details. Each company handles that data under its own privacy policy.</p>
    <p><b>Your choices.</b> You can block or delete cookies in your browser settings, use a tracking blocker, install the Google Analytics opt-out browser add-on, or change your ad settings in your Facebook and Instagram accounts. The site works the same without these tools.</p>
    <p><b>Questions.</b> Message Style Of Life on WhatsApp at +91 63529 25472 or through our contact page.</p>
  </div>
</section>`;
  const desc = 'How styleoflife.co uses Google Analytics, Meta Pixel and Microsoft Clarity, what we do not collect, and how to opt out.';
  write('privacy.html', page({ title: 'Privacy | Style Of Life', desc, urlPath: '/privacy.html', image: siteOg, schema: [breadcrumbLd([['Home', '/'], ['Privacy', '/privacy.html']])], body, ch }));
  urls.push(['/privacy.html', 0.3, 'yearly']);
}

// ---------- 6d. Contact page and Terms page (business identity: name, owner, address, phone, email) ----------
{
  const contactBody = `<section class="section cat-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Contact</span></nav>
  <div class="section-head"><h1>Contact Style Of Life</h1></div>
  <div class="cat-intro">
    <p>Style Of Life is a jewelry brand based in Surat, India. We make lab grown diamond, moissanite and colorstone jewelry to order. Message us any time and we reply within 24 hours.</p>
    <p><b>Business name.</b> Style Of Life</p>
    <p><b>Owner.</b> Prince Rajvinbhai Akbari</p>
    <p><b>Address.</b> Global Brand Headquarters, Corporate Office<br>Shop No. 2, First Floor, Shivanjali Complex &ndash; A1<br>Patel Nagar, A.K. Road<br>Surat, Gujarat 395008, India</p>
    <p><b>Phone and WhatsApp.</b> <a href="https://wa.me/916352925472" target="_blank" rel="noopener">+91 63529 25472</a></p>
    <p><b>Email.</b> <a href="mailto:styleoflife987@gmail.com">styleoflife987@gmail.com</a></p>
    <p><b>Our Etsy shop.</b> <a href="https://styleoflifein.etsy.com" target="_blank" rel="noopener">styleoflifein.etsy.com</a>, where orders are placed and paid securely through Etsy.</p>
    <p>Before you order, you can read our <a href="/shipping-returns.html">Shipping &amp; Returns</a>, <a href="/terms.html">Terms</a> and <a href="/privacy.html">Privacy</a> pages.</p>
  </div>
</section>`;
  const orgLd = { '@context': 'https://schema.org', '@type': 'Organization', name: 'Style Of Life', url: DOMAIN + '/', email: 'styleoflife987@gmail.com', telephone: '+91 63529 25472', founder: { '@type': 'Person', name: 'Prince Rajvinbhai Akbari' }, address: { '@type': 'PostalAddress', streetAddress: 'Shop No. 2, First Floor, Shivanjali Complex – A1, Patel Nagar, A.K. Road', addressLocality: 'Surat', addressRegion: 'Gujarat', postalCode: '395008', addressCountry: 'IN' }, contactPoint: { '@type': 'ContactPoint', contactType: 'customer service', telephone: '+91 63529 25472', email: 'styleoflife987@gmail.com', availableLanguage: 'English' } };
  write('contact.html', page({ title: 'Contact | Style Of Life', desc: 'Contact Style Of Life, Surat, India: address, phone, WhatsApp and email. We reply within 24 hours.', urlPath: '/contact.html', image: siteOg, schema: [orgLd, breadcrumbLd([['Home', '/'], ['Contact', '/contact.html']])], body: contactBody, ch }));
  urls.push(['/contact.html', 0.5, 'yearly']);

  const termsBody = `<section class="section cat-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Terms</span></nav>
  <div class="section-head"><h1>Terms of Use</h1></div>
  <div class="cat-intro">
    <p>These terms explain in plain words how ordering from Style Of Life works. Last updated ${TODAY}.</p>
    <p><b>Who we are.</b> Style Of Life, run by Prince Rajvinbhai Akbari, Corporate Office: Shop No. 2, First Floor, Shivanjali Complex &ndash; A1, Patel Nagar, A.K. Road, Surat, Gujarat 395008, India. Email styleoflife987@gmail.com, phone and WhatsApp +91 63529 25472.</p>
    <p><b>Ordering and payment.</b> You can order on this website and pay by PayPal or a credit or debit card, processed securely by PayPal, or order through our Etsy shop under Etsy's own terms. For custom requests you can message us on WhatsApp first. Your order is confirmed once payment is received and we email you.</p>
    <p><b>Made to order.</b> Every piece is made for you in Surat. Delivery time, tracked worldwide delivery (free on most pieces), cancellation, returns and ring sizes are explained on our <a href="/shipping-returns.html">Shipping &amp; Returns</a> page, which is part of these terms.</p>
    <p><b>Prices.</b> Prices are shown in US dollars. The total you see in your bag, including tracked shipping where shown, is the amount you pay at checkout.</p>
    <p><b>Product information.</b> We describe our pieces as accurately as we can. Because each piece is made to order and screens show colors differently, small differences from the photos can happen. Where a product page mentions a certificate, it is the certificate named on that page.</p>
    <p><b>Our content.</b> The photos, videos and text on this website belong to Style Of Life. Please ask us before you copy or reuse them.</p>
    <p><b>Privacy.</b> How this website uses analytics is explained on our <a href="/privacy.html">Privacy</a> page.</p>
    <p><b>Changes.</b> We may update these terms. The date at the top shows the latest version.</p>
    <p><b>Questions.</b> See our <a href="/contact.html">Contact</a> page.</p>
  </div>
</section>`;
  write('terms.html', page({ title: 'Terms of Use | Style Of Life', desc: 'Plain-language terms for ordering from Style Of Life: how orders, payment, delivery and product information work.', urlPath: '/terms.html', image: siteOg, schema: [breadcrumbLd([['Home', '/'], ['Terms', '/terms.html']])], body: termsBody, ch }));
  urls.push(['/terms.html', 0.3, 'yearly']);
}

// ---------- 6c. Buyer guides (/guides/) for search engines and AI assistants ----------
{
  const guidePages = [];
  for (const g of GUIDES) {
    const body = `<section class="section cat-page guide-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/guides/">Guides</a> › <span>${esc(g.short)}</span></nav>
  <div class="section-head"><h1>${esc(g.h1)}</h1></div>
  <div class="guide-body">
    <p class="guide-answer"><b>${esc(g.answer)}</b></p>
    ${g.sections.map((x) => `<h2>${esc(x[0])}</h2>\n    ${x[1]}`).join('\n    ')}
  </div>
  <div class="cat-faq"><h2>Quick answers</h2>${g.faq.map((q) => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</div>
  <div class="cat-more">${catNav('')}</div>
</section>`;
    const article = { '@context': 'https://schema.org', '@type': 'Article', headline: g.h1, description: g.desc, datePublished: g.published, dateModified: g.updated || g.published, mainEntityOfPage: DOMAIN + '/guides/' + g.slug + '.html', author: { '@type': 'Organization', name: 'Style Of Life', url: DOMAIN + '/' }, publisher: { '@type': 'Organization', name: 'Style Of Life', url: DOMAIN + '/' } };
    write('guides/' + g.slug + '.html', page({ title: g.title, desc: g.desc, urlPath: '/guides/' + g.slug + '.html', image: siteOg, ogType: 'article', schema: [breadcrumbLd([['Home', '/'], ['Guides', '/guides/'], [g.short, '/guides/' + g.slug + '.html']]), article, faqLd(g.faq)], body, ch }));
    urls.push(['/guides/' + g.slug + '.html', 0.6, 'monthly', g.updated || g.published]);
    guidePages.push(g);
  }
  const idx = `<section class="section cat-page guide-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <span>Guides</span></nav>
  <div class="section-head"><h1>Jewelry Buyer Guides</h1></div>
  <div class="cat-intro"><p>Short, plain-language answers to common questions about lab grown diamond, moissanite and gold or silver jewelry, from Style Of Life in Surat, India.</p></div>
  <div class="guide-body"><ul class="guide-list">${guidePages.map((g) => `<li><a href="/guides/${g.slug}.html">${esc(g.short)}</a><br><span>${esc(g.teaser)}</span></li>`).join('')}</ul></div>
  <div class="cat-more">${catNav('')}</div>
</section>`;
  const idesc = 'Buyer guides from Style Of Life: lab grown diamond vs moissanite and more, explained in plain language by a made-to-order jewelry brand in Surat, India.';
  write('guides/index.html', page({ title: 'Jewelry Buyer Guides | Style Of Life', desc: idesc, urlPath: '/guides/', image: siteOg, schema: [breadcrumbLd([['Home', '/'], ['Guides', '/guides/']])], body: idx, ch }));
  urls.push(['/guides/', 0.6, 'weekly']);
}

// ---------- 7. sitemap ----------
write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
  urls.map(([u, pr, f, lm]) => `  <url><loc>${DOMAIN}${u}</loc>${/^\d{4}-\d{2}-\d{2}$/.test(lm || '') ? `<lastmod>${lm}</lastmod>` : ''}<changefreq>${f}</changefreq><priority>${pr}</priority>${imgMap[u] ? (imgMap[u].imgs || [imgMap[u].img]).map((im) => `<image:image><image:loc>${esc(im)}</image:loc><image:title>${esc(imgMap[u].title)}</image:title></image:image>`).join('') : ''}</url>`).join('\n') + '\n</urlset>\n');

// ---------- 7b. Google Merchant Center product feed (google-feed.xml) ----------
//  Prices come straight from the product data (lowest price across metals, same as the "From $" on each page); nothing is changed here.
//  2026-12-10: when that lowest option has its own shipping fee (American Diamond / Alloy options), the item carries that fee as g:shipping, so Google shows the same total as the checkout.
//  Every active product with a name, a price and a photo is included automatically (new products appear on the next nightly build). Unknown categories fall back to the general Jewelry category.
const GCAT = { rings: 'Apparel & Accessories > Jewelry > Rings', 'initial-necklaces': 'Apparel & Accessories > Jewelry > Necklaces', necklaces: 'Apparel & Accessories > Jewelry > Necklaces',
  earrings: 'Apparel & Accessories > Jewelry > Earrings', bracelets: 'Apparel & Accessories > Jewelry > Bracelets', 'nose-pins': 'Apparel & Accessories > Jewelry > Body Jewelry', 'signature-pieces': 'Apparel & Accessories > Jewelry' };
const GCAT_DEFAULT = 'Apparel & Accessories > Jewelry';
const feedWords = (s) => String(s || '').replace(/hand-?made/gi, 'made to order');
const feedItems = items.filter((p) => lowPrice(p) && p.image && /^https?:\/\//.test(p.image));
const feedXml = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n<title>Style Of Life</title>\n<link>' + DOMAIN + '/</link>\n<description>Lab grown diamond, moissanite and colorstone jewelry, made to order in Surat, India.</description>\n' +
  feedItems.map((p) => {
    const lo = lowPrice(p);
    const desc = trim(feedWords([p.description, p.metal ? 'Metal: ' + p.metal + '.' : '', p.stone ? 'Stone: ' + p.stone + '.' : '', 'Made to order in Surat, India.'].filter(Boolean).join(' ')), 4900);
    return `<item>
<g:id>${esc(p.sku || p.slug)}</g:id>
<g:title>${esc(trim(feedWords(p.name), 150))}</g:title>
<g:description>${esc(desc)}</g:description>
<g:link>${DOMAIN}/products/${p.slug}.html</g:link>
<g:image_link>${esc(p.image)}</g:image_link>
${(p.images || []).filter((u) => u !== p.image).slice(0, 10).map((u) => `<g:additional_image_link>${esc(u)}</g:additional_image_link>`).join('\n')}
<g:availability>in_stock</g:availability>
<g:price>${lo.toFixed(2)} USD</g:price>${(() => { const lv = (p.variants || []).find((v) => num(v.price).some((x) => x === lo)); const fee = lv ? shipFee(lv) : 0; return fee > 0 ? `\n<g:shipping><g:country>US</g:country><g:service>Tracked</g:service><g:price>${fee.toFixed(2)} USD</g:price></g:shipping>` : ''; })()}
<g:brand>Style Of Life</g:brand>
<g:condition>new</g:condition>
<g:identifier_exists>no</g:identifier_exists>
<g:age_group>adult</g:age_group>
<g:gender>${/CAD|Loose/i.test(p.name) ? 'unisex' : 'female'}</g:gender>
<g:color>${p.category === 'loose-diamonds' ? 'White' : 'Yellow/White/Rose'}</g:color>
<g:google_product_category>${esc(GCAT[p.category] || GCAT_DEFAULT)}</g:google_product_category>
<g:product_type>${esc(CAT_LABEL[p.category] || 'Jewelry')}</g:product_type>${p.metal ? `\n<g:material>${esc(trim(p.metal, 200))}</g:material>` : ''}
</item>`;
  }).join('\n') + '\n</channel>\n</rss>\n';
write('google-feed.xml', feedXml);
console.log('Wrote google-feed.xml with', feedItems.length, 'products');

// ---------- 8. llms.txt (plain-text guide to the shop for AI assistants) ----------
const catLine = (c) => `- [${c.cfg.label}](${DOMAIN}/${c.cfg.slug}.html): ${c.list.length} designs, from ${money(Math.min(...c.list.map(fromPrice)))}`;
const prodLine = (p) => `- [${p.name}](${DOMAIN}/products/${p.slug}.html): ${lowPrice(p) ? 'from ' + money(fromPrice(p)) : 'price on request via WhatsApp'}${p.sku ? ', SKU ' + p.sku : ''}${p.stone && p.stone.length < 90 ? ', ' + p.stone : ''}`;
const groups = {};
items.forEach((p) => { const k = (CATS[p.category] ? CATS[p.category].label : (CAT_LABEL[p.category] || 'Jewelry')); (groups[k] = groups[k] || []).push(p); });
write('llms.txt', `# Style Of Life

> Style Of Life (styleoflife.co) is a premium fine jewelry brand and online jewelry store, founded by Prince Akbari and based in Surat, India, selling to customers worldwide. It is not a clothing, footwear or fragrance store. It makes lab grown diamond, moissanite and colorstone jewelry to order in 925 sterling silver, 9K, 14K and 18K gold, and ships worldwide with tracking.

## Key facts
- What it sells: engagement rings, wedding bands, initial necklaces (letters A to Z), necklaces and pendants, earrings, tennis and colorstone bracelets, and a custom CAD design service.
- Stones: lab grown diamonds, moissanite and colorstones. The stone used in each piece is stated on its product page. Lab grown diamond pieces are SGL certified.
- Metals: 925 sterling silver, 9K gold, 14K gold and 18K gold. Many designs are offered in yellow, white or rose tone.
- Production: every piece is made to order in Surat, India: 7 to 8 days manufacturing time, then 7 to 10 working days delivery time.
- Shipping: tracked worldwide delivery, free on most pieces; any shipping fee is shown before you order.
${TODAY_IST <= '2026-12-10' ? `- Christmas 2026: order by Dec 10, 2026 for Christmas. Every piece is made to order in Surat : 7 to 8 days manufacturing time, then 7 to 10 working days delivery time, with tracked delivery worldwide. Free on most pieces; any shipping fee is shown before you order.\n` : ''}- Rings: made to order in the buyer's size, so there are no returns, exchanges or resizing. Buyers should send their ring size before ordering.
- Returns: because every piece is made to order, returns and exchanges are not accepted on rings, necklaces, earrings or bracelets. All details are shown on each product page, and buyers can message the shop before ordering with any question or change request. Cancellation is free within 5 hours of ordering.
- Founded: the shop started in 2025.
- How to order: add pieces to the bag on this website and pay securely with PayPal or a credit or debit card, or message WhatsApp (+91 63529 25472). The Etsy shop (${ETSY_SHOP}) is also open.
- Prices: shown in US dollars. The price depends on the metal; each product page lists the price for every metal.
- Website: ${DOMAIN}/ (updated ${TODAY})

## Main pages
- [Home](${DOMAIN}/): overview, how ordering works, customer questions
- [All jewelry](${DOMAIN}/jewelry.html): the full collection
- [Our story](${DOMAIN}/about.html): about the founder and how orders are handled
- [Shipping & Returns](${DOMAIN}/shipping-returns.html): delivery time, returns and cancellation policy
- [Privacy](${DOMAIN}/privacy.html): which analytics tools the site uses and how to opt out
- [Contact](${DOMAIN}/contact.html): business name, owner, address, phone, WhatsApp and email
- [Terms](${DOMAIN}/terms.html): how ordering, payment and delivery work
${giftPages.map((g) => `- [${g.label}](${DOMAIN}${g.url}): made-to-order gifts with starting prices of $${g.max} or less\n`).join('')}${valPage ? `- [Valentine's Day jewelry gifts](${DOMAIN}${valPage.url}): gift picks, how to choose and quick answers for Valentine's Day (Sunday, February 14, 2027)\n` : ''}- [Buyer guides](${DOMAIN}/guides/): plain-language answers about lab grown diamond, moissanite and jewelry metals
${GUIDES.map((g) => `- [${g.short}](${DOMAIN}/guides/${g.slug}.html): ${g.teaser}`).join('\n')}
${catPages.map(catLine).join('\n')}

## Products
${Object.entries(groups).map(([k, list]) => `### ${k}\n${list.map(prodLine).join('\n')}`).join('\n\n')}

## Contact
- WhatsApp: +91 63529 25472 (${WA})
- Etsy shop: ${ETSY_SHOP}
`);
console.log('Wrote llms.txt');
console.log(`Built ${catPages.length} category pages, ${items.length} product pages, ${urls.length} sitemap URLs`);

// ---------- 8b. SEO-20261225-3: footer links on every page to each category, gift page, buyer guide and the A to Z page ----------
// Search Console (25 Dec): 14 pages "discovered, currently not indexed" (the gift pages, the newer guides, some pieces). Plain links
// from every page show Google these pages matter. Only pages built in this run are linked, so a link never points to a missing page.
{
  const ROW = ['bracelets', 'initial-necklaces', 'necklaces', 'earrings', 'rings', 'nose-pins'];
  const shop = [...catPages].sort((a, b) => (ROW.indexOf(a.key) + 1 || 99) - (ROW.indexOf(b.key) + 1 || 99)).map((c) => ['/' + c.cfg.slug + '.html', CAT_LABEL[c.key] || c.cfg.short]);
  shop.push(['/products/', 'All pieces A to Z']);
  const gifts = [...(valPage ? [[valPage.url, valPage.label]] : []), ...giftPages.map((g) => [g.url, g.label])];
  const guides = GUIDES.map((g) => ['/guides/' + g.slug + '.html', g.short]);
  const col = (cls, h, list) => (list.length ? `<div class="${cls}"><p class="fn-h">${h}</p><ul>${list.map(([u, t]) => `<li><a href="${u}">${esc(t)}</a></li>`).join('')}</ul></div>` : '');
  const nav = `<!--FOOTNAV--><nav class="foot-nav" aria-label="Shop, gifts and buyer guides">${col('fn-shop', 'Shop', shop)}${col('fn-gifts', 'Gifts', gifts)}${col('fn-guides', 'Buyer guides', guides)}</nav><!--/FOOTNAV-->`;
  const walkF = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = d ? d + '/' + e.name : e.name;
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', 'data', '_site'].includes(e.name) ? [] : walkF(rel);
    return rel.endsWith('.html') && rel !== 'admin.html' ? [rel] : [];
  });
  let n = 0;
  for (const f of walkF('')) {
    const s = read(f);
    if (!s.includes('<!--FOOTNAV-->')) continue;
    const r = s.replace(/<!--FOOTNAV-->[\s\S]*?<!--\/FOOTNAV-->/g, () => nav);
    if (r !== s) { write(f, r); n++; }
  }
  console.log('Footer shop, gift and guide links on', n, 'pages');
}

// ---------- 9. Google Analytics (GA4) tag on every public page (not admin) ----------
{
  const GA_ID = 'G-HG35DX3D4J';
  const tag = `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>\n<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');</script>\n`;
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = d ? d + '/' + e.name : e.name;
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', 'data'].includes(e.name) ? [] : walk(rel);
    return rel.endsWith('.html') && rel !== 'admin.html' ? [rel] : [];
  });
  let n = 0;
  for (const f of walk('')) {
    const s = read(f);
    if (s.includes('googletagmanager.com/gtag') || !s.includes('</head>')) continue;
    write(f, s.replace('</head>', tag + '</head>'));
    n++;
  }
  console.log(`Added Google Analytics tag to ${n} pages`);
}

// ---------- 10. Meta Pixel on every public page (not admin) ----------
{
  const PIXEL_ID = '29106574775667628';
  const tag = `<!-- Meta Pixel Code -->\n<script>\n!function(f,b,e,v,n,t,s)\n{if(f.fbq)return;n=f.fbq=function(){n.callMethod?\nn.callMethod.apply(n,arguments):n.queue.push(arguments)};\nif(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';\nn.queue=[];t=b.createElement(e);t.async=!0;\nt.src=v;s=b.getElementsByTagName(e)[0];\ns.parentNode.insertBefore(t,s)}(window, document,'script',\n'https://connect.facebook.net/en_US/fbevents.js');\nfbq('init', '${PIXEL_ID}');\nfbq('track', 'PageView');\n</script>\n<noscript><img alt="" height="1" width="1" style="display:none"\nsrc="https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1"\n/></noscript>\n<!-- End Meta Pixel Code -->\n`;
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = d ? d + '/' + e.name : e.name;
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', 'data'].includes(e.name) ? [] : walk(rel);
    return rel.endsWith('.html') && rel !== 'admin.html' ? [rel] : [];
  });
  let n = 0;
  for (const f of walk('')) {
    const s = read(f);
    if (s.includes('connect.facebook.net/en_US/fbevents.js') || !s.includes('</head>')) continue;
    write(f, s.replace('</head>', tag + '</head>'));
    n++;
  }
  console.log(`Added Meta Pixel to ${n} pages`);
}

// ---------- 11. Microsoft Clarity (heatmaps and session recordings) on every public page (not admin) ----------
{
  const CLARITY_ID = 'zg3wm9phcu';
  const tag = `<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${CLARITY_ID}");</script>\n`;
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = d ? d + '/' + e.name : e.name;
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', 'data'].includes(e.name) ? [] : walk(rel);
    return rel.endsWith('.html') && rel !== 'admin.html' ? [rel] : [];
  });
  let n = 0;
  for (const f of walk('')) {
    const s = read(f);
    if (s.includes('clarity.ms/tag') || !s.includes('</head>')) continue;
    write(f, s.replace('</head>', tag + '</head>'));
    n++;
  }
  console.log(`Added Microsoft Clarity to ${n} pages`);
}

// ---------- 12. Click and product-view events for GA4 and Meta Pixel (Etsy click, WhatsApp click, product view) ----------
{
  const tag = `<script>(function(){var isP=location.pathname.indexOf('/products/')===0;function ga(n,p){try{if(typeof gtag==='function'){p.transport_type='beacon';gtag('event',n,p);}}catch(e){}}function fb(m,n,p){try{if(typeof fbq==='function'){p?fbq(m,n,p):fbq(m,n);}}catch(e){}}if(isP){ga('view_item',{item_name:document.title});fb('track','ViewContent',{content_name:document.title,content_type:'product'});}document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var h=a.href||'';if(h.indexOf('wa.me')>-1){ga('whatsapp_click',{link_url:h,page_path:location.pathname});fb('track','Contact');}else if(h.indexOf('etsy.com')>-1){ga('etsy_click',{link_url:h,page_path:location.pathname});fb('trackCustom','EtsyClick',{page:location.pathname});}},true);})();</script>\n`;
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = d ? d + '/' + e.name : e.name;
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', 'data'].includes(e.name) ? [] : walk(rel);
    return rel.endsWith('.html') && rel !== 'admin.html' ? [rel] : [];
  });
  let n = 0;
  for (const f of walk('')) {
    const s = read(f);
    if (s.includes("whatsapp_click") || !s.includes('</head>')) continue;
    write(f, s.replace('</head>', tag + '</head>'));
    n++;
  }
  console.log(`Added click and product-view events to ${n} pages`);
}

// ---------- cache-bust the stylesheet so visitors always get the latest design ----------
{
  const v = Date.now().toString(36);
  const walkHtml = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(d, e.name);
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', '_site'].includes(e.name) ? [] : walkHtml(rel);
    return e.name.endsWith('.html') ? [rel] : [];
  });
  let n = 0;
  walkHtml('.').forEach((f) => {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const r = s.replace(/href="\/css\/style\.css(\?v=[a-z0-9]+)?"/g, `href="/css/style.css?v=${v}"`)
      .replace(/src="(\/?js\/[a-z-]+\.js)(\?v=[a-z0-9]+)?"/g, `src="$1?v=${v}"`);
    if (r !== s) { fs.writeFileSync(path.join(ROOT, f), r); n++; }
  });
  console.log('Stylesheet version', v, 'set on', n, 'pages');
}

// ---------- phone bottom bar only on Home and Jewelry (20 Dec 2026, owner: "Shop All Jewelry" / "View bag & checkout"; WhatsApp is the floating button) ----------
{
  const keep = new Set(['index.html', 'jewelry.html']);
  const walkAll = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(d, e.name);
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', '_site'].includes(e.name) ? [] : walkAll(rel);
    return e.name.endsWith('.html') ? [rel] : [];
  });
  let n = 0;
  walkAll('.').forEach((f) => {
    if (keep.has(f)) return;
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const r = s.replace(/<div class="mobile-bar[^"]*"[^>]*>[\s\S]*?<\/div>\s*/g, '');
    if (r !== s) { fs.writeFileSync(path.join(ROOT, f), r); n++; }
  });
  console.log('Removed the phone bottom bar from', n, 'pages');
}

// ---------- cart icon in the header on every page (shows when the visitor has items) ----------
{
  const walkC = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(d, e.name);
    if (e.isDirectory()) return ['.git', '.github', 'tools', 'node_modules', '_site'].includes(e.name) ? [] : walkC(rel);
    return e.name.endsWith('.html') && e.name !== 'admin.html' ? [rel] : [];
  });
  let n = 0;
  walkC('.').forEach((f) => {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    if (s.includes('/js/cart.js') || !s.includes('</body>')) return;
    fs.writeFileSync(path.join(ROOT, f), s.replace('</body>', '<script src="/js/cart.js" defer></script>\n</body>'));
    n++;
  });
  console.log('Cart icon script added to', n, 'pages');
}
