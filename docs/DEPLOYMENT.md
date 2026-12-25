# Continuous deployment

`.github/workflows/cd.yml` releases the API to the OCI A1 host and the web app to Vercel. **It is off.** Until the repository variable `CORPUSLENS_CD_ENABLED` is `true`, a run stops after the gates and the release builds. Those use no secret and contact no server.

## What a release does

1. **Gates:** the CI workflow runs every check.
2. **Builds:** the arm64 API image and the Vercel output are built without credentials.
3. **API:** the image goes to the host over SSH and replaces only the `api` container. The script waits for the health endpoint, inside the Compose network and then at the public address. If either fails, the earlier image comes back and the release stops.
4. **Web:** the build is uploaded without a domain. The build must have both language pages, the redirect from `/`, the right API address and no server function. Its own address must then serve exactly these pages before it is promoted, so a failed release never replaces the live site.

A push to `main` releases both. To choose, run the workflow by hand: `target` is `all`, `api` or `web`, and `mode` is `check` or `deploy`.

The worker, Caddy, the database schema, `.env`, the wallet and the snapshots are not part of it. They stay with the [runbook](../deploy/oci/README.md). When a change needs a new worker or schema, follow the runbook for that release.

## Turn it on

1. Do the first deployment with the [runbook](../deploy/oci/README.md), so that the host has its `.env`, wallet and snapshots.
2. Create the GitHub environments `production-api` and `production-web`. Limit both to `main` and add a required reviewer.
3. Add the secrets below to their environment, not to the repository, and add the variables to the repository.
4. Make sure that the runner can reach the host. The runbook limits SSH to known addresses, and GitHub's own runners have none that are fixed. Use a self-hosted runner that only this workflow can use, and put its label in `OCI_DEPLOY_RUNNER`. Do not open SSH to every address.
5. Leave `git.deploymentEnabled` in `web/vercel.json` at `false`. It keeps a Vercel project that is connected to Git from releasing a push to `main` by itself, without the gates.
6. Run the workflow by hand with `mode: check`, then set `CORPUSLENS_CD_ENABLED` to `true`.

To turn it off again, delete the variable.

| Secret | Environment | Value |
| --- | --- | --- |
| `OCI_HOST` | `production-api` | Address of the A1 host |
| `OCI_SSH_USER` | `production-api` | Deployment account on the host, able to run Docker |
| `OCI_SSH_PRIVATE_KEY` | `production-api` | A key made for this workflow only |
| `OCI_SSH_KNOWN_HOSTS` | `production-api` | The host's `known_hosts` line, taken from the host itself. An unknown host is refused |
| `VERCEL_TOKEN` | `production-web` | A token limited to the team that owns the project, with an end date |
| `VERCEL_ORG_ID` | `production-web` | From the project settings |
| `VERCEL_PROJECT_ID` | `production-web` | From the project settings |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | `production-web` | Only if Deployment Protection covers production deployments |

| Variable | Example | Use |
| --- | --- | --- |
| `CORPUSLENS_CD_ENABLED` | `true` | The switch |
| `API_ORIGIN` | `https://api.example.com` | Public address of the API |
| `CORPUSLENS_API_BASE_URL` | `https://api.example.com/api/v1` | Compiled into the web app, so a change needs a new build |
| `WEB_ORIGIN` | `https://example.com` | Public address of the web app, also in the API's CORS list |
| `OCI_DEPLOY_RUNNER` | `corpuslens-deploy` | Label of the runner for the API release |

There is no OpenID Connect sign-in here, and no job asks for an identity token. SSH to the host uses a key, and the Vercel CLI uses a token.

## Private preview

The review of the rights to display the text is still open, so a preview with the real text must stay private. `deploy/preview/compose.yaml` runs the web app and the API on one host and listens on that host only:

```sh
export CORPUSLENS_SNAPSHOTS=<folder with the two snapshots>
export CORPUSLENS_PREVIEW_TAG=$(git rev-parse --short HEAD)
docker compose -f deploy/preview/compose.yaml up --build --detach --wait   # returns when the page and the API answer
curl -s -o /dev/null -D - http://127.0.0.1:8324/en | grep -i 'http/\|robots'   # 200, noindex
curl -s http://127.0.0.1:8324/api/v1/health
```

| Setting | Default | What it does |
| --- | --- | --- |
| `CORPUSLENS_SNAPSHOTS` | none, it must be set | Folder with `nwt_E.snapshot.json` and `nwt_S.snapshot.json`, readable by every user of the host's Docker containers. It is mounted read-only |
| `CORPUSLENS_PREVIEW_TAG` | `local` | Tag of both images. Set it for every release, so that the earlier ones stay |
| `CORPUSLENS_PREVIEW_PORT` | `8324` | Port on `127.0.0.1` |

**Before a release,** run the two gates of [the build note](BUILD.md) on the exact commit, then the shared UI check on the pictures that the browser gate leaves in `web/test-results/ui`.

It has no sign-in of its own. Put it behind the sign-in gateway that the other private previews use, and let the gateway cover the whole host name, `/api/` included, because the API is where the text comes from. Check that before you give anybody the address: signed out, both `/en` and `/api/v1/chapters/E/43/3` must refuse. The gateway should pass on `Accept-Language`. Do not open the port to a network. The preview has no database and no OpenAI key, so it searches by words and by reference and says so. The images and the pages hold none of the text; it is only in the snapshots.

**Back up:** nothing is stored, so there is nothing to save but the snapshots, which the worker can make again from the EPUBs. Keep a copy of the folder outside Git.

**Go back:** set `CORPUSLENS_PREVIEW_TAG` to the earlier tag and run `docker compose -f deploy/preview/compose.yaml up --no-build --detach --wait`. `docker image ls corpuslens-preview-web` lists the tags. `docker compose -f deploy/preview/compose.yaml down` stops the preview; run it with the same variables set.

A preview on Vercel is for the pages alone: it calls the public API, which refuses origins that are not in its CORS list.

## Go back

- **API:** a failed release goes back by itself. Later, run `release-api.sh rollback` on the host, in the newest folder under `/opt/corpuslens/app/.releases`.
- **Web:** pick the earlier deployment in the Vercel dashboard and choose Instant Rollback, or run `vercel rollback <deployment>`.

## Try it without releasing

```sh
RELEASE_SHA=$(git rev-parse HEAD) deploy/oci/publish-api.sh check
npm ci --prefix deploy/vercel --ignore-scripts
CORPUSLENS_API_BASE_URL=https://api.example.com/api/v1 node deploy/vercel/deploy-web.mjs check
```

The API image holds Oracle's driver, so it goes straight to the host. Do not put it in a public registry or a workflow artifact before its licence terms are reviewed.
