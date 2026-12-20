import { cacheLife } from "next/cache";
import { getDb } from "./db";
import { extractEntityTokens, findMatchingSwiftForPost } from "./seed-data";
import { snapshotPosts, snapshotSwiftCodes } from "./snapshot";
import { isPassiveBic } from "./swift";
import { toVerifiedRow } from "./swift-verified";

// On the hosting the pages read the database. While building there is none, and they read the copy
// of it described in snapshot.js. A database error is not caught, because then the last good cached
// page stays in place.
const hasDatabase = () => Boolean(process.env.NEWS_DATABASE_URL);

export async function getPosts({ category, country, limit = 30 } = {}) {
  "use cache";
  cacheLife("minutes");

  if (hasDatabase()) {
    const sql = getDb();
    const rows = await sql`
      SELECT * FROM posts
      WHERE ${category ? sql`category = ${category}` : sql`TRUE`}
        AND ${country ? sql`country = ${country}` : sql`TRUE`}
      ORDER BY created_at DESC LIMIT ${limit}
    `;
    return [...rows];
  }

  return snapshotPosts()
    .filter((p) => (!category || p.category === category) && (!country || p.country === country))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);
}

// Categories with at least one article. An empty one stays out of the menus and
// the sitemap, because a page without content must not carry ads.
export async function getFilledCategories() {
  "use cache";
  cacheLife("hours");

  if (hasDatabase()) {
    const rows = await getDb()`SELECT DISTINCT category FROM posts`;
    return rows.map((row) => row.category);
  }
  return [...new Set(snapshotPosts().map((p) => p.category))];
}

export async function getPostBySlug(country, slug) {
  "use cache";
  cacheLife("hours");

  if (hasDatabase()) {
    const [post] = await getDb()`SELECT * FROM posts WHERE country = ${country} AND slug = ${slug}`;
    return post || null;
  }
  return snapshotPosts().find((p) => p.country === country && p.slug === slug) || null;
}

// Everything except guide_html, which only the detail page needs
const SWIFT_LIST_COLUMNS = [
  "bank_name", "swift_code", "routing_number", "country", "city", "address", "slug", "created_at",
];

const listRow = (row) =>
  Object.fromEntries(SWIFT_LIST_COLUMNS.map((column) => [column, row[column] ?? null]));

export async function getSwiftCodes({ country } = {}) {
  "use cache";
  cacheLife("days");

  let rows;
  if (hasDatabase()) {
    const sql = getDb();
    rows = await sql`
      SELECT ${sql(SWIFT_LIST_COLUMNS)} FROM swift_codes
      WHERE ${country ? sql`country = ${country}` : sql`TRUE`}
    `;
  } else {
    rows = snapshotSwiftCodes().filter((s) => !country || s.country === country).map(listRow);
  }
  // By name, and codes that cannot receive wires go last
  const order = new Intl.Collator("en").compare;
  return rows
    .map(toVerifiedRow)
    .filter(Boolean)
    .sort(
      (a, b) =>
        Number(isPassiveBic(a.swift_code)) - Number(isPassiveBic(b.swift_code)) ||
        order(a.bank_name, b.bank_name) ||
        order(a.slug, b.slug)
    );
}

// Banks named in a story. Asks only for those, so that an article does not
// have to load the whole directory.
export async function getSwiftForPost(post) {
  const words = extractEntityTokens(post.bank_or_entity);
  if (post.category !== "bank_alert" || words.length === 0) return [];
  return findMatchingSwiftForPost(post, await findSwiftByName(words));
}

async function findSwiftByName(words) {
  "use cache";
  cacheLife("days");

  let rows;
  if (hasDatabase()) {
    const sql = getDb();
    const patterns = words.map((word) => `%${word}%`);
    rows = await sql`
      SELECT ${sql(SWIFT_LIST_COLUMNS)} FROM swift_codes
      WHERE bank_name ILIKE ALL(${patterns}) ORDER BY id LIMIT 200
    `;
  } else {
    rows = snapshotSwiftCodes()
      .filter((s) => words.every((word) => s.bank_name.toLowerCase().includes(word.toLowerCase())))
      .slice(0, 200)
      .map(listRow);
  }
  return rows.map(toVerifiedRow).filter(Boolean);
}

export async function getSwiftCountries() {
  "use cache";
  cacheLife("days");

  const codes = await getSwiftCodes();
  const counts = {};
  for (const item of codes) {
    const code = (item.country || "").toLowerCase();
    if (!code) continue;
    counts[code] = (counts[code] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count);
}

export async function getSwiftBySlug(slug) {
  "use cache";
  cacheLife("hours");

  const [row] = hasDatabase()
    ? await getDb()`SELECT * FROM swift_codes WHERE slug = ${slug}`
    : snapshotSwiftCodes().filter((s) => s.slug === slug);
  return row ? toVerifiedRow(row) : null;
}
