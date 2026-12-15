#!/bin/sh
# Publica dist/ en GitHub Pages (rama gh-pages, un solo commit). Antes: npm run build y npm run e2e.
set -e
cd "$(dirname "$0")/.."
git push -u origin main
T=$(mktemp -d); cp -r dist/. "$T"; touch "$T/.nojekyll"
R=$(git remote get-url origin); N=$(git config user.name); E=$(git config user.email); V=$(git rev-parse --short HEAD)
cd "$T"; git init -q -b gh-pages; git config core.autocrlf false; git config user.name "$N"; git config user.email "$E"
git add -A; git commit -q -m "Publicación $V"; git push -f "$R" gh-pages; cd /; rm -rf "$T"
