using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Instances;

/// <summary>
/// The stored settings of one API instance (ADR-041). Only connection settings and whether the
/// instance is enabled exist until the API can set other configuration sections; an unset section
/// changes nothing during a sync.
/// </summary>
internal sealed record ApiInstance(
    string Name,
    SupportedServices Service,
    string BaseUrl,
    string ApiKey,
    bool Enabled
);

/// <summary>
/// Storage for API instances. Rows link to the instance identity rows of
/// <see cref="IInstanceRegistry"/>, so a rename keeps every record linked to the instance.
/// </summary>
internal interface IApiInstanceStore
{
    IReadOnlyList<ApiInstance> GetAll();

    /// <summary>Stores a new instance, taking back the identity of a name seen before.</summary>
    void Create(ApiInstance instance);

    /// <summary>
    /// Replaces the instance stored as <paramref name="name"/>. A new name takes over any earlier
    /// history of that name.
    /// </summary>
    void Update(string name, ApiInstance instance);

    /// <summary>Removes the settings; the identity row stays so its history keeps its link.</summary>
    void Delete(string name);
}
