using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Sync.Progress;
using Riok.Mapperly.Abstractions;

namespace Recyclarr.Server.Persistence;

// Strict on purpose: an unmapped member on either side fails the build, so a field added to the
// job or its stored row cannot silently drop out of storage.
[Mapper]
internal static partial class SyncJobRecordMapper
{
    [MapPropertyFromSource(nameof(SyncJob.Request), Use = nameof(ToRequest))]
    [MapProperty(nameof(SyncJobRecord.SkippedByJobId), nameof(SyncJob.SkippedBy))]
    [MapperIgnoreSource(nameof(SyncJobRecord.Service))]
    [MapperIgnoreSource(nameof(SyncJobRecord.RequestedInstances))]
    [MapperIgnoreSource(nameof(SyncJobRecord.Preview))]
    public static partial SyncJob ToJob(SyncJobRecord record);

    // Rows link to instances by ID (ADR-042); instanceIds holds the ID of every name the job uses.
    public static SyncJobRecord ToRecord(SyncJob job, IReadOnlyDictionary<string, int> instanceIds)
    {
        var record = ToRecord(job);
        record.RequestedInstances =
        [
            .. job.Request.Instances.Select(
                (name, ordinal) =>
                    new SyncJobRequestedInstanceRecord
                    {
                        Ordinal = ordinal,
                        InstanceId = instanceIds[name],
                    }
            ),
        ];
        foreach (var (row, snapshot) in record.Progress.Zip(job.Progress.Instances))
        {
            row.InstanceId = instanceIds[snapshot.Name];
        }

        return record;
    }

    [MapProperty(nameof(SyncJob.SkippedBy), nameof(SyncJobRecord.SkippedByJobId))]
    [MapNestedProperties(nameof(SyncJob.Request))]
    [MapperIgnoreTarget(nameof(SyncJobRecord.RequestedInstances))]
    private static partial SyncJobRecord ToRecord(SyncJob job);

    // Writes the mutable job state back; identity and the accepted request never change.
    public static void Apply(SyncJob job, SyncJobRecord record)
    {
        ApplyState(job, record);
        var rows = record.Progress.OrderBy(x => x.Ordinal);
        foreach (var (row, snapshot) in rows.Zip(job.Progress.Instances))
        {
            ApplyInstance(snapshot, row);
        }
    }

    // Update mappings check only the source: every job member must be written back or ignored,
    // while row-only members are covered by ToRecord. Unchanged values rewritten here (Trigger,
    // CreatedAt) are no-ops for change tracking.
    [MapperRequiredMapping(RequiredMappingStrategy.Source)]
    [MapperIgnoreSource(nameof(SyncJob.Id))]
    [MapperIgnoreSource(nameof(SyncJob.Request))]
    [MapperIgnoreSource(nameof(SyncJob.SkippedBy))]
    [MapperIgnoreSource(nameof(SyncJob.TraceParent))]
    [MapperIgnoreSource(nameof(SyncJob.Progress))]
    private static partial void ApplyState(SyncJob job, [MappingTarget] SyncJobRecord record);

    [MapperRequiredMapping(RequiredMappingStrategy.Source)]
    [MapProperty(nameof(InstanceSnapshot.Result), nameof(SyncJobInstanceRecord.ResultJson))]
    [MapPropertyFromSource(nameof(SyncJobInstanceRecord.ErrorCount), Use = nameof(ErrorCountOf))]
    [MapPropertyFromSource(
        nameof(SyncJobInstanceRecord.WarningCount),
        Use = nameof(WarningCountOf)
    )]
    [MapPropertyFromSource(nameof(SyncJobInstanceRecord.InfoCount), Use = nameof(InfoCountOf))]
    [MapperIgnoreSource(nameof(InstanceSnapshot.Name))]
    private static partial void ApplyInstance(
        InstanceSnapshot snapshot,
        [MappingTarget] SyncJobInstanceRecord row
    );

    // Names come from the linked instance rows, so a renamed instance shows its current name.
    private static ServerSyncSettings ToRequest(SyncJobRecord record) =>
        new(
            record.Service,
            [.. record.RequestedInstances.OrderBy(x => x.Ordinal).Select(x => NameOf(x.Instance))],
            record.Preview
        );

    private static ProgressSnapshot ToProgress(List<SyncJobInstanceRecord> rows) =>
        ProgressSnapshot.Restore(rows.OrderBy(x => x.Ordinal).Select(ToSnapshot));

    // The stored result keeps the name the instance had when it finished; the current name
    // replaces it.
    private static InstanceSnapshot ToSnapshot(SyncJobInstanceRecord row)
    {
        var name = NameOf(row.Instance);
        var result = row.ResultJson is { } json ? ToResult(json) with { Name = name } : null;
        return new InstanceSnapshot(name, row.Status, result, row.ServiceVersion);
    }

    // Instance rows are auto-included with every job row.
    private static string NameOf(InstanceRecord? instance) =>
        instance?.Name
        ?? throw new InvalidOperationException("Sync job row was read without its instance");

    // The foreign keys are set from the Progress navigation and by ToRecord's instance IDs.
    private static List<SyncJobInstanceRecord> ToRows(ProgressSnapshot progress) =>
        progress.Instances.Select((snapshot, ordinal) => ToRow(snapshot, ordinal)).ToList();

    [MapProperty(nameof(InstanceSnapshot.Result), nameof(SyncJobInstanceRecord.ResultJson))]
    [MapPropertyFromSource(nameof(SyncJobInstanceRecord.ErrorCount), Use = nameof(ErrorCountOf))]
    [MapPropertyFromSource(
        nameof(SyncJobInstanceRecord.WarningCount),
        Use = nameof(WarningCountOf)
    )]
    [MapPropertyFromSource(nameof(SyncJobInstanceRecord.InfoCount), Use = nameof(InfoCountOf))]
    [MapperIgnoreSource(nameof(InstanceSnapshot.Name))]
    [MapperIgnoreTarget(nameof(SyncJobInstanceRecord.JobId))]
    [MapperIgnoreTarget(nameof(SyncJobInstanceRecord.Job))]
    [MapperIgnoreTarget(nameof(SyncJobInstanceRecord.InstanceId))]
    [MapperIgnoreTarget(nameof(SyncJobInstanceRecord.Instance))]
    private static partial SyncJobInstanceRecord ToRow(InstanceSnapshot snapshot, int ordinal);

    private static JobId ToJobId(Guid id) => new() { Value = id };

    private static Guid ToGuid(JobId id) => id.Value;

    private static string ToResultJson(SyncInstanceResultsResponse result) =>
        StoredInstanceResult.Serialize(result);

    private static SyncInstanceResultsResponse ToResult(string json) =>
        StoredInstanceResult.Deserialize(json);

    private static int? ErrorCountOf(InstanceSnapshot snapshot) => CountsOf(snapshot)?.Error;

    private static int? WarningCountOf(InstanceSnapshot snapshot) => CountsOf(snapshot)?.Warning;

    private static int? InfoCountOf(InstanceSnapshot snapshot) => CountsOf(snapshot)?.Info;

    private static OutcomeCountsResponse? CountsOf(InstanceSnapshot snapshot) =>
        snapshot.Result is { } result ? OutcomeCountsResponse.Of(result) : null;
}
