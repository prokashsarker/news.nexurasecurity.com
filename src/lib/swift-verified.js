import { readFileSync } from "node:fs";
import bundled from "./swift-verified.json" with { type: "json" };

// The monthly recheck on the hosting writes a newer list than the one in the build
function readNewest() {
  const file = process.env.SWIFT_VERIFIED_FILE;
  if (!file) return bundled;
  try {
    const list = JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8"));
    return list.checkedAt > bundled.checkedAt ? list : bundled;
  } catch {
    return bundled; // No recheck has run yet
  }
}

export const verified = readNewest();

// Widely used codes that GLEIF does not list, read on the bank's own website.
// Add a code here only together with the page that shows it.
const CONFIRMED_BY_BANK = {
  WFBIUS6S: {
    source: "https://www.wellsfargo.com/help/online-banking/wires-faqs/",
    city: "San Francisco, CA",
    address: "333 Market Street, San Francisco, CA 94105, United States",
  },
  TDOMCATTTOR: {
    source:
      "https://td.intelliresponse.com/cbaw/index.jsp?requestType=NormalRequest&id=8654&question=What+is+TD%27s+Swift+Code",
  },
  SGBLAU2S: {
    source: "https://www.stgeorge.com.au/personal/international-payments",
  },
  SOGEFRPP: { source: "https://professionnels.sg.fr/securite/lexique" },
  KNABNL2H: {
    source:
      "https://www.knab.nl/contact/veelgestelde-vragen/content/wat-is-de-bic-van-knab",
  },
};
const BANK_PAGES_READ_ON = "2026-12-19T00:00:00Z";

// What backs a stored code, or null when nothing does. swift-recheck.mjs
// rewrites the list every month; swift-bot.mjs confirms a code before adding
// it, so rows newer than the list count as verified too.
function getVerification(row) {
  const listed = verified.codes[row.swift_code];
  if (listed) return { ...listed, verified_at: verified.checkedAt };
  const byBank = CONFIRMED_BY_BANK[row.swift_code];
  if (byBank) {
    const { source, ...place } = byBank;
    return { ...place, verified_at: BANK_PAGES_READ_ON, source_url: source };
  }
  if (row.created_at > verified.checkedAt) {
    return { address: row.address, verified_at: row.created_at };
  }
  return null;
}

// The row as the site shows it: official address or none, and no unchecked
// details. Returns null for a code that must not be shown.
export function toVerifiedRow(row) {
  const verification = getVerification(row);
  if (!verification) return null;
  // Sample sort codes and BSBs could be mistaken for the reader's own
  const isSample = /example|prefix|sort code/i.test(row.routing_number || "");
  return {
    ...row,
    address: null,
    routing_number: isSample ? null : row.routing_number,
    ...verification,
  };
}
