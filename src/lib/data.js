import { cacheLife } from "next/cache";
import { supabase, isSupabaseConfigured } from "./supabase";
import { isPassiveBic } from "./swift";
import { toVerifiedRow } from "./swift-verified";
import { SEED_POSTS, SEED_SWIFT_CODES } from "./seed-data";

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

export async function getSwiftCodes({ country, limit = 5000 } = {}) {
  "use cache";
  cacheLife("days");

  if (isSupabaseConfigured && supabase) {
    try {
      const pageSize = 1000;
      const all = [];
      for (let from = 0; from < limit; from += pageSize) {
        const to = Math.min(from + pageSize - 1, limit - 1);
        let query = supabase
          .from("swift_codes")
          .select("*")
          .order("bank_name", { ascending: true })
          .order("slug", { ascending: true }) // stable order across pages
          .range(from, to);

        if (country) {
          query = query.eq("country", country);
        }

        const { data, error } = await query;
        if (error || !data || data.length === 0) break;
        all.push(...data);
        if (data.length < pageSize) break;
      }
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

export async function getSwiftCountries() {
  "use cache";
  cacheLife("days");

  const codes = await getSwiftCodes({ limit: 5000 });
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
