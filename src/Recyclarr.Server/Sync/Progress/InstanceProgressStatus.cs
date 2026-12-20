namespace Recyclarr.Server.Sync.Progress;

internal enum InstanceProgressStatus
{
    Pending,
    Running,
    Succeeded,
    Partial,
    Failed,
    Interrupted,
    NotRun,
}

internal static class InstanceProgressStatusExtensions
{
    extension(InstanceProgressStatus status)
    {
        // The instance finished with changes applied, so a job that stops early is partial rather
        // than failed.
        public bool IsCompletedWork =>
            status is InstanceProgressStatus.Succeeded or InstanceProgressStatus.Partial;
    }
}
