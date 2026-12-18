namespace Recyclarr.Server.Api;

/// <summary>A page of the Recyclarr documentation that tells more about a message.</summary>
internal sealed record DocumentationLinkResponse
{
    /// <summary>The page's name for people to read, for example `v9.0 upgrade guide`.</summary>
    public required string Title { get; init; }

    /// <summary>The absolute address of the page.</summary>
    public required Uri Url { get; init; }
}
