using FluentValidation;
using FluentValidation.Results;
using Recyclarr.Common.FluentValidation;
using Recyclarr.Config.Models;
using Recyclarr.Sync;
using Recyclarr.Sync.Results;

namespace Recyclarr.Pipelines.Plan.Components;

internal class CustomFormatPlanner(
    CustomFormatResolver resolver,
    IValidator<CustomFormatGroupConfig> cfGroupValidator,
    IServiceConfiguration config,
    ILogger log
) : IPipelinePlanner<PlannedCustomFormats>
{
    public PlannedCustomFormats Plan(PlanningContext context)
    {
        // Validate explicit CF group config before resolution
        foreach (var groupConfig in config.CustomFormatGroups.Add)
        {
            var validationResult = cfGroupValidator.Validate(groupConfig);
            validationResult.ForwardTo(context.Add, log);
            foreach (var failure in validationResult.Errors)
            {
                context.AddPlanningOutcome(GetPlanningOutcome(failure));
            }
        }

        var resolved = resolver.Resolve(context.Add, context.AddPlanningOutcome);

        // Custom formats skipped for the same reason, a shared name, share one outcome object.
        var skips = resolved
            .Select(x => x.Skip)
            .OfType<SyncOutcome>()
            .Distinct<SyncOutcome>(ReferenceEqualityComparer.Instance);
        foreach (var skip in skips)
        {
            context.Add(skip);
            if (skip is InvalidCustomFormatTrashIdOutcome invalid)
            {
                context.AddPlanningOutcome(
                    new CustomFormatReferenceMismatchPlanningOutcome(invalid.TrashId)
                );
            }
        }

        return new PlannedCustomFormats([
            .. resolved.Where(x => x.Skip is null).Select(PlanOne).OfType<PlannedCustomFormat>(),
        ]);
    }

    private PlannedCustomFormat? PlanOne(ResolvedCustomFormat customFormat)
    {
        if (customFormat.Resource is not { } resource)
        {
            return null;
        }

        foreach (var assignment in customFormat.Assignments.Where(x => x.ExplicitScores.Count > 1))
        {
            log.Information(
                "Custom format {Name} ({TrashId}) has conflicting scores in profile "
                    + "{Profile}: {Scores} (first value wins)",
                resource.Name,
                resource.TrashId,
                assignment.Used.Name,
                assignment.ExplicitScores
            );
        }

        var first = customFormat.Entries[0];
        return new PlannedCustomFormat(resource)
        {
            AssignScoresTo = [.. customFormat.Assignments.Select(x => x.Used)],
            GroupName = first.Group?.Name,
            Source = first.Source,
            InclusionReason = first.InclusionReason,
        };
    }

    private static PlanningOutcome GetPlanningOutcome(ValidationFailure failure)
    {
        return failure.CustomState as PlanningOutcome
            ?? throw new InvalidOperationException(
                $"CF group validation did not produce a planning outcome: {failure.PropertyName}"
            );
    }
}
