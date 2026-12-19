"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, ArrowUpRight } from "lucide-react";
import CopyButton from "./CopyButton";

export default function SwiftQuickLookup({ popular = [], country }) {
  const [query, setQuery] = useState("");

  const [results, setResults] = useState({ q: "", items: [] });
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q });
        if (country) params.set("country", country);
        const res = await fetch(`/api/swift-search?${params}`, {
          signal: controller.signal,
        });
        if (res.ok) setResults({ q, items: await res.json() });
      } catch {
        // Aborted by the next keystroke, or offline: keep the current list
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, country]);

  const isSearching = q.length >= 2;
  const isLoading = isSearching && results.q !== q;
  const filtered = isSearching ? results.items : popular;

  return (
    <div className="bg-white border border-gray-200 rounded-sm p-5">
      <div className="flex items-center justify-between mb-1">
        <h3 className="font-serif text-lg font-bold text-gray-900">
          SWIFT / BIC Lookup
        </h3>
        <Link
          href="/swift"
          className="text-xs font-medium text-slate-700 hover:text-slate-950 inline-flex items-center gap-0.5"
        >
          Full Directory <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>
      <p className="text-xs text-gray-500 mb-3">
        Find the wire code for a bank.
      </p>

      <div className="relative mb-3">
        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          aria-label="Search bank or SWIFT code"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search bank or SWIFT (e.g. Chase, HSBC)..."
          className="w-full border border-gray-300 rounded-sm pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-slate-900"
        />
      </div>

      <div className="divide-y divide-gray-100">
        {isLoading && filtered.length === 0 ? (
          <p className="text-xs text-gray-500 py-3">Searching...</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-gray-500 py-3">No matching bank found.</p>
        ) : (
          filtered.map((item) => (
            <div
              key={item.slug}
              className="py-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <Link
                  href={`/swift/${item.slug}`}
                  className="text-xs font-semibold text-gray-900 hover:underline block truncate"
                >
                  {item.bank_name}
                </Link>
                <span className="text-[11px] font-mono text-gray-500 uppercase">
                  {item.country} • {item.swift_code}
                </span>
              </div>
              <CopyButton text={item.swift_code} label="Copy" />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
