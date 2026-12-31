"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { ArrowUp, CornerDownLeft, ImagePlus, Loader2, Sparkles, Square, X } from "lucide-react";
import { AI_PROMPT_LIMIT, type AiMode } from "@repo/trpc/shared/ai";

type Props = {
  language?:string;
  value: string;
  onChange: (value: string) => void;
  mode: AiMode;
  onModeChange: (mode: AiMode) => void;
  busy: boolean;
  saving: boolean;
  configured: boolean;
  unavailableReason?: string;
  onConnectionSettings: () => void;
  logo: string;
  onLogoChange: (value: string) => void;
  hasResult: boolean;
  questionCount: number;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onGenerate: () => void;
  onCancel: () => void;
};

export function AiPromptComposer({
  language,
  value,
  onChange,
  mode,
  onModeChange,
  busy,
  saving,
  configured,
  unavailableReason,
  onConnectionSettings,
  logo,
  onLogoChange,
  hasResult,
  questionCount,
  inputRef,
  onGenerate,
  onCancel,
}: Props) {
  const hintId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = useRef<FileReader | null>(null);
  const latestLogoChange = useRef(onLogoChange);
  useEffect(() => {
    latestLogoChange.current = onLogoChange;
  }, [onLogoChange]);
  useEffect(() => () => upload.current?.abort(), []);
  const [uploadError, setUploadError] = useState("");
  const [loadingLogo, setLoadingLogo] = useState(false);
  const canSend =
    configured && !unavailableReason && !!value.trim() && !busy && !saving && !loadingLogo;
  function attachLogo(file?: File) {
    if (!file) return;
    upload.current?.abort();
    setUploadError("");
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 300_000 || !file.size) {
      setLoadingLogo(false);
      setUploadError("Choose a PNG, JPEG, WebP, or GIF up to 300 KB.");
      return;
    }
    const reader = new FileReader();
    upload.current = reader;
    setLoadingLogo(true);
    reader.onload = () => {
      if (typeof reader.result === "string") latestLogoChange.current(reader.result);
    };
    reader.onerror = () => setUploadError("Couldn't read that image. Try another file.");
    reader.onloadend = () => {
      if (upload.current === reader) setLoadingLogo(false);
    };
    reader.readAsDataURL(file);
  }
  const suggestions = [
    {
      label: "Shorten the form",
      prompt: "Make this form shorter while keeping the essential questions and my current design.",
      mode: "questions",
    },
    {
      label: "Improve wording",
      prompt:
        "Improve the wording of the current questions. Keep their purpose, choices, and my current design.",
      mode: "questions",
    },
    {
      label: "Refine the layout",
      prompt:
        "Refine the spacing and layout of this design. Keep all current questions and respect my branding locks.",
      mode: "design",
    },
    {
      label: "Redesign this form",
      prompt:
        "Give this form a polished editorial look with a warm neutral palette, serif headings, a centered layout, generous spacing and understated inputs. Keep my questions and logo.",
      mode: "design",
    },
    {
      label: "Add follow-ups",
      prompt:
        "Add useful conditional follow-up questions only where the previous answer makes them relevant. Preserve the rest of the form.",
      mode: "questions",
    },
    {
      label: "One question at a time",
      prompt:
        "Present one question at a time and show a step progress indicator. Keep the questions, copy, and branding.",
      mode: "design",
    },
    {
      label: "Translate form",
      prompt:
        `Translate the questions, choices, buttons, and screen messages into ${language?.trim() || "Spanish"}. Keep the structure, validation, and appearance.`,
      mode: "both",
    },
  ] as const;
  return (
    <div className="ai-composer">
      <div className="ai-composer-heading">
        <span>
          <Sparkles size={14} />
          {hasResult ? "Refine this draft" : "Describe your form"}
        </span>
        <span className="ai-context-pill">
          {questionCount} {questionCount === 1 ? "question" : "questions"} in context
        </span>
      </div>
      {(hasResult || questionCount > 0) && !value.trim() && !busy && (
        <div className="ai-refinement-chips" aria-label="Suggested refinements">
          {suggestions.map((item) => (
            <button
              type="button"
              key={item.label}
              disabled={busy || saving}
              onClick={() => {
                onChange(item.prompt);
                onModeChange(item.mode);
                inputRef.current?.focus();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      <div className="ai-composer-input">
        {logo && (
          <div className="ai-logo-attachment">
            <img src={logo} alt="" />
            <span>Form logo</span>
            <button
              type="button"
              aria-label="Remove form logo"
              disabled={saving}
              onClick={() => {
                upload.current?.abort();
                setUploadError("");
                onLogoChange("");
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <textarea
          ref={inputRef}
          aria-label="AI instructions"
          aria-describedby={hintId}
          rows={3}
          maxLength={AI_PROMPT_LIMIT}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={
            hasResult
              ? "Ask for a change to the questions, design or flow…"
              : "Describe the form, who will fill it in and how it should look…"
          }
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (event.ctrlKey || event.metaKey) &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (canSend) onGenerate();
            }
          }}
        />
        <div className="ai-composer-input-footer">
          <button
            type="button"
            className="ai-logo-upload"
            disabled={saving}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus size={15} /> {logo ? "Replace logo" : "Upload logo"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            aria-label="Form logo file"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              attachLogo(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          <span>
            {value.length}/{AI_PROMPT_LIMIT}
          </span>
        </div>
      </div>
      {uploadError && (
        <p className="ai-upload-error" role="alert">
          {uploadError}
        </p>
      )}
      <div className="ai-composer-scope">
        <label>
          <span>AI can change</span>
          <select
            value={mode}
            disabled={busy || saving}
            onChange={(event) => onModeChange(event.target.value as AiMode)}
          >
            <option value="questions">Questions only · keep this design</option>
            <option value="design">Design only · keep the questions</option>
            <option value="both">Questions and design</option>
          </select>
        </label>
      </div>
      {unavailableReason && (
        <div className="ai-connection-notice" role="status">
          {unavailableReason}
          <button type="button" onClick={onConnectionSettings}>
            Connection settings
          </button>
        </div>
      )}
      <div className="ai-composer-actions">
        <button type="button" className="ai-primary" disabled={!canSend} onClick={onGenerate}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={15} />}
          {busy ? "Updating draft…" : hasResult ? "Update with AI" : "Generate form"}
        </button>
        {busy && (
          <button type="button" className="ai-stop-button" onClick={onCancel}>
            <Square size={12} />
            Stop waiting
          </button>
        )}
        <span className="ai-keyboard-hint">
          <CornerDownLeft size={12} />
          Ctrl + Enter
        </span>
      </div>
      <p id={hintId} className="ai-composer-context">
        <span aria-hidden="true" />
        Uses the current preview, including your manual edits.
      </p>
    </div>
  );
}
