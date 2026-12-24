using CorpusLens.Core;

namespace CorpusLens.UnitTests;

public class PassageRankingTests
{
    private static SearchResult Result(string book, int chapter, int start, int end, double score, double dense = 0, double lexical = 0, int bookNumber = 23)
    {
        var verses = Enumerable.Range(start, end - start + 1)
            .Select(n => new PassageVerse(BibleVerseId.Format(bookNumber, chapter, n), n, $"v{n}", n == start, null, null)).ToArray();
        var reference = $"{book} {chapter}:{start}" + (end != start ? $"-{end}" : "");
        return new SearchResult(reference, book, chapter, null, score, dense, lexical, ["SingleVerse"], verses);
    }

    [Fact]
    public void Order_SortsByScoreDescending()
    {
        var ordered = PassageRanking.Order([Result("Isaiah", 1, 1, 3, 0.01), Result("Isaiah", 2, 1, 3, 0.03), Result("Isaiah", 3, 1, 3, 0.02)]);
        Assert.Equal(["Isaiah 2:1-3", "Isaiah 3:1-3", "Isaiah 1:1-3"], ordered.Select(r => r.Reference));
    }

    [Fact]
    public void Order_BreaksScoreTiesOnDenseThenLexical()
    {
        var lowDense = Result("Isaiah", 11, 1, 10, 0.012133, dense: 0.010, lexical: 0.003);
        var highDense = Result("Isaiah", 29, 17, 23, 0.012133, dense: 0.011, lexical: 0.001);
        var highLexical = Result("Isaiah", 40, 1, 5, 0.012133, dense: 0.010, lexical: 0.004);
        var ordered = PassageRanking.Order([lowDense, highLexical, highDense]);
        Assert.Equal([highDense, highLexical, lowDense], ordered);
    }

    [Fact]
    public void Order_FullTiesAreDeterministicByCanonicalVerseOrder()
    {
        var later = Result("Isaiah", 29, 17, 23, 0.5, 0.1, 0.1);
        var earlier = Result("Isaiah", 11, 1, 10, 0.5, 0.1, 0.1);
        Assert.Equal([earlier, later], PassageRanking.Order([later, earlier]));
        Assert.Equal([earlier, later], PassageRanking.Order([earlier, later]));
    }

    [Fact]
    public void MergeAdjacent_NegativeGapIsDisabled()
    {
        var input = new[] { Result("Matthew", 5, 1, 5, 0.3), Result("Matthew", 5, 6, 8, 0.2) };
        Assert.Same(input, PassageRanking.MergeAdjacent(input, -1));
    }

    [Fact]
    public void MergeAdjacent_FoldsContiguousSameChapterPassageIntoHigherRanked()
    {
        var top = Result("Matthew", 5, 6, 8, 0.3, dense: 0.01);
        var other = Result("Luke", 6, 27, 36, 0.25);
        var contiguous = Result("Matthew", 5, 3, 5, 0.2, dense: 0.02);
        var merged = PassageRanking.MergeAdjacent([top, other, contiguous], 0);

        Assert.Equal(2, merged.Count);
        Assert.Equal("Matthew 5:3-8", merged[0].Reference);
        Assert.Equal(0.3, merged[0].Score);
        Assert.Equal(0.02, merged[0].DenseRrf);
        Assert.Equal(Enumerable.Range(3, 6), merged[0].Verses.Select(v => v.Number));
        Assert.Same(other, merged[1]);
    }

    [Fact]
    public void MergeAdjacent_RespectsGapAndSpanCap()
    {
        var top = Result("Psalms", 37, 1, 5, 0.3);
        var gapOfTwo = Result("Psalms", 37, 8, 9, 0.2);
        Assert.Equal(2, PassageRanking.MergeAdjacent([top, gapOfTwo], 1).Count);
        Assert.Single(PassageRanking.MergeAdjacent([top, gapOfTwo], 2));
        Assert.Equal(2, PassageRanking.MergeAdjacent([top, gapOfTwo], 2, maxVerses: 8).Count);
    }

    [Fact]
    public void MergeAdjacent_NeverMergesAcrossChaptersOrBooks()
    {
        var input = new[] { Result("John", 3, 16, 18, 0.3), Result("John", 4, 1, 3, 0.2), Result("Luke", 3, 19, 20, 0.1) };
        Assert.Equal(3, PassageRanking.MergeAdjacent(input, 5).Count);
    }

    [Fact]
    public void MergeAdjacent_OverlappingVersesAreNotDuplicated()
    {
        var merged = PassageRanking.MergeAdjacent([Result("Romans", 12, 14, 18, 0.3), Result("Romans", 12, 16, 21, 0.2)], 0);
        Assert.Single(merged);
        Assert.Equal(Enumerable.Range(14, 8), merged[0].Verses.Select(v => v.Number));
        Assert.Equal("Romans 12:14-21", merged[0].Reference);
    }

    [Fact]
    public void Deduplicator_TiedCandidatesProduceSameOrderRegardlessOfInputOrder()
    {
        var verses = Enumerable.Range(1, 40).SelectMany(n => new[] { (Chapter: 11, N: n), (Chapter: 29, N: n) })
            .ToDictionary(x => BibleVerseId.Format(23, x.Chapter, x.N), x => new Verse(23, x.Chapter, x.N, $"v{x.N}", "Isaiah", BibleVerseId.Format(23, x.Chapter, x.N)));
        var a = new SearchCandidate("b-chunk", "SingleVerse", [BibleVerseId.Format(23, 29, 20)], null, null, 3, 3);
        var b = new SearchCandidate("a-chunk", "SingleVerse", [BibleVerseId.Format(23, 11, 5)], null, null, 3, 3);
        var forward = new PassageDeduplicator().Build([a, b], verses, [], "E", new(), null, 10);
        var reverse = new PassageDeduplicator().Build([b, a], verses, [], "E", new(), null, 10);
        Assert.Equal(forward.Select(r => r.Reference), reverse.Select(r => r.Reference));
        Assert.Equal(11, forward[0].Chapter);
    }

    [Fact]
    public void Deduplicator_AdjacentMergeIsOptIn()
    {
        var verses = Enumerable.Range(1, 40).ToDictionary(n => BibleVerseId.Format(40, 5, n), n => new Verse(40, 5, n, $"v{n}", "Matthew", BibleVerseId.Format(40, 5, n)));
        var hits = new[]
        {
            new SearchCandidate("p1", "PericopeSection", Enumerable.Range(1, 5).Select(n => BibleVerseId.Format(40, 5, n)).ToArray(), null, null, 1, 1),
            new SearchCandidate("p2", "PericopeSection", Enumerable.Range(6, 4).Select(n => BibleVerseId.Format(40, 5, n)).ToArray(), null, null, 2, 2),
        };
        Assert.Equal(2, new PassageDeduplicator().Build(hits, verses, [], "E", new(), null, 10).Count);
        var merged = new PassageDeduplicator().Build(hits, verses, [], "E", new(AdjacentMergeGap: 0), null, 10);
        Assert.Single(merged);
        Assert.Equal("Matthew 5:1-9", merged[0].Reference);
    }

    [Fact]
    public void MergeAdjacentRetainsBothPrimaryVerseFlagsWithoutDuplicateText()
    {
        var kept = Result("Sample", 1, 1, 3, 0.3);
        var other = Result("Sample", 1, 2, 4, 0.2);
        var merged = Assert.Single(PassageRanking.MergeAdjacent([kept, other], 0));
        Assert.Equal([1, 2, 3, 4], merged.Verses.Select(verse => verse.Number));
        Assert.Equal([1, 2], merged.Verses.Where(verse => verse.IsPrimaryHighlight).Select(verse => verse.Number));
        Assert.Equal(0.3, merged.Score);
        Assert.Equal(kept.Verses[1].Text, merged.Verses[1].Text);
    }
}
