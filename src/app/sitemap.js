import { getPosts, getSwiftCountries } from "@/lib/data";
import { CATEGORIES } from "@/lib/seed-data";

export default async function sitemap() {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL || "https://news.nexurasecurity.com";

  const [posts, swiftCountries] = await Promise.all([
    getPosts({ limit: 500 }),
    getSwiftCountries(),
  ]);

  const staticRoutes = [
    "",
    "/us",
    "/uk",
    "/ca",
    "/au",
    "/swift",
    "/mortgage-calculator",
    "/about",
    "/contact",
    "/privacy-policy",
    "/disclaimer",
    ...Object.keys(CATEGORIES).map((c) => `/category/${c}`),
    ...swiftCountries.map((c) => `/swift/country/${c.code}`),
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    changeFrequency: route === "" ? "hourly" : "daily",
    priority: route === "" ? 1.0 : 0.7,
  }));

  const postRoutes = posts.map((post) => ({
    url: `${baseUrl}/${post.country}/${post.slug}`,
    lastModified: new Date(post.updated_at || post.created_at || Date.now()),
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  // The pages of single SWIFT codes are noindex (next.config.mjs), so they are not listed
  return [...staticRoutes, ...postRoutes];
}
