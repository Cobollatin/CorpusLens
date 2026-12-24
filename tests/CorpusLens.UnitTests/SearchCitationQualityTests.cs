using CorpusLens.Core;
using CorpusLens.Infrastructure;
using Microsoft.Extensions.Configuration;

namespace CorpusLens.UnitTests;

public sealed class SearchCitationQualityTests : IDisposable
{
    private readonly string directory = Path.Combine(Path.GetTempPath(), $"corpus-fixture-{Guid.NewGuid():N}");

    public void Dispose()
    {
        if (Directory.Exists(directory)) Directory.Delete(directory, recursive: true);
    }

    private static Verse FixtureVerse(int chapter, string text, string bookLabel) =>
        new(1, chapter, 1, text, bookLabel, BibleVerseId.Format(1, chapter, 1));

    private static CorpusSnapshot Snapshot(string language, string text, bool reverse = false)
    {
        var label = language == "S" ? "Muestra" : "Sample";
        var revision = $"fixture-{language}";
        Verse[] verses = [FixtureVerse(1, text, label), FixtureVerse(2, text, label)];
        var spans = verses.Select(v => new TextSpan(v.SpanId, v.SpanId, v.Text, Hashes.Sha256(v.Text), null)).ToArray();
        var chunks = new InMemoryChunkingPipeline().Build(revision, verses, []);
        var audit = new CoverageAuditor().Audit(revision, spans, chunks);
        Assert.True(audit.Passed);
        return new("1", language, "fixture", "fixture", "fixture", "fixture", CorpusVersions.Normalization,
            "invented test material", null, Hashes.Sha256(string.Join("|", spans.Select(s => s.Sha256))),
            reverse ? verses.Reverse().ToArray() : verses, [], spans,
            reverse ? chunks.Reverse().ToArray() : chunks, audit, []);
    }

    private async Task<LocalSnapshotSearchCorpus> WriteCorpusAsync(
        CorpusSnapshot english, CorpusSnapshot? spanish = null, IReadOnlyDictionary<string, float[]>? vectors = null)
    {
        await CorpusSnapshotSerializer.WriteAsync(english, Path.Combine(directory, "nwt_E.snapshot.json"));
        if (spanish is not null)
            await CorpusSnapshotSerializer.WriteAsync(spanish, Path.Combine(directory, "nwt_S.snapshot.json"));
        return new LocalSnapshotSearchCorpus(directory, vectors);
    }

    [Theory]
    [InlineData("   GÉNESIS 1 : 1 – 2  ")]
    [InlineData("Ge\u0301nesis 1:1-2")]
    [InlineData("Genesis 1:1—2")]
    public void CitationNormalizesBilingualAccentsAndRangePunctuation(string query)
    {
        var citation = Assert.IsType<Citation>(new CitationQueryParser().Parse(query));
        Assert.Equal(1, citation.Book);
        Assert.Equal(1, citation.Chapter);
        Assert.Equal(["01001001", "01001002"], citation.VerseIds);
    }

    [Theory]
    [InlineData("Genesis 1:١")]
    [InlineData("Genesis 1:1 - 1000")]
    [InlineData("Genesis 1:1 -")]
    [InlineData("Genesis 1:1\u0301")]
    [InlineData("Genesis 1:1-0")]
    [InlineData("Genesis 0:1")]
    public void MalformedCitationIsNotPartialAndDoesNotThrow(string input) =>
        Assert.Null(new CitationQueryParser().Parse(input));

    [Fact]
    public void CitationRejectsOverlongAndInvalidUnicode()
    {
        var parser = new CitationQueryParser();
        Assert.Null(parser.Parse(new string('x', 501) + " Genesis 1:1"));
        Assert.Null(parser.Parse("Genesis 1:1 \ud800"));
    }

    [Fact]
    public void QueryAndLexicalNormalizationAreBilingualAndSafe()
    {
        var normalizer = new QueryNormalizer();
        var decomposed = normalizer.Normalize("  SeN\u0303AL   NÁCAR! ", "es");
        Assert.Equal("señal nácar!", decomposed);
        Assert.Equal(normalizer.CacheKey(decomposed, "S"),
            normalizer.CacheKey(normalizer.Normalize("SEÑAL NÁCAR!", "es"), "S"));
        Assert.NotEqual(normalizer.CacheKey(decomposed, "E"), normalizer.CacheKey(decomposed, "S"));
        Assert.Equal(["senal", "nacar"], LexicalQuery.Terms("¿SEÑAL, NÁCAR? {señal}", "S"));
        Assert.Equal("{sample} ACCUM {signal}", LexicalQuery.OracleText(" PLEASE [sample] && signal! ", "E"));
        Assert.Equal("{zzzzzzzz}", LexicalQuery.OracleText("!!! {} &", "E"));
        Assert.Throws<ArgumentException>(() => normalizer.Normalize(" \t ", "en"));
        Assert.Throws<ArgumentException>(() => normalizer.Normalize(new string('x', 501), "en"));
        Assert.Throws<ArgumentException>(() => normalizer.Normalize("sample\0signal", "en"));
    }

    [Fact]
    public async Task EqualLexicalAndDenseScoresHaveStableRanksAcrossChunkOrdering()
    {
        var snapshot = Snapshot("E", "sample amber signal");
        var vectors = snapshot.Chunks.ToDictionary(c => c.Id, _ => new float[] { 1, 0 });
        var first = await WriteCorpusAsync(snapshot, vectors: vectors);
        var second = await WriteCorpusAsync(Snapshot("E", "sample amber signal", reverse: true), vectors: vectors);
        foreach (var mode in new[] { "Lexical", "Semantic", "Hybrid" })
        {
            var vector = mode == "Lexical" ? null : new float[] { 1, 0 };
            var a = first.Retrieve("sample signal", "E", null, vector, mode)
                .Select(c => (c.ChunkId, c.DenseRank, c.LexicalRank)).ToArray();
            var b = second.Retrieve("sample signal", "E", null, vector, mode)
                .Select(c => (c.ChunkId, c.DenseRank, c.LexicalRank)).ToArray();
            Assert.NotEmpty(a);
            Assert.Equal(a, b);
        }
    }

    [Fact]
    public async Task InvalidDenseVectorsDoNotAcquireRanks()
    {
        var snapshot = Snapshot("E", "sample amber signal");
        var vectors = snapshot.Chunks.ToDictionary(c => c.Id, _ => new float[] { 1, 0 });
        vectors[snapshot.Chunks[0].Id] = [0, 0];
        vectors[snapshot.Chunks[1].Id] = [float.NaN, 1];
        vectors[snapshot.Chunks[2].Id] = [1];
        var corpus = await WriteCorpusAsync(snapshot, vectors: vectors);
        var hits = corpus.Retrieve("sample signal", "E", null, [1, 0], "Hybrid");
        foreach (var invalid in snapshot.Chunks.Take(3))
        {
            var hit = Assert.Single(hits, x => x.ChunkId == invalid.Id);
            Assert.Null(hit.DenseRank);
            Assert.Null(hit.DenseScore);
            Assert.NotNull(hit.LexicalRank);
        }
    }

    [Fact]
    public async Task BilingualSearchCitationPreservesActualSyntheticMetadata()
    {
        var corpus = await WriteCorpusAsync(Snapshot("E", "sample amber signal"), Snapshot("S", "señal nácar inventada"));
        var spanish = corpus.Retrieve("¿SEÑAL, NÁCAR?", "S", null, null, "Lexical");
        Assert.NotEmpty(spanish);
        Assert.All(spanish, hit => Assert.Equal("S", hit.Language));
        Assert.Empty(corpus.Retrieve("nacar", "E", null, null, "Lexical"));
        var citation = Assert.IsType<Citation>(new CitationQueryParser().Parse("Génesis 1:1"));
        var verseMap = corpus.Verses.Where(pair => pair.Key.StartsWith("S:", StringComparison.Ordinal))
            .ToDictionary(pair => pair.Key[2..], pair => pair.Value);
        var results = new PassageDeduplicator().Build(spanish, verseMap, corpus.Pericopes, "S", new(), citation, 10);
        var result = Assert.Single(results, item => item.Chapter == 1);
        Assert.Equal("Muestra 1:1", result.Reference);
        var verse = Assert.Single(result.Verses);
        Assert.Equal("01001001", verse.Id);
        Assert.Equal(1, verse.Number);
        Assert.Equal("señal nácar inventada", verse.Text);
        Assert.True(verse.IsPrimaryHighlight);
        Assert.Contains("wtlocale=S&bible=01001001", verse.JwLink);
        Assert.Contains("/es/", verse.WolLink);
        Assert.Contains("#v=1:1:1", verse.WolLink);
    }

    [Fact]
    public async Task SearchResultSectionUsesRequestedLanguage()
    {
        var english = Snapshot("E", "sample amber signal") with { Pericopes = [new Pericope(1, 1, 1, 1, "Sample heading")] };
        var spanish = Snapshot("S", "señal nácar inventada") with { Pericopes = [new Pericope(1, 1, 1, 1, "Encabezado de muestra")] };
        var corpus = await WriteCorpusAsync(english, spanish);
        var normalizer = new QueryNormalizer();
        var embeddings = new CachedQueryEmbeddingService(normalizer, new QueryVectorCache(), new NullQueryEmbeddingCacheRepository(),
            new RejectingEmbedder(), new OpenAiSpendGuard(), new ConfigurationBuilder().Build());
        var service = new HybridSearchService(corpus, normalizer, new CitationQueryParser(), embeddings, new NoOpReranker(), new PassageDeduplicator(), new());
        var en = await service.SearchAsync(new SearchQuery("sample signal", "E", null, Mode: "Lexical"));
        var es = await service.SearchAsync(new SearchQuery("señal nácar", "S", null, Mode: "Lexical"));
        Assert.Equal("Sample heading", Assert.Single(en.Results, result => result.Chapter == 1).Section);
        Assert.Equal("Encabezado de muestra", Assert.Single(es.Results, result => result.Chapter == 1).Section);
    }

    [Fact]
    public async Task SearchWindowAndEditionFiltersRemainStableAcrossConcurrentRequests()
    {
        var corpus = await WriteCorpusAsync(Snapshot("E", "invented amber signal"), Snapshot("S", "señal inventada"));
        var normalizer = new QueryNormalizer();
        var embeddings = new CachedQueryEmbeddingService(normalizer, new QueryVectorCache(), new NullQueryEmbeddingCacheRepository(),
            new RejectingEmbedder(), new OpenAiSpendGuard(), new ConfigurationBuilder().Build());
        var service = new HybridSearchService(corpus, normalizer, new CitationQueryParser(), embeddings, new NoOpReranker(), new PassageDeduplicator(), new());
        var requests = Enumerable.Range(0, 8).Select(_ => service.SearchAsync(new SearchQuery("invented amber", "E", null, 1, "Lexical")));
        var replies = await Task.WhenAll(requests);
        Assert.All(replies, reply =>
        {
            Assert.Single(reply.Results);
            Assert.Equal(replies[0].Results[0].Reference, reply.Results[0].Reference);
            Assert.Equal("Lexical", reply.Mode);
            Assert.All(reply.Results[0].Verses, verse => Assert.Contains("invented", verse.Text, StringComparison.Ordinal));
        });
        var unknownEdition = await service.SearchAsync(new SearchQuery("invented amber", "E", "fixture-other", 10, "Lexical"));
        Assert.Empty(unknownEdition.Results);
        Assert.Empty((await service.SearchAsync(new SearchQuery("invented amber", "S", null, 10, "Lexical"))).Results);
    }
    private sealed class RejectingEmbedder : IQueryEmbedder
    {
        public Task<float[]> EmbedAsync(string query, CancellationToken token) => throw new InvalidOperationException("Fixture must remain lexical.");
    }

    [Theory]
    [InlineData("language")]
    [InlineData("identity")]
    [InlineData("duplicate")]
    [InlineData("missing-segment")]
    [InlineData("cross-chapter")]
    [InlineData("empty-segment")]
    public async Task InvalidSnapshotMetadataFailsWithExplicitDataError(string defect)
    {
        var valid = Snapshot("E", "sample amber signal");
        var first = valid.Verses[0];
        var chunk = valid.Chunks[0];
        var invalid = defect switch
        {
            "language" => valid with { Language = "S" },
            "identity" => valid with { Verses = [first with { Book = 2 }, valid.Verses[1]] },
            "duplicate" => valid with { Verses = [first, first] },
            "missing-segment" => valid with
            {
                Chunks = [chunk with {
                Segments = [chunk.Segments[0] with { TextSpanId = "missing" }] }]
            },
            "cross-chapter" => valid with
            {
                Chunks = [chunk with {
                Segments = [chunk.Segments[0], chunk.Segments[0] with { TextSpanId = valid.Verses[1].SpanId }] }]
            },
            "empty-segment" => valid with { Chunks = [chunk with { Segments = [] }] },
            _ => throw new InvalidOperationException(),
        };
        await Assert.ThrowsAsync<InvalidDataException>(() => WriteCorpusAsync(invalid));
    }
}
