#!/usr/bin/env bash
# Checks for files that belong to no Nx or MSBuild project.
# Usage: repo.sh <hygiene | hygiene-tests | hook-tests | deploy-tests | scripts | workflows>
set -euo pipefail

if [[ -n ${CORPUSLENS_NODE:-} ]]; then PATH=$(dirname "$CORPUSLENS_NODE"):$PATH; fi

need() {
  local name=CORPUSLENS_${1^^}
  if [[ -z ${!name:-} ]]; then
    echo "$1 is not installed. The Docker gate has it: see docs/BUILD.md" >&2
    exit 1
  fi
}

# Every script by its extension, and the hooks, which have none.
shell_scripts() { find . -name '*.sh' -print; find .githooks -type f -print; }

case $1 in
  hygiene)
    need node
    find . -type f -printf '%P\n' | sort >"$TMPDIR/files"
    node tools/quality/public-hygiene.mjs --files "$TMPDIR/files"
    ;;
  hygiene-tests)
    need node
    node --test tools/quality/*.test.mjs
    ;;
  hook-tests)
    need node
    bash tools/quality/hooks.test.sh
    ;;
  deploy-tests)
    need node
    node --test deploy/*/*.test.mjs
    ;;
  scripts)
    need shellcheck
    need pwsh
    shell_scripts | xargs "$CORPUSLENS_SHELLCHECK" --external-sources
    "$CORPUSLENS_PWSH" -NoLogo -NoProfile -File tools/quality/parse-powershell.ps1
    ;;
  workflows)
    need actionlint
    need shellcheck
    "$CORPUSLENS_ACTIONLINT" -shellcheck "$CORPUSLENS_SHELLCHECK" -color=false .github/workflows/*.yml
    ;;
  *)
    echo "Unknown step: $1" >&2
    exit 2
    ;;
esac
