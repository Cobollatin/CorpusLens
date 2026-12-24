using CorpusLens.Api;
using CorpusLens.Core;
using CorpusLens.Infrastructure;
using Microsoft.AspNetCore.Mvc;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCorpusInfrastructure(builder.Configuration);
builder.Services.AddApiHardening(builder.Configuration);
var app = builder.Build();
app.UseApiHardening();
app.MapGet("/api/v1/health", (ISearchCorpus corpus) => Results.Ok(new { status = "ok", phase = corpus.EmbeddingsPopulated ? 6 : 5, coverage = corpus.CoverageStatus, embeddingsPopulated = corpus.EmbeddingsPopulated, phase6BackfillPending = !corpus.EmbeddingsPopulated }));
app.MapGet("/api/v1/corpora", (ISearchCorpus corpus) => Results.Ok(new[] { new { language = "E", edition = "English NWT", available = corpus.Verses.Keys.Any(k => k.StartsWith("E:")), embeddingsPopulated = corpus.EmbeddingsPopulated, phase6BackfillPending = !corpus.EmbeddingsPopulated }, new { language = "S", edition = "Español TNM", available = corpus.Verses.Keys.Any(k => k.StartsWith("S:")), embeddingsPopulated = corpus.EmbeddingsPopulated, phase6BackfillPending = !corpus.EmbeddingsPopulated } }));
app.MapGet("/api/v1/chapters/{lang}/{book:int}/{chapter:int}", (string lang, int book, int chapter, ISearchCorpus corpus) =>
{
    if (lang is not ("E" or "S") || book is < 1 or > 66 || chapter is < 1 or > 150) return ApiHardening.Invalid("Invalid chapter reference.");
    var verses = corpus.Verses.Where(pair => pair.Key.StartsWith(lang + ":") && pair.Value.Book == book && pair.Value.Chapter == chapter)
        .Select(pair => pair.Value).OrderBy(v => v.Number).Select(v => { var links = BibleLinks.ForVerse(v.Book, v.Chapter, v.Number, lang); return new { id = v.SpanId, number = v.Number, text = v.Text, bookName = v.BookName, jwLink = links.Jw, wolLink = links.Wol }; }).ToArray();
    return verses.Length == 0 ? Results.NotFound() : Results.Ok(new { language = lang, book, chapter, verses });
});
app.MapGet("/api/v1/citations", (string? query, CitationQueryParser parser) =>
{
    if (string.IsNullOrWhiteSpace(query) || query.Length > ApiHardening.MaxQueryLength) return ApiHardening.Invalid($"Query must contain 1 to {ApiHardening.MaxQueryLength} characters.");
    if (SearchQueryText.HasUnsupportedControlCharacters(query)) return ApiHardening.Invalid("Query contains an unsupported control character.");
    return Results.Ok(new { citation = parser.Parse(query) });
});
app.MapPost("/api/v1/search", async ([FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)] SearchQuery? request, HybridSearchService search, CancellationToken token) =>
{
    var errors = ApiHardening.ValidateSearch(request);
    if (errors.Count > 0) return Results.ValidationProblem(errors, title: "Invalid search request");
    try { return Results.Ok(await search.SearchAsync(request!, token)); }
    catch (ArgumentException error) { return ApiHardening.Invalid(error.Message); }
}).WithMetadata(new RequestSizeLimitAttribute(ApiHardening.MaxSearchBodyBytes));
app.Run();
public partial class Program { }
