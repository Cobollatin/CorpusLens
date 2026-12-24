# Search and citation quality assurance

This change exercises citation parsing, Unicode normalization, local snapshot retrieval and result metadata with small invented English/Spanish text fixtures only. It does not access, download, publish, or embed a real corpus, external database or model.

- Citation recognition: case, whitespace, decomposed and composed Spanish accents, punctuation and range separators; malformed numeric references must not throw or return a valid-looking partial range. Keep existing conversational reference semantics.
- Local index: deterministic equal-score lexical and dense ranks independent of chunk insertion order; invalid vectors must not contribute a rank. Language isolation and stable metadata (canonical verse id, number, book/chapter labels, exact synthetic text, highlights and language-specific link strings); no external link retrieval.
- Local snapshot validation: reject mismatched language, duplicate/malformed verse identities, missing segment references or cross-chapter chunks rather than returning misattributed citations.
- Search input: existing length, empty/malformed validation and safe Unicode/punctuation handling; ensure explicit structured errors where the request is invalid and no exception leakage. No actual external calls.
- Tests first against existing functions. Preserve existing unit/browser gates and dependency policy; no added dependency. Run exact Docker-only offline software gates and public hygiene. Preview deployment disabled for the review branch. No live changes.

Regression evidence: the original local index assigned differing equal-score ranks when chunk order was reversed, returned ranks for invalid vectors, accepted inconsistent verse/chunk metadata, and mixed localized section headings. Citation variants could throw or silently shorten invalid ranges. Search and citation endpoints accepted embedded null controls. These fixture-only failures are now covered with stable metadata and explicit invalid-input behavior.
