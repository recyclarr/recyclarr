using Recyclarr.Config.Models;
using Recyclarr.ResourceProviders.Domain;

namespace Recyclarr.Pipelines.CustomFormat;

internal record ConfiguredCfEntry(
    string TrashId,
    ICollection<AssignScoresToConfig> AssignScoresTo,
    CfGroupResource? Group,
    CfSource Source = CfSource.FlatConfig,
    CfInclusionReason InclusionReason = CfInclusionReason.None
);
