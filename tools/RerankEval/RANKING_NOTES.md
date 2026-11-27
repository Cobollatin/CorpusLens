# RRF dedupe / tie-break tuning (CL-8)

Date: 2026-11-27. These results came from CL-8's offline replay of a 40-query fixture and RRF top-30 captures, with 0 HTTP calls. The Sunday review RC carries the ranking code, tests, and these notes; it does not carry the ONNX-dependent RerankEval tool, so the replay commands from the source branch are unavailable here.

## What changed in production code

- `src/CorpusLens.Core/PassageRanking.cs` (new, pure C#):
  - `PassageRanking.Comparer` / `Order` set the final passage order. They sort by score descending, then break ties on dense RRF (descending), then lexical RRF (descending), then canonical first verse id, then reference.
  - Before this change, ties fell back to LINQ's stable order, which is whatever order retrieval produced. That order is not guaranteed across the Oracle and local-snapshot corpora.
  - `PassageRanking.MergeAdjacent(ordered, maxGap, maxVerses = 10)` folds a lower-ranked passage into a higher-ranked one from the same book and chapter. It applies when the two verse ranges overlap or are within `maxGap` verses, and the merged span stays within `maxVerses`.
  - The higher-ranked passage keeps its position, score and section. `maxGap < 0` disables merging.
- `PassageDeduplicator.Build`:
  - Candidates and the strongest chunk per group now tie-break on `ChunkId` (ordinal), so grouping is deterministic.
  - The final order uses `PassageRanking.Order`, followed by `MergeAdjacent(options.AdjacentMergeGap)`.
  - The chapter check for a group now uses the group's first verse id that exists in the verse map. Previously it used `g[0].VerseIds.First()`, which could throw `KeyNotFoundException` when a chunk's first id was missing from the map.
- `HybridSearchService` orders its final results with the same comparer.
- New option `HybridSearchOptions.AdjacentMergeGap` / config `Search:AdjacentMergeGap`. It defaults to `-1` (off), so existing ranking behaviour is unchanged apart from deterministic ties.

## Offline outcome

The captured passages never share a verse id: the existing overlap dedupe already holds. The tuning knobs that remain are tie order and adjacent-passage merging.

| Config | MRR@10 | Recall@5 | Queries with top-10 changed | Passages merged |
| --- | ---: | ---: | ---: | ---: |
| Captured API order | 0.8611 | 0.8500 | 0 | 0 |
| Tie-break order (default) | 0.8611 | 0.8500 | 1 | 0 |
| Tie-break + merge gap 0, cap 10 | 0.8611 | 0.8500 | 2 | 9 |
| Tie-break + merge gap 1, cap 10 | 0.8611 | 0.8500 | 5 | 13 |
| Tie-break + merge gap 2, cap 10 | 0.8611 | 0.8500 | 6 | 17 |
| Tie-break + merge gap 2, cap 15 | 0.8611 | 0.8500 | 8 | 22 |

- 2 adjacent exact-score ties exist in the captures:
  - q31, ranks 25/26: 1 Corintios 15:31-37 vs 1 Pedro 3:17-21. The captured order already matches the dense tie-break.
  - q35, ranks 7/8: Isaías 11:1-10 (dense 0.00889) vs Isaías 29:17-23 (dense 0.01111). The tie-break swaps them. Neither is relevant, so the metrics do not move.
- 112 same-chapter, non-overlapping passage pairs appear in the top-30. The merges that happen land at or below the first relevant hit, or swap irrelevant neighbours, so MRR@10 and Recall@5 are flat for every gap tested.
- Also checked with a throwaway script, not shipped:
  - A same-chapter diversity penalty (score × (1−λ)^k for the k-th passage from a chapter) hurts. λ=0.05 gives MRR 0.8602 and Recall@5 0.8250; λ=0.3 gives MRR 0.8561.
  - Boosting by layer count or lexical RRF gives at most +0.004 MRR@10 on 40 queries. That is within label noise, so it was rejected as overfitting.

## Decision

- Ship the deterministic tie-break, which is metric-neutral and removes nondeterminism.
- Ship the adjacent merge as opt-in only (`Search:AdjacentMergeGap`, default -1). It reduces near-duplicate same-chapter passages but shows no measured relevance gain on this fixture.

The remaining misses are not dedupe or tie problems:
- q04, q16, q24 and q36 rank the Luke 6:27-36 parallel first, but the labels list only the Matthew verses.
- q11, q30 and q37 are conceptual queries where the dense retrieval order is the limit.

Caveat: the replay runs on final API passages. Production applies the tie-break to chunk candidates before passage windowing as well, and the captures cannot measure that part. Unit tests in `tests/CorpusLens.UnitTests/PassageRankingTests.cs` cover it.
