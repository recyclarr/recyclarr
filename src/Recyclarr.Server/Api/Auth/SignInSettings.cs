using System.Globalization;
using System.Text;
using Recyclarr.Platform;
using Recyclarr.Server.Api.Auth.Oidc;
using Recyclarr.Server.Hosting;

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// The single user that signs in to the web UI with a username and password (ADR-040).
/// </summary>
internal sealed record LocalUser(string Username, string Password)
{
    // The separator keeps "ab" + "c" and "a" + "bc" apart; a username cannot contain NUL.
    public string IdentityInput => $"{Username}\0{Password}";

    // Replaces the generated member list, which would print the password wherever the user
    // reaches a log or exception message.
    private bool PrintMembers(StringBuilder builder)
    {
        builder.Append(CultureInfo.InvariantCulture, $"Username = {Username}");
        return true;
    }
}

/// <summary>
/// Browser sign-in settings from the <c>RECYCLARR_AUTH_</c> environment variables (ADR-040): which
/// sign-in modes are on, and how long an unused session lives.
/// </summary>
/// <remarks>
/// Read once, when the server starts; changing a value needs a restart. Resolving this type fails
/// startup when a setting is invalid, so the server never runs with a half-configured sign-in. An
/// ephemeral server offers no sign-in and ignores the variables, because no browser can reach it.
/// No-auth mode excludes every other mode.
/// </remarks>
internal sealed class SignInSettings
{
    public const string DisabledVariable = "RECYCLARR_AUTH_DISABLED";
    public const string UsernameVariable = "RECYCLARR_AUTH_USERNAME";
    public const string PasswordVariable = "RECYCLARR_AUTH_PASSWORD";
    public const string SessionDaysVariable = "RECYCLARR_AUTH_SESSION_DAYS";
    public const string LocalMethod = "local";
    public const string OidcMethod = "oidc";
    public const string NoAuthMethod = "none";
    public const int MinimumPasswordLength = 12;

    // Fixed so the sign-in endpoint can refuse longer input without revealing the configured
    // lengths. Raise them if users need more.
    public const int MaximumUsernameLength = 64;
    public const int MaximumPasswordLength = 128;
    public const int DefaultSessionDays = 30;

    public SignInSettings(EnvironmentSecrets secrets, IConfiguration configuration, ServerMode mode)
    {
        if (mode == ServerMode.Ephemeral)
        {
            SessionLifetime = TimeSpan.FromDays(DefaultSessionDays);
            return;
        }

        try
        {
            NoAuth = ResolveNoAuth(configuration);
            LocalUser = ResolveLocalUser(secrets);
            Oidc = OidcSettings.Resolve(secrets, configuration);
            SessionLifetime = ResolveSessionLifetime(configuration);
        }
        catch (EnvironmentException e)
        {
            throw new FatalException(e.Message);
        }

        if (NoAuth && LocalUser is not null)
        {
            throw new FatalException(
                $"{DisabledVariable} turns sign-in off, so it cannot be combined with "
                    + $"{UsernameVariable} and {PasswordVariable}; set only one of them"
            );
        }

        if (NoAuth && Oidc is not null)
        {
            throw new FatalException(
                $"{DisabledVariable} turns sign-in off, so it cannot be combined with the "
                    + $"{OidcSettings.VariablePrefix} variables; set only one of them"
            );
        }

        if (LocalUser is not null && Oidc is { AutoRedirect: true })
        {
            throw new FatalException(
                $"{OidcSettings.AutoRedirectVariable} skips the sign-in page, so it cannot be "
                    + $"combined with {UsernameVariable} and {PasswordVariable}; remove one of them"
            );
        }
    }

    /// <summary>
    /// No-auth mode: neither the web UI nor the API asks for credentials.
    /// </summary>
    public bool NoAuth { get; }

    /// <summary>
    /// Null when local sign-in is off.
    /// </summary>
    public LocalUser? LocalUser { get; }

    /// <summary>
    /// Null when OIDC sign-in is off.
    /// </summary>
    public OidcSettings? Oidc { get; }

    /// <summary>
    /// How long a session may go unused before it ends.
    /// </summary>
    public TimeSpan SessionLifetime { get; }

    /// <summary>
    /// The sign-in modes that are on; empty when no browser can sign in.
    /// </summary>
    public IReadOnlyList<string> Methods =>
        NoAuth
            ? [NoAuthMethod]
            :
            [
                .. LocalUser is null ? [] : new[] { LocalMethod },
                .. Oidc is null ? [] : new[] { OidcMethod },
            ];

    /// <summary>
    /// Whether the sign-in page goes straight to the identity provider. Startup allows it only when
    /// OIDC is the only sign-in mode.
    /// </summary>
    public bool AutoRedirect => Oidc is { AutoRedirect: true };

    /// <summary>
    /// Each session-creating sign-in mode with the identity it currently signs users in as.
    /// </summary>
    public IReadOnlyList<SignInIdentity> Identities =>
        [
            new(SignInMode.Local, LocalUser?.IdentityInput),
            new(SignInMode.Oidc, Oidc?.IdentityInput),
        ];

    private static bool ResolveNoAuth(IConfiguration configuration)
    {
        var value = configuration[DisabledVariable];
        if (string.IsNullOrEmpty(value))
        {
            return false;
        }

        if (!bool.TryParse(value, out var disabled))
        {
            throw new EnvironmentException(
                $"{DisabledVariable} must be true or false (got '{value}')"
            );
        }

        return disabled;
    }

    private static LocalUser? ResolveLocalUser(EnvironmentSecrets secrets)
    {
        var username = secrets.Locate(UsernameVariable, "username");
        var password = secrets.Locate(PasswordVariable, "password");

        if (username is null && password is null)
        {
            return null;
        }

        if (username is null || password is null)
        {
            throw new EnvironmentException(
                $"Set both {UsernameVariable} and {PasswordVariable} to enable local sign-in, or "
                    + "neither to turn it off"
            );
        }

        if (password.Length < MinimumPasswordLength)
        {
            throw new EnvironmentException(
                $"The sign-in password in {PasswordVariable} must be at least "
                    + $"{MinimumPasswordLength} characters"
            );
        }

        if (password.Length > MaximumPasswordLength)
        {
            throw new EnvironmentException(
                $"The sign-in password in {PasswordVariable} must be at most "
                    + $"{MaximumPasswordLength} characters"
            );
        }

        if (username.Length > MaximumUsernameLength)
        {
            throw new EnvironmentException(
                $"The sign-in username in {UsernameVariable} must be at most "
                    + $"{MaximumUsernameLength} characters"
            );
        }

        return new LocalUser(username, password);
    }

    private static TimeSpan ResolveSessionLifetime(IConfiguration configuration)
    {
        var value = configuration[SessionDaysVariable];
        if (string.IsNullOrEmpty(value))
        {
            return TimeSpan.FromDays(DefaultSessionDays);
        }

        if (
            !int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var days)
            || days < 1
            || days > TimeSpan.MaxValue.Days
        )
        {
            throw new EnvironmentException(
                $"{SessionDaysVariable} must be a whole number of days, at least 1 (got '{value}')"
            );
        }

        return TimeSpan.FromDays(days);
    }
}
