import Parser from "rss-parser";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import slugify from "slugify";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !GEMINI_API_KEY) {
  console.error(
    "Missing required environment variables: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or GEMINI_API_KEY"
  );
  process.exit(1);
}

const HTTP_HEADERS = {
  "User-Agent": "NexuraDispatchBot/1.0 (+https://news.nexurasecurity.com)",
};
const parser = new Parser({ timeout: 15000, headers: HTTP_HEADERS });

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

const MAX_POSTS_PER_RUN = 3;
const MAX_AGE_DAYS = 3;
const CANDIDATES_PER_SOURCE = 4;
// Below this the source is only a headline or teaser, and the model would have
// to invent the rest of the story.
const MIN_SOURCE_CHARS = 900;
const MAX_SOURCE_CHARS = 12000;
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
// feeds such as Google News are left out on purpose.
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

// Verified models on this project's Gemini API key with fallback
const MODEL_CANDIDATES = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function htmlToText(html) {
  return html
    .replace(
      /<(script|style|nav|header|footer|aside|form|noscript|svg)\b[\s\S]*?<\/\1>/gi,
      " "
    )
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16))
    )
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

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

async function getSourceText(source, item) {
  const feedText = htmlToText(
    item["content:encoded"] || item.content || item.contentSnippet || ""
  );
  if (!source.fetchPage) return feedText.slice(0, MAX_SOURCE_CHARS);

  const res = await fetch(item.link, {
    headers: HTTP_HEADERS,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Source page returned ${res.status}`);
  const html = await res.text();
  const main =
    html.match(/<main\b[\s\S]*<\/main>/i) ||
    html.match(/<article\b[\s\S]*<\/article>/i) ||
    html.match(/<div id="article"[\s\S]*/i); // Federal Reserve
  return htmlToText(main ? main[0] : html).slice(0, MAX_SOURCE_CHARS);
}

// Every figure in the article must appear in the source. Catches invented
// rates, amounts, dates and CVE numbers.
function findUnsupportedNumbers(article, sourceText) {
  const numbers = (text) =>
    (text.match(/\d[\d,.]*/g) || []).map((n) =>
      n.replace(/,/g, "").replace(/\.$/, "")
    );
  const known = new Set(numbers(sourceText));
  const articleText = [
    article.title,
    article.summary,
    ...(Array.isArray(article.key_takeaways) ? article.key_takeaways : []),
    htmlToText(article.content_html),
  ].join(" ");
  return [...new Set(numbers(articleText))].filter((n) => !known.has(n));
}

async function generateArticle(source, item, sourceText, publishedAt) {
  const title = item.title.trim();
  const publishedOn = publishedAt.toISOString().slice(0, 10);

  const prompt = `
You are a veteran beat reporter for Nexura Dispatch, an independent financial and security newsroom covering the US, UK, Canada, and Australia.

Write a factual, practical news report based on the source material below.

Category: ${source.category}
Country/Edition: ${source.country.toUpperCase()}
Original Headline: ${title}
Publisher: ${source.label}
Published On: ${publishedOn}
Today: ${new Date().toISOString().slice(0, 10)}
Source Text: ${sourceText}

Strict Editorial & Anti-AI Rules:
1. ZERO FABRICATION: Use only facts stated in the Source Text. Never add figures, dates, deadlines, rates, quotes, background events, causes, or claims about other companies that are not in it. Copy numbers exactly as written; do not convert, round, or calculate. General consumer guidance is allowed only if it contains no figures and is clearly advice, not news.
2. ADSENSE SAFETY GUARD: Never include exploit code, attack payloads, shell commands, or instructions on how to perform a hack. Focus strictly on factual incident reporting, affected versions, and defensive patching or mitigation steps for site owners and users.
3. HUMAN NEWSROOM TONE:
   - Open directly with the concrete news (the bank, company, agency, or action). Never start with "In today's digital world..." or "As cyber threats grow...".
   - Mix crisp 8-12 word sentences with 16-22 word sentences. Use active voice.
   - FORBIDDEN WORDS: delve, tapestry, landscape, underscore, crucial, vital, pivotal, moreover, furthermore, additionally, in conclusion, it is worth noting, importantly, navigate, robust, comprehensive, seamlessly, foster, empower, ever-evolving, game-changer, testament, stay vigilant.
   - Use specific, story-driven <h2> headings (never generic "Overview" or "Conclusion").
4. OUTPUT FIELDS:
   - "category": The best fit of: ${Object.keys(CATEGORY_IMAGES).join(", ")}.
   - "bank_or_entity": Specific bank, company, or agency name (e.g., "Bank of America", "CISA", "HSBC UK").
   - "title": Tight, factual headline (max 65 chars, main subject first, no clickbait).
   - "summary": 1-2 direct sentences summarizing the news (max 155 chars).
   - "key_takeaways": 3 short, actionable bullet strings.
   - "content_html": Up to 520 words, and shorter when the source is short (never pad), formatted cleanly with ONLY <p>, <h2>, <ul>, <li>, and <strong> tags.
   - "source_name": Name of the original reporting outlet or agency.
5. RELEVANCE FILTER: If the story is unrelated to banking, personal finance, cybersecurity, data breaches, consumer settlements, insurance, or SaaS infrastructure, or is an internal notice with no use to readers (staff appointments, meeting notices, statistics releases, marketing or product promotion), return ONLY {"skip": true}.
`;

  let lastError;
  for (const modelName of MODEL_CANDIDATES) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.4,
        },
      });
      const result = await model.generateContent(prompt, { timeout: 120000 });
      const article = JSON.parse(result.response.text().trim());
      if (article.skip) return article;
      if (!article.title || !article.content_html || !article.summary) {
        throw new Error("Incomplete article JSON");
      }
      const unsupported = findUnsupportedNumbers(article, sourceText);
      if (unsupported.length > 0) {
        throw new Error(`Figures not in source: ${unsupported.join(", ")}`);
      }
      return article;
    } catch (err) {
      lastError = err;
      console.warn(
        `Model ${modelName} failed (${err.status || ""} ${err.message.slice(-160)}), trying fallback...`
      );
      await sleep(1500);
    }
  }
  throw lastError;
}

async function runBot() {
  const extraArg = process.argv.find((a) => a.startsWith("--extra="));
  const extraCount = extraArg
    ? Math.max(0, parseInt(extraArg.replace("--extra=", ""), 10) || 0)
    : 0;

  // Check how many posts were already published today (UTC) so backup cron runs never exceed 3/day
  const startOfUtcDay = new Date();
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const { count: todayCount, error: countError } = await supabase
    .from("posts")
    .select("id", { count: "exact", head: true })
    .gte("created_at", startOfUtcDay.toISOString());

  if (countError) {
    throw new Error(`Could not count today's posts: ${countError.message}`);
  }

  const runLimit = extraCount > 0 ? todayCount + extraCount : MAX_POSTS_PER_RUN;

  if (!DRY_RUN && todayCount >= runLimit) {
    console.log(
      `Daily limit (${MAX_POSTS_PER_RUN} posts) already reached today (${todayCount}). Skipping run.`
    );
    return;
  }

  let publishedCount = DRY_RUN ? 0 : todayCount;
  let errorCount = 0;
  const newlyPublishedUrls = [];

  // Rotate sources daily so all niches get balanced coverage
  const dayOffset = extraCount > 0 ? 0 : new Date().getUTCDate() % SOURCES.length;
  const orderedSources = [
    ...SOURCES.slice(dayOffset),
    ...SOURCES.slice(0, dayOffset),
  ];

  for (const source of orderedSources) {
    if (publishedCount >= runLimit) break;

    try {
      const feed = await parser.parseURL(source.url);
      const candidates = (feed.items || [])
        .filter((item) => typeof item.title === "string" && item.link)
        .map((item) => ({ item, date: getItemDate(item) }))
        .filter(({ date }) => date && isRecent(date))
        .slice(0, CANDIDATES_PER_SOURCE);
      if (candidates.length === 0) {
        console.log(`[${source.label}] No news in the last ${MAX_AGE_DAYS} days`);
      }

      for (const { item, date } of candidates) {
        // Check if already published
        const { data: existing, error: lookupError } = await supabase
          .from("posts")
          .select("id")
          .eq("source_url", item.link)
          .limit(1);

        if (lookupError) throw lookupError;
        if (existing.length > 0) continue;

        let article;
        try {
          const sourceText = await getSourceText(source, item);
          if (sourceText.length < MIN_SOURCE_CHARS) {
            console.log(
              `[${source.label}] Source too short (${sourceText.length}): ${item.title}`
            );
            continue;
          }
          console.log(`[${source.label}] Generating: ${item.title}`);
          article = await generateArticle(source, item, sourceText, date);
        } catch (err) {
          errorCount++;
          console.error(`Could not write "${item.title}": ${err.message}`);
          continue;
        }
        if (article.skip) {
          console.log(`Skipped off-topic item: ${item.title}`);
          continue;
        }
        const category = CATEGORY_IMAGES[article.category]
          ? article.category
          : source.category;

        if (DRY_RUN) {
          publishedCount++;
          console.log(
            JSON.stringify({ ...article, category, source_url: item.link }, null, 2)
          );
          break;
        }

        const baseSlug =
          slugify(article.title.replace(/\$/g, ""), {
            lower: true,
            strict: true,
          }) || "nexura-alert";
        const uniqueSlug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
        const wordCount = article.content_html
          .replace(/<[^>]+>/g, " ")
          .split(/\s+/).length;
        const readTime = `${Math.max(2, Math.round(wordCount / 180))} min read`;

        const { error } = await supabase.from("posts").insert({
          title: article.title,
          slug: uniqueSlug,
          category,
          country: source.country,
          bank_or_entity: article.bank_or_entity || source.label,
          summary: article.summary,
          key_takeaways: Array.isArray(article.key_takeaways)
            ? article.key_takeaways
            : [],
          content_html: article.content_html,
          source_url: item.link,
          source_name: article.source_name || source.label,
          image_url: CATEGORY_IMAGES[category],
          read_time: readTime,
        });

        if (error) {
          errorCount++;
          console.error(`Insert error for ${uniqueSlug}:`, error.message);
          continue;
        }

        publishedCount++;
        newlyPublishedUrls.push(
          `https://${SITE_HOST}/${source.country}/${uniqueSlug}`
        );
        console.log(
          `Published (${publishedCount}/${MAX_POSTS_PER_RUN}): ${article.title}`
        );
        break; // Move to next niche/country source for diverse daily coverage
      }
    } catch (err) {
      errorCount++;
      console.error(`Error processing ${source.label}:`, err.message);
    }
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
