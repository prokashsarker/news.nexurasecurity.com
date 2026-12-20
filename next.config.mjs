/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server for cPanel; see scripts/deploy-cpanel.mjs.
  output: "standalone",
  outputFileTracingRoot: import.meta.dirname,
  // Link-preview and on-demand readers, which need the title and share image in
  // <head> on the first request. This replaces the built-in list, so it repeats
  // it and adds Telegram, Pinterest and the AI assistants that open shared links.
  // Every match skips the page cache, so leave out bulk crawlers: Googlebot runs
  // JavaScript, and the others find the same tags further down the HTML.
  htmlLimitedBots:
    /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|DuckAssistBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|TelegramBot|Pinterest|ChatGPT-User|Perplexity-User|Claude-User/i,
  // Pages of single SWIFT codes stay out of search until AdSense approves the site.
  // /swift and /swift/country/... are not matched.
  async headers() {
    return [
      {
        source: "/swift/:slug",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
