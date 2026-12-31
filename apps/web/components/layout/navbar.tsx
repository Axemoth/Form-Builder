"use client";

import { useEffect, useState } from "react";
import { ArrowDownLeft, Bell, ChevronRight, HelpCircle, Plus, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "~/components/ui/button";
import { SidebarTrigger } from "~/components/ui/sidebar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { trpc } from "~/trpc/client";
import { ThemeSwitcher } from "./theme-switcher";
import { LoadingState } from "./loading-state";

const locations = {
  edit: "Builder",
  design: "Design Studio",
  responses: "Responses",
  analytics: "Analytics",
  settings: "Settings",
  themes: "Theme gallery",
  suites: "Suite Studio",
  organizations: "Organizations",
  admin: "Administration",
};

export function Navbar({ onCreateFormClick }: { onCreateFormClick: () => void }) {
  const pathname = usePathname();
  const section = pathname.split("/").at(-1) as keyof typeof locations;
  const current = pathname.startsWith("/dashboard/suites/") ? "Suite details" : locations[section] || "Dashboard";
  const [profile, setProfile] = useState({ name: "", avatar: "" });
  const [lastRead, setLastRead] = useState(0);
  const [open, setOpen] = useState(false);
  const activity = trpc.form.getRecentNotifications.useQuery(undefined, { refetchInterval: 15000 });
  const newest = activity.data?.[0] ? new Date(activity.data[0].submittedAt).getTime() : 0;

  useEffect(() => {
    setProfile({
      name: localStorage.getItem("axeform_user_name") || "",
      avatar: localStorage.getItem("axeform_user_avatar") || "",
    });
    setLastRead(Number(localStorage.getItem("axeform_last_read_notifications")) || 0);
  }, []);

  function setActivityOpen(value: boolean) {
    setOpen(value);
    if (value && newest > lastRead) {
      setLastRead(newest);
      localStorage.setItem("axeform_last_read_notifications", String(newest));
    }
  }

  return (
    <header className="console-topbar">
      <div className="console-breadcrumb">
        <SidebarTrigger className="console-header-icon" />
        <Link href="/dashboard">Workspace</Link>
        <ChevronRight size={13} aria-hidden="true" />
        <strong>{current}</strong>
      </div>
      <div className="console-top-actions">
        <ThemeSwitcher />
        <Button className="workspace-primary console-new-form" onClick={onCreateFormClick}>
          <Plus size={16} /> <span>Create form</span>
        </Button>
        <Dialog>
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Help"
              className="console-header-icon console-help-button"
            >
              <HelpCircle size={18} />
            </Button>
          </DialogTrigger>
          <DialogContent className="professional-ui console-dialog">
            <DialogHeader>
              <DialogTitle>How AxeForm works</DialogTitle>
              <DialogDescription>From your first question to the responses.</DialogDescription>
            </DialogHeader>
            <div className="workspace-help-content">
              <p>
                <strong>Create a form.</strong> Start from a template, draft with AI, or add your
                own questions.
              </p>
              <p>
                <strong>Make it yours.</strong> Adjust the design and decide who can respond.
              </p>
              <p>
                <strong>Share and collect.</strong> Publish your form and share its link or QR code.
              </p>
              <p>
                <strong>See the results.</strong> Browse responses, export a CSV, or open Analytics.
              </p>
            </div>
          </DialogContent>
        </Dialog>
        <Popover open={open} onOpenChange={setActivityOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Recent activity"
              className="console-header-icon console-notification-trigger"
            >
              <Bell size={18} />
              {newest > lastRead && (
                <span className="console-unread" aria-label="Unread activity" />
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="professional-ui console-panel console-activity console-activity-popover"
          >
            <h2>Recent activity</h2>
            {activity.isLoading ? (
              <LoadingState label="Loading activity…" compact />
            ) : activity.isError ? (
              <p className="console-inline-error" role="alert">
                Activity couldn’t load.{" "}
                <button type="button" onClick={() => void activity.refetch()}>
                  Try again
                </button>
              </p>
            ) : activity.data?.length ? (
              <ul>
                {activity.data.map((item) => (
                  <li key={item.responseId}>
                    <Link
                      href={"/dashboard/forms/" + item.formId + "/responses"}
                      onClick={() => setActivityOpen(false)}
                    >
                      <span className="console-icon">
                        <ArrowDownLeft size={15} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>{item.formTitle}</strong>
                        <small>{item.respondentEmail || "Anonymous response"}</small>
                      </span>
                      <time dateTime={new Date(item.submittedAt).toISOString()}>
                        {new Date(item.submittedAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p>New responses will appear here.</p>
            )}
          </PopoverContent>
        </Popover>
        <span
          className="console-avatar"
          title={profile.name || "Your account"}
          aria-label={profile.name || "Your account"}
        >
          {/^(http|https):\/\//i.test(profile.avatar) ? (
            <img
              src={profile.avatar}
              alt=""
              onError={() => setProfile((previous) => ({ ...previous, avatar: "" }))}
            />
          ) : profile.avatar ? (
            profile.avatar
          ) : profile.name ? (
            profile.name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toUpperCase()
          ) : (
            <User size={16} aria-hidden="true" />
          )}
        </span>
      </div>
    </header>
  );
}
