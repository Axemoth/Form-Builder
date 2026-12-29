"use client";

import { LoadingState } from "~/components/layout/loading-state";

import { useEffect, useReducer, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  CheckCircle2,
  Heart,
  Sparkles,
  Monitor,
  Smartphone,
  Undo2,
  Redo2,
  Maximize2,
  RefreshCw,
  Trash2,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "~/trpc/client";
import {
  DEFAULT_DESIGN,
  DESIGN_TEMPLATES,
  designFromTemplate,
  designSchema,
  parseDesign,
  type FormDesign,
} from "@repo/trpc/shared/design";
import { FormWorkspaceHeader } from "~/components/layout/form-workspace-header";
import { FormPreview } from "./form-preview";
import {
  ProfessionalFormFrame,
  ProfessionalInput,
} from "~/components/form-renderer/professional-theme";
import { DESIGN_CONTROLS, QUESTION_DESIGN_CONTROLS, type DesignControl } from "./design-controls";
import { AiStudio } from "./ai-studio";
import { PreviewZoom, previewSizing, type PreviewZoomMode } from "./preview-zoom";

type History = { present: FormDesign; past: FormDesign[]; future: FormDesign[] };
function historyReducer(
  state: History,
  action: { type: "change" | "reset"; config: FormDesign } | { type: "undo" | "redo" },
): History {
  if (action.type === "reset")
    return { present: structuredClone(action.config), past: [], future: [] };
  if (action.type === "change")
    return JSON.stringify(action.config) === JSON.stringify(state.present)
      ? state
      : { present: action.config, past: [...state.past.slice(-39), state.present], future: [] };
  if (action.type === "undo" && state.past.length)
    return {
      present: state.past.at(-1)!,
      past: state.past.slice(0, -1),
      future: [state.present, ...state.future],
    };
  if (action.type === "redo" && state.future.length)
    return {
      present: state.future[0]!,
      past: [...state.past, state.present],
      future: state.future.slice(1),
    };
  return state;
}

function ImageControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [error, setError] = useState("");
  return (
    <div className="studio-image-control">
      <span>{label}</span>
      {value && <img src={value} alt={`${label} preview`} />}
      <input
        type="url"
        aria-label={`${label} HTTPS URL`}
        placeholder="https://… or upload below"
        value={value.startsWith("data:") || value.startsWith("/brand/") ? "" : value}
        onChange={(event) => {
          setError("");
          onChange(event.target.value);
        }}
      />
      <input
        type="file"
        aria-label={`Upload ${label.toLowerCase()}`}
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 300_000) {
            setError("Choose a PNG, JPEG, WebP, or GIF under 300 KB.");
            event.target.value = "";
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            onChange(String(reader.result));
            setError("");
          };
          reader.onerror = () => setError("Unable to read this image.");
          reader.readAsDataURL(file);
          event.target.value = "";
        }}
      />
      {value && (
        <button type="button" onClick={() => onChange("")}>
          Remove image
        </button>
      )}
      {error && (
        <span role="alert" className="professional-field-error">
          {error}
        </span>
      )}
      <span className="studio-section-note">
        Images stay with this design. Maximum 300 KB each.
      </span>
    </div>
  );
}

export function DesignStudio() {
  const formId = useParams().formId as string;
  const {
    data: form,
    isLoading,
    error,
    refetch: refreshQuestions,
  } = trpc.form.getFormById.useQuery({ id: formId }, { refetchOnWindowFocus: false });
  const saved = trpc.form.getSavedDesigns.useQuery(undefined, { refetchOnWindowFocus: false });
  const saveDesign = trpc.form.saveFormDesign.useMutation();
  const savePreset = trpc.form.saveDesignPreset.useMutation();
  const deletePreset = trpc.form.deleteDesignPreset.useMutation();
  const utils = trpc.useUtils();
  const [history, dispatch] = useReducer(historyReducer, {
    present: structuredClone(DEFAULT_DESIGN),
    past: [],
    future: [],
  });
  const config = history.present;
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const loadedForm = useRef("");
  const [panel, setPanel] = useState<"templates" | "design" | "saved" | "ai">("templates");
  const [aiOpened, setAiOpened] = useState(false);
  const [aiDirty, setAiDirty] = useState(false);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewZoom, setPreviewZoom] = useState<PreviewZoomMode>("readable");
  const [previewState, setPreviewState] = useState<"form" | "success" | "password" | "closed">(
    "form",
  );
  const [presetName, setPresetName] = useState("");
  const [questionId, setQuestionId] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) =>
      setCanvasWidth(entries[0]?.contentRect.width || 0),
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [isLoading, savedSnapshot]);
  const preview = previewSizing(device, canvasWidth, previewZoom);
  const dirty = !!savedSnapshot && JSON.stringify(config) !== savedSnapshot;
  useEffect(() => {
    if (form && loadedForm.current !== formId) {
      const initial = parseDesign(form.themeConfig);
      const fieldIds = new Set(form.fields.map((field) => field.id));
      initial.fieldOverrides = Object.fromEntries(
        Object.entries(initial.fieldOverrides).filter(([id]) => fieldIds.has(id)),
      );
      dispatch({ type: "reset", config: initial });
      setSavedSnapshot(JSON.stringify(initial));
      loadedForm.current = formId;
      const params = new URLSearchParams(window.location.search);
      if (window.location.hash === "#ai" || params.get("ai") === "true") {
        setAiOpened(true);
        setPanel("ai");
      } else if (form.themeName === "custom") setPanel("design");
    }
  }, [form, formId]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || aiDirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, aiDirty]);

  useEffect(() => {
    if (!dirty && !aiDirty) return;
    const guard = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.button !== 0
      )
        return;
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank") return;
      const url = new URL(link.href, window.location.href);
      if (
        url.origin === window.location.origin &&
        url.pathname !== window.location.pathname &&
        !window.confirm("Leave the Studio and discard unsaved design or AI draft changes?")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [dirty, aiDirty]);

  const valueAt = (path: string): any =>
    path.split(".").reduce((value, key) => value?.[key], config as any);
  const set = (path: string, value: unknown) => {
    const next = structuredClone(config);
    const parts = path.split(".");
    let cursor: any = next;
    for (const key of parts.slice(0, -1)) cursor = cursor[key] ||= {};
    cursor[parts.at(-1)!] = value;
    dispatch({ type: "change", config: next });
  };
  const renderControl = (control: DesignControl) => {
    const { label, path, kind } = control;
    if (path.startsWith("fieldOverrides.") && valueAt(path) === undefined) {
      const prop = path.split(".").at(-1)!;
      const inherited: Record<string, string | number> = {
        background: config.colors.input,
        text: config.colors.inputText,
        label: config.colors.label,
        border: config.colors.border,
        radius: config.fields.radius,
        height: config.fields.height,
        labelSize: config.typography.labelSize,
      };
      if (kind === "range")
        return (
          <label key={path} className="studio-control">
            <span>{label} · inherited</span>
            <div>
              <input
                type="range"
                min={control.min}
                max={control.max}
                value={inherited[prop]}
                onChange={(event) => set(path, Number(event.target.value))}
              />
              <output>{inherited[prop]}px</output>
            </div>
          </label>
        );
      if (kind === "color")
        return (
          <label key={path} className="studio-control">
            <span>{label} · inherited</span>
            <div className="studio-color-row">
              <input
                type="color"
                aria-label={`${label} picker`}
                value={String(inherited[prop])}
                onChange={(event) => set(path, event.target.value)}
              />
              <input
                aria-label={`${label} hex value`}
                value=""
                placeholder={String(inherited[prop])}
                maxLength={7}
                onChange={(event) => set(path, event.target.value)}
              />
            </div>
          </label>
        );
    }

    if (kind === "image")
      return (
        <ImageControl
          key={path}
          label={label}
          value={valueAt(path) || ""}
          onChange={(value) => set(path, value)}
        />
      );
    if (kind === "toggle")
      return (
        <label key={path} className="studio-control studio-checkbox-control">
          <span>{label}</span>
          <input
            type="checkbox"
            checked={!!valueAt(path)}
            onChange={(event) => set(path, event.target.checked)}
          />
        </label>
      );
    return (
      <label key={path} className="studio-control">
        <span>{label}</span>
        {kind === "range" ? (
          <div>
            <input
              type="range"
              min={control.min}
              max={control.max}
              step={control.step}
              value={valueAt(path) ?? control.min}
              onChange={(event) => set(path, Number(event.target.value))}
            />
            <output>
              {valueAt(path) ?? control.min}
              {control.suffix}
            </output>
          </div>
        ) : kind === "select" ? (
          <select
            value={valueAt(path) ?? control.options?.[0]?.[0]}
            onChange={(event) => set(path, event.target.value)}
          >
            {control.options?.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        ) : kind === "color" ? (
          <div className="studio-color-row">
            <input
              type="color"
              aria-label={`${label} picker`}
              value={/^#[0-9a-fA-F]{6}$/.test(valueAt(path) || "") ? valueAt(path) : "#ffffff"}
              onChange={(event) => set(path, event.target.value)}
            />
            <input
              aria-label={`${label} hex value`}
              placeholder="Use global colour"
              maxLength={7}
              value={valueAt(path) ?? ""}
              onChange={(event) => {
                if (!event.target.value && path.startsWith("fieldOverrides")) {
                  const next = structuredClone(config);
                  const [, id, prop] = path.split(".");
                  if (id && prop && next.fieldOverrides[id])
                    delete (next.fieldOverrides[id] as Record<string, unknown>)[prop];
                  dispatch({ type: "change", config: next });
                } else set(path, event.target.value);
              }}
            />
          </div>
        ) : (
          <input
            value={valueAt(path) ?? ""}
            maxLength={control.max}
            onChange={(event) => set(path, event.target.value)}
          />
        )}
      </label>
    );
  };
  const applyTemplate = (next: FormDesign) => {
    dispatch({ type: "change", config: structuredClone(next) });
    setPanel("design");
    toast.success("Design applied to preview. Save when you’re ready.");
  };
  const handleSave = async () => {
    const valid = designSchema.safeParse(config);
    if (!valid.success) {
      const issue = valid.error.issues[0];
      toast.error(`${issue?.path.join(" · ")}: ${issue?.message}`);
      return;
    }
    const snapshot = structuredClone(valid.data);
    try {
      await saveDesign.mutateAsync({ formId, config: snapshot });
      setSavedSnapshot(JSON.stringify(snapshot));
      await utils.form.getFormById.invalidate({ id: formId });
      toast.success("Design saved. Questions and responses are unchanged.");
    } catch (error: any) {
      toast.error(error.message || "Unable to save this design.");
    }
  };
  if (isLoading || (!savedSnapshot && !error))
    return <LoadingState label="Opening your design studio…" />;
  if (error || !form)
    return <div className="p-8 text-slate-500">{error?.message || "Form not found."}</div>;
  return (
    <div>
      <FormWorkspaceHeader
        formId={formId}
        title={form.title}
        status={form.status}
        slug={form.slug}
        activeTab="design"
      />
      {panel !== "ai" && (
        <div className="studio-heading">
          <div className="studio-heading-top">
            <div>
              <h2>Custom Design Studio</h2>
              <p>Choose a template or customize your form’s layout, typography, and branding.</p>
            </div>
            <div className="studio-save-actions">
              <button
                type="button"
                onClick={() => {
                  setAiOpened(true);
                  setPanel("ai");
                }}
              >
                <Sparkles size={14} />
                Create with AI
              </button>
              <button
                type="button"
                disabled={!dirty || saveDesign.isPending}
                onClick={() => {
                  if (window.confirm("Discard unsaved design changes?"))
                    dispatch({ type: "reset", config: JSON.parse(savedSnapshot) });
                }}
              >
                Reset changes
              </button>
              <button
                type="button"
                onClick={handleSave}
                data-save-state={
                  saveDesign.isPending
                    ? "saving"
                    : !dirty && form.themeName === "custom"
                      ? "saved"
                      : "ready"
                }
                disabled={saveDesign.isPending || (!dirty && form.themeName === "custom")}
              >
                {saveDesign.isPending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Saving…
                  </>
                ) : !dirty && form.themeName === "custom" ? (
                  <>
                    <CheckCircle2 size={14} className="studio-saved-check" />
                    Up to date
                  </>
                ) : (
                  "Save design"
                )}
              </button>
            </div>
          </div>
          {(dirty || form.themeName !== "custom") && (
            <div className="studio-dirty-note">
              {form.themeName !== "custom"
                ? "Your current default theme stays in place until you save this custom design."
                : "You have unsaved design changes. The live form still uses your last saved design."}
            </div>
          )}
        </div>
      )}
      <div className="studio-workspace" style={panel === "ai" ? { display: "none" } : undefined}>
        <aside className="studio-controls" aria-label="Design controls">
          <div className="studio-controls-tabs" role="tablist" aria-label="Studio tools">
            {(["templates", "design", "saved"] as const).map((tab) => (
              <button
                type="button"
                key={tab}
                role="tab"
                aria-selected={panel === tab}
                onClick={() => {
                  setPanel(tab);
                  if (tab === "saved") void saved.refetch();
                }}
              >
                {tab === "saved" ? "My designs" : tab === "design" ? "Customize" : "Templates"}
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={false}
              onClick={() => {
                setAiOpened(true);
                setPanel("ai");
              }}
            >
              <Sparkles size={12} /> AI
            </button>
          </div>
          {panel === "templates" && (
            <div className="studio-template-list">
              <button
                type="button"
                className="studio-template-button studio-blank-button"
                onClick={() => applyTemplate(structuredClone(DEFAULT_DESIGN))}
              >
                <strong>+ Start from scratch</strong>
                <p>A neutral canvas. Your own colours, type, and layout.</p>
              </button>
              {DESIGN_TEMPLATES.map((template) => (
                <button
                  type="button"
                  key={template.id}
                  className="studio-template-button"
                  onClick={() => applyTemplate(designFromTemplate(template.id))}
                >
                  <div className="studio-template-colors">
                    <span style={{ background: template.config.colors.page }} />
                    <span style={{ background: template.config.colors.primary }} />
                    <span style={{ background: template.config.colors.card }} />
                  </div>
                  <strong>{template.name}</strong>
                  <p>{template.description}</p>
                </button>
              ))}
              <p className="studio-section-note">
                Templates change appearance only. Questions and responses stay intact. Undo is
                available before you save.
              </p>
            </div>
          )}
          {panel === "saved" && (
            <>
              <div className="studio-save-preset">
                <label className="studio-control">
                  <span>Save a reusable design</span>
                  <input
                    placeholder="e.g. Company feedback"
                    value={presetName}
                    maxLength={100}
                    onChange={(event) => setPresetName(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  disabled={!presetName.trim() || savePreset.isPending}
                  onClick={async () => {
                    const valid = designSchema.safeParse(config);
                    if (!valid.success) {
                      toast.error("Please correct the design values before saving.");
                      return;
                    }
                    try {
                      await savePreset.mutateAsync({ name: presetName.trim(), config: valid.data });
                      setPresetName("");
                      await saved.refetch();
                      toast.success("Saved to My designs.");
                    } catch (error: any) {
                      toast.error(error.message);
                    }
                  }}
                >
                  Save to My designs
                </button>
                <p className="studio-section-note">
                  Private to your account. Per-question overrides stay with this form.
                </p>
              </div>
              <div className="studio-template-list">
                {saved.isFetching ? (
                  <p className="studio-section-note">Loading saved designs…</p>
                ) : saved.error ? (
                  <p role="alert">{saved.error.message}</p>
                ) : !saved.data?.length ? (
                  <p className="studio-section-note">Your saved designs will appear here.</p>
                ) : (
                  saved.data.map((item) => (
                    <div key={item.id} className="studio-saved-preset">
                      <button type="button" onClick={() => applyTemplate(item.config)}>
                        <strong>{item.name}</strong>
                        <small>Apply an editable copy →</small>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.name}`}
                        disabled={deletePreset.isPending}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              `Delete saved design “${item.name}”? Forms using it keep their design.`,
                            )
                          )
                            return;
                          try {
                            await deletePreset.mutateAsync({ id: item.id });
                            await saved.refetch();
                          } catch (error: any) {
                            toast.error(error.message);
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
          {panel === "design" && (
            <>
              {DESIGN_CONTROLS.map((section, index) => (
                <details key={section.title} className="studio-section" open={index === 0}>
                  <summary>{section.title}</summary>
                  <div className="studio-section-body">
                    {section.controls
                      .filter(
                        (control) =>
                          !(
                            ["background.gradientTo", "background.angle"].includes(control.path) &&
                            config.background.kind !== "gradient"
                          ) &&
                          !(
                            [
                              "background.image",
                              "background.overlay",
                              "background.opacity",
                            ].includes(control.path) && config.background.kind !== "image"
                          ),
                      )
                      .map(renderControl)}
                    {section.title.startsWith("Success") && (
                      <p className="studio-section-note">
                        Leave the success message blank to use the message from Settings.
                      </p>
                    )}
                  </div>
                </details>
              ))}
              <details className="studio-section">
                <summary>Style an individual question</summary>
                <div className="studio-section-body">
                  <label className="studio-control">
                    <span>Question</span>
                    <select
                      value={questionId}
                      onChange={(event) => setQuestionId(event.target.value)}
                    >
                      <option value="">Choose a question</option>
                      {form.fields.map((field) => (
                        <option key={field.id} value={field.id}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {questionId && form.fields.some((field) => field.id === questionId) && (
                    <>
                      {QUESTION_DESIGN_CONTROLS.map((control) =>
                        renderControl({
                          ...control,
                          path: `fieldOverrides.${questionId}.${control.path}`,
                        }),
                      )}
                      <button
                        type="button"
                        className="workspace-tool-button"
                        onClick={() => {
                          const next = structuredClone(config);
                          delete next.fieldOverrides[questionId];
                          dispatch({ type: "change", config: next });
                        }}
                      >
                        Reset this question’s style
                      </button>
                    </>
                  )}
                  {!form.fields.length && (
                    <p className="studio-section-note">
                      Add questions in Builder first to style them here.
                    </p>
                  )}
                </div>
              </details>
            </>
          )}
        </aside>
        <section className="studio-preview-area" ref={previewRef} aria-label="Live design preview">
          <div className="studio-preview-toolbar">
            <div>
              <button
                type="button"
                aria-pressed={device === "desktop"}
                onClick={() => setDevice("desktop")}
              >
                <Monitor size={13} />
                Desktop
              </button>
              <button
                type="button"
                aria-pressed={device === "mobile"}
                onClick={() => setDevice("mobile")}
              >
                <Smartphone size={13} />
                Mobile
              </button>
            </div>
            {device === "desktop" && (
              <PreviewZoom
                label="Design preview zoom"
                value={previewZoom}
                onChange={setPreviewZoom}
              />
            )}
            <select
              aria-label="Preview form state"
              value={previewState}
              onChange={(event) => setPreviewState(event.target.value as typeof previewState)}
            >
              <option value="form">Form questions</option>
              <option value="success">Success screen</option>
              <option value="password">Password screen</option>
              <option value="closed">Closed screen</option>
            </select>
            <div>
              <button
                type="button"
                aria-label="Refresh questions"
                onClick={() => {
                  void refreshQuestions();
                }}
              >
                <RefreshCw size={14} />
              </button>
              <button
                type="button"
                aria-label="Undo design change"
                disabled={!history.past.length}
                onClick={() => dispatch({ type: "undo" })}
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                aria-label="Redo design change"
                disabled={!history.future.length}
                onClick={() => dispatch({ type: "redo" })}
              >
                <Redo2 size={14} />
              </button>
              <button
                type="button"
                aria-label="Expand preview"
                onClick={() => {
                  if (document.fullscreenElement) void document.exitFullscreen();
                  else
                    void previewRef.current
                      ?.requestFullscreen()
                      .catch(() => toast.error("Fullscreen is unavailable."));
                }}
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </div>
          <div className="studio-preview-canvas" ref={canvasRef}>
            <div
              className={`studio-preview-device ${device}`}
              style={{
                width: preview.width,
                minWidth: 0,
                maxWidth: "none",
                zoom: preview.scale,
              }}
            >
              {previewState === "form" ? (
                <FormPreview
                  title={form.title}
                  description={form.description}
                  fields={form.fields.map((field) => ({
                    ...field,
                    placeholder: field.placeholder || undefined,
                  }))}
                  submitButtonText={form.submitButtonText || "Submit response"}
                  themeName="custom"
                  themeConfig={config}
                />
              ) : (
                <ProfessionalFormFrame
                  themeName="custom"
                  themeConfig={config}
                  title={previewState === "password" ? config.states.passwordHeading : form.title}
                  description={
                    previewState === "password" ? config.states.passwordMessage : form.description
                  }
                  preview
                >
                  {previewState === "password" ? (
                    <div className="professional-question-form">
                      <ProfessionalInput
                        label="Form password"
                        type="password"
                        placeholder="Enter password"
                      />
                      <button className="professional-submit" disabled>
                        Open form →
                      </button>
                    </div>
                  ) : (
                    <div className="professional-success">
                      <span className="professional-success-icon">
                        {config.states.successIcon === "heart" ? (
                          <Heart size={30} />
                        ) : config.states.successIcon === "sparkles" ? (
                          <Sparkles size={30} />
                        ) : (
                          <CheckCircle2 size={30} />
                        )}
                      </span>
                      <h2>
                        {previewState === "success"
                          ? config.states.successHeading
                          : config.states.closedHeading}
                      </h2>
                      <p>
                        {previewState === "success"
                          ? config.states.successMessage ||
                            form.successMessage ||
                            "Your response has been submitted successfully."
                          : config.states.closedMessage}
                      </p>
                      {previewState === "success" && form.redirectUrl && (
                        <button className="professional-submit" disabled>
                          Continue
                        </button>
                      )}
                    </div>
                  )}
                </ProfessionalFormFrame>
              )}
            </div>
          </div>
          <div className="studio-preview-caption">
            {Math.round(preview.scale * 100)}% preview · no responses are sent · save to apply this
            design
          </div>
        </section>
      </div>
      {aiOpened && (
        <div id="ai" hidden={panel !== "ai"}>
          <AiStudio
            key={formId}
            form={form}
            design={config}
            savedDesigns={saved.data || []}
            onDirtyChange={setAiDirty}
            onBackToDesign={() => setPanel("design")}
          />
        </div>
      )}
    </div>
  );
}
