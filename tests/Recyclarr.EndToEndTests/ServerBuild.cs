using System.IO.Abstractions;
using System.Reflection;
using CliWrap;

namespace Recyclarr.EndToEndTests;

/// <summary>
/// Publishes <c>recyclarr-server</c> from this repository, as users run it.
/// </summary>
internal static class ServerBuild
{
    private static readonly FileSystem FileSystem = new();

    /// <summary>
    /// Publishes into a new temporary directory and returns the server binary's path.
    /// </summary>
    public static async Task<string> PublishAsync(CancellationToken ct)
    {
        var publishDir = FileSystem.DirectoryInfo.New(
            FileSystem.Path.Combine(
                FileSystem.Path.GetTempPath(),
                $"recyclarr-e2e-publish-{Guid.NewGuid()}"
            )
        );

        await Cli.Wrap("dotnet")
            .WithArguments([
                "publish",
                Path.Combine(RepositoryRoot(), "src", "Recyclarr.Server"),
                "-c",
                "Release",
                "-o",
                publishDir.FullName,
            ])
            .ExecuteAsync(ct);

        return publishDir.File("recyclarr-server").FullName;
    }

    private static string RepositoryRoot()
    {
        var attribute = typeof(ServerBuild)
            .Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(a => a.Key == "RecyclarrRepositoryRoot");

        if (attribute?.Value is null)
        {
            throw new InvalidOperationException(
                "RecyclarrRepositoryRoot assembly metadata not found."
            );
        }

        return Path.GetFullPath(attribute.Value);
    }
}
