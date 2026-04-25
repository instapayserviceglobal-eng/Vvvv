FLUTTERFLOW — DEPLOYMENT GUIDE
================================

FILES:
  index.html  → SEO landing page (this file, your homepage)
  spa.html    → The SPA/app (rename your former index.html to spa.html)
  code.gs     → Google Apps Script backend

DEPLOYMENT STEPS:
  1. Rename your current SPA file (former index.html) to spa.html
  2. Upload BOTH index.html and spa.html to GitHub Pages
  3. Deploy code.gs in Google Apps Script (Triggers > Deploy > Web App)
     - Execute as: Me
     - Who has access: Anyone
  4. Set correct API_URL in spa.html (line near top with API_URL = "...")
  5. Change ADMIN_PASSWORD in code.gs (line 12) before going live

REFERRAL FLOW:
  - Users share: https://yoursite.github.io/?ref=PHONE
  - index.html captures ?ref=PHONE
  - All "Join" buttons pass it to: spa.html?ref=PHONE
  - spa.html pre-fills the referral field on signup automatically

ADMIN ACCESS:
  - Go to: https://yoursite.github.io/spa.html#admin
  - Password: FF_ADMIN_2024 (change this!)
