import { readFileSync } from "node:fs";
import path from "node:path";
import { SEED_POSTS, SEED_SWIFT_CODES } from "./seed-data";

// The database accepts connections only on the hosting, so "npm run deploy" builds the pages from a
// copy of it, data/posts.jsonl and data/swift_codes.jsonl. Without a copy, sample rows are shown.
function read(table, samples) {
  try {
    return readFileSync(path.join(process.cwd(), "data", `${table}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code !== "ENOENT" || process.env.DATA_SNAPSHOT === "required") throw error;
    return samples;
  }
}

const tables = {};

export const snapshotPosts = () => (tables.posts ??= read("posts", SEED_POSTS));
export const snapshotSwiftCodes = () => (tables.swift ??= read("swift_codes", SEED_SWIFT_CODES));
