using FluentValidation;

namespace Recyclarr.Config.Models;

/// <summary>
/// Checks every instance needs whatever its source (ADR-041): the connection settings. Checks of
/// other configuration sections still run on the YAML form, because only YAML can set them today.
/// </summary>
public sealed class ServiceConfigurationValidator : AbstractValidator<IServiceConfiguration>
{
    public ServiceConfigurationValidator()
    {
        RuleFor(x => x.BaseUrl)
            .Cascade(CascadeMode.Stop)
            .Must(x => x != ServiceConfiguration.UnsetBaseUrl)
            .WithMessage("base_url must be set")
            .Must(x => x.Scheme == Uri.UriSchemeHttp || x.Scheme == Uri.UriSchemeHttps)
            .WithMessage("base_url must be an http or https URL");

        RuleFor(x => x.ApiKey).NotEmpty().WithMessage("api_key must be set");
    }
}
