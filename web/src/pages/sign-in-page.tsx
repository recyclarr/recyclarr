import { zodResolver } from "@hookform/resolvers/zod"
import { CircleAlert, Info, LoaderCircle, RefreshCw } from "lucide-react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { ApiError } from "@/api/fetch"
import {
  useAuthCreateSession,
  useAuthGetSignInOptions,
  type SessionResponse,
} from "@/api/generated/recyclarr"
import logo from "@/assets/recyclarr.png"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SecretInput } from "@/components/ui/secret-input"
import { Skeleton } from "@/components/ui/skeleton"

const SETUP_DOCS = "https://recyclarr.dev/reference/env-vars/#sign-in"

const credentialsSchema = z.object({
  username: z.string().min(1, "Enter your username"),
  password: z.string().min(1, "Enter your password"),
})

type Credentials = z.infer<typeof credentialsSchema>

function Frame(props: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 px-4 py-6">
      <span className="flex items-center gap-2 font-heading text-lg font-semibold">
        <img src={logo} alt="" className="size-7" />
        Recyclarr
      </span>
      <Card className="w-full max-w-sm">{props.children}</Card>
    </main>
  )
}

function LoadingCard() {
  return (
    <CardContent
      className="flex flex-col gap-4"
      role="status"
      aria-busy="true"
      aria-label="Loading sign-in"
    >
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="ml-auto h-9 w-20" />
    </CardContent>
  )
}

function LoadFailedCard(props: { onRetry: () => void; retrying: boolean }) {
  return (
    <CardContent>
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>Cannot load sign-in</AlertTitle>
        <AlertDescription>
          <p>
            Cannot reach the Recyclarr server. Check that it runs, then try
            again.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={props.retrying}
            onClick={props.onRetry}
          >
            {props.retrying ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <RefreshCw />
            )}
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    </CardContent>
  )
}

function NotConfiguredCard() {
  return (
    <CardHeader>
      <CardTitle>
        <h1>Sign-in is not set up</h1>
      </CardTitle>
      <CardDescription>
        Set <code>RECYCLARR_AUTH_USERNAME</code> and{" "}
        <code>RECYCLARR_AUTH_PASSWORD</code> on the server, then restart it.{" "}
        <a
          href={SETUP_DOCS}
          className="underline underline-offset-3 hover:text-foreground"
        >
          How to set up sign-in
        </a>
      </CardDescription>
    </CardHeader>
  )
}

/** The reason a sign-in attempt failed, in words the user can act on. */
function failureMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return {
      title: "Cannot reach the Recyclarr server",
      detail: "Check that the server runs, then try again.",
    }
  }

  switch (error.status) {
    case 401:
      return {
        title: "The username or password is wrong",
        detail: "Check both, then sign in again.",
      }
    case 429:
      return {
        title: "Too many failed sign-ins",
        detail: "Wait a minute, then try again.",
      }
    default:
      return {
        title: "Sign-in failed",
        detail:
          error.problem?.detail ?? "The server refused the sign-in. Try again.",
      }
  }
}

function SignInForm(props: {
  sessionEnded?: boolean
  onSignedIn: (session: SessionResponse) => void
}) {
  const signIn = useAuthCreateSession({
    mutation: { onSuccess: (session) => props.onSignedIn(session) },
  })
  const form = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { username: "", password: "" },
  })
  const { errors } = form.formState
  const failure = signIn.isError ? failureMessage(signIn.error) : undefined

  const submit = form.handleSubmit((credentials) =>
    signIn.mutate({ data: credentials })
  )

  return (
    <>
      <CardHeader>
        <CardTitle>
          <h1>Sign in</h1>
        </CardTitle>
        <CardDescription>Sign in to manage Recyclarr.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          {failure ? (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>{failure.title}</AlertTitle>
              <AlertDescription>{failure.detail}</AlertDescription>
            </Alert>
          ) : (
            props.sessionEnded && (
              <Alert>
                <Info />
                <AlertTitle>Your session ended</AlertTitle>
                <AlertDescription>Sign in again to continue.</AlertDescription>
              </Alert>
            )
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="sign-in-username">Username</Label>
            <Input
              id="sign-in-username"
              autoComplete="username"
              aria-invalid={errors.username ? true : undefined}
              aria-describedby={
                errors.username ? "sign-in-username-error" : undefined
              }
              {...form.register("username")}
            />
            {errors.username && (
              <p
                id="sign-in-username-error"
                className="text-sm text-destructive"
              >
                {errors.username.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="sign-in-password">Password</Label>
            <SecretInput
              id="sign-in-password"
              secretName="password"
              autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={
                errors.password ? "sign-in-password-error" : undefined
              }
              {...form.register("password")}
            />
            {errors.password && (
              <p
                id="sign-in-password-error"
                className="text-sm text-destructive"
              >
                {errors.password.message}
              </p>
            )}
          </div>

          <Button
            type="submit"
            className="self-end"
            disabled={signIn.isPending}
          >
            {signIn.isPending && <LoaderCircle className="animate-spin" />}
            Sign in
          </Button>
        </form>
      </CardContent>
    </>
  )
}

/**
 * The page a browser sees before it signs in. It asks the server which sign-in methods are on and
 * shows what that list names: the username and password form for `local`, or setup help when the
 * list is empty. It is the only page outside `AppFrame`, because there is no navigation before
 * sign-in. `sessionEnded` adds a notice for a user whose session ended while they used the app.
 * The page does not record the new session; `onSignedIn` hands it to the app, which does.
 */
export function SignInPage(props: {
  sessionEnded?: boolean
  onSignedIn: (session: SessionResponse) => void
}) {
  const options = useAuthGetSignInOptions()

  let content
  if (options.isPending) {
    content = <LoadingCard />
  } else if (options.isError) {
    content = (
      <LoadFailedCard
        onRetry={() => void options.refetch()}
        retrying={options.isFetching}
      />
    )
  } else if (options.data.methods.includes("local")) {
    content = (
      <SignInForm
        sessionEnded={props.sessionEnded}
        onSignedIn={props.onSignedIn}
      />
    )
  } else {
    content = <NotConfiguredCard />
  }

  return <Frame>{content}</Frame>
}

/** The sign-in page's placeholder, shown while the app checks whether the browser is signed in. */
export function CheckingSignIn() {
  return (
    <Frame>
      <LoadingCard />
    </Frame>
  )
}
