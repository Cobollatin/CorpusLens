using System.Net;
using System.Threading.RateLimiting;
using CorpusLens.Core;
using CorpusLens.Infrastructure;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using IPNetwork = System.Net.IPNetwork;

namespace CorpusLens.Api;

/// <summary>Startup wiring for input validation, ProblemDetails, forwarded headers, rate limiting and CORS.</summary>
public static class ApiHardening
{
    public const string CorsPolicy = "frontend";
    public const int MaxQueryLength = SearchQueryText.MaxLength;
    public const int MaxEditionLength = 100;
    public const long MaxSearchBodyBytes = 16 * 1024;
    private static readonly string[] Modes = ["Hybrid", "Lexical", "Semantic"];

    public static IServiceCollection AddApiHardening(this IServiceCollection services, IConfiguration config)
    {
        services.AddProblemDetails(options => options.CustomizeProblemDetails = context =>
        {
            // Never surface exception details; keep the legacy "error" field the web client reads.
            context.ProblemDetails.Extensions.Remove("exception");
            var problem = context.ProblemDetails;
            problem.Extensions["error"] = problem.Detail
                ?? (problem as HttpValidationProblemDetails)?.Errors.SelectMany(e => e.Value).FirstOrDefault()
                ?? problem.Title;
        });
        // Binding failures must become 400 ProblemDetails, not exceptions (Development defaults to throwing).
        services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = false);

        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.ForwardLimit = 1; // exactly one trusted hop: Caddy
            foreach (var network in ParseNetworks(config.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? []))
                options.KnownIPNetworks.Add(network);
            foreach (var proxy in config.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [])
                options.KnownProxies.Add(IPAddress.Parse(proxy.Trim()));
        });

        var permitLimit = Math.Max(1, config.GetValue("RateLimit:PermitLimit", 60));
        var window = TimeSpan.FromSeconds(Math.Max(1, config.GetValue("RateLimit:WindowSeconds", 60)));
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
                RateLimitPartition.GetFixedWindowLimiter(ClientPartitionKey(context), _ =>
                    new FixedWindowRateLimiterOptions { PermitLimit = permitLimit, Window = window, QueueLimit = 0 }));
            options.OnRejected = async (context, token) =>
            {
                context.HttpContext.Response.Headers.RetryAfter = ((int)window.TotalSeconds).ToString(System.Globalization.CultureInfo.InvariantCulture);
                await WriteProblemAsync(context.HttpContext, StatusCodes.Status429TooManyRequests, "Too many requests", "Rate limit exceeded. Retry later.");
            };
        });

        var origins = NormalizeOrigins(config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? []);
        services.AddCors(options => options.AddPolicy(CorsPolicy, policy => policy
            .WithOrigins(origins)
            .WithMethods("GET", "POST")
            .WithHeaders("Content-Type", "Accept")
            .WithExposedHeaders("Retry-After") // Without this a browser hides from the client how long to wait.
            .DisallowCredentials()
            .SetPreflightMaxAge(TimeSpan.FromMinutes(10))));
        return services;
    }

    public static WebApplication UseApiHardening(this WebApplication app)
    {
        app.UseForwardedHeaders();
        app.UseExceptionHandler(handler => handler.Run(async context =>
        {
            var error = context.Features.Get<IExceptionHandlerFeature>()?.Error;
            var (status, title) = error is BadHttpRequestException bad
                ? (bad.StatusCode, "Bad request")
                : (StatusCodes.Status500InternalServerError, "Unexpected server error");
            if (status >= 500)
                context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("CorpusLens.Api").LogError(error, "Unhandled API error");
            await WriteProblemAsync(context, status, title, status >= 500 ? "The request could not be completed." : "The request was malformed.");
        }));
        app.UseStatusCodePages();
        app.UseCors(CorsPolicy);
        app.UseRateLimiter();
        return app;
    }

    /// <summary>Rate-limit partition: the client IP as resolved by ForwardedHeaders (only trusted proxies may override it).</summary>
    public static string ClientPartitionKey(HttpContext context)
    {
        var ip = context.Connection.RemoteIpAddress;
        if (ip is null) return "unknown";
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6)
        {
            // Group IPv6 clients by /64 so one host cannot rotate addresses to evade the limit.
            var bytes = ip.GetAddressBytes();
            Array.Clear(bytes, 8, 8);
            ip = new IPAddress(bytes);
        }
        return ip.ToString();
    }

    public static IReadOnlyList<IPNetwork> ParseNetworks(IEnumerable<string> values) => values
        .Where(v => !string.IsNullOrWhiteSpace(v))
        .Select(v =>
        {
            var parts = v.Trim().Split('/');
            if (parts.Length != 2 || !IPAddress.TryParse(parts[0], out var prefix) || !int.TryParse(parts[1], out var length)
                || length < 0 || length > (prefix.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? 32 : 128))
                throw new InvalidOperationException($"Invalid ForwardedHeaders network '{v}'. Use CIDR notation such as 172.16.0.0/12.");
            return new IPNetwork(NetworkAddress(prefix, length), length);
        }).ToArray();

    /// <summary>Clears the host bits, because <see cref="IPNetwork"/> refuses an address such as 203.0.113.77/24.</summary>
    private static IPAddress NetworkAddress(IPAddress address, int prefixLength)
    {
        var bytes = address.GetAddressBytes();
        for (var index = 0; index < bytes.Length; index++)
        {
            var kept = Math.Clamp(prefixLength - index * 8, 0, 8);
            bytes[index] &= (byte)(0xFF << (8 - kept));
        }
        return new IPAddress(bytes);
    }

    /// <summary>Validates configured CORS origins: exact scheme://host[:port] only, no wildcards, no paths.</summary>
    public static string[] NormalizeOrigins(IEnumerable<string> values) => values
        .Where(v => !string.IsNullOrWhiteSpace(v))
        .Select(v =>
        {
            var trimmed = v.Trim().TrimEnd('/');
            if (trimmed.Contains('*') || !Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)
                || uri.Scheme is not ("https" or "http") || uri.AbsolutePath != "/" || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment)
                || !string.IsNullOrEmpty(uri.UserInfo) || (uri.Scheme == "http" && !uri.IsLoopback))
                throw new InvalidOperationException($"Invalid CORS origin '{v}'. Use an exact https origin (http allowed only for localhost).");
            return uri.GetLeftPart(UriPartial.Authority);
        }).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();

    public static Dictionary<string, string[]> ValidateSearch(SearchQuery? request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request is null) { errors["body"] = ["A JSON request body is required."]; return errors; }
        if (string.IsNullOrWhiteSpace(request.Query)) errors["query"] = ["Query is required."];
        else if (request.Query.Length > MaxQueryLength) errors["query"] = [$"Query must be at most {MaxQueryLength} characters."];
        else if (SearchQueryText.HasUnsupportedControlCharacters(request.Query)) errors["query"] = ["Query contains an unsupported control character."];
        if (request.Language is not ("E" or "S")) errors["language"] = ["Language must be E or S."];
        if (request.Edition is { Length: > MaxEditionLength }) errors["edition"] = [$"Edition must be at most {MaxEditionLength} characters."];
        else if (request.Edition is not null && (request.Edition.Any(char.IsControl) || SearchQueryText.HasUnsupportedControlCharacters(request.Edition)))
            errors["edition"] = ["Edition contains an unsupported control character."];
        if (request.Limit is < 1 or > 50) errors["limit"] = ["Limit must be between 1 and 50."];
        if (!Modes.Contains(request.Mode)) errors["mode"] = ["Mode must be Hybrid, Lexical or Semantic."];
        return errors;
    }

    public static IResult Invalid(string detail) => Results.Problem(detail: detail, statusCode: StatusCodes.Status400BadRequest, title: "Invalid request");

    private static async Task WriteProblemAsync(HttpContext context, int status, string title, string detail)
    {
        context.Response.StatusCode = status;
        var writer = context.RequestServices.GetRequiredService<IProblemDetailsService>();
        await writer.WriteAsync(new ProblemDetailsContext { HttpContext = context, ProblemDetails = new ProblemDetails { Status = status, Title = title, Detail = detail } });
    }
}
