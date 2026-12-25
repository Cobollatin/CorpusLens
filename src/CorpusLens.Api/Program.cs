using CorpusLens.Api;
using CorpusLens.Core;
using CorpusLens.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCorpusInfrastructure(builder.Configuration);
builder.Services.AddApiHardening(builder.Configuration);
builder.Services.AddApiDescription();
var app = builder.Build();
app.UseApiHardening();
// The committed copy, web/openapi/corpuslens.v1.json, is what clients use. A test keeps the two equal.
if (app.Environment.IsDevelopment()) app.MapOpenApi(ApiDescription.Route);

var api = app.MapGroup("/api/v1").WithTags("CorpusLens").ProducesProblem(StatusCodes.Status429TooManyRequests);

api.MapGet("/health", (ISearchCorpus corpus) => TypedResults.Ok(new HealthResponse(
        "ok", corpus.EmbeddingsPopulated ? 6 : 5, corpus.CoverageStatus, corpus.EmbeddingsPopulated, !corpus.EmbeddingsPopulated)))
    .WithName("getHealth");

api.MapGet("/corpora", (ISearchCorpus corpus) => TypedResults.Ok(new[]
    {
        Describe(corpus, "E", "English NWT"),
        Describe(corpus, "S", "Español TNM"),
    }))
    .WithName("listCorpora");

api.MapGet("/chapters/{lang}/{book:int}/{chapter:int}", (string lang, int book, int chapter, ISearchCorpus corpus) =>
    {
        if (lang is not ("E" or "S") || book is < 1 or > 66 || chapter is < 1 or > 150) return ApiHardening.Invalid("Invalid chapter reference.");
        var verses = corpus.Verses
            .Where(pair => pair.Key.StartsWith(lang + ":") && pair.Value.Book == book && pair.Value.Chapter == chapter)
            .Select(pair => pair.Value)
            .OrderBy(verse => verse.Number)
            .Select(verse =>
            {
                var links = BibleLinks.ForVerse(verse.Book, verse.Chapter, verse.Number, lang);
                return new ChapterVerse(verse.SpanId, verse.Number, verse.Text, verse.BookName, links.Jw, links.Wol);
            })
            .ToArray();
        return verses.Length == 0 ? Results.NotFound() : Results.Ok(new ChapterResponse(lang, book, chapter, verses));
    })
    .WithName("getChapter")
    .Produces<ChapterResponse>()
    .ProducesProblem(StatusCodes.Status400BadRequest)
    .ProducesProblem(StatusCodes.Status404NotFound);

api.MapGet("/citations", (string? query, CitationQueryParser parser) =>
    {
        if (string.IsNullOrWhiteSpace(query) || query.Length > ApiHardening.MaxQueryLength) return ApiHardening.Invalid($"Query must contain 1 to {ApiHardening.MaxQueryLength} characters.");
        if (SearchQueryText.HasUnsupportedControlCharacters(query)) return ApiHardening.Invalid("Query contains an unsupported control character.");
        return Results.Ok(new CitationResponse(parser.Parse(query)));
    })
    .WithName("parseCitation")
    .Produces<CitationResponse>()
    .ProducesProblem(StatusCodes.Status400BadRequest);

api.MapPost("/search", async ([FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] SearchQuery? request, HybridSearchService search, CancellationToken token) =>
    {
        var errors = ApiHardening.ValidateSearch(request);
        if (errors.Count > 0) return Results.ValidationProblem(errors, title: "Invalid search request");
        try { return Results.Ok(await search.SearchAsync(request!, token)); }
        catch (ArgumentException error) { return ApiHardening.Invalid(error.Message); }
    })
    .WithName("search")
    .WithMetadata(new RequestSizeLimitAttribute(ApiHardening.MaxSearchBodyBytes))
    .Accepts<SearchQuery>("application/json")
    .Produces<SearchResponse>()
    .ProducesValidationProblem();

app.Run();

static CorpusInfo Describe(ISearchCorpus corpus, string language, string edition) =>
    new(language, edition, corpus.Verses.Keys.Any(key => key.StartsWith(language + ":")), corpus.EmbeddingsPopulated, !corpus.EmbeddingsPopulated);

public partial class Program { }
