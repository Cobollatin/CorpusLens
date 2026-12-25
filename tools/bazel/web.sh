#!/usr/bin/env bash
# Runs one Nx target of the web workspace. Usage: web.sh <target>
set -euo pipefail

if [[ -n ${CORPUSLENS_NODE_PROBLEM:-} ]]; then
  echo "$CORPUSLENS_NODE_PROBLEM" >&2
  exit 1
fi
if [[ $1 == build ]]; then
  # The bundler of Next.js reads no package from outside the project, not even through a link.
  cp -R "$CORPUSLENS_NODE_MODULES" web/node_modules
else
  ln -s "$CORPUSLENS_NODE_MODULES" web/node_modules
fi
PATH=$(dirname "$CORPUSLENS_NODE"):$PATH
cd web
node node_modules/nx/dist/bin/nx.js run "web:$1"

if [[ $1 == build ]]; then
  cp -R out/. "$ARCHIVE_DIR"
fi
