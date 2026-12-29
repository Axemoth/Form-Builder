"use client";

import { STARTER_FORMS, DESIGN_TEMPLATES } from "@repo/trpc/shared/design";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "~/trpc/client";
import { Layers2, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";

interface CreateFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultThemeName?: string;
  defaultDesignTemplate?: string;
  aiPrompt?: string;
  openInAiStudio?: boolean;
}

type DesignTemplate = "blank" | (typeof DESIGN_TEMPLATES)[number]["id"];
const themeOptions = ["custom", "stark", "batman", "wano"];

export function CreateFormDialog({
  open,
  onOpenChange,
  defaultThemeName,
  defaultDesignTemplate,
  aiPrompt,
  openInAiStudio,
}: CreateFormDialogProps) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [theme, setTheme] = useState("custom");
  const [starter, setStarter] = useState("blank");
  const [designTemplate, setDesignTemplate] = useState<DesignTemplate>("midnight-lime");
  const ai = Boolean(openInAiStudio || aiPrompt);
  useEffect(() => {
    if (open) {
      setTheme(
        ai || !defaultThemeName || !themeOptions.includes(defaultThemeName)
          ? "custom"
          : defaultThemeName,
      );
      setStarter("blank");
      setDesignTemplate(
        DESIGN_TEMPLATES.find(({ id }) => id === defaultDesignTemplate)?.id ?? "midnight-lime",
      );
    }
  }, [open, defaultThemeName, defaultDesignTemplate, ai]);

  // Call the real tRPC form.createForm procedure!
  const createForm = trpc.form.createForm.useMutation({
    onSuccess: (data) => {
      void utils.form.getUserForms.invalidate();
      void utils.form.getWorkspaceOverview.invalidate();
      if (aiPrompt) {
        try {
          sessionStorage.setItem("axeform_ai_prompt:" + data.id, aiPrompt);
        } catch {
          toast.info("The form is ready. Paste your instructions into AI Studio to continue.");
        }
      }
      toast.success("Form created. Opening your editor…");
      onOpenChange(false);
      setTitle("");
      setDescription("");
      // Navigate to the edit view of the newly created form
      router.push(
        `/dashboard/forms/${data.id}/${ai ? "design#ai" : theme === "custom" ? "design" : "edit"}`,
      );
    },
    onError: (err) => {
      console.error(err);
      toast.error(err.message || "Unable to create your form.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Give your form a title to continue.");
      return;
    }

    createForm.mutate({
      title: title.trim(),
      description: description || undefined,
      themeName: theme,
      starterTemplate: starter as
        | "blank"
        | "contact"
        | "event"
        | "feedback"
        | "survey"
        | "application",
      designTemplate,
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!createForm.isPending) onOpenChange(next);
      }}
    >
      <DialogContent className="professional-ui workspace-panel console-dialog border-border text-foreground max-w-md p-6 max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="mb-4">
          <DialogTitle className="font-sans text-2xl text-slate-950 flex items-center gap-2">
            {ai ? (
              <Sparkles size={20} className="text-blue-600" />
            ) : (
              <Layers2 size={20} className="text-blue-600" />
            )}
            {ai ? "Start in AI Studio" : "Create a new form"}
          </DialogTitle>
          <DialogDescription className="text-slate-800/50 text-xs">
            {ai
              ? "Name your form to continue to AI Studio."
              : "Start with a title and a short description for your form."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label
              htmlFor="title"
              className="text-xs font-semibold uppercase tracking-wider text-slate-800/70 font-sans"
            >
              Form title <span className="text-blue-600">*</span>
            </Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Customer feedback"
              required
              maxLength={255}
              className="bg-slate-50/60 border-slate-200 text-slate-800 focus:border-blue-600/40 focus:ring-0 rounded-xl"
              disabled={createForm.isPending}
            />
          </div>

          <div className="space-y-2">
            <Label
              htmlFor="description"
              className="text-xs font-semibold uppercase tracking-wider text-slate-800/70 font-sans"
            >
              Description
            </Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What would you like to learn from your audience?"
              className="bg-slate-50/60 border-slate-200 text-slate-800 focus:border-blue-600/40 focus:ring-0 rounded-xl resize-none h-24 axe-scrollbar"
              disabled={createForm.isPending}
            />
          </div>

          {!ai && (
            <label className="studio-control">
              <span>Start with questions</span>
              <select
                value={starter}
                onChange={(event) => setStarter(event.target.value)}
                disabled={createForm.isPending}
              >
                {STARTER_FORMS.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name} · {template.description}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!ai && (
            <label className="studio-control">
              <span>Appearance</span>
              <select
                value={theme}
                onChange={(event) => setTheme(event.target.value)}
                disabled={createForm.isPending}
              >
                <option value="wano">One Piece · original</option>
                <option value="stark">Executive · business</option>
                <option value="batman">Marwadi University</option>
                <option value="custom">Custom Design Studio</option>
              </select>
            </label>
          )}
          {theme === "custom" && (
            <label className="studio-control">
              <span>Design starting point</span>
              <select
                value={designTemplate}
                onChange={(event) => setDesignTemplate(event.target.value as DesignTemplate)}
                disabled={createForm.isPending}
              >
                <option value="blank">Start from scratch</option>
                {DESIGN_TEMPLATES.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex gap-3 justify-end pt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="text-slate-800/60 hover:text-slate-800 hover:bg-slate-200/50 rounded-xl"
              disabled={createForm.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="workspace-primary rounded-xl px-5 py-2.5 font-bold flex items-center gap-2"
              disabled={createForm.isPending}
            >
              {createForm.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Creating…
                </>
              ) : (
                <>
                  {ai ? <Sparkles size={16} /> : <Layers2 size={16} />}
                  {ai ? "Open AI Studio" : "Create form"}
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
