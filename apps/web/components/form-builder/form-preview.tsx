"use client";

import { DEFAULT_FORM_COPY, type FormDesign } from "@repo/trpc/shared/design";
import { fieldDesignStyle } from "~/components/form-renderer/custom-form-frame";
import { buildFormSchema, getVisibleFields } from "~/components/form-renderer/form-validation";
import {
  ProfessionalFormFrame,
  ProfessionalInput,
  ProfessionalChoice,
} from "~/components/form-renderer/professional-theme";
import { useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Asterisk,
  CheckCircle2,
  ChevronDown,
  Compass,
  Copy,
  GitBranch,
  PencilLine,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Toolbar, ToolbarButton, ToolbarSeparator } from "@ui-sdk/react/toolbar";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { StrawHat } from "~/components/ui/straw-hat";
import {
  ThemedInput,
  ThemedTextarea,
  ThemedSelect,
  ThemedMultiSelect,
  ThemedCheckbox,
  ThemedRating,
  ThemedDate,
} from "~/components/form-renderer/themed-inputs";

export interface FormFieldPreview {
  id?: string;
  type: string;
  label: string;
  placeholder?: string;
  required: boolean;
  order: number;
  validations?: unknown;
  options?: Array<{ label: string; value: string; order: number }>;
}

export interface FormPreviewProps {
  title: string;
  description: string | null;
  fields: FormFieldPreview[];
  submitButtonText?: string;
  themeName?: string;
  themeConfig?: FormDesign | null;
  onEditField?: (id: string) => void;
  isMultiPage?: boolean;
  selectedFieldId?: string | null;
  onSelectField?: (id: string) => void;
  onMoveField?: (id: string, direction: "up" | "down") => void;
  onDuplicateField?: (id: string) => void;
  onDeleteField?: (id: string) => void;
  onToggleRequired?: (id: string) => void;
  onAddFieldBelow?: (id: string) => void;
  interactiveControls?: boolean;
  highlightedFieldIds?: string[];
  replay?: { target: string; answers: Record<string, unknown> };
}

function getLogicRule(validations: unknown): { fieldId: string; value: unknown } | null {
  if (!validations || typeof validations !== "object") return null;
  const logic = (validations as { logic?: unknown }).logic;
  if (!logic || typeof logic !== "object") return null;
  const candidate = logic as { fieldId?: unknown; value?: unknown };
  if (typeof candidate.fieldId !== "string" || !candidate.fieldId) return null;
  return { fieldId: candidate.fieldId, value: candidate.value };
}

function formatSandboxValue(field: FormFieldPreview, value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (field.type === "checkbox") return value ? "Checked (Yes)" : "Unchecked (No)";
  if (field.type === "rating") return Number(value) > 0 ? `${value} / 5` : "—";
  if (Array.isArray(value)) {
    if (!value.length) return "—";
    return value
      .map(
        (item) => field.options?.find((opt) => opt.value === String(item))?.label ?? String(item),
      )
      .join(", ");
  }
  if (field.type === "single_select") {
    return field.options?.find((opt) => opt.value === String(value))?.label ?? String(value);
  }
  return String(value);
}

function describeCondition(
  field: FormFieldPreview,
  byId: Map<string, FormFieldPreview & { id: string }>,
): string {
  const logic = getLogicRule(field.validations);
  if (!logic) return "Conditional field";
  const parent = byId.get(logic.fieldId);
  if (!parent) return "Depends on a removed question";
  const expected =
    parent.type === "checkbox"
      ? logic.value
        ? "checked"
        : "unchecked"
      : (parent.options?.find((opt) => String(opt.value) === String(logic.value))?.label ??
        String(logic.value));
  return `Shown when "${parent.label || "Untitled"}" is "${expected}"`;
}

export function FormPreview({
  title,
  description,
  fields,
  submitButtonText,
  themeName = "wano",
  themeConfig,
  onEditField,
  isMultiPage = false,
  selectedFieldId = null,
  onSelectField,
  onMoveField,
  onDuplicateField,
  onDeleteField,
  onToggleRequired,
  onAddFieldBelow,
  interactiveControls = false,
  highlightedFieldIds,
  replay,
}: FormPreviewProps) {
  const isStark = themeName === "stark";
  const isBatman = themeName === "batman";
  const isProfessional = isStark || isBatman || themeName === "custom";

  const sortedFields = [...fields]
    .sort((a, b) => a.order - b.order)
    .map((field, index) => ({ ...field, id: field.id || `field-${index}` }));
  const fieldById = new Map(sortedFields.map((field) => [field.id, field]));
  const highlightedSet = new Set(highlightedFieldIds ?? []);

  const [mockValues, setMockValues] = useState<Record<string, any>>(() => ({ ...replay?.answers }));
  const [activeField, setActiveField] = useState<string | undefined>(replay?.target);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [sandboxPassed, setSandboxPassed] = useState(false);

  const visibleFields = getVisibleFields(sortedFields, mockValues);
  const visibleIds = new Set(visibleFields.map((field) => field.id));
  const hiddenFields = sortedFields.filter(
    (field) => !visibleIds.has(field.id) && !!getLogicRule(field.validations),
  );
  const step = Math.max(
    0,
    visibleFields.findIndex(({ id }) => id === activeField),
  );
  const displayedFields = isMultiPage ? visibleFields.slice(step, step + 1) : visibleFields;
  const isLastStep = !isMultiPage || step >= visibleFields.length - 1;
  const copy = themeConfig?.copy ?? DEFAULT_FORM_COPY;
  const configuredSubmitLabel =
    themeName === "custom"
      ? copy.submit !== DEFAULT_FORM_COPY.submit
        ? copy.submit
        : submitButtonText || copy.submit
      : submitButtonText || "Send Your Response";

  const answeredCount = visibleFields.filter(({ id, type }) => {
    const answer = mockValues[id];
    if (type === "checkbox") return answer === true;
    if (type === "rating") return Number(answer) > 0;
    return Array.isArray(answer) ? answer.length > 0 : answer !== undefined && answer !== "";
  }).length;
  const hasAnyValue = Object.values(mockValues).some((value) =>
    Array.isArray(value)
      ? value.length > 0
      : value !== undefined && value !== "" && value !== false && value !== 0,
  );
  const errorCount = Object.keys(fieldErrors).length;
  const completed = isMultiPage ? Math.min(visibleFields.length, step + 1) : answeredCount;

  const hasQuickActions = Boolean(
    interactiveControls ||
    onEditField ||
    onMoveField ||
    onDuplicateField ||
    onDeleteField ||
    onToggleRequired ||
    onAddFieldBelow,
  );

  const setFieldValue = (key: string, next: unknown) => {
    setMockValues((prev) => ({ ...prev, [key]: next }));
    setSandboxPassed(false);
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const copyErrors = { ...prev };
      delete copyErrors[key];
      return copyErrors;
    });
  };

  const resetSandbox = () => {
    setMockValues({});
    setFieldErrors({});
    setSandboxPassed(false);
    setActiveField(undefined);
  };

  const runSandboxSubmit = () => {
    if (sortedFields.length === 0) return;
    if (isMultiPage && !isLastStep) {
      setActiveField(visibleFields[step + 1]?.id);
      return;
    }

    const normalizedValues: Record<string, any> = { ...mockValues };
    for (const field of sortedFields) {
      if (normalizedValues[field.id] === undefined) {
        normalizedValues[field.id] =
          field.type === "multi_select"
            ? []
            : field.type === "checkbox"
              ? false
              : field.type === "rating"
                ? undefined
                : "";
      }
    }
    const schema = buildFormSchema(
      {
        requireEmail: false,
        fields: sortedFields.map((field) => ({
          id: field.id,
          type: field.type,
          required: field.required,
          validations: field.validations,
        })),
      },
      normalizedValues,
    );
    const parsed = schema.safeParse(normalizedValues);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && visibleIds.has(key) && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setSandboxPassed(false);
      const firstErrorField = visibleFields.find((field) => !!nextErrors[field.id]);
      if (firstErrorField && isMultiPage) {
        setActiveField(firstErrorField.id);
      }
      return;
    }

    setFieldErrors({});
    setSandboxPassed(true);
  };

  const renderQuickActions = (field: FormFieldPreview & { id: string }, sortedIndex: number) => {
    if (!hasQuickActions) return null;
    const isFirst = sortedIndex <= 0;
    const isLast = sortedIndex >= sortedFields.length - 1;
    const showReorder = Boolean(onMoveField);
    const showMore = Boolean(onDuplicateField || onToggleRequired || onAddFieldBelow);
    const showEdit = Boolean(onEditField);
    const showDelete = Boolean(onDeleteField);

    return (
      <Toolbar
        aria-label={`Actions for ${field.label || "question"}`}
        className="r2-preview-actionbar"
        onClick={(event) => event.stopPropagation()}
      >
        {showReorder && (
          <>
            <ToolbarButton
              className="r2-preview-action-btn"
              aria-label={`Move ${field.label || "question"} up`}
              title="Move up"
              disabled={isFirst}
              onClick={() => onMoveField?.(field.id, "up")}
            >
              <ArrowUp size={13} aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              className="r2-preview-action-btn"
              aria-label={`Move ${field.label || "question"} down`}
              title="Move down"
              disabled={isLast}
              onClick={() => onMoveField?.(field.id, "down")}
            >
              <ArrowDown size={13} aria-hidden="true" />
            </ToolbarButton>
          </>
        )}
        {showMore && (
          <>
            {showReorder && <ToolbarSeparator />}
            {onDuplicateField && (
              <ToolbarButton
                className="r2-preview-action-btn"
                aria-label={`Duplicate ${field.label || "question"}`}
                title="Duplicate"
                onClick={() => onDuplicateField(field.id)}
              >
                <Copy size={13} aria-hidden="true" />
              </ToolbarButton>
            )}
            {onToggleRequired && (
              <ToolbarButton
                className="r2-preview-action-btn"
                data-active={field.required ? "true" : undefined}
                aria-label={
                  field.required
                    ? `Make ${field.label || "question"} optional`
                    : `Make ${field.label || "question"} required`
                }
                aria-pressed={field.required}
                title={
                  field.required
                    ? "Required (click to make optional)"
                    : "Optional (click to require)"
                }
                onClick={() => onToggleRequired(field.id)}
              >
                <Asterisk size={13} aria-hidden="true" />
              </ToolbarButton>
            )}
            {onAddFieldBelow && (
              <ToolbarButton
                className="r2-preview-action-btn"
                aria-label={`Add question below ${field.label || "question"}`}
                title="Add question below"
                onClick={() => onAddFieldBelow(field.id)}
              >
                <Plus size={13} aria-hidden="true" />
              </ToolbarButton>
            )}
          </>
        )}
        {(showEdit || showDelete) && (showReorder || showMore) && <ToolbarSeparator />}
        {showEdit && (
          <ToolbarButton
            className="ai-preview-edit-question r2-preview-action-btn"
            aria-label={`Edit ${field.label || "question"}`}
            onClick={() => onEditField?.(field.id)}
          >
            <PencilLine size={12} aria-hidden="true" />
            Edit
          </ToolbarButton>
        )}
        {showDelete && (
          <ToolbarButton
            className="r2-preview-action-btn"
            data-danger="true"
            aria-label={`Delete ${field.label || "question"}`}
            title="Delete"
            onClick={() => onDeleteField?.(field.id)}
          >
            <Trash2 size={13} aria-hidden="true" />
          </ToolbarButton>
        )}
      </Toolbar>
    );
  };

  const renderBadges = (field: FormFieldPreview & { id: string }) => {
    const logic = getLogicRule(field.validations);
    const isHighlighted = highlightedSet.has(field.id);
    if (!logic && !isHighlighted) return null;
    return (
      <div className="r2-preview-field-meta">
        {logic && (
          <span className="r2-conditional-badge" title={describeCondition(field, fieldById)}>
            <GitBranch size={11} aria-hidden="true" />
            Conditional
          </span>
        )}
        {isHighlighted && (
          <span className="r2-highlight-badge">
            {replay?.target === field.id ? "Path target" : "Highlighted in graph"}
          </span>
        )}
      </div>
    );
  };

  const renderHiddenLogic = () => {
    if (hiddenFields.length === 0) return null;
    return (
      <Collapsible className="r2-hidden-logic">
        <CollapsibleTrigger className="r2-hidden-logic-trigger">
          <span className="inline-flex items-center gap-1.5">
            <GitBranch size={13} aria-hidden="true" />
            Hidden by logic ({hiddenFields.length})
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsiblePanel className="r2-hidden-logic-panel">
          {hiddenFields.map((field) => (
            <div key={field.id} className="r2-hidden-logic-item">
              <span>{field.label || "Untitled question"}</span>
              <small>{describeCondition(field, fieldById)}</small>
            </div>
          ))}
        </CollapsiblePanel>
      </Collapsible>
    );
  };

  const renderSandboxSummary = () => (
    <div className="r2-sandbox-summary" role="status" aria-live="polite">
      <div className="r2-sandbox-summary-head">
        <div>
          <h3>
            <CheckCircle2 size={19} style={{ color: "var(--r2-success)" }} aria-hidden="true" />
            Preview Test Passed!
          </h3>
          <p>All visible required fields and validation rules passed.</p>
        </div>
        <span className="r2-sandbox-badge">
          <ShieldCheck size={12} aria-hidden="true" />
          Sandbox only — nothing saved
        </span>
      </div>
      <dl className="r2-sandbox-answers">
        {visibleFields.map((field) => (
          <div key={field.id} className="r2-sandbox-answer-row">
            <dt>
              {field.label || "Untitled question"}
              {field.required ? " *" : ""}
            </dt>
            <dd>{formatSandboxValue(field, mockValues[field.id])}</dd>
          </div>
        ))}
      </dl>
      {hiddenFields.length > 0 && (
        <p style={{ margin: 0, fontSize: 12, color: "var(--r2-muted)" }}>
          {hiddenFields.length} conditional question{hiddenFields.length === 1 ? " was" : "s were"}{" "}
          skipped by logic.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="r2-preview-reset-btn"
          onClick={() => setSandboxPassed(false)}
        >
          Edit test answers
        </button>
        <button type="button" className="r2-preview-reset-btn" onClick={resetSandbox}>
          <RotateCcw size={12} aria-hidden="true" />
          Reset sandbox
        </button>
      </div>
    </div>
  );

  const renderTopbar = () => {
    if (sortedFields.length === 0) return null;
    if (themeName === "custom") return null;
    return (
      <div className="r2-preview-topbar">
        <div className="r2-preview-topbar-meta">
          <span className="r2-preview-topbar-badge">Sandbox</span>
          <span>
            {answeredCount}/{visibleFields.length} answered
          </span>
        </div>
        {(hasAnyValue || errorCount > 0 || sandboxPassed) && (
          <button type="button" className="r2-preview-reset-btn" onClick={resetSandbox}>
            <RotateCcw size={12} aria-hidden="true" />
            Reset answers
          </button>
        )}
      </div>
    );
  };

  if (isProfessional) {
    return (
      <ProfessionalFormFrame
        themeName={themeName}
        hasRequired={visibleFields.some((field) => field.required)}
        themeConfig={themeConfig}
        title={title}
        description={description}
        preview
      >
        <div className="professional-question-form">
          {themeName === "custom" && visibleFields.length > 0 && (
            <div className="professional-progress">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span>{copy.response}</span>
                <span className="inline-flex items-center gap-2">
                  <span>
                    {copy.answerProgress} · {answeredCount}/{visibleFields.length}
                  </span>
                  {(hasAnyValue || errorCount > 0 || sandboxPassed) && (
                    <button type="button" className="r2-preview-reset-btn" onClick={resetSandbox}>
                      <RotateCcw size={11} aria-hidden="true" />
                      Reset answers
                    </button>
                  )}
                </span>
              </div>
              <progress
                value={completed}
                max={visibleFields.length}
                aria-label={copy.answerProgress}
              />
              {themeConfig?.progress.style === "steps" && (
                <div className="custom-progress-track" aria-hidden="true">
                  {visibleFields.map(({ id }, index) => (
                    <span key={id} data-complete={index < completed} />
                  ))}
                </div>
              )}
            </div>
          )}

          {renderTopbar()}

          {sandboxPassed ? (
            renderSandboxSummary()
          ) : (
            <>
              {errorCount > 0 && (
                <div className="r2-sandbox-error-banner" role="alert">
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>
                    {errorCount} validation issue{errorCount === 1 ? "" : "s"} found. Fix
                    highlighted field{errorCount === 1 ? "" : "s"} and try Test submit again.
                  </span>
                </div>
              )}

              {displayedFields.map((field, index) => {
                const key = field.id || `field-${index}`;
                const sortedIndex = sortedFields.findIndex((item) => item.id === key);
                const value = mockValues[key];
                const error = fieldErrors[key];
                return (
                  <div
                    key={key}
                    className={cn(
                      "professional-question r2-preview-field-wrapper",
                      hasQuickActions && "editable-form-preview-question",
                    )}
                    data-clickable={onSelectField ? "true" : undefined}
                    data-selected={selectedFieldId === key ? "true" : undefined}
                    data-highlighted={highlightedSet.has(key) ? "true" : undefined}
                    data-invalid={error ? "true" : undefined}
                    style={
                      themeName === "custom"
                        ? fieldDesignStyle(themeConfig?.fieldOverrides[key])
                        : undefined
                    }
                    onClick={() => onSelectField?.(key)}
                  >
                    {renderQuickActions(field, sortedIndex)}
                    {renderBadges(field)}
                    {["single_select", "multi_select", "checkbox", "rating"].includes(
                      field.type,
                    ) ? (
                      <ProfessionalChoice
                        type={
                          field.type as "single_select" | "multi_select" | "checkbox" | "rating"
                        }
                        label={field.label}
                        required={field.required}
                        error={error}
                        options={field.options}
                        value={
                          value ??
                          (field.type === "multi_select"
                            ? []
                            : field.type === "checkbox"
                              ? false
                              : field.type === "rating"
                                ? 0
                                : "")
                        }
                        onChange={(next: unknown) => setFieldValue(key, next)}
                      />
                    ) : (
                      <ProfessionalInput
                        label={field.label}
                        required={field.required}
                        error={error}
                        multiline={field.type === "long_text"}
                        type={
                          field.type === "email"
                            ? "email"
                            : field.type === "number"
                              ? "number"
                              : field.type === "date"
                                ? "date"
                                : "text"
                        }
                        placeholder={field.placeholder || "Your answer"}
                        value={value ?? ""}
                        onChange={(
                          event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
                        ) => setFieldValue(key, event.target.value)}
                      />
                    )}
                  </div>
                );
              })}

              {sortedFields.length === 0 && (
                <p className="professional-empty">Add your first question to see it here.</p>
              )}

              {renderHiddenLogic()}

              <div className="professional-form-actions">
                <div className="r2-preview-hint-stack">
                  <span>
                    {themeName === "custom"
                      ? themeConfig?.copy?.previewHint || "Sandbox only — nothing saved"
                      : "Sandbox only — responses are not saved"}
                  </span>
                  {configuredSubmitLabel && (
                    <small>
                      Live button label: <strong>{configuredSubmitLabel}</strong>
                    </small>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {isMultiPage && step > 0 && (
                    <button
                      type="button"
                      className="professional-back"
                      onClick={() => setActiveField(visibleFields[step - 1]?.id)}
                    >
                      {copy.back}
                    </button>
                  )}
                  <button
                    type="button"
                    className="professional-submit r2-preview-submit-btn"
                    disabled={sortedFields.length === 0}
                    onClick={runSandboxSubmit}
                  >
                    {isLastStep ? "Test submit" : copy.next} →
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </ProfessionalFormFrame>
    );
  }

  return (
    <div
      data-wano-preview
      className={cn(
        "r2-preview-wano-frame rounded-2xl p-6 md:p-8 flex flex-col gap-5 max-w-2xl mx-auto my-4 relative min-h-[500px] border transition-all duration-300",
        "bg-ocean-mid/55 text-wano-cream border-wano-gold/30 font-sans shadow-[0_18px_48px_rgba(4,10,20,0.45)]",
      )}
    >
      <div className="absolute -top-px -left-px w-6 h-6 border-t-2 border-l-2 border-wano-gold/60 rounded-tl-2xl pointer-events-none" />
      <div className="absolute -top-px -right-px w-6 h-6 border-t-2 border-r-2 border-wano-gold/60 rounded-tr-2xl pointer-events-none" />
      <div className="absolute -bottom-px -left-px w-6 h-6 border-b-2 border-l-2 border-wano-gold/60 rounded-bl-2xl pointer-events-none" />
      <div className="absolute -bottom-px -right-px w-6 h-6 border-b-2 border-r-2 border-wano-gold/60 rounded-br-2xl pointer-events-none" />

      <StrawHat className="absolute -top-6 -left-5 w-14 h-9 rotate-[-14deg] z-20 transition-transform duration-300 hover:scale-105 pointer-events-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]" />

      <div className="flex items-center justify-end gap-1.5 opacity-80 text-xs select-none z-10">
        <Compass className="w-3.5 h-3.5 text-wano-gold" aria-hidden="true" />
        <span className="text-wano-gold font-heading text-[10px] uppercase tracking-wider">
          Form preview
        </span>
      </div>

      <div className="border-b border-wano-gold/25 pb-5 relative text-center flex flex-col items-center">
        <div className="relative inline-block">
          <h2 className="text-2xl font-extrabold tracking-wide mb-1.5 select-none relative z-10 px-4 text-center font-heading text-wano-cream">
            {title || "Untitled Form"}
          </h2>
        </div>
        {description && (
          <p className="text-xs sm:text-sm leading-relaxed max-w-md mx-auto text-center mt-1 text-wano-cream/80">
            {description}
          </p>
        )}
      </div>

      {renderTopbar()}

      {sandboxPassed ? (
        renderSandboxSummary()
      ) : (
        <>
          {errorCount > 0 && (
            <div className="r2-sandbox-error-banner" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>
                {errorCount} validation issue{errorCount === 1 ? "" : "s"} found. Fix highlighted
                field{errorCount === 1 ? "" : "s"} and try Test submit again.
              </span>
            </div>
          )}

          <div className="space-y-5 flex-1 py-1">
            {sortedFields.length > 0 ? (
              displayedFields.map((field, idx) => {
                const options = field.options || [];
                const fieldId = field.id || `field-${idx}`;
                const sortedIndex = sortedFields.findIndex((item) => item.id === fieldId);
                const error = fieldErrors[fieldId];

                return (
                  <div
                    key={fieldId}
                    className={cn(
                      "r2-preview-field-wrapper p-5 rounded-xl border space-y-3 transition-all duration-200",
                      "bg-ocean-deep/35 border-ocean-surface/50 hover:border-wano-gold/40",
                      hasQuickActions && "editable-form-preview-question",
                    )}
                    data-clickable={onSelectField ? "true" : undefined}
                    data-selected={selectedFieldId === fieldId ? "true" : undefined}
                    data-highlighted={highlightedSet.has(fieldId) ? "true" : undefined}
                    data-invalid={error ? "true" : undefined}
                    onClick={() => onSelectField?.(fieldId)}
                  >
                    {renderQuickActions(field, sortedIndex)}
                    {renderBadges(field)}

                    {field.type === "short_text" && (
                      <ThemedInput
                        label={field.label || `Field ${idx + 1}`}
                        placeholder={field.placeholder || "Your text answer..."}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={mockValues[fieldId] || ""}
                        onChange={(e) => setFieldValue(fieldId, e.target.value)}
                      />
                    )}

                    {field.type === "long_text" && (
                      <ThemedTextarea
                        label={field.label || `Field ${idx + 1}`}
                        placeholder={field.placeholder || "Write your descriptive reply..."}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={mockValues[fieldId] || ""}
                        onChange={(e) => setFieldValue(fieldId, e.target.value)}
                      />
                    )}

                    {field.type === "email" && (
                      <ThemedInput
                        type="email"
                        label={field.label || `Field ${idx + 1}`}
                        placeholder={field.placeholder || "you@example.com"}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={mockValues[fieldId] || ""}
                        onChange={(e) => setFieldValue(fieldId, e.target.value)}
                      />
                    )}

                    {field.type === "number" && (
                      <ThemedInput
                        type="number"
                        label={field.label || `Field ${idx + 1}`}
                        placeholder={field.placeholder || "Enter a number..."}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={mockValues[fieldId] === undefined ? "" : mockValues[fieldId]}
                        onChange={(e) => setFieldValue(fieldId, e.target.value)}
                      />
                    )}

                    {field.type === "single_select" && (
                      <ThemedSelect
                        label={field.label || `Field ${idx + 1}`}
                        options={options}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={mockValues[fieldId] || ""}
                        onChange={(val) => setFieldValue(fieldId, val)}
                      />
                    )}

                    {field.type === "multi_select" && (
                      <ThemedMultiSelect
                        label={field.label || `Field ${idx + 1}`}
                        options={options}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={mockValues[fieldId] || []}
                        onChange={(val) => setFieldValue(fieldId, val)}
                      />
                    )}

                    {field.type === "checkbox" && (
                      <ThemedCheckbox
                        label={field.label || `Field ${idx + 1}`}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={!!mockValues[fieldId]}
                        onChange={(val) => setFieldValue(fieldId, val)}
                      />
                    )}

                    {field.type === "rating" && (
                      <ThemedRating
                        label={field.label || `Field ${idx + 1}`}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={Number(mockValues[fieldId] || 0)}
                        onChange={(val) => setFieldValue(fieldId, val)}
                      />
                    )}

                    {field.type === "date" && (
                      <ThemedDate
                        label={field.label || `Field ${idx + 1}`}
                        required={field.required}
                        error={error}
                        themeName={themeName}
                        value={mockValues[fieldId] || ""}
                        onChange={(e) => setFieldValue(fieldId, e.target.value)}
                      />
                    )}
                  </div>
                );
              })
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
                <Compass className="w-10 h-10 opacity-60 text-wano-gold" aria-hidden="true" />
                <p className="text-sm font-bold font-heading text-wano-cream">Chart is blank</p>
                <p className="text-xs max-w-xs leading-relaxed text-wano-cream/70">
                  Add fields in the editor panel to visualize and test this form in real time.
                </p>
              </div>
            )}
          </div>

          {renderHiddenLogic()}

          <div className="pt-5 border-t border-wano-gold/25 mt-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5 text-[11px] text-wano-cream/75">
              <span>Sandbox only — nothing saved</span>
              {configuredSubmitLabel && (
                <span>
                  Live button: <strong className="text-wano-cream">{configuredSubmitLabel}</strong>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isMultiPage && step > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl text-xs border-wano-gold/40 bg-transparent text-wano-cream hover:bg-wano-gold/10"
                  onClick={() => setActiveField(visibleFields[step - 1]?.id)}
                >
                  {copy.back}
                </Button>
              )}
              <Button
                type="button"
                className="font-bold px-5 py-2.5 rounded-xl text-xs transition-all btn-crimson text-wano-cream font-heading r2-preview-submit-btn"
                disabled={sortedFields.length === 0}
                onClick={runSandboxSubmit}
              >
                {isLastStep ? "Test submit" : copy.next} →
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
