// Reading bank records from GLEIF, shared by swift-bot.mjs and swift-recheck.mjs

const GLEIF_URL = "https://api.gleif.org/api/v1/lei-records";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// "ABCDGB2L" and "ABCDGB2LXXX" are the same office
export function headOfficeCode(code) {
  return (code || "").trim().toUpperCase().replace(/^(.{8})XXX$/, "$1");
}

export async function fetchPage(params) {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt++) {
    if (attempt > 0) await sleep(Math.min(attempt * 10000, 60000));
    try {
      const res = await fetch(`${GLEIF_URL}?${new URLSearchParams(params)}`, {
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw new Error(`GLEIF returned ${res.status}`);
      const json = await res.json();
      await sleep(1100); // GLEIF allows 60 requests a minute
      return json;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export const isLatin = (text) =>
  Boolean(text) && !/[^\p{Script=Latin}\p{M}\p{N}\p{P}\p{S}\s]/u.test(text);

const SMALL_WORDS = new Set(
  "of and the for de la le les du des di da do dos y e et und der den am an in van von".split(" ")
);
const KEEP_UPPER = new Set(
  "AG SA NV BV PLC LLC AB USA UK UAE HSBC ANZ NAB UBS ING BNP BBVA DBS OCBC UOB ICBC SBI HDFC ICICI CIBC CIMB UCO KEB SPA BN NE NW SW SE II III IV PO".split(
    " "
  )
);

// Registers often store text in capitals. Mixed-case text is left as it is.
export function tidyCase(text, code = "") {
  const clean = text
    .replace(/\s+/g, " ")
    .replace(/ ,/g, ",")
    .replace(/,(?=\p{L})/gu, ", ")
    .replace(/[,\s]+$/, "")
    .trim();
  if (clean !== clean.toUpperCase() && clean !== clean.toLowerCase()) return clean;
  return clean
    .split(/([\s\-/(]+)/)
    .map((part, i) => {
      const bare = part.replace(/[^\p{L}]/gu, "");
      const upper = bare.toUpperCase();
      if (!bare) return part;
      if (upper === "GMBH") return part.replace(/gmbh/i, "GmbH");
      const isAcronym =
        KEEP_UPPER.has(upper) ||
        /^(\p{L}\.){2,}$/u.test(part) ||
        (bare.length === 3 && code.startsWith(upper)) ||
        (bare.length >= 3 && bare.length <= 5 && !/[AEIOUY\u00C0-\u024F]/.test(upper) &&
          !/^(ST|STR|RD|BLVD|PKWY|HWY|SQ|LTD|FL|DR|CTR|MT)$/.test(upper));
      if (isAcronym) return part.toUpperCase();
      const lower = part.toLowerCase();
      if (i > 0 && SMALL_WORDS.has(lower)) return lower;
      if (/^\d+(st|nd|rd|th),?$/.test(lower)) return lower;
      return lower.replace(/\p{L}/u, (c) => c.toUpperCase());
    })
    .join("");
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const STATE_COUNTRIES = new Set(["US", "CA", "AU"]);

// Street address in the bank's own country, or null when GLEIF has none that
// English readers can use
export function pickAddress(entity, iso) {
  const address = [
    entity.headquartersAddress,
    entity.legalAddress,
    ...(entity.otherAddresses || []),
  ].find(
    (a) =>
      a?.country === iso &&
      a.city &&
      a.addressLines?.some(Boolean) &&
      isLatin([...a.addressLines, a.city].join(" "))
  );
  if (!address) return null;

  const state = STATE_COUNTRIES.has(iso) ? address.region?.split("-")[1] : null;
  const city = tidyCase(address.city);
  const lines = [...new Set(address.addressLines.filter(Boolean).map((l) => tidyCase(l)))];
  const place = [[city, state].filter(Boolean).join(", "), address.postalCode]
    .filter(Boolean)
    .join(" ");
  return {
    city: state ? `${city}, ${state}` : city,
    address: [...lines, place, regionNames.of(iso)].join(", "),
  };
}

export function pickName(entity) {
  return [
    entity.legalName,
    ...(entity.otherNames || []),
    ...(entity.transliteratedOtherNames || []),
  ].find((n) => isLatin(n?.name))?.name;
}
