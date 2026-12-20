// Builds the site and uploads it to cPanel over FTPS: npm run deploy
// The FTP login (FTP_USER, FTP_PASSWORD) is read from .env.deploy here or in ../nexura-security-web,
// because both sites use the same FTP account. --build-only stops before the upload.
//
// The pages are built from a copy of the database that the server writes every hour (deploy/db.sh in
// nexura-security-web), because the database itself is reachable only on the server.
//
// npm run deploy:bot-keys uploads the key the article bot needs, from .env.local to bot.env. That file
// is outside the web root. Run it once, and again whenever the key changes.
import { execFileSync, execSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const FTP_HOST = "ultra.whitecyber.net"; // The name on the server's certificate.
const REMOTE = "news"; // Inside nexurasecurity-app, the FTP account's folder.
const DOMAIN = "news.nexurasecurity.com";
const BOT_KEYS = ["GEMINI_API_KEY"];
const root = path.resolve(import.meta.dirname, "..");
const work = path.join(root, ".next", "deploy");
const pkg = path.join(work, "package");
const release = `l${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`;
const archive = path.join(work, `${release}.tgz`);

function fail(message) {
  console.error(`\nDeploy stopped: ${message}`);
  process.exit(1);
}

function readEnv(file) {
  return Object.fromEntries(
    readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)
      .map((line) => line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/)).filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]),
  );
}

function readLogin() {
  const file = [root, path.join(root, "..", "nexura-security-web")].map((dir) => path.join(dir, ".env.deploy")).find(existsSync);
  const { FTP_USER, FTP_PASSWORD } = file ? readEnv(file) : {};
  if (!FTP_USER || !FTP_PASSWORD) fail("set FTP_USER and FTP_PASSWORD in .env.deploy.");
  return `${FTP_USER}:${FTP_PASSWORD}`;
}

const quote = (value) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function ftp(login, target, options = []) {
  // The login goes through stdin, so that it never shows up in the process list.
  const config = [`user = ${quote(login)}`, `url = ${quote(`ftp://${FTP_HOST}/${REMOTE}/${target}`)}`,
    "ssl-reqd", "silent", "show-error", "connect-timeout = 30", ...options].join("\n");
  return spawnSync("curl", ["-K", "-"], { input: config, encoding: "utf8" });
}

function upload(login, file, target, after = []) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = ftp(login, target, [`upload-file = ${quote(file)}`, "ftp-create-dirs", "speed-limit = 1000", "speed-time = 60"]);
    // The server can answer a complete large upload with an error (451), so compare the sizes.
    const size = Number(ftp(login, target, ["head"]).stdout?.match(/Content-Length: (\d+)/i)?.[1]);
    if (size === statSync(file).size) {
      const done = after.length === 0 ? result : ftp(login, "", ["list-only", ...after.map((command) => `quote = ${quote(command)}`)]);
      if (after.length === 0 || done.status === 0) return;
      fail(`could not finish ${target}: ${done.stderr.trim()}`);
    }
    console.log(`Upload of ${target}, attempt ${attempt}: ${(result.error?.message ?? result.stderr).trim() || "incomplete"}`);
  }
  fail(`could not upload ${target}.`);
}

if (process.argv.includes("--bot-keys")) {
  const env = readEnv(path.join(root, ".env.local"));
  const missing = BOT_KEYS.filter((key) => !env[key]);
  if (missing.length > 0) fail(`missing in .env.local: ${missing.join(", ")}`);
  const login = readLogin();
  mkdirSync(work, { recursive: true });
  const file = path.join(work, "bot.env");
  try {
    writeFileSync(file, BOT_KEYS.map((key) => `${key}=${env[key]}\n`).join(""), { mode: 0o600 });
    upload(login, file, "bot.env", [`SITE CHMOD 600 /${REMOTE}/bot.env`]);
  } finally {
    rmSync(file, { force: true });
  }
  console.log(`Done: ${BOT_KEYS.join(", ")} are on the server for the bots.`);
  process.exit(0);
}

const buildOnly = process.argv.includes("--build-only");
const login = buildOnly ? null : readLogin();

if (login) {
  const data = path.join(root, "data");
  mkdirSync(data, { recursive: true });
  for (const name of ["posts.jsonl", "swift_codes.jsonl"]) {
    const file = path.join(data, name);
    const result = ftp(login, `../snapshot/${name}`, ["path-as-is", `output = ${quote(`${file}.new`)}`]);
    if (result.status !== 0) fail(`could not download ${name}: ${result.stderr.trim()}`);
    renameSync(`${file}.new`, file);
  }
}

execSync("npm run build", { cwd: root, stdio: "inherit", env: { ...process.env, DATA_SNAPSHOT: "required" } });
rmSync(work, { recursive: true, force: true });
// Links are copied as real folders, because Windows may not create links.
cpSync(path.join(root, ".next", "standalone"), pkg, { recursive: true, dereference: true });
for (const name of readdirSync(pkg)) if (name.startsWith(".env")) rmSync(path.join(pkg, name));
for (const folder of ["public", ".next/static"]) {
  rmSync(path.join(pkg, folder), { recursive: true, force: true });
  cpSync(path.join(root, folder), path.join(pkg, folder), { recursive: true });
}

// The build traced this computer's image library; the server needs the Linux one.
const version = (name) => JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")).version;
const linux = path.join(work, "linux");
mkdirSync(linux);
writeFileSync(path.join(linux, "package.json"), "{}");
execSync(`npm install sharp@${version("sharp")} --os=linux --cpu=x64 --libc=glibc --no-audit --no-fund --ignore-scripts`, { cwd: linux, stdio: "ignore" });
const images = path.join(pkg, "node_modules", "@img");
for (const name of existsSync(images) ? readdirSync(images) : []) {
  if (/^sharp-/.test(name)) rmSync(path.join(images, name), { recursive: true, force: true });
}
cpSync(path.join(linux, "node_modules", "@img"), images, { recursive: true });

// The bots, with only the packages they use. Cron runs them from nexurasecurity-app/news/bot.
const bot = path.join(pkg, "bot");
const used = ["@google/generative-ai", "postgres", "rss-parser", "slugify"];
mkdirSync(path.join(bot, "src", "lib"), { recursive: true });
for (const name of ["bot.mjs", "article-writer.mjs", "swift-bot.mjs", "swift-recheck.mjs", "gleif.mjs"]) cpSync(path.join(root, "scripts", name), path.join(bot, "scripts", name));
for (const name of ["db.js", "swift.js", "swift-verified.js", "swift-verified.json"]) cpSync(path.join(root, "src/lib", name), path.join(bot, "src/lib", name));
writeFileSync(path.join(bot, "package.json"), JSON.stringify({ private: true, type: "module", dependencies: Object.fromEntries(used.map((name) => [name, version(name)])) }, null, 2));
execSync("npm install --omit=dev --no-audit --no-fund --ignore-scripts", { cwd: bot, stdio: "ignore" });

writeFileSync(path.join(pkg, "public", "release.txt"), `${release}\n`);
const tar = process.platform === "win32" ? path.join(process.env.SystemRoot, "System32", "tar.exe") : "tar";
execFileSync(tar, ["-czf", archive, "-C", pkg, "."]);
console.log(`\nRelease ${release}: ${(statSync(archive).size / 1e6).toFixed(0)} MB`);
if (buildOnly) process.exit(0);

console.log("Uploading…");
upload(login, path.join(root, "deploy", "app.js"), "app.js");
// The archive gets its final name only after the whole upload, so the app never sees half a file.
const remote = `/${REMOTE}/incoming/${release}`;
upload(login, archive, `incoming/${release}.upload`, [`RNFR ${remote}.upload`, `RNTO ${remote}.tgz`]);

console.log("Waiting for the new release to start…");
for (let attempt = 0; attempt < 48; attempt++) {
  // Ask the server itself, whatever DNS says; its certificate may not cover the domain yet, hence -k.
  const live = spawnSync("curl", ["-sk", "-m", "60", "--connect-to", `${DOMAIN}:443:${FTP_HOST}:443`,
    `https://${DOMAIN}/release.txt`], { encoding: "utf8" }).stdout.trim();
  if (live === release) {
    console.log(`Done: ${release} is running.`);
    process.exit(0);
  }
  await sleep(5000);
}
fail("uploaded, but the new release did not start. See stderr.log in news-app on the server.");
