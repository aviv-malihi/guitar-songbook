import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_VERSION } from "../js/config.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(join(root, file), "utf8");
const walk = (directory) => readdirSync(join(root, directory)).flatMap((name) => {
  const path = join(directory, name);
  return statSync(join(root, path)).isDirectory() ? walk(path) : [path.replace(/\\/g, "/")];
});

test("service worker version matches the app", () => {
  const sw = read("sw.js");
  const version = sw.match(/const VERSION = ["']([^"']+)["']/)?.[1];
  assert.equal(version, APP_VERSION);
});

test("service worker precache exactly covers the static app files", () => {
  const sw = read("sw.js");
  const block = sw.match(/const PRECACHE = \[([\s\S]*?)\];/)?.[1];
  assert.ok(block, "PRECACHE array exists");
  const cached = [...block.matchAll(/["']([^"']+)["']/g)].map((match) => match[1].replace(/^\.\//, ""));
  const actual = [
    "",
    "index.html",
    "manifest.webmanifest",
    ...["js", "css", "assets", "data"].flatMap(walk)
  ];
  assert.deepEqual([...cached].sort(), [...actual].sort());
});

test("HTML injection sinks exist only in js/ui/html.js", () => {
  const files = walk("js").filter((file) => file.endsWith(".js"));
  const sinks = /\b(?:innerHTML|insertAdjacentHTML|outerHTML)\b/;
  const offenders = files.filter((file) => file !== "js/ui/html.js" && sinks.test(read(file)));
  assert.deepEqual(offenders, []);
});

test("templates and shell contain no inline styles or scripts", () => {
  const templateFiles = walk("js/ui").filter((file) => file.endsWith(".js"));
  const offenders = templateFiles.filter((file) => /\sstyle\s*=/i.test(read(file)));
  assert.deepEqual(offenders, []);
  const index = read("index.html");
  assert.equal(/\sstyle\s*=/i.test(index), false);
  assert.equal(/<script\b(?![^>]*\bsrc\s*=)[^>]*>/i.test(index), false);
});

test("CSP allows privacy-enhanced YouTube embeds", () => {
  const index = read("index.html");
  assert.match(index, /frame-src[^"]*https:\/\/www\.youtube-nocookie\.com/);
});

test("AI parsing uses static imports in the app entrypoint", () => {
  assert.equal(/import\s*\(\s*["'][^"']*core\/ai-parse\.js/.test(read("js/app.js")), false);
});

test("route views follow the render, mount, actions, input, change interface", async () => {
  const { view: home } = await import("../js/ui/views/home.js");
  const { view: library } = await import("../js/ui/views/library.js");
  const { view: song } = await import("../js/ui/views/song.js");
  const { view: editor } = await import("../js/ui/views/editor.js");
  const { view: aiAdd } = await import("../js/ui/views/ai-add.js");
  const { view: setlists } = await import("../js/ui/views/setlists.js");
  const { view: setlist } = await import("../js/ui/views/setlist.js");
  const { view: settings } = await import("../js/ui/views/settings.js");
  const { view: trash } = await import("../js/ui/views/trash.js");
  const { view: notFound } = await import("../js/ui/views/not-found.js");
  for (const view of [home, library, song, editor, aiAdd, setlists, setlist, settings, trash, notFound]) {
    assert.equal(typeof view.render, "function");
    assert.equal(typeof view.mount, "function");
    assert.ok(view.actions && typeof view.actions === "object");
    assert.equal(typeof view.input, "function");
    assert.equal(typeof view.change, "function");
  }
});
