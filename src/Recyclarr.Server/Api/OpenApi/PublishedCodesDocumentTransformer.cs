using System.Text.Json.Nodes;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;
using Recyclarr.Server.Diagnostics;
using Recyclarr.Server.Features.Diagnostics.List;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync.Results;

namespace Recyclarr.Server.Api.OpenApi;

/// <summary>
/// Publishes every outcome, diagnostic, and problem code on its envelope schema
/// (<c>OutcomeResponse</c>, <c>DiagnosticResponse</c>, <c>ProblemResponse</c>).
/// </summary>
/// <remarks>
/// <para>
/// The envelope's <c>code</c> property description lists every code with its meaning. The list is
/// prose rather than an <c>enum</c> on purpose: generated clients reject values missing from an
/// enum, and codes are an open set (ADR-016). Description text is the one place that both API
/// reference pages and generated client docs show without changing the property's type.
/// </para>
/// <para>
/// No endpoint references the data records (each envelope types <c>data</c> as an untyped
/// object), so the generator would not emit them. This adds each record as a component schema and
/// writes a map from code to schema on the envelope (<c>x-outcome-data</c>,
/// <c>x-diagnostic-data</c>, <c>x-problem-data</c>), so generated clients get typed classes.
/// </para>
/// </remarks>
internal sealed class PublishedCodesDocumentTransformer : IOpenApiDocumentTransformer
{
    public async Task TransformAsync(
        OpenApiDocument document,
        OpenApiDocumentTransformerContext context,
        CancellationToken ct
    )
    {
        await PublishAsync(
            document,
            context,
            nameof(OutcomeResponse),
            "x-outcome-data",
            OutcomeCodes.All,
            ct
        );
        await PublishAsync(
            document,
            context,
            nameof(DiagnosticResponse),
            "x-diagnostic-data",
            DiagnosticCodes.All,
            ct
        );
        await PublishAsync(
            document,
            context,
            nameof(ProblemResponse),
            "x-problem-data",
            ProblemCodes.All,
            ct
        );
    }

    private static async Task PublishAsync(
        OpenApiDocument document,
        OpenApiDocumentTransformerContext context,
        string envelopeName,
        string extensionName,
        IEnumerable<IOutcomeCode> codes,
        CancellationToken ct
    )
    {
        var schemas = document.Components?.Schemas;
        if (schemas is null || !schemas.TryGetValue(envelopeName, out var envelope))
        {
            return;
        }

        var codeList = codes.ToList();
        var map = new JsonObject();
        foreach (var code in codeList)
        {
            if (code.DataType is not { } dataType)
            {
                continue;
            }

            var name = dataType.Name;
            if (!schemas.ContainsKey(name))
            {
                var schema = await context.GetOrCreateSchemaAsync(dataType, null, ct);
                document.AddComponent(name, ReferenceNamedSchemas(document, schema));
            }

            map[code.Value] = new JsonObject { ["$ref"] = $"#/components/schemas/{name}" };
        }

        if (envelope is not OpenApiSchema target)
        {
            return;
        }

        target.Extensions ??= new Dictionary<string, IOpenApiExtension>();
        target.Extensions[extensionName] = new JsonNodeExtension(map);
        ListCodes(target, codeList);
    }

    // Replaces the property schema instead of editing it, because the generator may share one
    // schema instance between properties of the same type.
    private static void ListCodes(OpenApiSchema envelope, IReadOnlyList<IOutcomeCode> codes)
    {
        if (envelope.Properties?.TryGetValue("code", out var property) != true)
        {
            return;
        }

        var list = string.Join('\n', codes.Select(x => $"- `{x.Value}`: {x.Description}"));
        envelope.Properties["code"] = new OpenApiSchema
        {
            Type = property!.Type,
            Description = $"{property.Description}\n\nKnown codes:\n\n{list}",
        };
    }

    // A schema created outside the document pass inlines nested types instead of referencing their
    // components, which would give generated clients duplicate classes. Each nested schema keeps
    // its component ID in the "x-schema-id" metadata; this swaps it for a reference.
    private static OpenApiSchema ReferenceNamedSchemas(
        OpenApiDocument document,
        OpenApiSchema schema
    )
    {
        if (schema.Properties is { } properties)
        {
            foreach (var key in properties.Keys.ToList())
            {
                properties[key] = Resolve(document, properties[key]);
            }
        }

        if (schema.Items is not null)
        {
            schema.Items = Resolve(document, schema.Items);
        }

        ResolveAll(document, schema.OneOf);
        ResolveAll(document, schema.AnyOf);
        ResolveAll(document, schema.AllOf);
        return schema;
    }

    private static void ResolveAll(OpenApiDocument document, IList<IOpenApiSchema>? schemas)
    {
        for (var i = 0; i < schemas?.Count; i++)
        {
            schemas[i] = Resolve(document, schemas[i]);
        }
    }

    private static IOpenApiSchema Resolve(OpenApiDocument document, IOpenApiSchema schema)
    {
        if (schema is not OpenApiSchema inline)
        {
            return schema;
        }

        if (
            inline.Metadata?.TryGetValue("x-schema-id", out var value) != true
            || value is not string { Length: > 0 } id
        )
        {
            return ReferenceNamedSchemas(document, inline);
        }

        if (document.Components?.Schemas?.ContainsKey(id) != true)
        {
            document.AddComponent(id, ReferenceNamedSchemas(document, inline));
        }

        return new OpenApiSchemaReference(id, document);
    }
}
