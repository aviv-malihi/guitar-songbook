#!/usr/bin/env bash
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "=== Add / Update Lyrics ==="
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

echo ""
echo "Paste the lyrics for '$SONG_ID' below."
echo "When finished, press Enter, then Ctrl+D (EOF):"
echo "------------------------------------------------"
LYRICS="$(cat)"
echo "------------------------------------------------"

if [ -z "$(echo "$LYRICS" | tr -d '[:space:]')" ]; then
  echo "Error: no lyrics provided."
  exit 1
fi

mkdir -p data/lyrics
echo "$LYRICS" > "data/lyrics/${SONG_ID}.txt"
echo "Saved to data/lyrics/${SONG_ID}.txt"

node -e "
const fs = require('fs');
const id = '$SONG_ID';

// 1. Update data/songs.json
const catPath = 'data/songs.json';
const cat = JSON.parse(fs.readFileSync(catPath, 'utf8'));
const song = cat.songs.find(s => s.id === id);
song.hasLyrics = true;
fs.writeFileSync(catPath, JSON.stringify(cat, null, 1) + '\n');

// 2. Update sw.js PRECACHE
const swPath = 'sw.js';
let sw = fs.readFileSync(swPath, 'utf8');
const entry = '  \"./data/lyrics/' + id + '.txt\",';
if (!sw.includes(entry)) {
  sw = sw.replace(/(\n\s*\"\.\/data\/songs\.json\",)/, '\n' + entry + '\$1');
}

// 3. Bump version (patch)
const cfgPath = 'js/config.js';
let cfg = fs.readFileSync(cfgPath, 'utf8');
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
echo "Done! Lyrics for '$SONG_ID' added and tested."
echo "Run git commands when ready:"
echo "  git status"
echo "  git add data/ sw.js js/config.js"
echo "  git commit -m \"Add lyrics for $SONG_ID\""
