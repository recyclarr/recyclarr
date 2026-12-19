using System.Text.Json.Nodes;
using Recyclarr.Server.Api;
using Recyclarr.Server.Diagnostics;
using Recyclarr.Server.Sync.Results;
using Recyclarr.Server.TestLibrary;

namespace Recyclarr.Server.Tests.Http;

internal sealed class OpenApiDocumentHttpTest : ServerHttpFixture
{
    [Test]
    public async Task Enum_value_descriptions_are_keyed_by_wire_value()
    {
        var document = await GetDocument();
        var schema = document!["components"]!["schemas"]!["InstanceProgressStatusResponse"]!;
        var descriptions = schema["x-enumDescriptions"]!.AsObject();

        descriptions["notRun"]!
            .GetValue<string>()
            .Should()
            .Be("The job stopped before this instance started.");
        descriptions
            .Select(x => x.Key)
            .Should()
            .Equal(schema["enum"]!.AsArray().Select(x => x!.GetValue<string>()));
        schema["description"]!
            .GetValue<string>()
            .Should()
            .Be("Sync progress of one instance in a job.");
    }

    // The wiki API reference renders only what the document contains.
    [Test]
    public async Task Every_operation_parameter_response_and_tag_is_described()
    {
        var document = await GetDocument();
        var operations = document!["paths"]!
            .AsObject()
            .SelectMany(path =>
                path.Value!.AsObject().Select(op => (Name: $"{op.Key} {path.Key}", Op: op.Value!))
            )
            .ToList();

        var undescribed = operations
            .Where(x => IsBlank(x.Op["summary"]) || IsBlank(x.Op["description"]))
            .Select(x => x.Name)
            .Concat(
                operations.SelectMany(x =>
                    (x.Op["parameters"]?.AsArray() ?? [])
                        .Where(p => IsBlank(p!["description"]))
                        .Select(p => $"{x.Name} parameter {p!["name"]}")
                )
            )
            .Concat(
                operations.SelectMany(x =>
                    x.Op["responses"]!
                        .AsObject()
                        .Where(r => !IsSentence(r.Value!["description"]))
                        .Select(r => $"{x.Name} response {r.Key}")
                )
            )
            .Concat(
                (document["tags"]?.AsArray() ?? [])
                    .Where(t => IsBlank(t!["description"]))
                    .Select(t => $"tag {t!["name"]}")
            );

        undescribed.Should().BeEmpty();
    }

    // Every operation accepts the API key or a browser session; only the endpoints that start
    // authentication are anonymous (ADR-027, ADR-040).
    [Test]
    public async Task Every_api_operation_except_sign_in_requires_the_key_or_a_session()
    {
        var document = await GetDocument();
        var schemes = document!["components"]!["securitySchemes"]!.AsObject();
        var operations = document["paths"]!
            .AsObject()
            .SelectMany(path =>
                path.Value!.AsObject()
                    .Select(op =>
                        (
                            Name: $"{op.Key.ToUpperInvariant()} {path.Key}",
                            Schemes: (op.Value!["security"]?.AsArray() ?? [])
                                .SelectMany(r => r!.AsObject().Select(s => s.Key))
                                .ToList()
                        )
                    )
            )
            .ToList();

        schemes["ApiKey"]!["scheme"]!.GetValue<string>().Should().Be("bearer");
        schemes["Session"]!["in"]!.GetValue<string>().Should().Be("cookie");
        operations
            .Where(x => x.Schemes.Count == 0)
            .Select(x => x.Name)
            .Should()
            .BeEquivalentTo(
                "GET /api/v1/auth/sign-in-options",
                "POST /api/v1/auth/session",
                "POST /api/v1/auth/oidc/sign-in",
                "GET /api/v1/auth/oidc/callback"
            );
        operations
            .Where(x => x.Schemes.Count > 0)
            .Should()
            .AllSatisfy(x => x.Schemes.Should().BeEquivalentTo("ApiKey", "Session"));
    }

    // The OIDC callback is an address the identity provider opens, not part of the API contract;
    // its old address inside the API stays listed until removed.
    [Test]
    public async Task Oidc_callback_is_listed_only_at_its_deprecated_address()
    {
        var paths = (await GetDocument())!["paths"]!.AsObject();

        paths.Should().NotContainKey("/auth/oidc/callback");
        paths["/api/v1/auth/oidc/callback"]!["get"]!["deprecated"]!
            .GetValue<bool>()
            .Should()
            .BeTrue();
    }

    // Data records are referenced only through this map, so clients depend on it for typed data
    [Test]
    public async Task Outcome_codes_map_to_published_data_schemas()
    {
        var document = await GetDocument();
        var schemas = document!["components"]!["schemas"]!.AsObject();
        var map = schemas["OutcomeResponse"]!["x-outcome-data"]!.AsObject();

        map["customFormatAdopted"]!["$ref"]!
            .GetValue<string>()
            .Should()
            .Be("#/components/schemas/ServiceIdOutcomeData");
        map.Select(x => x.Value!["$ref"]!.GetValue<string>().Split('/')[^1])
            .Should()
            .OnlyContain(name => schemas.ContainsKey(name));
        map.Should().NotContainKey("customFormatCreateRejected");
    }

    // Codes are strings so new ones do not break clients; this list is how clients learn the cases
    [Test]
    public async Task Code_descriptions_list_every_published_code()
    {
        var document = await GetDocument();
        var schemas = document!["components"]!["schemas"]!;
        (string Envelope, IEnumerable<IOutcomeCode> Codes)[] catalogs =
        [
            ("OutcomeResponse", OutcomeCodes.All),
            ("DiagnosticResponse", DiagnosticCodes.All),
            ("ProblemResponse", ProblemCodes.All),
        ];

        var unlisted = catalogs.SelectMany(catalog =>
        {
            var description = schemas[catalog.Envelope]!["properties"]!["code"]![
                "description"
            ]!.GetValue<string>();
            return catalog
                .Codes.Where(code =>
                    !description.Contains(
                        $"- `{code.Value}`: {code.Description}",
                        StringComparison.Ordinal
                    )
                )
                .Select(code => $"{catalog.Envelope} {code.Value}");
        });

        catalogs.Should().OnlyContain(x => x.Codes.Any());
        unlisted.Should().BeEmpty();
    }

    // Component names become generated client type names; a C# collection type must not reach them
    [Test]
    public async Task Collections_are_inline_and_never_named_after_their_csharp_type()
    {
        var document = await GetDocument();
        var schemas = document!["components"]!["schemas"]!.AsObject();

        schemas.Where(x => x.Value!["type"]?.GetValue<string>() == "array").Should().BeEmpty();
        schemas
            .Where(x =>
                x.Value!["additionalProperties"] is not null && x.Value["properties"] is null
            )
            .Should()
            .BeEmpty();
        schemas
            .Should()
            .ContainKey("QualityProfileFieldResponseOfQualityProfileLayoutResponseArray");
    }

    private async Task<JsonNode?> GetDocument()
    {
        using var client = CreateClient();
        return JsonNode.Parse(
            await client.GetStringAsync(new Uri("/openapi/v1.json", UriKind.Relative))
        );
    }

    private static bool IsBlank(JsonNode? node) =>
        string.IsNullOrWhiteSpace(node?.GetValue<string>());

    // FastEndpoints fills an undocumented response with a reason phrase such as "Success", never a
    // sentence that states the condition.
    private static bool IsSentence(JsonNode? node) =>
        node?.GetValue<string>().EndsWith('.', StringComparison.Ordinal) ?? false;
}
