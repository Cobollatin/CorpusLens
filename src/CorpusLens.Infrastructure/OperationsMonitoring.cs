using System.Data.Common;
using System.Diagnostics;
using System.Net.Http.Json;
using Microsoft.Extensions.Configuration;

namespace CorpusLens.Infrastructure;

public sealed record OpsProbe(bool? Up, double? LatencyMs);
public sealed record OpsWarning(string Code, string Severity, string Message);
public sealed record OpsReport(DateTimeOffset CheckedAtUtc, OpsProbe Api, OpsProbe Database,
    long? AdbStorageUsedBytes, long AdbStorageCapBytes, decimal? QueryDailyUsd, decimal DailyCapUsd,
    decimal? QueryMonthlyUsd, decimal MonthlyCapUsd, IReadOnlyList<OpsWarning> Warnings);

public sealed class OperationsMonitoringOptions
{
    public long AdbStorageCapBytes { get; set; } = 20_000_000_000L;
    public double HighWatermark { get; set; } = .8;
    public double SlowProbeMilliseconds { get; set; } = 2000;
    public int ApiTimeoutSeconds { get; set; } = 10;
    public int DatabaseTimeoutSeconds { get; set; } = 10;
}

public sealed class SpendGuardOptions
{
    public decimal DailyCapUsd { get; set; } = .50m;
    public decimal MonthlyCapUsd { get; set; } = 2m;
}

public interface IAdbStorageReader
{
    Task<long?> ReadUsedBytesAsync(CancellationToken token);
}

public sealed class UnavailableAdbStorageReader : IAdbStorageReader
{
    public Task<long?> ReadUsedBytesAsync(CancellationToken token) => Task.FromResult<long?>(null);
}

public sealed class FixedAdbStorageReader(long usedBytes) : IAdbStorageReader
{
    public Task<long?> ReadUsedBytesAsync(CancellationToken token) => Task.FromResult<long?>(usedBytes);
}

public static class OperationsMonitoring
{
    public const long AdbCapBytes = 20_000_000_000L;

    public static string ResolveLedgerPath(string? explicitPath, string? statePath, Func<string> repositoryRoot) =>
        explicitPath ?? Path.Combine(string.IsNullOrWhiteSpace(statePath) ? Path.Combine(repositoryRoot(), "data", "spend") : statePath, "openai-queries.json");

    public static OpsReport Evaluate(DateTimeOffset now, OpsProbe api, OpsProbe database,
        long? storageBytes, (decimal DailyUsd, decimal MonthlyUsd)? spend, decimal dailyCap, decimal monthlyCap)
        => Evaluate(now, api, database, storageBytes, spend, dailyCap, monthlyCap, new());

    public static OpsReport Evaluate(DateTimeOffset now, OpsProbe api, OpsProbe database,
        long? storageBytes, (decimal DailyUsd, decimal MonthlyUsd)? spend, decimal dailyCap, decimal monthlyCap,
        OperationsMonitoringOptions options)
    {
        if (storageBytes < 0 || dailyCap <= 0 || monthlyCap <= 0 || options.AdbStorageCapBytes <= 0 ||
            options.HighWatermark is <= 0 or >= 1 || options.SlowProbeMilliseconds < 0 ||
            spend is { DailyUsd: < 0 } or { MonthlyUsd: < 0 })
            throw new ArgumentOutOfRangeException(nameof(storageBytes), "Metrics and caps must be nonnegative; caps must be positive.");
        var warnings = new List<OpsWarning>();
        CheckProbe("api", api);
        CheckProbe("database", database);
        CheckRatio("adb_storage", storageBytes, options.AdbStorageCapBytes);
        CheckRatio("query_daily_spend", spend?.DailyUsd, dailyCap);
        CheckRatio("query_monthly_spend", spend?.MonthlyUsd, monthlyCap);
        return new(now, api, database, storageBytes, options.AdbStorageCapBytes, spend?.DailyUsd, dailyCap,
            spend?.MonthlyUsd, monthlyCap, warnings);

        void CheckProbe(string name, OpsProbe probe)
        {
            if (probe.Up is null) warnings.Add(new(name + "_unavailable", "warning", "Probe not configured."));
            else if (probe.Up == false) warnings.Add(new(name + "_down", "critical", "Probe failed."));
            else if (probe.LatencyMs >= options.SlowProbeMilliseconds) warnings.Add(new(name + "_slow", "warning", $"Latency reached {options.SlowProbeMilliseconds:0} ms."));
        }
        void CheckRatio(string name, decimal? value, decimal cap)
        {
            if (value is null) warnings.Add(new(name + "_unavailable", "warning", "Metric unavailable."));
            else if (value >= cap) warnings.Add(new(name + "_limit", "critical", "Metric reached its cap."));
            else if (value >= cap * (decimal)options.HighWatermark) warnings.Add(new(name + "_high", "warning", $"Metric reached {options.HighWatermark:P0} of its cap."));
        }
    }

    public static async Task<OpsProbe> ProbeApiAsync(HttpClient client, Uri healthUri, CancellationToken token)
    {
        var clock = Stopwatch.StartNew();
        try
        {
            using var response = await client.GetAsync(healthUri, token);
            if (!response.IsSuccessStatusCode) return new(false, clock.Elapsed.TotalMilliseconds);
            using var json = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonDocument>(cancellationToken: token);
            return new(json?.RootElement.TryGetProperty("status", out var status) == true && status.GetString() == "ok",
                clock.Elapsed.TotalMilliseconds);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException or InvalidOperationException)
        { if (token.IsCancellationRequested) throw; return new(false, clock.Elapsed.TotalMilliseconds); }
    }

    public static async Task<OpsProbe> ProbeDatabaseAsync(Func<DbConnection> connectionFactory, CancellationToken token)
    {
        var clock = Stopwatch.StartNew();
        try
        {
            await using var connection = connectionFactory();
            await connection.OpenAsync(token);
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT 1 FROM DUAL";
            return new(Convert.ToInt32(await command.ExecuteScalarAsync(token)) == 1, clock.Elapsed.TotalMilliseconds);
        }
        catch (Exception error) when (error is DbException or TimeoutException or InvalidOperationException or FormatException or ArgumentException)
        { if (token.IsCancellationRequested) throw; return new(false, clock.Elapsed.TotalMilliseconds); }
    }
}
