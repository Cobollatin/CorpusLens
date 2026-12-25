# STATE

Last updated: 2026-11-27 (Sunday Review Release Candidate `feat/sunday-review-rc`, tasks CL-8 through CL-11).

## Phase status

- Locked baseline: static Next.js web app on Vercel Hobby, ASP.NET Core API + Worker on OCI A1 Flex (`us-ashburn-1`), Oracle ADB 23ai Always Free, OpenAI `text-embedding-3-large` at 1,024 dimensions.
- Phases 1-5 implemented & hardened for Sunday review: EPUB ingestion/audit, Oracle schema + revision staging, lexical search, API, Angular UI, OCI deployment artifacts, local ops monitoring (`ops-check`).
- Sunday Review RC hardening (CL-8 to CL-11):
  - Deterministic passage ranking: `PassageRanking.cs` provides deterministic tie-breaking (score descending -> dense RRF -> lexical RRF -> verse ID -> citation reference) and optional adjacent passage merging (`Search:AdjacentMergeGap`, default -1). Documented in `tools/RerankEval/RANKING_NOTES.md` from offline replay of 40-query fixture with 0 HTTP calls.
  - API & security hardening: Strict single-origin CORS enforcement, per-client IP rate limiting respecting secure forwarded headers (`ApiHardening.cs`), input validation, and fail-closed spend guard on negative or corrupt ledgers (`OpenAiSpendGuard`).
  - Bilingual citation & locale isolation: Robust citation parsing for Spanish/English aliases, chapter/verse range parsing, isolated `/es` URL routing with `<html lang>` synchronization, and bilingual frontend resilience states (network/server error banners, retry action, keyboard accessibility shortcuts).
  - Ops monitoring hardening: `ops-check` probe with negative/corrupt ledger fail-closed protection and Oracle connection gate enforcement.
  - Repository normalization: `.gitattributes` line ending normalization; Sunday review checklist in `docs/SUNDAY_REVIEW.md`.
- Phase 6 tooling implemented but not executed against production: Batch backfill (`batch-export`/`batch-submit`/`batch-status`/`batch-cancel`/`batch-import`), `direct-backfill`, `phase6-verify`, `phase6-index` (HNSW with IVF fallback). `embeddingsPopulated:false` / `phase6BackfillPending:true` are expected until it runs.
- Zero live external calls in review RC; ONNX evaluation tooling kept outside the RC tree.
- Owner public-display/excerpt rights review for NWT text remains pending.

## Verified state

- 2026-10-27 source EPUBs: 31,078 English / 31,062 Spanish nonempty verses; audit manifest committed at `data/manifests/nwt-audit-manifest.json`.
- Local checks: `git status --short`, `dotnet test tests/CorpusLens.UnitTests` (136 tests passed, 0 failed, 0 skipped), `cd web && npm run build` (passing cleanly).
- 2026-12-24 (TD-06): `web/` moved from the Angular CLI with Karma/Jasmine to an Nx workspace with Vitest, angular-eslint and a Prettier check. Angular stays on 20.3. `cd web && npm run check` passes format check, lint, typecheck, 23 unit tests and the production build.
- 2026-12-24 (CS-D9): Bazel 9.4.0 drives the Nx and MSBuild targets, with Git hooks, a public hygiene scan and a CD workflow. The Docker gate passes with no network: 136 .NET tests, 23 web tests, and the tests of the hooks and release scripts. CD is off and has never released anything.
- 2026-12-25 (ARCH-D13): `web/` is a Next.js static export with shadcn/ui, and the API, worker and tests run on .NET 10 ([decision](docs/adr/0001-nextjs-static-export.md)). A search can show each passage in both languages. The API has an OpenAPI document that the web types come from. 210 .NET tests, 100 web tests and 84 browser tests pass. The Oracle packages stay on their EF Core 8 line until a newer one is checked against a live database. Nothing was released.

## Operational entry points

- Sunday review checklist: `docs/SUNDAY_REVIEW.md` (readiness and operational checklist).
- Deploy/runbook: `deploy/oci/README.md` (first deploy, redeploy, Phase 6 backfill rerun, OpenAI key rotation, ADB wallet restore, `ops-check`).
- On the A1: app at `/opt/corpuslens/app`, snapshots `/opt/corpuslens/snapshots`, wallet `/opt/corpuslens/wallet`, env `/opt/corpuslens/.env`, batch state `/opt/corpuslens/batch`. All secrets stay outside Git; reference by path only.
- Worker gates: Oracle access requires `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes`; batch submission requires `CORPUSLENS_ALLOW_BATCH_SUBMIT=yes` plus `OPENAI_API_KEY` in the environment.
- Spend guard: daily/monthly caps $0.50/$2.00, ledger at `data/spend/openai-queries.json` (or `Corpus__StatePath`), fail-closed on negative or corrupt ledgers.
