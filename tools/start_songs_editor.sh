#!/usr/bin/env bash

URL="http://127.0.0.1:4179/"

# Start the server in the background
npm run catalog-editor &
SERVER_PID=$!

# Ensure the background server stops when you close or Ctrl+C the script
trap "kill $SERVER_PID 2>/dev/null" EXIT

# Wait a moment for the local server to spin up
sleep 2

# Open the URL in Google Chrome (Windows Git Bash)
start chrome "$URL"

# Keep the script alive so you can see logs and stop it with Ctrl+C
wait $SERVER_PID
