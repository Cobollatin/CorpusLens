# STATE

Last updated: 2026-11-15 (docs-only ops refresh).

## Phase status

- Locked baseline: Angular SPA on Vercel Hobby, ASP.NET Core API + Worker on OCI A1 Flex (`us-ashburn-1`), Oracle ADB 23ai Always Free, OpenAI `text-embedding-3-large` at 1,024 dimensions.
- Phases 1-5 implemented: EPUB ingestion/audit, Oracle schema + revision staging, lexical search, API, Angular UI, OCI deployment artifacts, local ops monitoring (`ops-check`).
- Phase 6 tooling implemented but not executed against production: Batch backfill (`batch-export`/`batch-submit`/`batch-status`/`batch-cancel`/`batch-import`), `direct-backfill`, `phase6-verify`, `phase6-index` (HNSW with IVF fallback). `embeddingsPopulated:false` / `phase6BackfillPending:true` are expected until it runs.
- Owner public-display/excerpt rights review for NWT text remains pending.

## Verified state

- 2026-10-27 source EPUBs: 31,078 English / 31,062 Spanish nonempty verses; audit manifest committed at `data/manifests/nwt-audit-manifest.json`.
- Local checks: `dotnet build CorpusLens.sln`, `dotnet test CorpusLens.sln`, `cd web && npm ci && npm run build`.

## Operational entry points

- Deploy/runbook: `deploy/oci/README.md` (first deploy, redeploy, Phase 6 backfill rerun, OpenAI key rotation, ADB wallet restore, `ops-check`).
- On the A1: app at `/opt/corpuslens/app`, snapshots `/opt/corpuslens/snapshots`, wallet `/opt/corpuslens/wallet`, env `/opt/corpuslens/.env`, batch state `/opt/corpuslens/batch`. All secrets stay outside Git; reference by path only.
- Worker gates: Oracle access requires `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes`; batch submission requires `CORPUSLENS_ALLOW_BATCH_SUBMIT=yes` plus `OPENAI_API_KEY` in the environment.
- Spend guard: daily/monthly caps $0.50/$2.00, ledger at `data/spend/openai-queries.json` (or `Corpus__StatePath`).
