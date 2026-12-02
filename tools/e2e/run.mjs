import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { createServer as createNetServer } from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const BASE = process.env.SB_E2E_BASE || "http://localhost:8765/sb/";
const SHOTS = "/tmp/sb-qa";
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const appVersion = readFileSync(join(ROOT, "js/config.js"), "utf8").match(/APP_VERSION\s*=\s*"([^"]+)"/)?.[1];
if (!appVersion) throw new Error("APP_VERSION not found in js/config.js");
const appVersionPattern = new RegExp(`Songbook ${escapeRegex(appVersion)}.*idb`);
const serviceWorkerVersion = readFileSync(join(ROOT, "sw.js"), "utf8").match(/const VERSION\s*=\s*"([^"]+)"/)?.[1];
if (!serviceWorkerVersion) throw new Error("VERSION not found in sw.js");
const catalog = JSON.parse(readFileSync(join(ROOT, "data/songs.json"), "utf8")).songs;
const byId = (id) => catalog.find((song) => song.id === id);
const pollResponse = {
  choices: [{
    message: {
      content: JSON.stringify({
        key: "C", tuning: "Standard", bpm: 100, time: "4/4",
        strum: "↓ ↓ ↑ ↑ (D D U U)", layout: "open",
        rows: [{ section: "Verse", original: "C - G", pentatonic: "—" }]
      })
    }
  }]
};
const results = [];
const selectedCases = process.env.SB_E2E_ONLY ? new Set(process.env.SB_E2E_ONLY.split(",")) : null;
mkdirSync(SHOTS, { recursive: true });

async function playwright() {
  try { return await import("playwright"); } catch {}
  const npxRoot = join(homedir(), ".npm", "_npx");
  for (const directory of readdirSync(npxRoot)) {
    const entry = join(npxRoot, directory, "node_modules", "playwright", "index.mjs");
    if (existsSync(entry)) return import(pathToFileURL(entry).href);
  }
  throw new Error("Playwright was not found. Install it with the environment's global npx cache.");
}

const { chromium } = await playwright();
const browser = await chromium.launch({
  executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined,
  headless: true,
  args: ["--no-sandbox"]
});

async function load(page, route = "#/") {
  await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
  await page.locator("#view h1, #view h2").first().waitFor({ timeout: 12000 });
}

async function globalChecks(page, { expectBanner = false } = {}) {
  if (!expectBanner) assert.equal(await page.locator(".banner:visible").count(), 0, "unexpected visible banner");
  const original = page.viewportSize() || { width: 1440, height: 900 };
  for (const width of [320, 375, 600, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(pageWidth <= width, `horizontal overflow at ${width}px (${pageWidth}px document)`);
  }
  await page.setViewportSize(original);
}

async function testCase(id, run, { serviceWorkers = "block", initScript = null, viewport = 1440, height = 900, isMobile = false, hasTouch = false, expectBanner = false } = {}) {
  if (selectedCases && !selectedCases.has(id)) return;
  const context = await browser.newContext({ viewport: { width: viewport, height }, serviceWorkers, isMobile, hasTouch });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(9000);
  const errors = [];
  const csp = [];
  const rejections = [];
  await page.exposeBinding("__qaCsp", (_source, value) => csp.push(value));
  await page.exposeBinding("__qaRejection", (_source, value) => rejections.push(value));
  await page.addInitScript(() => {
    addEventListener("securitypolicyviolation", (event) => window.__qaCsp({
      directive: event.violatedDirective, blocked: event.blockedURI
    }));
    addEventListener("unhandledrejection", (event) => window.__qaRejection(String(event.reason?.message || event.reason)));
  });
  if (initScript) await context.addInitScript(initScript);
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  let detail = "";
  try {
    await run(page, context);
    await globalChecks(page, { expectBanner });
    assert.deepEqual(errors, [], `console/page errors: ${errors.join(" | ")}`);
    assert.deepEqual(csp, [], `CSP violations: ${JSON.stringify(csp)}`);
    assert.deepEqual(rejections, [], `uncaught promise rejections: ${rejections.join(" | ")}`);
    detail = "0 console errors/CSP violations/rejections; no horizontal overflow at 320/375/600/900/1440";
    results.push({ id, result: "PASS", detail });
    console.log(`${id} PASS ${detail}`);
  } catch (error) {
    detail = `${error.stack || error.message}${errors.length ? `; console=${errors.join(" | ")}` : ""}${csp.length ? `; csp=${JSON.stringify(csp)}` : ""}${rejections.length ? `; rejection=${rejections.join(" | ")}` : ""}`;
    results.push({ id, result: "FAIL", detail });
    console.log(`${id} FAIL ${detail}`);
  } finally {
    await context.close();
  }
}

function text(locator) {
  return locator.textContent().then((value) => (value || "").trim());
}

async function availablePort() {
  const server = createNetServer();
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", (error) => error ? reject(error) : resolve()));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function pickSong(page, id) {
  await page.goto(`${BASE}#/song/${encodeURIComponent(id)}`, { waitUntil: "domcontentloaded" });
  await page.locator(".song-sheet-title").waitFor();
}

async function submitPrompt(page, value) {
  await page.locator(".dialog input[name=value]").fill(value);
  await page.locator(".dialog button[type=submit]").click();
}

function aiInit(timeout = null) {
  return `(() => { ${timeout === null ? "" : `window.__SONGBOOK_TEST__ = { providerTimeout: ${timeout} };`} window.print = () => { window.__printIntercepted = true; }; })()`;
}

const unitRun = spawnSync(process.execPath, ["--test", "tests/"], { cwd: ROOT, encoding: "utf8" });
for (const id of ["U-1", "U-2", "U-3"]) {
  const ok = unitRun.status === 0;
  results.push({ id, result: ok ? "PASS" : "FAIL", detail: ok ? "node --test tests/ passed." : unitRun.stderr.slice(-1200) });
  console.log(`${id} ${ok ? "PASS" : "FAIL"} ${ok ? "node --test tests/ passed." : unitRun.stderr.slice(-300)}`);
}

await testCase("U-4", async (page) => {
  await load(page);
  await page.locator(".mobile-search-button").tap();
  await page.keyboard.type("a");
  await page.waitForFunction(() => location.hash === "#/hebrew");
  assert.equal(await page.evaluate(() => document.activeElement.id), "searchInput");
  await page.keyboard.type("b");
  assert.equal(await page.evaluate(() => document.activeElement.id), "searchInput");
  assert.equal(await page.locator("#searchInput").inputValue(), "ab");
}, { viewport: 390, height: 844, isMobile: true, hasTouch: true });

await testCase("L-1", async (page) => {
  await load(page);
  assert.match(await text(page.locator("#view h1").first()), /Your songbook/);
  assert.equal(await page.locator(".hero-search-hint").count(), 0);
  assert.equal(await page.locator(".language-count").nth(0).textContent(), "21");
  assert.equal(await page.locator(".language-count").nth(1).textContent(), "26");
  assert.equal(await page.locator(".empty-state").count(), 3);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "home-1440.png"), fullPage: false });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#sidebar").evaluate((el) => el.getBoundingClientRect().right <= 0 && getComputedStyle(el).visibility === "hidden"), true);
  await page.screenshot({ path: join(SHOTS, "home-375.png"), fullPage: false });
  await page.locator("[data-action=drawer-open]").click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "drawer-375-open.png"), fullPage: false });
});

for (const [id, route, expected] of [["L-2H", "#/hebrew", 21], ["L-2E", "#/english", 26]]) {
  await testCase("L-2", async (page) => {
    await load(page, route);
    assert.equal(await page.locator(".song-card").count(), expected);
    assert.ok(await page.locator(".song-card-title").first().isVisible());
    assert.ok(await page.locator(".song-card-artist").first().isVisible());
    assert.match(await text(page.locator(".song-card-meta").first()), /Key|[A-G]/);
  });
}

await testCase("L-3", async (page) => {
  await load(page, "#/english");
  const order = async () => page.locator(".song-card-title").allTextContents();
  const initial = await order();
  for (const sort of ["name", "key", "bpm", "recent", "artist"]) {
    await page.locator("[data-sort]").selectOption(sort);
    await page.locator(".song-card").first().waitFor();
    assert.equal(await page.locator("[data-sort]").inputValue(), sort);
  }
  assert.ok(initial.length === 26);
  await load(page, "#/hebrew");
  await page.locator("[data-sort]").selectOption("name");
  assert.equal(await page.locator(".song-card").count(), 21);
});

await testCase("L-4", async (page) => {
  await load(page, "#/hebrew");
  const search = page.locator("#searchInput");
  for (const term of ["davidi", "דוידי", "fm", "C#", "שָׁלוֹם", "yaakov shwekey"]) {
    await search.fill(term);
    await page.locator(".view-header h1").waitFor();
    assert.match(await text(page.locator(".view-header h1")), /Songs matching/);
  }
  assert.ok(await page.locator(".library-group[aria-label='English songs']").count());
  assert.ok(await page.locator(".library-group[aria-label='Hebrew songs']").count());
});

await testCase("L-5", async (page) => {
  await load(page, "#/english");
  await page.keyboard.press("/");
  assert.equal(await page.evaluate(() => document.activeElement.id), "searchInput");
  await page.keyboard.type("/");
  assert.equal(await page.locator("#searchInput").inputValue(), "/");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#searchInput").inputValue(), "");
  assert.equal(new URL(page.url()).hash, "#/english");
});

await testCase("L-6", async (page) => {
  await load(page, "#/english");
  await page.locator("#searchInput").fill("no-song-matches-xyz");
  await page.getByRole("button", { name: "Clear search" }).waitFor();
  await page.getByRole("button", { name: "Clear search" }).click();
  assert.equal(await page.locator("#searchInput").inputValue(), "");
});

await testCase("L-7", async (page) => {
  await load(page, "#/hebrew");
  await page.locator("[data-action=favorite]").first().click();
  await page.locator("[data-action=filter-favorites]").first().click();
  assert.ok(await page.locator(".song-card").count() >= 1);
  await page.locator("[data-filter-layout]").first().selectOption("alt");
  await page.locator("[data-action=filter-mine]").first().click();
  if (await page.locator(".empty-state").count()) await page.getByRole("button", { name: "Clear filters" }).click();
  assert.equal(await page.locator("[data-filter-layout]").first().inputValue(), "");
});

await testCase("L-8", async (page) => {
  await load(page, "#/song/udi-davidi-reu-beori");
  await page.locator(".sheet-navigation a").last().click();
  await page.waitForTimeout(50);
  const second = new URL(page.url()).hash;
  await page.goBack();
  assert.equal(new URL(page.url()).hash, "#/song/udi-davidi-reu-beori");
  await page.goForward();
  assert.equal(new URL(page.url()).hash, second);
  await page.reload();
  assert.equal(new URL(page.url()).hash, second);
  await page.locator(".song-sheet-title").waitFor();
});

await testCase("L-9", async (page) => {
  for (const route of ["#/song/does-not-exist", "#/foo", "#/setlist/x/play/99"]) {
    await load(page, route);
    assert.ok(await page.locator("#view h1, #view h2").count());
    assert.ok(await page.locator('a[href="#/"]').count());
  }
});

await testCase("L-10", async (page) => {
  await load(page, "#/song/udi-davidi-reu-beori");
  const first = new URL(page.url()).hash;
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((hash) => location.hash !== hash, first);
  const next = new URL(page.url()).hash;
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction((hash) => location.hash !== hash, next);
  assert.equal(new URL(page.url()).hash, first);
  await page.locator("#searchInput").fill("אודי");
  await page.locator(".song-card a[data-song-id]").first().click();
  const querySong = new URL(page.url()).hash;
  await page.keyboard.press("ArrowRight");
  assert.notEqual(new URL(page.url()).hash, querySong);
});

await testCase("L-11", async (page) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await load(page);
  const menu = page.locator("[data-action=drawer-open]");
  await menu.click();
  assert.equal(await page.locator("#sidebar").evaluate((el) => el.inert), false);
  assert.equal(await page.locator("#stage").evaluate((el) => el.inert), true);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.matches("[data-action=drawer-open]")), true);
  await menu.click();
  await page.locator("#sidebarBackdrop").click({ position: { x: 370, y: 400 } });
  assert.equal(await page.locator("#sidebar").evaluate((el) => el.classList.contains("open")), false);
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#sidebar").evaluate((el) => el.getBoundingClientRect().right <= 0 && getComputedStyle(el).visibility === "hidden"), true);
});

await testCase("S-1", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  assert.equal(await text(page.locator(".song-sheet-title")), byId("udi-davidi-reu-beori").name);
  assert.equal(await page.locator(".song-sheet-artist").count(), 1);
  assert.equal(await text(page.locator(".song-sheet-artist")), "אודי דוידי");
  assert.equal(await page.locator(".metadata-value").first().textContent(), "Fm");
  assert.ok((await text(page.locator(".metadata-grid"))).includes("130 BPM"));
});

const alternate = catalog.find((song) => song.layout === "alt")?.id;
const easySong = catalog.find((song) => song.layout === "easy")?.id;
await testCase("S-2", async (page) => {
  await pickSong(page, easySong);
  for (const mode of ["original", "easy", "both"]) {
    await page.locator(`[data-action=song-mode][data-mode=${mode}]`).click();
    assert.equal(await page.locator(`[data-action=song-mode][data-mode=${mode}]`).getAttribute("aria-pressed"), "true");
  }
  await page.reload();
  assert.equal(await page.locator('[data-action=song-mode][data-mode="both"]').getAttribute("aria-pressed"), "true");
  await pickSong(page, alternate);
  assert.equal(await page.locator("[data-action=song-mode]").count(), 3);
  await pickSong(page, "acdc-highway-to-hell");
  assert.equal(await page.locator("[data-action=song-mode]").count(), 0);
});

await testCase("S-3", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator('[data-action=transpose][data-step="1"]').click();
  await page.locator('[data-action=transpose][data-step="1"]').click();
  assert.equal(await text(page.locator(".transpose-count")), "+2");
  assert.equal(await text(page.locator(".metadata-value").first()), "Gm");
  assert.match(await text(page.locator(".row-cards")), /Gm - Eb - Bb - D7 x2/);
  assert.match(await text(page.locator(".row-cards")), /Gm \| Pos 1, 4 \(Easy: Am\)/);
});

await testCase("S-4", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  for (let i = 0; i < 11; i++) await page.locator('[data-action=transpose][data-step="1"]').click();
  assert.equal(await text(page.locator(".transpose-count")), "+11");
  assert.equal(await page.locator('[data-action=transpose][data-step="1"]').isDisabled(), true);
  for (let i = 0; i < 22; i++) await page.locator('[data-action=transpose][data-step="-1"]').click();
  assert.equal(await text(page.locator(".transpose-count")), "−11");
  assert.equal(await page.locator('[data-action=transpose][data-step="-1"]').isDisabled(), true);
});

await testCase("S-5", async (page) => {
  await pickSong(page, easySong);
  await page.locator('[data-action=song-mode][data-mode="easy"]').click();
  await page.locator('[data-action=song-mode][data-mode="easy"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('[data-action=transpose][data-step="1"]').isDisabled(), true);
  assert.match(await text(page.locator(".song-sheet")), /Transpose is disabled/);
});

await testCase("S-6", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator('[data-action=transpose][data-step="1"]').click();
  await page.reload();
  assert.equal(await text(page.locator(".transpose-count")), "+1");
  await pickSong(page, "yaakov-shwekey-esh");
  assert.equal(await text(page.locator(".transpose-count")), "Original");
});

await testCase("S-7", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  assert.match(await text(page.locator(".capo-hint")), /Capo 1 → play Em shapes/);
  await pickSong(page, catalog.find((song) => song.key === "Am").id);
  assert.equal(await page.locator(".capo-hint").count(), 0);
  await pickSong(page, catalog.find((song) => song.key === "G").id);
  assert.equal(await page.locator(".capo-hint").count(), 0);
});

await testCase("S-8", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator("[data-action=pulse]").click();
  await page.locator(".strum-beat.active-step").waitFor();
  await page.goto(`${BASE}#/`, { waitUntil: "domcontentloaded" });
  await page.locator("#view h1").waitFor();
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator("[data-action=sound]").click();
  assert.match(await text(page.locator("[data-action=sound]")), /Off/);
  await page.locator("details.more-menu").locator("summary").click();
  await page.locator("[data-action=print-song]").click();
  await page.waitForFunction(() => window.__printIntercepted === true);
}, { initScript: aiInit() });

await testCase("S-9", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator('[data-action=practice][data-step="-10"]').click();
  await page.locator('[data-action=practice][data-step="-10"]').click();
  assert.match(await text(page.locator(".practice-controls")), /Practice 80 % · 104 BPM/);
});

await testCase("S-10", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator("[data-action=stage-mode]").click();
  await page.locator("#stageControls").waitFor({ state: "visible" });
  const before = await page.locator(".song-sheet").evaluate((el) => getComputedStyle(el).getPropertyValue("--stage-font"));
  await page.locator("[data-action=stage-font][data-step='2']").click();
  const after = await page.locator(".song-sheet").evaluate((el) => getComputedStyle(el).getPropertyValue("--stage-font"));
  assert.notEqual(after, before);
  await page.locator("[data-stage-speed]").fill("5");
  await page.locator("[data-action=auto-scroll]").click();
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#stageControls").isHidden(), true);
  await page.reload();
  await page.locator("[data-action=stage-mode]").click();
  assert.equal(await page.locator(".song-sheet").evaluate((el) => getComputedStyle(el).getPropertyValue("--stage-font")), after);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "stage-mode-1440.png"), fullPage: false });
});

await testCase("S-11", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator("[data-action=favorite]").click();
  await page.goto(`${BASE}#/`, { waitUntil: "domcontentloaded" });
  await page.locator(".song-card a[data-song-id]").first().waitFor();
  assert.ok(await page.locator('.song-card a[data-song-id="udi-davidi-reu-beori"]').count());
  await page.reload();
  await page.locator(".song-card a[data-song-id]").first().waitFor();
  assert.ok(await page.locator('.song-card a[data-song-id="udi-davidi-reu-beori"]').count());
});

for (const width of [320, 375]) {
  await testCase("S-12", async (page) => {
    await page.setViewportSize({ width, height: 812 });
    await pickSong(page, "udi-davidi-reu-beori");
    assert.ok(await page.locator(".row-card").count() > 0);
    assert.equal(await page.locator(".table-scroll").isVisible(), false);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, `song-he-${width}.png`), fullPage: false });
  }, { viewport: width });
}

await testCase("S-13", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  const title = await page.locator(".song-sheet-title").evaluate((el) => ({
    direction: getComputedStyle(el).direction,
    align: getComputedStyle(el).textAlign
  }));
  const artist = await page.locator(".song-sheet-artist").evaluate((el) => ({
    direction: getComputedStyle(el).direction,
    align: getComputedStyle(el).textAlign
  }));
  assert.equal(title.direction, "rtl");
  assert.equal(artist.direction, "rtl");
  assert.equal(title.align, "start");
  assert.equal(artist.align, "start");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "song-he-1440.png"), fullPage: false });
});

await testCase("S-14", async (page) => {
  const songId = "the-beatles-let-it-be";
  const videoUrl = "https://www.youtube.com/watch?v=video";
  const backingUrl = "https://youtu.be/backing";
  await pickSong(page, songId);
  await page.locator("[data-action=edit-song]").click();
  await page.locator("[data-field=videoUrl]").fill(videoUrl);
  await page.locator("[data-field=backingUrl]").fill(backingUrl);
  const lyricsInput = page.locator("[data-field=lyrics]");
  await lyricsInput.fill("First lyric line\nSecond lyric line");
  assert.equal(await lyricsInput.evaluate((el) => document.activeElement === el), true);
  assert.equal(await lyricsInput.evaluate((el) => el.selectionStart), "First lyric line\nSecond lyric line".length);
  await page.locator("[data-action=save-song]").click();
  const lyricsPanel = page.locator(".lyrics-panel");
  await lyricsPanel.waitFor();
  assert.equal(await lyricsPanel.evaluate((el) => el.open), false);
  const videoLink = page.locator(".song-links a").nth(0);
  assert.equal(await videoLink.getAttribute("href"), videoUrl);
  assert.equal(await videoLink.getAttribute("target"), "_blank");
  assert.equal(await videoLink.getAttribute("rel"), "noopener noreferrer");
  assert.equal(await text(videoLink), "▶ Official video");
  const backingLink = page.locator(".song-links a").nth(1);
  assert.equal(await backingLink.getAttribute("href"), backingUrl);
  assert.equal(await text(backingLink), "♫ Backing track");
  await page.locator("[data-toast-close]").click();

  await page.setViewportSize({ width: 390, height: 844 });
  await lyricsPanel.locator("summary").click();
  await page.waitForFunction(() => document.querySelector(".lyrics-panel")?.open === true);
  assert.equal(await text(page.locator(".lyrics-text")), "First lyric line\nSecond lyric line");
  await page.waitForTimeout(300);
  await lyricsPanel.evaluate((el) => window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 360)));
  await page.screenshot({ path: join(SHOTS, "song-links-lyrics-390.png"), fullPage: false });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  await lyricsPanel.evaluate((el) => window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 360)));
  await page.screenshot({ path: join(SHOTS, "song-links-lyrics-1440.png"), fullPage: false });

  await page.reload();
  await lyricsPanel.waitFor();
  await page.waitForFunction(() => document.querySelector(".lyrics-panel")?.open === true);
  assert.equal(await text(page.locator(".lyrics-text")), "First lyric line\nSecond lyric line");
  await pickSong(page, "acdc-highway-to-hell");
  const unlinkedSong = byId("acdc-highway-to-hell");
  const findVideo = page.locator(".song-links a").nth(0);
  const videoQuery = `${unlinkedSong.artist} ${unlinkedSong.name}`.trim();
  assert.equal(await text(findVideo), "⌕ Find video on YouTube");
  assert.equal(await findVideo.getAttribute("href"), `https://www.youtube.com/results?search_query=${encodeURIComponent(videoQuery)}`);
  assert.equal(await text(page.locator(".song-links a").nth(1)), "⌕ Find backing track");

  await pickSong(page, "eagles-hotel-california");
  const hotel = byId("eagles-hotel-california");
  const hotelVideo = page.locator(".song-links a").nth(0);
  assert.equal(await hotelVideo.getAttribute("href"), hotel.videoUrl);
  assert.equal(await text(hotelVideo), "▶ Official video");
  const hotelBacking = page.locator(".song-links a").nth(1);
  assert.equal(await hotelBacking.getAttribute("href"), hotel.backingUrl);
  assert.equal(await text(hotelBacking), "♫ Backing track");
  await page.waitForSelector(".lyrics-text");
  assert.match(await text(page.locator(".lyrics-text")), /dark desert highway/);
}, { viewport: 1440 });

await testCase("E-1", async (page) => {
  await load(page);
  await page.locator("#sidebar a[href='#/new']").first().click();
  await page.locator("[data-field=artist]").fill("QA Artist");
  await page.locator("[data-field=name]").fill("QA Manual Song");
  await page.locator("[data-action=row-add]").click();
  await page.locator('[data-row-index="1"][data-row-field="section"]').fill("Chorus");
  await page.locator('[data-row-index="1"][data-row-field="original"]').fill("G - D - C");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "editor-1440.png"), fullPage: false });
  await page.locator("[data-action=save-song]").click();
  await page.locator(".song-sheet-title").waitFor();
  assert.match(await text(page.locator(".song-sheet")), /Mine/);
});

await testCase("E-2", async (page) => {
  await load(page, "#/new");
  assert.equal(await page.locator("#editorErrors").textContent(), "");
  await page.locator("[data-field=name]").fill("Validation case");
  await page.locator("[data-field=key]").fill("");
  await page.locator("[data-field=bpm]").fill("10");
  await page.locator("[data-field=time]").fill("x");
  assert.equal(await page.locator("[data-action=save-song]").isDisabled(), true);
  assert.ok(await page.locator("#editorErrors").textContent());
  await page.locator("[data-field=key]").fill("C");
  await page.locator("[data-field=bpm]").fill("100");
  await page.locator("[data-field=time]").fill("4/4");
  assert.equal(await page.locator("[data-action=save-song]").isDisabled(), false);
});

await testCase("E-3", async (page) => {
  await load(page, "#/new");
  await page.locator("[data-field=name]").fill("Warning case");
  await page.locator('[data-row-field="original"]').first().fill("Hxyz");
  assert.ok(await page.locator("#editorWarnings").textContent());
  assert.equal(await page.locator("[data-action=save-song]").isDisabled(), false);
});

await testCase("E-4", async (page) => {
  await load(page, "#/new");
  const artist = page.locator("[data-field=artist]");
  await artist.fill("Continuously typing");
  await page.locator('[data-row-field="original"]').first().fill("C - G - Am - F");
  assert.equal(await artist.evaluate((el) => document.activeElement === el), false);
  assert.match(await text(page.locator("#editorPreview")), /C - G - Am - F/);
  await artist.focus();
  await artist.press("End");
  await artist.pressSequentially("!");
  assert.equal(await artist.inputValue(), "Continuously typing!");
});

await testCase("E-13", async (page) => {
  await load(page, "#/new");
  await page.locator("[data-field=name]").fill("Preview Song");
  await page.locator("[data-field=artist]").fill("Preview Artist");
  await page.locator("[data-field=key]").fill("D");
  await page.locator('[data-row-field="section"]').first().fill("Chorus");
  await page.locator('[data-row-field="original"]').first().fill("D - A - Bm - G");
  await page.locator("[data-field=lyrics]").fill("First lyric line\nSecond lyric line");
  await page.locator("[data-field=tabs]").fill("Intro\n    e|--2--|");
  await page.locator("[data-field=videoUrl]").fill("https://www.youtube.com/watch?v=abcdefghijk");
  await page.locator("[data-field=backingUrl]").fill("https://www.youtube.com/watch?v=lmnopqrstuv");
  const preview = page.locator("#editorPreview");
  assert.match(await text(preview), /Preview Song[\s\S]*Preview Artist[\s\S]*Key: D[\s\S]*D - A - Bm - G/);
  assert.match(await text(preview), /First lyric line[\s\S]*Second lyric line[\s\S]*e\|--2--\|[\s\S]*Official video[\s\S]*Backing track/);
  assert.equal(await preview.locator("[data-action], a").count(), 0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-action="editor-panel"][data-panel="preview"]').click();
  assert.equal(await preview.isVisible(), true);
  assert.equal(await page.locator("#songEditor").isVisible(), false);
  await page.locator('[data-action="editor-panel"][data-panel="form"]').click();
  assert.equal(await preview.isVisible(), false);
  assert.equal(await page.locator("#songEditor").isVisible(), true);
});

await testCase("E-5", async (page) => {
  await load(page, "#/new");
  await page.locator("[data-action=row-add]").click();
  await page.locator('[data-action="row-move"][data-index="1"][data-step="-1"]').click();
  assert.equal(await page.locator('[data-row-field=section]').count(), 2);
  await page.locator("[data-field=layout]").selectOption("easy");
  assert.ok(await page.locator("[data-row-field=easy]").count());
  await page.locator("[data-field=layout]").selectOption("alt");
  assert.ok(await page.locator("[data-row-field=standard]").count());
  await page.locator("[data-field=layout]").selectOption("open");
  assert.equal(await page.locator("[data-row-field=standard]").count(), 0);
  await page.locator('[data-action=row-remove][data-index="1"]').click();
  assert.equal(await page.locator('[data-row-field=section]').count(), 1);
});

await testCase("E-6", async (page) => {
  await load(page, "#/new");
  await page.locator("[data-action=toggle-paste]").click();
  await page.locator("[data-chart-text]").fill("Verse: C - G | C Pos 1");
  await page.locator("[data-action=apply-chart]").click();
  assert.equal(await page.locator('[data-row-field=section]').first().inputValue(), "Verse");
  await page.locator("[data-action=toggle-paste]").click();
  await page.locator("[data-chart-text]").fill("not a chart line");
  await page.locator("[data-action=apply-chart]").click();
  assert.match(await text(page.locator("#toasts")), /line 1/i);
});

await testCase("E-7", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator('[data-action=edit-song]').click();
  const original = await page.locator('[data-row-field="original"]').first().inputValue();
  await page.locator('[data-row-field="original"]').first().fill(`${original} QA`);
  await page.locator("[data-action=save-song]").click();
  assert.match(await text(page.locator(".song-sheet")), /Edited/);
  await page.locator('[data-action=edit-song]').click();
  await page.locator("[data-action=revert-song]").click();
  await page.locator("[data-dialog-value=confirm]").click();
  await page.locator(".song-sheet-title").waitFor();
  assert.doesNotMatch(await text(page.locator(".song-sheet")), /Edited/);
});

await testCase("E-8", async (page) => {
  await load(page, "#/new");
  await page.locator("[data-field=name]").fill("Unsaved");
  await page.locator(".brand-cluster").click();
  await page.locator(".dialog").waitFor();
  await page.locator("[data-dialog-value=cancel]").click();
  assert.match(new URL(page.url()).hash, /new/);
  assert.equal(await page.locator("[data-field=name]").inputValue(), "Unsaved");
});

await testCase("E-9", async (page) => {
  await load(page, "#/new");
  await page.locator("[data-field=artist]").fill("Trash Artist");
  await page.locator("[data-field=name]").fill("Trash Song");
  await page.locator("[data-action=save-song]").click();
  await page.locator(".song-sheet-title").waitFor();
  const id = new URL(page.url()).hash.split("/").at(-1);
  await page.locator("details.more-menu summary").click();
  await page.locator("[data-action=trash-song]").click();
  await page.locator("#toasts button").filter({ hasText: "Undo" }).click();
  await page.goto(`${BASE}#/song/${id}`, { waitUntil: "domcontentloaded" });
  await page.locator("details.more-menu summary").click();
  await page.locator("[data-action=trash-song]").click();
  await page.goto(`${BASE}#/trash`, { waitUntil: "domcontentloaded" });
  await page.locator(`[data-action=restore-song][data-id="${id}"]`).click();
  await page.goto(`${BASE}#/song/${id}`, { waitUntil: "domcontentloaded" });
  await page.locator("details.more-menu summary").click();
  await page.locator("[data-action=trash-song]").click();
  await page.goto(`${BASE}#/trash`, { waitUntil: "domcontentloaded" });
  await page.locator(`[data-action=purge-song][data-id="${id}"]`).click();
  await page.locator("[data-dialog-value=confirm]").click();
  await page.locator(`[data-action=restore-song][data-id="${id}"]`).waitFor({ state: "detached" });
  assert.equal(await page.locator(`[data-action=restore-song][data-id="${id}"]`).count(), 0);
});

await testCase("E-10", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator("details.more-menu summary").click();
  await page.locator("[data-action=trash-song]").click();
  await page.goto(`${BASE}#/trash`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-action=purge-song][data-id="udi-davidi-reu-beori"]').click();
  await page.locator("[data-dialog-value=confirm]").click();
  await page.goto(`${BASE}#/settings`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /Restore hidden built-in songs \(1\)/ }).waitFor();
  await page.getByRole("button", { name: /Restore hidden built-in songs/ }).click();
  assert.match(await text(page.getByRole("button", { name: /Restore hidden built-in songs/ })), /\(0\)/);
  await page.goto(`${BASE}#/song/udi-davidi-reu-beori`, { waitUntil: "domcontentloaded" });
  await page.locator(".song-sheet-title").waitFor();
});

await testCase("E-11", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator("details.more-menu summary").click();
  await page.locator('[data-action=duplicate]').click();
  await page.locator("[data-field=name]").waitFor();
  assert.notEqual(new URL(page.url()).hash.split("/")[2], "udi-davidi-reu-beori");
});

await testCase("E-12", async (page) => {
  await pickSong(page, "udi-davidi-reu-beori");
  const menu = page.locator("details.more-menu");
  assert.equal(await menu.locator("summary").evaluate((el) => getComputedStyle(el).cursor), "pointer");
  await page.setViewportSize({ width: 390, height: 844 });
  await menu.locator("summary").click();
  assert.equal(await menu.locator(".more-menu-content").evaluate((el) => getComputedStyle(el).position), "absolute");
  const bounds = await menu.locator(".more-menu-content").evaluate((el) => {
    const { left, right } = el.getBoundingClientRect();
    return { left, right };
  });
  assert.ok(bounds.left >= 0 && bounds.right <= 390, "More menu fits the mobile viewport");
  await page.locator("h1").click();
  assert.equal(await menu.getAttribute("open"), null);
  await menu.locator("summary").click();
  await menu.locator("[data-action=add-to-setlist]").click();
  await submitPrompt(page, "More Menu QA");
  assert.match(await text(page.locator("#toasts")), /Added to More Menu QA/);
  assert.equal(await menu.getAttribute("open"), null);
  await page.goto(`${BASE}#/setlists`, { waitUntil: "domcontentloaded" });
  await page.locator(".setlist-card a").first().click();
  assert.equal(await page.locator('[data-song-id="udi-davidi-reu-beori"]').count(), 1);
});

async function enterAi(page, name = "QA AI Song") {
  await load(page, "#/new/ai");
  await page.locator('[data-ai-field="artist"]').fill("QA Artist");
  await page.locator('[data-ai-field="name"]').fill(name);
  await page.locator("[data-action=ai-start]").click();
}

async function consentOnce(page) {
  await page.locator(".dialog").waitFor();
  await page.locator("[data-consent=once]").click();
}

async function mockPollinations(page, handler = async (route) => route.fulfill({ json: pollResponse })) {
  await page.route("https://text.pollinations.ai/**", handler);
}

await testCase("A-1", async (page) => {
  const requests = [];
  await mockPollinations(page, async (route) => { requests.push(route.request().url()); await route.fulfill({ json: pollResponse }); });
  await page.route("https://**/*", async (route) => {
    if (route.request().url().includes("text.pollinations.ai")) return route.fallback();
    requests.push(route.request().url());
    return route.abort();
  });
  await enterAi(page);
  assert.equal(requests.length, 0);
  assert.match(await text(page.locator(".progress-panel")), /Waiting for your approval to contact Pollinations/);
  assert.equal(await page.locator("#aiElapsed").count(), 0);
  assert.equal(await page.locator("[data-action=ai-cancel]").count(), 0);
  assert.match(await text(page.locator(".dialog")), /This sends the artist, song name and your notes to Pollinations to generate chords\. Nothing else is sent\./);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "ai-consent-1440.png"), fullPage: false });
  await page.locator("[data-consent=once]").click();
  await page.locator('[data-field="name"]').waitFor();
});

await testCase("A-2", async (page) => {
  let requests = 0;
  await mockPollinations(page, async (route) => { requests++; await route.fulfill({ json: pollResponse }); });
  await enterAi(page, "Cancelled AI");
  await page.locator("[data-consent=cancel]").click();
  assert.equal(requests, 0);
  assert.match(await text(page.locator("#view")), /cancelled before anything was sent/i);
});

await testCase("A-3", async (page) => {
  let requests = 0;
  await mockPollinations(page, async (route) => { requests++; await route.fulfill({ json: pollResponse }); });
  await enterAi(page, "Generated Chart");
  await consentOnce(page);
  await page.locator(".ai-banner").waitFor();
  assert.match(await text(page.locator(".ai-banner")), /Generated by Pollinations/);
  assert.equal(await page.locator(".song-sheet").count(), 0);
  assert.equal(requests, 1);
});

await testCase("A-4", async (page) => {
  let puterRequests = 0;
  await page.route("https://text.pollinations.ai/**", (route) => route.fulfill({ status: 200, json: { choices: [] } }));
  await page.route("https://js.puter.com/**", (route) => { puterRequests++; return route.abort(); });
  await enterAi(page);
  await consentOnce(page);
  await page.locator(".dialog").waitFor();
  assert.match(await text(page.locator(".dialog")), /Try Puter next/);
  assert.equal(puterRequests, 0);
  await page.locator("[data-dialog-value=cancel]").click();
  assert.equal(puterRequests, 0);
});

await testCase("A-5", async (page) => {
  await mockPollinations(page, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    try { await route.fulfill({ json: pollResponse }); } catch {}
  });
  await enterAi(page);
  await consentOnce(page);
  await page.locator("[data-action=ai-cancel]").waitFor();
  await page.waitForTimeout(120);
  await page.locator("[data-action=ai-cancel]").click();
  await page.locator(".ai-add-form").waitFor();
  assert.match(await text(page.locator("#view")), /Request cancelled/);
  assert.equal(await page.locator("#aiElapsed").count(), 0);
});

await testCase("A-6", async (page) => {
  await mockPollinations(page, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    try { await route.fulfill({ json: pollResponse }); } catch {}
  });
  await enterAi(page);
  await consentOnce(page);
  await page.locator(".dialog").waitFor();
  assert.match(await text(page.locator(".dialog")), /Try Puter next/);
}, { initScript: aiInit(250) });

await testCase("A-7", async (page) => {
  await mockPollinations(page);
  await enterAi(page);
  await page.locator("[data-consent=always]").click();
  await page.locator('[data-field="name"]').waitFor();
  await page.goto(`${BASE}#/new/ai`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-action=ai-start]").click();
  await page.locator('[data-field="name"]').waitFor();
  assert.equal(await page.locator(".dialog").isVisible().catch(() => false), false);
  await page.goto(`${BASE}#/settings`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-action=revoke-consent]").first().click();
  await page.goto(`${BASE}#/new/ai`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-action=ai-start]").click();
  await page.locator("[data-consent=once]").waitFor();
});

await testCase("A-8", async (page, context) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await load(page, "#/new/ai");
  await page.locator('[data-ai-field="name"]').fill("Manual Chart");
  await page.locator("[data-action=show-manual]").click();
  await page.locator("[data-action=copy-prompt]").click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Pentatonic Column/);
  const answer = { key: "C", tuning: "Standard", bpm: 100, time: "4/4", layout: "open", rows: [{ section: "Verse", original: "C - G", pentatonic: "—" }] };
  await page.locator("[data-ai-reply]").fill(`\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``);
  await page.locator("[data-action=parse-pasted]").click();
  await page.locator('[data-field="name"]').waitFor();
  assert.match(await text(page.locator(".ai-banner")), /Manual \(pasted\)/);
  await page.goto(`${BASE}#/new/ai`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-ai-reply]").waitFor();
  await page.locator("[data-ai-reply]").fill("garbage");
  await page.locator("[data-action=parse-pasted]").click();
  assert.match(await text(page.locator("#view")), /valid chord data/i);
});

await testCase("A-9", async (page) => {
  await load(page, "#/settings");
  const key = page.locator('[data-pref-ai="key"]');
  await key.fill("qa-session-secret");
  await key.press("Tab");
  await page.reload();
  assert.equal(await page.locator('[data-pref-ai="key"]').inputValue(), "");
  await page.locator('[data-pref-ai="key"]').fill("qa-remembered-secret");
  await page.locator('[data-pref-ai="keyRemembered"]').check();
  await page.reload();
  assert.equal(await page.locator('[data-pref-ai="key"]').inputValue(), "qa-remembered-secret");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("[data-action=export-library]").click()
  ]);
  const stream = await download.createReadStream();
  let json = "";
  for await (const chunk of stream) json += chunk.toString();
  assert.equal(json.includes("qa-remembered-secret"), false);
  await page.locator("[data-action=forget-key]").click();
  assert.equal(await page.locator('[data-pref-ai="key"]').inputValue(), "");
});

await testCase("A-10", async (page) => {
  await mockPollinations(page);
  await enterAi(page, "Verify Me");
  await consentOnce(page);
  await page.locator('[data-field="verified"]').check();
  await page.locator("[data-action=save-song]").click();
  await page.locator(".song-sheet-title").waitFor();
  assert.doesNotMatch(await text(page.locator(".song-sheet")), /AI generated/);
});

await testCase("P-1", async (page) => {
  await load(page, "#/setlists");
  await page.locator("[data-action=new-setlist]").first().click();
  await submitPrompt(page, "Friday");
  await page.locator("h1").filter({ hasText: "Friday" }).waitFor();
  const listId = new URL(page.url()).hash.split("/").at(-1);
  await page.locator('[data-action=setlist-add]').nth(0).click();
  await page.locator('[data-action=setlist-add]').nth(1).click();
  await page.locator('[data-action=setlist-add]').nth(2).click();
  await page.locator('[data-action=setlist-move][data-step="1"]').first().click();
  await page.locator("[data-action=rename-setlist]").click();
  await submitPrompt(page, "Friday Revised");
  await page.reload();
  assert.match(await text(page.locator("h1").first()), /Friday Revised/);
  assert.equal(await page.locator(".setlist-row").count(), 3);
  assert.ok(listId);
});

await testCase("P-2", async (page) => {
  await load(page, "#/setlists");
  await page.locator("[data-action=new-setlist]").first().click();
  await submitPrompt(page, "Play Test");
  await page.locator("[data-action=setlist-add]").first().click();
  await page.locator("[data-action=setlist-add]").nth(1).click();
  await page.locator("a[href$='/play/1']").click();
  assert.match(new URL(page.url()).hash, /\/play\/1$/);
  assert.match(await text(page.locator(".sheet-position")), /1 \/ 2/);
  await page.locator(".sheet-navigation a").last().click();
  assert.match(new URL(page.url()).hash, /\/play\/2$/);
  await page.locator("[data-action=stage-mode]").click();
  assert.equal(await page.locator("#stageControls").isVisible(), true);
});

await testCase("P-3", async (page) => {
  await load(page, "#/setlists");
  await page.locator("[data-action=new-setlist]").first().click();
  await submitPrompt(page, "Skip Trash");
  const setlistId = new URL(page.url()).hash.split("/")[2];
  await page.locator("[data-action=setlist-add]").first().click();
  const id = await page.locator(".setlist-row").first().getAttribute("data-song-id");
  await page.goto(`${BASE}#/song/${id}`, { waitUntil: "domcontentloaded" });
  await page.locator("details.more-menu summary").click();
  await page.locator("[data-action=trash-song]").click();
  await page.goto(`${BASE}#/setlist/${setlistId}/play/1`, { waitUntil: "domcontentloaded" });
  assert.match(await text(page.locator("#view")), /outside the available songs|not found/i);
});

await testCase("P-4", async (page) => {
  await load(page, "#/song/udi-davidi-reu-beori");
  await page.locator("details.more-menu summary").click();
  await page.locator("[data-action=print-song]").click();
  assert.ok((await text(page.locator("#printHost"))).includes(byId("udi-davidi-reu-beori").name));
  await page.goto(`${BASE}#/setlists`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-action=new-setlist]").first().click();
  await submitPrompt(page, "Print Friday");
  await page.locator("[data-action=setlist-add]").first().click();
  await page.locator("[data-action=print-setlist]").click();
  assert.match(await text(page.locator("#printHost")), /Print Friday/);
  await page.goto(`${BASE}#/settings`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-action=print-book]").click();
  const book = await text(page.locator("#printHost"));
  assert.match(book, /Contents/);
  assert.match(book, /1\. Hebrew Songs/);
  assert.match(book, /2\. English Songs/);
  assert.equal(await page.locator("#printHost .print-song").count(), 47);
}, { initScript: aiInit() });

await testCase("P-5", async (page) => {
  await load(page, "#/new");
  await page.locator("[data-field=artist]").fill("Backup Artist");
  await page.locator("[data-field=name]").fill("Backup Song");
  await page.locator("[data-action=save-song]").click();
  await page.locator(".song-sheet-title").waitFor();
  const backupId = new URL(page.url()).hash.split("/")[2];
  await page.locator("[data-action=favorite]").click();
  await pickSong(page, "udi-davidi-reu-beori");
  await page.locator("[data-action=transpose][data-step='1']").click();
  await page.locator(".transpose-count").filter({ hasText: "+1" }).waitFor();
  await page.locator("[data-action=edit-song]").click();
  const chord = await page.locator('[data-row-field="original"]').first().inputValue();
  await page.locator('[data-row-field="original"]').first().fill(`${chord} Backup`);
  await page.locator("[data-action=save-song]").click();
  await page.locator(".song-sheet-title").waitFor();
  await page.goto(`${BASE}#/setlists`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-action=new-setlist]").first().click();
  await submitPrompt(page, "Backup Set");
  await page.locator("[data-action=setlist-add]").first().click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.goto(`${BASE}#/settings`, { waitUntil: "domcontentloaded" }).then(() => page.locator("[data-action=export-library]").click())
  ]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  await page.locator("[data-action=reset-library]").click();
  await submitPrompt(page, "RESET");
  await page.goto(`${BASE}#/settings`, { waitUntil: "domcontentloaded" });
  await page.setInputFiles("[data-import-file]", { name: "backup.json", mimeType: "application/json", buffer: bytes });
  await page.locator("[data-action=apply-import][data-mode=replace]").click();
  await page.locator("[data-dialog-value=confirm]").click();
  await page.goto(`${BASE}#/english`, { waitUntil: "domcontentloaded" });
  assert.ok(await page.getByRole("link", { name: "Backup Song" }).count());
  await pickSong(page, "udi-davidi-reu-beori");
  assert.match(await text(page.locator(".song-sheet")), /Edited/);
  assert.equal(await text(page.locator(".transpose-count")), "+1");
  await page.goto(`${BASE}#/`, { waitUntil: "domcontentloaded" });
  assert.equal(await page.locator(`.song-card button[data-id="${backupId}"]`).getAttribute("aria-pressed"), "true");
  await page.goto(`${BASE}#/setlists`, { waitUntil: "domcontentloaded" });
  assert.ok(await page.getByRole("link", { name: "Backup Set" }).count());
});

await testCase("P-6", async (page) => {
  const one = byId("udi-davidi-reu-beori");
  const two = byId("udi-davidi-tachshov-tov");
  for (const [song, suffix] of [[one, "local"], [two, "local"]]) {
    await pickSong(page, song.id);
    await page.locator('[data-action=edit-song]').click();
    await page.locator('[data-field="name"]').fill(`${song.name} ${suffix}`);
    await page.locator("[data-action=save-song]").click();
    await page.locator(".song-sheet-title").waitFor();
  }
  const newer = { ...one, name: `${one.name} imported new`, createdAt: 0, updatedAt: Date.now() + 100000 };
  const older = { ...two, name: `${two.name} imported old`, createdAt: 0, updatedAt: 0 };
  const added = { ...one, id: "qa-new-import", name: "Imported new song", createdAt: Date.now(), updatedAt: Date.now() };
  const bad = { ...one, id: "bad-import", name: "", updatedAt: 1 };
  const payload = { format: "songbook-export", version: 1, exportedAt: Date.now(), songs: [newer, older, added, bad] };
  await page.goto(`${BASE}#/settings`, { waitUntil: "domcontentloaded" });
  await page.setInputFiles("[data-import-file]", {
    name: "merge.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(payload))
  });
  const preview = await text(page.locator("#importPreview"));
  assert.match(preview, /1 added/);
  assert.match(preview, /1 updated/);
  assert.match(preview, /1 skipped/);
  assert.match(preview, /1 invalid/);
  await page.locator("[data-action=apply-import][data-mode=merge]").click();
  await pickSong(page, one.id);
  assert.equal(await text(page.locator(".song-sheet-title")), newer.name);
  await pickSong(page, two.id);
  assert.equal(await text(page.locator(".song-sheet-title")), `${two.name} local`);
});

await testCase("P-7", async (page) => {
  await load(page, "#/settings");
  const files = [
    { name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("nope") },
    { name: "wrong.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "not-songbook", songs: [] })) },
    { name: "large.json", mimeType: "application/json", buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 32) }
  ];
  for (const file of files) {
    await page.setInputFiles("[data-import-file]", file);
    await page.locator("#toasts").waitFor();
    assert.ok((await text(page.locator("#toasts"))).length);
  }
  assert.equal(await page.locator("#importPreview").textContent(), "");
});

await testCase("P-8", async (page) => {
  await load(page, "#/settings");
  await page.locator('[data-pref=theme]').selectOption("dark");
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "dark-settings-1440.png"), fullPage: false });
  const ratios = [];
  for (const theme of ["dark", "light"]) {
    if (theme === "light") {
      await page.goto(`${BASE}#/settings`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-pref=theme]').selectOption("light");
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    }
    await page.goto(`${BASE}#/song/udi-davidi-reu-beori`, { waitUntil: "domcontentloaded" });
    await page.locator(".chord-cell").first().waitFor();
    if (theme === "dark") {
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(SHOTS, "dark-song-1440.png"), fullPage: false });
    }
    const fixture = await page.evaluate(() => {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "Badge";
      document.body.append(badge);
      const muted = document.createElement("span");
      muted.className = "muted";
      muted.textContent = "Muted text";
      document.body.append(muted);
      const banner = document.createElement("div");
      banner.className = "banner contrast-banner";
      banner.textContent = "Storage notice";
      document.querySelector("#banner").append(banner);
      const danger = document.createElement("button");
      danger.className = "button button-danger";
      danger.textContent = "Danger";
      document.body.append(danger);
      for (const [state, pressed] of [["on", "true"], ["off", "false"]]) {
        const toggle = document.createElement("button");
        toggle.className = `chip contrast-toggle-${state}`;
        toggle.setAttribute("aria-pressed", pressed);
        toggle.textContent = `Pulse sound ${state}`;
        document.body.append(toggle);
      }
      return true;
    });
    assert.equal(fixture, true);
    const contrast = async (selector, label) => {
      const result = await page.locator(selector).first().evaluate((el) => {
        const rgb = (value) => {
          const match = value.match(/[\d.]+/g);
          return match ? [Number(match[0]), Number(match[1]), Number(match[2]), match[3] === undefined ? 1 : Number(match[3])] : null;
        };
        const composite = (front, back) => front.slice(0, 3).map((channel, index) => channel * front[3] + back[index] * (1 - front[3]));
        const background = (element) => {
          for (let current = element; current; current = current.parentElement) {
            const color = rgb(getComputedStyle(current).backgroundColor);
            if (color && color[3] > 0) {
              if (color[3] === 1) return color.slice(0, 3);
              const below = background(current.parentElement);
              return composite(color, below);
            }
          }
          return [255, 255, 255];
        };
        const luminance = (color) => color.slice(0, 3).map((channel) => {
          const value = channel / 255;
          return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
        const style = getComputedStyle(el);
        const foreground = rgb(style.color);
        const bg = background(el);
        const ratio = (Math.max(luminance(foreground), luminance(bg)) + .05) / (Math.min(luminance(foreground), luminance(bg)) + .05);
        const size = Number.parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number.parseInt(style.fontWeight, 10) >= 700);
        return { ratio: Number(ratio.toFixed(2)), minimum: large ? 3 : 4.5 };
      });
      ratios.push({ element: label, theme, ...result });
      assert.ok(result.ratio >= result.minimum, `${label} ${theme} contrast ${result.ratio}:1 < ${result.minimum}:1`);
    };
    for (const [selector, label] of [
      ["body", "Body text"], [".muted", "Muted text"], [".song-sheet .button", "Button"],
      [".button-primary", "Primary button"], [".button-danger", "Danger button"],
      [".sidebar-tab:first-child", "Selected tab"], [".sidebar-tab:nth-child(2)", "Unselected tab"],
      [".badge", "Badge"], [".chord-cell", "Chord cell"], [".capo-hint", "Capo hint"], [".contrast-banner", "Banner"],
      [".contrast-toggle-on", "Toggle on"], [".contrast-toggle-off", "Toggle off"]
    ]) await contrast(selector, label);
    await page.evaluate(() => {
      document.querySelector(".badge")?.remove();
      document.querySelector("body > .muted")?.remove();
      document.querySelector(".contrast-banner")?.remove();
      document.querySelector(".button-danger")?.remove();
      document.querySelector(".contrast-toggle-on")?.remove();
      document.querySelector(".contrast-toggle-off")?.remove();
    });
  }
  console.log(`P-8 contrast ratios ${JSON.stringify(ratios)}`);
});

await testCase("P-9", async (page, context) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await load(page, "#/settings");
  assert.match(await text(page.locator(".settings-section").nth(3)), appVersionPattern);
  await page.locator("details").filter({ hasText: "Master prompt" }).locator("summary").click();
  await page.locator("[data-action=copy-master-prompt]").click();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(prompt, /here\]\n\n\* Pentatonic/);
});

await testCase("X-1", async (page, context) => {
  await load(page);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15000 }).catch(async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15000 });
  });
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#view h1").waitFor();
  await page.goto(`${BASE}#/song/udi-davidi-reu-beori`, { waitUntil: "domcontentloaded" });
  assert.equal(await text(page.locator(".song-sheet-title")), byId("udi-davidi-reu-beori").name);
}, { serviceWorkers: "allow" });

await testCase("X-2", async (page, context) => {
  const workerRequests = [];
  const serverLogs = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/sw.js")) workerRequests.push(request.url());
  });
  const tempRoot = mkdtempSync(join(tmpdir(), "sb-x2-"));
  const appCopy = join(tempRoot, "sb");
  mkdirSync(appCopy, { recursive: true });
  for (const folder of ["js", "css", "assets", "data"]) cpSync(join(ROOT, folder), join(appCopy, folder), { recursive: true });
  cpSync(join(ROOT, "index.html"), join(appCopy, "index.html"));
  cpSync(join(ROOT, "manifest.webmanifest"), join(appCopy, "manifest.webmanifest"));
  cpSync(join(ROOT, "sw.js"), join(appCopy, "sw.js"));
  const workerFile = join(appCopy, "sw.js");
  const port = await availablePort();
  const tempBase = `http://127.0.0.1:${port}/sb/`;
  const server = spawn("python3", ["-u", "-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", tempRoot], { stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => serverLogs.push(chunk.toString().trim()));
  server.stderr.on("data", (chunk) => serverLogs.push(chunk.toString().trim()));
  try {
    let ready = false;
    for (let retry = 0; retry < 40; retry++) {
      try {
        const response = await fetch(tempBase);
        if (response.status === 200) { ready = true; break; }
      } catch {}
      if (server.exitCode !== null) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(ready, `temporary server failed to start: ${serverLogs.join(" | ")}`);
    await page.goto(tempBase, { waitUntil: "domcontentloaded" });
    await page.locator("#view h1").waitFor();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 });
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      window.__workerLifecycle = [];
      const snapshot = (event) => window.__workerLifecycle.push({
        event,
        installing: registration.installing?.state || null,
        waiting: registration.waiting?.state || null,
        active: registration.active?.state || null,
        controller: navigator.serviceWorker.controller?.scriptURL || null
      });
      const observe = (worker) => worker?.addEventListener("statechange", () => snapshot("statechange"));
      registration.addEventListener("updatefound", () => {
        snapshot("updatefound");
        observe(registration.installing);
      });
      navigator.serviceWorker.addEventListener("controllerchange", () => snapshot("controllerchange"));
      snapshot("initial");
    });
    const sourceWorker = readFileSync(workerFile, "utf8");
    const updatedVersion = `${serviceWorkerVersion}-e2e`;
    const updatedWorker = sourceWorker.replace(`const VERSION = "${serviceWorkerVersion}"`, `const VERSION = "${updatedVersion}"`);
    assert.notEqual(updatedWorker, sourceWorker, "service worker version marker was not replaced");
    writeFileSync(workerFile, `${updatedWorker}\n `);
    const updatedAt = new Date(Date.now() + 3000);
    utimesSync(workerFile, updatedAt, updatedAt);
    const servedWorker = await fetch(`${tempBase}sw.js`, { cache: "no-store" }).then((response) => response.text());
    assert.match(servedWorker, new RegExp(`const VERSION = "${escapeRegex(updatedVersion)}"`));
    serverLogs.length = 0;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.locator("#banner").getByText(/new version is ready/i).waitFor({ timeout: 20000 }).catch(async (error) => {
      const state = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return {
          lifecycle: window.__workerLifecycle,
          installing: registration.installing?.state || null,
          waiting: registration.waiting?.state || null,
          active: registration.active?.state || null,
          controller: navigator.serviceWorker.controller?.scriptURL || null
        };
      });
      const workerFetches = serverLogs.filter((line) => line.includes("GET /sb/sw.js"));
      console.log(`X-2 registration diagnostics ${JSON.stringify({ state, workerRequests, workerFetches })}`);
      throw error;
    });
    const lifecycle = await page.evaluate(() => window.__workerLifecycle);
    const workerFetches = serverLogs.filter((line) => line.includes("GET /sb/sw.js"));
    console.log(`X-2 update evidence ${JSON.stringify({ lifecycle, workerFetches })}`);
    await page.locator("[data-action=reload-update]").click();
    await page.locator("#view h1").waitFor();
  } finally {
    server.kill();
    if (server.exitCode === null) await new Promise((resolve) => server.once("exit", resolve));
    rmSync(tempRoot, { recursive: true, force: true });
  }
}, { serviceWorkers: "allow", expectBanner: true });

await testCase("X-3", async (page, context) => {
  await context.addInitScript(() => {
    localStorage.setItem("songbook.custom.v1", JSON.stringify([{
      id: "qa-old-song", title: "QA Artist - Migrated Song", category: "english",
      key: "C", tuning: "Standard", bpm: 100, time: "4/4", layout: "open",
      rows: [{ section: "Verse", original: "C - G", pentatonic: "C | Pos 1" }]
    }]));
    localStorage.setItem("songbook.removed.v1", JSON.stringify(["acdc-highway-to-hell"]));
    localStorage.setItem("songbook.transpose.v1", JSON.stringify({ "udi-davidi-reu-beori": 2 }));
    localStorage.setItem("songbook.theme.v1", "dark");
    localStorage.setItem("songbook.easy.v1", "1");
  });
  await load(page);
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await page.goto(`${BASE}#/song/udi-davidi-reu-beori`, { waitUntil: "domcontentloaded" });
  assert.equal(await text(page.locator(".transpose-count")), "+2");
  assert.equal(await page.evaluate(() => localStorage.getItem("songbook.theme.v1")), "dark");
  await page.goto(`${BASE}#/english`, { waitUntil: "domcontentloaded" });
  assert.ok(await page.getByRole("link", { name: /Migrated Song/ }).count());
  assert.equal(await page.locator('.song-card a[data-song-id="acdc-highway-to-hell"]').count(), 0);
});

await testCase("X-4", async (page, context) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { configurable: true, value: undefined });
    localStorage.setItem("songbook2:kv:prefs", "{corrupt");
    localStorage.setItem("songbook2:songs:corrupt", "{corrupt");
  });
  await load(page);
  assert.match(await text(page.locator("#banner")), /localStorage/);
  await page.goto(`${BASE}#/hebrew`, { waitUntil: "domcontentloaded" });
  assert.equal(await page.locator(".song-card").count(), 21);
}, { expectBanner: true });

await testCase("X-5", async (page) => {
  const urls = [];
  page.on("request", (request) => urls.push(request.url()));
  await load(page);
  await page.locator("#searchInput").fill("C#");
  await page.locator(".view-header h1").waitFor();
  const base = new URL(BASE);
  assert.ok(urls.length);
  for (const value of urls) {
    const url = new URL(value);
    assert.equal(url.origin, base.origin, `external request: ${url.href}`);
    assert.ok(url.pathname.startsWith("/sb/"), `request escaped sub-path: ${url.pathname}`);
  }
  assert.equal(urls.some((url) => /fonts\.googleapis|cdn/i.test(url)), false);
});

await testCase("X-6", async (page) => {
  await load(page);
  const controls = await page.locator("a[href],button,input,select,textarea,summary").evaluateAll((nodes) =>
    nodes.filter((el) => {
      const style = getComputedStyle(el);
      return style.display !== "none" && style.visibility !== "hidden" && !el.disabled && !el.closest("[inert]");
    }).map((el) => ({
      label: el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent.trim() || el.labels?.[0]?.textContent.trim(),
      tag: el.tagName
    }))
  );
  assert.ok(controls.length > 10);
  assert.ok(controls.every((control) => control.label), `unlabelled controls: ${JSON.stringify(controls.filter((control) => !control.label))}`);
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    const style = getComputedStyle(el);
    return { tag: el.tagName, ring: style.outlineStyle !== "none" || style.boxShadow !== "none" };
  });
  assert.ok(["A", "BUTTON", "INPUT"].includes(focused.tag));
  assert.equal(focused.ring, true);
  await pickSong(page, "udi-davidi-reu-beori");
  await page.screenshot({ path: join(SHOTS, "focus-song.png"), fullPage: true });
  assert.ok(await page.locator('.sidebar-song[aria-current="page"]').count());
  assert.ok(await page.locator('[role="tab"][aria-selected="true"]').count());
  await page.goto(`${BASE}#/new`, { waitUntil: "domcontentloaded" });
  await page.screenshot({ path: join(SHOTS, "focus-editor.png"), fullPage: true });
  await page.locator("[data-action=toggle-paste]").focus();
  const ring = await page.locator("[data-action=toggle-paste]").evaluate((el) => getComputedStyle(el).boxShadow);
  assert.notEqual(ring, "none");
});

await testCase("X-7", async (page) => {
  const started = Date.now();
  await load(page);
  const firstViewMs = Date.now() - started;
  assert.ok(firstViewMs < 1500, `first view ${firstViewMs}ms`);
  const searchMs = await page.evaluate(async () => {
    const input = document.querySelector("#searchInput");
    const start = performance.now();
    input.value = "davidi";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });
  assert.ok(searchMs < 50, `search render ${searchMs.toFixed(1)}ms`);
});

await testCase("S-13 English screenshot", async (page) => {
  await pickSong(page, "acdc-highway-to-hell");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "song-en-1440.png"), fullPage: false });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "song-en-375.png"), fullPage: false });
});

await browser.close();
const failed = results.filter((item) => item.result !== "PASS");
writeFileSync(join(SHOTS, "results.json"), JSON.stringify(results, null, 2));
console.log(`SQA summary: ${results.length - failed.length}/${results.length} PASS, ${failed.length} FAIL`);
if (failed.length) process.exitCode = 1;
