#!/usr/bin/env bash
# Tests the Git hooks in a throwaway repository, with a fake docker that records its calls.
set -euo pipefail

source_root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null TMPDIR=$work
export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.com
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

mkdir "$work/bin" "$work/repo"
cat >"$work/bin/docker" <<'FAKE'
#!/bin/sh
[ "$1" != info ] || exit "${FAKE_DOCKER_INFO:-0}"
echo "$*" >>"$FAKE_DOCKER_LOG"
[ "$1" != compose ] || cp "$3" "$FAKE_DOCKER_LOG.compose"
exit "${FAKE_DOCKER_RUN:-0}"
FAKE
chmod +x "$work/bin/docker"
export FAKE_DOCKER_LOG=$work/docker.log PATH=$work/bin:$PATH
: >"$FAKE_DOCKER_LOG"

fail() { echo "FAIL: $1" >&2; exit 1; }
passes() { local name=$1; shift; "$@" >"$work/out" 2>&1 || { cat "$work/out" >&2; fail "$name"; }; echo "ok: $name"; }
refuses() { local name=$1; shift; if "$@" >"$work/out" 2>&1; then fail "$name"; fi; echo "ok: $name"; }

git init --quiet --bare "$work/remote.git"
cd "$work/repo"
git init --quiet --initial-branch=main
cp -R "$source_root/.githooks" "$source_root/compose.verify.yaml" .
mkdir -p tools
cp -R "$source_root/tools/quality" tools/
echo '[]' >tools/quality/public-hygiene.allow.json
rm -f tools/quality/*.test.*
git remote add origin "$work/remote.git"
git config core.hooksPath .githooks

secret="sk-""$(printf 'a1B2%.0s' 1 2 3 4 5 6 7 8)"

git add .
passes 'pre-commit allows clean files' git commit --quiet -m start
passes 'pre-push runs the gate' git push --quiet origin main
[[ $(wc -l <"$FAKE_DOCKER_LOG") == 1 ]] || fail 'the gate runs once per pushed commit'
grep -q 'run --build --rm -T gate' "$FAKE_DOCKER_LOG" || fail 'the gate service is used'

echo "$secret" >leak.txt
git add leak.txt
refuses 'pre-commit refuses a staged secret' git commit --quiet -m leak
echo clean >leak.txt
refuses 'pre-commit reads the index, not the working tree' git commit --quiet -m leak

git commit --quiet --no-verify -m leak
git rm --quiet --force leak.txt
git commit --quiet --no-verify -m 'remove leak'
refuses 'pre-push refuses a secret in an earlier commit' git push --quiet origin main
[[ $(wc -l <"$FAKE_DOCKER_LOG") == 1 ]] || fail 'the gate does not run after a failed hygiene check'
refuses 'pre-push refuses it on a new branch too' git push --quiet origin main:other
git reset --quiet --hard origin/main

echo '# uncommitted' >>compose.verify.yaml
git commit --quiet --allow-empty -m next
FAKE_DOCKER_RUN=1 refuses 'pre-push stops when the gate fails' git push --quiet origin main
FAKE_DOCKER_INFO=1 refuses 'pre-push stops when Docker is not running' git push --quiet origin main
passes 'pre-push passes when the gate passes' git push --quiet origin main
! grep -q uncommitted "$FAKE_DOCKER_LOG.compose" || fail 'the gate must see the commit, not the working tree'
echo 'ok: pre-push checks the commit, not the working tree'

git push --quiet origin main:gone
before=$(wc -l <"$FAKE_DOCKER_LOG")
passes 'pre-push lets a branch be deleted' git push --quiet origin :gone
[[ $(wc -l <"$FAKE_DOCKER_LOG") == "$before" ]] || fail 'a deletion runs no gate'
