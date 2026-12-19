import { connection } from "next/server";
import { getPosts } from "@/lib/data";
import { SITE_NAME, SITE_URL, escapeXml } from "@/lib/seo";

// Google News reads only articles from the last two days
const MAX_AGE_MS = 48 * 60 * 60 * 1000;

export async function GET() {
  await connection();
  const oldest = Date.now() - MAX_AGE_MS;
  const posts = (await getPosts({ limit: 100 })).filter(
    (post) => new Date(post.created_at).getTime() >= oldest
  );
  const urls = posts.map(
    (post) => `<url>
<loc>${escapeXml(`${SITE_URL}/${post.country}/${post.slug}`)}</loc>
<news:news>
<news:publication><news:name>${SITE_NAME}</news:name><news:language>en</news:language></news:publication>
<news:publication_date>${new Date(post.created_at).toISOString()}</news:publication_date>
<news:title>${escapeXml(post.title)}</news:title>
</news:news>
</url>`
  );

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls.join("\n")}
</urlset>`,
    {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600",
      },
    }
  );
}
