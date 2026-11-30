using Microsoft.Extensions.FileProviders;

namespace Recyclarr.Server.WebUi;

/// <summary>
/// The built web UI that the server serves (ADR-039). A release embeds the <c>web/dist</c> build in
/// the server executable; a build made before the UI was built has no files, and the server then
/// serves no UI.
/// </summary>
internal sealed record WebUiFiles(IFileProvider Provider)
{
    public const string IndexFile = "index.html";

    // Matches the Link folder of the EmbeddedResource items in Recyclarr.Server.csproj
    private const string EmbeddedRoot = "WebUi";

    // The build writes this manifest only when it embeds a UI build
    private const string ManifestName = "Microsoft.Extensions.FileProviders.Embedded.Manifest.xml";

    public bool HasIndex => Provider.GetFileInfo(IndexFile).Exists;

    public static WebUiFiles Embedded()
    {
        var assembly = typeof(WebUiFiles).Assembly;
        return assembly.GetManifestResourceInfo(ManifestName) is null
            ? new WebUiFiles(new NullFileProvider())
            : new WebUiFiles(new ManifestEmbeddedFileProvider(assembly, EmbeddedRoot));
    }
}
