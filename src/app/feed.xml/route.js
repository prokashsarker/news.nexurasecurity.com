import { getPosts } from "@/lib/data";
import { CATEGORIES } from "@/lib/seed-data";
import { SITE_NAME, SITE_URL, escapeXml } from "@/lib/seo";

export async function GET() {
  const posts = await getPosts({ limit: 30 });
  const items = posts.map((post) => {
    const url = `${SITE_URL}/${post.country}/${post.slug}`;
    return `<item>
<title>${escapeXml(post.title)}</title>
<link>${escapeXml(url)}</link>
<guid isPermaLink="true">${escapeXml(url)}</guid>
<pubDate>${new Date(post.created_at).toUTCString()}</pubDate>
<category>${escapeXml(CATEGORIES[post.category]?.label || "News")}</category>
<description>${escapeXml(post.summary)}</description>
</item>`;
  });

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${SITE_NAME}</title>
<link>${SITE_URL}</link>
<description>Banking updates, data breaches, consumer settlements and cyber risk.</description>
<language>en-us</language>
<atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>
${items.join("\n")}
</channel>
</rss>`,
    {
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600",
      },
    }
  );
}
