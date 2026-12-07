namespace Recyclarr.Server.Features.Auth.GetSignInOptions;

internal sealed record SignInOptionsResponse
{
    /// <summary>
    /// The sign-in methods that are on. `local` is a username and password form. `none` means the
    /// server needs no sign-in: browsers call the API directly, and it is never listed with other
    /// methods. Empty when no browser can sign in; the server then needs sign-in settings. Clients
    /// must ignore values they do not know.
    /// </summary>
    public required IReadOnlyCollection<string> Methods { get; init; }
}
