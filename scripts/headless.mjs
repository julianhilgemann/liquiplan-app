// The one way a script of this repository starts a headless browser. Several workers test at the same time, each in its
// own worktree; without a common rule every one of them starts browsers and solver runs and the machine has nothing left.
//
//   import { openBrowser, loadPlaywright, atMost } from './headless.mjs';
//   const browser = await openBrowser('chromium', { args: [...] });   // waits for a free slot, then launches
//   ... await browser.close();                                          // gives the slot back
//
// What it does:
//   - low priority: the script and everything it starts (browser, renderers, solver workers, Node suites) run with
//     nice 15, so whatever the person at the machine is doing goes first;
//   - slots: at most SLOTS scripts have a browser open at once on this machine, over all worktrees. The next one waits and
//     says so. A slot is a folder in the system's temporary directory that names its process; one whose process is gone is
//     taken over;
//   - atMost(n, jobs): the same for work without a browser: n at a time;
//   - still(page): waits for the end of the page's transitions, before a picture or a look at computed styles.
//
// LIQUIPLAN_SLOTS=1 (or more) changes the number of slots for a run; every run on the machine should use the same number.
// A scratch script outside scripts/ imports this file by its absolute path.

import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { constants, setPriority, tmpdir } from 'node:os';
import { join } from 'node:path';

const SLOTS = Math.max(1, Number(process.env.LIQUIPLAN_SLOTS) || 2);
const slotDir = (i) => join(tmpdir(), `liquiplan-headless-${i}`);
let held = null, users = 0;

/** Lowers this process and all it starts from now on. Called on import; harmless when repeated. */
export function calm() { try { setPriority(0, Math.min(15, constants.priority.PRIORITY_LOW)); } catch { /* not allowed here: run as is */ } }
calm();

export function loadPlaywright() {
  let root = '';
  try { root = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* npm missing */ }
  try { return createRequire(import.meta.url)(join(root, 'playwright')); } catch {
    console.error('\nPlaywright was not found in the global node_modules (' + (root || 'npm root -g failed') + ').\n' +
      'Install it once with:  npm install -g playwright && npx playwright install chromium firefox webkit');
    process.exit(2);
  }
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function take(i) {
  const dir = slotDir(i), pidFile = join(dir, 'pid');
  try { mkdirSync(dir); writeFileSync(pidFile, String(process.pid)); held = dir; return true; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  let pid = 0, age = 0;
  try { age = Date.now() - statSync(dir).mtimeMs; pid = Number(readFileSync(pidFile, 'utf8')); } catch { /* being created or given back */ }
  if (pid ? alive(pid) : age < 5000) return false;
  // left behind by a process that ended without giving it back: only one waiter wins the rename
  const old = `${dir}.${process.pid}`;
  try { renameSync(dir, old); rmSync(old, { recursive: true, force: true }); } catch { return false; }
  return take(i);
}
function release() { if (held) { rmSync(held, { recursive: true, force: true }); held = null; } }
process.on('exit', release);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => { release(); process.exit(130); });

async function slot() {
  if (held) return;
  for (let waited = 0; ; waited++) {
    for (let i = 0; i < SLOTS; i++) if (take(i)) { if (waited) console.log(`note  headless slot free after ${waited} s`); return; }
    if (!waited) console.log(`note  ${SLOTS} headless runs are active on this machine: waiting for one to end`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Launches a browser once a slot is free. A second browser in the same process shares the slot. */
export async function openBrowser(name = 'chromium', options = {}, pw = loadPlaywright()) {
  users++;
  const done = () => { if (--users === 0) release(); };
  try {
    if (!held) await slot();
    const browser = await pw[name].launch(options);
    browser.once('disconnected', done);
    return browser;
  } catch (e) { done(); throw e; }
}

/** Waits until no CSS transition runs on the page: a picture or a computed colour taken before shows a half-faded state.
 *  Animations that repeat (the progress dialog's mark) are not waited for; after 3 seconds it gives up and goes on. */
export function still(page) {
  return page.evaluate(async () => {
    const running = () => document.getAnimations().filter((a) => a instanceof CSSTransition && a.playState !== 'finished');
    for (const end = performance.now() + 3000; performance.now() < end;) {
      const now = running(); if (!now.length) return;
      await Promise.race([Promise.all(now.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 500))]);
      await new Promise((r) => requestAnimationFrame(r)); // one that ends can start the next
    }
  });
}

/** Runs the jobs (functions that return a promise), at most n at a time; the results in the jobs' order. */
export async function atMost(n, jobs) {
  const out = new Array(jobs.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => { while (next < jobs.length) { const i = next++; out[i] = await jobs[i](); } }));
  return out;
}
