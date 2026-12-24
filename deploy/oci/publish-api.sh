#!/usr/bin/env bash
# Builds the API image for the A1 host and releases it over SSH.
#   deploy/oci/publish-api.sh check    build the image. No host is contacted.
#   deploy/oci/publish-api.sh deploy   build, send, start, test the public address, or roll back
# docs/DEPLOYMENT.md lists the variables. The image goes straight to the host: it is not put in a
# registry, because it holds Oracle's driver.
set -euo pipefail

mode=${1:-}
attempts=${RELEASE_CHECK_ATTEMPTS:-20}
delay=${RELEASE_CHECK_DELAY:-3}
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

stop() { echo "API release stopped: $1" >&2; exit 1; }
required() {
  local value=${!1:-}
  [[ -n $value ]] || stop "$1 is not set."
  [[ $value =~ $2 ]] || stop "$1 has the wrong format."
}

required RELEASE_SHA '^[0-9a-f]{40}$'
image=corpuslens-api:$RELEASE_SHA
case $mode in
  check) ;;
  deploy)
    required OCI_HOST '^[A-Za-z0-9][A-Za-z0-9.:-]*$'
    required OCI_SSH_USER '^[a-z_][a-z0-9_-]*$'
    required OCI_SSH_PRIVATE_KEY 'PRIVATE KEY'
    required OCI_SSH_KNOWN_HOSTS ' (ssh|ecdsa)-'
    required API_ORIGIN '^https://[a-z0-9.-]+$'
    ;;
  *) stop 'use check or deploy.' ;;
esac

docker buildx build --platform linux/arm64 --file deploy/oci/Dockerfile.api --tag "$image" --load .
if [[ $mode == check ]]; then
  echo 'The API image is ready to deploy. Nothing was sent.'
  exit 0
fi

secrets=$(mktemp -d)
trap 'rm -rf "$secrets"' EXIT
(umask 077 && printf '%s\n' "$OCI_SSH_PRIVATE_KEY" >"$secrets/key" && printf '%s\n' "$OCI_SSH_KNOWN_HOSTS" >"$secrets/known_hosts")

# The host key must match the one we were given. An unknown host is refused, never accepted.
host() {
  ssh -i "$secrets/key" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 \
    -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$secrets/known_hosts" \
    "$OCI_SSH_USER@$OCI_HOST" "$1"
}

release=/opt/corpuslens/app/.releases/$RELEASE_SHA
tar --create --directory=deploy/oci docker-compose.oci.yml docker-compose.release.yml Caddyfile release-api.sh |
  host "mkdir -p $release && tar --extract --directory=$release"
docker save "$image" | gzip | host 'gunzip | docker load'
host "bash $release/release-api.sh start $image"

for ((attempt = 1; attempt <= attempts; attempt++)); do
  if curl --fail --silent --show-error --max-time 10 --output /dev/null "$API_ORIGIN/api/v1/health"; then
    echo "$API_ORIGIN is healthy on ${RELEASE_SHA:0:7}."
    exit 0
  fi
  sleep "$delay"
done
echo "$API_ORIGIN does not answer." >&2
host "bash $release/release-api.sh rollback" || stop 'the public address failed, and so did the rollback.'
stop 'the public address failed. The earlier API is back.'
