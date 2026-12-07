namespace Recyclarr.Server.Features.Auth.GetSignInOptions;

internal sealed record SignInOptionsResponse
{
    /// <summary>
    /// The sign-in methods that are on. `local` is a username and password form. `oidc` is single
    /// sign-on through the server's identity provider. `none` means the server needs no sign-in:
    /// browsers call the API directly, and it is never listed with other methods. Empty when no
    /// browser can sign in; the server then needs sign-in settings. Clients must ignore values
    /// they do not know.
    /// </summary>
    public required IReadOnlyCollection<string> Methods { get; init; }

    /// <summary>
    /// When true, the sign-in page should start single sign-on as it opens, without waiting for a
    /// click. Only ever true when `oidc` is the only method. A page that just showed a sign-in
    /// failure or a sign-out should not follow it, or the user could never stop at the page.
    /// </summary>
    public bool AutoRedirect { get; init; }
}
