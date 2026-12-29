import { DEFAULT_FORM_COPY, type FormDesign } from "@repo/trpc/shared/design";
import { fieldDesignStyle } from "./custom-form-frame";
import { Heart } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  buildFormSchema,
  getFirstInvalidStep,
  getVisibleFields,
  resolveVisibleStep,
} from "./form-validation";
import { Anchor, CheckCircle2, Compass, Loader2, Sparkles, Shield } from "lucide-react";
import { trpc } from "~/trpc/client";
import { toast } from "sonner";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { ProfessionalInput } from "./professional-theme";
import { BatLogo } from "~/components/ui/bat-logo";
import {
  ThemedInput,
  ThemedTextarea,
  ThemedSelect,
  ThemedMultiSelect,
  ThemedCheckbox,
  ThemedRating,
  ThemedDate,
} from "./themed-inputs";

// Option interface for select dropdowns
interface Option {
  id?: string;
  label: string;
  value: string;
}

// Field interface from backend
interface FormField {
  id: string;
  type:
    | "short_text"
    | "long_text"
    | "email"
    | "number"
    | "single_select"
    | "multi_select"
    | "checkbox"
    | "rating"
    | "date"
    | string;
  label: string;
  placeholder?: string | null;
  required: boolean;
  order: number;
  options?: Option[];
  validations?: any;
}

export interface FormRendererForm {
  id: string;
  title: string;
  description: string | null;
  submitButtonText: string | null;
  successMessage: string | null;
  redirectUrl: string | null;
  requireEmail: boolean;
  fields: FormField[];
  themeName?: string;
  themeConfig?: FormDesign | null;
  notifyRespondent?: boolean;
  isMultiPage?: boolean;
  interviewEnabled?: boolean;
}

export function handoffDestination(
  redirectUrl: string,
  handoff: { ticket: string; target: string; values: Record<string,unknown> } | null,
): string {
  if (!handoff || !redirectUrl.startsWith("/f/")) return redirectUrl;
  try {
    sessionStorage.setItem("axeform:next", JSON.stringify({ ...handoff, expires: Date.now() + 1800000 }));
  } catch {
    // Private browsing can disable storage. The next form still works without prefill.
  }
  return redirectUrl;
}

interface FormRendererProps {
  ticket?: string;
  form: FormRendererForm;
  password?: string;
  demo?: boolean;
  initialValues?: Record<string, any>;
  initialEmail?: string;
  onValuesChange?: (values: Record<string, any>, email: string) => void;
}

export function FormRenderer({
  form,
  password,
  ticket,
  demo = false,
  initialValues,
  initialEmail,
  onValuesChange,
}: FormRendererProps) {
  const themeName = form.themeName || "wano";
  const customCopy = themeName === "custom" ? form.themeConfig?.copy : undefined;
  const isStark = themeName === "stark";
  const isBatman = themeName === "batman";
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [successResponseId, setSuccessResponseId] = useState("");
  const [completionTimeStart] = useState(() => Date.now());
  const [currentStep, setCurrentStep] = useState(0);

  const submitMutation = trpc.form.submitFormResponse.useMutation();

  type FormValues = Record<string, any>;

  const {
    control,
    handleSubmit,
    register,
    watch,
    trigger,
    formState: { errors },
  } = useForm<FormValues>({
    mode: "onChange",
    resolver: (values, context, options) =>
      zodResolver(buildFormSchema(form, values, customCopy))(values, context, options),
    defaultValues: {
      emailMeCopy: false,
      respondentEmail: initialEmail || "",
      ...Object.fromEntries(
        form.fields.map((field) => [
          field.id,
          initialValues && initialValues[field.id] !== undefined
            ? initialValues[field.id]
            : field.type === "multi_select"
              ? []
              : field.type === "checkbox"
                ? false
                : field.type === "rating"
                  ? undefined
                  : "",
        ]),
      ),
    } as any,
  });

  // Watch all values to resolve Observation Haki (conditional logic branching)
  const watchedValues = watch();
  const submittedRedirectRef = useRef<string | null>(null);
  const onValuesChangeRef = useRef(onValuesChange);
  const lastBroadcastRef = useRef<string>("");
  useLayoutEffect(() => {
    onValuesChangeRef.current = onValuesChange;
  });
  useEffect(() => {
    const cb = onValuesChangeRef.current;
    if (!cb) return;
    const fieldValues: Record<string, any> = {};
    for (const field of form.fields) {
      const value = watchedValues[field.id];
      if (value !== undefined) fieldValues[field.id] = value;
    }
    const email =
      typeof watchedValues.respondentEmail === "string" ? watchedValues.respondentEmail : "";
    const snapshot = JSON.stringify({ fieldValues, email });
    if (snapshot === lastBroadcastRef.current) return;
    lastBroadcastRef.current = snapshot;
    cb(fieldValues, email);
  });

  const visibleFields = getVisibleFields(form.fields, watchedValues);

  // Helper to render type-specific inputs cleanly
  const renderFieldInput = (field: FormField, val: any, onChange: any, onBlur: any) => {
    switch (field.type) {
      case "short_text":
        return (
          <ThemedInput
            label={field.label}
            placeholder={field.placeholder || ""}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={val || ""}
            onChange={onChange}
            onBlur={onBlur}
          />
        );

      case "long_text":
        return (
          <ThemedTextarea
            label={field.label}
            placeholder={field.placeholder || ""}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={val || ""}
            onChange={onChange}
            onBlur={onBlur}
          />
        );

      case "email":
        return (
          <ThemedInput
            type="email"
            label={field.label}
            placeholder={field.placeholder || ""}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={val || ""}
            onChange={onChange}
            onBlur={onBlur}
          />
        );

      case "number":
        return (
          <ThemedInput
            type="number"
            label={field.label}
            placeholder={field.placeholder || ""}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={val === undefined || val === null ? "" : val}
            onChange={onChange}
            onBlur={onBlur}
          />
        );

      case "single_select":
        return (
          <ThemedSelect
            label={field.label}
            options={field.options || []}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={val || ""}
            onChange={onChange}
          />
        );

      case "multi_select":
        return (
          <ThemedMultiSelect
            label={field.label}
            options={field.options || []}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={val || []}
            onChange={onChange}
          />
        );

      case "checkbox":
        return (
          <ThemedCheckbox
            label={field.label}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={!!val}
            onChange={onChange}
          />
        );

      case "rating":
        return (
          <ThemedRating
            label={field.label}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={Number(val || 0)}
            onChange={onChange}
          />
        );

      case "date":
        return (
          <ThemedDate
            label={field.label}
            required={field.required}
            themeName={themeName}
            error={errors[field.id]?.message as string}
            value={val || ""}
            onChange={onChange}
            onBlur={onBlur}
          />
        );

      default:
        return (
          <p
            className={cn(
              "text-xs",
              isStark ? "text-red-400 font-mono" : "text-wano-crimson font-heading",
            )}
          >
            {isStark
              ? `Unknown telemetry channel: ${field.type}`
              : `Unknown field type: ${field.type}`}
          </p>
        );
    }
  };

  // 3. LOG POSE COMPASS PROGRESS GAUGE
  // Count visible fields that have been answered
  const computeProgress = () => {
    let answeredCount = 0;
    let totalCount = visibleFields.length;

    if (form.requireEmail && watchedValues["respondentEmail"]) {
      answeredCount++;
      totalCount++;
    } else if (form.requireEmail) {
      totalCount++;
    }

    visibleFields.forEach((field) => {
      const val = watchedValues[field.id];
      const isBlank =
        val === undefined ||
        val === null ||
        val === "" ||
        (field.type === "checkbox" && val === false) ||
        (Array.isArray(val) && val.length === 0);

      if (!isBlank) {
        answeredCount++;
      }
    });

    if (totalCount === 0) return 0;
    return Math.min(100, Math.round((answeredCount / totalCount) * 100));
  };

  const stepsCount = visibleFields.length + (form.requireEmail ? 1 : 0);
  const safeCurrentStep = Math.min(currentStep, Math.max(0, stepsCount - 1));
  const stepIds = [
    ...(form.requireEmail ? ["respondentEmail"] : []),
    ...visibleFields.map((field) => field.id),
  ];
  const stepKey = JSON.stringify(stepIds);
  const previousSteps = useRef({ key: stepKey, ids: stepIds, index: safeCurrentStep });
  useLayoutEffect(() => {
    const previous = previousSteps.current;
    const ids = JSON.parse(stepKey) as string[];
    const nextIndex =
      previous.key === stepKey
        ? safeCurrentStep
        : resolveVisibleStep(previous.ids, ids, previous.index);
    previousSteps.current = { key: stepKey, ids, index: nextIndex };
    if (nextIndex !== currentStep) setCurrentStep(nextIndex);
  }, [stepKey, currentStep, safeCurrentStep]);

  const progressPercent = form.isMultiPage
    ? stepsCount > 0
      ? Math.round(((safeCurrentStep + 1) / stepsCount) * 100)
      : 0
    : computeProgress();

  const handleNext = async (event?: React.SyntheticEvent) => {
    // Advancing may replace this button with Submit before the click's default action runs.
    event?.preventDefault();
    if (form.requireEmail && safeCurrentStep === 0) {
      const isValid = await trigger("respondentEmail");
      if (isValid) {
        setCurrentStep(safeCurrentStep + 1);
      }
    } else {
      const activeFieldIdx = form.requireEmail ? safeCurrentStep - 1 : safeCurrentStep;
      const activeField = visibleFields[activeFieldIdx];
      if (activeField) {
        const isValid = await trigger(activeField.id);
        if (isValid) {
          setCurrentStep(safeCurrentStep + 1);
        }
      }
    }
  };

  // 4. SUBMIT ACTION
  const onSubmit = async (values: FormValues) => {
    if (demo) {
      setIsSubmitted(true);
      return;
    }
    try {
      const answers: Array<{ fieldId: string; value: any }> = [];

      // Pack answers only for fields that are visible/active
      visibleFields.forEach((field) => {
        const val = values[field.id];
        if (val !== undefined && val !== null && val !== "") {
          answers.push({
            fieldId: field.id,
            value: val,
          });
        }
      });

      const completionTime = Math.round((Date.now() - completionTimeStart) / 1000);
      const respondentEmailValue = (values as { respondentEmail?: unknown }).respondentEmail;
      const emailMeCopyValue = (values as { emailMeCopy?: unknown }).emailMeCopy;

      const result = await submitMutation.mutateAsync({
        formId: form.id,
        ticket,
        password,
        respondentEmail:
          typeof respondentEmailValue === "string" && respondentEmailValue
            ? respondentEmailValue.toLowerCase()
            : undefined,
        emailMeCopy: !!emailMeCopyValue,
        answers,
        metadata: {
          ipHash: "respondent-ip-hash",
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown-navigator",
          completionTime,
          referrer: typeof document !== "undefined" ? document.referrer : "",
        },
      });

      if (result.success) {
        setIsSubmitted(true);
        setSuccessResponseId(result.responseId);

        // Auto-redirect if designated
        if (result.redirectUrl) {
          const destination = handoffDestination(result.redirectUrl, result.handoff);
          submittedRedirectRef.current = destination;
          if (!customCopy) toast.success("Response saved. Opening the next page…");
          setTimeout(() => {
            if (typeof window !== "undefined") {
              window.location.href = destination;
            }
          }, 1000);
        }
      } else {
        toast.error(
          customCopy?.submitError || result.message || "Submission rejected by the backend.",
        );
      }
    } catch (err: any) {
      console.error(err);
      toast.error(
        customCopy?.submitError || err.message || "Could not submit your answers. Please try again.",
      );
    }
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    if (form.isMultiPage && safeCurrentStep < stepsCount - 1) {
      event.preventDefault();
      void handleNext();
    } else {
      void handleSubmit(onSubmit, (submissionErrors) => {
        if (customCopy?.invalidFields) toast.error(customCopy.invalidFields);
        if (!form.isMultiPage) return;
        const invalidStep = getFirstInvalidStep(
          visibleFields.map((field) => field.id),
          submissionErrors,
          form.requireEmail,
        );
        if (invalidStep !== undefined) setCurrentStep(invalidStep);
      })(event);
    }
  };

  const isPending = submitMutation.isPending;

  // Presentation-only branch: shares the original schema, state, submission, and navigation.
  if (isStark || isBatman || themeName === "custom") {
    const design = themeName === "custom" ? form.themeConfig : null;
    if (isSubmitted)
      return (
        <div className="professional-success" role="status">
          <span className="professional-success-icon">
            {design?.states.successIcon === "heart" ? (
              <Heart size={30} />
            ) : design?.states.successIcon === "sparkles" ? (
              <Sparkles size={30} />
            ) : (
              <CheckCircle2 size={30} />
            )}
          </span>
          <span className="professional-eyebrow">
            {customCopy?.responseReceived || "RESPONSE RECEIVED"}
          </span>
          <h2>{design?.states.successHeading || "Thank you for sharing."}</h2>
          <p>
            {design?.states.successMessage ||
              form.successMessage ||
              "Your response has been submitted successfully."}
          </p>
          {submittedRedirectRef.current && (
            <button
              className="professional-submit"
              onClick={() => {
                window.location.href = submittedRedirectRef.current!;
              }}
            >
              {submittedRedirectRef.current.startsWith("/f/") ? "Continue to the next form" : customCopy?.successAction || "Continue"}
            </button>
          )}
          {successResponseId && <span className="professional-receipt">
            {customCopy?.reference || "Reference"}: {successResponseId}
          </span>}
        </div>
      );
    const showEmail = form.requireEmail && (!form.isMultiPage || safeCurrentStep === 0);
    const activeIndex = form.requireEmail ? safeCurrentStep - 1 : safeCurrentStep;
    const displayedFields = form.isMultiPage
      ? visibleFields.filter((_, index) => index === activeIndex)
      : visibleFields;
    return (
      <form onSubmit={handleFormSubmit} className="professional-question-form" noValidate>
        <div className="professional-progress">
          <div>
            <span>
              {form.isMultiPage
                ? customCopy
                  ? `${customCopy.response} ${safeCurrentStep + 1} / ${Math.max(1, stepsCount)}`
                  : `Step ${safeCurrentStep + 1} of ${Math.max(1, stepsCount)}`
                : customCopy?.response || "Your response"}
            </span>
            <span>
              {customCopy
                ? `${customCopy.answerProgress}: ${progressPercent}%`
                : `${progressPercent}% complete`}
            </span>
          </div>
          <progress
            value={progressPercent}
            max={100}
            aria-label={customCopy?.answerProgress || "Form completion"}
          />
          {design?.progress.style === "steps" && (
            <div className="custom-progress-track" aria-hidden="true">
              {Array.from(
                {
                  length: Math.max(
                    1,
                    Math.min(12, form.isMultiPage ? stepsCount : visibleFields.length),
                  ),
                },
                (_, index) => (
                  <span
                    key={index}
                    data-complete={
                      ((index + 1) /
                        Math.max(1, form.isMultiPage ? stepsCount : visibleFields.length)) *
                        100 <=
                      progressPercent
                    }
                  />
                ),
              )}
            </div>
          )}
        </div>
        {showEmail && (
          <ProfessionalInput
            label={customCopy?.respondentEmail || "Email address"}
            type="email"
            placeholder={customCopy?.emailPlaceholder || "you@example.com"}
            required
            error={errors.respondentEmail?.message as string}
            {...register("respondentEmail")}
          />
        )}
        {displayedFields.map((field) => (
          <div
            key={field.id}
            className="professional-question"
            style={fieldDesignStyle(design?.fieldOverrides[field.id])}
          >
            <Controller
              control={control}
              name={field.id as any}
              render={({ field: { onChange, onBlur, value } }) =>
                renderFieldInput(field, value, onChange, onBlur)
              }
            />
          </div>
        ))}
        {form.fields.length === 0 && (
          <p className="professional-empty">
            {customCopy?.emptyForm || "This form has no questions yet."}
          </p>
        )}
        {form.notifyRespondent && (!form.isMultiPage || safeCurrentStep === stepsCount - 1) && (
          <div className="professional-copy-panel">
            <Controller
              control={control}
              name="emailMeCopy"
              render={({ field }) => (
                <label className="professional-checkbox">
                  <input
                    type="checkbox"
                    checked={!!field.value}
                    onChange={(e) => field.onChange(e.target.checked)}
                  />
                  <span>{customCopy?.emailCopy || "Email me a copy of my response"}</span>
                </label>
              )}
            />
            {!form.requireEmail && !!watch("emailMeCopy") && (
              <ProfessionalInput
                label={customCopy?.respondentEmail || "Email address"}
                type="email"
                placeholder={customCopy?.emailPlaceholder || "you@example.com"}
                required
                error={errors.respondentEmail?.message as string}
                {...register("respondentEmail")}
              />
            )}
          </div>
        )}
        <div className="professional-form-actions">
          <span>* {customCopy?.requiredHint || "Required fields"}</span>
          <div>
            {form.isMultiPage && safeCurrentStep > 0 && (
              <button
                type="button"
                className="professional-back"
                onClick={() => setCurrentStep(safeCurrentStep - 1)}
              >
                {customCopy?.back || "Back"}
              </button>
            )}
            {form.isMultiPage && safeCurrentStep < stepsCount - 1 ? (
              <button type="button" className="professional-submit" onClick={handleNext}>
                {customCopy?.next || "Continue"} <span aria-hidden="true">→</span>
              </button>
            ) : (
              <button
                type="submit"
                className="professional-submit"
                disabled={isPending || form.fields.length === 0}
              >
                {isPending ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    {customCopy?.submitting || "Submitting…"}
                  </>
                ) : (
                  <>
                    {customCopy?.submit && customCopy.submit !== DEFAULT_FORM_COPY.submit
                      ? customCopy.submit
                      : form.submitButtonText || customCopy?.submit || "Submit response"}
                    <span aria-hidden="true">→</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </form>
    );
  }

  // SUCCESS CHEST TEMPLATE VIEW
  if (isSubmitted) {
    return (
      <div
        className={cn(
          "text-center py-16 px-6 max-w-xl mx-auto space-y-8 animate-scale-in",
          isBatman ? "font-sans" : isStark && "font-mono",
        )}
      >
        {/* Glowing floating reactor / treasure chest container */}
        <div className="relative w-44 h-44 mx-auto flex items-center justify-center">
          {isBatman ? (
            <>
              <div className="absolute inset-0 bg-[#F5B921]/15 rounded-full blur-3xl animate-pulse pointer-events-none" />
              <div
                className="absolute -inset-2 bg-gradient-to-tr from-[#F5B921] to-amber-600 rounded-full opacity-10 animate-spin"
                style={{ animationDuration: "12s" }}
              />
              <div className="relative z-10 animate-bounce" style={{ animationDuration: "3.5s" }}>
                <BatLogo className="w-32 h-32" glow />
                <Sparkles className="absolute -top-1 -right-1 w-6 h-6 text-[#F5B921] animate-pulse" />
              </div>
            </>
          ) : isStark ? (
            <>
              <div className="absolute inset-0 bg-[#00f0ff]/15 rounded-full blur-3xl animate-pulse pointer-events-none" />
              <div
                className="absolute -inset-2 bg-gradient-to-tr from-[#00f0ff] to-[#0080ff] rounded-full opacity-10 animate-spin"
                style={{ animationDuration: "12s" }}
              />
              <div className="relative z-10 animate-bounce" style={{ animationDuration: "3.5s" }}>
                <svg
                  viewBox="0 0 100 100"
                  className="w-32 h-32 fill-none stroke-[#00f0ff] drop-shadow-[0_0_15px_rgba(0,240,255,0.6)]"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="45"
                    stroke="#00f0ff"
                    strokeWidth="1.5"
                    strokeDasharray="6,4"
                    className="animate-spin"
                    style={{ animationDuration: "40s" }}
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    stroke="#00f0ff"
                    strokeWidth="1"
                    strokeDasharray="2,2"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="28"
                    stroke="#00f0ff"
                    strokeWidth="4"
                    strokeDasharray="12,4"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="16"
                    stroke="#00f0ff"
                    strokeWidth="1"
                    strokeDasharray="4,4"
                  />
                  <circle cx="50" cy="50" r="8" className="fill-[#00f0ff] animate-pulse" />
                  <path
                    d="M50 14l6 12h-12zM50 86l6-12h-12zM14 50l12 6v-12zM86 50l-12 6v-12z"
                    fill="#00f0ff"
                  />
                </svg>
                <Sparkles className="absolute -top-1 -right-1 w-6 h-6 text-[#00f0ff] animate-pulse" />
              </div>
            </>
          ) : (
            <>
              <div className="absolute inset-0 bg-wano-gold/15 rounded-full blur-3xl animate-pulse pointer-events-none" />
              <div
                className="absolute -inset-2 bg-gradient-to-tr from-wano-crimson to-wano-gold rounded-full opacity-10 animate-spin"
                style={{ animationDuration: "8s" }}
              />
              <div className="relative z-10 animate-bounce" style={{ animationDuration: "3s" }}>
                <svg
                  viewBox="0 0 100 100"
                  className="w-32 h-32 fill-wano-gold drop-shadow-[0_0_15px_rgba(201,168,76,0.5)]"
                >
                  <path
                    d="M15 45c0-10 8-18 18-18h34c10 0 18 8 18 18v10H15V45z"
                    className="fill-wano-gold/80"
                  />
                  <path
                    d="M10 55h80v25c0 5-4 10-10 10H20c-6 0-10-5-10-10V55z"
                    className="fill-wano-gold"
                  />
                  <rect x="45" y="45" width="10" height="18" rx="2" className="fill-wano-crimson" />
                  <circle cx="50" cy="54" r="2.5" className="fill-wano-gold" />
                  <path
                    d="M10 55h8v8h-8v-8z M82 55h8v8h-8v-8z M10 82h8v8h-8v-8z M82 82h8v8h-8v-8z"
                    className="fill-wano-gold-light opacity-50"
                  />
                </svg>
                <Sparkles className="absolute -top-1 -right-1 w-6 h-6 text-wano-gold animate-pulse" />
              </div>
            </>
          )}
        </div>

        <div className="space-y-4">
          <h2
            className={cn(
              "text-3xl font-bold tracking-wide flex items-center justify-center gap-2",
              isBatman
                ? "text-[#F5B921] font-sans font-black uppercase tracking-widest"
                : isStark
                  ? "text-[#00f0ff] font-mono"
                  : "text-wano-cream font-heading",
            )}
          >
            {isBatman ? (
              <>
                <svg
                  viewBox="0 0 100 60"
                  className="w-8 h-5 fill-[#F5B921] stroke-[#8B6508] stroke-1 animate-pulse"
                >
                  <path d="M 50,16 C 46,11 43,10 41,10 C 34,10 28,15 12,10 C 6,8 0,12 0,17 C 0,23 6,26 18,28 C 30,30 36,27 41,32 C 43,34 45,40 48,44 C 51,40 53,34 55,32 C 60,27 66,30 78,28 C 90,26 96,23 96,17 C 96,12 90,8 84,10 C 68,15 62,10 55,10 C 53,10 50,11 46,16 Z" />
                </svg>
                SIGNAL SECURED
              </>
            ) : isStark ? (
              <>
                <Shield className="w-8 h-8 text-[#00f0ff] animate-pulse" />
                TRANSMISSION SECURED
              </>
            ) : (
              <>
                <CheckCircle2 className="w-8 h-8 text-fruit-glow animate-pulse" />
                Response submitted
              </>
            )}
          </h2>
          <p
            className={cn(
              "text-sm leading-relaxed max-w-md mx-auto",
              isBatman
                ? "text-zinc-400 font-sans"
                : isStark
                  ? "text-cyan-100/70 font-mono"
                  : "text-wano-cream/70 font-sans",
            )}
          >
            {form.successMessage ||
              (isBatman
                ? "Secure Gotham Com-Link transmission complete: Intel package has been encrypted and stored in the Batcomputer mainframe."
                : isStark
                  ? "Stark secure network interface: Data package compiled, encrypted, and successfully stored in database storage cores."
                  : "Thank you! We received your answers.")}
          </p>
        </div>

        {submittedRedirectRef.current && (
          <div className="pt-4 animate-pulse">
            <Button
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.location.href = submittedRedirectRef.current!;
                }
              }}
              className={cn(
                "flex items-center gap-2 mx-auto rounded-xl",
                isBatman
                  ? "bg-[#F5B921] hover:bg-[#F5B921]/90 hover:shadow-[0_0_15px_rgba(245,185,33,0.4)] text-[#0B0C10] font-sans text-xs tracking-wider font-bold"
                  : isStark
                    ? "bg-gradient-to-r from-cyan-500 to-blue-500 hover:shadow-[0_0_15px_rgba(0,240,255,0.4)] text-[#070b13] border border-cyan-300/40 font-mono text-xs tracking-wider font-bold"
                    : "btn-crimson",
              )}
            >
              {isBatman ? (
                <>
                  <svg
                    viewBox="0 0 100 60"
                    className="w-4 h-3 fill-[#0B0C10] stroke-[#0B0C10] stroke-1"
                  >
                    <path d="M 50,16 C 46,11 43,10 41,10 C 34,10 28,15 12,10 C 6,8 0,12 0,17 C 0,23 6,26 18,28 C 30,30 36,27 41,32 C 43,34 45,40 48,44 C 51,40 53,34 55,32 C 60,27 66,30 78,28 C 90,26 96,23 96,17 C 96,12 90,8 84,10 C 68,15 62,10 55,10 C 53,10 50,11 46,16 Z" />
                  </svg>
                  PROCEED TO PORT
                </>
              ) : isStark ? (
                <>
                  <Shield className="w-4 h-4 text-[#070b13]" />
                  PROCEED TO PORT
                </>
              ) : (
                <>
                  <Compass className="w-4 h-4 text-wano-gold" />
                  Continue
                </>
              )}
            </Button>
          </div>
        )}

        <div className="pt-6 border-t border-ocean-surface/20">
          <p
            className={cn(
              "text-[9px] uppercase tracking-widest",
              isBatman
                ? "text-[#F5B921]/40 font-sans"
                : isStark
                  ? "text-[#00f0ff]/40 font-mono"
                  : "text-wano-cream/30 font-mono",
            )}
          >
            Response ID: {successResponseId}
          </p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleFormSubmit} className="space-y-8 animate-fadeIn select-none">
      {/* 1. Log Pose / Telemetry HUD Progress bar */}
      <div
        className={cn(
          "px-5 py-3.5 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md relative overflow-hidden border",
          isBatman
            ? "bg-zinc-950/60 border-zinc-800/80 font-sans text-zinc-100"
            : isStark
              ? "bg-[#0B1528]/50 border-[#00f0ff]/20 font-mono text-cyan-50"
              : "bg-ocean-mid/50 border-ocean-surface/30 text-wano-cream",
        )}
      >
        <div
          className={cn(
            "absolute inset-0 pointer-events-none",
            isBatman
              ? "bg-gradient-to-r from-[#F5B921]/5 to-transparent"
              : isStark
                ? "bg-gradient-to-r from-[#00f0ff]/5 to-transparent"
                : "bg-gradient-to-r from-wano-gold/5 to-transparent",
          )}
        />

        <div className="flex items-center gap-2.5 z-10">
          {isBatman ? (
            <svg
              viewBox="0 0 100 60"
              className="w-6 h-4 fill-[#F5B921] stroke-[#8B6508] stroke-1 shrink-0 animate-pulse"
            >
              <path d="M 50,16 C 46,11 43,10 41,10 C 34,10 28,15 12,10 C 6,8 0,12 0,17 C 0,23 6,26 18,28 C 30,30 36,27 41,32 C 43,34 45,40 48,44 C 51,40 53,34 55,32 C 60,27 66,30 78,28 C 90,26 96,23 96,17 C 96,12 90,8 84,10 C 68,15 62,10 55,10 C 53,10 50,11 46,16 Z" />
            </svg>
          ) : isStark ? (
            <Shield className="w-5 h-5 text-[#00f0ff] shrink-0 animate-pulse" />
          ) : (
            <Compass
              className={cn(
                "w-5 h-5 text-wano-gold shrink-0",
                progressPercent > 0 && "animate-spin",
              )}
              style={{ animationDuration: "15s" }}
            />
          )}
          <span
            className={cn(
              "text-[10px] font-bold uppercase tracking-wider",
              isBatman
                ? "text-[#F5B921] font-sans tracking-widest"
                : isStark
                  ? "text-[#00f0ff] font-mono"
                  : "text-wano-cream/65 font-heading",
            )}
          >
            {isBatman
              ? "BAT-TRACKER SYSTEMS SYNC"
              : isStark
                ? "SYSTEM TELEMETRY SYNCHRONIZED"
                : "Progress"}
          </span>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-64 z-10">
          <div
            className={cn(
              "w-full h-2 rounded-full overflow-hidden border",
              isBatman
                ? "bg-zinc-900 border-zinc-800"
                : isStark
                  ? "bg-[#070b13] border-[#00f0ff]/20"
                  : "bg-ocean-deep border-ocean-surface/60",
            )}
          >
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                isBatman
                  ? "bg-gradient-to-r from-amber-500 to-[#F5B921] shadow-[0_0_8px_rgba(245,185,33,0.4)]"
                  : isStark
                    ? "bg-gradient-to-r from-blue-500 to-[#00f0ff] shadow-[0_0_8px_rgba(0,240,255,0.4)]"
                    : "bg-gradient-to-r from-wano-crimson to-wano-gold shadow-[0_0_8px_rgba(201,168,76,0.3)]",
              )}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span
            className={cn(
              "text-xs font-bold shrink-0",
              isBatman
                ? "text-[#F5B921] font-sans"
                : isStark
                  ? "text-[#00f0ff] font-mono"
                  : "text-wano-gold shrink-0 font-heading",
            )}
          >
            {progressPercent}%
          </span>
        </div>
      </div>

      {/* 2. Questions Canvas */}
      <div className="space-y-6">
        {!form.isMultiPage ? (
          <>
            {/* Email collection wrapper */}
            {form.requireEmail && (
              <div
                className={cn(
                  "p-5 rounded-2xl border space-y-4 transition-all duration-300",
                  isBatman
                    ? "bg-zinc-900/30 border-zinc-800 hover:border-zinc-700"
                    : isStark
                      ? "bg-[#0B1528]/30 border-[#00f0ff]/10 hover:border-[#00f0ff]/30"
                      : "bg-ocean-mid/20 border-ocean-surface/30 hover:border-wano-gold/10",
                )}
              >
                <ThemedInput
                  label={
                    isBatman
                      ? "OPERATOR ACCESS KEY (EMAIL ADDRESS)"
                      : isStark
                        ? "OPERATOR SECURITY IDENTIFICATION (EMAIL)"
                        : "Your email address"
                  }
                  required
                  themeName={themeName}
                  error={errors.respondentEmail?.message as string}
                  placeholder={
                    isBatman
                      ? "e.g. bruce@gotham.com"
                      : isStark
                        ? "e.g. tony@starkindustries.com"
                        : "e.g. luffy@thousandsunny.com"
                  }
                  {...register("respondentEmail")}
                />
              </div>
            )}

            {/* Dynamic Fields List */}
            {visibleFields.map((field) => (
              <div
                key={field.id}
                className={cn(
                  "p-5 rounded-2xl border space-y-4 transition-all duration-300 animate-slide-up",
                  isBatman
                    ? "bg-zinc-900/30 border-zinc-800 hover:border-zinc-700"
                    : isStark
                      ? "bg-[#0B1528]/30 border-[#00f0ff]/10 hover:border-[#00f0ff]/30"
                      : "bg-ocean-mid/20 border-ocean-surface/30 hover:border-wano-gold/10",
                )}
              >
                <Controller
                  control={control}
                  name={field.id as any}
                  render={({ field: { onChange, onBlur, value } }) => {
                    const val = value as any;
                    return renderFieldInput(field, val, onChange, onBlur);
                  }}
                />
              </div>
            ))}
          </>
        ) : (
          /* Multi-Page Experience */
          <div className="space-y-6 min-h-[140px] flex flex-col justify-center">
            {form.requireEmail && safeCurrentStep === 0 ? (
              <div
                className={cn(
                  "p-6 rounded-2xl border space-y-4 transition-all duration-300 animate-scale-in",
                  isBatman
                    ? "bg-zinc-900/30 border-zinc-800 hover:border-zinc-700"
                    : isStark
                      ? "bg-[#0B1528]/30 border-[#00f0ff]/10 hover:border-[#00f0ff]/30"
                      : "bg-ocean-mid/20 border-ocean-surface/30 hover:border-wano-gold/10",
                )}
              >
                <ThemedInput
                  label={
                    isBatman
                      ? "OPERATOR ACCESS KEY (EMAIL ADDRESS)"
                      : isStark
                        ? "OPERATOR SECURITY IDENTIFICATION (EMAIL)"
                        : "Your email address"
                  }
                  required
                  themeName={themeName}
                  error={errors.respondentEmail?.message as string}
                  placeholder={
                    isBatman
                      ? "e.g. bruce@gotham.com"
                      : isStark
                        ? "e.g. tony@starkindustries.com"
                        : "e.g. luffy@thousandsunny.com"
                  }
                  {...register("respondentEmail")}
                />
              </div>
            ) : (
              (() => {
                const activeFieldIdx = form.requireEmail ? safeCurrentStep - 1 : safeCurrentStep;
                const field = visibleFields[activeFieldIdx];
                if (!field) return null;

                return (
                  <div
                    key={field.id}
                    className={cn(
                      "p-6 rounded-2xl border space-y-4 transition-all duration-500 animate-scale-in",
                      isBatman
                        ? "bg-zinc-900/30 border-zinc-800 hover:border-zinc-700"
                        : isStark
                          ? "bg-[#0B1528]/30 border-[#00f0ff]/10 hover:border-[#00f0ff]/30"
                          : "bg-ocean-mid/20 border-ocean-surface/30 hover:border-wano-gold/10",
                    )}
                  >
                    <Controller
                      control={control}
                      name={field.id as any}
                      render={({ field: { onChange, onBlur, value } }) => {
                        const val = value as any;
                        return renderFieldInput(field, val, onChange, onBlur);
                      }}
                    />
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Empty fields condition */}
        {form.fields.length === 0 && (
          <div
            className={cn(
              "text-center py-12 border-2 border-dashed rounded-2xl",
              isBatman
                ? "bg-zinc-950/10 border-zinc-800 text-zinc-500 font-sans"
                : isStark
                  ? "bg-[#0B1528]/10 border-[#00f0ff]/20 text-cyan-200/30 font-mono"
                  : "bg-ocean-mid/10 border-ocean-surface/60 text-wano-cream/40",
            )}
          >
            {isBatman ? (
              <>
                <svg
                  viewBox="0 0 100 60"
                  className="w-10 h-7 mx-auto fill-zinc-700 stroke-zinc-800 stroke-1 mb-4 animate-pulse"
                >
                  <path d="M 50,16 C 46,11 43,10 41,10 C 34,10 28,15 12,10 C 6,8 0,12 0,17 C 0,23 6,26 18,28 C 30,30 36,27 41,32 C 43,34 45,40 48,44 C 51,40 53,34 55,32 C 60,27 66,30 78,28 C 90,26 96,23 96,17 C 96,12 90,8 84,10 C 68,15 62,10 55,10 C 53,10 50,11 46,16 Z" />
                </svg>
                <p className="text-xs">No encrypted transmission channels detected.</p>
              </>
            ) : isStark ? (
              <>
                <Shield className="w-8 h-8 mx-auto stroke-1 animate-pulse mb-4 text-[#00f0ff]/30" />
                <p className="text-xs">No telemetry fields detected on this HUD interface.</p>
              </>
            ) : (
              <>
                <Compass
                  className="w-8 h-8 mx-auto stroke-1 animate-spin mb-4"
                  style={{ animationDuration: "20s" }}
                />
                <p className="text-xs font-heading">
                  This form has no questions yet.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Email Copy Opt-In Panel */}
      {form.notifyRespondent && (!form.isMultiPage || safeCurrentStep === stepsCount - 1) && (
        <div
          className={cn(
            "p-5 rounded-2xl border space-y-4 transition-all duration-300 animate-slide-up",
            isBatman
              ? "bg-zinc-900/30 border-zinc-800 hover:border-zinc-700"
              : isStark
                ? "bg-[#0B1528]/30 border-[#00f0ff]/10 hover:border-[#00f0ff]/30"
                : "bg-ocean-mid/20 border-ocean-surface/30 hover:border-wano-gold/10",
          )}
        >
          <Controller
            control={control}
            name="emailMeCopy"
            render={({ field: { value: chVal, onChange: chOnChange } }) => (
              <ThemedCheckbox
                label={
                  isBatman
                    ? "TRANSMIT ENCRYPTED SYSTEM BACKUP COPY (EMAIL)"
                    : isStark
                      ? "TRANSMIT DATA BACKUP COPY TO MY SYSTEM DECK (EMAIL)"
                      : "Send a copy of my response log to my email"
                }
                value={!!chVal}
                onChange={chOnChange}
                themeName={themeName}
              />
            )}
          />

          {!form.requireEmail && !!watch("emailMeCopy") && (
            <div className="pt-2 animate-fadeIn">
              <ThemedInput
                label={
                  isBatman
                    ? "RECIPIENT SECURE ACCESS KEY (EMAIL)"
                    : isStark
                      ? "RECIPIENT SYSTEM ACCESS ADDRESS (EMAIL)"
                      : "Your Email Address"
                }
                required
                themeName={themeName}
                error={errors.respondentEmail?.message as string}
                placeholder={
                  isBatman
                    ? "e.g. bruce@gotham.com"
                    : isStark
                      ? "e.g. tony@starkindustries.com"
                      : "e.g. luffy@thousandsunny.com"
                }
                {...register("respondentEmail")}
              />
            </div>
          )}
        </div>
      )}

      {/* 3. Action submission triggers */}
      <div className="pt-4 border-t border-ocean-surface/20 flex flex-col sm:flex-row items-center justify-between gap-4">
        <span
          className={cn(
            "text-[10px] text-center sm:text-left",
            isBatman
              ? "text-[#F5B921]/40 font-sans"
              : isStark
                ? "text-[#00f0ff]/40 font-mono"
                : "text-wano-cream/30 font-mono",
          )}
        >
          Check your answers before submitting.
        </span>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
          {form.isMultiPage && safeCurrentStep > 0 && (
            <Button
              type="button"
              onClick={() => setCurrentStep(safeCurrentStep - 1)}
              className={cn(
                "transition-all duration-300 rounded-xl font-bold px-5 h-12 text-xs flex items-center justify-center gap-2 border select-none hover:scale-[1.02]",
                isBatman
                  ? "bg-zinc-900 border-zinc-800 hover:bg-zinc-800 text-zinc-100 font-sans"
                  : isStark
                    ? "bg-[#0B1528] border-[#00f0ff]/20 hover:bg-[#00f0ff]/10 text-[#00f0ff] font-mono"
                    : "bg-ocean-deep border-ocean-surface hover:bg-ocean-surface/50 text-wano-cream font-heading",
              )}
            >
              Back
            </Button>
          )}

          {form.isMultiPage && safeCurrentStep < stepsCount - 1 ? (
            <Button
              type="button"
              onClick={handleNext}
              className={cn(
                "transition-all duration-300 rounded-xl font-bold px-6 h-12 text-xs flex items-center justify-center gap-2 select-none hover:scale-[1.02] border",
                isBatman
                  ? "bg-[#F5B921] hover:bg-[#F5B921]/90 hover:shadow-[0_0_20px_rgba(245,185,33,0.5)] text-[#0B0C10] font-sans border-[#F5B921]/30"
                  : isStark
                    ? "bg-gradient-to-r from-cyan-500 to-blue-600 hover:shadow-[0_0_20px_rgba(0,240,255,0.5)] text-[#070b13] border-cyan-300/40 font-mono"
                    : "btn-gold font-heading",
              )}
            >
              {isBatman ? "NEXT FIELD" : isStark ? "NEXT TELEMETRY" : "Next step 🧭"}
            </Button>
          ) : (
            <Button
              type="submit"
              disabled={isPending || form.fields.length === 0}
              className={cn(
                "transition-all duration-300",
                isBatman
                  ? "bg-[#F5B921] hover:bg-[#F5B921]/90 hover:shadow-[0_0_20px_rgba(245,185,33,0.5)] text-[#0B0C10] font-sans font-bold px-8 py-3.5 h-12 rounded-xl text-xs flex items-center justify-center gap-2 select-none group tracking-wider uppercase border border-[#F5B921]/30 hover:scale-[1.02]"
                  : isStark
                    ? "bg-gradient-to-r from-cyan-500 to-blue-600 hover:shadow-[0_0_20px_rgba(0,240,255,0.5)] text-[#070b13] font-bold px-8 py-3.5 h-12 rounded-xl text-xs flex items-center justify-center gap-2 select-none group font-mono tracking-wider uppercase border border-cyan-300/40 hover:scale-[1.02]"
                    : "btn-crimson hover:shadow-[0_0_15px_rgba(196,30,58,0.4)] text-wano-cream font-bold px-8 py-3.5 h-12 rounded-xl text-xs flex items-center justify-center gap-2 select-none group font-heading tracking-wider uppercase",
              )}
            >
              {isPending ? (
                isBatman ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#0B0C10]" />
                    TRANSMITTING TO BATCOMPUTER...
                  </>
                ) : isStark ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#070b13]" />
                    TRANSMITTING CORES...
                  </>
                ) : (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-wano-cream" />
                    Submitting…
                  </>
                )
              ) : isBatman ? (
                <>
                  <svg
                    viewBox="0 0 100 60"
                    className="w-4 h-3 fill-[#0B0C10] stroke-[#0B0C10] stroke-1 group-hover:scale-110 transition-transform"
                  >
                    <path d="M 50,16 C 46,11 43,10 41,10 C 34,10 28,15 12,10 C 6,8 0,12 0,17 C 0,23 6,26 18,28 C 30,30 36,27 41,32 C 43,34 45,40 48,44 C 51,40 53,34 55,32 C 60,27 66,30 78,28 C 90,26 96,23 96,17 C 96,12 90,8 84,10 C 68,15 62,10 55,10 C 53,10 50,11 46,16 Z" />
                  </svg>
                  {form.submitButtonText || "TRANSMIT SIGNAL"}
                </>
              ) : isStark ? (
                <>
                  <Shield className="w-3.5 h-3.5 text-[#070b13] group-hover:scale-110 transition-transform" />
                  {form.submitButtonText || "TRANSMIT TELEMETRY"}
                </>
              ) : (
                <>
                  <Anchor className="w-3.5 h-3.5 text-wano-gold group-hover:rotate-12 transition-transform" />
                  {form.submitButtonText || "Send Your Response"} ⚓
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
