import { useAuthDeleteSession } from "@/api/generated/recyclarr"
import { isUnauthorized, useBrowserSession } from "@/api/session"
import { AppFrame } from "@/components/app-frame"
import { NAV } from "@/navigation"
import { InstancesPage } from "@/pages/instances-page"
import { CheckingSignIn, SignInPage } from "@/pages/sign-in-page"

/**
 * The app root. A browser without a valid session sees the sign-in page in place of the app, so
 * the URL stays and the user returns to the same page after signing in.
 */
export function App() {
  const { session, signedIn, signedOut } = useBrowserSession()
  const signOut = useAuthDeleteSession({
    mutation: { onSuccess: () => signedOut() },
  })

  if (!session) {
    return <CheckingSignIn />
  }

  if (session.status === "signed-out") {
    return (
      <SignInPage
        sessionEnded={session.ended}
        onSignedIn={(newSession) => {
          signOut.reset()
          signedIn(newSession)
        }}
      />
    )
  }

  return (
    <AppFrame
      nav={NAV}
      currentHref="#instances"
      user={{
        username: session.username,
        onSignOut: () => signOut.mutate(),
        signingOut: signOut.isPending,
        // A 401 means the session had already ended; that shows the sign-in page instead
        signOutFailed: signOut.isError && !isUnauthorized(signOut.error),
        onDismissSignOutFailure: signOut.reset,
      }}
    >
      <InstancesPage />
    </AppFrame>
  )
}

export default App
