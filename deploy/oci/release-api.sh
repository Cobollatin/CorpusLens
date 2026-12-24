#!/usr/bin/env bash
# Switches the API container to another image. Runs on the A1 host, sent there by publish-api.sh.
#   release-api.sh start <image>   start the image, and go back if it is not healthy
#   release-api.sh rollback        go back to the image that ran before the last start
# The worker, Caddy, the database, .env, the wallet and the snapshots are not touched.
set -euo pipefail

root=${CORPUSLENS_ROOT:-/opt/corpuslens}
attempts=${RELEASE_CHECK_ATTEMPTS:-30}
delay=${RELEASE_CHECK_DELAY:-2}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repository=corpuslens-api
previous=$repository:previous

compose() {
  # The project name is the one that the runbook's folder, deploy/oci, gives.
  docker compose --project-name oci --env-file "$root/.env" \
    --file "$here/docker-compose.oci.yml" --file "$here/docker-compose.release.yml" "$@"
}

# The API port is open only inside the Compose network, so ask from the Caddy container.
healthy() {
  local attempt
  for ((attempt = 1; attempt <= attempts; attempt++)); do
    if compose exec -T caddy wget -q -T 5 -O /dev/null http://api:8080/api/v1/health; then return 0; fi
    sleep "$delay"
  done
  return 1
}

switch_to() {
  export API_IMAGE=$1
  compose up --detach --no-deps --no-build api && healthy
}

rollback() {
  if ! docker image inspect "$previous" >/dev/null 2>&1; then
    echo 'There is no earlier image to go back to.' >&2
    return 1
  fi
  echo 'Going back to the earlier image.' >&2
  switch_to "$previous"
}

start() {
  local image=$1 container running tag
  export API_IMAGE=$image
  docker image inspect "$image" >/dev/null
  container=$(compose ps --quiet api)
  running=
  if [[ -n $container ]]; then running=$(docker inspect --format '{{.Image}}' "$container"); fi
  if [[ -n $running && $running != $(docker image inspect --format '{{.Id}}' "$image") ]]; then
    docker tag "$running" "$previous"
  fi

  if ! switch_to "$image"; then
    echo 'The new API is not healthy.' >&2
    rollback || echo 'The rollback failed too. See the runbook.' >&2
    return 1
  fi

  # Keep this image and the one before it. Older ones only fill the disk.
  docker image ls "$repository" --format '{{.Tag}}' | while read -r tag; do
    case $repository:$tag in
      "$image" | "$previous") ;;
      *) docker image rm "$repository:$tag" >/dev/null 2>&1 || true ;;
    esac
  done
}

[[ -f $root/.env ]] || { echo "$root/.env is missing. Follow the runbook first." >&2; exit 1; }
case ${1:-} in
  start) start "${2:?Name the image}" ;;
  rollback) rollback ;;
  *) echo 'Use start <image> or rollback.' >&2; exit 2 ;;
esac
