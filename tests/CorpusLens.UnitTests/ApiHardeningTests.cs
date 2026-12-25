using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CorpusLens.Api;
using CorpusLens.Core;
using CorpusLens.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;

namespace CorpusLens.UnitTests;

/// <summary>Fake-only API hardening tests: no Oracle, no OpenAI, no network, no wallet files.</summary>
public class ApiHardeningTests : IDisposable
{
    private const string AllowedOrigin = "https://app.example.test";
    private readonly string _stateDir = Path.Combine(Path.GetTempPath(), "corpuslens-cl6-" + Guid.NewGuid().ToString("N"));

    public void Dispose() { if (Directory.Exists(_stateDir)) Directory.Delete(_stateDir, true); }

    private sealed class Harness
    {
        public ISearchCorpus Corpus { get; set; } = new FakeCorpus();
        public IQueryEmbedder Embedder { get; set; } = new FakeEmbedder();
        public IPAddress RemoteIp { get; set; } = IPAddress.Parse("10.0.0.5");
        public Dictionary<string, string?> Settings { get; } = [];
    }

    private WebApplicationFactory<Program> Factory(Harness harness)
    {
        var settings = new Dictionary<string, string?>
        {
            ["ConnectionStrings:Oracle"] = "", // empty (not null) also suppresses the CORPUSLENS_ORACLE_CONNECTION_STRING fallback
            ["OpenAI:EnableLiveEmbeddings"] = "false",
            ["OpenAI:ApiKey"] = "",
            ["Corpus:StatePath"] = _stateDir,
            ["Corpus:SnapshotPath"] = _stateDir,
            ["Cors:AllowedOrigins:0"] = AllowedOrigin + "/",
            ["ForwardedHeaders:KnownNetworks:0"] = "10.0.0.0/8",
        };
        foreach (var (key, value) in harness.Settings) settings[key] = value;
        return new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            foreach (var (key, value) in settings) builder.UseSetting(key, value);
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IHostedService>();
                services.RemoveAll<ISearchCorpus>(); services.AddSingleton(harness.Corpus);
                services.RemoveAll<IQueryEmbedder>(); services.AddSingleton(harness.Embedder);
                services.RemoveAll<IQueryEmbeddingCacheRepository>(); services.AddSingleton<IQueryEmbeddingCacheRepository, NullQueryEmbeddingCacheRepository>();
                services.AddSingleton<IStartupFilter>(new RemoteIpStartupFilter(harness));
            });
        });
    }

    [Fact]
    public void FactoryRegistersNoLiveOracleServices()
    {
        using var factory = Factory(new Harness());
        Assert.Null(factory.Services.GetService<OracleKeepAliveHostedService>());
        Assert.Null(factory.Services.GetService<IKeepAliveProbe>());
        Assert.IsType<NullQueryEmbeddingCacheRepository>(factory.Services.GetRequiredService<IQueryEmbeddingCacheRepository>());
    }

    public static TheoryData<string> InvalidSearchBodies => new()
    {
        "{}",
        "{\"query\":\"sample\\u202esignal\",\"language\":\"E\",\"mode\":\"Lexical\"}",
        "{\"query\":\"sample\",\"language\":\"E\",\"edition\":\"fixture\\u0000\",\"mode\":\"Lexical\"}",
        "{\"query\":\"\",\"language\":\"E\"}",
        "{\"query\":\"sample\\u0000signal\",\"language\":\"E\"}",
        "{\"query\":\"   \",\"language\":\"E\"}",
        "{\"query\":\"" + new string('a', 501) + "\",\"language\":\"E\"}",
        "{\"query\":\"love\",\"language\":\"X\"}",
        "{\"query\":\"love\",\"language\":\"All\"}",
        "{\"query\":\"love\",\"language\":\"E\",\"limit\":0}",
        "{\"query\":\"love\",\"language\":\"E\",\"limit\":51}",
        "{\"query\":\"love\",\"language\":\"E\",\"mode\":\"Bogus\"}",
        "{\"query\":\"love\",\"language\":\"E\",\"edition\":\"" + new string('e', 101) + "\"}",
        "{\"query\":\"love\",\"language\":\"E\",\"limit\":\"abc\"}",
        "{\"query\":",
        "not json",
        "",
    };

    [Theory, MemberData(nameof(InvalidSearchBodies))]
    public async Task InvalidSearchReturnsProblemDetailsWithoutLeaks(string body)
    {
        using var factory = Factory(new Harness());
        using var client = factory.CreateClient();
        var response = await client.PostAsync("/api/v1/search", new StringContent(body, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await AssertSafeProblemAsync(response, 400);
    }

    [Theory]
    [InlineData("/api/v1/chapters/X/1/1")]
    [InlineData("/api/v1/chapters/E/67/1")]
    [InlineData("/api/v1/chapters/E/1/0")]
    [InlineData("/api/v1/citations")]
    [InlineData("/api/v1/citations?query=sample%E2%80%AEsignal")]
    [InlineData("/api/v1/citations?query=")]
    [InlineData("/api/v1/citations?query=sample%00signal")]
    public async Task InvalidGetReturnsProblemDetails(string url)
    {
        using var factory = Factory(new Harness());
        using var client = factory.CreateClient();
        var response = await client.GetAsync(url);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await AssertSafeProblemAsync(response, 400);
    }

    [Fact]
    public async Task OverlongCitationQueryIsRejected()
    {
        using var factory = Factory(new Harness());
        using var client = factory.CreateClient();
        var response = await client.GetAsync("/api/v1/citations?query=" + new string('a', 501));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await AssertSafeProblemAsync(response, 400);
    }

    [Fact]
    public async Task ValidationProblemKeepsLegacyErrorField()
    {
        using var factory = Factory(new Harness());
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/search", new { query = "love", language = "X" });
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Language must be E or S.", problem.GetProperty("error").GetString());
        Assert.True(problem.GetProperty("errors").TryGetProperty("language", out _));
    }

    [Fact]
    public async Task UnhandledErrorReturnsGeneric500WithoutStackTrace()
    {
        // WebApplicationFactory runs in Development, where the developer exception page would otherwise leak details.
        using var factory = Factory(new Harness { Corpus = new ThrowingCorpus() });
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/search", new SearchQuery("love", "E", null));
        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        var text = await AssertSafeProblemAsync(response, 500);
        Assert.DoesNotContain("ORA-", text);
        Assert.DoesNotContain("wallet", text, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task ValidSearchStillSucceeds()
    {
        using var factory = Factory(new Harness());
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/search", new SearchQuery("John 3:16", "E", null, 10, "Hybrid"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("43003016", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task RateLimitPartitionsByForwardedClientIpFromTrustedProxy()
    {
        var harness = new Harness();
        harness.Settings["RateLimit:PermitLimit"] = "2";
        using var factory = Factory(harness);
        using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await Health(client, "198.51.100.1")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Health(client, "198.51.100.1")).StatusCode);
        var limited = await Health(client, "198.51.100.1");
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.True(limited.Headers.Contains("Retry-After"));
        await AssertSafeProblemAsync(limited, 429);
        // A different real client behind the same Caddy has its own bucket.
        Assert.Equal(HttpStatusCode.OK, (await Health(client, "198.51.100.2")).StatusCode);
        // Caddy appends the client to any spoofed chain; only the rightmost hop is trusted.
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Health(client, "203.0.113.77, 198.51.100.1")).StatusCode);
    }

    [Fact]
    public async Task BrowserMayReadHowLongToWait()
    {
        var harness = new Harness();
        harness.Settings["RateLimit:PermitLimit"] = "1";
        using var factory = Factory(harness);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("Origin", AllowedOrigin);
        await client.GetAsync("/api/v1/health");
        var limited = await client.GetAsync("/api/v1/health");
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Contains("Retry-After", limited.Headers.GetValues("Access-Control-Expose-Headers"));
    }

    [Fact]
    public async Task UntrustedPeerCannotSpoofForwardedForToEvadeRateLimit()
    {
        var harness = new Harness { RemoteIp = IPAddress.Parse("203.0.113.9") };
        harness.Settings["RateLimit:PermitLimit"] = "2";
        using var factory = Factory(harness);
        using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await Health(client, "198.51.100.10")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Health(client, "198.51.100.11")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Health(client, "198.51.100.12")).StatusCode);
    }

    [Fact]
    public void PartitionKeyNormalizesIpv6AndMappedAddresses()
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("::ffff:198.51.100.4");
        Assert.Equal("198.51.100.4", ApiHardening.ClientPartitionKey(context));
        context.Connection.RemoteIpAddress = IPAddress.Parse("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
        var a = ApiHardening.ClientPartitionKey(context);
        context.Connection.RemoteIpAddress = IPAddress.Parse("2001:db8:1:2::1");
        Assert.Equal(a, ApiHardening.ClientPartitionKey(context));
        context.Connection.RemoteIpAddress = null;
        Assert.Equal("unknown", ApiHardening.ClientPartitionKey(context));
    }

    [Fact]
    public async Task CorsAllowsOnlyConfiguredOriginMethodsAndHeaders()
    {
        using var factory = Factory(new Harness());
        using var client = factory.CreateClient();
        var allowed = await Preflight(client, AllowedOrigin, "POST", "content-type");
        Assert.Equal(AllowedOrigin, Assert.Single(allowed.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.False(allowed.Headers.Contains("Access-Control-Allow-Credentials"));
        Assert.DoesNotContain("DELETE", string.Join(",", allowed.Headers.GetValues("Access-Control-Allow-Methods")));
        Assert.False((await Preflight(client, "https://evil.example.test", "POST", "content-type")).Headers.Contains("Access-Control-Allow-Origin"));
        Assert.False((await Preflight(client, AllowedOrigin + ".evil.test", "POST", "content-type")).Headers.Contains("Access-Control-Allow-Origin"));
        // ASP.NET Core answers with explicit allow-lists and the browser enforces them, so assert the lists stay strict.
        var deletePreflight = await Preflight(client, AllowedOrigin, "DELETE", "content-type");
        Assert.DoesNotContain("DELETE", HeaderValues(deletePreflight, "Access-Control-Allow-Methods"));
        var authPreflight = await Preflight(client, AllowedOrigin, "POST", "authorization");
        Assert.DoesNotContain("authorization", HeaderValues(authPreflight, "Access-Control-Allow-Headers"), StringComparison.OrdinalIgnoreCase);

        using var simple = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health");
        simple.Headers.Add("Origin", "https://evil.example.test");
        Assert.False((await client.SendAsync(simple)).Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Theory]
    [InlineData("*")]
    [InlineData("https://*.vercel.app")]
    [InlineData("https://app.example.test/path")]
    [InlineData("http://app.example.test")]
    [InlineData("ftp://app.example.test")]
    [InlineData("app.example.test")]
    public void InvalidCorsOriginsFailFast(string origin) =>
        Assert.Throws<InvalidOperationException>(() => ApiHardening.NormalizeOrigins([origin]));

    [Fact]
    public void CorsOriginsAreNormalized() =>
        Assert.Equal(["https://app.example.test", "http://localhost:4200"],
            ApiHardening.NormalizeOrigins(["https://app.example.test/", " https://APP.example.test ", "http://localhost:4200", ""]));

    [Fact]
    public void WildcardCorsOriginFailsStartup()
    {
        var harness = new Harness();
        harness.Settings["Cors:AllowedOrigins:0"] = "*";
        using var factory = Factory(harness);
        Assert.ThrowsAny<Exception>(() => factory.CreateClient());
    }

    [Theory]
    [InlineData("10.0.0.0")]
    [InlineData("10.0.0.0/33")]
    [InlineData("nope/8")]
    public void InvalidKnownNetworkFailsFast(string value) =>
        Assert.Throws<InvalidOperationException>(() => ApiHardening.ParseNetworks([value]));

    [Theory]
    [InlineData("203.0.113.77/24", "203.0.113.0")]
    [InlineData("203.0.113.77/32", "203.0.113.77")]
    [InlineData("203.0.113.77/0", "0.0.0.0")]
    [InlineData("2001:db8::5/33", "2001:db8::")]
    public void KnownNetworkMayBeWrittenAsAnyAddressInIt(string value, string network) =>
        Assert.Equal(network, Assert.Single(ApiHardening.ParseNetworks([value])).BaseAddress.ToString());

    [Fact]
    public async Task SearchDegradesToLexicalWhenSpendCapReached()
    {
        var embedder = new FakeEmbedder();
        var harness = new Harness { Corpus = new FakeCorpus { EmbeddingsPopulated = true }, Embedder = embedder };
        harness.Settings["OpenAI:EnableLiveEmbeddings"] = "true";
        harness.Settings["OpenAI:ApiKey"] = "test-not-sent";
        harness.Settings["OpenAI:DailyCapUsd"] = "0";
        using var factory = Factory(harness);
        using var client = factory.CreateClient();
        var body = await (await client.PostAsJsonAsync("/api/v1/search", new SearchQuery("love", "E", null))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(body.GetProperty("degradedToLexicalOnly").GetBoolean());
        Assert.Equal("spend guard reached", body.GetProperty("cacheState").GetString());
        Assert.Equal(0, embedder.Calls);
    }

    [Fact]
    public async Task SearchDegradesToLexicalOnProvider5xx()
    {
        var harness = new Harness { Corpus = new FakeCorpus { EmbeddingsPopulated = true }, Embedder = new FailingEmbedder() };
        harness.Settings["OpenAI:EnableLiveEmbeddings"] = "true";
        harness.Settings["OpenAI:ApiKey"] = "test-not-sent";
        using var factory = Factory(harness);
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/search", new SearchQuery("love", "E", null));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(body.GetProperty("degradedToLexicalOnly").GetBoolean());
        Assert.Equal("embeddings unavailable", body.GetProperty("cacheState").GetString());
    }

    [Fact]
    public async Task EmbeddingTimeoutDegradesToLexical()
    {
        var service = Service(new HangingEmbedder(), new OpenAiSpendGuard(), new() { ["OpenAI:TimeoutSeconds"] = "1" });
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var result = await service.GetAsync("love", "E", default);
        Assert.True(result.Degraded); Assert.Null(result.Vector); Assert.Equal("embeddings unavailable", result.CacheState);
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task CallerCancellationIsNotSwallowed()
    {
        var service = Service(new HangingEmbedder(), new OpenAiSpendGuard(), []);
        using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(100));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => service.GetAsync("love", "E", cts.Token));
    }

    [Fact]
    public async Task CorruptLedgerFailsClosedToLexical()
    {
        Directory.CreateDirectory(_stateDir);
        var ledger = Path.Combine(_stateDir, "ledger.json");
        File.WriteAllText(ledger, "{ not json");
        var embedder = new FakeEmbedder();
        var guard = new OpenAiSpendGuard { LedgerPath = ledger };
        Assert.Throws<InvalidDataException>(() => guard.TryReserve(.01m, DateTimeOffset.UtcNow));
        var result = await Service(embedder, guard, []).GetAsync("love", "E", default);
        Assert.Equal("spend guard reached", result.CacheState);
        Assert.Equal(0, embedder.Calls);
    }

    [Fact]
    public async Task L2CacheOutageStillEmbedsAndReturnsVector()
    {
        var service = new CachedQueryEmbeddingService(new QueryNormalizer(), new QueryVectorCache(), new ThrowingCacheRepository(), new FakeEmbedder(), new OpenAiSpendGuard(), Config([]));
        var result = await service.GetAsync("love", "E", default);
        Assert.False(result.Degraded); Assert.NotNull(result.Vector); Assert.Equal("cache miss", result.CacheState);
    }

    [Fact]
    public async Task SpendLedgerIsExactUnderConcurrentGuards()
    {
        Directory.CreateDirectory(_stateDir);
        var ledger = Path.Combine(_stateDir, "concurrent.json");
        var now = new DateTimeOffset(2026, 11, 27, 12, 0, 0, TimeSpan.Zero);
        var guards = Enumerable.Range(0, 5).Select(_ => new OpenAiSpendGuard { LedgerPath = ledger, DailyCap = .25m, MonthlyCap = 2m, LockTimeout = TimeSpan.FromSeconds(30) }).ToArray();
        var results = await Task.WhenAll(Enumerable.Range(0, 60).Select(i => Task.Run(() => guards[i % guards.Length].TryReserve(.01m, now))));
        Assert.Equal(25, results.Count(r => r));
        using var document = JsonDocument.Parse(File.ReadAllText(ledger));
        Assert.Equal(.25m, document.RootElement.GetProperty("Daily").GetProperty("2026-11-27").GetDecimal());
        Assert.Empty(Directory.GetFiles(_stateDir, "*.tmp"));
    }

    [Fact]
    public void SpendGuardFailsClosedOnNegativeLedgerValues()
    {
        Directory.CreateDirectory(_stateDir);
        var ledger = Path.Combine(_stateDir, "negative.json");
        File.WriteAllText(ledger, """{"Daily":{"2026-11-27":-100},"Monthly":{"2026-11":0}}""");
        var now = new DateTimeOffset(2026, 11, 27, 12, 0, 0, TimeSpan.Zero);
        Assert.Throws<InvalidDataException>(() => new OpenAiSpendGuard { LedgerPath = ledger }.TryReserve(.01m, now));
        Assert.Contains("-100", File.ReadAllText(ledger)); // ledger left untouched
    }

    [Fact]
    public void SpendGuardDeniesWhenLedgerLockedByAnotherProcess()
    {
        Directory.CreateDirectory(_stateDir);
        var ledger = Path.Combine(_stateDir, "locked.json");
        using (new FileStream(ledger + ".lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
            Assert.False(new OpenAiSpendGuard { LedgerPath = ledger, LockTimeout = TimeSpan.FromMilliseconds(100) }.TryReserve(.01m, DateTimeOffset.UtcNow));
        Assert.True(new OpenAiSpendGuard { LedgerPath = ledger }.TryReserve(.01m, DateTimeOffset.UtcNow));
    }

    private static Task<HttpResponseMessage> Health(HttpClient client, string forwardedFor)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/health");
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        return client.SendAsync(request);
    }

    private static string HeaderValues(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values) ? string.Join(",", values) : "";

    private static Task<HttpResponseMessage> Preflight(HttpClient client, string origin, string method, string headers)
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/v1/search");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", method);
        request.Headers.Add("Access-Control-Request-Headers", headers);
        return client.SendAsync(request);
    }

    private static async Task<string> AssertSafeProblemAsync(HttpResponseMessage response, int status)
    {
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var text = await response.Content.ReadAsStringAsync();
        using var document = JsonDocument.Parse(text);
        Assert.Equal(status, document.RootElement.GetProperty("status").GetInt32());
        Assert.False(document.RootElement.TryGetProperty("exception", out _));
        Assert.DoesNotContain("Exception", text);
        Assert.DoesNotContain("   at ", text);
        Assert.DoesNotContain(".cs:line", text);
        return text;
    }

    private static IConfiguration Config(Dictionary<string, string?> extra)
    {
        var values = new Dictionary<string, string?> { ["OpenAI:EnableLiveEmbeddings"] = "true", ["OpenAI:ApiKey"] = "test-not-sent" };
        foreach (var (key, value) in extra) values[key] = value;
        return new ConfigurationBuilder().AddInMemoryCollection(values).Build();
    }

    private static CachedQueryEmbeddingService Service(IQueryEmbedder embedder, OpenAiSpendGuard guard, Dictionary<string, string?> config) =>
        new(new QueryNormalizer(), new QueryVectorCache(), new NullQueryEmbeddingCacheRepository(), embedder, guard, Config(config));

    private sealed class RemoteIpStartupFilter(Harness harness) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, nextMiddleware) => { context.Connection.RemoteIpAddress = harness.RemoteIp; return nextMiddleware(context); });
            next(app);
        };
    }

    private sealed class FakeEmbedder : IQueryEmbedder
    {
        public int Calls;
        public Task<float[]> EmbedAsync(string query, CancellationToken token) { Interlocked.Increment(ref Calls); return Task.FromResult(Enumerable.Repeat(.5f, 1024).ToArray()); }
    }

    private sealed class FailingEmbedder : IQueryEmbedder
    {
        public Task<float[]> EmbedAsync(string query, CancellationToken token) =>
            throw new HttpRequestException("Response status code does not indicate success: 503", null, HttpStatusCode.ServiceUnavailable);
    }

    private sealed class HangingEmbedder : IQueryEmbedder
    {
        public async Task<float[]> EmbedAsync(string query, CancellationToken token) { await Task.Delay(Timeout.Infinite, token); return []; }
    }

    private sealed class ThrowingCacheRepository : IQueryEmbeddingCacheRepository
    {
        public Task<float[]?> GetAsync(string key, CancellationToken token) => throw new InvalidOperationException("L2 down");
        public Task PutAsync(string key, string language, float[] vector, CancellationToken token) => throw new InvalidOperationException("L2 down");
    }

    private class FakeCorpus : ISearchCorpus
    {
        public IReadOnlyDictionary<string, Verse> Verses { get; } = new Dictionary<string, Verse> { ["E:43003016"] = new(43, 3, 16, "For God loved the world", "John", "43003016") };
        public IReadOnlyList<Pericope> Pericopes => [];
        public string CoverageStatus => "fixture";
        public bool EmbeddingsPopulated { get; init; }
        public virtual IReadOnlyList<SearchCandidate> Retrieve(string query, string language, string? edition, float[]? vector, string mode) =>
            [new("fixture", "verse", ["43003016"], null, 1, null, 1)];
    }

    private sealed class ThrowingCorpus : FakeCorpus
    {
        public override IReadOnlyList<SearchCandidate> Retrieve(string query, string language, string? edition, float[]? vector, string mode) =>
            throw new InvalidOperationException("ORA-12345 at C:\\secret\\wallet\\cwallet.sso");
    }
}
