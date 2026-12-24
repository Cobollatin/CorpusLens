#!/usr/bin/env bash
# Runs one Nx target of the web workspace. Usage: web.sh <target>
set -euo pipefail

if [[ -n ${CORPUSLENS_NODE_PROBLEM:-} ]]; then
  echo "$CORPUSLENS_NODE_PROBLEM" >&2
  exit 1
fi
ln -s "$CORPUSLENS_NODE_MODULES" web/node_modules
PATH=$(dirname "$CORPUSLENS_NODE"):$PATH
cd web
node node_modules/nx/dist/bin/nx.js run "web:$1"

if [[ $1 == build ]]; then
  cp -R dist/web/browser/. "$ARCHIVE_DIR"
fi
