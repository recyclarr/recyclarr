namespace Recyclarr.Server.Api;

/// <summary>
/// The body of every error response, in RFC 9457 Problem Details form. `problems` lists each
/// problem with a stable code; a client that writes its own wording keys it on `code` and `data`
/// and treats `title` and `detail` as English fallbacks.
/// </summary>
/// <remarks>
/// Recyclarr owns this type so that no framework or library decides the wire shape or wording
/// (ADR-043). Responses that need more members derive from it.
/// </remarks>
internal record ApiProblemDetails
{
    private static readonly IReadOnlyDictionary<string, IReadOnlyList<string>> NoErrors =
        new Dictionary<string, IReadOnlyList<string>>();

    /// <summary>A short summary of the problem in English.</summary>
    public string? Title { get; init; }

    /// <summary>The HTTP status code of the response.</summary>
    public int? Status { get; init; }

    /// <summary>An explanation of this occurrence in English. Absent when `problems` says it.</summary>
    public string? Detail { get; init; }

    /// <summary>The request path that failed.</summary>
    public string? Instance { get; init; }

    /// <summary>Identifies the request in the server log.</summary>
    public string? TraceId { get; init; }

    /// <summary>
    /// Deprecated: use `problems`, which adds a code to each error. Maps each request input
    /// (`generalErrors` when about none) to the English text of its errors. Removed in the next
    /// major release.
    /// </summary>
    [Obsolete("Use Problems; kept for clients built against Recyclarr 9.0")]
    public IReadOnlyDictionary<string, IReadOnlyList<string>> Errors { get; init; } = NoErrors;

    public required IReadOnlyList<ProblemResponse> Problems { get; init; }
}

/// <summary>
/// One problem with a request or an instance definition. New codes may be added; a client that
/// does not know a code can still show `detail`.
/// </summary>
internal sealed record ProblemResponse
{
    /// <summary>
    /// The input the problem is about, by its wire name: a body property, query parameter, route
    /// value, or instance setting. Absent when the problem is about no single input.
    /// </summary>
    public string? Field { get; init; }

    /// <summary>Identifies the problem, for example `syncJobNotFound`.</summary>
    public required string Code { get; init; }

    /// <summary>
    /// A description of the problem in English. It never contains an address; `links` holds them.
    /// </summary>
    public required string Detail { get; init; }

    /// <summary>
    /// Documentation pages that tell more about the problem, in the order to show them. Empty when
    /// there are none.
    /// </summary>
    public required IReadOnlyList<DocumentationLinkResponse> Links { get; init; }

    /// <summary>
    /// Facts specific to the code. Absent when the code has none. The `x-problem-data` extension
    /// of this schema maps each code to the schema of its data.
    /// </summary>
    public object? Data { get; init; }
}
