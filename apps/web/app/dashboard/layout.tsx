"use client";

import { type CSSProperties, type ReactNode, Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SidebarProvider } from "~/components/ui/sidebar";
import { AppSidebar } from "~/components/layout/app-sidebar";
import { Navbar } from "~/components/layout/navbar";
import { CreateFormDialog } from "~/components/dashboard/create-form-dialog";
import { LoadingState } from "~/components/layout/loading-state";
import { rememberWorkspaceReturn } from "~/lib/workspace-return";
import { trpc } from "~/trpc/client";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const router = useRouter();
  const session = trpc.auth.me.useQuery(undefined, {
    enabled: !isCheckingAuth,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!localStorage.getItem("axeform_auth_token")) {
      rememberWorkspaceReturn();
      router.replace("/login");
    } else {
      setIsCheckingAuth(false);
    }
  }, [router]);

  if (
    !isCheckingAuth &&
    session.isError &&
    !session.data &&
    session.error.data?.code !== "UNAUTHORIZED"
  ) {
    return (
      <main className="professional-ui console-loading console-loading-page" role="alert">
        <p>We couldn’t check your session. Check your connection and try again.</p>
        <button className="underline" onClick={() => void session.refetch()}>
          Try again
        </button>
      </main>
    );
  }

  if (isCheckingAuth || !session.data)
    return <LoadingState label="Opening your workspace…" fullPage />;

  return (
    <SidebarProvider
      defaultOpen={false}
      className="professional-ui workspace-shell"
      style={{ "--sidebar-width": "13.5rem", "--sidebar-width-icon": "4.375rem" } as CSSProperties}
    >
      <AppSidebar />
      <div className="console-workspace-main">
        <Navbar onCreateFormClick={() => setIsCreateOpen(true)} />
        <main className="console-workspace-content axe-scrollbar" id="main-content">
          <div className="console-workspace-inner" data-motion-page>
            <Suspense fallback={<LoadingState label="Loading your workspace…" />}>
              {children}
            </Suspense>
          </div>
        </main>
      </div>
      <CreateFormDialog open={isCreateOpen} onOpenChange={setIsCreateOpen} />
    </SidebarProvider>
  );
}
