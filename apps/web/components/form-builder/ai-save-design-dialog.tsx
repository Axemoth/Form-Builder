"use client";

import { useState, type RefObject } from "react";
import { BookmarkPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { designSchema, type FormDesign } from "@repo/trpc/shared/design";
import { trpc } from "~/trpc/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

export function AiSaveDesignDialog({
  open,
  onOpenChange,
  design,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  design: FormDesign;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const save = trpc.form.saveDesignPreset.useMutation();
  const utils = trpc.useUtils();
  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (save.isPending || !name.trim()) return;
    const parsed = designSchema.safeParse(design);
    if (!parsed.success) {
      setError("Check the design settings before saving this template.");
      return;
    }
    const savedName = name.trim();
    const snapshot = structuredClone({ ...parsed.data, fieldOverrides: {} });
    setError("");
    try {
      const result = await save.mutateAsync({ name: savedName, config: snapshot });
      utils.form.getSavedDesigns.setData(undefined, (current) => [
        { id: result.id, name: savedName, config: snapshot },
        ...(current || []).filter((item) => item.id !== result.id),
      ]);
      // Refresh in the background; a failed refresh must not report a successful save as failed.
      void utils.form.getSavedDesigns.invalidate().catch(() => undefined);
      setName("");
      onOpenChange(false);
      toast.success(`“${savedName}” saved to My designs.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this design. Try again.");
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setError("");
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="professional-ui ai-save-design-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookmarkPlus size={19} /> Save reusable design
          </DialogTitle>
          <DialogDescription>
            Keep this AI-created or manually edited look in My designs for future forms.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSave} className="ai-save-design-form">
          <label className="studio-control">
            <span>Design name</span>
            <input
              autoFocus
              value={name}
              maxLength={100}
              disabled={save.isPending}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
              placeholder="e.g. Northstar onboarding — AI"
              required
            />
          </label>
          <p className="ai-save-design-note">
            Includes colours, typography, layout, branding, and form messages. Questions and
            question-specific styles stay with the form.
          </p>
          <p className="ai-save-design-note">
            Private to your account. Each save creates a separate copy you can reuse and customize.
          </p>
          {error && (
            <p className="ai-save-design-error" role="alert">
              {error}
            </p>
          )}
          <div className="ai-save-design-actions">
            <button type="button" onClick={() => onOpenChange(false)}>
              {save.isPending ? "Close" : "Cancel"}
            </button>
            <button
              type="submit"
              className="workspace-primary"
              disabled={!name.trim() || save.isPending}
            >
              {save.isPending ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <BookmarkPlus size={14} />
              )}
              {save.isPending ? "Saving…" : "Save to My designs"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
