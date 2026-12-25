# CorpusLens

Phase 3 offline indexing and Oracle schema notes: [docs/PHASE3.md](docs/PHASE3.md).

CorpusLens is a source-neutral multilingual corpus search system. Phase 2 extracts and audits official English and Spanish NWT EPUBs. The locked baseline is a static Next.js export, ASP.NET Core, Oracle ADB 23ai, and OpenAI `text-embedding-3-large` at 1,024 dimensions. See [architecture](docs/ARCHITECTURE.md).

## Local checks

```text
docker compose -f compose.verify.yaml run --build --rm gate
git config core.hooksPath .githooks
```

The first command runs every gate through Bazel, as CI does. The second turns on the Git hooks for this clone. See [build and quality gates](docs/BUILD.md) and [continuous deployment](docs/DEPLOYMENT.md), which is off until it is configured.

## NWT snapshots

```text
dotnet run --project src/CorpusLens.Worker -- snapshot --lang E --lang S
dotnet run --project src/CorpusLens.Worker -- snapshot --lang E --epub C:\path\to\nwt_E.epub
```

The worker uses the official JW CDN publication API for discovery and downloads one cached EPUB per language into `data/raw/`. Interrupted downloads resume from a `.part` file when the server supports byte ranges. It parses the EPUB package spine, book and chapter navigation, verse navigation, and book outlines. It writes ignored `data/snapshots/nwt_{E,S}.snapshot.json` files and the committed [audit manifest](data/manifests/nwt-audit-manifest.json). The manifest records the EPUB → text spans → snapshot SHA-256 chain, source inventory, layer counts, coverage, and verse omissions. Both snapshots are read back and audited before the manifest is written.

The 2026-10-27 source EPUBs yield 31,078 English and 31,062 Spanish nonempty verses, compared with the conventional 31,102 planning count. The NWT source navigation omits John 8:1–11 in both editions. Spanish additionally has note-only markers for 16 verses; they are listed explicitly in the manifest and excluded from the nonempty verse inventory. The remaining conventional count difference reflects edition versification and is not filled with fabricated text. Section chunks come from the EPUB's book outlines, with context headers stored separately from the verse text. The owner's public-display and excerpt rights assessment remains pending.

The API exposes health, corpora, citation, chapter browsing, and lexical search endpoints. With no Oracle connection it reads audited snapshots from `Corpus__SnapshotPath` (default `data/snapshots`). Generate snapshots from owner-provided EPUBs using the commands above; this compact buildable seed approach keeps copyrighted text outside Git. No OpenAI key or embeddings are needed for Phase 5. Deployment files and runbook are in [deploy/oci](deploy/oci/README.md).

Runtime configuration uses `ConnectionStrings__Oracle`, `TNS_ADMIN` (wallet directory outside this repository), `OpenAI__ApiKey`, and `Cors__AllowedOrigins__0` (exact frontend origin). No live credentials are required for builds or tests. Do not commit EPUBs, wallets, snapshots, or secrets.

## Operations

The ops runbook in [deploy/oci/README.md](deploy/oci/README.md) covers manual deploys (Vercel frontend; OCI A1 backend via `deploy-to-a1.ps1`, `docker-compose.oci.yml`, and the `Caddyfile` reverse proxy), redeploying updates, re-running the Phase 6 embedding backfill (`batch-export`/`batch-submit`/`batch-status`/`batch-import`, `phase6-verify`, `phase6-index`, and the `direct-backfill` alternative), rotating the OpenAI key, restoring the ADB wallet, and the `ops-check` Worker monitoring command (`Corpus__StatePath` spend ledger, `CORPUSLENS_ALLOW_ORACLE_CONNECT` database-probe gate, and its known limits). Secrets — OpenAI key, ADB wallet, `.env`, passwords — are referenced by path only and are never read, printed, or committed.

The verification containers have no runtime network access. See [stack decisions](docs/STACK-DECISIONS.md). The web app is a static export ([decision](docs/adr/0001-nextjs-static-export.md)); branches under `claude/` do not deploy by themselves.

For an externally maintained dependency policy, supply the trusted checker/policy directory and the trusted exceptions directory as separate named Docker build contexts. These files are not stored in or fetched by the public repository:

    docker build -f Dockerfile.policy --build-context policy="<policy-directory>" --build-context exceptions="<exceptions-directory>" -t corpuslens-policy-local .
    docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges corpuslens-policy-local

The public CI workflow runs the application gates; the external policy check is a separate required review step wherever the trusted inputs are available. A nonzero result is a failure, not an exemption. Do not publish the policy image or copy its inputs into the repository.
