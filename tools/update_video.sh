#!/usr/bin/env bash
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "=== Add / Update YouTube Links ==="
echo "Examples: the-beatles-let-it-be, eagles-hotel-california, metallica-nothing-else-matters"
read -rp "Enter song ID: " SONG_ID
SONG_ID="$(echo "$SONG_ID" | tr -d '[:space:]')"

if [ -z "$SONG_ID" ]; then
  echo "Error: song ID cannot be empty."
  exit 1
fi

EXISTS="$(node -e "const d=require('./data/songs.json'); console.log(d.songs.some(s => s.id === '$SONG_ID') ? 'yes' : 'no');")"
if [ "$EXISTS" != "yes" ]; then
  echo "Error: song ID '$SONG_ID' not found in data/songs.json."
  echo "Matching songs:"
  node -e "const d=require('./data/songs.json'); const q='$SONG_ID'.toLowerCase(); d.songs.filter(s => s.id.includes(q)).forEach(s => console.log('  ' + s.id));"
  exit 1
fi

CURRENT_VIDEO="$(node -e "const d=require('./data/songs.json'); const s=d.songs.find(s=>s.id==='$SONG_ID'); console.log(s.videoUrl || '');")"
CURRENT_BACKING="$(node -e "const d=require('./data/songs.json'); const s=d.songs.find(s=>s.id==='$SONG_ID'); console.log(s.backingUrl || '');")"

echo ""
if [ -n "$CURRENT_VIDEO" ]; then
  echo "Current video URL: $CURRENT_VIDEO"
fi
read -rp "Official video YouTube URL (leave empty to keep current / clear): " VIDEO_URL
VIDEO_URL="$(echo "$VIDEO_URL" | tr -d '[:space:]')"

if [ -z "$VIDEO_URL" ] && [ -n "$CURRENT_VIDEO" ]; then
  VIDEO_URL="$CURRENT_VIDEO"
fi

if [ -n "$CURRENT_BACKING" ]; then
  echo "Current backing URL: $CURRENT_BACKING"
fi
read -rp "Backing track YouTube URL (leave empty to keep current / clear): " BACKING_URL
BACKING_URL="$(echo "$BACKING_URL" | tr -d '[:space:]')"

if [ -z "$BACKING_URL" ] && [ -n "$CURRENT_BACKING" ]; then
  BACKING_URL="$CURRENT_BACKING"
fi

node -e "
const fs = require('fs');
const id = '$SONG_ID';
const videoUrl = '$VIDEO_URL';
const backingUrl = '$BACKING_URL';

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
function checkUrl(url, label) {
  if (!url) return;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !YOUTUBE_HOSTS.has(u.hostname)) {
      throw new Error(label + ' must be an https:// YouTube link');
    }
  } catch (err) {
    console.error('Error: ' + err.message);
    process.exit(1);
  }
}
checkUrl(videoUrl, 'Official video');
checkUrl(backingUrl, 'Backing track');

// 1. Update data/songs.json
const catPath = 'data/songs.json';
const cat = JSON.parse(fs.readFileSync(catPath, 'utf8'));
const song = cat.songs.find(s => s.id === id);
if (videoUrl) song.videoUrl = videoUrl; else delete song.videoUrl;
if (backingUrl) song.backingUrl = backingUrl; else delete song.backingUrl;
fs.writeFileSync(catPath, JSON.stringify(cat, null, 1) + '\n');

// 2. Bump version (patch)
const cfgPath = 'js/config.js';
const swPath = 'sw.js';
let cfg = fs.readFileSync(cfgPath, 'utf8');
let sw = fs.readFileSync(swPath, 'utf8');
const curV = cfg.match(/APP_VERSION = \"([^\"]+)\"/)[1];
const parts = curV.split('.').map(Number);
parts[2] = (parts[2] || 0) + 1;
const nextV = parts.join('.');
cfg = cfg.replace('APP_VERSION = \"' + curV + '\"', 'APP_VERSION = \"' + nextV + '\"');
sw = sw.replace('VERSION = \"' + curV + '\"', 'VERSION = \"' + nextV + '\"');

fs.writeFileSync(cfgPath, cfg);
fs.writeFileSync(swPath, sw);
console.log('Bumped app version: ' + curV + ' -> ' + nextV);
"

echo "Running tests..."
npm test

echo ""
echo "Done! YouTube links for '$SONG_ID' updated and tested."
echo "Run git commands when ready:"
echo "  git status"
echo "  git add data/songs.json sw.js js/config.js"
echo "  git commit -m \"Update YouTube links for $SONG_ID\""
