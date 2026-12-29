"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { trpc } from "~/trpc/client";
import { LoadingState } from "~/components/layout/loading-state";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const verify = trpc.auth.verifyEmail.useMutation();
  const request = useRef<{
    token: string;
    promise: Promise<{ success: boolean; message: string }>;
  } | null>(null);
  const [result, setResult] = useState<{ success: boolean; message: string }>();
  const { mutateAsync } = verify;

  useEffect(() => {
    if (!token) return;
    let active = true;
    if (request.current?.token !== token)
      request.current = { token, promise: mutateAsync({ token }) };
    void request.current.promise.then(
      (value) => {
        if (active) setResult(value);
      },
      (cause: unknown) => {
        if (active)
          setResult({
            success: false,
            message:
              cause instanceof Error
                ? cause.message
                : "Check your link or request a new verification email.",
          });
      },
    );
    return () => {
      active = false;
    };
  }, [token, mutateAsync]);

  useEffect(() => {
    if (!result?.success) return;
    const redirect = window.setTimeout(() => router.replace("/dashboard"), 3000);
    return () => window.clearTimeout(redirect);
  }, [result?.success, router]);

  if (token && !result) return <LoadingState label="Verifying your email…" fullPage />;
  const verified = Boolean(token && result?.success);
  return (
    <main className="professional-ui console-auth-state">
      <section className="console-panel" role={verified ? "status" : "alert"}>
        <span className="console-icon">
          {verified ? (
            <CircleCheck size={19} aria-hidden="true" />
          ) : (
            <TriangleAlert size={19} aria-hidden="true" />
          )}
        </span>
        <h1>{verified ? "Email verified" : "We couldn’t verify your email"}</h1>
        <p>
          {verified
            ? "Your email address is confirmed. You can continue to your workspace."
            : result?.message || "Open the full link from your verification email."}
        </p>
        <Link href={verified ? "/dashboard" : "/login"} className="console-button console-primary">
          {verified ? "Open workspace" : "Back to sign in"}
        </Link>
      </section>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<LoadingState label="Verifying your email…" fullPage />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
