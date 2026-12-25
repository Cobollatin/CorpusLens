using Microsoft.OpenApi;

namespace CorpusLens.Api;

/// <summary>The OpenAPI document, which is the contract that the web client is generated from.</summary>
public static class ApiDescription
{
    public const string DocumentName = "v1";
    public const string Route = "/openapi/{documentName}.json";

    public static IServiceCollection AddApiDescription(this IServiceCollection services) => services.AddOpenApi(DocumentName, options =>
    {
        options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_1;
        options.AddDocumentTransformer((document, _, _) =>
        {
            document.Info = new OpenApiInfo
            {
                Title = "CorpusLens API",
                Version = "v1",
                Description = "Search of an English and a Spanish corpus by citation, keyword and meaning.",
            };
            // The host depends on where the API runs, so the document does not name one.
            document.Servers = [];
            return Task.CompletedTask;
        });
        options.AddSchemaTransformer((schema, _, _) =>
        {
            // The JSON reader also accepts "10" for 10. That is a tolerance, not part of the contract.
            if (schema.Type is { } type && (type & (JsonSchemaType.Integer | JsonSchemaType.Number)) != 0)
            {
                schema.Type = type & ~JsonSchemaType.String;
                schema.Pattern = null;
            }
            return Task.CompletedTask;
        });
    });
}
