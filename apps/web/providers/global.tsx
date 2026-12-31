"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Toaster } from "~/components/ui/sonner";

import { trpc } from "~/trpc/client";
import { retryWorkspaceQuery } from "~/lib/auth-session";
import { createTRPCHttpBatchClientClient } from "~/trpc/create-client";

export const GlobalProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { refetchOnMount: true, staleTime: Infinity, retry: retryWorkspaceQuery },
      },
    });
    // Role changes and time-limited grants can invalidate access during the session.
    for (const key of [
      ["organization"], ["admin"], ["form", "getFormById"], ["form", "getFormResponses"],
      ["form", "getFormAnalytics"], ["form", "exportResponsesToCsv"],
      ["form", "getEmailNotificationSettings"], ["form", "getFormCollaborators"],
    ]) {
      client.setQueryDefaults([key], { staleTime: 0, gcTime: 0 });
    }
    return client;
  });
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [createTRPCHttpBatchClientClient()],
    }),
  );
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (
        event.storageArea === localStorage &&
        (event.key === "axeform_auth_token" || event.key === null)
      ) {
        void queryClient.cancelQueries();
        queryClient.clear();
        window.location.reload();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [queryClient]);
  return (
    <QueryClientProvider client={queryClient}>
      <NextThemesProvider
        attribute="class"
        defaultTheme="dark"
        enableSystem
        forcedTheme={pathname.startsWith("/f/") ? "light" : undefined}
        disableTransitionOnChange
      >
        <trpc.Provider queryClient={queryClient} client={trpcClient}>
          {children}
          <Toaster />
        </trpc.Provider>
      </NextThemesProvider>
    </QueryClientProvider>
  );
};
