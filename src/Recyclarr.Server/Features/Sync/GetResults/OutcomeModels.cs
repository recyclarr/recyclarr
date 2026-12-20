using System.ComponentModel;

namespace Recyclarr.Server.Features.Sync.GetResults;

internal enum OutcomeSeverity
{
    [Description("The affected item did not sync.")]
    Error,

    [Description("The item synced, but the configuration likely needs attention.")]
    Warning,

    [Description("Something notable happened that needs no action.")]
    Info,
}

/// <summary>
/// How many outcomes of each severity an instance's results hold, counting every outcome on its
/// own (planning and pipeline outcomes alike). A failure or fault that stopped the instance is not
/// an outcome and is not counted.
/// </summary>
internal sealed record OutcomeCountsResponse(int Error, int Warning, int Info)
{
    public static OutcomeCountsResponse Of(SyncInstanceResultsResponse result)
    {
        var severities = result.AllOutcomes().Select(x => x.Severity).ToList();
        return new OutcomeCountsResponse(
            Error: severities.Count(x => x == OutcomeSeverity.Error),
            Warning: severities.Count(x => x == OutcomeSeverity.Warning),
            Info: severities.Count(x => x == OutcomeSeverity.Info)
        );
    }
}

/// <summary>
/// The resource an outcome is about. `trashId`, `name`, or both are present.
/// </summary>
internal sealed record OutcomeSubjectResponse
{
    /// <summary>
    /// The kind of resource, for example `customFormat`, `customFormatGroup`, `qualityProfile`,
    /// `qualitySize` (a quality's size limits, named by the quality), or `mediaNaming` (one naming
    /// setting, named by its field). New kinds may be added.
    /// </summary>
    public required string Kind { get; init; }

    public string? TrashId { get; init; }
    public string? Name { get; init; }
}

/// <summary>
/// One condition the sync reported, such as a configuration problem or a change the service
/// rejected. New codes may be added; a client that does not know a code can still show
/// `message`.
/// </summary>
internal sealed record OutcomeResponse
{
    /// <summary>Identifies the condition, for example `customFormatAdopted`.</summary>
    public required string Code { get; init; }

    public required OutcomeSeverity Severity { get; init; }

    /// <summary>True when the outcome stopped every pipeline of the instance.</summary>
    public required bool Blocking { get; init; }

    /// <summary>A description of the outcome for people to read.</summary>
    public required string Message { get; init; }

    /// <summary>
    /// Absent when the outcome is not about one resource. For a non-blocking error, the subject is
    /// the item that did not sync; such an error without one affects its whole pipeline.
    /// </summary>
    public OutcomeSubjectResponse? Subject { get; init; }

    /// <summary>
    /// Facts specific to the code. Absent when the code has none. The `x-outcome-data` extension
    /// of this schema maps each code to the schema of its data.
    /// </summary>
    public object? Data { get; init; }
}
