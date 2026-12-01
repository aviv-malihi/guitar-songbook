#!/usr/bin/env bash
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node "$ROOT/tools/update-video.mjs" "$@"
