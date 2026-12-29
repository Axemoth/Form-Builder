"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Circle,
  Loader2,
  PencilLine,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { InterviewMessage } from "@repo/trpc/shared/review2";
import { trpc } from "~/trpc/client";
import { buildFormSchema, getVisibleFields } from "./form-validation";
import { handoffDestination, type FormRendererForm } from "./form-renderer";

type InterviewField = FormRendererForm["fields"][number];

export interface AiInterviewModeProps {
  ticket?: string;
  form: FormRendererForm & { slug: string };
  password?: string;
  initialValues?: Record<string, any>;
  initialEmail?: string;
  onValuesChange?: (values: Record<string, any>, email: string) => void;
  onSwitchToClassic: (prefilledAnswers: Record<string, any>, email: string) => void;
}

function isAnswered(field: InterviewField, value: unknown): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (field.type === "checkbox") return value === true;
  if (field.type === "rating") return Number(value) > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function formatAnswer(field: InterviewField, value: unknown): string {
  if (!isAnswered(field, value)) {
    return field.type === "checkbox" && value === false ? "No" : "Not yet answered";
  }
  if (field.type === "checkbox") return value ? "Yes" : "No";
  if (field.type === "rating") return `${value} / 5`;
  if (Array.isArray(value)) {
    return value
      .map((item) => field.options?.find((opt) => opt.value === String(item))?.label ?? String(item))
      .join(", ");
  }
  if (field.type === "single_select") {
    return field.options?.find((opt) => opt.value === String(value))?.label ?? String(value);
  }
  return String(value);
}

function buildGreeting(form: FormRendererForm, visibleFields: InterviewField[]): string {
  const first = visibleFields.find(field => field.required) ?? visibleFields[0];
  const intro = form.description?.trim()
    ? `Hi! I'll help you complete "${form.title}" — ${form.description.trim()}`
    : `Hi! I'll help you complete "${form.title}" through a quick chat.`;
  const hint = "You can answer one question at a time or several in one message!";
  if (!first) return `${intro} ${hint}`;
  const reqTag = first.required ? " (required)" : "";
  return `${intro}\n\n${hint}\n\nTo start: ${first.label}${reqTag}`;
}

function buildStarterChips(field: InterviewField | undefined): Array<{ label: string; value: string; autoSend: boolean }> {
  if (!field) return [];
  if (field.type === "single_select" && field.options?.length) {
    return field.options.slice(0, 4).map((opt) => ({
      label: opt.label,
      value: opt.label,
      autoSend: true,
    }));
  }
  if (field.type === "multi_select" && field.options?.length) {
    return field.options.slice(0, 3).map((opt) => ({
      label: opt.label,
      value: opt.label,
      autoSend: true,
    }));
  }
  if (field.type === "rating") {
    return [5, 4, 3].map((n) => ({
      label: `${n} / 5`,
      value: `${n} out of 5`,
      autoSend: true,
    }));
  }
  if (field.type === "checkbox") {
    return [
      { label: "Yes, I confirm", value: "Yes, I confirm", autoSend: true },
      { label: "Not yet", value: "No, not yet", autoSend: true },
    ];
  }
  if (field.type === "email") {
    return [{ label: "Type my email…", value: "My email is ", autoSend: false }];
  }
  if (field.type === "date") {
    return [
      {
        label: "Today's date",
        value: new Date().toISOString().slice(0, 10),
        autoSend: true,
      },
    ];
  }
  return field.placeholder
    ? [{ label: `e.g. ${field.placeholder}`, value: field.placeholder, autoSend: false }]
    : [];
}

export function AiInterviewMode({
  form,
  password,
  initialValues,
  initialEmail = "",
  onValuesChange,
  ticket,
  onSwitchToClassic,
}: AiInterviewModeProps) {
  const orderedFields = useMemo(
    () => [...form.fields].sort((a, b) => a.order - b.order),
    [form.fields],
  );

  const [answers, setAnswers] = useState<Record<string, any>>(() => ({ ...(initialValues ?? {}) }));
  const [email, setEmail] = useState<string>(initialEmail);
  const [emailMeCopy, setEmailMeCopy] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [draftInput, setDraftInput] = useState("");
  const [serverReady, setServerReady] = useState(false);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [redirectHref, setRedirectHref] = useState<string | null>(null);
  const [completionTimeStart] = useState(() => Date.now());
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastBroadcastRef = useRef("");

  const visibleFields = useMemo(
    () => getVisibleFields(orderedFields, answers),
    [orderedFields, answers],
  );

  const [messages, setMessages] = useState<InterviewMessage[]>(() => [
    {
      role: "assistant",
      content: buildGreeting(form, visibleFields.filter(field => !isAnswered(field, answers[field.id]))),
    },
  ]);

  const interviewMutation = trpc.ai.interviewTurn.useMutation();
  const submitMutation = trpc.form.submitFormResponse.useMutation();

  useEffect(() => {
    if (!onValuesChange) return;
    const snapshot = JSON.stringify({ answers, email });
    if (snapshot === lastBroadcastRef.current) return;
    lastBroadcastRef.current = snapshot;
    onValuesChange(answers, email);
  }, [answers, email, onValuesChange]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, interviewMutation.isPending]);

  const requiredFields = visibleFields.filter((f) => f.required);
  const capturedRequiredCount = requiredFields.filter((f) => isAnswered(f, answers[f.id])).length;
  const emailSatisfied = !form.requireEmail || Boolean(email.trim());
  const totalRequired = requiredFields.length + (form.requireEmail ? 1 : 0);
  const completedRequired = capturedRequiredCount + (form.requireEmail && email.trim() ? 1 : 0);
  const progressPct = totalRequired > 0 ? Math.round((completedRequired / totalRequired) * 100) : 100;

  const missingRequired = requiredFields.filter((f) => !isAnswered(f, answers[f.id]));
  const allRequiredCaptured = missingRequired.length === 0 && emailSatisfied;
  const readyToConfirm = (serverReady && allRequiredCaptured) || (orderedFields.length > 0 && allRequiredCaptured);

  const nextUnansweredField =
    missingRequired[0] ?? visibleFields.find((f) => !isAnswered(f, answers[f.id]));
  const starterChips = buildStarterChips(nextUnansweredField);

  const sendMessage = async (rawText: string) => {
    const userMessage = rawText.trim();
    if (!userMessage || interviewMutation.isPending) return;

    const priorHistory = messages.slice(-28);
    setDraftInput("");
    setSubmitError(null);
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);

    try {
      const result = await interviewMutation.mutateAsync({
        slug: form.slug,
        password: password || undefined,
        history: priorHistory,
        userMessage,
        currentAnswers: answers,
        respondentEmail: email.trim() || undefined,
      });

      const mergedAnswers = { ...answers, ...(result.extractedAnswers ?? {}) };
      setAnswers(mergedAnswers);
      if (result.extractedEmail) {
        setEmail(result.extractedEmail);
      }
      setServerReady(Boolean(result.readyToConfirm));
      setFallbackNote(result.usedFallback ? result.note || "Using quick local matching while AI is unavailable." : null);
      setValidationErrors({});
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: result.assistantMessage },
      ]);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not process that message. Please try again.";
      setFallbackNote("AI chat hit a temporary issue. You can keep editing fields directly or switch to Classic Form.");
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `${message} You can also tap any field chip above to enter an answer directly.` },
      ]);
    }
  };

  const updateInlineValue = (fieldId: string, nextValue: any) => {
    setAnswers((prev) => ({ ...prev, [fieldId]: nextValue }));
    setSubmitError(null);
    setValidationErrors((prev) => {
      if (!(fieldId in prev)) return prev;
      const copy = { ...prev };
      delete copy[fieldId];
      return copy;
    });
  };

  const handleConfirmSubmit = async () => {
    setSubmitError(null);
    const candidate: Record<string, any> = {
      emailMeCopy,
      respondentEmail: email.trim(),
      ...Object.fromEntries(
        orderedFields.map((field) => [
          field.id,
          answers[field.id] !== undefined
            ? answers[field.id]
            : field.type === "multi_select"
              ? []
              : field.type === "checkbox"
                ? false
                : field.type === "rating"
                  ? undefined
                  : "",
        ]),
      ),
    };

    const schema = buildFormSchema(form, candidate);
    const parsed = schema.safeParse(candidate);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !errs[key]) errs[key] = issue.message;
      }
      setValidationErrors(errs);
      setSubmitError("Please fix the highlighted answers before submitting.");
      return;
    }

    try {
      const packedAnswers: Array<{ fieldId: string; value: any }> = [];
      for (const field of visibleFields) {
        const val = parsed.data[field.id];
        if (val !== undefined && val !== null && val !== "") {
          packedAnswers.push({ fieldId: field.id, value: val });
        }
      }

      const completionTime = Math.round((Date.now() - completionTimeStart) / 1000);
      const res = await submitMutation.mutateAsync({
        formId: form.id,
        ticket,
        password,
        respondentEmail: email.trim() ? email.trim().toLowerCase() : undefined,
        emailMeCopy,
        answers: packedAnswers,
        metadata: {
          ipHash: "respondent-ip-hash",
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown-navigator",
          completionTime,
          referrer: typeof document !== "undefined" ? document.referrer : "",
        },
      });

      if (!res.success) {
        setSubmitError(res.message || "Submission rejected. Please review your answers.");
        return;
      }

      setSubmittedId(res.responseId);
      if (res.redirectUrl) {
        const dest = handoffDestination(res.redirectUrl, res.handoff);
        setRedirectHref(dest);
        toast.success("Response saved! Redirecting…");
        setTimeout(() => {
          if (typeof window !== "undefined") window.location.href = dest;
        }, 1000);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to submit response. Try again.");
    }
  };

  const renderInlineEditor = (field: InterviewField) => {
    const val = answers[field.id];
    if (field.type === "single_select" && field.options?.length) {
      return (
        <div className="r2-inline-option-row">
          {field.options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="r2-inline-option"
              data-selected={val === opt.value ? "true" : undefined}
              onClick={() => updateInlineValue(field.id, opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      );
    }
    if (field.type === "multi_select" && field.options?.length) {
      const selected = Array.isArray(val) ? val : [];
      return (
        <div className="r2-inline-option-row">
          {field.options.map((opt) => {
            const active = selected.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                className="r2-inline-option"
                data-selected={active ? "true" : undefined}
                onClick={() =>
                  updateInlineValue(
                    field.id,
                    active
                      ? selected.filter((item: string) => item !== opt.value)
                      : [...selected, opt.value],
                  )
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      );
    }
    if (field.type === "rating") {
      return (
        <div className="r2-inline-option-row">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className="r2-inline-option"
              data-selected={Number(val) === n ? "true" : undefined}
              onClick={() => updateInlineValue(field.id, n)}
            >
              {n} / 5
            </button>
          ))}
        </div>
      );
    }
    if (field.type === "checkbox") {
      return (
        <label className="inline-flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={Boolean(val)}
            onChange={(e) => updateInlineValue(field.id, e.target.checked)}
          />
          <span>{field.required ? "I confirm" : "Yes"}</span>
        </label>
      );
    }
    if (field.type === "long_text") {
      return (
        <textarea
          rows={3}
          className="r2-inline-input"
          value={val ?? ""}
          placeholder={field.placeholder || "Type your answer…"}
          onChange={(e) => updateInlineValue(field.id, e.target.value)}
        />
      );
    }
    return (
      <input
        type={
          field.type === "email"
            ? "email"
            : field.type === "number"
              ? "number"
              : field.type === "date"
                ? "date"
                : "text"
        }
        className="r2-inline-input"
        value={val ?? ""}
        placeholder={field.placeholder || "Type your answer…"}
        onChange={(e) => updateInlineValue(field.id, e.target.value)}
      />
    );
  };

  if (submittedId) {
    return (
      <div className="r2-confirm-card" role="status" aria-live="polite">
        <div className="r2-confirm-head">
          <span className="r2-interview-avatar">
            <CheckCircle2 size={18} aria-hidden="true" />
          </span>
          <div>
            <h4>Response submitted!</h4>
            <p>
              {form.successMessage || "Thank you for completing this form via AI Interview."}
            </p>
          </div>
        </div>
        <dl style={{ margin: 0 }}>
          <div className="r2-sandbox-answer-row">
            <dt>Reference ID</dt>
            <dd>{submittedId}</dd>
          </div>
        </dl>
        {redirectHref && (
          <button
            type="button"
            className="r2-send-btn"
            onClick={() => {
              if (typeof window !== "undefined") window.location.href = redirectHref;
            }}
          >
            Continue to next step
          </button>
        )}
      </div>
    );
  }

  const editingField = editingFieldId
    ? visibleFields.find((field) => field.id === editingFieldId) ?? null
    : null;

  return (
    <div className="r2-interview" aria-label="AI Interview Mode">
      <div className="r2-interview-header">
        <div className="r2-interview-title-group">
          <span className="r2-interview-avatar" aria-hidden="true">
            <Sparkles size={17} />
          </span>
          <div>
            <h3>AI Interview Assistant</h3>
            <p>Answer naturally — one field at a time or all at once.</p>
          </div>
        </div>
        <button
          type="button"
          className="r2-interview-switch-btn"
          onClick={() => onSwitchToClassic(answers, email)}
        >
          <ArrowRightLeft size={13} aria-hidden="true" />
          Switch to Classic Form
        </button>
      </div>

      <div className="r2-capture-strip" aria-label="Captured answers progress">
        <div className="r2-capture-strip-head">
          <span>
            {completedRequired} of {totalRequired} required captured
          </span>
          <span>{progressPct}%</span>
        </div>
        <div className="r2-capture-progress" aria-hidden="true">
          <span style={{ width: `${progressPct}%` }} />
        </div>
        <div className="r2-capture-chips">
          {(form.requireEmail || form.notifyRespondent) && (
            <button
              type="button"
              className="r2-capture-chip"
              data-captured={email.trim() ? "true" : undefined}
              data-editing={editingFieldId === "__email__" ? "true" : undefined}
              onClick={() =>
                setEditingFieldId((prev) => (prev === "__email__" ? null : "__email__"))
              }
            >
              {email.trim() ? (
                <CheckCircle2 size={12} aria-hidden="true" />
              ) : (
                <Circle size={12} aria-hidden="true" />
              )}
              <span>Email{form.requireEmail ? " *" : ""}</span>
              {email.trim() && <span className="r2-capture-chip-val">· {email}</span>}
            </button>
          )}
          {visibleFields.map((field) => {
            const captured = isAnswered(field, answers[field.id]);
            return (
              <button
                key={field.id}
                type="button"
                className="r2-capture-chip"
                data-captured={captured ? "true" : undefined}
                data-editing={editingFieldId === field.id ? "true" : undefined}
                onClick={() =>
                  setEditingFieldId((prev) => (prev === field.id ? null : field.id))
                }
              >
                {captured ? (
                  <CheckCircle2 size={12} aria-hidden="true" />
                ) : (
                  <Circle size={12} aria-hidden="true" />
                )}
                <span>
                  {field.label || "Untitled"}
                  {field.required ? " *" : ""}
                </span>
                {captured && (
                  <span className="r2-capture-chip-val">
                    · {formatAnswer(field, answers[field.id])}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {editingFieldId === "__email__" && (
          <div className="r2-inline-editor">
            <div className="r2-inline-editor-head">
              <label htmlFor="r2-interview-email-inline">
                Email address{form.requireEmail ? " *" : ""}
              </label>
              <button
                type="button"
                className="r2-preview-action-btn"
                aria-label="Close email editor"
                onClick={() => setEditingFieldId(null)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
            <input
              id="r2-interview-email-inline"
              type="email"
              className="r2-inline-input"
              value={email}
              placeholder="you@example.com"
              onChange={(e) => {
                setEmail(e.target.value);
                setValidationErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.respondentEmail;
                  return copy;
                });
              }}
            />
          </div>
        )}

        {editingField && (
          <div className="r2-inline-editor">
            <div className="r2-inline-editor-head">
              <span>
                Edit: {editingField.label}
                {editingField.required ? " *" : ""}
              </span>
              <button
                type="button"
                className="r2-preview-action-btn"
                aria-label="Close answer editor"
                onClick={() => setEditingFieldId(null)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
            {renderInlineEditor(editingField)}
            {validationErrors[editingField.id] && (
              <p className="r2-preview-inline-error" role="alert">
                <AlertCircle size={13} aria-hidden="true" />
                {validationErrors[editingField.id]}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="r2-chat-log" role="log" aria-live="polite" aria-label="Interview conversation">
        {messages.map((msg, index) => (
          <div key={`${msg.role}-${index}`} className="r2-bubble-row" data-role={msg.role}>
            <span className="r2-bubble-author">
              {msg.role === "assistant" ? "AxeForm Assistant" : "You"}
            </span>
            <div className="r2-bubble">{msg.content}</div>
          </div>
        ))}
        {interviewMutation.isPending && (
          <div className="r2-bubble-row" data-role="assistant" aria-label="Assistant is typing">
            <span className="r2-bubble-author">AxeForm Assistant</span>
            <div className="r2-typing">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {fallbackNote && (
        <div className="r2-fallback-notice" role="status">
          <AlertCircle size={13} aria-hidden="true" />
          <span>{fallbackNote}</span>
        </div>
      )}

      {starterChips.length > 0 && !readyToConfirm && (
        <div className="r2-starter-chips">
          <span className="r2-starter-label">Quick reply:</span>
          {starterChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="r2-starter-chip"
              disabled={interviewMutation.isPending}
              onClick={() => {
                if (chip.autoSend) void sendMessage(chip.value);
                else setDraftInput(chip.value);
              }}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      <form
        className="r2-interview-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void sendMessage(draftInput);
        }}
      >
        <textarea
          rows={1}
          aria-label="Reply to AI interview assistant"
          placeholder="Type your answer here… (Enter to send, Shift+Enter for new line)"
          value={draftInput}
          disabled={interviewMutation.isPending}
          onChange={(e) => setDraftInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void sendMessage(draftInput);
            }
          }}
        />
        <button
          type="submit"
          className="r2-send-btn"
          disabled={!draftInput.trim() || interviewMutation.isPending}
        >
          {interviewMutation.isPending ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Send size={14} aria-hidden="true" />
          )}
          Send
        </button>
      </form>

      {readyToConfirm && (
        <div className="r2-confirm-card" aria-label="Review and submit confirmation">
          <div className="r2-confirm-head">
            <span className="r2-interview-avatar">
              <CheckCircle2 size={17} aria-hidden="true" />
            </span>
            <div>
              <h4>Review & Submit Confirmation</h4>
              <p>Everything required is captured. Tweak any answer below before submitting.</p>
            </div>
          </div>

          <div className="r2-confirm-list">
            {(form.requireEmail || form.notifyRespondent) && (
              <div className="r2-confirm-item">
                <label htmlFor="r2-confirm-email">
                  Email address{form.requireEmail ? " *" : " (optional for receipt)"}
                </label>
                <input
                  id="r2-confirm-email"
                  type="email"
                  className="r2-inline-input"
                  value={email}
                  placeholder="you@example.com"
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setValidationErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.respondentEmail;
                      return copy;
                    });
                  }}
                />
                {validationErrors.respondentEmail && (
                  <p className="r2-preview-inline-error" role="alert">
                    <AlertCircle size={12} aria-hidden="true" />
                    {validationErrors.respondentEmail}
                  </p>
                )}
                {form.notifyRespondent && !form.requireEmail && (
                  <label className="inline-flex items-center gap-2 mt-1 text-xs">
                    <input
                      type="checkbox"
                      checked={emailMeCopy}
                      onChange={(e) => setEmailMeCopy(e.target.checked)}
                    />
                    <span>Email me a copy of my response</span>
                  </label>
                )}
              </div>
            )}

            {visibleFields.map((field) => (
              <div key={field.id} className="r2-confirm-item">
                <div className="r2-confirm-item-row">
                  <span className="r2-confirm-item-label">
                    {field.label}
                    {field.required ? " *" : ""}
                  </span>
                  <button
                    type="button"
                    className="r2-preview-action-btn"
                    aria-label={`Edit ${field.label}`}
                    onClick={() =>
                      setEditingFieldId((prev) => (prev === field.id ? null : field.id))
                    }
                  >
                    <PencilLine size={12} aria-hidden="true" />
                    Edit
                  </button>
                </div>
                {editingFieldId === field.id ? (
                  renderInlineEditor(field)
                ) : (
                  <span className="r2-confirm-item-value">
                    {formatAnswer(field, answers[field.id])}
                  </span>
                )}
                {validationErrors[field.id] && (
                  <p className="r2-preview-inline-error" role="alert">
                    <AlertCircle size={12} aria-hidden="true" />
                    {validationErrors[field.id]}
                  </p>
                )}
              </div>
            ))}
          </div>

          {submitError && (
            <div className="r2-sandbox-error-banner" role="alert">
              <AlertCircle size={14} aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="r2-confirm-actions">
            <button
              type="button"
              className="r2-interview-switch-btn"
              onClick={() => onSwitchToClassic(answers, email)}
            >
              Switch to Classic Form
            </button>
            <button
              type="button"
              className="r2-send-btn"
              disabled={submitMutation.isPending}
              onClick={() => void handleConfirmSubmit()}
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  Submitting…
                </>
              ) : (
                <>Confirm & Submit Response</>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
