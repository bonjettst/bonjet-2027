#!/bin/bash
# Build and deploy Bonjet 2027 website to Cloudflare Pages
set -e
npm run build
npx wrangler pages deploy "./dist" \
  --project-name bonjet-static \
  --branch main \
  --commit-dirty=true
