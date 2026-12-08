using System.IO.Abstractions;
using Recyclarr.Config.Models;
using Recyclarr.Platform;

namespace Recyclarr.Server.Instances;

/// <summary>
/// How clients see instance sources: the wire value of the source, and YAML file paths relative to
/// the config directory with forward slashes on every platform.
/// </summary>
internal sealed class ConfigFileNames(IAppPaths paths)
{
    public string Of(IFileInfo file) =>
        Path.GetRelativePath(paths.ConfigDirectory.FullName, file.FullName)
            .Replace(Path.DirectorySeparatorChar, '/');

    public string? FileOf(InstanceSource source) =>
        source is YamlInstanceSource yaml ? Of(yaml.File) : null;

    public static string SourceName(InstanceSource source) =>
        source switch
        {
            YamlInstanceSource => "yaml",
            ApiInstanceSource => "api",
        };
}
