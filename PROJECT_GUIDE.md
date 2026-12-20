# Nexura Dispatch (`news.nexurasecurity.com`) — Project & Architecture Guide

This document is the single source of truth for the architecture, database schema, automation bot, SEO/Discover setup, and operational workflows of **Nexura Dispatch**.

---

## 1. Overview & Live Infrastructure

- **Production Domain:** `https://news.nexurasecurity.com` (Cloudflare DNS -> cPanel hosting, moved from Vercel on 20 December 2026; see section 8)
- **GitHub Repository:** `https://github.com/prokashsarker/news.nexurasecurity.com.git` (`main` branch)
- **Framework:** Next.js `16.4.6` (App Router, `cacheComponents: true` in `next.config.mjs`), React `19.3.0`, Tailwind CSS `4.3.3`
- **Database:** PostgreSQL 13 on the hosting (`nexurasecurity_news`), read with `postgres` (`src/lib/db.js`); moved from Supabase on 20 December 2026
- **AI Engine:** Google Gemini API (`@google/generative-ai`)
- **Automation:** cron jobs on the hosting (section 8); nothing runs on GitHub Actions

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

## 3. Database (`database/schema.sql`)

Tables in `public` schema:
- **`posts`**: Automated news dispatches (`id`, `title`, `slug`, `category`, `country`, `bank_or_entity`, `summary`, `key_takeaways`, `content_html`, `source_url`, `source_name`, `image_url`, `read_time`, `created_at`).
- **`swift_codes`**: Global SWIFT/BIC directory (`id`, `bank_name`, `swift_code`, `routing_number`, `country`, `city`, `address`, `wire_fee`, `slug`, `guide_html`, `created_at`).
  - `country` accepts any 2-letter lowercase code (`us`, `uk`, `ca`, `au`, `de`, `sg`, etc.).
  - `guide_html` is nullable so bulk-imported banks store compact metadata only (~250 bytes/row) and `/swift/[slug]` dynamically generates the wire transfer guide, BIC breakdown, and FAQ.
- **Access:** only from the hosting itself. `npm run dev` and `npm run build` read `data/*.jsonl`, a copy of the tables that `npm run deploy` downloads first (`src/lib/snapshot.js`).

---

## 4. Automated Editorial Bot (`scripts/bot.mjs`)

- **Schedule:**
  - Cron on the hosting at 03:17, 12:17 and 17:17 server time (Central European). The daily cap makes extra runs no-ops.
- **Daily Cap Guard:** At startup, `runBot()` counts rows in `posts` created since `00:00:00 UTC` of the current day. Once `MAX_POSTS_PER_DAY` (`1`) is reached, backup runs exit immediately without duplicate posting.
- **One deep article a day:** since 20 December 2026 the bot publishes one article instead of three short ones, because Google treats reworked announcements as low value. `scripts/article-writer.mjs` does the writing:
  1. `rankStories` orders the new items of all sources by use to readers and drops promotion and niche notices.
  2. `collectSources` adds up to three official pages the story links to (`TRUSTED_HOSTS`), plus NVD and the CISA exploited list for CVE numbers.
  3. `writeArticle` aims for 700 to 1,000 words when the sources carry it. Articles under `MIN_ARTICLE_WORDS` (350) are not published.
  4. A second request lists statements no source supports. They are deleted, at most twice; if some remain, the story is dropped.
  5. All sources used are linked at the end of the article.
- **Models & JSON Mode:** `MODEL_CANDIDATES` in `article-writer.mjs`, with `responseMimeType: "application/json"`. The free Gemini key allows about 20 requests per model and day (resets at midnight Pacific time) and one article takes 4 to 7, so avoid many dry runs on one day.
- **Corrected articles:** set `posts.updated_at`; the page then shows "Updated" next to the publication date.
- **Manual Extra Posts:** add `--extra=2` in a one-off cron job to publish extra posts without changing the daily cap.
- **Sources:** Only sources with the full story: full-text feeds, or official bodies whose announcement page is read (`fetchPage`): Federal Reserve, CFPB, FTC, FCA, Bank of England, Bank of Canada, RBA, APRA, CISA, NCSC, Wordfence, Patchstack, Krebs, Risk & Insurance, Cloudflare, AWS. Do not add headline-only feeds such as Google News; the model invents the rest.
- **Accuracy Guards:** Skips items older than `MAX_AGE_DAYS` (3) or with less than `MIN_SOURCE_CHARS` of text, and rejects any article with a figure that is not in the source. Some days may therefore have no post.
- **Dry Run:** `--dry-run` prints articles without publishing.
- **Editorial & AdSense Safety Rules:**
  - Enforces zero fabrication, varied sentence rhythm, active voice, and bans common AI clichés.
  - Strict AdSense anti-exploit guard: never includes exploit code, attack payloads, shell commands, or how-to-hack instructions; focuses strictly on factual incident reporting and defensive mitigation.
  - Filters out off-topic items (`{"skip": true}`) and assigns beat desk bylines (`DESK_BYLINES` in `src/components/ArticleCard.js`).

---

## 5. Global SWIFT Directory (`scripts/swift-bot.mjs`)

- **Daily SWIFT Bot:** A cron job on the hosting (05:52 and 14:52 server time) adds up to 25 banks per UTC day from GLEIF records that carry a SWIFT-mapped BIC. Code, official name and address come from the same record.
- **Order:** the `COUNTRIES` list in the script, highest-value countries first. The next country starts only when the previous one has no new banks left.
- **Skipped:** codes or banks already listed, passive codes, branch codes, banks with several head-office codes, and banks without an address in that country.
- **Preview without writing:** `scripts/swift-bot.mjs --dry-run` (add `--countries=BD` to preview one country).
- **Never** take codes from an AI model or a hand-typed list. The old import scripts were removed because they did that or used an outdated list.
- **Only verified codes are shown:** `src/lib/swift-verified.js` filters every row. A code is shown when it is in `src/lib/swift-verified.json`, was confirmed on the bank's own website (listed with its source in `swift-verified.js`), or was added by the bot after the list was made. Everything else stays in the database but is hidden.
- **Monthly recheck:** a cron job on the hosting runs `scripts/swift-recheck.mjs`, which compares every stored code and name with GLEIF, refreshes the addresses, and writes the new list to `swift-verified.json` next to the bot folder. The site uses it from its next start while it is newer than the one in the build. It refuses to write a list that shrank by more than 20%.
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
- **SWIFT code pages are out of search:** since 20 December 2026 `/swift/[slug]` is `noindex, follow` (header in `next.config.mjs`, metadata in the page) and not in the sitemap, because about 2,000 near-identical pages hurt the AdSense review. `/swift` and the country pages stay indexed. To bring them back, undo all three places.
- **Sitemaps & Discovery:** `/sitemap.xml` (`src/app/sitemap.js`), `/news-sitemap.xml` (last 48 hours), `/feed.xml`, `/robots.txt` (`src/app/robots.txt`), `public/.well-known/ai-catalog.json`, `public/ai-catalog.json`.
- **AdSense Readiness:** `/about`, `/contact`, `/privacy-policy`, `/disclaimer`, `public/ads.txt`, and `src/components/AdSlot.js`.
- **UI & Accessibility:** Desktop editorial masthead + mobile slide-out drawer (`src/components/MobileNavDrawer.js`), labeled inputs (`LoanCalculator.js`, `SwiftQuickLookup.js`), and WCAG-compliant text contrast.

---

## 7. Environment Variables & Secrets

*(Never commit secrets to Git.)*

- **`.env.local` on this computer:** `NEXT_PUBLIC_SITE_URL` (`https://news.nexurasecurity.com`), `GEMINI_API_KEY`
- **On the hosting, in `nexurasecurity-app`:** `news/bot.env` (`GEMINI_API_KEY`) and `db.env` (`NEWS_DATABASE_URL`), shared with the main site

---

## 8. Hosting (cPanel)

- **Deploy:** `npm run deploy` builds on this computer and uploads over FTPS. A push to GitHub does not update the site. The FTP login is in `.env.deploy` (here or in `../nexura-security-web`).
- **Web root:** `/home/nexurasecurity/news.nexurasecurity.com` holds the site's files; the rules in `deploy/htaccess.txt` keep visitors from opening them.
- **Node app:** `news-app` in "Setup Node.js App" (Node 22). It loads `nexurasecurity-app/news/app.js` (`deploy/app.js` here), which installs uploads.
- **Bots:** installed with each deploy in `nexurasecurity-app/news/bot`, run by cron. Their last output is in `bot.log` and `swift-bot.log` one folder up.
- **Bot key:** `npm run deploy:bot-keys` copies `GEMINI_API_KEY` from `.env.local` to `bot.env` on the server, outside the web root. Repeat it when the key changes.
- **Database password, daily backups and the hourly copy for builds:** `deploy/db.sh` and `npm run db:password` in `../nexura-security-web`; see its README.
