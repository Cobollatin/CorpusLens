using System.Text.Json;
using CorpusLens.Core;
using CorpusLens.Infrastructure;

namespace CorpusLens.UnitTests;

/// <summary>A small bilingual corpus of text written for these tests, stored as real snapshots.</summary>
internal static class SampleCorpus
{
    private sealed record Edition(string BookName, string Heading, string[] Verses);
    private sealed record Passage(int Book, int Chapter, int FirstVerse, Edition E, Edition S);
    private sealed record Sample(string About, Passage[] Passages);

    /// <summary>Writes nwt_E.snapshot.json and nwt_S.snapshot.json, the file names that the API reads.</summary>
    public static async Task WriteSnapshotsAsync(string directory)
    {
        await using var stream = File.OpenRead(Path.Combine(NwtEpubCorpusAdapter.FindRepositoryRoot(), "tests", "CorpusLens.UnitTests", "Fixtures", "sample-corpus.json"));
        var sample = await JsonSerializer.DeserializeAsync<Sample>(stream, JsonSerializerOptions.Web) ?? throw new InvalidDataException("The sample corpus is empty.");
        await WriteAsync(directory, sample, "E", passage => passage.E);
        await WriteAsync(directory, sample, "S", passage => passage.S);
    }

    private static Task WriteAsync(string directory, Sample sample, string language, Func<Passage, Edition> select)
    {
        var verses = sample.Passages.SelectMany(passage => select(passage).Verses.Select((text, index) =>
        {
            var number = passage.FirstVerse + index;
            return new Verse(passage.Book, passage.Chapter, number, text, select(passage).BookName, BibleVerseId.Format(passage.Book, passage.Chapter, number));
        })).ToArray();
        var pericopes = sample.Passages
            .Select(passage => new Pericope(passage.Book, passage.Chapter, passage.FirstVerse, passage.FirstVerse + select(passage).Verses.Length - 1, select(passage).Heading))
            .ToArray();
        var spans = verses.Select(verse => new TextSpan(verse.SpanId, verse.SpanId, verse.Text, Hashes.Sha256(verse.Text), null)).ToArray();
        var revision = "sample-" + language;
        var chunks = new InMemoryChunkingPipeline().Build(revision, verses, pericopes);
        var audit = new CoverageAuditor().Audit(revision, spans, chunks);
        if (!audit.Passed) throw new InvalidDataException("The sample corpus fails the coverage audit.");
        var snapshot = new CorpusSnapshot("1", language, "sample", "sample", "sample", "sample", CorpusVersions.Normalization, sample.About, null,
            Hashes.Sha256(string.Join("|", spans.Select(span => span.Sha256))), verses, pericopes, spans, chunks, audit, []);
        return CorpusSnapshotSerializer.WriteAsync(snapshot, Path.Combine(directory, $"nwt_{language}.snapshot.json"));
    }
}
