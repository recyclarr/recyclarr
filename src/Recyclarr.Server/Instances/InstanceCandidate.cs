using System.IO.Abstractions;
using Recyclarr.Common;
using Recyclarr.Config.Models;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Instances;

/// <summary>
/// One instance definition a resolve found: its configuration when every check passed, or the
/// reasons it failed. <see cref="BaseUrl"/> is the base URL as written, shown to clients even when
/// the definition is invalid. <see cref="Enabled"/> is the definition's own value, also known when
/// it is invalid. Whether it replaces the published version is decided by
/// <see cref="InstancePool"/>.
/// </summary>
internal sealed record InstanceCandidate(
    string Name,
    SupportedServices Service,
    InstanceSource Source,
    string? BaseUrl,
    bool Enabled,
    IServiceConfiguration? Configuration,
    IReadOnlyList<InstanceError> Errors
);

/// <summary>
/// A YAML file that could not be read, so it yields no instance names. <see cref="File"/> is null
/// when the failure covers every YAML file, for example when two main config files conflict.
/// <see cref="Links"/> are documentation pages about the failure.
/// </summary>
internal sealed record ConfigFileFailure(
    IFileInfo? File,
    string Message,
    IReadOnlyList<DocumentationLink> Links
)
{
    public bool Covers(InstanceSource source) =>
        source is YamlInstanceSource yaml && (File is null || File.FullName == yaml.File.FullName);
}
