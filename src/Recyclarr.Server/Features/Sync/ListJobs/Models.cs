using FastEndpoints;
using FluentValidation;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Features.Sync.ListJobs;

internal sealed record ListSyncJobsRequest
{
    /// <summary>
    /// Return only jobs with this status: `Pending`, `Running`, `Succeeded`, `Partial`,
    /// `Failed`, `Interrupted`, or `Skipped` (case-insensitive). When omitted, jobs of every
    /// status are returned.
    /// </summary>
    public string? Status { get; init; }

    /// <summary>
    /// Return only jobs with this trigger: `Manual` or `Scheduled` (case-insensitive). When
    /// omitted, jobs of both triggers are returned.
    /// </summary>
    public string? Trigger { get; init; }
}

internal sealed record SyncJobSummaryResponse
{
    public required Guid Id { get; init; }

    /// <summary>The job status; see the job resource for the values.</summary>
    public required string Status { get; init; }

    /// <summary>
    /// `Manual` for a job created through the API or CLI, `Scheduled` for a job the built-in
    /// schedule created.
    /// </summary>
    public required string Trigger { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    /// <summary>
    /// The result the job reached, the same value as the `status` of the job's results. Absent
    /// while the job waits or runs, and for a skipped job.
    /// </summary>
    public SyncCompletionStatus? Result { get; init; }

    /// <summary>True when the job computes changes without applying them.</summary>
    public required bool Preview { get; init; }

    /// <summary>
    /// One entry for each instance the job selected, in selection order. Unlike the job
    /// resource's `progress`, each entry reports the instance's result rather than where it
    /// stands in the job.
    /// </summary>
    public required IReadOnlyList<SyncJobInstanceResultResponse> InstanceResults { get; init; }
}

internal sealed record SyncJobInstanceResultResponse
{
    /// <summary>The instance's current name.</summary>
    public required string Name { get; init; }

    /// <summary>
    /// The result the instance reached, the same value as its `status` in the job's results.
    /// Absent until the instance finishes, and for good when the job stopped before or during
    /// it.
    /// </summary>
    public SyncCompletionStatus? Result { get; init; }

    /// <summary>
    /// How many outcomes of each severity the instance's results hold. Present exactly when the
    /// job's results include the instance.
    /// </summary>
    public OutcomeCountsResponse? OutcomeCounts { get; init; }
}

internal sealed record ListSyncJobsResponse(IReadOnlyList<SyncJobSummaryResponse> Jobs);

internal sealed class Validator : Validator<ListSyncJobsRequest>
{
    public Validator()
    {
        RuleFor(x => x.Status)
            .Must(IsNullOrName<SyncJobStatus>)
            .WithProblem(
                ProblemCodes.ValueNotAllowed,
                $"Status must be one of: {string.Join(", ", Enum.GetNames<SyncJobStatus>())}",
                new AllowedValuesProblemData(Enum.GetNames<SyncJobStatus>())
            );
        RuleFor(x => x.Trigger)
            .Must(IsNullOrName<SyncJobTrigger>)
            .WithProblem(
                ProblemCodes.ValueNotAllowed,
                $"Trigger must be one of: {string.Join(", ", Enum.GetNames<SyncJobTrigger>())}",
                new AllowedValuesProblemData(Enum.GetNames<SyncJobTrigger>())
            );
    }

    // Enum.TryParse also accepts numbers, including undefined ones; filters take names only.
    private static bool IsNullOrName<T>(string? value)
        where T : struct, Enum =>
        value is null || Enum.GetNames<T>().Contains(value, StringComparer.OrdinalIgnoreCase);
}
