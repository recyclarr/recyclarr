using FluentValidation.Results;
using Recyclarr.Server.Features.Instances.List;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Features.Instances;

/// <summary>Responses shared by the instance write endpoints.</summary>
internal static class InstanceWriteResponses
{
    // Problem Details list these errors under their field's wire name, or "" when they have none;
    // the caller sends them with its status code.
    public static void AddErrors(
        List<ValidationFailure> failures,
        IEnumerable<InstanceError> errors
    ) =>
        failures.AddRange(
            errors.Select(x => new ValidationFailure(x.FieldName ?? string.Empty, x.Message))
        );

    // The instance as published after a write; the write published it, so it exists.
    public static InstanceResponse Current(
        ResourceCoordinator resources,
        ISyncJobStore jobs,
        ConfigFileNames fileNames,
        string name
    )
    {
        var state = resources.Current.Configuration.Find(name)
            ?? throw new InvalidOperationException($"Written instance {name} is not published");
        return InstanceResponse.From(
            state,
            jobs.SyncStates().GetValueOrDefault(state.Name),
            fileNames
        );
    }
}
