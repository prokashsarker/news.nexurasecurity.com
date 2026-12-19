import { cacheLife } from "next/cache";
import { supabase, isSupabaseConfigured } from "./supabase";
import { isPassiveBic } from "./swift";
import { toVerifiedRow } from "./swift-verified";
import {
  SEED_POSTS,
  SEED_SWIFT_CODES,
  extractEntityTokens,
  findMatchingSwiftForPost,
} from "./seed-data";

export async function getPosts({ category, country, limit = 30 } = {}) {
  "use cache";
  cacheLife("minutes");

  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase
        .from("posts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

      if (category) {
        query = query.eq("category", category);
      }
      if (country) {
        query = query.eq("country", country);
      }

      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        return data;
      }
      if (!error) return [];
    } catch {
      // Fall through to the error below
    }
    // Throwing keeps the last good cached page; sample stories must never be
    // served as news.
    throw new Error("Could not load posts");
  }

  let filtered = [...SEED_POSTS];
  if (category) {
    filtered = filtered.filter((p) => p.category === category);
  }
  if (country) {
    filtered = filtered.filter((p) => p.country === country);
  }
  return filtered.slice(0, limit);
}

export async function getPostBySlug(country, slug) {
  "use cache";
  cacheLife("hours");

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from("posts")
        .select("*")
        .eq("country", country)
        .eq("slug", slug)
        .maybeSingle();

      if (!error) return data;
    } catch {
      // Fall through to the error below
    }
    throw new Error("Could not load post");
  }

  return (
    SEED_POSTS.find((p) => p.country === country && p.slug === slug) || null
  );
}

// Everything except guide_html, which only the detail page needs
const SWIFT_LIST_COLUMNS =
  "bank_name, swift_code, routing_number, country, city, address, slug, created_at";

export async function getSwiftCodes({ country } = {}) {
  "use cache";
  cacheLife("days");

  if (isSupabaseConfigured && supabase) {
    try {
      // Supabase returns at most 1000 rows per request
      const pageSize = 1000;
      const fetchPage = (page) => {
        let query = supabase
          .from("swift_codes")
          .select(SWIFT_LIST_COLUMNS, { count: "exact" })
          .order("bank_name", { ascending: true })
          .order("slug", { ascending: true }) // stable order across pages
          .range(page * pageSize, (page + 1) * pageSize - 1);
        if (country) query = query.eq("country", country);
        return query.throwOnError();
      };

      const first = await fetchPage(0);
      const pageCount = Math.ceil(first.count / pageSize);
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, pageCount - 1) }, (_, i) => fetchPage(i + 1))
      );
      const all = [first, ...rest].flatMap((result) => result.data);
      if (all.length > 0) {
        // Codes that cannot receive wires go last
        const usableFirst = (a, b) =>
          Number(isPassiveBic(a.swift_code)) - Number(isPassiveBic(b.swift_code));
        return all.map(toVerifiedRow).filter(Boolean).sort(usableFirst);
      }
    } catch {
      // Fallback to seed SWIFT directory
    }
  }

  if (country) {
    return SEED_SWIFT_CODES.filter((s) => s.country === country);
  }
  return SEED_SWIFT_CODES;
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

  if (!isSupabaseConfigured || !supabase) return SEED_SWIFT_CODES;
  let query = supabase.from("swift_codes").select(SWIFT_LIST_COLUMNS).limit(200);
  for (const word of words) query = query.ilike("bank_name", `%${word}%`);
  const { data } = await query;
  return (data || []).map(toVerifiedRow).filter(Boolean);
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

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from("swift_codes")
        .select("*")
        .eq("slug", slug)
        .single();

      if (!error && data) {
        return toVerifiedRow(data);
      }
    } catch {
      // Fallback to seed
    }
  }

  return SEED_SWIFT_CODES.find((s) => s.slug === slug) || null;
}
