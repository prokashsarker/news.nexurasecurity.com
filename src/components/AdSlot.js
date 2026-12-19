"use client";

import { useEffect, useRef, useState } from "react";

// AdSense rejects fluid (in-article) units narrower than 250px.
const MIN_FLUID_WIDTH = 250;

export default function AdSlot({
  label = "Advertisement",
  slot = "9317963993",
  format = "auto",
  layout,
  className = "",
}) {
  const containerRef = useRef(null);
  const pushed = useRef(false);
  const [ready, setReady] = useState(false);
  const minWidth = format === "fluid" ? MIN_FLUID_WIDTH : 1;

  // Only mount the <ins> once its container is visible and wide enough.
  // push() fills the first unprocessed <ins> on the page, so one that cannot
  // be filled would also use up the request of the next slot.
  useEffect(() => {
    if (ready) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width >= minWidth) setReady(true);
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [ready, minWidth]);

  useEffect(() => {
    if (!ready || pushed.current) return;
    pushed.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) {
      console.warn(`Ad slot ${slot} failed to load:`, error);
    }
  }, [ready, slot]);

  // No horizontal padding or overflow clipping here: on phones AdSense widens
  // responsive units to the full screen, past the edges of this container.
  return (
    <aside
      aria-label={label}
      className={`ad-slot border-y border-gray-200 bg-white py-3 text-center ${className}`}
    >
      <p className="text-[10px] font-mono uppercase tracking-widest text-gray-600 mb-2">
        {label}
      </p>
      <div ref={containerRef} className="min-h-[90px]">
        {ready && (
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
            {...(format === "auto"
              ? { "data-full-width-responsive": "true" }
              : {})}
          />
        )}
      </div>
    </aside>
  );
}
