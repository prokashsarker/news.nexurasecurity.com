"use client";

import { useEffect, useRef } from "react";

export default function AdSlot({
  label = "Advertisement",
  slot = "9317963993",
  format = "auto",
  layout,
  className = "",
}) {
  const pushed = useRef(false);

  useEffect(() => {
    if (pushed.current) return;
    pushed.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ignore AdSense push errors (e.g., ad blockers)
    }
  }, []);

  return (
    <aside
      aria-label={label}
      className={`border border-gray-200 bg-white rounded-sm p-4 text-center ${className}`}
    >
      <p className="text-[10px] font-mono uppercase tracking-widest text-gray-600 mb-2">
        {label}
      </p>
      <div className="min-h-[90px] overflow-hidden">
        <ins
          className="adsbygoogle"
          style={
            layout === "in-article"
              ? { display: "block", textAlign: "center" }
              : { display: "block" }
          }
          data-ad-client="ca-pub-8081953118731070"
          data-ad-slot={slot}
          data-ad-format={format}
          {...(layout ? { "data-ad-layout": layout } : {})}
          {...(layout !== "in-article"
            ? { "data-full-width-responsive": "true" }
            : {})}
        />
      </div>
    </aside>
  );
}
