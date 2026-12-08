using System.Reflection;

namespace Recyclarr.Server.Hosting;

/// <summary>
/// The version stamped into the server at build time: GitVersion computes it in a normal build,
/// and the Docker image build passes it in as a build argument because the image has no Git
/// repository (see Dockerfile).
/// </summary>
internal static class ServerVersion
{
    /// <summary>
    /// GitVersion's informational version, for example
    /// <c>9.0.0-alpha.1+12.Branch.master.Sha.abc123</c>; <c>unknown</c> when the build stamped none.
    /// </summary>
    public static string Informational { get; } =
        typeof(ServerVersion)
            .Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()
            ?.InformationalVersion
        ?? "unknown";
}
