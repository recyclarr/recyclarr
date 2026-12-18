using Recyclarr.Cli.Console;
using Recyclarr.Client.V1;
using Spectre.Console;

namespace Recyclarr.Cli.Processors.Sync.Results;

/// <summary>
/// Presents a finished sync job: the final status table, the preview change trees (preview runs
/// only), and the diagnostics panel on the console, plus the same diagnostics and a per-instance
/// change summary in the log. Console and log are separate channels; <c>--log</c> silences the
/// console, so the log alone must carry every actionable message.
/// </summary>
internal class SyncResultsPresenter(IAnsiConsole console, ILogger log, PreviewRenderer preview)
{
    public void Present(
        SyncJobResultsResponse results,
        IEnumerable<DiagnosticResponse> serverDiagnostics,
        IEnumerable<InstanceSnapshotResponse> progress,
        IReadOnlyList<string> leftOut,
        bool isPreview
    )
    {
        var instances = results.Instances.Select(InstanceResults.From).ToList();
        var byName = instances.ToDictionary(x => x.Name, StringComparer.Ordinal);

        // Instances a faulted run never reached have progress but no results; left-out instances
        // have neither
        var names = progress
            .Select(x => x.Name)
            .Union(byName.Keys, StringComparer.Ordinal)
            .Union(leftOut, StringComparer.Ordinal)
            .ToList();
        var leftOutSet = leftOut.ToHashSet(StringComparer.Ordinal);

        console.Write(SyncResultsTable.Build(names, progress, byName, leftOutSet));

        if (isPreview)
        {
            preview.Render(instances);
        }

        var colors = new InstanceColors(names);
        var notSynced = NotSynced.Build(names, byName, leftOutSet);
        if (NotSyncedPanel.Build(notSynced, colors, console.Profile.Width, isPreview) is { } list)
        {
            console.WriteLine();
            console.Write(list);
        }

        var diagnostics = SyncDiagnostics.Build(results.Fault, instances, serverDiagnostics);
        if (DiagnosticsPanel.Build(diagnostics, colors) is { } panel)
        {
            console.WriteLine();
            console.Write(panel);
        }

        console.WriteLine();

        foreach (var instance in instances)
        {
            log.Information(
                "Instance {Instance:l} finished with status {Status}; changes: {Changes:l}",
                instance.Name,
                instance.Status,
                ChangeSummary(instance)
            );
        }

        LogNotSynced(notSynced);

        foreach (var diagnostic in diagnostics)
        {
            var text = diagnostic.Links.AppendTo(diagnostic.Message);
            var message = diagnostic.Instance is null ? text : $"[{diagnostic.Instance}] {text}";

            switch (diagnostic.Severity)
            {
                case DiagnosticSeverity.Error:
                    log.Error("{Message:l}", message);
                    break;
                case DiagnosticSeverity.Warning:
                    log.Warning("{Message:l}", message);
                    break;
                default:
                    log.Information("{Message:l}", message);
                    break;
            }
        }
    }

    // A warning, not an error: each item already has an error line that says why
    private void LogNotSynced(IEnumerable<NotSyncedInstance> instances)
    {
        foreach (var instance in instances)
        {
            foreach (var row in instance.Rows)
            {
                log.Warning(
                    "[{Instance:l}] Not synced: {Label:l}: {Items:l}",
                    instance.Instance,
                    row.Label,
                    row.Text
                );
            }

            if (instance.Note is { } note)
            {
                log.Warning("[{Instance:l}] Not synced: {Note:l}", instance.Instance, note);
            }
        }
    }

    private static string ChangeSummary(InstanceResults instance)
    {
        (string Name, int Count)[] counts =
        [
            (PipelineNames.CustomFormats, instance.CustomFormatChanges),
            (PipelineNames.QualityProfiles, instance.QualityProfileChanges),
            (PipelineNames.QualitySizes, instance.QualitySizeChanges),
            (PipelineNames.MediaNaming, instance.NamingChanges),
            (PipelineNames.MediaManagement, instance.MediaManagementChanges),
        ];

        var changed = counts.Where(x => x.Count > 0).Select(x => $"{x.Name} {x.Count}").ToList();
        return changed.Count == 0 ? "none" : string.Join(", ", changed);
    }
}
