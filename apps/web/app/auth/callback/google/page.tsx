"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "~/trpc/client";
import { LoadingState } from "~/components/layout/loading-state";
import { consumeGoogleOAuthState } from "~/lib/google-oauth-state";
import { replaceAuthSession } from "~/lib/auth-session";
import { takeWorkspaceReturn } from "~/lib/workspace-return";

function GoogleCallbackHandler() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [error, setError] = useState("");
  const started = useRef(false);
  const login = trpc.auth.loginWithGoogleCode.useMutation({
    onSuccess: async (session) => {
      await replaceAuthSession(queryClient, localStorage, session);
      window.location.assign(takeWorkspaceReturn());
    },
    onError: () =>
      setError("Google couldn’t finish signing you in. Return to sign-in and try again."),
  });

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = searchParams.get("code");
    if (!code || !consumeGoogleOAuthState(searchParams.get("state"), sessionStorage)) {
      setError("We couldn’t verify this Google sign-in. Return to sign-in and try again.");
      return;
    }
    login.mutate({ code });
  }, [searchParams, login]);

  if (!error) return <LoadingState label="Completing Google sign-in…" fullPage />;
  return (
    <main className="professional-ui console-auth-state">
      <section className="console-panel" role="alert">
        <span className="console-icon">
          <TriangleAlert size={19} aria-hidden="true" />
        </span>
        <h1>Sign-in interrupted</h1>
        <p>{error}</p>
        <Link href="/login" className="console-button console-primary">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={<LoadingState label="Completing Google sign-in…" fullPage />}>
      <GoogleCallbackHandler />
    </Suspense>
  );
}
