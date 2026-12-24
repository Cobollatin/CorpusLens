# Search query and response boundary regression coverage

This suite complements the existing search/citation quality tests. All new fixtures use invented labels and text; no corpus files, database or embedding provider are needed.

- Search input is at most 500 UTF-16 code units before normalization. Ordinary spaces, tab, carriage return and newline may be normalized; other control characters, invisible format characters and malformed surrogate pairs are rejected. Valid Spanish accents and supplementary Unicode remain supported. Edition labels are still optional and bounded, but controls are rejected. Citation parsing preserves its grammar with a bounded regex timeout; a timeout cannot produce a partial citation.
- The existing limit window remains 1–50, and the web request remains 10. No offset, cursor, pagination endpoint or export is introduced. Language and edition filters and lexical-only fixture requests are tested. Equal-score ordering is checked over repeated concurrent queries; adjacent merges require the same canonical book/chapter, not just matching display labels. Sparse section hits cannot expand passages past the ten-verse bound.
- The browser validates actual request text and the response shape before rendering, including the current ten-result window, per-result verse count and numeric bounds, text fields and HTTPS links to their corresponding source hosts. Literal markup stays text (no HTML insertion). Invalid responses are not displayed as valid or stale results. Valid existing server metadata and Spanish/English copy remain supported.
- API and Angular tests use in-process HTTP and DOM fixture assertions only, no external requests. JSON response literals are checked through serialization and decoding, without fetching any source links.

The current search API does not expose a result export operation. Existing contracts and result mode semantics remain unchanged.
