namespace CorpusLens.Core;

// Final ordering and adjacent-passage dedupe over built passages. Kept pure (no corpus lookups) so
// tools/RerankEval can replay it over captured API responses and match production exactly.
public static class PassageRanking
{
    // Equal fused scores are common (identical RRF rank pairs give identical totals). LINQ's stable sort
    // would otherwise fall back to retrieval order, which is not guaranteed across corpus backends.
    // Ties break on dense RRF, then lexical RRF, then canonical verse order.
    public static readonly IComparer<SearchResult> Comparer = Comparer<SearchResult>.Create(Compare);

    public static int Compare(SearchResult? a, SearchResult? b)
    {
        if (ReferenceEquals(a, b)) return 0;
        if (a is null) return 1;
        if (b is null) return -1;
        var byScore = b.Score.CompareTo(a.Score);
        if (byScore != 0) return byScore;
        var byDense = b.DenseRrf.CompareTo(a.DenseRrf);
        if (byDense != 0) return byDense;
        var byLexical = b.LexicalRrf.CompareTo(a.LexicalRrf);
        if (byLexical != 0) return byLexical;
        var byVerse = string.CompareOrdinal(FirstVerseId(a), FirstVerseId(b));
        return byVerse != 0 ? byVerse : string.CompareOrdinal(a.Reference, b.Reference);
    }

    public static IReadOnlyList<SearchResult> Order(IEnumerable<SearchResult> results) => results.Order(Comparer).ToArray();

    // Merges a lower-ranked passage into a higher-ranked one from the same chapter when the verse ranges
    // overlap or sit within maxGap verses of each other and the merged span stays within maxVerses.
    // maxGap < 0 disables merging. The higher-ranked passage keeps its score, section and position.
    public static IReadOnlyList<SearchResult> MergeAdjacent(IReadOnlyList<SearchResult> ordered, int maxGap, int maxVerses = 10)
    {
        if (maxGap < 0 || ordered.Count < 2) return ordered;
        var output = new List<SearchResult>(ordered.Count);
        foreach (var result in ordered)
        {
            var index = output.FindIndex(kept => CanMerge(kept, result, maxGap, maxVerses));
            if (index < 0) output.Add(result);
            else output[index] = Merge(output[index], result);
        }
        return output;
    }

    private static bool CanMerge(SearchResult kept, SearchResult other, int maxGap, int maxVerses)
    {
        if (kept.Verses.Count == 0 || other.Verses.Count == 0) return false;
        if (kept.Chapter != other.Chapter || !string.Equals(kept.BookName, other.BookName, StringComparison.Ordinal)) return false;
        var keptId = FirstVerseId(kept);
        var otherId = FirstVerseId(other);
        // The display label is not an identity; identical localized labels can describe distinct books.
        if (keptId.Length != 8 || otherId.Length != 8 || !keptId.AsSpan(0, 5).SequenceEqual(otherId.AsSpan(0, 5))) return false;
        var (keptStart, keptEnd) = Span(kept);
        var (otherStart, otherEnd) = Span(other);
        var gap = Math.Max(otherStart - keptEnd, keptStart - otherEnd) - 1;
        return gap <= maxGap && Math.Max(keptEnd, otherEnd) - Math.Min(keptStart, otherStart) + 1 <= maxVerses;
    }

    private static SearchResult Merge(SearchResult kept, SearchResult other)
    {
        var otherPrimary = other.Verses.Where(v => v.IsPrimaryHighlight).Select(v => v.Id).ToHashSet(StringComparer.Ordinal);
        var verses = kept.Verses.Select(v => otherPrimary.Contains(v.Id) ? v with { IsPrimaryHighlight = true } : v)
            .Concat(other.Verses.Where(v => kept.Verses.All(k => k.Id != v.Id)))
            .OrderBy(v => v.Number).ToArray();
        var reference = $"{kept.BookName} {kept.Chapter}:{verses[0].Number}" + (verses[^1].Number != verses[0].Number ? $"-{verses[^1].Number}" : "");
        return kept with
        {
            Reference = reference,
            Verses = verses,
            Layers = kept.Layers.Concat(other.Layers).Distinct().ToArray(),
            DenseRrf = Math.Max(kept.DenseRrf, other.DenseRrf),
            LexicalRrf = Math.Max(kept.LexicalRrf, other.LexicalRrf),
        };
    }

    private static (int Start, int End) Span(SearchResult result) => (result.Verses.Min(v => v.Number), result.Verses.Max(v => v.Number));

    private static string FirstVerseId(SearchResult result) => result.Verses.Count == 0 ? "" : result.Verses.MinBy(v => v.Number)!.Id;
}
