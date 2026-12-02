import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';

const SRC_ROOT = 'C:\\bj20230711\\static_html';
const OUT_DATA = path.resolve('src/data');
const OUT_PUBLIC = path.resolve('public');

fs.mkdirSync(OUT_DATA, { recursive: true });
fs.mkdirSync(OUT_PUBLIC, { recursive: true });

// Clean display name corrections for legacy CMS typos
const LABEL_FIXES = {
  'Woven Lanyardss': 'Woven Lanyards',
  'Keychians': 'Keychains',
  'Embioridery & Woven': 'Embroidery & Woven',
  'Embroidery&Woven Patch': 'Embroidery & Woven Patches',
  'Poly Rasin Items': 'Polyresin Items',
  'Metal Keychains·': 'Metal Keychains',
  'Pewter Products·': 'Pewter Products',
  'Stock Items For Sell': 'Stock Items for Sale',
  'Silicon Purse': 'Silicone Purse',
  'Usa coins': 'USA Challenge Coins',
  'Trolley coins': 'Trolley Coins',
  'Metal Dog tags': 'Metal Dog Tags',
  'Metal -Attachment & Soldering': 'Metal — Attachment & Soldering',
  'Metal -Colors & Covering': 'Metal — Colors & Enamel Covering',
  'Metal -Plating': 'Metal — Electroplating Finishes',
  'Metal -Raw Material Test Report': 'Metal — Raw Material Test Reports',
  'Football  Medal Set': 'Football Medal Set',
  'Custome Jewelry Brooches': 'Custom Jewelry Brooches',
};

function cleanText(str = '') {
  return str
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fixLabel(str = '') {
  const c = cleanText(str);
  return LABEL_FIXES[c] || c.replace(/·+$/, '').trim();
}

function toSlug(str = '') {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeAssetUrl(raw = '') {
  if (!raw) return '';
  let u = raw.trim().replace(/\\/g, '/');
  if (u.startsWith('http://') || u.startsWith('https://') || u.startsWith('data:')) return u;
  u = u.replace(/^(\.\.\/)+/, '').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!u) return '';
  return '/' + u;
}

function readHtml(relPath) {
  const full = path.join(SRC_ROOT, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
}

function getPaginatedHtmlFiles(dirName) {
  const dirPath = path.join(SRC_ROOT, dirName);
  if (!fs.existsSync(dirPath)) return [];
  const files = [];
  const mainIdx = path.join(dirPath, 'index.html');
  if (fs.existsSync(mainIdx)) files.push(mainIdx);

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const listDirs = entries
    .filter((e) => e.isDirectory() && /^list_\d+_\d+$/i.test(e.name))
    .sort((a, b) => {
      const na = parseInt(a.name.split('_').pop(), 10) || 0;
      const nb = parseInt(b.name.split('_').pop(), 10) || 0;
      return na - nb;
    });

  for (const d of listDirs) {
    const p = path.join(dirPath, d.name, 'index.html');
    if (fs.existsSync(p)) files.push(p);
  }
  return files;
}

// 1. Parse Category Tree from index.html
console.log('1. Parsing navigation & category taxonomy...');
const indexHtml = readHtml('index.html');
const $idx = cheerio.load(indexHtml);

const productTaxonomy = [];
const productsNavLi = $idx('#nav > li').filter((_, el) =>
  cleanText($idx(el).children('a').first().text()).toUpperCase() === 'PRODUCTS'
);

productsNavLi.find('> ul > li').each((_, parentEl) => {
  const $pLink = $idx(parentEl).children('a').first();
  const pHref = $pLink.attr('href') || '';
  const legacyDir = pHref.split('/')[0];
  const pName = fixLabel($pLink.text());
  const pSlug = toSlug(pName);

  const children = [];
  $idx(parentEl).find('> ul > li > a').each((__, childEl) => {
    const cHref = $idx(childEl).attr('href') || '';
    const cLegacyDir = cHref.split('/')[0];
    const cName = fixLabel($idx(childEl).text());
    const cSlug = toSlug(cName);
    children.push({
      name: cName,
      slug: cSlug,
      legacyDir: cLegacyDir,
      parentSlug: pSlug,
      parentName: pName,
      productIds: [],
      coverImage: '',
    });
  });

  productTaxonomy.push({
    name: pName,
    slug: pSlug,
    legacyDir,
    children,
    productIds: [],
    coverImage: '',
  });
});

// Crawl each subcategory & parent category to gather product IDs
const productCategoryMap = new Map(); // id -> { categorySlug, categoryName, parentSlug, parentName, legacyDir }

function extractProductLinksFromDir(dirName) {
  const htmlFiles = getPaginatedHtmlFiles(dirName);
  const found = [];
  const seen = new Set();
  for (const f of htmlFiles) {
    const html = fs.readFileSync(f, 'utf8');
    const s = html.indexOf('<div class="company-container">');
    const e = s !== -1 ? html.indexOf('<div id="company-point">', s) : -1;
    const $ = cheerio.load(s !== -1 ? (e !== -1 ? html.slice(s, e) : html.slice(s)) : html);
    $('.seasonal-list a[href*="products/"]').each((_, a) => {
      const href = $(a).attr('href') || '';
      const m = href.match(/products\/(\d+)\.html/i);
      if (m && !seen.has(m[1])) {
        seen.add(m[1]);
        const img = normalizeAssetUrl($(a).find('img').attr('src') || '');
        const title = cleanText($(a).attr('title') || $(a).find('.seasonal-title').text());
        found.push({ id: m[1], img, title });
      }
    });
  }
  return found;
}

for (const parent of productTaxonomy) {
  for (const sub of parent.children) {
    const items = extractProductLinksFromDir(sub.legacyDir);
    sub.productIds = items.map((i) => i.id);
    if (items.length > 0) sub.coverImage = items[0].img;
    for (const item of items) {
      if (!productCategoryMap.has(item.id)) {
        productCategoryMap.set(item.id, {
          categorySlug: sub.slug,
          categoryName: sub.name,
          parentSlug: parent.slug,
          parentName: parent.name,
          legacyDir: sub.legacyDir,
        });
      }
      if (!parent.productIds.includes(item.id)) {
        parent.productIds.push(item.id);
      }
    }
  }
  // Also check parent directory itself in case products are listed directly there
  const parentDirect = extractProductLinksFromDir(parent.legacyDir);
  for (const item of parentDirect) {
    if (!parent.productIds.includes(item.id)) {
      parent.productIds.push(item.id);
    }
    if (!productCategoryMap.has(item.id)) {
      productCategoryMap.set(item.id, {
        categorySlug: parent.slug,
        categoryName: parent.name,
        parentSlug: parent.slug,
        parentName: parent.name,
        legacyDir: parent.legacyDir,
      });
    }
  }
  if (!parent.coverImage) {
    const firstChildWithImg = parent.children.find((c) => c.coverImage);
    parent.coverImage = firstChildWithImg?.coverImage || parentDirect[0]?.img || '';
  }
}

// 2. Parse ALL product detail pages (products/*.html)
console.log('2. Parsing all product detail pages...');
const productsDir = path.join(SRC_ROOT, 'products');
const productFiles = fs
  .readdirSync(productsDir)
  .filter((f) => /^\d+\.html$/i.test(f))
  .sort((a, b) => parseInt(b, 10) - parseInt(a, 10));

const products = [];
const bestSellerIds = new Set();

function sliceMainContainer(html) {
  const start = html.indexOf('<div class="company-container">');
  if (start === -1) return html;
  const end = html.indexOf('<div id="company-point">', start);
  return end !== -1 ? html.slice(start, end) : html.slice(start);
}

for (const file of productFiles) {
  const id = file.replace(/\.html$/i, '');
  const fullHtml = fs.readFileSync(path.join(productsDir, file), 'utf8');

  // Collect best sellers referenced in sidebar (just once)
  if (bestSellerIds.size < 4) {
    const bestStart = fullHtml.indexOf('<div class="best">');
    const bestEnd = fullHtml.indexOf('<div class="company-container">');
    if (bestStart !== -1 && bestEnd !== -1) {
      const $b = cheerio.load(fullHtml.slice(bestStart, bestEnd));
      $b('.best-pic a[href]').each((_, a) => {
        const m = ($b(a).attr('href') || '').match(/(\d+)\.html/);
        if (m) bestSellerIds.add(m[1]);
      });
    }
  }

  const $ = cheerio.load(sliceMainContainer(fullHtml));

  const title =
    cleanText($('.company-title').first().text()) ||
    cleanText($('.book-title').first().text()) ||
    `Bonjet Custom Product #${id}`;

  // Extract specification / description text preserving line breaks
  const $content = $('.book-content').first();
  let rawLines = [];
  if ($content.length) {
    // Replace <br> and </p> with newlines
    const inner = $content
      .html()
      ?.replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li)>/gi, '\n')
      .replace(/<[^>]+>/g, '') || '';
    const decoded = cheerio.load(`<div>${inner}</div>`)('div').text();
    rawLines = decoded
      .split(/\r?\n/)
      .map((l) => cleanText(l))
      .filter((l) => l.length > 0);
  }

  // Parse key-value specs vs general notes
  const specs = [];
  const descriptionLines = [];
  for (const line of rawLines) {
    const kvMatch = line.match(/^([A-Za-z][A-Za-z0-9\s\/&\-]{1,30}):\s*(.+)$/);
    if (kvMatch) {
      specs.push({ label: cleanText(kvMatch[1]), value: cleanText(kvMatch[2]) });
    } else {
      descriptionLines.push(line);
    }
  }

  const mainImage = normalizeAssetUrl(
    $('.book-pic img').first().attr('src') ||
      $('.book-pic a').first().attr('href') ||
      ''
  );

  const gallerySet = new Set();
  if (mainImage) gallerySet.add(mainImage);
  $('.book-list img, .book-pic img').each((_, img) => {
    const u = normalizeAssetUrl($(img).attr('src') || '');
    if (u) gallerySet.add(u);
  });

  const shipment =
    cleanText($('.book-shipment').first().text()) ||
    'By sea, by air, or by express courier (FedEx / TNT / UPS / DHL)';
  const origin = cleanText($('.book-orgin').first().text()) || 'Made in China';

  // Category info
  let cat = productCategoryMap.get(id);
  if (!cat) {
    // Try to infer from title keywords
    const t = title.toLowerCase();
    if (t.includes('lanyard') || t.includes('shoelace')) {
      cat = { categorySlug: 'lanyards', categoryName: 'Lanyards', parentSlug: 'lanyards', parentName: 'Lanyards', legacyDir: 'lanyards' };
    } else if (t.includes('patch') || t.includes('embroid') || t.includes('woven') || t.includes('chenille')) {
      cat = { categorySlug: 'embroidery-woven-patches', categoryName: 'Embroidery & Woven Patches', parentSlug: 'embroidery-woven-patches', parentName: 'Embroidery & Woven Patches', legacyDir: 'embroidery' };
    } else if (t.includes('pvc')) {
      cat = { categorySlug: 'soft-pvc-products', categoryName: 'Soft PVC Products', parentSlug: 'soft-pvc-products', parentName: 'Soft PVC Products', legacyDir: 'SoftPVC' };
    } else if (t.includes('silicone') || t.includes('silicon')) {
      cat = { categorySlug: 'silicone-products', categoryName: 'Silicone Products', parentSlug: 'silicone-products', parentName: 'Silicone Products', legacyDir: 'Silicone' };
    } else {
      cat = { categorySlug: 'metal-products', categoryName: 'Metal Products', parentSlug: 'metal-products', parentName: 'Metal Products', legacyDir: 'MetalProducts' };
    }
  }

  products.push({
    id,
    sku: `BJ-${id.padStart(4, '0')}`,
    title,
    image: mainImage,
    gallery: Array.from(gallerySet),
    specs,
    descriptionLines,
    summary: rawLines.join(' · ').slice(0, 220),
    shipment,
    origin,
    categorySlug: cat.categorySlug,
    categoryName: cat.categoryName,
    parentSlug: cat.parentSlug,
    parentName: cat.parentName,
  });
}

console.log(`   Extracted ${products.length} products across ${productTaxonomy.length} main lines.`);

// 3. Parse Homepage banners & hot products
console.log('3. Parsing homepage banners & highlights...');
const heroSlides = [];
$idx('.gallery-top .swiper-slide img').each((i, img) => {
  const src = normalizeAssetUrl($idx(img).attr('src') || '');
  if (src) {
    heroSlides.push({
      image: src,
      alt: cleanText($idx(img).attr('alt')) || `Bonjet Custom Craftsmanship Showcase ${i + 1}`,
    });
  }
});

const hotProducts = [];
$idx('.tj-list li img').each((i, img) => {
  const src = normalizeAssetUrl($idx(img).attr('src') || '');
  if (src) {
    hotProducts.push({
      image: src,
      title: ['Pin Display Banner', 'Custom Photo Case', 'Museum Buttons', 'Custom Saddle Head Nails'][i] || `Featured Release ${i + 1}`,
      href: '/leaflets',
    });
  }
});

const homeCompanySummary = cleanText($idx('.index-cpbox-summary').text());
const homeCompanyImage = normalizeAssetUrl($idx('.index-cpbox-right img').attr('src') || '');

// 4. Parse Leaflets (all 8 categories + main leaflet pages)
console.log('4. Parsing leaflets...');
const leafletCategories = [
  { legacyDir: 'MetalProducts_list', name: 'Metal Products', slug: 'metal-products' },
  { legacyDir: 'Woven', name: 'Embroidery & Woven', slug: 'embroidery-woven' },
  { legacyDir: 'Lanyards_list', name: 'Lanyards', slug: 'lanyards' },
  { legacyDir: 'LeatherProducts', name: 'Leather Products', slug: 'leather-products' },
  { legacyDir: 'MobilePhoneAccessories', name: 'Mobile Phone Accessories', slug: 'mobile-phone-accessories' },
  { legacyDir: 'PromotionalProducts', name: 'Promotional Products', slug: 'promotional-products' },
  { legacyDir: 'SiliconeProducts', name: 'Silicone Products', slug: 'silicone-products' },
  { legacyDir: 'SoftPVCProducts', name: 'Soft PVC Products', slug: 'soft-pvc-products' },
];

const leafletMap = new Map(); // image -> item
const leafletsByCategory = [];

function parseLeafletDir(dirName, catSlug, catName) {
  const files = getPaginatedHtmlFiles(dirName);
  let intro = '';
  let coverImage = '';
  const items = [];
  const seen = new Set();

  for (const f of files) {
    const html = fs.readFileSync(f, 'utf8');
    const $ = cheerio.load(sliceMainContainer(html));
    if (!intro) intro = cleanText($('.leaflet-left').first().text());
    if (!coverImage) coverImage = normalizeAssetUrl($('.leaflet-pic img').first().attr('src') || '');

    $('.seasonal-list li').each((_, li) => {
      const img = normalizeAssetUrl($(li).find('img').attr('src') || '');
      const title = cleanText($(li).find('.seasonal-title').text());
      if (img && !seen.has(img)) {
        seen.add(img);
        const item = { title: title || catName, image: img, categorySlug: catSlug, categoryName: catName };
        items.push(item);
        if (!leafletMap.has(img)) leafletMap.set(img, item);
      }
    });
  }
  return { intro, coverImage, items };
}

const mainLeafletInfo = parseLeafletDir('leaflet', 'all', 'Featured Leaflets');
for (const lc of leafletCategories) {
  const parsed = parseLeafletDir(lc.legacyDir, lc.slug, lc.name);
  leafletsByCategory.push({
    ...lc,
    intro: parsed.intro,
    coverImage: parsed.coverImage,
    items: parsed.items,
  });
}

// Include any items on main leaflet/ that weren't in a sub-category
const allLeaflets = Array.from(leafletMap.values());
console.log(`   Extracted ${allLeaflets.length} unique leaflet sheets across ${leafletsByCategory.length} categories.`);

// 5. Parse Exhibitions, Seasonal Products, and News
console.log('5. Parsing exhibitions & seasonal proposals...');
const exhibitions = [];
const exhHtml = readHtml('exhibition/index.html');
let exhibitionIntro = '';
if (exhHtml) {
  const $e = cheerio.load(exhHtml);
  exhibitionIntro = cleanText($e('.seasonal-header').text());
  $e('.seasonal-list li').each((_, li) => {
    const img = normalizeAssetUrl($e(li).find('img').attr('src') || '');
    const title = cleanText($e(li).find('.seasonal-title').text());
    if (title || img) {
      const yearMatch = title.match(/\b(20\d{2})\b/);
      exhibitions.push({
        title,
        year: yearMatch ? yearMatch[1] : '',
        image: img,
      });
    }
  });
}

const seasonalItems = [];
const seaHtml = readHtml('seasonal_products/index.html');
let seasonalIntro = '';
if (seaHtml) {
  const $s = cheerio.load(seaHtml);
  seasonalIntro = cleanText($s('.seasonal-header').text());
  $s('.seasonal-list li').each((_, li) => {
    const img = normalizeAssetUrl($s(li).find('img').attr('src') || '');
    const title = fixLabel($s(li).find('.seasonal-title').text());
    if (title || img) seasonalItems.push({ title, image: img });
  });
}

// 6. Parse Data Center (all 8 categories)
console.log('6. Parsing Data Center compliance & technical specs...');
const dcCategories = [
  { legacyDir: 'MetalPlating', name: 'Metal — Electroplating Finishes', slug: 'metal-plating' },
  { legacyDir: 'MetalColorsCovering', name: 'Metal — Colors & Enamel Covering', slug: 'metal-colors-covering' },
  { legacyDir: 'MetalAttachmentSoldering', name: 'Metal — Attachment & Soldering', slug: 'metal-attachment-soldering' },
  { legacyDir: 'MetalRawMaterialTestReport2019', name: 'Metal — Raw Material Test Reports', slug: 'metal-raw-material-test-reports' },
  { legacyDir: 'EmbiorideryWoven', name: 'Embroidery & Woven', slug: 'embroidery-woven' },
  { legacyDir: 'Lanyard', name: 'Lanyards', slug: 'lanyards' },
  { legacyDir: 'SoftPVC_datacenter', name: 'Soft PVC', slug: 'soft-pvc' },
  { legacyDir: 'Silicone_datacenter', name: 'Silicone', slug: 'silicone' },
];

const dataCenterDocs = [];
const seenDcIds = new Set();

for (const dc of dcCategories) {
  const files = getPaginatedHtmlFiles(dc.legacyDir);
  for (const f of files) {
    const html = fs.readFileSync(f, 'utf8');
    const $ = cheerio.load(sliceMainContainer(html));
    $('.data-center-list li').each((_, li) => {
      const $a = $(li).find('a.data-download');
      const docId = $a.attr('data-id') || '';
      const filename = cleanText($(li).find('.data-center-filename').text()) || cleanText($a.attr('title') || '');
      const icon = normalizeAssetUrl($(li).find('img').attr('src') || '');
      const linkAttr = $a.attr('data-link') || '';
      const fileIdMatch = linkAttr.match(/\((\d+)\)/);
      const fileId = fileIdMatch ? fileIdMatch[1] : '';
      const hiddenVal = fileId ? $(`#ey_file_list_${fileId}`).attr('value') || '' : '';
      const key = `${dc.slug}:${docId || filename}`;
      if (filename && !seenDcIds.has(key)) {
        seenDcIds.add(key);
        dataCenterDocs.push({
          id: docId || `${dc.slug}-${dataCenterDocs.length + 1}`,
          title: filename,
          categorySlug: dc.slug,
          categoryName: dc.name,
          thumbnail: icon,
          legacyDownloadUrl: hiddenVal ? `http://www.bonjet.com${hiddenVal}` : '',
        });
      }
    });
  }
}
console.log(`   Extracted ${dataCenterDocs.length} technical documents & test reports.`);

// 7. Parse Corporate, Factory Tour, Org Chart, Privacy Policy, FAQ, Contact
console.log('7. Parsing corporate, factory tour, FAQ & contact pages...');

// Company Profile
const cpHtml = readHtml('company_file/index.html') || readHtml('company/index.html');
const $cp = cheerio.load(cpHtml || '');
const companyImages = [];
$cp('.cpfile img').each((_, img) => {
  const u = normalizeAssetUrl($cp(img).attr('src') || '');
  if (u) companyImages.push(u);
});
const companyVideoUrl = $cp('.cpfile-video iframe').attr('src') || 'https://www.youtube.com/embed/XsR0q2uPABQ';

// Organization Chart
const orgHtml = readHtml('organization_chart/index.html');
const $org = cheerio.load(orgHtml || '');
const orgChartImage = normalizeAssetUrl($org('.cpchart .cpfile-pic img').attr('src') || '');
const locations = [];
$org('.cpchart-title').each((_, el) => {
  const name = cleanText($org(el).text());
  const address = cleanText($org(el).next('.cpchart-article').text());
  if (name) locations.push({ name, address });
});

// Factory Tour
const ftHtml = readHtml('factory_tour/index.html');
const $ft = cheerio.load(ftHtml || '');
const factoryNote = cleanText($ft('.factory-note').text());
const factoryPhotos = [];
$ft('.factory-piclist img').each((_, img) => {
  const u = normalizeAssetUrl($ft(img).attr('src') || '');
  if (u) factoryPhotos.push(u);
});
const factoryVideos = [];
$ft('.factory-imgbox iframe').each((_, ifr) => {
  const src = $ft(ifr).attr('src') || '';
  if (src) factoryVideos.push(src);
});

// Privacy Policy
const ppHtml = readHtml('privacy_policy/index.html');
const $pp = cheerio.load(ppHtml || '');
const privacyIntro = cleanText($pp('.cp-policy-wrapper').text());
const privacySections = [];
$pp('.cp-policy-cc').each((_, el) => {
  const heading = cleanText($pp(el).find('.cp-policy-title').text()).replace(/:$/, '');
  const paragraphs = [];
  const $art = $pp(el).find('.cp-policy-article');
  if ($art.find('p, li').length > 0) {
    $art.find('p, li').each((__, p) => {
      const txt = cleanText($pp(p).text());
      if (txt) paragraphs.push(txt);
    });
  } else {
    const txt = cleanText($art.text());
    if (txt) paragraphs.push(txt);
  }
  if (heading) privacySections.push({ heading, paragraphs });
});

// FAQ: Lapel Pins + Embroidery Patches + Pantone
const faqHtml = readHtml('customerlapelpins/index.html') || readHtml('faq/index.html');
const $faq = cheerio.load(faqHtml || '');
const lapelPinFaqs = [];
$faq('.faq-box li').each((_, li) => {
  const q = cleanText($faq(li).find('.faq-box-title').text()).replace(/^\d+\.\s*/, '');
  const aParts = [];
  const $art = $faq(li).find('.faq-box-article');
  if ($art.find('p').length > 0) {
    $art.find('p').each((__, p) => {
      const t = cleanText($faq(p).text());
      if (t) aParts.push(t);
    });
  } else {
    const t = cleanText($art.text());
    if (t) aParts.push(t);
  }
  if (q) lapelPinFaqs.push({ question: q, answers: aParts });
});

const patchHtml = readHtml('patches/index.html');
const $patch = cheerio.load(patchHtml || '');
const patchGuides = [];
$patch('.faq-patches li').each((_, li) => {
  const title = cleanText($patch(li).find('.faq-patches-title').text());
  const image = normalizeAssetUrl($patch(li).find('img').attr('src') || '');
  if (image) patchGuides.push({ title, image });
});

// Contact
const ctHtml = readHtml('contact/index.html');
const $ct = cheerio.load(ctHtml || '');
const mapEmbedUrl = $ct('.google-map iframe').attr('src') || '';

// 8. Write all JSON data files
console.log('8. Writing structured JSON datasets...');

fs.writeFileSync(
  path.join(OUT_DATA, 'taxonomy.json'),
  JSON.stringify(productTaxonomy, null, 2)
);

fs.writeFileSync(
  path.join(OUT_DATA, 'products.json'),
  JSON.stringify(products, null, 2)
);

// Compact search index for instant zero-backend client-side search across all 767 products
const searchIndex = products.map((p) => ({
  id: p.id,
  sku: p.sku,
  t: p.title,
  c: p.categorySlug,
  cn: p.categoryName,
  p: p.parentSlug,
  pn: p.parentName,
  img: p.image,
  d: p.summary,
}));
fs.writeFileSync(
  path.join(OUT_PUBLIC, 'search-index.json'),
  JSON.stringify(searchIndex)
);

fs.writeFileSync(
  path.join(OUT_DATA, 'home.json'),
  JSON.stringify(
    {
      heroSlides,
      hotProducts,
      bestSellerIds: Array.from(bestSellerIds),
      companySummary: homeCompanySummary,
      companyImage: homeCompanyImage,
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(OUT_DATA, 'leaflets.json'),
  JSON.stringify(
    {
      intro: mainLeafletInfo.intro,
      coverImage: mainLeafletInfo.coverImage,
      categories: leafletsByCategory,
      allItems: allLeaflets,
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(OUT_DATA, 'news.json'),
  JSON.stringify(
    {
      exhibitionIntro,
      exhibitions,
      seasonalIntro,
      seasonalItems,
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(OUT_DATA, 'datacenter.json'),
  JSON.stringify(
    {
      categories: dcCategories,
      documents: dataCenterDocs,
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(OUT_DATA, 'pages.json'),
  JSON.stringify(
    {
      company: {
        images: companyImages,
        videoUrl: companyVideoUrl,
        orgChartImage,
        locations,
      },
      factoryTour: {
        note: factoryNote,
        photos: factoryPhotos,
        videos: factoryVideos,
      },
      privacyPolicy: {
        intro: privacyIntro,
        sections: privacySections,
      },
      faq: {
        lapelPins: lapelPinFaqs,
        patchGuides,
      },
      contact: {
        companyName: 'Bonjet International Limited',
        address:
          'Room 1201A, 12/F, Tower B, New Mandarin Plaza, 14 Science Museum Road, TST East, Kowloon, Hong Kong',
        tel: '(852) 2632 7033',
        fax: '(852) 2637 6806',
        email: 'sales@bonjet.com',
        mapEmbedUrl,
      },
    },
    null,
    2
  )
);

// 9. Generate Cloudflare Pages _redirects for legacy URL compatibility
console.log('9. Generating Cloudflare Pages _redirects...');
const redirects = [
  '# Legacy EyouCMS URL compatibility redirects (301)',
  '/home/ / 301',
  '/home/* / 301',
  '/company_file /company/ 301',
  '/company_file/* /company/ 301',
  '/organization_chart /company/#locations 301',
  '/organization_chart/* /company/#locations 301',
  '/privacy_policy /privacy-policy/ 301',
  '/privacy_policy/* /privacy-policy/ 301',
  '/products/:id.html /products/:id/ 301',
  '/news/:id.html /news/ 301',
  '/exhibition /news/#exhibitions 301',
  '/exhibition/* /news/#exhibitions 301',
  '/seasonal_products /news/#seasonal 301',
  '/seasonal_products/* /news/#seasonal 301',
  '/leaflet /leaflets/ 301',
  '/leaflet/* /leaflets/ 301',
  '/data_center /data-center/ 301',
  '/data_center/* /data-center/ 301',
  '/factory_tour /factory-tour/ 301',
  '/factory_tour/* /factory-tour/ 301',
  '/customerlapelpins /faq/ 301',
  '/customerlapelpins/* /faq/ 301',
  '/patches /faq/#patches 301',
  '/patches/* /faq/#patches 301',
];

for (const p of productTaxonomy) {
  redirects.push(`/${p.legacyDir} /products/category/${p.slug}/ 301`);
  redirects.push(`/${p.legacyDir}/* /products/category/${p.slug}/ 301`);
  for (const c of p.children) {
    redirects.push(`/${c.legacyDir} /products/category/${c.slug}/ 301`);
    redirects.push(`/${c.legacyDir}/* /products/category/${c.slug}/ 301`);
  }
}

for (const lc of leafletCategories) {
  redirects.push(`/${lc.legacyDir} /leaflets/?category=${lc.slug} 301`);
  redirects.push(`/${lc.legacyDir}/* /leaflets/?category=${lc.slug} 301`);
}

for (const dc of dcCategories) {
  redirects.push(`/${dc.legacyDir} /data-center/?category=${dc.slug} 301`);
  redirects.push(`/${dc.legacyDir}/* /data-center/?category=${dc.slug} 301`);
}

fs.writeFileSync(path.join(OUT_PUBLIC, '_redirects'), redirects.join('\n') + '\n');

console.log('Extraction complete!');
