#!/usr/bin/env bash
# Runs a command on a clean copy of the declared files. Called by the rules in defs.bzl.
# Usage: run.sh <tools.env> <manifest> <archive.tar | test> <command...>
set -euo pipefail

tools_env=$1 manifest=$2 output=$3
shift 3

work=$(mktemp -d "${TEST_TMPDIR:-${TMPDIR:-/tmp}}/corpuslens.XXXXXX")
# Bazel also clears this folder, so a file that is still open here must not fail the target.
trap 'rm -rf "$work" 2>/dev/null || true' EXIT
mkdir "$work/repo" "$work/home" "$work/tmp" "$work/archive"

# --dereference copies the files that Bazel's links point at.
tar --create --dereference --files-from="$manifest" | tar --extract --directory="$work/repo"
# shellcheck source=/dev/null
source "$tools_env"

start=$PWD
export HOME=$work/home TMPDIR=$work/tmp ARCHIVE_DIR=$work/archive
export CI=true NX_DAEMON=false NEXT_TELEMETRY_DISABLED=1
export DOTNET_CLI_HOME=$work/home DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
cd "$work/repo"
"$@"

if [[ $output != test ]]; then
  cd "$start"
  tar --create --file="$output" --directory="$work/archive" \
    --sort=name --mtime='1980-01-01 00:00:00Z' --owner=0 --group=0 --numeric-owner --mode=u=rwX,go=rX .
fi
