using Recyclarr.Config.Models;
using Recyclarr.Server.Instances;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Sync;

/// <summary>
/// Every instance name of one published configuration snapshot, with how its latest definition
/// was judged (ADR-019). A change publishes a new value; this one never changes.
/// </summary>
internal sealed record ServerConfiguration(IReadOnlyList<InstanceState> States)
{
    public static readonly ServerConfiguration Empty = new([]);

    /// <summary>The versions syncs use: every instance that is not left out.</summary>
    public IReadOnlyList<IServiceConfiguration> Instances =>
        [.. States.Select(x => x.Active).OfType<IServiceConfiguration>()];

    public IReadOnlyList<string> InstanceNames => [.. Instances.Select(x => x.InstanceName)];

    public InstanceState? Find(string name) =>
        States.FirstOrDefault(x => x.Name.Equals(name, StringComparison.OrdinalIgnoreCase));

    /// <summary>Names that match no instance at all, left out or not.</summary>
    public IReadOnlyList<string> FindUnknown(IReadOnlyCollection<string> names) =>
        [.. names.Where(name => Find(name) is null)];

    /// <summary>Named instances that exist but are left out of syncs.</summary>
    public IReadOnlyList<InstanceState> FindLeftOut(IReadOnlyCollection<string> names) =>
        [.. names.Select(Find).OfType<InstanceState>().Where(x => x.Active is null)];

    /// <summary>
    /// The instances a sync runs. An empty name list selects every enabled instance of the
    /// requested service; named instances run whether they are enabled or not.
    /// </summary>
    public IReadOnlyList<IServiceConfiguration> Select(
        SupportedServices? service,
        IReadOnlyCollection<string> names
    ) =>
        [
            .. Instances.Where(x =>
                (service is null || x.ServiceType == service)
                && (
                    names.Count == 0
                        ? x.Enabled
                        : names.Contains(x.InstanceName, StringComparer.OrdinalIgnoreCase)
                )
            ),
        ];
}
