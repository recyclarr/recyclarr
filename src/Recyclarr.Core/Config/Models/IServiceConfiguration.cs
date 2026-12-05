using Recyclarr.TrashGuide;

namespace Recyclarr.Config.Models;

public interface IServiceConfiguration
{
    InstanceSource Source { get; }
    SupportedServices ServiceType { get; }
    string InstanceName { get; }
    Uri BaseUrl { get; }
    string ApiKey { get; }

    /// <summary>
    /// Whether syncs that name no instances include this one (scheduled syncs, Sync all,
    /// <c>recyclarr sync</c> without instance names). A sync that names it runs it either way.
    /// </summary>
    bool Enabled { get; }

    bool DeleteOldCustomFormats { get; }
    MediaManagementConfig MediaManagement { get; }
    ICollection<CustomFormatConfig> CustomFormats { get; }
    CustomFormatGroupsConfig CustomFormatGroups { get; }
    QualityDefinitionConfig? QualityDefinition { get; }
    IReadOnlyCollection<QualityProfileConfig> QualityProfiles { get; }
}
