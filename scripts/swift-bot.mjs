/**
 * Daily SWIFT bot. Adds up to 25 banks per UTC day, taken straight from GLEIF
 * records that carry a BIC mapped by SWIFT. One record supplies the code, the
 * official name and the address, so the three always belong together.
 *
 * Countries are worked through in the order of COUNTRIES: the next one starts
 * only when no new bank is left in the one before it.
 *
 * Codes never come from an AI model, because a model can invent codes that
 * look real.
 *
 *   node --env-file=.env.local scripts/swift-bot.mjs --dry-run
 *   ... --dry-run --countries=BD,JP   (preview other countries)
 *   ... --limit=500                   (one-off batch instead of the daily cap)
 */
import { createClient } from "@supabase/supabase-js";
import slugify from "slugify";
import { isPassiveBic, isValidBic } from "../src/lib/swift.js";
import { toVerifiedRow } from "../src/lib/swift-verified.js";
import {
  fetchPage,
  headOfficeCode,
  pickAddress,
  pickName,
  tidyCase,
} from "./gleif.mjs";

// Uses no AI quota: GLEIF is free and only limits requests per minute. Kept
// moderate so the site does not publish a flood of similar pages at once.
const MAX_PER_DAY = 25;

// Highest-value audiences first. Iran, North Korea, Syria and Cuba are left
// out because banks there are largely cut off from ordinary wires.
const COUNTRIES = (
  "US GB CA AU " +
  "DE CH NZ IE SG AE NL SE NO DK FR AT BE FI LU HK JP ES IT IL SA QA KW KR " +
  "PT GR CY MT PL CZ SK HU RO BG HR SI EE LV LT IS LI MC SM AD GI JE GG IM " +
  "IN MY TH ID PH VN TW CN MO BN BH OM JO LB TR EG ZA MA TN DZ " +
  "MX BR AR CL CO PE UY PY BO EC VE CR PA GT HN NI SV DO JM TT BB BS BM KY " +
  "VG AG AI AW BZ CW DM GD GY HT KN LC MS SR SX TC VC PR GU VI " +
  "BD PK LK NP BT MV MM KH LA MN KZ UZ KG TJ TM AZ AM GE UA MD BY RU RS BA " +
  "ME MK AL XK IQ YE AF PS LY SD SS " +
  "NG KE GH TZ UG RW ET ZM ZW BW NA MZ AO MU SC MG MW LS SZ CM CI SN ML BF " +
  "BJ TG NE GN GW GM SL LR CV ST GA CG CD CF TD GQ BI DJ ER SO KM MR " +
  "FJ PG WS TO VU SB KI NR TV CK FM MH PW NC PF AS MP"
).split(" ");

// What banks call themselves in their registered names. "bank" is always tried.
const SEARCH_WORDS = {
  US: ["national association", "trust company", "credit union"],
  GB: ["building society"],
  CA: ["credit union", "banque", "caisse"],
  AU: ["banking", "building society"],
  DE: ["sparkasse", "volksbank", "raiffeisenbank", "landesbank"],
  AT: ["sparkasse", "volksbank", "raiffeisenbank"],
  CH: ["kantonalbank", "banque", "banca"],
  SE: ["sparbank"],
  NO: ["sparebank"],
  DK: ["sparekasse"],
  IT: ["banca", "banco", "cassa"],
  ES: ["banco", "caja", "caixa"],
  PT: ["banco", "caixa"],
  ...Object.fromEntries(
    "FR BE LU MC MA TN DZ LB CM CI SN ML BF BJ TG NE GN GA CG CD CF TD BI DJ KM MR MG HT NC PF"
      .split(" ")
      .map((c) => [c, ["banque"]])
  ),
  ...Object.fromEntries(
    "MX BR AR CL CO PE UY PY BO EC VE CR PA GT HN NI SV DO AO MZ CV ST PH"
      .split(" ")
      .map((c) => [c, ["banco"]])
  ),
  RO: ["banca"],
  HR: ["banka"],
  CZ: ["banka", "sporitelna"],
  SK: ["banka", "sporitelna"],
  SI: ["banka"],
  RS: ["banka"],
  BA: ["banka"],
  ME: ["banka"],
  MK: ["banka"],
  AL: ["banka"],
  TR: ["bankasi"],
  LT: ["bankas"],
  LV: ["banka"],
  EE: ["pank"],
  FI: ["pankki"],
};

const BANK_WORD =
  /bank|banc|banq|caisse|caja|caixa|cassa|sparkasse|sparekasse|credit union|building society|trust company|national association|sporitelna|pank|銀行|银行|은행|بنك|مصرف/i;

// Entities that carry "bank" in their name without being one, or are closing
const NOT_A_BANK =
  /\bi\.\s?l\.|\b(liquidation|bank holding|rotary|pension|fund|funds|fonds|leasing|insurance|versicherung|foundation|stiftung|food bank|blood bank|securities|capital management)\b/i;

const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// --- Duplicates -------------------------------------------------------------

const LEGAL_WORDS = new Set(
  "the of and na national association plc ltd limited inc incorporated llc corp corporation co company ag sa nv bv se spa ab as asa oyj gmbh eg kg aktiengesellschaft fsb ssb federal savings".split(
    " "
  )
);

// "Dollar Bank, Federal Savings Bank" and "DOLLAR BANK, F.S.B." compare equal
function nameKey(name, country) {
  const words = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f.']/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !LEGAL_WORDS.has(w));
  return `${country}:${[...new Set(words)].sort().join(" ")}`;
}

// Supabase returns at most 1000 rows per request, so this reads page by page
async function loadDirectory() {
  const codes = new Set();
  const names = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("swift_codes")
      .select("swift_code, bank_name, country, created_at")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Could not read the directory: ${error.message}`);
    for (const row of data) {
      codes.add(headOfficeCode(row.swift_code));
      // A bank listed only under an unusable code may still get its real one
      const shown = toVerifiedRow(row);
      if (shown && !isPassiveBic(row.swift_code)) {
        names.add(nameKey(shown.bank_name, row.country));
      }
    }
    if (data.length < 1000) return { codes, names };
  }
}

// --- GLEIF ------------------------------------------------------------------

async function* bankRecords(iso) {
  const seen = new Set();
  for (const word of ["bank", ...(SEARCH_WORDS[iso] || [])]) {
    for (let page = 1, last = 1; page <= last; page++) {
      const json = await fetchPage({
        "filter[entity.names]": word,
        "filter[entity.legalAddress.country]": iso,
        "filter[entity.status]": "ACTIVE",
        "page[size]": "100",
        "page[number]": String(page),
      });
      last = json.meta.pagination.lastPage;
      for (const record of json.data) {
        if (seen.has(record.id) || !record.attributes.bic?.length) continue;
        seen.add(record.id);
        yield record.attributes;
      }
    }
  }
}

// --- Directory rows ---------------------------------------------------------

// Turns a GLEIF record into a directory row, or explains why it cannot be one
function toRow({ bic, entity }, iso, directory) {
  const country = iso === "GB" ? "uk" : iso.toLowerCase();
  const codes = bic
    .filter((code) => code.endsWith("XXX"))
    .map(headOfficeCode)
    .filter((code) => isValidBic(code, country) && !isPassiveBic(code));
  if (codes.length === 0 || codes.some((code) => directory.codes.has(code))) return {};

  const legalName = pickName(entity);
  if (!legalName || NOT_A_BANK.test(legalName)) return {};
  // The search also matches former names, so a bank may since have become
  // something else
  const currentNames = [entity.legalName, ...(entity.otherNames || [])].filter(
    (n) => n.type !== "PREVIOUS_LEGAL_NAME"
  );
  if (!currentNames.some((n) => BANK_WORD.test(n.name))) return {};
  // Nothing in the record says which of several codes customers should use
  if (codes.length > 1) return { skip: `${legalName}: several codes ${codes.join(", ")}` };

  const [swift_code] = codes;
  const bank_name = tidyCase(legalName, swift_code);
  const key = nameKey(bank_name, country);
  if (directory.names.has(key)) return { skip: `${bank_name}: already listed` };

  const place = pickAddress(entity, iso);
  if (!place) return { skip: `${bank_name}: no usable local address` };

  const namePart =
    slugify(bank_name, { lower: true, strict: true }).slice(0, 45).replace(/-+$/, "") ||
    "bank";
  return {
    key,
    row: {
      bank_name,
      swift_code,
      country,
      ...place,
      slug: `${namePart}-${country}-${swift_code.toLowerCase()}`,
      guide_html: null, // Rendered by /swift/[slug]
    },
  };
}

// --- Run --------------------------------------------------------------------

async function countAddedToday() {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { count, error } = await supabase
    .from("swift_codes")
    .select("id", { count: "exact", head: true })
    .gte("created_at", startOfDay.toISOString());
  if (error) throw new Error(`Could not count today's codes: ${error.message}`);
  return count;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const only = process.argv.find((a) => a.startsWith("--countries="));
  const countries = only ? only.split("=")[1].toUpperCase().split(",") : COUNTRIES;

  const limit = process.argv.find((a) => a.startsWith("--limit="));
  let remaining = limit
    ? Number(limit.split("=")[1])
    : MAX_PER_DAY - (dryRun ? 0 : await countAddedToday());
  if (!(remaining > 0)) {
    console.log("Daily limit reached. Nothing to do.");
    return;
  }

  const directory = await loadDirectory();
  let added = 0;
  for (const iso of countries) {
    for await (const record of bankRecords(iso)) {
      const { key, row, skip } = toRow(record, iso, directory);
      if (skip) console.log(`  Skipped ${skip}`);
      if (!row) continue;

      if (!dryRun) {
        const { error } = await supabase.from("swift_codes").insert(row);
        if (error) throw new Error(`${row.swift_code}: ${error.message}`);
      }
      directory.codes.add(row.swift_code);
      directory.names.add(key);
      added++;
      remaining--;
      console.log(`${iso} ${row.swift_code} ${row.bank_name} | ${row.address}`);
      if (remaining === 0) break;
    }
    if (remaining === 0) break;
    console.log(`${iso}: no new banks left`);
  }
  console.log(`${dryRun ? "Would add" : "Added"} ${added} banks.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
