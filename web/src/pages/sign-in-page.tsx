import { zodResolver } from "@hookform/resolvers/zod"
import { CircleAlert, Info, LoaderCircle, RefreshCw } from "lucide-react"
import { useEffect, useRef } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { ApiError, UnexpectedResponseError } from "@/api/fetch"
import {
  useAuthCreateSession,
  useAuthGetSignInOptions,
  useAuthStartOidcSignIn,
  type SessionResponse,
} from "@/api/generated/recyclarr"
import logo from "@/assets/recyclarr.svg"
import { errorMessage } from "@/lib/instance-display"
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
import { Separator } from "@/components/ui/separator"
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
      <Skeleton className="h-9 w-full" />
    </CardContent>
  )
}

function LoadFailedCard(props: {
  reason: string
  onRetry: () => void
  retrying: boolean
}) {
  return (
    <CardContent>
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>Cannot load sign-in</AlertTitle>
        <AlertDescription>
          <p>{props.reason}</p>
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
        <code>RECYCLARR_AUTH_PASSWORD</code> for a password, or the{" "}
        <code>RECYCLARR_AUTH_OIDC_</code> variables for single sign-on, on the
        server, then restart it.{" "}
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

interface Message {
  title: string
  detail: string
}

const SERVER_UNREACHABLE: Message = {
  title: "Cannot reach the Recyclarr server",
  detail: "Check that the server runs, then try again.",
}

// A reverse proxy's refusal says nothing about the username, password, or identity provider
const proxyAnswered = (error: UnexpectedResponseError): Message => ({
  title: "Cannot sign in",
  detail: errorMessage(error),
})

function refused(error: ApiError): Message {
  return {
    title: "Sign-in failed",
    detail:
      error.problem?.detail ?? "The server refused the sign-in. Try again.",
  }
}

/** Why a username and password sign-in failed, in words the user can act on. */
function passwordFailureMessage(error: unknown): Message {
  if (!(error instanceof ApiError)) return SERVER_UNREACHABLE
  if (error instanceof UnexpectedResponseError) return proxyAnswered(error)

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
      return refused(error)
  }
}

/** Why the server could not send the browser to the identity provider. */
function singleSignOnFailureMessage(error: unknown): Message {
  if (!(error instanceof ApiError)) return SERVER_UNREACHABLE
  if (error instanceof UnexpectedResponseError) return proxyAnswered(error)

  switch (error.status) {
    case 502:
      return {
        title: "Cannot reach the identity provider",
        detail:
          "Check that it runs and that Recyclarr's OIDC issuer points to it, then try again.",
      }
    case 429:
      return {
        title: "Too many sign-ins are in progress",
        detail: "Wait a few minutes, then try again.",
      }
    default:
      return refused(error)
  }
}

/**
 * Why a single sign-on failed after the identity provider sent the browser back, from the reason
 * the server's callback names. The server may add reasons; unknown ones get the general message.
 * The not-allowed message never names the allowed account, so the page does not reveal it.
 */
function callbackErrorMessage(reason: string): Message {
  switch (reason) {
    case "denied":
      return {
        title: "The identity provider did not sign you in",
        detail: "Try again.",
      }
    case "expired":
      return {
        title: "The sign-in expired or started in another browser",
        detail: "Sign in again.",
      }
    case "notAllowed":
      return {
        title: "This account cannot sign in to Recyclarr",
        detail: "Sign in with the account the server allows.",
      }
    default:
      return {
        title: "Recyclarr could not complete the sign-in",
        detail: "Check the server log, then try again.",
      }
  }
}

function FailureAlert(props: { message: Message }) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>{props.message.title}</AlertTitle>
      <AlertDescription>{props.message.detail}</AlertDescription>
    </Alert>
  )
}

/**
 * The sign-in form and buttons for the methods the server has on. The card shows one message at a
 * time: the failure of the last action the user took, else the reason the provider sent the
 * browser back, else the session-ended notice. Starting one action clears the other's failure.
 * Single sign-on keeps its button busy after the server answers, while the browser leaves for the
 * provider. `autoRedirect` starts single sign-on once, as the card opens.
 */
function SignInCard(props: {
  methods: string[]
  autoRedirect: boolean
  sessionEnded?: boolean
  returnTo?: string
  callbackError?: string
  openProvider: (url: string) => void
  onSignedIn: (session: SessionResponse) => void
}) {
  const signIn = useAuthCreateSession({
    mutation: { onSuccess: (session) => props.onSignedIn(session) },
  })
  const singleSignOn = useAuthStartOidcSignIn({
    mutation: {
      onSuccess: (response) => props.openProvider(response.authorizationUrl),
    },
  })
  const local = props.methods.includes("local")
  const oidc = props.methods.includes("oidc")
  const startSingleSignOn = () => {
    signIn.reset()
    singleSignOn.mutate({ data: { returnTo: props.returnTo ?? "" } })
  }

  // A ref, not state: development mode runs effects twice, and each run would start an attempt
  const redirected = useRef(false)
  const { autoRedirect } = props
  useEffect(() => {
    if (!autoRedirect || redirected.current) return
    redirected.current = true
    singleSignOn.mutate({ data: { returnTo: props.returnTo ?? "" } })
  }, [autoRedirect, singleSignOn, props.returnTo])
  const leaving = singleSignOn.isPending || singleSignOn.isSuccess

  let message
  if (signIn.isError) {
    message = <FailureAlert message={passwordFailureMessage(signIn.error)} />
  } else if (singleSignOn.isError) {
    message = (
      <FailureAlert message={singleSignOnFailureMessage(singleSignOn.error)} />
    )
  } else if (props.callbackError) {
    message = (
      <FailureAlert message={callbackErrorMessage(props.callbackError)} />
    )
  } else if (props.sessionEnded) {
    message = (
      <Alert>
        <Info />
        <AlertTitle>Your session ended</AlertTitle>
        <AlertDescription>Sign in again to continue.</AlertDescription>
      </Alert>
    )
  }

  return (
    <>
      <CardHeader>
        <CardTitle>
          <h1>Sign in</h1>
        </CardTitle>
        <CardDescription>Sign in to manage Recyclarr.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {message}
        {local && (
          <PasswordForm
            pending={signIn.isPending}
            onSubmit={(credentials) => {
              singleSignOn.reset()
              signIn.mutate({ data: credentials })
            }}
          />
        )}
        {local && oidc && <Separator label="or" />}
        {oidc && (
          <Button
            variant={local ? "outline" : "default"}
            disabled={leaving}
            onClick={startSingleSignOn}
          >
            {leaving && <LoaderCircle className="animate-spin" />}
            Sign in with single sign-on
          </Button>
        )}
      </CardContent>
    </>
  )
}

function PasswordForm(props: {
  pending: boolean
  onSubmit: (credentials: Credentials) => void
}) {
  const form = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { username: "", password: "" },
  })
  const { errors } = form.formState

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(props.onSubmit)}
      className="flex flex-col gap-4"
    >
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
          <p id="sign-in-username-error" className="text-sm text-destructive">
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
          <p id="sign-in-password-error" className="text-sm text-destructive">
            {errors.password.message}
          </p>
        )}
      </div>

      <Button type="submit" disabled={props.pending}>
        {props.pending && <LoaderCircle className="animate-spin" />}
        Sign in
      </Button>
    </form>
  )
}

/**
 * The page a browser sees before it signs in. It asks the server which sign-in methods are on and
 * shows what that list names: the username and password form for `local`, a single sign-on button
 * for `oidc`, both with an "or" line between them, or setup help when the list names neither. It
 * is the only page outside `AppFrame`, because there is no navigation before sign-in.
 * `sessionEnded` adds a notice for a user whose session ended while they used the app;
 * `callbackError` is the reason the server gave when the identity provider sent the browser back
 * without a session.
 *
 * Single sign-on sends `returnTo` to the server, which hands it back after the provider, and opens
 * the provider address through `openProvider` (the browser's address bar by default). When the
 * server asks for an automatic redirect, the page starts single sign-on as it opens, except after
 * a failed return (`callbackError`) or a sign-out (`signedOutByUser`): otherwise a failure would
 * loop, and signing out would sign the user straight back in.
 *
 * The page does not record a password sign-in's session; `onSignedIn` hands it to the app, which
 * does.
 */
export function SignInPage(props: {
  sessionEnded?: boolean
  signedOutByUser?: boolean
  returnTo?: string
  callbackError?: string
  openProvider?: (url: string) => void
  onSignedIn: (session: SessionResponse) => void
}) {
  const options = useAuthGetSignInOptions()

  let content
  if (options.isPending) {
    content = <LoadingCard />
  } else if (options.isError) {
    content = (
      <LoadFailedCard
        reason={errorMessage(options.error)}
        onRetry={() => void options.refetch()}
        retrying={options.isFetching}
      />
    )
  } else if (
    options.data.methods.includes("local") ||
    options.data.methods.includes("oidc")
  ) {
    content = (
      <SignInCard
        methods={options.data.methods}
        autoRedirect={
          options.data.autoRedirect === true &&
          !props.callbackError &&
          !props.signedOutByUser
        }
        sessionEnded={props.sessionEnded}
        returnTo={props.returnTo}
        callbackError={props.callbackError}
        openProvider={props.openProvider ?? openInBrowser}
        onSignedIn={props.onSignedIn}
      />
    )
  } else {
    content = <NotConfiguredCard />
  }

  return <Frame>{content}</Frame>
}

function openInBrowser(url: string) {
  window.location.assign(url)
}

/** The sign-in page's placeholder, shown while the app checks whether the browser is signed in. */
export function CheckingSignIn() {
  return (
    <Frame>
      <LoadingCard />
    </Frame>
  )
}
