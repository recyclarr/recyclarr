using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Recyclarr.Server.TestLibrary;

namespace Recyclarr.Server.Tests.Http;

/// <summary>
/// Every error response carries Recyclarr problem codes and Recyclarr text, never a library's, and
/// keeps the `errors` map that clients built against Recyclarr 9.0 read (ADR-043). Only the real
/// pipeline runs the global error builder and model binding, so these go through HTTP.
/// </summary>
internal sealed class ErrorResponsesHttpTest : ServerHttpFixture
{
    private static readonly Uri SyncJobs = new("/api/v1/sync/jobs", UriKind.Relative);

    [Test]
    public async Task Rule_failure_reports_its_code_and_data_and_keeps_the_legacy_errors_map()
    {
        using var client = CreateClient();

        var response = await client.PostAsJsonAsync(SyncJobs, new { service = 999 });
        var body = await ReadProblemAsync(response);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var problem = body["problems"]!.AsArray().Should().ContainSingle().Which!;
        problem["field"]!.GetValue<string>().Should().Be("service");
        problem["code"]!.GetValue<string>().Should().Be("valueNotAllowed");
        problem["data"]!["allowed"]!
            .AsArray()
            .Select(x => x!.GetValue<string>())
            .Should()
            .Equal("radarr", "sonarr");
        body["errors"]!["service"]!
            .AsArray()
            .Select(x => x!.GetValue<string>())
            .Should()
            .Equal(problem["detail"]!.GetValue<string>());
    }

    [Test]
    public async Task Body_that_is_not_json_reports_malformed_body_without_library_text()
    {
        using var client = CreateClient();
        using var content = new StringContent("{ not json", Encoding.UTF8, "application/json");

        var response = await client.PostAsync(SyncJobs, content);
        var body = await ReadProblemAsync(response);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var problem = body["problems"]!.AsArray().Should().ContainSingle().Which!;
        problem["field"].Should().BeNull();
        problem["code"]!.GetValue<string>().Should().Be("malformedBody");
        body.ToJsonString().Should().NotContain("System.").And.NotContain("JsonException");
    }

    [Test]
    public async Task Body_value_of_the_wrong_type_reports_invalid_value_without_library_text()
    {
        using var client = CreateClient();
        using var content = new StringContent(
            """{ "service": "lidarr" }""",
            Encoding.UTF8,
            "application/json"
        );

        var response = await client.PostAsync(SyncJobs, content);
        var body = await ReadProblemAsync(response);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var problem = body["problems"]!.AsArray().Should().ContainSingle().Which!;
        problem["field"]!.GetValue<string>().Should().Be("service");
        problem["code"]!.GetValue<string>().Should().Be("invalidValue");
        body.ToJsonString().Should().NotContain("System.");
    }

    [Test]
    public async Task Route_value_that_cannot_be_read_reports_invalid_value_without_library_text()
    {
        using var client = CreateClient();

        var response = await client.GetAsync(
            new Uri("/api/v1/sync/jobs/not-a-guid", UriKind.Relative)
        );
        var body = await ReadProblemAsync(response);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var problem = body["problems"]!.AsArray().Should().ContainSingle().Which!;
        problem["field"]!.GetValue<string>().Should().Be("id");
        problem["code"]!.GetValue<string>().Should().Be("invalidValue");
        body.ToJsonString().Should().NotContain("Guid");
    }

    [Test]
    public async Task Endpoint_error_reports_its_code_under_general_errors_in_the_legacy_map()
    {
        using var client = CreateClient();

        var response = await client.GetAsync(
            new Uri($"/api/v1/sync/jobs/{Guid.NewGuid()}", UriKind.Relative)
        );
        var body = await ReadProblemAsync(response);

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        var problem = body["problems"]!.AsArray().Should().ContainSingle().Which!;
        problem["field"].Should().BeNull();
        problem["code"]!.GetValue<string>().Should().Be("syncJobNotFound");
        body["errors"]!["generalErrors"]!
            .AsArray()
            .Select(x => x!.GetValue<string>())
            .Should()
            .Equal(problem["detail"]!.GetValue<string>());
    }

    private static async Task<JsonObject> ReadProblemAsync(HttpResponseMessage response)
    {
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
        return await response.Content.ReadFromJsonAsync<JsonObject>()
            ?? throw new InvalidOperationException("The error response has no body");
    }
}
