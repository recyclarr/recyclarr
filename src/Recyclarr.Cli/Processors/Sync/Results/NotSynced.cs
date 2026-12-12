using Recyclarr.Client.V1;

namespace Recyclarr.Cli.Processors.Sync.Results;

/// <summary>
/// One pipeline's items that did not sync. <see cref="Names"/> lists the items errors name;
/// <see cref="Note"/> replaces the list when the whole pipeline is affected or no error names its
/// items. <see cref="SeeErrors"/> marks a note whose reason only the error messages give, so the
/// console panel can point to its Errors section; log output has no such section.
/// </summary>
internal sealed record NotSyncedRow(
    string Pipeline,
    IReadOnlyList<string> Names,
    string? Note,
    bool SeeErrors
)
{
    public string Label => Note is null ? $"{Pipeline} ({Names.Count})" : Pipeline;
    public string Text => Note ?? string.Join(", ", Names);
}

/// <summary>
/// What did not sync on one instance. <see cref="Note"/> describes the instance as a whole: nothing
/// synced, the instance never ran, or an unexpected error stopped the steps after
/// <see cref="Rows"/>. The error messages always give the reason for an instance note.
/// </summary>
internal sealed record NotSyncedInstance(
    string Instance,
    IReadOnlyList<NotSyncedRow> Rows,
    string? Note
);

/// <summary>
/// Collects what a finished sync left unsynced, from the results the server reports. A non-blocking
/// error outcome names the item that did not sync (its subject); a pipeline that did not succeed
/// without such an error is listed as a whole. The server owns which outcomes are errors (ADR-033).
/// </summary>
internal static class NotSynced
{
    /// <summary>
    /// Lists instances in the order of <paramref name="instanceNames"/>, the results table's order.
    /// A name without results is either left out of syncs or belongs to an instance a faulted run
    /// never reached.
    /// </summary>
    public static IReadOnlyList<NotSyncedInstance> Build(
        IEnumerable<string> instanceNames,
        IReadOnlyDictionary<string, InstanceResults> results,
        IReadOnlySet<string> leftOut
    ) =>
        [
            .. instanceNames
                .Select(name =>
                    results.TryGetValue(name, out var instance) ? ForInstance(instance)
                    : leftOut.Contains(name)
                        ? new NotSyncedInstance(name, [], "Left out; its configuration has errors")
                    : new NotSyncedInstance(name, [], "Not run; the sync stopped early")
                )
                .Where(x => x.Rows.Count > 0 || x.Note is not null),
        ];

    private static NotSyncedInstance ForInstance(InstanceResults instance)
    {
        var stopped =
            instance.Failure is not null
            || instance.PlanningOutcomes.Any(x =>
                x is { Blocking: true, Severity: OutcomeSeverity.Error }
            );
        if (stopped)
        {
            return new NotSyncedInstance(instance.Name, [], "Nothing synced");
        }

        NotSyncedRow?[] rows =
        [
            Row(
                PipelineNames.CustomFormats,
                instance.CustomFormats?.Status,
                instance.CustomFormats?.BlockedBy,
                instance.CustomFormats?.Outcomes ?? []
            ),
            Row(
                PipelineNames.QualityProfiles,
                instance.QualityProfiles?.Status,
                instance.QualityProfiles?.BlockedBy,
                instance.QualityProfiles?.Outcomes ?? []
            ),
            Row(
                PipelineNames.QualitySizes,
                instance.QualitySizes?.Status,
                instance.QualitySizes?.BlockedBy,
                instance.QualitySizes?.Outcomes ?? []
            ),
            Row(
                PipelineNames.MediaNaming,
                instance.Naming?.Status,
                instance.Naming?.BlockedBy,
                instance.Naming?.Outcomes ?? []
            ),
            Row(
                PipelineNames.MediaManagement,
                instance.MediaManagement?.Status,
                instance.MediaManagement?.BlockedBy,
                []
            ),
        ];

        var note = instance.Fault is null
            ? null
            : "Stopped by an unexpected error; later steps did not run";

        return new NotSyncedInstance(instance.Name, [.. rows.OfType<NotSyncedRow>()], note);
    }

    private static NotSyncedRow? Row(
        string pipeline,
        PipelineStatus? status,
        BlockingPipeline? blockedBy,
        IEnumerable<OutcomeResponse> outcomes
    )
    {
        if (status is null or PipelineStatus.Succeeded)
        {
            return null;
        }

        if (blockedBy is { } blocker)
        {
            return new NotSyncedRow(
                pipeline,
                [],
                $"All; blocked by {PipelineNames.Of(blocker)}",
                SeeErrors: false
            );
        }

        List<string> names =
        [
            .. outcomes
                .Where(x => x is { Severity: OutcomeSeverity.Error, Blocking: false })
                .Select(x => x.Subject?.Name ?? x.Subject?.TrashId)
                .OfType<string>()
                .Distinct(StringComparer.Ordinal),
        ];

        if (names.Count > 0)
        {
            return new NotSyncedRow(pipeline, names, null, SeeErrors: false);
        }

        return new NotSyncedRow(
            pipeline,
            [],
            status == PipelineStatus.Failed ? "All" : "Some items",
            SeeErrors: true
        );
    }
}
