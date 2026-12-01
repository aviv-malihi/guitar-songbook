#!/usr/bin/env node
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const catalogPath = resolve(ROOT, "data/songs.json");
const swPath = resolve(ROOT, "sw.js");
const configPath = resolve(ROOT, "js/config.js");

const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
const songMap = new Map(catalog.songs.map((s) => [s.id, s]));

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(question, (ans) => { rl.close(); res(ans.trim()); }));
}

function readAllStdin() {
  return new Promise((res) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => { res(data); });
  });
}

async function main() {
  console.log("=== Add / Update Lyrics ===");
  console.log("Examples: the-beatles-let-it-be, eagles-hotel-california, metallica-nothing-else-matters");

  let songId = process.argv[2]?.trim();
  if (!songId) {
    songId = await ask("Enter song ID: ");
  }

  if (!songId) {
    console.error("Error: song ID cannot be empty.");
    process.exit(1);
  }

  if (!songMap.has(songId)) {
    console.error(`Error: song ID "${songId}" not found in data/songs.json.`);
    const query = songId.toLowerCase();
    const matches = catalog.songs.filter((s) => s.id.includes(query)).map((s) => s.id);
    if (matches.length) {
      console.log("Matching songs:");
      matches.forEach((m) => console.log(`  ${m}`));
    }
    process.exit(1);
  }

  console.log("");
  console.log(`Paste the lyrics for "${songId}" below.`);
  console.log("When finished, press Enter, then Ctrl+D (EOF):");
  console.log("------------------------------------------------");

  const rawLyrics = await readAllStdin();
  const lyrics = rawLyrics.trim();
  console.log("------------------------------------------------");

  if (!lyrics) {
    console.error("Error: no lyrics provided.");
    process.exit(1);
  }

  // 1. Write data/lyrics/<songId>.txt
  const lyricsDir = resolve(ROOT, "data/lyrics");
  if (!existsSync(lyricsDir)) mkdirSync(lyricsDir, { recursive: true });
  const lyricsFile = resolve(lyricsDir, `${songId}.txt`);
  writeFileSync(lyricsFile, lyrics + "\n");
  console.log(`Saved lyrics to data/lyrics/${songId}.txt`);

  // 2. Set hasLyrics in data/songs.json
  const song = songMap.get(songId);
  song.hasLyrics = true;
  writeFileSync(catalogPath, JSON.stringify(catalog, null, 1) + "\n");

  // 3. Add to sw.js PRECACHE if missing
  let sw = readFileSync(swPath, "utf8");
  const entry = `  "./data/lyrics/${songId}.txt",`;
  if (!sw.includes(entry)) {
    sw = sw.replace(/(\n\s*"\.\/data\/songs\.json",)/, `\n${entry}$1`);
  }

  // 4. Bump version (patch)
  let config = readFileSync(configPath, "utf8");
  const currentVersion = config.match(/APP_VERSION = "([^"]+)"/)[1];
  const parts = currentVersion.split(".").map(Number);
  parts[2] = (parts[2] || 0) + 1;
  const nextVersion = parts.join(".");
  config = config.replace(`APP_VERSION = "${currentVersion}"`, `APP_VERSION = "${nextVersion}"`);
  sw = sw.replace(`VERSION = "${currentVersion}"`, `VERSION = "${nextVersion}"`);

  writeFileSync(configPath, config);
  writeFileSync(swPath, sw);
  console.log(`Bumped app version: ${currentVersion} -> ${nextVersion}`);

  // 5. Run tests
  console.log("Running npm test...");
  execSync("npm test", { cwd: ROOT, stdio: "inherit" });

  console.log("");
  console.log(`Done! Lyrics for "${songId}" added and verified.`);
  console.log("Run git commands when ready:");
  console.log("  git status");
  console.log("  git add data/ sw.js js/config.js");
  console.log(`  git commit -m "Add lyrics for ${songId}"`);
}

main().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
