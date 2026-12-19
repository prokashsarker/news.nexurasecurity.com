import { getPostOgImageUrl } from "./seed-data";

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://news.nexurasecurity.com";
export const SITE_NAME = "Nexura Dispatch";

// Search results cut descriptions at about 160 characters
export function shortenDescription(text, max = 160) {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/[\s,;:–—-]+\S*$/, "")}…`;
}

// Title, description, canonical and share preview of one page. `cover` takes
// the fields getPostOgImageUrl reads from a post.
export function buildMetadata({ title, description, path, cover, article }) {
  const summary = shortenDescription(description);
  const image = {
    url: `${SITE_URL}${getPostOgImageUrl(cover)}`,
    width: 1200,
    height: 675,
    type: "image/png",
    alt: title,
  };
  return {
    // The site name is added only where it fits in a search result
    title: title.length > 45 ? { absolute: title } : title,
    description: summary,
    alternates: {
      canonical: path,
      types: { "application/rss+xml": "/feed.xml" },
    },
    openGraph: {
      title,
      description: summary,
      url: path,
      siteName: SITE_NAME,
      locale: "en_US",
      images: [image],
      ...(article ? { type: "article", ...article } : { type: "website" }),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: summary,
      images: [image],
    },
  };
}

export function escapeXml(text) {
  return (text || "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
