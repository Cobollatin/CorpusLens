# Phase 5 Ops Monitoring Implementation Plan

> **For agentic workers:** Execute this plan in the current session.

**Goal:** Add a local Worker check for API, DB, ADB storage, and query spend with structured warnings.

**Architecture:** The Worker gathers read-only observations and writes one JSON result. A pure evaluator compares measured values with caps; unavailable values remain null. Production scheduling and OCI metric collection are separate.

**Tech Stack:** .NET 8, Oracle managed driver, xUnit.

**Spec:** `docs/ARCHITECTURE.md:139-143` and the delegated task brief.

## Global Constraints

- No production mutation or credential inspection during implementation.
- Oracle access requires the existing explicit environment gate.
- No metric is inferred from missing data.

## Review Focus

- Missing ledger and missing storage reading produce unavailable warnings.
- Failed HTTP or SQL probes produce down warnings.
- Values at warning and critical thresholds are classified consistently.
- A malformed ledger fails closed without showing zero spend.
- The Worker command performs no write to the monitored systems.

## Task 1: Observation and evaluation

**Files:** Create `src/CorpusLens.Infrastructure/OperationsMonitoring.cs`; modify `src/CorpusLens.Infrastructure/HybridSearch.cs`; test in `tests/CorpusLens.UnitTests/OperationsMonitoringTests.cs`.

- [x] Add read-only spend snapshot and probe observations.
- [x] Write tests for availability, thresholds, and missing metrics.
- [x] Implement the evaluator and run targeted tests.

## Task 2: Worker entry point

**Files:** Modify `src/CorpusLens.Worker/Program.cs`; document usage in `docs/ARCHITECTURE.md`.

- [x] Add `ops-check` with explicit local inputs and structured JSON output.
- [x] Run `dotnet build`, `dotnet test`, and `npm run build` in `web`.
- [x] Review diff and commit on the feature branch.
