using Recyclarr.Config.Models;
using Recyclarr.Pipelines.CustomFormat;
using Recyclarr.Pipelines.Plan;
using Recyclarr.Pipelines.Plan.Components;
using Recyclarr.ResourceProviders.Domain;

namespace Recyclarr.Pipelines.Effective;

/// <summary>
/// Describes the custom formats and groups the way <see cref="CustomFormatResolver"/> resolves
/// them, for the profiles it is given.
/// </summary>
internal class EffectiveCustomFormatReader(CustomFormatResolver resolver)
{
    public EffectiveCustomFormatSet Read(IReadOnlyList<ResolvedQualityProfile> profiles)
    {
        // Syncs still score custom formats under the name of a skipped profile, but without its
        // score set.
        var configs = profiles
            .Where(x => x.Skip is null)
            .Select(x => x.Profile)
            .OfType<PlannedQualityProfile>()
            .ToDictionary(x => x.Name, x => x.Config, StringComparer.InvariantCultureIgnoreCase);

        // A reference to a profile that neither configuration nor guide has resolves to no name.
        var uses = resolver
            .Resolve(_ => { })
            .Select(format =>
                (
                    Format: format,
                    Assignments: format
                        .Assignments.Where(x => !string.IsNullOrEmpty(x.Used.Name))
                        .ToList()
                )
            )
            .ToList();

        // Names that differ only in letter case mean one profile. It has the name its own entry
        // gives it, or else the first one that syncs meet, which skipped custom formats never are.
        var names = profiles
            .Select(x => x.Profile?.Name)
            .OfType<string>()
            .Concat(
                uses.OrderBy(x => x.Format.Skip is not null)
                    .SelectMany(x => x.Assignments)
                    .Select(x => x.Used.Name)
            )
            .Distinct(StringComparer.InvariantCultureIgnoreCase)
            .ToDictionary(x => x, StringComparer.InvariantCultureIgnoreCase);

        return new EffectiveCustomFormatSet(
            [
                .. uses.Select(x => new EffectiveCustomFormat
                {
                    TrashId = x.Format.TrashId,
                    Name = x.Format.Resource?.Name,
                    SkipReason = x.Format.Skip?.ToSkipReason(),
                    UsedBy =
                    [
                        .. x.Assignments.Select(y =>
                            UseOf(
                                x.Format,
                                y,
                                names[y.Used.Name],
                                configs.GetValueOrDefault(y.Used.Name) ?? new QualityProfileConfig()
                            )
                        ),
                    ],
                }),
            ],
            uses.SelectMany(x => x.Assignments)
                .GroupBy(x => x.Used.Name, StringComparer.InvariantCultureIgnoreCase)
                .ToDictionary(
                    x => x.Key,
                    x => GroupsIn(x.SelectMany(y => y.Entries)),
                    StringComparer.InvariantCultureIgnoreCase
                )
        );
    }

    private static IReadOnlyList<EffectiveCustomFormatGroup> GroupsIn(
        IEnumerable<ConfiguredCfEntry> entries
    ) =>
        [
            .. entries
                .Select(x => (x.TrashId, x.Group))
                .GroupBy(x => x.Group?.TrashId, StringComparer.OrdinalIgnoreCase)
                .Select(x =>
                    (
                        x.First().Group,
                        Included: x.Select(y => y.TrashId)
                            .ToHashSet(StringComparer.OrdinalIgnoreCase)
                    )
                )
                .SelectMany(x => x.Group is { } group ? new[] { Describe(group, x.Included) } : []),
        ];

    private static EffectiveCustomFormatGroup Describe(
        CfGroupResource group,
        HashSet<string> included
    ) =>
        new(
            group.TrashId,
            group.Name,
            [
                .. group.CustomFormats.Select(x => new EffectiveGroupMember(
                    x.TrashId,
                    x.Name,
                    Required: x.Required,
                    OnByDefault: x.Default,
                    Included: included.Contains(x.TrashId)
                )),
            ]
        );

    private static CustomFormatUse UseOf(
        ResolvedCustomFormat format,
        ProfileAssignment assignment,
        string profileName,
        QualityProfileConfig config
    ) =>
        new(
            profileName,
            format.Resource is { } used
                ? CustomFormatScore.Resolve(assignment.Used, config, used)
                : assignment.Used.Score,
            format.Resource is { } guide ? CustomFormatScore.FromGuide(config, guide) : null,
            [.. assignment.Entries.Select(SourceOf).Distinct()]
        );

    private static CustomFormatUseSource SourceOf(ConfiguredCfEntry entry) =>
        entry switch
        {
            { Group: { } group } => new GroupSource(group.TrashId, group.Name),
            { Source: CfSource.ProfileFormatItems } => new GuideProfileSource(),
            _ => new IndividualSource(),
        };
}

/// <summary>
/// The custom formats of an instance. <see cref="Groups"/> holds the groups each profile uses, by
/// profile name ignoring case; a profile that uses none is not in it.
/// </summary>
internal sealed record EffectiveCustomFormatSet(
    IReadOnlyList<EffectiveCustomFormat> Formats,
    IReadOnlyDictionary<string, IReadOnlyList<EffectiveCustomFormatGroup>> Groups
);
