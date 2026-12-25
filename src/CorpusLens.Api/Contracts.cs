using CorpusLens.Core;

namespace CorpusLens.Api;

// The response bodies of the public API. They are named types, not anonymous objects, so that the
// OpenAPI document describes them and the web client can be generated from it.

public sealed record HealthResponse(string Status, int Phase, string Coverage, bool EmbeddingsPopulated, bool Phase6BackfillPending);

public sealed record CorpusInfo(string Language, string Edition, bool Available, bool EmbeddingsPopulated, bool Phase6BackfillPending);

public sealed record ChapterVerse(string Id, int Number, string Text, string BookName, string JwLink, string WolLink);

public sealed record ChapterResponse(string Language, int Book, int Chapter, IReadOnlyList<ChapterVerse> Verses);

public sealed record CitationResponse(Citation? Citation);
