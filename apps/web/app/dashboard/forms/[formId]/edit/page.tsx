"use client";

import { LoadingState } from "~/components/layout/loading-state";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { trpc } from "~/trpc/client";
import { FormWorkspaceHeader } from "~/components/layout/form-workspace-header";
import { FieldList } from "~/components/form-builder/field-list";
import { FormPreview } from "~/components/form-builder/form-preview";
import { LogicGraphPanel } from "~/components/form-builder/logic-graph-panel";
import { QualityLinterPanel } from "~/components/form-builder/quality-linter-panel";
import { SimulatorPanel } from "~/components/form-builder/simulator-panel";
import { SourceCompilerDialog } from "~/components/form-builder/source-compiler-dialog";
import { analyzeFormQuality, type QualityField } from "@repo/trpc/shared/form-quality";
import type { AiProposal } from "@repo/trpc/shared/ai";
import type { SourceCitation } from "@repo/trpc/shared/review2";
import {
  ArrowDown,
  ArrowUp,
  Compass,
  Eye,
  FileUp,
  FlaskConical,
  GitBranch,
  Hammer,
  Layers,
  ListChecks,
  Monitor,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

interface FieldOption {
  label: string;
  value: string;
  order: number;
}

interface FieldValidations {
  sourceCitation?: SourceCitation;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  pattern?: string;
  logic?: {
    fieldId: string;
    value: string | number | boolean;
  };
}

interface FormField {
  id?: string;
  clientId?: string;
  type: string;
  label: string;
  placeholder?: string;
  required: boolean;
  order: number;
  options?: FieldOption[];
  validations?: FieldValidations;
}

type BuilderTab = "fields" | "logic" | "quality" | "simulate";

function createClientId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `field-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getFieldKey(field: FormField, index: number) {
  return field.id || field.clientId || `field-${index}`;
}

function scoreTone(score: number): "ok" | "warn" | "err" {
  if (score >= 85) return "ok";
  if (score >= 65) return "warn";
  return "err";
}

export default function FormEditPage() {
  const params = useParams();
  const router = useRouter();
  const formId = params.formId as string;

  const [fields, setFields] = useState<FormField[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("draft");
  const [visibility, setVisibility] = useState("public");
  const [slug, setSlug] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [mobileView, setMobileView] = useState<"editor" | "preview">("editor");
  const [previewTheme, setPreviewTheme] = useState("wano");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewFlow, setPreviewFlow] = useState<"all" | "step">("all");
  const [builderTab, setBuilderTab] = useState<BuilderTab>("fields");
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [highlightedFieldIds, setHighlightedFieldIds] = useState<string[]>([]);
  const [sourceCompilerOpen, setSourceCompilerOpen] = useState(false);

  const {
    data: form,
    isLoading,
    error,
    refetch,
  } = trpc.form.getFormById.useQuery(
    { id: formId },
    {
      refetchOnWindowFocus: false,
    },
  );

  useEffect(() => {
    if (form) {
      setTitle(form.title);
      setDescription(form.description || "");
      setStatus(form.status);
      setVisibility(form.visibility);
      setSlug(form.slug);
      setPreviewTheme(form.themeName || "wano");
      setPreviewFlow(form.isMultiPage ? "step" : "all");

      const dbFields = (form.fields || []).map((f) => ({
        id: f.id,
        clientId: f.id,
        type: f.type,
        label: f.label,
        placeholder: f.placeholder || "",
        required: f.required,
        order: f.order,
        validations: f.validations || undefined,
        options: f.options?.map((o) => ({
          label: o.label,
          value: o.value,
          order: o.order,
        })),
      }));
      setFields(dbFields.sort((a, b) => a.order - b.order));
      setIsDirty(false);
    }
  }, [form]);

  const updateFormMutation = trpc.form.updateForm.useMutation();
  const saveFieldsMutation = trpc.form.saveFormFields.useMutation();

  const qualityFields = useMemo<QualityField[]>(
    () =>
      fields.map((f, idx) => ({
        id: getFieldKey(f, idx),
        type: f.type,
        label: f.label,
        placeholder: f.placeholder ?? "",
        required: f.required,
        order: idx,
        options: f.options?.map((o) => ({ label: o.label, value: o.value })),
        validations: f.validations ?? null,
      })),
    [fields],
  );

  const qualityReport = useMemo(
    () =>
      analyzeFormQuality({
        title,
        description,
        fields: qualityFields,
        themeConfig: form?.themeConfig ?? null,
      }),
    [title, description, qualityFields, form?.themeConfig],
  );

  const selectedFieldMeta = useMemo(() => {
    if (!selectedFieldId) return null;
    const index = fields.findIndex((f, idx) => getFieldKey(f, idx) === selectedFieldId);
    if (index < 0) return null;
    return { field: fields[index]!, index };
  }, [fields, selectedFieldId]);

  const handleFieldsChange = (updatedFields: FormField[]) => {
    setFields(updatedFields);
    setIsDirty(true);
  };

  const handleBuilderTabChange = (next: string | null) => {
    if (!next) return;
    const tab = next as BuilderTab;
    setBuilderTab(tab);
    if (tab === "fields" || tab === "quality") {
      setHighlightedFieldIds([]);
    }
  };

  const handleFocusField = useCallback((id: string) => {
    setSelectedFieldId(id);
    setBuilderTab("fields");
    setMobileView("editor");
  }, []);

  const handleOpenAiFix = useCallback(
    (prompt: string) => {
      router.push(`/dashboard/forms/${formId}/design?ai=true&prompt=${encodeURIComponent(prompt)}#ai`);
    },
    [router, formId],
  );

  const handleMoveFieldById = useCallback((id: string, direction: "up" | "down") => {
    setFields((prev) => {
      const idx = prev.findIndex((f, i) => getFieldKey(f, i) === id);
      if (idx < 0) return prev;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const updated = [...prev];
      const a = updated[idx]!;
      const b = updated[targetIdx]!;
      updated[idx] = b;
      updated[targetIdx] = a;
      return updated.map((f, i) => ({ ...f, order: i }));
    });
    setIsDirty(true);
  }, []);

  const handleDuplicateFieldById = useCallback((id: string) => {
    setFields((prev) => {
      const idx = prev.findIndex((f, i) => getFieldKey(f, i) === id);
      if (idx < 0) return prev;
      const original = prev[idx]!;
      const clone: FormField = {
        ...original,
        id: undefined,
        clientId: createClientId(),
        label: original.label ? `${original.label} (Copy)` : "Untitled Copy",
        options: original.options?.map((o) => ({ ...o })),
        validations: original.validations
          ? {
              ...original.validations,
              logic: original.validations.logic ? { ...original.validations.logic } : undefined,
            }
          : undefined,
      };
      const updated = [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)];
      setSelectedFieldId(clone.clientId!);
      return updated.map((f, i) => ({ ...f, order: i }));
    });
    setIsDirty(true);
  }, []);

  const handleDeleteFieldById = useCallback((id: string) => {
    setFields((prev) =>
      prev
        .filter((f, i) => getFieldKey(f, i) !== id)
        .map((f, i) => ({ ...f, order: i })),
    );
    setSelectedFieldId((cur) => (cur === id ? null : cur));
    setIsDirty(true);
  }, []);

  const handleToggleRequiredById = useCallback((id: string) => {
    setFields((prev) =>
      prev.map((f, i) => (getFieldKey(f, i) === id ? { ...f, required: !f.required } : f)),
    );
    setIsDirty(true);
  }, []);

  const handleAddFieldBelowById = useCallback((id: string) => {
    const newId = createClientId();
    setFields((prev) => {
      const idx = prev.findIndex((f, i) => getFieldKey(f, i) === id);
      const insertAt = idx >= 0 ? idx + 1 : prev.length;
      const newField: FormField = {
        clientId: newId,
        type: "short_text",
        label: "Untitled Short Text Field",
        placeholder: "",
        required: false,
        order: insertAt,
      };
      const updated = [...prev.slice(0, insertAt), newField, ...prev.slice(insertAt)];
      return updated.map((f, i) => ({ ...f, order: i }));
    });
    setSelectedFieldId(newId);
    setBuilderTab("fields");
    setIsDirty(true);
  }, []);

  const handleApplyCompiledProposal = useCallback(
    (proposal: AiProposal, citations: SourceCitation[]) => {
      const keyToClientId = new Map<string, string>();
      for (const question of proposal.questions) {
        keyToClientId.set(question.key, createClientId());
      }

      const compiledFields: FormField[] = proposal.questions.map((q, idx) => {
        const logic = q.validation.logic
          ? {
              fieldId: keyToClientId.get(q.validation.logic.fieldId) ?? q.validation.logic.fieldId,
              value: q.validation.logic.value,
            }
          : undefined;
        const sourceCitation = citations.find((c) => c.questionKey === q.key);
        const hasValidations =
          !!sourceCitation ||
          q.validation.min !== undefined ||
          q.validation.max !== undefined ||
          q.validation.minLength !== undefined ||
          q.validation.maxLength !== undefined ||
          q.validation.pattern !== undefined ||
          logic !== undefined;

        return {
          clientId: keyToClientId.get(q.key)!,
          type: q.type,
          label: q.label,
          placeholder: q.placeholder || "",
          required: q.required,
          order: idx,
          options:
            q.options.length > 0
              ? q.options.map((o, oIdx) => ({ label: o.label, value: o.value, order: oIdx }))
              : undefined,
          validations: hasValidations
            ? {
                sourceCitation,
                min: q.validation.min,
                max: q.validation.max,
                minLength: q.validation.minLength,
                maxLength: q.validation.maxLength,
                pattern: q.validation.pattern,
                logic,
              }
            : undefined,
        };
      });

      setFields(compiledFields);
      if ((!title.trim() || title.toLowerCase() === "untitled form") && proposal.title.trim()) {
        setTitle(proposal.title);
      }
      if (!description.trim() && proposal.description.trim()) {
        setDescription(proposal.description);
      }
      if (proposal.isMultiPage !== undefined) {
        setPreviewFlow(proposal.isMultiPage ? "step" : "all");
      }
      setSelectedFieldId(null);
      setHighlightedFieldIds([]);
      setBuilderTab("fields");
      setIsDirty(true);
      toast.success(
        `Compiled ${compiledFields.length} question${compiledFields.length === 1 ? "" : "s"} from source${
          citations.length > 0 ? ` (${citations.length} citations)` : ""
        }. Save changes to persist.`,
      );
    },
    [title, description],
  );

  const handleSave = async () => {
    try {
      if (title !== form?.title || description !== form?.description) {
        await updateFormMutation.mutateAsync({
          id: formId,
          title,
          description,
          visibility: visibility as "public" | "unlisted",
        });
      }

      const formattedFields = fields.map((f, idx) => ({
        id: f.id,
        clientId: f.id ? undefined : f.clientId,
        type: f.type as any,
        label: f.label,
        placeholder: f.placeholder || undefined,
        required: f.required,
        order: idx,
        validations: f.validations,
        options: f.options?.map((o) => ({
          label: o.label,
          value: o.value,
          order: o.order,
        })),
      }));

      await saveFieldsMutation.mutateAsync({
        formId,
        fields: formattedFields,
      });

      toast.success("Your changes have been saved.");
      setIsDirty(false);
      refetch();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to save form details.");
    }
  };

  if (isLoading) {
    return <LoadingState label="Opening your builder…" />;
  }

  if (error || !form) {
    return (
      <div className="flex flex-col items-center justify-center py-32 bg-white/20 rounded-2xl border-2 border-dashed border-blue-600/30 max-w-xl mx-auto p-8 text-center">
        <div className="w-16 h-16 rounded-full bg-blue-600/10 border border-blue-600/30 flex items-center justify-center text-blue-600 mb-6">
          <Compass className="w-7 h-7 animate-pulse" />
        </div>
        <h3 className="font-sans text-lg font-bold text-slate-800 mb-2">Form unavailable</h3>
        <p className="text-xs text-slate-800/50 leading-relaxed mb-6">
          {error?.message ||
            "Check the form link and make sure you’re signed in to the right account."}
        </p>
        <Button onClick={() => router.push("/dashboard")} className="workspace-primary rounded-xl">
          Back to forms
        </Button>
      </div>
    );
  }

  const isSaving = updateFormMutation.isPending || saveFieldsMutation.isPending;
  const qualityTone = scoreTone(qualityReport.score);

  return (
    <div className="space-y-5 r2-builder">
      <FormWorkspaceHeader
        formId={formId}
        title={title}
        status={status}
        slug={slug}
        activeTab="builder"
        onSave={handleSave}
        isSaving={isSaving}
        isDirty={isDirty}
      />

      <div className="r2-builder-bar">
        <div className="r2-builder-meta">
          <span className="r2-chip">
            {qualityReport.stats.fieldCount} question{qualityReport.stats.fieldCount === 1 ? "" : "s"}
          </span>
          <span className="r2-chip r2-chip-muted">
            <GitBranch size={11} aria-hidden="true" />
            {qualityReport.stats.conditionalCount} rule{qualityReport.stats.conditionalCount === 1 ? "" : "s"}
          </span>
          <span className={`r2-chip r2-chip-${qualityTone}`}>
            <ShieldCheck size={11} aria-hidden="true" />
            Quality {qualityReport.score}/100 ({qualityReport.grade})
          </span>
        </div>

        <div className="r2-builder-actions">
          <button
            type="button"
            className="r2-btn"
            onClick={() => setSourceCompilerOpen(true)}
          >
            <FileUp size={13} aria-hidden="true" />
            Import questions
          </button>
          <Link
            href={`/dashboard/forms/${formId}/design?ai=true#ai`}
            className="r2-btn r2-btn-primary"
          >
            <Sparkles size={13} aria-hidden="true" />
            AI Studio
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:hidden flex items-center gap-1.5 p-1 bg-white/60 border border-slate-200/30 rounded-xl w-full">
          <Button
            type="button"
            onClick={() => setMobileView("editor")}
            className={`flex-1 rounded-lg text-xs py-2.5 font-sans flex items-center justify-center gap-1.5 ${
              mobileView === "editor"
                ? "bg-blue-600/10 text-blue-600 font-bold border border-blue-600/20 shadow-none hover:bg-blue-600/10"
                : "bg-transparent text-slate-800/60 hover:text-slate-800 shadow-none"
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            Questions
          </Button>
          <Button
            type="button"
            onClick={() => setMobileView("preview")}
            className={`flex-1 rounded-lg text-xs py-2.5 font-sans flex items-center justify-center gap-1.5 ${
              mobileView === "preview"
                ? "bg-blue-600/10 text-blue-600 font-bold border border-blue-600/20 shadow-none hover:bg-blue-600/10"
                : "bg-transparent text-slate-800/60 hover:text-slate-800 shadow-none"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Live preview
          </Button>
        </div>

        <div
          className={`lg:col-span-5 space-y-5 bg-white/40 p-4 sm:p-5 rounded-2xl border border-slate-200/30 shadow-md ${
            mobileView === "preview" ? "hidden lg:block" : "block"
          }`}
        >
          <Tabs
            value={builderTab}
            onValueChange={handleBuilderTabChange}
            className="r2-tabs-root"
          >
            <TabsList aria-label="Builder workspace mode" className="r2-tabs-list">
              <TabsTab value="fields" className="r2-tabs-tab">
                <ListChecks size={13} aria-hidden="true" />
                Fields
              </TabsTab>
              <TabsTab value="logic" className="r2-tabs-tab">
                <GitBranch size={13} aria-hidden="true" />
              Question paths
              </TabsTab>
              <TabsTab value="quality" className="r2-tabs-tab">
                <ShieldCheck size={13} aria-hidden="true" />
                Quality
                <span className="r2-tab-score" data-tone={qualityTone}>
                  {qualityReport.score}
                </span>
              </TabsTab>
              <TabsTab value="simulate" className="r2-tabs-tab">
                <FlaskConical size={13} aria-hidden="true" />
                Simulate
              </TabsTab>
              <TabsIndicator className="r2-tabs-indicator" />
            </TabsList>

            <TabsPanel value="fields" className="r2-tabs-panel space-y-5">
              <div className="space-y-4 pb-4 border-b border-slate-200/20">
                <h4 className="text-[10px] text-blue-600 uppercase font-mono tracking-wider font-bold">
                  FORM DETAILS
                </h4>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label
                      htmlFor="edit-title"
                      className="text-[10px] text-slate-800/60 font-semibold font-sans uppercase tracking-wide"
                    >
                      Form title
                    </Label>
                    <Input
                      id="edit-title"
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Customer feedback"
                      className="bg-slate-50/60 border-slate-200 text-slate-800 text-xs focus:border-blue-600/45 focus:ring-0 rounded-xl"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor="edit-desc"
                      className="text-[10px] text-slate-800/60 font-semibold font-sans uppercase tracking-wide"
                    >
                      Description
                    </Label>
                    <Input
                      id="edit-desc"
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="What is this form about?"
                      className="bg-slate-50/60 border-slate-200 text-slate-800 text-xs focus:border-blue-600/45 focus:ring-0 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {selectedFieldMeta && (
                <div className="r2-selected-banner">
                  <div className="r2-selected-banner-head">
                    <div style={{ minWidth: 0 }}>
                      <div className="r2-section-label">
                        Selected · Q{selectedFieldMeta.index + 1}
                      </div>
                      <div className="r2-selected-banner-label">
                        {selectedFieldMeta.field.label || "Untitled question"}
                        {selectedFieldMeta.field.validations?.sourceCitation && (
                          <small className="block text-xs font-normal">
                            Source ({selectedFieldMeta.field.validations.sourceCitation.sourceLocation || "original document"})
                            {" "}{selectedFieldMeta.field.validations.sourceCitation.sourceQuote}
                          </small>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="r2-btn r2-btn-sm"
                      aria-label="Clear selected field"
                      onClick={() => setSelectedFieldId(null)}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="r2-issue-actions">
                    <button
                      type="button"
                      className="r2-btn r2-btn-sm"
                      disabled={selectedFieldMeta.index === 0}
                      onClick={() => handleMoveFieldById(selectedFieldId!, "up")}
                    >
                      <ArrowUp size={11} aria-hidden="true" />
                      Up
                    </button>
                    <button
                      type="button"
                      className="r2-btn r2-btn-sm"
                      disabled={selectedFieldMeta.index === fields.length - 1}
                      onClick={() => handleMoveFieldById(selectedFieldId!, "down")}
                    >
                      <ArrowDown size={11} aria-hidden="true" />
                      Down
                    </button>
                    <button
                      type="button"
                      className="r2-btn r2-btn-sm"
                      onClick={() => handleToggleRequiredById(selectedFieldId!)}
                    >
                      {selectedFieldMeta.field.required ? "Make optional" : "Make required"}
                    </button>
                  </div>
                </div>
              )}

              <FieldList fields={fields} onFieldsChange={handleFieldsChange} />

              {isDirty && (
                <div className="pt-2 flex items-center justify-between text-[10px] text-slate-800/40 font-mono">
                  <span>Unsaved changes</span>
                  <Button
                    onClick={handleSave}
                    disabled={isSaving}
                    className="workspace-primary px-3 py-1.5 text-[10px] h-auto rounded-lg flex items-center gap-1.5"
                  >
                    <Save className="w-3 h-3" />
                    Save changes
                  </Button>
                </div>
              )}
            </TabsPanel>

            <TabsPanel value="logic" className="r2-tabs-panel">
              <LogicGraphPanel
                fields={qualityFields}
                selectedFieldId={selectedFieldId}
                onSelectField={handleFocusField}
                onHighlightIdsChange={setHighlightedFieldIds}
              />
            </TabsPanel>

            <TabsPanel value="quality" className="r2-tabs-panel">
              <QualityLinterPanel
                title={title}
                description={description}
                fields={qualityFields}
                themeConfig={form.themeConfig}
                onFocusField={handleFocusField}
                onOpenAiFix={handleOpenAiFix}
              />
            </TabsPanel>

            <TabsPanel value="simulate" keepMounted className="r2-tabs-panel">
              <SimulatorPanel
                title={title}
                description={description}
                fields={qualityFields}
                onHighlightIdsChange={setHighlightedFieldIds}
              />
            </TabsPanel>
          </Tabs>
        </div>

        <div
          className={`lg:col-span-7 sticky top-24 r2-preview-shell space-y-3 ${
            mobileView === "editor" ? "hidden lg:block" : "block"
          }`}
        >
          <div className="r2-preview-toolbar">
            <div className="r2-preview-group">
              <ToggleGroup
                className="r2-toggle-group r2-toggle-group-pill"
                aria-label="Preview device width"
                value={[previewDevice]}
                deselectable={false}
                onValueChange={(next) => {
                  const first = next[0];
                  if (first === "desktop" || first === "mobile") setPreviewDevice(first);
                }}
              >
                <Toggle value="desktop" className="r2-toggle-item">
                  <Monitor size={12} aria-hidden="true" />
                  Desktop
                </Toggle>
                <Toggle value="mobile" className="r2-toggle-item">
                  <Smartphone size={12} aria-hidden="true" />
                  Mobile
                </Toggle>
              </ToggleGroup>

              <ToggleGroup
                className="r2-toggle-group r2-toggle-group-pill"
                aria-label="Preview flow mode"
                value={[previewFlow]}
                deselectable={false}
                onValueChange={(next) => {
                  const first = next[0];
                  if (first === "all" || first === "step") setPreviewFlow(first);
                }}
              >
                <Toggle value="all" className="r2-toggle-item">
                  <Layers size={12} aria-hidden="true" />
                  All Questions
                </Toggle>
                <Toggle value="step" className="r2-toggle-item">
                  <ListChecks size={12} aria-hidden="true" />
                  Step-by-Step
                </Toggle>
              </ToggleGroup>
            </div>

            <div className="r2-theme-pills" role="group" aria-label="Preview theme">
              <button
                type="button"
                className="r2-theme-pill"
                aria-pressed={previewTheme === "wano"}
                onClick={() => setPreviewTheme("wano")}
              >
                One Piece
              </button>
              <button
                type="button"
                className="r2-theme-pill"
                aria-pressed={previewTheme === "stark"}
                onClick={() => setPreviewTheme("stark")}
              >
                Executive
              </button>
              <button
                type="button"
                className="r2-theme-pill"
                aria-pressed={previewTheme === "batman"}
                onClick={() => setPreviewTheme("batman")}
              >
                Marwadi University
              </button>
              {form.themeName === "custom" && (
                <button
                  type="button"
                  className="r2-theme-pill"
                  aria-pressed={previewTheme === "custom"}
                  onClick={() => setPreviewTheme("custom")}
                >
                  Custom
                </button>
              )}
            </div>
          </div>

          <div className="bg-slate-50/20 rounded-2xl border border-blue-600/10 p-2 shadow-inner relative overflow-hidden">
            {highlightedFieldIds.length > 0 && (
              <div
                className="flex items-center justify-between gap-2 px-3 py-1.5 mb-1 rounded-lg border"
                style={{
                  background: "var(--r2-tint)",
                  borderColor: "var(--r2-accent)",
                  color: "var(--r2-ink)",
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                <span>
                  Highlighting {highlightedFieldIds.length} active path field
                  {highlightedFieldIds.length === 1 ? "" : "s"}
                </span>
                <button
                  type="button"
                  className="r2-btn r2-btn-sm"
                  onClick={() => setHighlightedFieldIds([])}
                >
                  Clear highlight
                </button>
              </div>
            )}

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] fruit-swirl-subtle rounded-full opacity-5 blur-3xl pointer-events-none" />

            <div className="r2-preview-stage">
              <div className="r2-preview-frame" data-device={previewDevice}>
                <FormPreview
                  title={title}
                  description={description}
                  fields={fields}
                  submitButtonText={form?.submitButtonText || "Send Your Response"}
                  themeName={previewTheme}
                  themeConfig={form.themeConfig}
                  isMultiPage={previewFlow === "step"}
                  selectedFieldId={selectedFieldId}
                  onSelectField={setSelectedFieldId}
                  onEditField={handleFocusField}
                  onMoveField={handleMoveFieldById}
                  onDuplicateField={handleDuplicateFieldById}
                  onDeleteField={handleDeleteFieldById}
                  onToggleRequired={handleToggleRequiredById}
                  onAddFieldBelow={handleAddFieldBelowById}
                  interactiveControls={true}
                  highlightedFieldIds={highlightedFieldIds}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <SourceCompilerDialog
        open={sourceCompilerOpen}
        onOpenChange={setSourceCompilerOpen}
        baseDesign={form.themeConfig ?? undefined}
        onApplyProposal={handleApplyCompiledProposal}
      />
    </div>
  );
}
