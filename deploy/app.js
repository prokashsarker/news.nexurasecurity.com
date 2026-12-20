// Runs the site on cPanel. The site's files sit directly in the web root (news.nexurasecurity.com);
// deploy/htaccess.txt keeps visitors from opening them. Everything else is in
// nexurasecurity-app/news, the folder the FTP account can reach:
//   app.js, incoming/ (uploads), previous/ (last release), bot/ (cron jobs), bot.env (their keys)
// cPanel's "Setup Node.js App" starts news-app/app.js, which only loads this file.
// "npm run deploy" uploads incoming/<id>.tgz; this file installs it on the next start, and a running
// app stops itself when an upload appears, so that the next visit starts the new release.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const site = path.join(__dirname, "..", "..", "news.nexurasecurity.com");
const incoming = path.join(__dirname, "incoming");
const fresh = path.join(__dirname, "new");
const previous = path.join(__dirname, "previous");
const lock = path.join(__dirname, "lock");
// Only these are ever replaced; everything else in the web root is left alone.
const PARTS = { node_modules: site, ".next": site, public: site, "package.json": site, "server.js": site, bot: __dirname };

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const remove = (target) => fs.rmSync(target, { recursive: true, force: true });
const age = (file) => fs.statSync(file).mtimeMs;
const list = (pattern) => (fs.existsSync(incoming) ? fs.readdirSync(incoming).filter((name) => pattern.test(name)) : []);
const archives = () => list(/^[\w-]+\.tgz$/);

function swapIn() {
  const moved = [];
  remove(previous);
  fs.mkdirSync(previous);
  try {
    for (const [part, folder] of Object.entries(PARTS)) {
      const live = path.join(folder, part);
      const step = { part, live, old: fs.existsSync(live), placed: false };
      if (step.old) fs.renameSync(live, path.join(previous, part));
      moved.push(step);
      fs.renameSync(path.join(fresh, part), live);
      step.placed = true;
    }
  } catch (error) {
    for (const { part, live, old, placed } of moved.reverse()) {
      if (placed) remove(live);
      if (old) fs.renameSync(path.join(previous, part), live);
    }
    throw error;
  }
}

function installNewest() {
  const names = archives().sort((a, b) => age(path.join(incoming, b)) - age(path.join(incoming, a)));
  if (names.length === 0) return;
  try {
    remove(fresh);
    fs.mkdirSync(fresh);
    const result = spawnSync("tar", ["-xzf", path.join(incoming, names[0]), "-C", fresh], { encoding: "utf8" });
    const missing = Object.keys(PARTS).filter((part) => !fs.existsSync(path.join(fresh, part)));
    if (result.status !== 0 || missing.length > 0) {
      throw new Error(`Could not unpack ${names[0]}: ${result.error?.message ?? result.stderr} ${missing.join(", ")}`);
    }
    swapIn();
  } finally {
    // A broken archive is removed too, so that it is not tried again on every start.
    remove(fresh);
    for (const name of names) remove(path.join(incoming, name));
    for (const name of list(/\.upload$/)) {
      if (Date.now() - age(path.join(incoming, name)) > 3_600_000) remove(path.join(incoming, name));
    }
  }
}

// The app server can start several processes at once: one installs, the others wait for it.
for (let waited = 0; (archives().length > 0 || fs.existsSync(lock)) && waited < 90_000; waited += 500) {
  try {
    if (fs.existsSync(lock) && Date.now() - age(lock) > 300_000) remove(lock);
    fs.mkdirSync(lock);
  } catch {
    sleep(500);
    continue;
  }
  try {
    installNewest();
  } catch (error) {
    console.error(error);
  } finally {
    remove(lock);
  }
}

setInterval(() => {
  if (archives().length === 0) return;
  process.kill(process.pid, "SIGTERM"); // Next.js finishes open requests first.
  setTimeout(() => process.exit(0), 10_000);
}, 10_000).unref();

process.env.NODE_ENV = "production";
// Shell environments set HOSTNAME to the server's name, which Next.js would try to bind to.
process.env.HOSTNAME = "127.0.0.1";
require(path.join(site, "server.js"));
