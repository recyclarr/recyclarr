namespace Recyclarr.Server.Instances;

/// <summary>
/// The result of an API instance write: accepted when <see cref="Errors"/> is empty, otherwise the
/// reasons it was rejected. A rejected write changed nothing.
/// </summary>
internal sealed record ApiInstanceWriteResult(IReadOnlyList<InstanceError> Errors)
{
    public bool Accepted => Errors.Count == 0;
}
