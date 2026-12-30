using Recyclarr.Pipelines.Effective;
using Recyclarr.Server.Sync.Results;

namespace Recyclarr.Server.Features.Instances.Configuration;

internal static class SkipReasonCodes
{
    extension(ConfigurationSkipReason reason)
    {
        /// <summary>The code sync results use when a sync skips something for this reason.</summary>
        public string ToOutcomeCode() =>
            reason switch
            {
                ConfigurationSkipReason.QualityProfileNotInGuide => OutcomeCodes
                    .QualityProfileReferenceMismatch
                    .Value,
                ConfigurationSkipReason.QualityProfileDuplicateName => OutcomeCodes
                    .QualityProfileDuplicateName
                    .Value,
                ConfigurationSkipReason.ProfileSizesNotSupported => OutcomeCodes
                    .QualityProfileQualityDefinitionIgnored
                    .Value,
                ConfigurationSkipReason.ProfileSizesNotInGuide => OutcomeCodes
                    .QualitySizeGuideReferenceMismatch
                    .Value,
                ConfigurationSkipReason.ProfileSizesAmbiguous => OutcomeCodes
                    .QualitySizeAmbiguousGuideReference
                    .Value,
                ConfigurationSkipReason.QualitySizesNotInGuide => OutcomeCodes
                    .QualitySizeDefinitionReferenceMismatch
                    .Value,
                ConfigurationSkipReason.MinimumGreaterThanPreferred => OutcomeCodes
                    .QualitySizeMinimumGreaterThanPreferred
                    .Value,
                ConfigurationSkipReason.UnlimitedPreferredGreaterThanMaximum => OutcomeCodes
                    .QualitySizeUnlimitedPreferredGreaterThanMaximum
                    .Value,
                ConfigurationSkipReason.PreferredGreaterThanMaximum => OutcomeCodes
                    .QualitySizePreferredGreaterThanMaximum
                    .Value,
                ConfigurationSkipReason.CustomFormatNotInGuide => OutcomeCodes
                    .CustomFormatReferenceMismatch
                    .Value,
                ConfigurationSkipReason.CustomFormatDuplicateName => OutcomeCodes
                    .CustomFormatDuplicateName
                    .Value,
                ConfigurationSkipReason.NamingFormatNotInGuide => OutcomeCodes
                    .MediaNamingReferenceMismatch
                    .Value,
                _ => throw new ArgumentOutOfRangeException(nameof(reason), reason, null),
            };
    }
}
