using FluentValidation;
using Recyclarr.Config.Models;
using Recyclarr.Server.Api;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Instances;

/// <summary>
/// Turns stored API instances into instance definitions for <see cref="InstancePool"/>, checked by
/// the same domain validator as YAML instances (ADR-041). Every configuration section other than
/// the connection stays unset, which changes nothing on the service during a sync.
/// </summary>
internal sealed class ApiInstanceCandidates(
    IApiInstanceStore store,
    IValidator<IServiceConfiguration> validator
)
{
    public IReadOnlyList<InstanceCandidate> Load() => [.. store.GetAll().Select(ToCandidate)];

    public InstanceCandidate ToCandidate(ApiInstance instance)
    {
        var source = new ApiInstanceSource();
        if (!Uri.TryCreate(instance.BaseUrl, UriKind.Absolute, out var baseUrl))
        {
            return Invalid([
                InstanceError.Of(
                    ProblemCodes.InvalidUrl,
                    "base_url must be an http or https URL",
                    InstanceField.BaseUrl
                ),
            ]);
        }

        ServiceConfiguration config = instance.Service switch
        {
            SupportedServices.Sonarr => new SonarrConfiguration
            {
                InstanceName = instance.Name,
                Source = source,
                BaseUrl = baseUrl,
                ApiKey = instance.ApiKey,
                Enabled = instance.Enabled,
            },
            SupportedServices.Radarr => new RadarrConfiguration
            {
                InstanceName = instance.Name,
                Source = source,
                BaseUrl = baseUrl,
                ApiKey = instance.ApiKey,
                Enabled = instance.Enabled,
            },
            _ => throw new ArgumentOutOfRangeException(nameof(instance), instance.Service, null),
        };

        var result = validator.Validate(config);
        return result.IsValid
            ? new InstanceCandidate(
                instance.Name,
                instance.Service,
                source,
                instance.BaseUrl,
                config.Enabled,
                config,
                []
            )
            : Invalid(result.Errors.Select(InstanceError.From));

        InstanceCandidate Invalid(IEnumerable<InstanceError> errors) =>
            new(
                instance.Name,
                instance.Service,
                source,
                instance.BaseUrl,
                instance.Enabled,
                null,
                [.. errors]
            );
    }
}
