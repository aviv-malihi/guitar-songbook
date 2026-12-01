#!/usr/bin/env bash
set -e

cd "$(dirname "$0")/.."

echo "=== Add / Update Lyrics ==="
echo "Examples: the-beatles-let-it-be, eagles-hotel-california, metallica-nothing-else-matters"
read -rp "Enter song ID: " SONG_ID
SONG_ID="$(echo "$SONG_ID" | tr -d '[:space:]')"

if [ -z "$SONG_ID" ]; then
  echo "Error: song ID cannot be empty."
  exit 1
fi

if ! grep -q "\"id\": \"$SONG_ID\"" data/songs.json; then
  echo "Error: song ID '$SONG_ID' not found in data/songs.json."
  echo "Matching songs:"
  grep '"id":' data/songs.json | grep "$SONG_ID" || true
  exit 1
fi

echo ""
echo "Paste the lyrics for '$SONG_ID' below."
echo "When finished, press Enter, then Ctrl+D (EOF):"
echo "------------------------------------------------"
mkdir -p data/lyrics
cat > "data/lyrics/${SONG_ID}.txt"
echo "------------------------------------------------"

if [ ! -s "data/lyrics/${SONG_ID}.txt" ]; then
  echo "Error: no lyrics provided."
  rm -f "data/lyrics/${SONG_ID}.txt"
  exit 1
fi
echo "Saved to data/lyrics/${SONG_ID}.txt"

python3 - <<EOF
import json, re

# 1. Update data/songs.json
with open("data/songs.json", "r", encoding="utf-8") as f:
    cat = json.load(f)
for s in cat["songs"]:
    if s["id"] == "$SONG_ID":
        s["hasLyrics"] = True
with open("data/songs.json", "w", encoding="utf-8") as f:
    json.dump(cat, f, indent=1, ensure_ascii=False)
    f.write("\n")

# 2. Update sw.js PRECACHE
entry = '  "./data/lyrics/$SONG_ID.txt",\n'
with open("sw.js", "r", encoding="utf-8") as f:
    sw = f.read()
if entry not in sw:
    sw = sw.replace('  "./data/songs.json",\n', entry + '  "./data/songs.json",\n')

# 3. Bump version
with open("js/config.js", "r", encoding="utf-8") as f:
    cfg = f.read()
cur_v = re.search(r'APP_VERSION = "([^"]+)"', cfg).group(1)
parts = [int(p) for p in cur_v.split(".")]
parts[2] += 1
next_v = ".".join(str(p) for p in parts)

cfg = cfg.replace(f'APP_VERSION = "{cur_v}"', f'APP_VERSION = "{next_v}"')
sw = sw.replace(f'VERSION = "{cur_v}"', f'VERSION = "{next_v}"')

with open("js/config.js", "w", encoding="utf-8") as f:
    f.write(cfg)
with open("sw.js", "w", encoding="utf-8") as f:
    f.write(sw)
print(f"Bumped version: {cur_v} -> {next_v}")
EOF

npm test

echo ""
echo "Done! Lyrics for '$SONG_ID' added and tested."
echo "Run git commands when ready:"
echo "  git status"
echo "  git add data/ sw.js js/config.js"
echo "  git commit -m \"Add lyrics for $SONG_ID\""
