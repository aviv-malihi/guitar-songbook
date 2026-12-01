#!/usr/bin/env bash
set -e

cd "$(dirname "$0")/.."

echo "=== Add / Update YouTube Links ==="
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

CURRENT_VIDEO="$(python3 -c "import json; cat=json.load(open('data/songs.json')); print(next((s.get('videoUrl','') for s in cat['songs'] if s['id']=='$SONG_ID'), ''))")"
CURRENT_BACKING="$(python3 -c "import json; cat=json.load(open('data/songs.json')); print(next((s.get('backingUrl','') for s in cat['songs'] if s['id']=='$SONG_ID'), ''))")"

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

python3 - <<EOF
import json, re
from urllib.parse import urlparse

hosts = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}

def check(url, label):
    if not url:
        return
    u = urlparse(url)
    if u.scheme != "https" or u.hostname not in hosts:
        print(f"Error: {label} must be an https:// YouTube link")
        exit(1)

check("$VIDEO_URL", "Official video")
check("$BACKING_URL", "Backing track")

# 1. Update data/songs.json
with open("data/songs.json", "r", encoding="utf-8") as f:
    cat = json.load(f)
for s in cat["songs"]:
    if s["id"] == "$SONG_ID":
        if "$VIDEO_URL":
            s["videoUrl"] = "$VIDEO_URL"
        elif "videoUrl" in s:
            del s["videoUrl"]
        if "$BACKING_URL":
            s["backingUrl"] = "$BACKING_URL"
        elif "backingUrl" in s:
            del s["backingUrl"]

with open("data/songs.json", "w", encoding="utf-8") as f:
    json.dump(cat, f, indent=1, ensure_ascii=False)
    f.write("\n")

# 2. Bump version
with open("js/config.js", "r", encoding="utf-8") as f:
    cfg = f.read()
with open("sw.js", "r", encoding="utf-8") as f:
    sw = f.read()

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
echo "Done! YouTube links for '$SONG_ID' updated and tested."
echo "Run git commands when ready:"
echo "  git status"
echo "  git add data/songs.json sw.js js/config.js"
echo "  git commit -m \"Update YouTube links for $SONG_ID\""
