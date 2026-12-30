using Recyclarr.Pipelines.Plan;
using Recyclarr.Sync;

namespace Recyclarr.Pipelines.Effective;

/// <summary>Why syncs skip something the configuration asks for.</summary>
public enum ConfigurationSkipReason
{
    QualityProfileNotInGuide,
    QualityProfileDuplicateName,
    ProfileSizesNotSupported,
    ProfileSizesNotInGuide,
    ProfileSizesAmbiguous,
    QualitySizesNotInGuide,
    MinimumGreaterThanPreferred,
    UnlimitedPreferredGreaterThanMaximum,
    PreferredGreaterThanMaximum,
    CustomFormatNotInGuide,
    CustomFormatDuplicateName,
    NamingFormatNotInGuide,
}

internal static class ConfigurationSkipReasonMapping
{
    extension(SyncOutcome outcome)
    {
        /// <summary>
        /// The reason an outcome of resolving configuration gives. Outcomes that skip nothing have
        /// none, so passing one is a programming error.
        /// </summary>
        public ConfigurationSkipReason ToSkipReason() =>
            outcome switch
            {
                InvalidQualityProfileTrashIdOutcome =>
                    ConfigurationSkipReason.QualityProfileNotInGuide,
                DuplicateQualityProfileNameOutcome =>
                    ConfigurationSkipReason.QualityProfileDuplicateName,
                ProfileQualityDefinitionIgnoredOutcome =>
                    ConfigurationSkipReason.ProfileSizesNotSupported,
                GuideQualityDefinitionNotFoundOutcome =>
                    ConfigurationSkipReason.ProfileSizesNotInGuide,
                AmbiguousGuideQualityDefinitionOutcome =>
                    ConfigurationSkipReason.ProfileSizesAmbiguous,
                MinGreaterThanPreferredOutcome =>
                    ConfigurationSkipReason.MinimumGreaterThanPreferred,
                UnlimitedPreferredGreaterThanMaxOutcome =>
                    ConfigurationSkipReason.UnlimitedPreferredGreaterThanMaximum,
                PreferredGreaterThanMaxOutcome =>
                    ConfigurationSkipReason.PreferredGreaterThanMaximum,
                InvalidCustomFormatTrashIdOutcome => ConfigurationSkipReason.CustomFormatNotInGuide,
                DuplicateCustomFormatNameOutcome =>
                    ConfigurationSkipReason.CustomFormatDuplicateName,
                _ => throw new ArgumentOutOfRangeException(nameof(outcome), outcome, null),
            };
    }
}
