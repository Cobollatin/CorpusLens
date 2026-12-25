# REPO INDEX

Read this before exploring. Targeted lookups: `rg -n <symbol>` and line-range reads.

## Solution layout

- `CorpusLens.sln` — .NET 10 solution: Core, Infrastructure, Api, Worker, UnitTests.
- `src/CorpusLens.Core/` — domain model: verse/chunk identity (`BBCCCVVV`), chunking pipeline, coverage auditor, snapshot serializer, `NwtEpubCorpusAdapter` (JW CDN discovery + EPUB parse), `PassageRanking` (deterministic RRF ordering and optional adjacent merge).
- `src/CorpusLens.Infrastructure/` — Oracle persistence (`Persistence/OracleCorpusRepository`, `OracleSchemaRunner` with embedded `001_schema.sql`, `002_text.sql`, `003_hnsw.sql`, `003_ivf_fallback.sql`), `HybridSearch.cs` (Oracle Text + vector fusion, `OpenAiSpendGuard` caps $0.50/$2.00, fail-closed negative/corrupt ledger check), `OperationsMonitoring.cs` (ops-check probes/evaluator), `OpenAiBatchEmbeddingService`, `BatchJsonlBuilder`, `BatchOutputImporter`, `RevisionSwitchoverService`.
- `src/CorpusLens.Api/` — ASP.NET Core endpoints: health, corpora, citation, chapter browsing, lexical/hybrid search. Snapshot-only mode when no Oracle connection. `ApiHardening.cs`: rate limiting per IP, strict single-origin CORS, input validation, spend guard integration.
- `src/CorpusLens.Worker/` — CLI + hosted services. Commands (`Program.cs`): `snapshot`, `schema-migrate [--ivf]`, `revision-stage`/`revision-activate --lang E|S`, `batch-export`/`batch-submit`/`batch-status`/`batch-cancel`/`batch-import --lang E|S`, `direct-backfill --lang E|S` (`DirectBackfill.cs`, $5 hard cap), `phase6-verify`, `phase6-index`, `phase6-array-probe`, `ops-check`. Default host: `IngestionWorker`, `BatchPollingWorker`, `CoverageGateWorker` (keep-alive).
- `tests/CorpusLens.UnitTests/` — xUnit suite (136 tests): `CoreTests.cs`, `Phase2Tests.cs`, `Phase3Tests.cs`, `Phase4Tests.cs`, `OperationsMonitoringTests.cs`, `PassageRankingTests.cs`, `CitationHardeningTests.cs`, `ApiHardeningTests.cs`.
- `web/` — Angular SPA (Vercel), a standalone Nx workspace (`nx.json`, `project.json`; Vitest unit tests, angular-eslint in `eslint.config.mjs`, Prettier). All web gates: `npm run check`, or `docker compose run --build --rm gate` in `web/` for the same gates in Docker. Resilient frontend with bilingual state banner, retry action, keyboard accessibility shortcuts, strict `/es` language routing, and `<html lang>` sync. Build-time API URL via `CORPUSLENS_API_BASE_URL`; SPA rewrites in `web/vercel.json`.
- `deploy/oci/` — deployment artifacts only: `deploy-to-a1.ps1` (first deploy; `-SkipMigration` for redeploys), `provision-adb23ai.ps1`, `docker-compose.oci.yml` (api/worker/caddy, wallet mounted at `/run/oracle-wallet`), `Caddyfile`, Dockerfiles. Runbook: `deploy/oci/README.md`.
- `BUILD.bazel`, `MODULE.bazel`, `tools/bazel/` — Bazel targets that drive Nx and MSBuild (`//:check`, `//:release`). `docs/BUILD.md` explains them. All gates in Docker: `docker compose -f compose.verify.yaml run --build --rm gate` (`Dockerfile.gate`).
- `.githooks/` — `pre-commit` (staged files) and `pre-push` (Docker gate on the pushed commit). `tools/quality/` — public hygiene scan, its exceptions, and the hook tests.
- `.github/workflows/` — `ci.yml` (gates) and `cd.yml` (release to OCI and Vercel, off until `CORPUSLENS_CD_ENABLED` is `true`). `deploy/oci/publish-api.sh`, `deploy/oci/release-api.sh` and `deploy/vercel/deploy-web.mjs` do the releases. `docs/DEPLOYMENT.md` lists the secrets and variables.
- `tools/RerankEval/RANKING_NOTES.md` — offline RRF dedupe and tie-break tuning notes (40-query fixture, 0 HTTP calls, ONNX kept out of RC).

## Data and docs

- `data/raw/` — cached EPUBs (ignored). `data/snapshots/` — audited `nwt_{E,S}.snapshot.json` (ignored; path override `Corpus__SnapshotPath`). `data/manifests/nwt-audit-manifest.json` — committed audit manifest. `data/batch/` — Batch shards and per-language `ingest-jobs.json` ledgers. `data/spend/` — `openai-queries.json` spend ledger (ignored; override `Corpus__StatePath`).
- `docs/ARCHITECTURE.md` — locked decisions, phases, release gates. `docs/PHASE3.md` — indexing/Oracle notes. `docs/PHASE4.md` — search/hybrid phase notes. `docs/SUNDAY_REVIEW.md` — 1-page checklist and verification guide for the Sunday review RC. `docs/superpowers/plans/` — implementation plans.
- `STATE.md` — current phase status, Sunday review RC hardening, and operational entry points.
- `.gitattributes` — repository line ending normalization rules.

## Environment gates and config

- `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes` — gate for any Oracle connection (schema, revisions, phase6, direct-backfill, ops-check DB probe).
- `CORPUSLENS_ALLOW_BATCH_SUBMIT=yes` + `OPENAI_API_KEY` — gate for Batch submission.
- `ConnectionStrings__Oracle` / `CORPUSLENS_ORACLE_CONNECTION_STRING`, `TNS_ADMIN` / `CORPUSLENS_ORACLE_WALLET_PATH` (wallet outside repo), `Cors__AllowedOrigins__0` (exact Vercel origin), `Corpus__SnapshotPath`, `Corpus__StatePath`, `CORPUSLENS_REPOSITORY_ROOT`.
- Never commit EPUBs, wallets, snapshots, `.env`, or any secret; reference secret locations by path only.
