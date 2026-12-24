# OCI A1 deployment runbook (Phase 5)

This directory contains deployment artifacts only. Nothing here provisions or deploys automatically during build or test. Phase 5 runs lexical search and chapter browsing with an empty `chunk_embedding` table and no `OPENAI_API_KEY`.

## Prepare

1. Verify that the tenancy has A1 Always Free capacity and that Autonomous Database 23ai Always Free is available in `us-ashburn-1`. Review the owner's public display and excerpt rights before serving the NWT text.
2. Configure OCI CLI profile `DOT`. To provision a fresh database deliberately, run `provision-adb23ai.ps1` with a compartment OCID, administrator and wallet passwords, and a wallet directory **outside this repository**. The script stores its request JSON in the system temp directory and deletes it; the wallet remains outside Git. It does not contain OCIDs or credentials.
3. Generate audited snapshots locally from owner-provided EPUBs: `dotnet run --project src/CorpusLens.Worker -- snapshot --lang E --lang S`. Copy only `nwt_E.snapshot.json` and `nwt_S.snapshot.json` to `/opt/corpuslens/snapshots` on the A1. These files remain outside Git. No seed text is committed; the adapter and source EPUBs make the seed reproducible. Set `Corpus__SnapshotPath` to use another path.
4. Install Docker Engine and Compose on the A1. Put the extracted wallet in `/opt/corpuslens/wallet`. Restrict wallet and `.env` permissions to the deployment account. Create `/opt/corpuslens/.env` from `.env.example` on the A1, filling the exact Vercel origin, domain, external snapshot and wallet paths, and Oracle connection string. Quote the connection string in `.env` because `User Id` contains a space, and include `Tns_Admin=/run/oracle-wallet;Wallet_Location=/run/oracle-wallet;`. The deployment script links it into the Compose directory. Keep `.env` outside Git.
5. Allow inbound TCP 80 and 443 in the OCI security list and host firewall. Restrict SSH to the operator's IP. Add a DNS A record for `api.<domain>` pointing to the A1 public IP. Caddy obtains HTTPS automatically and probes `/api/v1/health`; app CORS uses `Cors__AllowedOrigins__0` from the exact Vercel origin. CORS origins must be exact `https://host[:port]` values (wildcards and paths fail startup); only GET/POST with `Content-Type` are allowed, no credentials. The API trusts `X-Forwarded-For` only from `ForwardedHeaders__KnownNetworks__*` (the compose network where Caddy runs), so per-client rate limiting (`RateLimit__PermitLimit`, `RateLimit__WindowSeconds`) keys on the real client IP. OpenAI spend caps: `OpenAI__DailyCapUsd` / `OpenAI__MonthlyCapUsd`; on cap, provider 5xx or timeout (`OpenAI__TimeoutSeconds`) search degrades to lexical.
6. Build the Angular app for Vercel with `CORPUSLENS_API_BASE_URL=https://api.<domain>/api/v1` at build time. `web/vercel.json` sets the build command, output folder and SPA rewrites; see [web/README.md](../../web/README.md). A preview origin needs its own explicit CORS entry.

## First deployment

Run `deploy-to-a1.ps1 -HostIp <public-ip> -SshKeyPath <local-private-key> -Domain <domain> -LocalSnapshotPath <local-snapshot-dir>`. It transfers a `git archive` of `HEAD` and the ignored snapshots, checks for the preinstalled wallet and `.env`, builds both linux/arm64 images, runs the fresh schema migration with IVF, stages and lexically activates each available audited snapshot, then starts API, Worker, and Caddy. The script does not transfer keys or a wallet. Its schema command is for a **fresh database** and is not rerunnable as an upgrade.

When the schema was already migrated from the operator's PC, pass `-SkipMigration` to run the build, seed, and startup without recreating tables. An application schema user needs `CREATE SESSION`, `CREATE TABLE`, quota on `DATA`, and `EXECUTE ON CTXSYS.CTX_DDL` for the Oracle Text migration.

For a manual first deployment, from `/opt/corpuslens/app/deploy/oci`:

```sh
docker compose -f docker-compose.oci.yml build
docker compose -f docker-compose.oci.yml run --rm worker schema-migrate --ivf
docker compose -f docker-compose.oci.yml run --rm worker revision-stage --lang E
docker compose -f docker-compose.oci.yml run --rm worker revision-activate --lang E
docker compose -f docker-compose.oci.yml run --rm worker revision-stage --lang S
docker compose -f docker-compose.oci.yml run --rm worker revision-activate --lang S
docker compose -f docker-compose.oci.yml up -d
curl -fsS https://api.<domain>/api/v1/health
```

Use `docker compose logs` to inspect API, Worker, and Caddy. The Worker starts without an OpenAI key; Oracle keep-alive is registered only with a configured connection. The API can also run from snapshots alone by leaving the Oracle connection empty. The wallet mount path still needs an existing external directory for Compose. `embeddingsPopulated:false` and `phase6BackfillPending:true` are expected until Phase 6. Phase 6 Batch backfill, vector activation, and a service restart are separate steps; do not place an OpenAI key in `.env` during Phase 5.

## Redeploying updates

The CD workflow can release the web app and the API. It is off until it is configured: see [continuous deployment](../../docs/DEPLOYMENT.md). The steps below always work, and they are the only way to update the Worker, Caddy or the schema.

Frontend (Vercel): push to the connected branch or redeploy from the Vercel dashboard/CLI. The API base URL is fixed at build time (`CORPUSLENS_API_BASE_URL=https://api.<domain>/api/v1`); a new preview origin needs its own explicit `Cors__AllowedOrigins__*` entry in the A1 `.env` and an API restart.

Backend (A1): rerun `deploy-to-a1.ps1 -HostIp <public-ip> -SshKeyPath <local-private-key> -Domain <domain> -SkipMigration` from the operator PC. It re-archives `HEAD`, rebuilds both linux/arm64 images, restages/activates the audited snapshots, and restarts API, Worker, and Caddy. For a manual update on the host, from `/opt/corpuslens/app/deploy/oci`:

```sh
docker compose -f docker-compose.oci.yml build
docker compose -f docker-compose.oci.yml up -d
```

Never rerun `schema-migrate` against an existing database; it is a fresh-database command. Caddy keeps serving `api.<domain>` with automatic HTTPS and health-probes `/api/v1/health` per the `Caddyfile`.

## Re-running the Phase 6 embedding backfill

Run the Worker commands locally with `dotnet run --project src/CorpusLens.Worker -- <cmd>` or on the A1 with `docker compose -f docker-compose.oci.yml run --rm worker <cmd>`. Job state persists per language in `data/batch/<lang>/ingest-jobs.json` (mounted at `/opt/corpuslens/batch` on the A1), so reruns resume safely: `batch-submit` sends only shards with no recorded job, and `batch-import` skips chunk IDs already present in `chunk_embedding`.

1. `batch-export --lang E` and `batch-export --lang S` rebuild the `.jsonl` shards from the audited snapshots and refresh the cost estimates in the audit manifest. Export before the first run or whenever snapshots change.
2. Set `OPENAI_API_KEY` in the environment (never in Git) plus `CORPUSLENS_ALLOW_BATCH_SUBMIT=yes`, then `batch-submit --lang E` and `batch-submit --lang S`. The budget guard refuses submission when cumulative estimated cost across all recorded jobs exceeds the cap.
3. Poll with `batch-status --lang E|S` until every job is `completed`; `batch-cancel --lang E|S` stops in-flight batches.
4. `batch-import --lang E|S --download` downloads each completed output file and bulk-inserts the missing embeddings.
5. `phase6-verify` prints embeddings/chunks per active language and the vector index state. It requires `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes`.
6. Once counts are complete, `phase6-index` drops the IVF index and builds the HNSW vector index, falling back to IVF when HNSW is unavailable. It refuses to run while any active chunk lacks an embedding.
7. Restart the services so vector retrieval serves traffic: `docker compose -f docker-compose.oci.yml up -d`.

`direct-backfill --lang E|S` is the direct (non-Batch) API alternative for small or recovery runs. It requires `OPENAI_API_KEY` and `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes`, skips already-embedded chunks, enforces a $5 hard cap, and tracks spend in `data/batch/direct-spend.json`.

## Rotating the OpenAI key

1. Create the replacement key in the OpenAI dashboard; revoke the old key only after cutover checks pass.
2. On the A1, update the `OPENAI_API_KEY` entry in `/opt/corpuslens/.env` (outside Git). Edit in place; never print, copy, or commit the file or the key value.
3. Recreate the containers from `/opt/corpuslens/app/deploy/oci`: `docker compose -f docker-compose.oci.yml up -d`.
4. For local batch or backfill runs, set `OPENAI_API_KEY` in the shell environment only.
5. Verify with `ops-check` (below) and a search request. The spend ledger needs no change; the daily/monthly caps ($0.50/$2.00) still apply.

## Restoring the ADB wallet

The mTLS wallet is never in Git. On the A1 it lives at `/opt/corpuslens/wallet` and is mounted read-only at `/run/oracle-wallet`; locally it is the directory referenced by `TNS_ADMIN` / `CORPUSLENS_ORACLE_WALLET_PATH`, outside this repository. Reference it by path only — never print or copy wallet contents, connection strings, or passwords.

1. Download a fresh wallet from the OCI console (Autonomous Database → Database connection) or re-run `provision-adb23ai.ps1` with a wallet directory outside this repository.
2. Extract it into `/opt/corpuslens/wallet` on the A1 so `tnsnames.ora` sits directly in that directory, and restrict permissions to the deployment account.
3. Recreate the containers: `docker compose -f docker-compose.oci.yml up -d`.
4. Verify with `ops-check` using `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes` and confirm the database probe reports up.

## Operations check (`ops-check`)

```text
dotnet run --project src/CorpusLens.Worker -- ops-check --api-health https://api.<domain>/api/v1/health [--adb-used-bytes <bytes>] [--ledger <path>]
```

It prints one JSON report: API and database probes with latency, ADB storage versus the 20 GB Always Free cap, and daily/monthly query spend versus the $0.50/$2.00 caps. Warnings fire at 80% of a cap (`*_high`, warning) and at the cap (`*_limit`, critical); probe failures are critical `*_down` and 2000 ms latency triggers `*_slow`.

Configuration:

- `Corpus__StatePath` sets the directory holding the `openai-queries.json` spend ledger (default `<repo>/data/spend`); `--ledger` overrides the full file path.
- `OpenAI__Spend__DailyCapUsd` and `OpenAI__Spend__MonthlyCapUsd` are shared by the API spend guard and ops-check; the template defaults are `$0.50` and `$2.00`.
- `OperationsMonitoring__AdbStorageCapBytes`, `OperationsMonitoring__HighWatermark`, `OperationsMonitoring__SlowProbeMilliseconds`, `OperationsMonitoring__ApiTimeoutSeconds`, and `OperationsMonitoring__DatabaseTimeoutSeconds` configure the storage cap, warning threshold, and probe timeouts.
- `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes` is the explicit gate for the read-only `SELECT 1 FROM DUAL` database probe; without it no connection is attempted and the database reports unavailable.
- `--adb-used-bytes` takes the current used-storage reading from the OCI console or CLI for the 20 GB comparison.

Known limits:

- ADB storage is not measured automatically; without `--adb-used-bytes` the metric reports unavailable. Schema segment totals do not measure all ADB storage.
- The ledger holds query spend reservations made before provider calls, not reconciled OpenAI billing. A missing ledger reports spend unavailable; a malformed ledger fails closed (unavailable, never zero).
- No live OCI metric reader is enabled: the default storage reader reports unavailable. `--adb-used-bytes` is an explicit local/manual reading; no wallet or OCI SDK is used.
- The command exits `2` when a critical breach or failed probe is reported, and exits nonzero on configuration or probe execution failure. A successful check exits `0`.
- No scheduling or alerting is enabled. If scheduling is later authorized, use an operator-owned systemd timer or cron entry invoking the command with an explicit `--ledger` path and `--adb-used-bytes`; do not add it to the default Compose startup. The Compose worker has no spend-ledger volume mounted, so spend reports unavailable there unless `--ledger` points at a mounted path.
- Probes are read-only and use the configured timeouts; the check writes nothing to the monitored systems.
