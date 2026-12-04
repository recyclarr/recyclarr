using System.Text.Json;
using System.Text.Json.Serialization;
using FastEndpoints;
using FastEndpoints.OpenApi;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.OpenApi;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Api.OpenApi;
using Scalar.AspNetCore;

namespace Recyclarr.Server.Api;

/// <summary>
/// The HTTP API under <c>/api</c>: FastEndpoints, wire JSON, API key authentication (ADR-027), and
/// the OpenAPI document with its Scalar reference page.
/// </summary>
internal static class ServerApi
{
    extension(IServiceCollection services)
    {
        public void AddServerApi()
        {
            // IResult responses (TypedResults.Json), which endpoints use for Problem Details with
            // extension members, serialize with ASP.NET's options rather than FastEndpoints'.
            services.ConfigureHttpJsonOptions(o => ConfigureWireJson(o.SerializerOptions));

            services.AddFastEndpoints(o =>
            {
                // Endpoints only ever live in this assembly. Auto-discovery reflects over every
                // loaded assembly, which throws when the host process has also loaded one whose
                // dependencies cannot be resolved (FastEndpoints#121).
                o.DisableAutoDiscovery = true;
                o.Assemblies = [typeof(CompositionRoot).Assembly];
            });

            foreach (var version in ApiVersions.All)
            {
                services.OpenApiDocument(o => ConfigureDocument(o, version));
            }

            // FastEndpoints requires authentication on every endpoint that does not opt out.
            // AddAuthentication() would also register ASP.NET data protection, which only cookie
            // and remote sign-in schemes use. Its startup service creates a key ring and, with no
            // persistent key storage configured, warns on every start. The API key scheme
            // needs only the authentication core, URL encoding, and a clock. A dependency that
            // later needs data protection fails to resolve its provider instead of silently
            // getting keys that a restart discards.
            services.AddAuthenticationCore(o =>
                o.DefaultScheme = ApiKeyAuthenticationHandler.SchemeName
            );
            services.AddWebEncoders();
            services.TryAddSingleton(TimeProvider.System);
            new AuthenticationBuilder(services).AddScheme<
                AuthenticationSchemeOptions,
                ApiKeyAuthenticationHandler
            >(ApiKeyAuthenticationHandler.SchemeName, configureOptions: null);
            services.AddAuthorization();
        }
    }

    extension(WebApplication app)
    {
        public void UseServerApi()
        {
            app.UseFastEndpoints(c =>
            {
                // Prefix and version stay separate segments: the OpenAPI version filter matches
                // an endpoint's versions by stripping exactly `{prefix}` and `v{n}` from the route.
                c.Endpoints.RoutePrefix = "api";
                c.Versioning.Prefix = "v";
                c.Versioning.PrependToRoute = true;
                // Recyclarr owns the error shape and its wording (ADR-043), so neither FastEndpoints'
                // nor ASP.NET's Problem Details type reaches the wire.
                c.Errors.ProducesMetadataType = typeof(ApiProblemDetails);
                c.Errors.ResponseBuilder = ErrorResponses.Build;
                c.Errors.GeneralErrorsField = ErrorResponses.GeneralErrorsField;
                c.Binding.JsonExceptionTransformer = ErrorResponses.FromJsonException;
                ConfigureWireJson(c.Serializer.Options);
                c.Endpoints.NameGenerator = OperationIds.Generate;
                c.Endpoints.Configurator = ep =>
                    ep.EndpointVersion(ApiVersions.Of(ep.EndpointType));
            });
            app.MapOpenApi();
            app.MapScalarApiReference(o =>
            {
                o.WithTitle("Recyclarr API")
                    .DisableTelemetry()
                    .DisableDefaultFonts()
                    .DisableAgent()
                    .DisableMcp()
                    .HideDeveloperTools()
                    .EnablePersistentAuthentication();

                foreach (var version in ApiVersions.All)
                {
                    o.AddDocument(ApiVersions.DocumentName(version));
                }
            });
        }
    }

    public static void ConfigureWireJson(JsonSerializerOptions options)
    {
        options.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
        options.RespectNullableAnnotations = true;
        options.RespectRequiredConstructorParameters = true;
        options.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
    }

    private static void ConfigureDocument(DocumentOptions o, int version)
    {
        o.MaxEndpointVersion = version;
        o.DocumentName = ApiVersions.DocumentName(version);
        o.Title = "Recyclarr API";
        o.Version = ApiVersions.DocumentName(version);
        o.ShortSchemaNames = true;
        o.EnableJWTBearerAuth = false;

        // No BearerFormat: the server API key is an opaque token, not a JWT.
        o.AddAuth(
            ApiKeyAuthenticationHandler.SchemeName,
            new OpenApiSecurityScheme { Type = SecuritySchemeType.Http, Scheme = "bearer" }
        );
        o.TagDescriptions = t =>
        {
            t["Config Templates"] =
                "Starter configurations generated from guide data, and include templates from "
                + "resource providers.";
            t["Diagnostics"] =
                "Problems the server has now, such as deprecated settings or a held-back guide "
                + "update, listed until they are fixed.";
            t["Guide"] = "Read-only TRaSH Guides data, scoped to one service.";
            t["Instances"] = "Direct calls to a configured Sonarr or Radarr instance.";
            t["Sync"] = "Sync jobs, their progress and results, and the built-in sync schedule.";
        };

        // Endpoints tag themselves explicitly; path-segment tagging would add a redundant "Api"
        // tag derived from the /api/v1 route prefix.
        o.AutoTagPathSegmentIndex = 0;
        o.ConfigureOpenApi = options =>
        {
            options.CreateSchemaReferenceId = SchemaReferenceIds.Wrap(
                options.CreateSchemaReferenceId
            );
            options.AddDocumentTransformer(DescribeDocument);
            options.AddDocumentTransformer(DocumentUnauthorizedResponses);
            options.AddDocumentTransformer<DiscriminatorDocumentTransformer>();
            options.AddDocumentTransformer<PublishedCodesDocumentTransformer>();
            options.AddSchemaTransformer<EnumDescriptionSchemaTransformer>();
        };
    }

    // Conceptual prose (overview, job lifecycle, authentication) lives in the wiki.
    private static Task DescribeDocument(
        OpenApiDocument document,
        OpenApiDocumentTransformerContext context,
        CancellationToken ct
    )
    {
        document.Info.Description =
            "HTTP API of the Recyclarr server, which syncs TRaSH Guides to Sonarr and Radarr.";
        return Task.CompletedTask;
    }

    // FastEndpoints declares 401 with only a reason phrase, and not at all on endpoints that clear
    // default responses. Everything under /api requires the key (ADR-027).
    private static Task DocumentUnauthorizedResponses(
        OpenApiDocument document,
        OpenApiDocumentTransformerContext context,
        CancellationToken ct
    )
    {
        var operations = document
            .Paths.Where(p => p.Key.StartsWith("/api/", StringComparison.Ordinal))
            .SelectMany(p => p.Value.Operations?.Values ?? Enumerable.Empty<OpenApiOperation>());

        foreach (var operation in operations)
        {
            operation.Responses ??= [];
            operation.Responses["401"] = new OpenApiResponse
            {
                Description =
                    "The request has no valid server API key in its Authorization header.",
                Content = new Dictionary<string, IOpenApiMediaType>
                {
                    ["application/problem+json"] = new OpenApiMediaType
                    {
                        Schema = new OpenApiSchemaReference(nameof(ApiProblemDetails), document),
                    },
                },
            };
        }

        return Task.CompletedTask;
    }
}
