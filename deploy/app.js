// Runs the site on cPanel. The site's files sit directly in the web root (news.nexurasecurity.com);
// deploy/htaccess.txt keeps visitors from opening them. Everything else is in
// nexurasecurity-app/news, the folder the FTP account can reach:
//   app.js, incoming/ (uploads), previous/ (last release), bot/ (cron jobs), bot.env (their keys)
// cPanel's "Setup Node.js App" starts news-app/app.js, which only loads this file.
// "npm run deploy" uploads incoming/<id>.tgz and the running app installs it. If that fails, the site
// goes on with the release it had.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");

const site = path.join(__dirname, "..", "..", "news.nexurasecurity.com");
const incoming = path.join(__dirname, "incoming");
const fresh = path.join(__dirname, "new");
const previous = path.join(__dirname, "previous");
const lock = path.join(__dirname, "lock");
// Only these are ever replaced; everything else in the web root is left alone.
const PARTS = { node_modules: site, ".next": site, public: site, "package.json": site, "server.js": site, bot: __dirname };
const live = (part) => path.join(PARTS[part], part);
const remove = (target) => fs.rmSync(target, { recursive: true, force: true });
const age = (file) => fs.statSync(file).mtimeMs;
const list = (pattern) => (fs.existsSync(incoming) ? fs.readdirSync(incoming).filter((name) => pattern.test(name)) : []);
const archives = () => list(/^[\w-]+\.tgz$/);
const missingParts = () => Object.keys(PARTS).filter((part) => !fs.existsSync(live(part)));

function installedRelease() {
  try {
    return fs.readFileSync(path.join(live("public"), "release.txt"), "utf8");
  } catch {
    return "";
  }
}

function swapIn() {
  const moved = [];
  remove(previous);
  fs.mkdirSync(previous);
  try {
    for (const part of Object.keys(PARTS)) {
      const step = { part, old: fs.existsSync(live(part)), placed: false };
      if (step.old) fs.renameSync(live(part), path.join(previous, part));
      moved.push(step);
      fs.renameSync(path.join(fresh, part), live(part));
      step.placed = true;
    }
  } catch (error) {
    for (const { part, old, placed } of moved.reverse()) {
      if (placed) remove(live(part));
      if (old) fs.renameSync(path.join(previous, part), live(part));
    }
    throw error;
  }
}

function unpack(archive) {
  return new Promise((resolve, reject) => {
    const tar = spawn("tar", ["-xzf", archive, "-C", fresh], { stdio: ["ignore", "ignore", "pipe"] });
    let message = "";
    tar.stderr.on("data", (data) => (message += data));
    tar.on("error", reject);
    tar.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar ${code}: ${message.slice(0, 500)}`))));
  });
}

// Installs the newest upload. Returns false if there is none or another process is at it.
async function install() {
  const names = archives().sort((a, b) => age(path.join(incoming, b)) - age(path.join(incoming, a)));
  if (names.length === 0) return false;
  try {
    // The owner touches the lock while it works, so an old one was left by a process that was killed.
    if (fs.existsSync(lock) && Date.now() - age(lock) > 60_000) remove(lock);
    fs.mkdirSync(lock);
  } catch {
    return false;
  }
  const alive = setInterval(() => fs.utimesSync(lock, new Date(), new Date()), 10_000);
  try {
    remove(fresh);
    fs.mkdirSync(fresh);
    await unpack(path.join(incoming, names[0]));
    const missing = Object.keys(PARTS).filter((part) => !fs.existsSync(path.join(fresh, part)));
    if (missing.length > 0) throw new Error(`missing ${missing.join(", ")}`);
    swapIn();
    return true;
  } catch (error) {
    console.error(`Could not install ${names[0]}:`, error);
    return false;
  } finally {
    clearInterval(alive);
    // A broken archive is removed too, so that it is not tried again and again.
    remove(fresh);
    for (const name of names) remove(path.join(incoming, name));
    for (const name of list(/\.upload$/)) {
      if (Date.now() - age(path.join(incoming, name)) > 3_600_000) remove(path.join(incoming, name));
    }
    remove(lock);
  }
}

async function main() {
  // A process killed in the middle of a swap leaves gaps; the last release fills them.
  for (const part of missingParts()) {
    if (fs.existsSync(path.join(previous, part))) fs.renameSync(path.join(previous, part), live(part));
  }
  for (let waited = 0; missingParts().length > 0 && waited < 120; waited++) {
    if (!(await install())) await sleep(1000);
  }

  // Installing takes longer than the app server allows for a start, so the site keeps running
  // meanwhile. Afterwards every process stops, and the next visit starts the new release.
  const running = installedRelease();
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    await install();
    if (installedRelease() === running) {
      busy = false;
      return;
    }
    process.kill(process.pid, "SIGTERM"); // Next.js finishes open requests first.
    setTimeout(() => process.exit(0), 5_000);
  }, 5_000).unref();

  // The database login, shared with nexurasecurity.com ("npm run db:password" there).
  process.loadEnvFile(path.join(__dirname, "..", "db.env"));
  // Without a database the pages must fail and keep their last version, not show samples.
  process.env.DATA_SNAPSHOT = "required";
  process.env.SWIFT_VERIFIED_FILE = path.join(__dirname, "swift-verified.json");
  process.env.NODE_ENV = "production";
  // Shell environments set HOSTNAME to the server's name, which Next.js would try to bind to.
  process.env.HOSTNAME = "127.0.0.1";
  require(live("server.js"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
