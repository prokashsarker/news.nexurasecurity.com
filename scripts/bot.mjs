import Parser from "rss-parser";
import slugify from "slugify";
import { getDb } from "../src/lib/db.js";
import {
  HTTP_HEADERS,
  MIN_ARTICLE_WORDS,
  collectSources,
  fetchHtml,
  htmlToText,
  mainHtml,
  rankStories,
  writeArticle,
} from "./article-writer.mjs";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!process.env.NEWS_DATABASE_URL || !GEMINI_API_KEY) {
  console.error("Missing required environment variables: NEWS_DATABASE_URL or GEMINI_API_KEY");
  process.exit(1);
}

const parser = new Parser({ timeout: 15000, headers: HTTP_HEADERS });

const sql = getDb();

// One article a day, written from several sources, instead of several short ones
const MAX_POSTS_PER_DAY = 1;
const MAX_AGE_DAYS = 3;
const CANDIDATES_PER_SOURCE = 4;
// Below this the source is only a headline or teaser, and the model would have
// to invent the rest of the story.
const MIN_SOURCE_CHARS = 900;
// --dry-run writes articles to the console without publishing anything
const DRY_RUN = process.argv.includes("--dry-run");
const INDEXNOW_KEY = "ce1927b3a29d4754831ac58be5000578";
const SITE_HOST = "news.nexurasecurity.com";

async function pingIndexNow(urls) {
  if (!INDEXNOW_KEY || urls.length === 0) return;
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: SITE_HOST,
        key: INDEXNOW_KEY,
        keyLocation: `https://${SITE_HOST}/${INDEXNOW_KEY}.txt`,
        urlList: urls,
      }),
    });
    console.log(`IndexNow ping status: ${res.status} (${urls.length} URLs)`);
  } catch (err) {
    console.warn("IndexNow ping failed:", err.message);
  }
}

const CATEGORY_IMAGES = {
  bank_alert: "/images/bank-alert.png",
  data_breach: "/images/data-breach.png",
  web_security: "/images/web-security.png",
  settlement: "/images/settlement.png",
  insurance: "/images/insurance.png",
  saas: "/images/saas.png",
};

// Only sources that give the full story: feeds that carry the whole text, or
// official bodies whose announcement page we read (fetchPage). Headline-only
// feeds such as Google News are left out on purpose. The writer adds the official
// pages a story links to (article-writer.mjs).
const SOURCES = [
  {
    country: "global",
    category: "web_security",
    label: "WordPress & Web Security",
    url: "https://www.wordfence.com/feed/",
  },
  {
    country: "us",
    category: "bank_alert",
    label: "Federal Reserve",
    url: "https://www.federalreserve.gov/feeds/press_all.xml",
    fetchPage: true,
  },
  {
    country: "uk",
    category: "bank_alert",
    label: "Financial Conduct Authority",
    url: "https://www.fca.org.uk/news/rss.xml",
    fetchPage: true,
  },
  {
    country: "us",
    category: "settlement",
    label: "Federal Trade Commission",
    url: "https://www.ftc.gov/feeds/press-release-consumer-protection.xml",
    fetchPage: true,
  },
  {
    country: "us",
    category: "data_breach",
    label: "CISA",
    url: "https://www.cisa.gov/cybersecurity-advisories/all.xml",
  },
  {
    country: "ca",
    category: "bank_alert",
    label: "Bank of Canada",
    url: "https://www.bankofcanada.ca/content_type/press-releases/feed/",
    fetchPage: true,
  },
  {
    country: "global",
    category: "web_security",
    label: "Patchstack",
    url: "https://patchstack.com/feed/",
  },
  {
    country: "us",
    category: "bank_alert",
    label: "Consumer Financial Protection Bureau",
    url: "https://www.consumerfinance.gov/about-us/newsroom/feed/",
    fetchPage: true,
  },
  {
    country: "us",
    category: "insurance",
    label: "Risk & Insurance",
    url: "https://riskandinsurance.com/feed/",
  },
  {
    country: "uk",
    category: "bank_alert",
    label: "Bank of England",
    url: "https://www.bankofengland.co.uk/rss/news",
    fetchPage: true,
  },
  {
    country: "us",
    category: "data_breach",
    label: "Krebs on Security",
    url: "https://krebsonsecurity.com/feed/",
  },
  {
    country: "au",
    category: "bank_alert",
    label: "Reserve Bank of Australia",
    url: "https://www.rba.gov.au/rss/rss-cb-media-releases.xml",
    fetchPage: true,
  },
  {
    country: "au",
    category: "bank_alert",
    label: "Australian Prudential Regulation Authority",
    url: "https://www.apra.gov.au/rss.xml",
    fetchPage: true,
  },
  {
    country: "global",
    category: "saas",
    label: "Cloudflare",
    url: "https://blog.cloudflare.com/rss/",
  },
  {
    country: "uk",
    category: "data_breach",
    label: "National Cyber Security Centre",
    url: "https://www.ncsc.gov.uk/api/1/services/v1/news-rss-feed.xml",
    fetchPage: true,
  },
  {
    country: "global",
    category: "saas",
    label: "AWS Security",
    url: "https://aws.amazon.com/blogs/security/feed/",
  },
];

// Returns null when the date is missing or unreadable
function getItemDate(item) {
  // The FCA feed writes "Friday, December 18, 2026 - 16:19"
  const raw = item.isoDate || (item.pubDate || "").replace(" - ", " ");
  const date = new Date(raw);
  return raw && !Number.isNaN(date.getTime()) ? date : null;
}

function isRecent(date) {
  const age = Date.now() - date.getTime();
  // Allow a day ahead for time zones; some feeds list future events
  return age <= MAX_AGE_DAYS * 86400000 && age >= -86400000;
}

// The HTML of the story: from the feed when it carries the whole text
async function getStoryHtml(source, item) {
  if (!source.fetchPage) {
    return item["content:encoded"] || item.content || item.contentSnippet || "";
  }
  return mainHtml((await fetchHtml(item.link)).html);
}

async function loadStories() {
  const stories = [];
  let errors = 0;
  for (const source of SOURCES) {
    try {
      const feed = await parser.parseURL(source.url);
      const recent = (feed.items || [])
        .filter((item) => typeof item.title === "string" && item.link)
        .map((item) => ({ item, date: getItemDate(item) }))
        .filter(({ date }) => date && isRecent(date))
        .slice(0, CANDIDATES_PER_SOURCE);
      for (const { item, date } of recent) {
        const existing = await sql`SELECT id FROM posts WHERE source_url = ${item.link} LIMIT 1`;
        if (existing.length > 0) continue;
        stories.push({
          source,
          item,
          date,
          publisher: source.label,
          title: htmlToText(item.title),
          excerpt: htmlToText(item.contentSnippet || item.content || "").slice(0, 350),
        });
      }
    } catch (err) {
      errors++;
      console.error(`Error reading ${source.label}:`, err.message);
    }
  }
  return { stories, errors };
}

async function runBot() {
  const extraArg = process.argv.find((a) => a.startsWith("--extra="));
  const extraCount = extraArg
    ? Math.max(0, parseInt(extraArg.replace("--extra=", ""), 10) || 0)
    : 0;

  // Check how many posts were already published today (UTC) so backup cron runs never exceed the daily limit
  const startOfUtcDay = new Date();
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const [{ count: todayCount }] = await sql`
    SELECT COUNT(*)::int AS count FROM posts WHERE created_at >= ${startOfUtcDay}
  `;

  const runLimit = extraCount > 0 ? todayCount + extraCount : MAX_POSTS_PER_DAY;

  if (!DRY_RUN && todayCount >= runLimit) {
    console.log(
      `Daily limit (${MAX_POSTS_PER_DAY} posts) already reached today (${todayCount}). Skipping run.`
    );
    return;
  }

  let publishedCount = DRY_RUN ? 0 : todayCount;
  const newlyPublishedUrls = [];

  const loaded = await loadStories();
  let errorCount = loaded.errors;
  const recent = await sql`
    SELECT title FROM posts WHERE created_at > NOW() - INTERVAL '10 days' ORDER BY created_at DESC
  `;
  const ranked = loaded.stories.length
    ? await rankStories(loaded.stories, recent.map((row) => row.title))
    : [];
  console.log(`${loaded.stories.length} new stories, ${ranked.length} worth reporting`);

  for (const { source, item, date, title } of ranked) {
    if (publishedCount >= runLimit) break;

    let article;
    try {
      const html = await getStoryHtml(source, item);
      const length = htmlToText(html).length;
      if (length < MIN_SOURCE_CHARS) {
        console.log(`[${source.label}] Source too short (${length}): ${title}`);
        continue;
      }
      console.log(`[${source.label}] Writing: ${title}`);
      const sources = await collectSources({ publisher: source.label, title, url: item.link, html });
      console.log(`Sources: ${sources.map((s) => s.url).join(" ")}`);
      article = await writeArticle({
        sources,
        country: source.country,
        category: source.category,
        publishedAt: date,
      });
    } catch (err) {
      errorCount++;
      console.error(`Could not write "${title}": ${err.message}`);
      continue;
    }
    if (article.skip) {
      console.log(`Skipped, of no use to readers: ${title}`);
      continue;
    }
    if (article.words < MIN_ARTICLE_WORDS) {
      console.log(`Skipped, only ${article.words} words: ${title}`);
      continue;
    }

    if (DRY_RUN) {
      publishedCount++;
      console.log(JSON.stringify({ ...article, source_url: item.link }, null, 2));
      continue;
    }

    const baseSlug =
      slugify(article.title.replace(/\$/g, ""), { lower: true, strict: true }) ||
      "nexura-alert";
    const uniqueSlug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
    const row = {
      title: article.title,
      slug: uniqueSlug,
      category: article.category,
      country: source.country,
      bank_or_entity: article.bank_or_entity,
      summary: article.summary,
      key_takeaways: sql.json(article.key_takeaways),
      content_html: article.content_html,
      source_url: item.link,
      source_name: source.label,
      image_url: CATEGORY_IMAGES[article.category],
      read_time: `${Math.max(2, Math.round(article.words / 180))} min read`,
    };

    try {
      await sql`INSERT INTO posts ${sql(row)}`;
    } catch (error) {
      errorCount++;
      console.error(`Insert error for ${uniqueSlug}:`, error.message);
      continue;
    }

    publishedCount++;
    newlyPublishedUrls.push(`https://${SITE_HOST}/${source.country}/${uniqueSlug}`);
    console.log(
      `Published (${publishedCount}/${runLimit}): ${article.title} (${article.words} words, ${article.sourceCount} sources)`
    );
  }

  await pingIndexNow(newlyPublishedUrls);
  console.log(`Run complete. Total published: ${publishedCount}`);
  if (publishedCount === 0 && errorCount > 0) {
    // Mark the workflow run as failed so a broken day is visible. A day with no
    // fresh news is not a failure.
    console.error(`No articles published today; ${errorCount} errors.`);
    process.exitCode = 1;
  }
}

runBot()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  // A feed that answers with an error can leave its socket open, which would
  // keep the process (and the workflow run) alive
  .finally(() => process.exit());
