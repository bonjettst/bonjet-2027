# Bonjet International Limited — 2027 Official Website

Modern precision-manufacturing redesign of [www.bonjet.com](https://bonjet-static.pages.dev/), built with **Astro 5 + Tailwind CSS v4** for static deployment on **Cloudflare Pages**.

## What’s Included
- **All 767 products** automatically migrated from `C:\bj20230711\static_html` with clean SKU badges (`BJ-xxxx`), specifications, gallery zoom, related items, and pre-filled OEM quotation forms.
- **Instant Zero-Backend Search (`⌘K`)** & multi-division filterable catalog across all 7 divisions and 56 subcategories via `/search-index.json`.
- **Complete Corporate & Resource Suite**: Company Profile, Organization Chart & 4 Global Facilities, Factory Tour (20+ machinery photos & 3 videos), Data Center (EN71/CPSIA test reports), Product Leaflets, HKTDC Exhibitions & Seasonal Proposals, Ordering FAQ, Interactive Pantone® Color Guide, Contact Us, and Privacy Policy.
- **Legacy URL Compatibility**: `public/_redirects` maps legacy EyouCMS URLs (`/products/1000.html`, `/LapelPins/index.html`, etc.) with 301 redirects.

## Commands
```bash
# Re-extract data from C:\bj20230711\static_html
npm run extract

# Run local dev server
npm run dev

# Build static production site into ./dist
npm run build

# Deploy to Cloudflare Pages
bash deploy-to-cloudflare.sh
```
