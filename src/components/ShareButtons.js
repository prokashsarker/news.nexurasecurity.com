import CopyButton from "./CopyButton";

// Plain links: no third-party scripts, so nothing tracks readers or slows the page
export default function ShareButtons({ url, title }) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const links = [
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ["WhatsApp", `https://wa.me/?text=${t}%20${u}`],
    ["X", `https://x.com/intent/post?text=${t}&url=${u}`],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
    ["Telegram", `https://t.me/share/url?url=${u}&text=${t}`],
    ["Email", `mailto:?subject=${t}&body=${u}`],
  ];

  return (
    <div
      role="group"
      aria-label="Share this article"
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-xs font-medium text-gray-600 mr-1">Share</span>
      {links.map(([name, href]) => (
        <a
          key={name}
          href={href}
          target="_blank"
          rel="nofollow noopener noreferrer"
          aria-label={`Share by ${name}`}
          className="px-2.5 py-1 text-xs font-medium border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 rounded-sm transition-colors"
        >
          {name}
        </a>
      ))}
      <CopyButton text={url} label="Copy link" />
    </div>
  );
}
