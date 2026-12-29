"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Layers2, LoaderCircle } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/react/password-input";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "~/trpc/client";
import {
  createGoogleAuthorizationUrl,
  localGoogleContinuation,
  restoreGoogleWorkspaceReturn,
} from "~/lib/google-oauth-state";
import { replaceAuthSession } from "~/lib/auth-session";
import { takeWorkspaceReturn } from "~/lib/workspace-return";
import { ThemeSwitcher } from "~/components/layout/theme-switcher";

type AuthMode = "signin" | "signup";

function PasswordField({ name, label, signup }: { name: string; label: string; signup: boolean }) {
  return (
    <Field name={name} className="console-auth-field">
      <FieldLabel>{label}</FieldLabel>
      <PasswordInput required autoComplete={signup ? "new-password" : "current-password"}>
        <PasswordInputControl minLength={signup ? 6 : undefined} />
        <PasswordInputToggle aria-label={"Show " + label.toLowerCase()}>
          {({ visible }) =>
            visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />
          }
        </PasswordInputToggle>
      </PasswordInput>
      {name === "password" && signup && (
        <FieldDescription>Use at least six characters.</FieldDescription>
      )}
    </Field>
  );
}

export default function LoginPage() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [error, setError] = useState("");
  const [redirecting, setRedirecting] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  useEffect(() => {
    setSessionExpired(new URLSearchParams(window.location.search).get("session") === "expired");
  }, []);
  const providerQuery = trpc.auth.getSupportedAuthenticationProviders.useQuery(undefined, {
    refetchOnWindowFocus: false,
    retry: false,
  });
  const google = providerQuery.data?.find((provider) => provider.provider === "GOOGLE_OAUTH");
  const login = trpc.auth.login.useMutation();
  const signup = trpc.auth.signup.useMutation();
  const pending = login.isPending || signup.isPending || redirecting;
  const continued = useRef(false);

  useEffect(() => {
    if (continued.current || !google?.authUrl) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("google") !== "continue") return;
    continued.current = true;
    try {
      restoreGoogleWorkspaceReturn(url.searchParams.get("return"), sessionStorage);
      window.history.replaceState(null, "", "/login");
      signInWithGoogle();
    } catch {
      setError("Couldn’t open Google sign-in. Try again or use your email.");
    }
  }, [google?.authUrl]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email") || "").trim();
    const password = String(values.get("password") || "");
    const name = String(values.get("name") || "").trim();
    if (mode === "signup" && (!name || password !== values.get("confirm-password"))) {
      setError(name ? "The passwords don’t match." : "Enter your name to continue.");
      return;
    }
    setError("");
    try {
      const session =
        mode === "signup"
          ? await signup.mutateAsync({ name, email, password })
          : await login.mutateAsync({ email, password });
      setRedirecting(true);
      await replaceAuthSession(queryClient, localStorage, session);
      window.location.assign(takeWorkspaceReturn());
    } catch (cause) {
      setRedirecting(false);
      setError(cause instanceof Error ? cause.message : "Couldn’t sign you in. Try again.");
    }
  }

  function signInWithGoogle() {
    if (!google?.authUrl) return;
    setError("");
    try {
      const continuation = localGoogleContinuation(
        google.authUrl,
        window.location.href,
        sessionStorage.getItem("axeform_workspace_return") || "",
      );
      if (continuation) {
        setRedirecting(true);
        window.location.assign(continuation);
        return;
      }
      const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      window.location.assign(createGoogleAuthorizationUrl(google.authUrl, state, sessionStorage));
      setRedirecting(true);
    } catch {
      setError("Couldn’t open Google sign-in. Try again or use your email.");
    }
  }

  return (
    <main className="professional-ui auth-page console-auth">
      <aside className="auth-story console-grid-surface">
        <Link href="/" className="console-brand">
          <span className="workspace-logo">
            <Layers2 size={20} aria-hidden="true" />
          </span>
          AxeForm
        </Link>
        <div>
          <h2>
            Build, publish,
            <br />
            and track forms.
          </h2>
          <p>Create your form, share it, and follow responses in one workspace.</p>
          <Link href="/demo" className="console-button">
            Try an example <ArrowRight size={15} />
          </Link>
        </div>
      </aside>
      <div className="console-auth-main">
        <div className="console-auth-top">
          <Link href="/" className="console-brand">
            <span className="workspace-logo">
              <Layers2 size={18} aria-hidden="true" />
            </span>
            AxeForm
          </Link>
          <ThemeSwitcher />
        </div>
        <section className="console-auth-card" aria-labelledby="auth-heading">
          <h1 id="auth-heading">{mode === "signin" ? "Welcome back." : "Create your account."}</h1>
          <p>
            {mode === "signin"
              ? sessionExpired
                ? "Your session ended. Sign in again to return to your workspace."
                : "Sign in to continue to your workspace."
              : "Create an account to start building forms."}
          </p>
          <Tabs
            value={mode}
            onValueChange={(value) => {
              if (pending || (value !== "signin" && value !== "signup")) return;
              setMode(value);
              setError("");
            }}
          >
            <TabsList className="console-auth-tabs" aria-label="Account access">
              <TabsTab value="signin" disabled={pending}>
                Sign in
              </TabsTab>
              <TabsTab value="signup" disabled={pending}>
                Sign up
              </TabsTab>
            </TabsList>
            {(["signin", "signup"] as const).map((panel) => (
              <TabsPanel key={panel} value={panel} className="console-auth-panel">
                <form onSubmit={handleSubmit} aria-busy={pending}>
                  <fieldset disabled={pending}>
                    {panel === "signup" && (
                      <Field name="name" className="console-auth-field">
                        <FieldLabel>Full name</FieldLabel>
                        <Input autoComplete="name" required />
                      </Field>
                    )}
                    <Field name="email" className="console-auth-field">
                      <FieldLabel>Email address</FieldLabel>
                      <Input type="email" autoComplete="email" required />
                    </Field>
                    <PasswordField name="password" label="Password" signup={panel === "signup"} />
                    {panel === "signup" && (
                      <PasswordField name="confirm-password" label="Confirm password" signup />
                    )}
                  </fieldset>
                  {error && (
                    <p className="console-inline-error" role="alert">
                      {error}
                    </p>
                  )}
                  <Button
                    className="console-button console-primary console-auth-submit"
                    type="submit"
                    disabled={pending}
                  >
                    {pending && (
                      <LoaderCircle size={16} className="console-spinner" aria-hidden="true" />
                    )}
                    {pending ? "Please wait…" : panel === "signin" ? "Sign in" : "Create account"}
                  </Button>
                </form>
              </TabsPanel>
            ))}
          </Tabs>
          {providerQuery.isError && (
            <div className="console-auth-google">
              <p>Couldn’t load Google sign-in.</p>
              <Button
                type="button"
                className="console-button"
                onClick={() => void providerQuery.refetch()}
                disabled={providerQuery.isFetching}
              >
                Retry
              </Button>
            </div>
          )}
          {google?.authUrl && (
            <div className="console-auth-google">
              <Button
                className="console-button"
                type="button"
                disabled={pending}
                onClick={signInWithGoogle}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </Button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
