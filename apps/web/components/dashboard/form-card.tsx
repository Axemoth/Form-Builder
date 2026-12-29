"use client";

import Link from "next/link";
import {
  Archive,
  BarChart3,
  Copy,
  ExternalLink,
  FileText,
  LockKeyhole,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Radio,
  RotateCcw,
  Settings,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "~/trpc/client";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

interface FormCardProps {
  form: {
    id: string;
    title: string;
    description: string | null;
    slug: string;
    status: "draft" | "published" | "unpublished";
    expiresAt: Date | string | null;
    hasPassword: boolean;
    isArchived: boolean;
    createdAt: Date | string;
  };
  responseCount: number;
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function FormCard({ form, responseCount }: FormCardProps) {
  const utils = trpc.useUtils();
  const prefix = "/dashboard/forms/" + form.id;
  const publicUrl = "/f/" + form.slug;
  const refresh = () => {
    void utils.form.getUserForms.invalidate();
    void utils.form.getWorkspaceOverview.invalidate();
    void utils.form.getFormById.invalidate({ id: form.id });
  };
  const clone = trpc.form.cloneForm.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Form duplicated.");
    },
    onError: (error) => toast.error(error.message),
  });
  const update = trpc.form.updateForm.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Form status updated.");
    },
    onError: (error) => toast.error(error.message),
  });
  const archive = trpc.form.archiveForm.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Form archived.");
    },
    onError: (error) => toast.error(error.message),
  });
  const restore = trpc.form.unarchiveForm.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Form restored.");
    },
    onError: (error) => toast.error(error.message),
  });
  const pending = clone.isPending || update.isPending || archive.isPending || restore.isPending;
  const links = [
    { label: "Edit form", icon: Pencil, href: prefix + "/edit" },
    { label: "AI Studio", icon: Sparkles, href: prefix + "/design#ai" },
    { label: "Settings", icon: Settings, href: prefix + "/settings" },
    { label: "Responses", icon: MessageSquare, href: prefix + "/responses" },
    { label: "Analytics", icon: BarChart3, href: prefix + "/analytics" },
  ];
  const createdAt = new Date(form.createdAt);
  const expiresAt = form.expiresAt ? new Date(form.expiresAt) : null;
  const published = form.status === "published";

  return (
    <tr>
      <td>
        <div className="console-form-identity">
          <span className="console-icon" data-status={form.status}>
            <FileText size={16} aria-hidden="true" />
          </span>
          <div>
            <Link href={prefix + "/edit"}>{form.title}</Link>
            {form.description && <small>{form.description}</small>}
            {(form.hasPassword || expiresAt) && (
              <small className="console-form-details">
                {form.hasPassword && (
                  <span>
                    <LockKeyhole size={11} /> Password protected
                  </span>
                )}
                {expiresAt && <span>Closes {dateFormat.format(expiresAt)}</span>}
              </small>
            )}
          </div>
        </div>
      </td>
      <td>
        <span className="console-status" data-status={form.isArchived ? "archived" : form.status}>
          {form.isArchived
            ? "Archived"
            : published
              ? "Published"
              : form.status === "draft"
                ? "Draft"
                : "Closed"}
        </span>
      </td>
      <td className="console-response-count">
        <Link
          href={prefix + "/responses"}
          aria-label={responseCount + " responses for " + form.title}
        >
          {responseCount.toLocaleString()}
        </Link>
      </td>
      <td className="console-date-column">
        {Number.isFinite(createdAt.getTime()) ? (
          <time dateTime={createdAt.toISOString()}>{dateFormat.format(createdAt)}</time>
        ) : (
          "—"
        )}
      </td>
      <td>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="console-row-action"
              aria-label={"Actions for " + form.title}
              disabled={pending}
            >
              <MoreHorizontal size={18} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="professional-ui console-form-menu">
            {links.map(({ label, href, icon: Icon }) => (
              <DropdownMenuItem key={label} asChild>
                <Link href={href}>
                  <Icon size={16} />
                  {label}
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href={publicUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={16} />
                Open form
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => clone.mutate({ id: form.id })} disabled={pending}>
              <Copy size={16} />
              Duplicate form
            </DropdownMenuItem>
            {!form.isArchived && (
              <DropdownMenuItem
                onSelect={() =>
                  update.mutate({ id: form.id, status: published ? "unpublished" : "published" })
                }
                disabled={pending}
              >
                <Radio size={16} />
                {published ? "Unpublish" : "Publish"}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {form.isArchived ? (
              <DropdownMenuItem onSelect={() => restore.mutate({ id: form.id })} disabled={pending}>
                <RotateCcw size={16} />
                Restore form
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                onSelect={() => archive.mutate({ id: form.id })}
                disabled={pending}
                className="console-menu-danger"
              >
                <Archive size={16} />
                Archive form
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  );
}
