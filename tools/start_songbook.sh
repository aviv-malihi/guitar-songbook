#!/usr/bin/env bash

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
URL="http://127.0.0.1:8765/"

cd "$ROOT_DIR" || exit 1

# Start the static server in the background
python -m http.server 8765 --bind 127.0.0.1 &
SERVER_PID=$!

# Ensure the background server stops when you close or Ctrl+C the script
trap "kill $SERVER_PID 2>/dev/null" EXIT

# Wait a moment for the local server to spin up
sleep 2

# Open the URL in Google Chrome (Windows Git Bash)
start chrome "$URL"

# Keep the script alive so you can see logs and stop it with Ctrl+C
wait $SERVER_PID
