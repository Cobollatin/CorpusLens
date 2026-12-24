using System.Text.Json;
using CorpusLens.Api;
using CorpusLens.Core;
using CorpusLens.Infrastructure;

namespace CorpusLens.UnitTests;

public sealed class QueryBoundaryTests
{
    [Theory]
    [InlineData("sample\u202esignal")]
    [InlineData("sample\u200bsignal")]
    [InlineData("sample\u000bsignal")]
    [InlineData("sample\u0085signal")]
    public void UnsupportedInvisibleControlsFailAtEveryQueryBoundary(string text)
    {
        Assert.Contains("query", ApiHardening.ValidateSearch(new SearchQuery(text, "E", null)).Keys);
        Assert.Throws<ArgumentException>(() => new QueryNormalizer().Normalize(text, "en"));
        Assert.Null(new CitationQueryParser().Parse("Genesis 1:1 " + text));
    }

    [Fact]
    public void RawOverlongWhitespaceCannotNormalizeIntoAnAcceptedQuery()
    {
        var raw = new string(' ', 501) + "fixture";
        Assert.Throws<ArgumentException>(() => new QueryNormalizer().Normalize(raw, "en"));
    }

    [Theory]
    [InlineData("edition\u202e")]
    [InlineData("edition\r\n")]
    [InlineData("edition\u0000")]
    public void EditionFilterRejectsControls(string edition)
    {
        Assert.Contains("edition", ApiHardening.ValidateSearch(new SearchQuery("sample", "E", edition)).Keys);
    }

    [Fact]
    public void QueryBoundaryPreservesOrdinaryWhitespaceAndSpanishUnicode()
    {
        var raw = "  SEÑAL\tNÁCAR\r\n😀 ";
        Assert.Empty(ApiHardening.ValidateSearch(new SearchQuery(raw, "S", "Sample Edition", 50, "Lexical")));
        Assert.Equal("señal nácar 😀", new QueryNormalizer().Normalize(raw, "es"));
        Assert.NotEmpty(LexicalQuery.Terms(raw, "S"));
    }

    [Fact]
    public void PathologicalTextIsBoundedAndOracleSyntaxStaysLiteral()
    {
        var raw = string.Join(" ", Enumerable.Range(0, 35).Select(i => $"term{i}")) + " {x} | ** / ../ :";
        var terms = LexicalQuery.Terms(raw, "E");
        Assert.Equal(32, terms.Length);
        Assert.Equal(string.Join(" ACCUM ", terms.Select(t => "{" + t + "}")), LexicalQuery.OracleText(raw, "E"));
        Assert.Null(new CitationQueryParser().Parse(string.Concat(Enumerable.Repeat("a ", 249)) + ":?"));
        Assert.Contains("limit", ApiHardening.ValidateSearch(new SearchQuery("sample", "E", null, 51)).Keys);
    }

    private static Dictionary<string, Verse> Verses(int book, int chapter, int count) =>
        Enumerable.Range(1, count).Select(n => new Verse(book, chapter, n, $"invented fixture {n}", "Sample", BibleVerseId.Format(book, chapter, n)))
            .ToDictionary(v => v.SpanId, StringComparer.Ordinal);

    [Fact]
    public void SparseSectionChunkCannotExpandResponseBeyondTenVerses()
    {
        var verses = Verses(1, 1, 30);
        var focus = BibleVerseId.Format(1, 1, 20);
        SearchCandidate[] candidates =
        [
            new("section", "PericopeSection", [BibleVerseId.Format(1, 1, 1), focus], null, null, 1, 1),
            new("focus", "SingleVerse", [focus], null, null, 1, 1)
        ];
        var result = Assert.Single(new PassageDeduplicator().Build(candidates, verses, [], "E", new(), null, 10));
        Assert.InRange(result.Verses.Count, 1, 10);
        Assert.Contains(result.Verses, v => v.Id == focus);
    }

    [Fact]
    public void SameBookLabelDoesNotMergeDistinctCanonicalBooks()
    {
        SearchResult First(int book) => new("Sample 1:1", "Sample", 1, null, 1, 0, 0, ["SingleVerse"],
            [new(BibleVerseId.Format(book, 1, 1), 1, "invented fixture", true, null, null)]);
        Assert.Equal(2, PassageRanking.MergeAdjacent([First(1), First(2)], 0).Count);
    }

    [Fact]
    public async Task EqualScoreWindowAndConcurrentOrderingAreStable()
    {
        var verses = Enumerable.Range(1, 20).SelectMany(chapter => Verses(1, chapter, 1))
            .ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal);
        var candidates = verses.Keys.Select(id => new SearchCandidate("fixture-" + id, "SingleVerse", [id], null, null, 1, 1)).ToArray();
        string Run(IEnumerable<SearchCandidate> order) => JsonSerializer.Serialize(
            new PassageDeduplicator().Build(order.ToArray(), verses, [], "E", new(), null, 5));
        var expected = Run(candidates);
        var results = await Task.WhenAll(Enumerable.Range(0, 12).Select(i => Task.Run(() =>
            Run(i % 2 == 0 ? candidates : candidates.Reverse()))));
        Assert.All(results, result => Assert.Equal(expected, result));
        Assert.Equal(5, JsonDocument.Parse(expected).RootElement.GetArrayLength());
    }

    [Fact]
    public void JsonResponseEscapesLiteralInventedMarkupWithoutChangingText()
    {
        var text = "<fixture>&\"literal\"";
        var id = BibleVerseId.Format(1, 1, 1);
        var verses = new Dictionary<string, Verse> { [id] = new(1, 1, 1, text, "Sample", id) };
        var results = new PassageDeduplicator().Build([new("fixture", "SingleVerse", [id], null, null, 1, 1)], verses, [], "E", new(), null, 10);
        var json = JsonSerializer.Serialize(results);
        Assert.DoesNotContain("<fixture>", json, StringComparison.Ordinal);
        using var document = JsonDocument.Parse(json);
        Assert.Equal(text, document.RootElement[0].GetProperty("Verses")[0].GetProperty("Text").GetString());
    }
}
