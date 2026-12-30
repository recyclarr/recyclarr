using Recyclarr.Config.Models;
using Recyclarr.Pipelines.CustomFormat;
using Recyclarr.ResourceProviders.Domain;
using Recyclarr.Sync;
using Recyclarr.Sync.Results;

namespace Recyclarr.Pipelines.Plan.Components;

/// <summary>
/// One custom format the configuration brings in. <see cref="Entries"/> holds every way it does so,
/// in the order the configuration is read. <see cref="Resource"/> is null when the guide does not
/// have it. <see cref="Skip"/> says why syncs leave it out, and is null when they use it.
/// </summary>
internal sealed record ResolvedCustomFormat(
    string TrashId,
    CustomFormatResource? Resource,
    IReadOnlyList<ConfiguredCfEntry> Entries,
    SyncOutcome? Skip = null
)
{
    public IReadOnlyList<ProfileAssignment> Assignments { get; } =
    [
        .. Entries
            .SelectMany(entry => entry.AssignScoresTo.Select(x => (Entry: entry, Assignment: x)))
            .GroupBy(x => x.Assignment.Name, StringComparer.InvariantCultureIgnoreCase)
            .Select(x => new ProfileAssignment(
                [.. x.Select(y => y.Assignment)],
                [.. x.Select(y => y.Entry)]
            )),
    ];
}

/// <summary>
/// A custom format's place in one profile, which it can reach from several entries (flat config,
/// guide format items, custom format groups). Profile names match ignoring case.
/// </summary>
internal sealed record ProfileAssignment(
    IReadOnlyList<AssignScoresToConfig> All,
    IReadOnlyList<ConfiguredCfEntry> Entries
)
{
    /// <summary>
    /// The one that decides the score. An explicit config score overrides guide scores whatever the
    /// entry order; among explicit scores, the first wins.
    /// </summary>
    public AssignScoresToConfig Used => All.FirstOrDefault(x => x.Score is not null) ?? All[0];

    public IReadOnlyList<int> ExplicitScores =>
        [.. All.Select(x => x.Score).OfType<int>().Distinct()];
}

/// <summary>
/// Collects the custom formats the configuration brings in, once each, and decides which of them
/// syncs use. It returns the ones syncs skip too, so a caller that shows the configuration can show
/// them. Problems with groups and profile references are reported through the callbacks.
/// </summary>
internal class CustomFormatResolver(
    ConfiguredCustomFormatProvider provider,
    CustomFormatResourceQuery guide,
    IServiceConfiguration config
)
{
    public IReadOnlyList<ResolvedCustomFormat> Resolve(
        Action<SyncOutcome> report,
        Action<PlanningOutcome>? reportPlanning = null
    )
    {
        var resources = guide
            .Get(config.ServiceType)
            .ToDictionary(r => r.TrashId, StringComparer.OrdinalIgnoreCase);

        // Group by TrashId (same CF can appear in multiple configs)
        var resolved = provider
            .GetAll(report, reportPlanning)
            .GroupBy(x => x.TrashId, StringComparer.OrdinalIgnoreCase)
            .Select(x =>
                resources.TryGetValue(x.Key, out var resource)
                    ? new ResolvedCustomFormat(x.Key, resource, [.. x])
                    : new ResolvedCustomFormat(
                        x.Key,
                        Resource: null,
                        [.. x],
                        new InvalidCustomFormatTrashIdOutcome(x.Key)
                    )
            )
            .ToList();

        // Services reject a second custom format with an existing name, or match both to one
        // service custom format. All of them are skipped so the result does not depend on config
        // order, and share one outcome, so it is reported once.
        var duplicates = resolved
            .Select(x => x.Resource)
            .OfType<CustomFormatResource>()
            .GroupBy(x => x.Name, StringComparer.OrdinalIgnoreCase)
            .Where(x => x.Count() > 1)
            .ToDictionary(
                x => x.Key,
                x => new DuplicateCustomFormatNameOutcome(x.Key, [.. x.Select(y => y.TrashId)]),
                StringComparer.OrdinalIgnoreCase
            );

        return
        [
            .. resolved.Select(x =>
                x.Resource is { } resource && duplicates.TryGetValue(resource.Name, out var skip)
                    ? x with
                    {
                        Skip = skip,
                    }
                    : x
            ),
        ];
    }
}
