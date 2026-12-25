using System.Net.Http.Json;
using System.Text.Encodings.Web;
using System.Text.Json;
using CorpusLens.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace CorpusLens.UnitTests;

/// <summary>
/// Keeps the web client's copy of the contract equal to this API: the OpenAPI document that its types
/// are generated from, and the recorded responses that its unit and browser tests replay.
/// After a deliberate change, run the tests once with CORPUSLENS_UPDATE_CONTRACT=yes and commit the files.
/// </summary>
public sealed class ApiContractTests : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Readable = new() { WriteIndented = true, NewLine = "\n", Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "corpuslens-contract-" + Guid.NewGuid().ToString("N"));
    private WebApplicationFactory<Program> _factory = null!;
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        await SampleCorpus.WriteSnapshotsAsync(_directory);
        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.UseSetting("ConnectionStrings:Oracle", "");
            builder.UseSetting("OpenAI:EnableLiveEmbeddings", "false");
            builder.UseSetting("OpenAI:ApiKey", "");
            builder.UseSetting("Corpus:StatePath", _directory);
            builder.UseSetting("Corpus:SnapshotPath", _directory);
        });
        _client = _factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        _client.Dispose();
        await _factory.DisposeAsync();
        Directory.Delete(_directory, recursive: true);
    }

    [Fact]
    public async Task OpenApiDocumentMatchesTheCommittedCopy() =>
        await MatchesAsync("openapi/corpuslens.v1.json", await _client.GetAsync("/openapi/v1.json"));

    [Theory]
    [InlineData("health", "/api/v1/health")]
    [InlineData("corpora", "/api/v1/corpora")]
    [InlineData("chapter-E-43-3", "/api/v1/chapters/E/43/3")]
    [InlineData("chapter-S-19-23", "/api/v1/chapters/S/19/23")]
    [InlineData("chapter-S-40-6", "/api/v1/chapters/S/40/6")]
    [InlineData("chapter-S-43-3", "/api/v1/chapters/S/43/3")]
    [InlineData("chapter-S-45-8", "/api/v1/chapters/S/45/8")]
    [InlineData("chapter-S-46-13", "/api/v1/chapters/S/46/13")]
    [InlineData("chapter-missing", "/api/v1/chapters/E/1/1")]
    public async Task RecordedReadsMatchTheApi(string name, string path) =>
        await MatchesAsync($"testing/api/{name}.json", await _client.GetAsync(path));

    [Theory]
    [InlineData("search-citation-en", "John 3:16", "E", "Hybrid")]
    [InlineData("search-citation-es", "Juan 3:16", "S", "Hybrid")]
    [InlineData("search-keyword-en", "love that never ends", "E", "Lexical")]
    [InlineData("search-keyword-es", "amor de Dios por el mundo", "S", "Lexical")]
    [InlineData("search-fallback-en", "anxious about tomorrow", "E", "Hybrid")]
    [InlineData("search-fallback-es", "angustia por el mañana", "S", "Hybrid")]
    [InlineData("search-empty", "zygote", "E", "Hybrid")]
    [InlineData("search-invalid", "", "E", "Hybrid")]
    public async Task RecordedSearchesMatchTheApi(string name, string query, string language, string mode) =>
        await MatchesAsync($"testing/api/{name}.json",
            await _client.PostAsJsonAsync("/api/v1/search", new { query, language, edition = (string?)null, limit = 10, mode }));

    private static async Task MatchesAsync(string file, HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var actual = JsonSerializer.Serialize(WithoutTraceId(json.RootElement), Readable) + "\n";
        var path = Path.Combine(NwtEpubCorpusAdapter.FindRepositoryRoot(), "web", file);
        if (Environment.GetEnvironmentVariable("CORPUSLENS_UPDATE_CONTRACT") == "yes")
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllTextAsync(path, actual);
        }
        Assert.Equal((await File.ReadAllTextAsync(path)).ReplaceLineEndings("\n"), actual);
    }

    /// <summary>A problem document carries the id of its request, which is different every time.</summary>
    private static object WithoutTraceId(JsonElement root) => root.ValueKind != JsonValueKind.Object ? root
        : root.EnumerateObject().Where(property => property.Name != "traceId").ToDictionary(property => property.Name, property => property.Value);
}
