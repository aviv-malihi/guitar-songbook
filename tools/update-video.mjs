#!/usr/bin/env node
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const catalogPath = resolve(ROOT, "data/songs.json");
const swPath = resolve(ROOT, "sw.js");
const configPath = resolve(ROOT, "js/config.js");

const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
const songMap = new Map(catalog.songs.map((s) => [s.id, s]));
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(question, (ans) => { rl.close(); res(ans.trim()); }));
}

function checkYouTubeUrl(url, label) {
  if (!url) return;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || !YOUTUBE_HOSTS.has(u.hostname)) {
      throw new Error(`${label} must be an https:// YouTube link (e.g. https://www.youtube.com/watch?v=... or https://youtu.be/...)`);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

async function main() {
  console.log("=== Add / Update YouTube Links ===");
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

  const song = songMap.get(songId);
  console.log("");
  if (song.videoUrl) console.log(`Current video URL: ${song.videoUrl}`);
  let videoUrl = await ask("Official video YouTube URL (leave empty to keep current / clear): ");
  if (!videoUrl && song.videoUrl) videoUrl = song.videoUrl;

  if (song.backingUrl) console.log(`Current backing URL: ${song.backingUrl}`);
  let backingUrl = await ask("Backing track YouTube URL (leave empty to keep current / clear): ");
  if (!backingUrl && song.backingUrl) backingUrl = song.backingUrl;

  checkYouTubeUrl(videoUrl, "Official video");
  checkYouTubeUrl(backingUrl, "Backing track");

  // 1. Update data/songs.json
  if (videoUrl) song.videoUrl = videoUrl; else delete song.videoUrl;
  if (backingUrl) song.backingUrl = backingUrl; else delete song.backingUrl;
  writeFileSync(catalogPath, JSON.stringify(catalog, null, 1) + "\n");
  console.log(`Updated links in data/songs.json for "${songId}"`);

  // 2. Bump version (patch)
  let config = readFileSync(configPath, "utf8");
  let sw = readFileSync(swPath, "utf8");
  const currentVersion = config.match(/APP_VERSION = "([^"]+)"/)[1];
  const parts = currentVersion.split(".").map(Number);
  parts[2] = (parts[2] || 0) + 1;
  const nextVersion = parts.join(".");
  config = config.replace(`APP_VERSION = "${currentVersion}"`, `APP_VERSION = "${nextVersion}"`);
  sw = sw.replace(`VERSION = "${currentVersion}"`, `VERSION = "${nextVersion}"`);

  writeFileSync(configPath, config);
  writeFileSync(swPath, sw);
  console.log(`Bumped app version: ${currentVersion} -> ${nextVersion}`);

  // 3. Run tests
  console.log("Running npm test...");
  execSync("npm test", { cwd: ROOT, stdio: "inherit" });

  console.log("");
  console.log(`Done! YouTube links for "${songId}" updated and verified.`);
  console.log("Run git commands when ready:");
  console.log("  git status");
  console.log("  git add data/songs.json sw.js js/config.js");
  console.log(`  git commit -m "Update YouTube links for ${songId}"`);
}

main().catch((err) => {
  console.error("Failed:", err.message);
  process.exit(1);
});
