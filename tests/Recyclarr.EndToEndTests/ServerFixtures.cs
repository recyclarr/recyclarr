using System.IO.Abstractions;

namespace Recyclarr.EndToEndTests;

/// <summary>
/// The files under <c>Fixtures/</c> that configure a test's Recyclarr server.
/// </summary>
internal static class ServerFixtures
{
    private static readonly FileSystem FileSystem = new();

    public static IDirectoryInfo Directory { get; } =
        FileSystem.DirectoryInfo.New(FileSystem.Path.Combine(AppContext.BaseDirectory, "Fixtures"));

    /// <summary>
    /// Copies <c>settings.yml</c> and the guide data it names into a server's config directory,
    /// where its relative paths resolve. Configuration files are left out, because each test
    /// chooses its own. Tests may change the copies.
    /// </summary>
    public static void CopyTo(IDirectoryInfo configDir)
    {
        Directory.File("settings.yml").CopyTo(configDir.File("settings.yml").FullName);
        foreach (var dir in Directory.GetDirectories())
        {
            CopyDirectory(dir, configDir.SubDirectory(dir.Name));
        }
    }

    private static void CopyDirectory(IDirectoryInfo source, IDirectoryInfo destination)
    {
        destination.Create();
        foreach (var file in source.GetFiles())
        {
            file.CopyTo(destination.File(file.Name).FullName);
        }

        foreach (var dir in source.GetDirectories())
        {
            CopyDirectory(dir, destination.SubDirectory(dir.Name));
        }
    }
}
