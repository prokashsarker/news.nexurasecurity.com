/**
 * Checks every stored SWIFT code against GLEIF and writes the ones that still
 * match, with their official address, to src/lib/swift-verified.json. The site
 * shows only those (plus codes the daily bot confirmed since). Nothing in the
 * database is changed.
 *
 *   node --env-file=.env.local scripts/swift-recheck.mjs [--report]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { isValidBic } from "../src/lib/swift.js";
import { fetchPage, headOfficeCode, pickAddress, pickName, tidyCase } from "./gleif.mjs";

const FILE = new URL("../src/lib/swift-verified.json", import.meta.url);
const BATCH = 50;

const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const bic11 = (code) => (code.length === 8 ? `${code}XXX` : code);

async function loadRows() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("swift_codes")
      .select("bank_name, swift_code, country")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Could not read the directory: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function loadEntities(codes) {
  const entities = new Map();
  for (let i = 0; i < codes.length; i += BATCH) {
    const batch = codes.slice(i, i + BATCH).join(",");
    for (let page = 1, last = 1; page <= last; page++) {
      const json = await fetchPage({
        "filter[bic]": batch,
        "page[size]": "200",
        "page[number]": String(page),
      });
      last = json.meta.pagination.lastPage;
      for (const { attributes } of json.data) {
        if (attributes.entity.status !== "ACTIVE") continue;
        for (const code of attributes.bic || []) entities.set(code, attributes.entity);
      }
    }
  }
  return entities;
}

// Words too common to show that two names mean the same institution
const COMMON_WORDS = new Set(
  (
    "bank banks banking banque banco banca bankas of the and de du des la le et und for in at " +
    "plc ltd limited inc incorporated llc lp llp corp corporation co company ag sa nv bv se spa ab " +
    "gmbh eg kg pty pte pjsc psc public joint stock group holding holdings branch trading as " +
    "national international global financial finance services service capital management asset assets " +
    "investment investments securities trust fund funds partners markets private wealth credit " +
    "society building union federal savings association first new " +
    "london paris york america american united kingdom states uk usa us canada canadian australia " +
    "australian france french germany deutschland nederland netherlands switzerland suisse schweiz " +
    "singapore india japan hong kong sweden dubai uae emirates europe european"
  ).split(" ")
);

function words(name) {
  return (name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f.']/g, "")
    .replace(/ß/g, "ss")
    .replace(/ø/gi, "o")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

// Same bank, but under a name that shares no distinctive word with GLEIF's
const SAME_BANK = new Set(
  (
    "ANZBAU3M ASAVUS77 BKIDAEAD BNDCCAMM BOFACATT BOFASG2X BOFASG3X BOFAUS3N ESSESESS HLBBSGSG " +
    "HSBCHKHH HSBCSGSG ICBKNL2A ICBKSGSG KFWIDEFF NATASGSG NRAKAEAK OCBCSGSG"
  ).split(" ")
);

// A code can have moved to another institution, so the holder must match too
function matchesName(bankName, names) {
  const official = names.map((n) => words(n?.name));
  const listed = words(bankName);
  if (official.some((o) => o.join("") === listed.join(""))) return true;

  const distinctive = listed.filter((w) => w.length > 1 && !COMMON_WORDS.has(w));
  return official.some((o) => {
    const joined = o.join("");
    return distinctive.some((w) => o.includes(w) || (w.length >= 5 && joined.includes(w)));
  });
}

async function main() {
  const checkedAt = new Date().toISOString();
  const rows = (await loadRows()).filter((r) => isValidBic(r.swift_code, r.country));
  const entities = await loadEntities([...new Set(rows.map((r) => bic11(r.swift_code)))]);

  const codes = {};
  const renamed = [];
  const formerNames = [];
  for (const row of rows) {
    const entity = entities.get(bic11(row.swift_code));
    if (!entity) continue;
    const others = [...(entity.otherNames || []), ...(entity.transliteratedOtherNames || [])];
    const isFormer = (n) => n.type === "PREVIOUS_LEGAL_NAME";
    const current = [entity.legalName, ...others.filter((n) => !isFormer(n))];
    const isCurrent = SAME_BANK.has(row.swift_code) || matchesName(row.bank_name, current);
    if (!isCurrent && !matchesName(row.bank_name, others.filter(isFormer))) {
      renamed.push(`${row.swift_code} ${row.bank_name} => ${[entity.legalName, ...(entity.otherNames || [])].map((n) => n.name).join(" / ")}`);
      continue;
    }
    // "ABCDGB2LXXX" is the same office as "ABCDGB2L"
    const twin = headOfficeCode(row.swift_code);
    if (codes[twin] || codes[`${twin}XXX`]) continue;
    const iso = row.country === "uk" ? "GB" : row.country.toUpperCase();
    const place = pickAddress(entity, iso) || {};
    // A branch code keeps its own city; only the address is the head office's
    if (bic11(row.swift_code).slice(8) !== "XXX") delete place.city;
    if (!isCurrent) {
      place.bank_name = tidyCase(pickName(entity) || row.bank_name, row.swift_code);
      formerNames.push(`${row.swift_code} ${row.bank_name} => ${place.bank_name}`);
    }
    codes[row.swift_code] = place;
  }

  const total = Object.keys(codes).length;
  console.log(`Checked ${rows.length}, verified ${total}, other holder ${renamed.length}.`);
  if (process.argv.includes("--report")) {
    console.log(["", "Other holder:", ...renamed, "", "Now under a new name:", ...formerNames].join("\n"));
  }

  // A sudden drop means GLEIF had a problem, not that hundreds of codes died
  let previous = 0;
  try {
    previous = Object.keys(JSON.parse(readFileSync(FILE, "utf8")).codes).length;
  } catch {
    // First run
  }
  if (total === 0 || total < previous * 0.8) {
    throw new Error(`Only ${total} verified, was ${previous}. List not changed.`);
  }
  writeFileSync(FILE, `${JSON.stringify({ checkedAt, codes }, null, 1)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
