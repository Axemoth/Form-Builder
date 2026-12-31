"use client";

import Link from "next/link";
import {
  Hammer,
  Palette,
  Settings,
  Trophy,
  BarChart3,
  ChevronLeft,
  Share2,
  ExternalLink,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "~/trpc/client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

interface FormWorkspaceHeaderProps {
  formId: string;
  title: string;
  status: string;
  slug: string;
  activeTab: "builder" | "settings" | "responses" | "analytics" | "design";
  onSave?: () => void;
  isSaving?: boolean;
  isDirty?: boolean;
}

export function FormWorkspaceHeader({
  formId,
  title,
  status,
  slug,
  activeTab,
  onSave,
  isSaving,
  isDirty,
}: FormWorkspaceHeaderProps) {
  const utils = trpc.useUtils();
  const updateStatusMutation = trpc.form.updateForm.useMutation();

  // The parent workspace loads this record. Subscribe without issuing a second request.
  const policy = trpc.form.getFormById.useQuery({ id: formId }, { enabled: false }).data
    ?.publication;
  const requiresReview = policy && !policy.manager;
  const request = trpc.organization.review.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.form.getFormById.invalidate({ id: formId }),
        utils.organization.invalidate(),
      ]);
      toast.success("Sent for approval.");
    },
    onError: (error) => toast.error(error.message),
  });
  const tabs = [
    {
      id: "design",
      label: "Design Studio",
      href: `/dashboard/forms/${formId}/design`,
      icon: Palette,
    },
    {
      id: "builder",
      label: "Builder",
      href: `/dashboard/forms/${formId}/edit`,
      icon: Hammer,
    },
    {
      id: "settings",
      label: "Settings",
      href: `/dashboard/forms/${formId}/settings`,
      icon: Settings,
    },
    {
      id: "responses",
      label: "Responses",
      href: `/dashboard/forms/${formId}/responses`,
      icon: Trophy,
    },
    {
      id: "analytics",
      label: "Analytics",
      href: `/dashboard/forms/${formId}/analytics`,
      icon: BarChart3,
    },
  ];

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(new URL("/f/" + slug, window.location.origin).href);
      toast.success("Form link copied to clipboard.");
    } catch {
      toast.error("Couldn’t copy the link. Use Open form to copy it from your browser.");
    }
  };

  const updateStatus = async (status: "draft" | "published" | "unpublished") => {
    try {
      await updateStatusMutation.mutateAsync({ id: formId, status });
      toast.success("Form status updated to " + status + ".");
      await Promise.all([
        utils.form.getFormById.invalidate({ id: formId }),
        utils.form.getUserForms.invalidate(),
        utils.form.getWorkspaceOverview.invalidate(),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update status.");
    }
  };

  return (
    <div className="workspace-form-header">
      <div className="workspace-form-header-top">
        <div className="workspace-form-title">
          <Link href="/dashboard" aria-label="Back to your forms">
            <ChevronLeft size={20} />
          </Link>
          <div>
            <span className="professional-eyebrow">FORM WORKSPACE</span>
            <h1>{title}</h1>
          </div>
        </div>
        <div className="workspace-form-toolbar">
          <Select
            value={status}
            disabled={updateStatusMutation.isPending || policy?.pending}
            onValueChange={(value) => updateStatus(value as "draft" | "published" | "unpublished")}
          >
            <SelectTrigger
              aria-label="Form status"
              className="w-[145px] bg-white border-slate-200 text-slate-700"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="professional-ui">
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="published" disabled={!!requiresReview}>
                Published
              </SelectItem>
              <SelectItem value="unpublished">Unpublished</SelectItem>
            </SelectContent>
          </Select>
          <button type="button" className="workspace-tool-button" onClick={handleShare}>
            <Share2 size={15} />
            <span>Share</span>
          </button>
          <Link
            href={`/f/${slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="workspace-tool-button"
          >
            <ExternalLink size={15} />
            <span>Open form</span>
          </Link>
          {onSave && (
            <button
              type="button"
              className="workspace-save-button"
              disabled={isSaving || !isDirty || policy?.pending}
              onClick={onSave}
            >
              {isSaving ? "Saving…" : "Save changes"}
            </button>
          )}
        </div>
      </div>
      <div className="workspace-tabs" role="navigation" aria-label="Form workspace">
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={activeTab === tab.id ? "page" : undefined}
            className={activeTab === tab.id ? "active" : ""}
          >
            <tab.icon size={16} />
            {tab.label}
          </Link>
        ))}
      </div>
      <div className={`workspace-status-note status-${status}`}>
        <Info size={16} />
        <p>
          {policy?.pending
            ? "Awaiting approval. This draft is locked until review is complete."
            : requiresReview
              ? status === "published"
                ? "Unpublish before editing. Changes require approval."
                : policy.feedback
                  ? "Changes requested · " + policy.feedback
                  : "Save your changes before requesting approval from " + policy.name + "."
              : status === "draft"
                ? "This form is a draft. Publish it when you’re ready to collect responses."
                : status === "published"
                  ? "Your form is live and ready to collect responses."
                  : "Responses are paused. Publish this form again whenever you’re ready."}
        </p>
        {policy?.pending ? (
          <Link href={"/dashboard/organizations?org=" + policy.organizationId + "#shared-forms"}>
            View request
          </Link>
        ) : requiresReview && status !== "published" ? (
          policy.owner ? (
            <button
              type="button"
              disabled={isDirty || isSaving || request.isPending}
              onClick={() =>
                request.mutate({ organizationId: policy.organizationId, formId, action: "request" })
              }
            >
              Request approval
            </button>
          ) : (
            <span>Only the owner can request approval.</span>
          )
        ) : status === "published" ? (
          <button type="button" onClick={handleShare}>
            Copy form link <Share2 size={13} />
          </button>
        ) : status === "draft" && activeTab !== "settings" ? (
          <Link href={`/dashboard/forms/${formId}/settings`}>
            Form settings <ChevronLeft size={13} className="rotate-180" />
          </Link>
        ) : status === "unpublished" ? (
          <button
            type="button"
            disabled={updateStatusMutation.isPending}
            onClick={() => updateStatus("published")}
          >
            Publish form
          </button>
        ) : null}
      </div>
    </div>
  );
}
