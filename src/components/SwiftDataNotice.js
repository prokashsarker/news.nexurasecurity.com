import { cacheLife } from "next/cache";

// Month of the BIC/LEI mapping table GLEIF currently serves
async function getMappingMonth() {
  "use cache";
  cacheLife("days");

  let uploadedAt = "2026-11-27T00:00:00Z";
  try {
    const res = await fetch("https://mapping.gleif.org/api/v2/bic-lei/latest", {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) uploadedAt = (await res.json()).data.attributes.uploadedAt;
  } catch {
    // Keep the last known version
  }
  return new Date(uploadedAt).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// The licence of the mapping table requires this wording wherever its data is
// shown, so do not reword it
export default async function SwiftDataNotice() {
  const month = await getMappingMonth();
  return (
    <aside
      aria-label="Data source"
      className="mt-10 border-t border-gray-300 pt-4 text-xs leading-relaxed text-gray-600 space-y-2"
    >
      <p>
        Some entries on this page use the BIC/LEI Mapping Table and GLEIF legal
        entity records.
      </p>
      <p>SWIFT © and database rights {month}. All rights reserved.</p>
      <p>
        This Mapping Table has been developed by SWIFT. Any use of the Mapping
        Table, in whole or in part, is subject to the BIC/LEI Mapping Table
        License Agreement as published with the Mapping Table available on{" "}
        <a
          href="https://www.gleif.org/en/lei-data/lei-mapping/download-bic-to-lei-relationship-files"
          className="underline"
          rel="noopener"
        >
          GLEIF&apos;s website
        </a>
        .
      </p>
      <p>
        The Mapping Table is updated monthly. For the latest BIC information and
        updates, always refer to{" "}
        <a href="https://www.swift.com/bic" className="underline" rel="noopener">
          www.swift.com/bic
        </a>
        .
      </p>
    </aside>
  );
}
