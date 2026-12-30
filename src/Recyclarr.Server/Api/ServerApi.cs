using System.Text.Json;
using System.Text.Json.Serialization;
using FastEndpoints;
using FastEndpoints.OpenApi;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Api.OpenApi;
using Scalar.AspNetCore;

namespace Recyclarr.Server.Api;

/// <summary>
/// The HTTP API under <c>/api</c>: FastEndpoints, wire JSON, API key authentication (ADR-027), and
/// the OpenAPI document with its Scalar reference page. Endpoints marked
/// <see cref="BrowserEndpointAttribute"/> are served outside <c>/api</c> and the document.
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
            services.AddServerAuthentication();
        }
    }

    extension(WebApplication app)
    {
        public void UseServerApi()
        {
            app.Use(
                (context, next) =>
                {
                    DecodeSlashes(context.Request.RouteValues);
                    return next(context);
                }
            );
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
                {
                    if (BrowserEndpointAttribute.IsOn(ep.EndpointType))
                    {
                        ep.RoutePrefixOverride(string.Empty);
                        ep.Description(b => b.ExcludeFromDescription());
                        return;
                    }

                    ep.EndpointVersion(ApiVersions.Of(ep.EndpointType));
                };
            });
            app.MapOpenApi();
            app.MapScalarApiReference(o =>
            {
                o.WithTitle("Recyclarr API")
                    .DisableTelemetry()
                    .DisableAgent()
                    .DisableMcp()
                    .HideDeveloperTools()
                    .HideOpenInAiLinks()
                    .EnablePersistentAuthentication();

                foreach (var version in ApiVersions.All)
                {
                    o.AddDocument(ApiVersions.DocumentName(version));
                }
            });
        }
    }

    /// <summary>
    /// Restores <c>/</c> in the names an address holds, such as a YAML instance named
    /// <c>movies/4k</c>. ASP.NET decodes every other character and leaves <c>%2F</c> as it is.
    /// </summary>
    /// <remarks>
    /// A name that itself contains the text <c>%2F</c> cannot be told apart from one with a slash.
    /// </remarks>
    private static void DecodeSlashes(RouteValueDictionary values)
    {
        foreach (var (key, value) in values.ToList())
        {
            if (value is string text)
            {
                values[key] = text.Replace("%2F", "/", StringComparison.OrdinalIgnoreCase);
            }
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
        o.AddAuth(
            SessionAuthenticationHandler.SchemeName,
            new OpenApiSecurityScheme
            {
                Type = SecuritySchemeType.ApiKey,
                In = ParameterLocation.Cookie,
                Name = BrowserSessionCookie.Name,
                Description = "The browser session cookie that signing in sets.",
            }
        );
        o.TagDescriptions = t =>
        {
            t["Auth"] = "Browser sign-in and sessions for the web UI.";
            t["Config Templates"] =
                "Starter configurations generated from guide data, and include templates from "
                + "resource providers.";
            t["Diagnostics"] =
                "Problems the server has now, such as deprecated settings or a held-back guide "
                + "update, listed until they are fixed.";
            t["Guide"] = "Read-only TRaSH Guides data, scoped to one service.";
            t["Instances"] = "Direct calls to a configured Sonarr or Radarr instance.";
            t["Server"] =
                "Facts about the running Recyclarr server, such as its version and whether its "
                + "provider data is ready.";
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
            options.AddOperationTransformer(DescribeProviderDataResponse);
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

    // Every declared 503 has this one cause, so endpoints declare only the status code.
    private static Task DescribeProviderDataResponse(
        OpenApiOperation operation,
        OpenApiOperationTransformerContext context,
        CancellationToken ct
    )
    {
        if (operation.Responses?.TryGetValue("503", out var response) == true)
        {
            response.Description =
                "The server has no guides and templates yet. While it is still loading them "
                + "(`providerDataLoading`), `Retry-After` says how many seconds to wait.";
        }

        return Task.CompletedTask;
    }

    // FastEndpoints declares 401 with only a reason phrase, and not at all on endpoints that clear
    // default responses. Every /api endpoint requires authentication except the anonymous ones
    // that start it (ADR-027); those carry no security requirement and get no generic 401.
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
            if (operation.Security is not { Count: > 0 })
            {
                // FastEndpoints still adds its reason-phrase 401; an endpoint's own 401 stays.
                if (
                    operation.Responses.TryGetValue("401", out var unauthorized)
                    && unauthorized.Description == "Unauthorized"
                )
                {
                    operation.Responses.Remove("401");
                }

                continue;
            }

            operation.Responses["401"] = new OpenApiResponse
            {
                Description =
                    "The request has no valid server API key in its Authorization header and no "
                    + "active browser session cookie.",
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
