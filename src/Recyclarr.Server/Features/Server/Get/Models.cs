namespace Recyclarr.Server.Features.Server.Get;

/// <summary>Facts about the running server.</summary>
internal sealed record ServerResponse
{
    /// <summary>
    /// The server's version, with build metadata after a `+` (for example
    /// `9.0.0-alpha.1+12.Branch.master.Sha.abc123`); `unknown` when the build stamped no version.
    /// </summary>
    public required string Version { get; init; }
}
