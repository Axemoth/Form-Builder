"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Globe2,
  Layers2,
  LayoutDashboard,
  LogOut,
  Palette,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { replaceAuthSession } from "~/lib/auth-session";
import { trpc } from "~/trpc/client";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "~/components/ui/sidebar";

const pages = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Suite Studio", href: "/dashboard/suites", icon: Workflow },
  { name: "Organizations", href: "/dashboard/organizations", icon: Building2 },
  { name: "Explore forms", href: "/explore", icon: Globe2 },
  { name: "Theme gallery", href: "/dashboard/themes", icon: Palette },
];
const administration = { name: "Administration", href: "/dashboard/admin", icon: ShieldCheck };

export function AppSidebar() {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const logout = trpc.auth.logout.useMutation();
  const { setOpenMobile } = useSidebar();
  const { data: profile } = trpc.auth.me.useQuery(undefined, { staleTime: 60_000 });
  const isAdmin = profile?.role === "admin" && profile.emailVerified;

  return (
    <Sidebar collapsible="icon" className="console-rail">
      <SidebarHeader className="console-rail-header">
        <Link
          href="/dashboard"
          className="console-brand"
          aria-label="AxeForm dashboard"
          onClick={() => setOpenMobile(false)}
        >
          <span className="workspace-logo">
            <Layers2 size={20} aria-hidden="true" />
          </span>
          <span className="console-rail-label">AxeForm</span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="console-rail-content">
        <nav aria-label="Workspace navigation">
          <SidebarMenu>
            {(isAdmin ? [...pages, administration] : pages).map(({ name, href, icon: Icon }) => {
              const current =
                pathname === href ||
                (href === "/dashboard" && pathname.startsWith("/dashboard/forms/")) ||
                (href === "/dashboard/suites" && pathname.startsWith("/dashboard/suites/"));
              return (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton
                    asChild
                    isActive={current}
                    tooltip={name}
                    className="console-rail-button"
                  >
                    <Link
                      href={href}
                      aria-label={name}
                      aria-current={current ? "page" : undefined}
                      onClick={() => setOpenMobile(false)}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="console-rail-label">{name}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </nav>
      </SidebarContent>
      <SidebarFooter className="console-rail-footer">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="console-rail-button"
              tooltip="Sign out"
              aria-label="Sign out"
              disabled={logout.isPending}
              onClick={async () => {
                const token = localStorage.getItem("axeform_auth_token");
                // Always clear this device, even when the network is unavailable.
                await logout.mutateAsync().catch(() => undefined);
                if (token !== localStorage.getItem("axeform_auth_token")) return;
                await replaceAuthSession(queryClient, localStorage, null);
                window.location.replace("/login");
              }}
            >
              <LogOut size={18} aria-hidden="true" />
              <span className="console-rail-label">Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
