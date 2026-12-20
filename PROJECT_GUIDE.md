# Nexura Dispatch (`news.nexurasecurity.com`) — Project & Architecture Guide

This document is the single source of truth for the architecture, database schema, automation bot, SEO/Discover setup, and operational workflows of **Nexura Dispatch**.

---

## 1. Overview & Live Infrastructure

- **Production Domain:** `https://news.nexurasecurity.com` (Cloudflare DNS -> cPanel hosting, moved from Vercel on 20 December 2026; see section 8)
- **GitHub Repository:** `https://github.com/prokashsarker/news.nexurasecurity.com.git` (`main` branch)
- **Framework:** Next.js `16.4.6` (App Router, `cacheComponents: true` in `next.config.mjs`), React `19.3.0`, Tailwind CSS `4.3.3`
- **Database:** Supabase (`nexurasecurity news` project)
- **AI Engine:** Google Gemini API (`@google/generative-ai`)
- **Automation:** cron jobs on the hosting (section 8); GitHub Actions only for the monthly SWIFT recheck and manual runs

---

## 2. Next.js 16 Architecture & Important Rules

1. **Caching (`cacheComponents: true`):**
   - Do **not** use legacy `export const revalidate = ...` in page/layout files; it is incompatible with `cacheComponents: true`.
   - Data fetching in `src/lib/data.js` uses `'use cache'` with `cacheLife("minutes")` (`getPosts`), `cacheLife("hours")` (`getPostBySlug`), `cacheLife("days")` (`getSwiftCountries`), and `cacheLife("weeks")` (`getSwiftCodes`, `getSwiftBySlug`).
2. **Dynamic Routes & `<Suspense>`:**
   - Next.js 16 passes `params` as a `Promise` (`await params`).
   - Dynamic routes (`src/app/[country]/[slug]/page.js`, `src/app/swift/[slug]/page.js`, `src/app/swift/country/[country]/page.js`) wrap async content in `<Suspense>` so newly published bot posts and newly imported SWIFT codes render at request time without waiting for a rebuild.
3. **Local Windows Build:**
   - Run `npx next build --webpack` locally on Windows (and `npm run lint` to verify). Vercel runs standard `next build` on Linux.

---

## 3. Supabase Database (`supabase/schema.sql`)

Tables in `public` schema:
- **`posts`**: Automated news dispatches (`id`, `title`, `slug`, `category`, `country`, `bank_or_entity`, `summary`, `key_takeaways`, `content_html`, `source_url`, `source_name`, `image_url`, `read_time`, `created_at`).
- **`swift_codes`**: Global SWIFT/BIC directory (`id`, `bank_name`, `swift_code`, `routing_number`, `country`, `city`, `address`, `wire_fee`, `slug`, `guide_html`, `created_at`).
  - `country` accepts any 2-letter lowercase code (`us`, `uk`, `ca`, `au`, `de`, `sg`, etc.).
  - `guide_html` is nullable so bulk-imported banks store compact metadata only (~250 bytes/row) and `/swift/[slug]` dynamically generates the wire transfer guide, BIC breakdown, and FAQ.
- **Permissions:** Public `SELECT` RLS policies + `GRANT SELECT` to `anon, authenticated` and `GRANT ALL` to `service_role`.

---

## 4. Automated Editorial Bot (`scripts/bot.mjs` & `.github/workflows/daily-bot.yml`)

- **Schedule (Node.js 22+ required for `@supabase/supabase-js`):**
  - Cron on the hosting at 03:17, 12:17 and 17:17 server time (Central European). The daily cap makes extra runs no-ops.
  - Manual trigger: `workflow_dispatch`
- **Daily Cap Guard:** At startup, `runBot()` counts rows in `posts` created since `00:00:00 UTC` of the current day. Once `MAX_POSTS_PER_RUN` (`3`) is reached, backup runs exit immediately without duplicate posting.
- **Models & JSON Mode:** Uses `MODEL_CANDIDATES` (`gemini-3.5-flash`, `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.5-flash-lite`) with `responseMimeType: "application/json"` and `temperature: 0.4`.
- **Manual Extra Posts:** Run `node --env-file=.env.local scripts/bot.mjs --extra=2` to publish extra posts on demand without bypassing normal daily cron caps.
- **Sources:** Only sources with the full story: full-text feeds, or official bodies whose announcement page is read (`fetchPage`): Federal Reserve, CFPB, FTC, FCA, Bank of England, Bank of Canada, RBA, APRA, CISA, NCSC, Wordfence, Patchstack, Krebs, Risk & Insurance, Cloudflare, AWS. Do not add headline-only feeds such as Google News; the model invents the rest.
- **Accuracy Guards:** Skips items older than `MAX_AGE_DAYS` (3) or with less than `MIN_SOURCE_CHARS` of text, and rejects any article with a figure that is not in the source. Some days may therefore have fewer than 3 posts.
- **Dry Run:** `node --env-file=.env.local scripts/bot.mjs --dry-run` prints articles without publishing.
- **Editorial & AdSense Safety Rules:**
  - Enforces zero fabrication, varied sentence rhythm, active voice, and bans common AI clichés.
  - Strict AdSense anti-exploit guard: never includes exploit code, attack payloads, shell commands, or how-to-hack instructions; focuses strictly on factual incident reporting and defensive mitigation.
  - Filters out off-topic items (`{"skip": true}`) and assigns beat desk bylines (`DESK_BYLINES` in `src/components/ArticleCard.js`).

---

## 5. Global SWIFT Directory (`scripts/swift-bot.mjs`)

- **Daily SWIFT Bot:** A cron job on the hosting (05:52 and 14:52 server time) adds up to 25 banks per UTC day from GLEIF records that carry a SWIFT-mapped BIC. Code, official name and address come from the same record.
- **Order:** the `COUNTRIES` list in the script, highest-value countries first. The next country starts only when the previous one has no new banks left.
- **Skipped:** codes or banks already listed, passive codes, branch codes, banks with several head-office codes, and banks without an address in that country.
- **Preview without writing:** `node --env-file=.env.local scripts/swift-bot.mjs --dry-run` (add `--countries=BD` to preview one country).
- **Never** take codes from an AI model or a hand-typed list. The old import scripts were removed because they did that or used an outdated list.
- **Only verified codes are shown:** `src/lib/swift-verified.js` filters every row. A code is shown when it is in `src/lib/swift-verified.json`, was confirmed on the bank's own website (listed with its source in `swift-verified.js`), or was added by the bot after the list was made. Everything else stays in the database but is hidden.
- **Monthly recheck:** `.github/workflows/monthly-swift-recheck.yml` runs `scripts/swift-recheck.mjs`, which compares every stored code and name with GLEIF, refreshes the addresses, and commits the new list. It refuses to write a list that shrank by more than 20%.
- **Quotas:** neither script uses Gemini, so they do not compete with the article bot.
- **Licence:** the BIC/LEI mapping may be used commercially only with the notice in `src/components/SwiftDataNotice.js`.
- **Country Hubs & Directory UI:** `/swift` and `/swift/country/[country]` (supports both 2-letter codes like `/us` and full-name aliases like `/united-states` via `resolveCountryCode` in `src/lib/seed-data.js`), powered by `SwiftDirectoryTable.js` with instant search and 25-per-page pagination.
- **Bidirectional Internal Linking:** `findMatchingSwiftForPost` and `findMatchingPostsForSwift` (`src/lib/seed-data.js`) automatically cross-link news articles (`src/app/[country]/[slug]/page.js`) and SWIFT pages (`src/app/swift/[slug]/page.js`).

---

## 6. SEO, Google Discover, AdSense & Accessibility

- **Dynamic `1200x675` Covers (`/api/og`):** `src/app/api/og/route.js` generates a unique, cached (`immutable`) `1200x675` PNG cover per article using its headline, entity, country, and category theme (`getPostOgImageUrl` in `src/lib/seed-data.js`).
- **Google Discover & Webmasters:** `max-image-preview: "large"` + Bing `msvalidate.01` verification in `src/app/layout.js`, `openGraph.images` + `twitter.images` + `NewsArticle` JSON-LD (`image`, `datePublished`, `author`, `publisher.logo`) in `src/app/[country]/[slug]/page.js`.
- **Favicons:** `48x48` (`public/icon-48.png`) and `192x192` (`public/icon-192.png`, `src/app/icon.png`) square PNGs + `WebSite` JSON-LD in `src/app/layout.js`.
- **Page metadata:** build it with `buildMetadata` (`src/lib/seo.js`) so every page gets a canonical and a share image. `htmlLimitedBots` in `next.config.mjs` lists the link-preview bots that must receive it in `<head>`; matches skip the page cache, so never add bulk crawlers such as Googlebot or GPTBot.
- **Sitemaps & Discovery:** `/sitemap.xml` (`src/app/sitemap.js`), `/news-sitemap.xml` (last 48 hours), `/feed.xml`, `/robots.txt` (`src/app/robots.txt`), `public/.well-known/ai-catalog.json`, `public/ai-catalog.json`.
- **AdSense Readiness:** `/about`, `/contact`, `/privacy-policy`, `/disclaimer`, `public/ads.txt`, and `src/components/AdSlot.js`.
- **UI & Accessibility:** Desktop editorial masthead + mobile slide-out drawer (`src/components/MobileNavDrawer.js`), labeled inputs (`LoanCalculator.js`, `SwiftQuickLookup.js`), and WCAG-compliant text contrast.

---

## 7. Required Environment Variables & Secrets

*(Store actual values only in `.env.local`, Vercel Environment Variables, and GitHub Repository Secrets — never commit secrets to Git.)*

- **Vercel (Config):** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` (`https://news.nexurasecurity.com`)
- **GitHub Actions Secrets:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`

---

## 8. Hosting (cPanel)

- **Deploy:** `npm run deploy` builds on this computer and uploads over FTPS. A push to GitHub does not update the site. The FTP login is in `.env.deploy` (here or in `../nexura-security-web`).
- **Web root:** `/home/nexurasecurity/news.nexurasecurity.com` holds the site's files; the rules in `deploy/htaccess.txt` keep visitors from opening them.
- **Node app:** `news-app` in "Setup Node.js App" (Node 22). It loads `nexurasecurity-app/news/app.js` (`deploy/app.js` here), which installs uploads.
- **Bots:** installed with each deploy in `nexurasecurity-app/news/bot`, run by cron. Their last output is in `bot.log` and `swift-bot.log` one folder up.
- **Bot keys:** `npm run deploy:bot-keys` copies the three keys from `.env.local` to `bot.env` on the server, outside the web root. Repeat it when a key changes.
- **Monthly recheck:** commits a new `swift-verified.json` to GitHub; pull and deploy afterwards to show it.
