# Sunday Review RC Checklist (CL-11)

> This checklist is about the release candidate of November 2026, which still had the Angular app and .NET 8.

**Release Candidate Branch:** `feat/sunday-review-rc`  
**Evaluation Scope:** Offline inspection and automated verification of CorpusLens Sunday Review RC.  
**Operating Constraints:** Zero live OCI, Oracle DB, or OpenAI calls. No ONNX runtime dependencies in the review RC build. All secrets, EPUBs, snapshots, and wallets strictly externalized.

---

## 1. Repository & Git Hygiene

- [ ] **Branch Target**: On `feat/sunday-review-rc` at CL-10 tip (`4fb5720`) plus CL-11 documentation and attributes commit.
- [ ] **Line Normalization**: `.gitattributes` present and active across .NET (`*.cs`, `*.csproj`, `*.sln`), Web (`*.ts`, `*.html`, `*.css`, `*.json`), scripts (`*.ps1`, `*.sh`), and binary assets.
- [ ] **Clean Working Tree**: `git status --short` shows no untracked files (leaving `.ralph/` untracked if present) and no staged or unstaged diffs.
- [ ] **No Secret/Artifact Leaks**: No committed EPUB files (`data/raw/`), wallet archives (`*.zip`, `*.sso`, `*.p12`), `.env` files, or spend ledgers.
- [ ] **Zero AI Attribution**: Commits use clean conventional messages under repo-default identity without bot trailers or co-author tags.

---

## 2. Automated Verification

Execute the standard offline test and build sequence in the worktree:

```powershell
# 1. Verify working tree status
git status --short

# 2. Run .NET unit test suite (Core, Infrastructure, Api, UnitTests)
dotnet test tests/CorpusLens.UnitTests

# 3. Build Angular SPA web bundle
cd web; npm run build; cd ..
```

- [ ] **Unit Tests**: All 136 tests in `tests/CorpusLens.UnitTests` pass (0 failed, 0 skipped).
- [ ] **Web Build**: Angular production bundle generates cleanly with zero errors in `web/dist/web`.

---

## 3. Hardened Features Checklist

### A. Deterministic Passage Ranking (`PassageRanking.cs`)
- [ ] **Deterministic Sort**: Scores sort descending, then tie-break on Dense RRF -> Lexical RRF -> First Verse ID (`BBCCCVVV`) -> Citation Reference.
- [ ] **Deduplication Grouping**: Chunk candidate groupings tie-break on ordinal `ChunkId`, preventing retrieval nondeterminism.
- [ ] **Adjacent Merge**: Configurable via `Search:AdjacentMergeGap` (default `-1` off preserves baseline behavior).
- [ ] **Offline Tuning Evidence**: Documented in `tools/RerankEval/RANKING_NOTES.md` (40-query fixture replay; ONNX kept out of RC).

### B. Bilingual Citation & Route Isolation
- [ ] **Bilingual Citation Parsing**: Handles both English and Spanish book names, abbreviations, and verse ranges (`CitationHardeningTests.cs`).
- [ ] **Strict Route Isolation**: Only `/es` or `/es/...` activates Spanish locale; other paths default to English.
- [ ] **DOM Sync**: `<html lang>` attribute dynamically updates to `"es"` or `"en"` matching the active route.

### C. API & Spend Guard Hardening (`ApiHardening.cs`, `HybridSearch.cs`)
- [ ] **Strict Single-Origin CORS**: Configured via `Cors:AllowedOrigins`, rejecting unauthorized origins.
- [ ] **Per-Client IP Rate Limiting**: Forwarded headers (`X-Forwarded-For`) validated safely; defaults to 60 req/min.
- [ ] **Fail-Closed Spend Guard**: `OpenAiSpendGuard` rejects negative ledger values and malformed JSON, preventing unbudgeted provider calls.

### D. Frontend Resilience (`web/src/app`)
- [ ] **Bilingual Error States**: Displays localized error banners in Spanish on `/es` and English on root.
- [ ] **Retry Action**: Provides accessible retry button on transient failures.
- [ ] **Keyboard Accessibility**: Supports keyboard shortcuts (`/` focus search, `Esc` clear, `Tab` accessible cards).

---

## 4. Operational Entry Points (Phase 5 vs Phase 6)

- [ ] **Phase 5 (Lexical / Snapshot Mode)**: Functional without external cloud dependencies.
- [ ] **Phase 6 Gates**: Batch submission requires `CORPUSLENS_ALLOW_BATCH_SUBMIT=yes` and `OPENAI_API_KEY`. Oracle DB access requires `CORPUSLENS_ALLOW_ORACLE_CONNECT=yes`.
- [ ] **Ops Monitoring**: `ops-check` CLI probe verifies API health, storage thresholds, and ledger validity.

---

## 5. Review Sign-off

| Role | Name | Status | Date |
|---|---|---|---|
| Reviewer / Owner | Adrian | Pending Review | 2026-11-27 |
