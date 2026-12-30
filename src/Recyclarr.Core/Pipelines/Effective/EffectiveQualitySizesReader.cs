using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Recyclarr.Config.Models;
using Recyclarr.Pipelines.Plan.Components;

namespace Recyclarr.Pipelines.Effective;

/// <summary>
/// Reads the values behind the quality sizes a configuration uses, and gives each set its ID.
/// </summary>
internal class EffectiveQualitySizesReader(QualitySizeResolver resolver)
{
    public QualitySizesReference Reference(QualityDefinitionConfig definition)
    {
        var guide = resolver.ResolveAll(definition, _ => { }).Guide;
        return new QualitySizesReference(IdOf(definition, guide?.TrashId), definition.Type);
    }

    public EffectiveQualitySizes Read(QualityDefinitionConfig definition)
    {
        var resolved = resolver.ResolveAll(definition, _ => { });
        return new EffectiveQualitySizes
        {
            Id = IdOf(definition, resolved.Guide?.TrashId),
            Name = definition.Type,
            PreferredRatio = resolved.PreferredRatio,
            SkipReason = resolved.Guide is null
                ? ConfigurationSkipReason.QualitySizesNotInGuide
                : null,
            Qualities =
            [
                .. resolved.Qualities.Select(x => new EffectiveQualitySize(
                    x.Planned.Quality,
                    Min: new EffectiveSetting<decimal?>(x.Planned.Min, x.Guide.Min),
                    Preferred: new EffectiveSetting<decimal?>(
                        x.Planned.Preferred,
                        x.Guide.Preferred
                    ),
                    Max: new EffectiveSetting<decimal?>(x.Planned.Max, x.Guide.Max),
                    x.Problem?.ToSkipReason()
                )),
            ],
        };
    }

    // Unchanged guide sizes keep the guide's ID. Changed ones share the guide's name, so their ID
    // comes from everything the configuration sets: equal settings get equal IDs, and an ID lasts
    // as long as the settings do.
    private static string IdOf(QualityDefinitionConfig definition, string? guideTrashId)
    {
        var changed = definition.PreferredRatio is not null || definition.Qualities.Count > 0;
        if (!changed && !string.IsNullOrEmpty(guideTrashId))
        {
            return guideTrashId;
        }

        var parts = definition
            .Qualities.SelectMany(x =>
                new[] { x.Name, TextOf(x.Min), TextOf(x.Preferred), TextOf(x.Max) }
            )
            .Prepend(definition.PreferredRatio?.ToString(CultureInfo.InvariantCulture) ?? "")
            .Prepend(definition.Type);
        var text = string.Join('\n', parts).ToUpperInvariant();
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..32];
    }

    private static string TextOf(QualitySizeValue? value) =>
        value switch
        {
            null => "",
            QualitySizeValue.Numeric x => x.Value.ToString(CultureInfo.InvariantCulture),
            _ => "unlimited",
        };
}
