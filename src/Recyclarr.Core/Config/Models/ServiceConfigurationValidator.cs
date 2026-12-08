using FluentValidation;

namespace Recyclarr.Config.Models;

/// <summary>
/// Checks every instance needs whatever its source (ADR-041): the connection settings. Checks of
/// other configuration sections still run on the YAML form, because only YAML can set them today.
/// </summary>
/// <remarks>
/// Each rule's error code is the server's published problem code for that failure (ADR-043), so
/// the server reports it without translating it.
/// </remarks>
public sealed class ServiceConfigurationValidator : AbstractValidator<IServiceConfiguration>
{
    private const string ValueRequired = "valueRequired";
    private const string InvalidUrl = "invalidUrl";

    public ServiceConfigurationValidator()
    {
        RuleFor(x => x.BaseUrl)
            .Cascade(CascadeMode.Stop)
            .Must(x => x != ServiceConfiguration.UnsetBaseUrl)
            .WithErrorCode(ValueRequired)
            .WithMessage("base_url must be set")
            .Must(x => x.Scheme == Uri.UriSchemeHttp || x.Scheme == Uri.UriSchemeHttps)
            .WithErrorCode(InvalidUrl)
            .WithMessage("base_url must be an http or https URL");

        RuleFor(x => x.ApiKey)
            .NotEmpty()
            .WithErrorCode(ValueRequired)
            .WithMessage("api_key must be set");
    }
}
