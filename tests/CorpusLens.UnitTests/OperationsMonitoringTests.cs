using System.Net;
using Microsoft.Extensions.Configuration;
using CorpusLens.Infrastructure;

namespace CorpusLens.UnitTests;

public class OperationsMonitoringTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 8, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void MissingMetricsRemainUnknownAndWarn()
    {
        var report = OperationsMonitoring.Evaluate(Now, new(null, null), new(null, null), null, null, .5m, 2m);
        Assert.Null(report.AdbStorageUsedBytes);
        Assert.Null(report.QueryDailyUsd);
        Assert.Equal(5, report.Warnings.Count);
        Assert.Contains(report.Warnings, w => w.Code == "adb_storage_unavailable");
    }

    [Fact]
    public void ThresholdsIncludeBoundaryValues()
    {
        var report = OperationsMonitoring.Evaluate(Now, new(true, 2000), new(false, 10),
            OperationsMonitoring.AdbCapBytes * 8 / 10, (.5m, 1.6m), .5m, 2m);
        Assert.Contains(report.Warnings, w => w.Code == "api_slow" && w.Severity == "warning");
        Assert.Contains(report.Warnings, w => w.Code == "database_down" && w.Severity == "critical");
        Assert.Contains(report.Warnings, w => w.Code == "adb_storage_high");
        Assert.Contains(report.Warnings, w => w.Code == "query_daily_spend_limit" && w.Severity == "critical");
        Assert.Contains(report.Warnings, w => w.Code == "query_monthly_spend_high");
    }

    [Fact]
    public void BelowThresholdProducesNoWarnings()
    {
        var report = OperationsMonitoring.Evaluate(Now, new(true, 100), new(true, 100),
            OperationsMonitoring.AdbCapBytes / 2, (.1m, .2m), .5m, 2m);
        Assert.Empty(report.Warnings);
    }

    [Fact]
    public void SpendSnapshotReadsLedgerWithoutChangingIt()
    {
        var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid() + ".json");
        try
        {
            var guard = new OpenAiSpendGuard { LedgerPath = path };
            Assert.Null(guard.ReadUsage(Now));
            Assert.False(File.Exists(path));
            Assert.True(guard.TryReserve(.4m, Now));
            var before = File.ReadAllBytes(path);
            Assert.Equal((.4m, .4m), guard.ReadUsage(Now));
            Assert.Equal(before, File.ReadAllBytes(path));
            Assert.Equal((0m, .4m), guard.ReadUsage(Now.AddDays(1)));
        }
        finally { File.Delete(path); }
    }

    [Fact]
    public async Task ApiProbeRequiresHealthyPayload()
    {
        using var client = new HttpClient(new StubHandler(HttpStatusCode.OK, "{\"status\":\"degraded\"}"));
        var probe = await OperationsMonitoring.ProbeApiAsync(client, new Uri("https://example.test/health"), default);
        Assert.False(probe.Up);
        Assert.NotNull(probe.LatencyMs);
    }

    [Fact]
    public async Task ApiProbeTreatsMalformedPayloadAsDown()
    {
        using var client = new HttpClient(new StubHandler(HttpStatusCode.OK, "[]"));
        var probe = await OperationsMonitoring.ProbeApiAsync(client, new Uri("https://example.test/health"), default);
        Assert.False(probe.Up);
    }

    [Fact]
    public void CorruptLedgerCannotBecomeZeroSpend()
    {
        var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid() + ".json");
        try
        {
            File.WriteAllText(path, "not json");
            Assert.Throws<InvalidDataException>(() => new OpenAiSpendGuard { LedgerPath = path }.ReadUsage(Now));
        }
        finally { File.Delete(path); }
    }

    [Fact]
    public void NegativeLedgerValuesFailClosed()
    {
        var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid() + ".json");
        try
        {
            File.WriteAllText(path, "{\"Daily\":{\"2026-11-08\":-1},\"Monthly\":{}}");
            Assert.Throws<InvalidDataException>(() => new OpenAiSpendGuard { LedgerPath = path }.ReadUsage(Now));
        }
        finally { File.Delete(path); }
    }

    [Fact]
    public void CorruptLedgerReportsSpendAsUnavailable()
    {
        var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid() + ".json");
        try
        {
            File.WriteAllText(path, "not json");
            var guard = new OpenAiSpendGuard { LedgerPath = path };
            (decimal DailyUsd, decimal MonthlyUsd)? spend;
            try { spend = guard.ReadUsage(Now); }
            catch (InvalidDataException) { spend = null; }

            var report = OperationsMonitoring.Evaluate(Now, new(true, 100), new(true, 100),
                OperationsMonitoring.AdbCapBytes / 2, spend, guard.DailyCap, guard.MonthlyCap);
            Assert.Null(report.QueryDailyUsd);
            Assert.Null(report.QueryMonthlyUsd);
            Assert.Contains(report.Warnings, w => w.Code == "query_daily_spend_unavailable" && w.Severity == "warning");
            Assert.Contains(report.Warnings, w => w.Code == "query_monthly_spend_unavailable" && w.Severity == "warning");
            Assert.DoesNotContain(report.Warnings, w => w.Severity == "critical");
        }
        finally { File.Delete(path); }
    }

    [Fact]
    public void LedgerPathMatchesApiStatePath()
    {
        string NoRepo() => throw new InvalidOperationException("repository root must not be resolved");
        Assert.Equal(Path.Combine("/app/state", "openai-queries.json"), OperationsMonitoring.ResolveLedgerPath(null, "/app/state", NoRepo));
        Assert.Equal(Path.Combine("repo", "data", "spend", "openai-queries.json"), OperationsMonitoring.ResolveLedgerPath(null, null, () => "repo"));
        Assert.Equal("custom.json", OperationsMonitoring.ResolveLedgerPath("custom.json", "/app/state", NoRepo));
    }

    [Fact]
    public async Task DatabaseProbeTreatsMalformedConnectionAsDown()
    {
        var probe = await OperationsMonitoring.ProbeDatabaseAsync(() => throw new ArgumentException("bad connection string"), default);
        Assert.False(probe.Up);
    }

    [Fact]
    public void InvalidMetricsAreRejected()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => OperationsMonitoring.Evaluate(Now, new(true, 1), new(true, 1), -1, null, .5m, 2m));
    }

    [Fact]
    public async Task StorageReadersAreUnavailableByDefaultAndFakeable()
    {
        Assert.Null(await new UnavailableAdbStorageReader().ReadUsedBytesAsync(default));
        Assert.Equal(123L, await new FixedAdbStorageReader(123).ReadUsedBytesAsync(default));
    }

    [Fact]
    public void ConfigurationBindsCapsAndThresholds()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["OpenAI:Spend:DailyCapUsd"] = "1.25",
            ["OpenAI:Spend:MonthlyCapUsd"] = "4.50",
            ["OperationsMonitoring:AdbStorageCapBytes"] = "1000",
            ["OperationsMonitoring:HighWatermark"] = "0.9",
            ["OperationsMonitoring:SlowProbeMilliseconds"] = "1500"
        }).Build();
        var spend = config.GetSection("OpenAI:Spend").Get<SpendGuardOptions>()!;
        var monitoring = config.GetSection("OperationsMonitoring").Get<OperationsMonitoringOptions>()!;
        Assert.Equal(1.25m, spend.DailyCapUsd);
        Assert.Equal(4.50m, spend.MonthlyCapUsd);
        var report = OperationsMonitoring.Evaluate(Now, new(true, 1500), new(true, 1), 900, (1.25m, 1m), spend.DailyCapUsd, spend.MonthlyCapUsd, monitoring);
        Assert.Equal(1000, report.AdbStorageCapBytes);
        Assert.Contains(report.Warnings, warning => warning.Code == "api_slow");
        Assert.Contains(report.Warnings, warning => warning.Code == "adb_storage_high");
    }

    private sealed class StubHandler(HttpStatusCode status, string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body) });
    }
}
