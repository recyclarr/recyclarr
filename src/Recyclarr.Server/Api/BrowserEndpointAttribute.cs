namespace Recyclarr.Server.Api;

/// <summary>
/// Marks an endpoint that a browser opens directly, at an address an operator may register
/// elsewhere, such as an identity provider's redirect. It is served outside <c>/api</c> with no
/// API version and is left out of the OpenAPI document, so an API version change never moves it
/// (ADR-011).
/// </summary>
[AttributeUsage(AttributeTargets.Class, Inherited = false)]
internal sealed class BrowserEndpointAttribute : Attribute
{
    public static bool IsOn(Type endpointType) =>
        IsDefined(endpointType, typeof(BrowserEndpointAttribute), inherit: false);
}
