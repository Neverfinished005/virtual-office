#!/usr/bin/env bash
# Copy the static site into dist/ — used by GitHub Pages and by the desktop (Tauri) build.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist
mkdir dist
cp -r index.html css js vendor .nojekyll dist/
echo "dist/ ready"
