"use client";

import { type ChangeEvent, type DragEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import {
  AlertCircle,
  Check,
  FileText,
  Image as ImageIcon,
  Loader2,
  Quote,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { FormDesign } from "@repo/trpc/shared/design";
import type { AiProposal } from "@repo/trpc/shared/ai";
import type { SourceCitation, SourceCompileOutput } from "@repo/trpc/shared/review2";
import { analyzeFormQuality } from "@repo/trpc/shared/form-quality";
import { trpc } from "~/trpc/client";

export interface SourceCompilerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  baseDesign?: FormDesign;
  onApplyProposal?: (proposal: AiProposal, citations: SourceCitation[]) => void;
}

type InputMode = "text" | "image";
type TextSourceType = "text" | "markdown" | "csv" | "json";
type Provider = "openrouter" | "gemini";

const MAX_IMAGE_BYTES = Math.floor(1.8 * 1024 * 1024);
const ACCEPTED_TEXT_EXTENSIONS = [".txt", ".md", ".markdown", ".csv", ".json"];
const ACCEPTED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

const SAMPLE_SOURCES: Array<{
  id: string;
  label: string;
  sourceName: string;
  sourceType: TextSourceType;
  instructions: string;
  content: string;
}> = [
  {
    id: "hackathon-circular",
    label: "College Hackathon Circular",
    sourceName: "hackfest-2026-circular.md",
    sourceType: "markdown",
    instructions: "Include clear team track options, dietary accessibility, and privacy consent.",
    content: `# AxeHack 2026 — Official Registration Circular
Date: October 17–18, 2026 · Main Auditorium, Block C

Eligibility & Team Rules:
1. Open to all undergraduate and postgraduate students. Register individually or as a team leader (2–4 members per team).
2. Required leader details: Full Name, College Email (@university.edu), Department, Year of Study (1st / 2nd / 3rd / 4th / PG).
3. Choose one Primary Track: AI & Automation, Campus Sustainability, FinTech & Security, or Open Innovation.
4. Provide a Team Name and approximate Team Size (2, 3, or 4).
5. Project Abstract (brief 1-paragraph summary of what you plan to build).
6. Meal Preference (Vegetarian, Vegan, Non-Vegetarian, Jain) and any Accessibility Accommodations needed.
7. Optional GitHub or Portfolio link for mentor matching.
8. Consent: Participants must confirm they agree to the Hackathon Code of Conduct and event photo/data privacy notice.`,
  },
  {
    id: "course-feedback-csv",
    label: "Course Feedback Spec CSV",
    sourceName: "course-feedback-spec.csv",
    sourceType: "csv",
    instructions: "Keep wording neutral and unbiased with concise mobile-friendly labels.",
    content: `field,type,required,options,notes
Course Code,single_select,true,"CS301|CS304|CS310|CS325",Select enrolled subject
Overall Course Clarity,rating,true,1-5,How clearly were concepts explained?
Lab Exercises Usefulness,rating,true,1-5,Rate weekly practical lab assignments
Preferred Teaching Format,multi_select,false,"Live Coding|Case Studies|Slide Walkthroughs|Peer Reviews",Select all that help you learn
Pace Assessment,single_select,true,"Too slow|Balanced|Slightly fast|Too fast",Neutral pacing scale
Most Valuable Topic,short_text,false,,Optional concise highlight
Suggested Improvements,long_text,true,,Specific suggestions for next semester
Follow-up Contact Email,email,false,,Only if open to faculty discussion
Privacy Acknowledgement,checkbox,true,,I understand anonymous feedback informs curriculum updates`,
  },
];

function detectTextSourceType(fileName: string): TextSourceType {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "markdown";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".json")) return "json";
  return "text";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function removeQuestionSafely(proposal: AiProposal, keyToRemove: string): AiProposal {
  const nextQuestions = proposal.questions
    .filter((q) => q.key !== keyToRemove)
    .map((q) => {
      if (q.validation.logic?.fieldId === keyToRemove) {
        const { logic: _removed, ...restValidation } = q.validation;
        return { ...q, validation: restValidation };
      }
      return q;
    });
  return { ...proposal, questions: nextQuestions };
}

export function SourceCompilerDialog({
  open,
  onOpenChange,
  baseDesign,
  onApplyProposal,
}: SourceCompilerDialogProps) {
  const router = useRouter();
  const utils = trpc.useUtils();

  const [inputMode, setInputMode] = useState<InputMode>("text");
  const [textSourceType, setTextSourceType] = useState<TextSourceType>("text");
  const [sourceName, setSourceName] = useState("");
  const [textContent, setTextContent] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageFileSize, setImageFileSize] = useState<number>(0);
  const [instructions, setInstructions] = useState("");
  const [questionCount, setQuestionCount] = useState("");
  const [provider, setProvider] = useState<Provider>("openrouter");
  const [isDragging, setIsDragging] = useState(false);

  const [isCompiling, setIsCompiling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [compiled, setCompiled] = useState<SourceCompileOutput | null>(null);
  const [editedProposal, setEditedProposal] = useState<AiProposal | null>(null);
  const [saveRequestId, setSaveRequestId] = useState<string>(() => createUuid());

  const compileSeqRef = useRef(0);
  const textFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);

  const compileMutation = trpc.ai.compileSource.useMutation();
  const saveDraftMutation = trpc.ai.saveStandaloneDraft.useMutation();

  const citationsByKey = useMemo(() => {
    const map = new Map<string, SourceCitation>();
    for (const citation of compiled?.citations ?? []) {
      map.set(citation.questionKey, citation);
    }
    return map;
  }, [compiled]);

  const qualityReport = useMemo(() => {
    if (!editedProposal) return null;
    return analyzeFormQuality({
      title: editedProposal.title,
      description: editedProposal.description,
      fields: editedProposal.questions.map((q, index) => ({
        id: q.key,
        type: q.type,
        label: q.label,
        placeholder: q.placeholder,
        required: q.required,
        order: index,
        options: q.options,
        validations: q.validation,
      })),
      themeConfig: editedProposal.design,
    });
  }, [editedProposal]);

  const citedCount = useMemo(() => {
    if (!editedProposal) return 0;
    return editedProposal.questions.filter((q) => citationsByKey.has(q.key)).length;
  }, [editedProposal, citationsByKey]);

  function resetResults() {
    setCompiled(null);
    setEditedProposal(null);
    setErrorMessage(null);
    setSaveRequestId(createUuid());
  }

  function handleLoadSample(sample: (typeof SAMPLE_SOURCES)[number]) {
    setInputMode("text");
    setTextSourceType(sample.sourceType);
    setSourceName(sample.sourceName);
    setTextContent(sample.content);
    setInstructions(sample.instructions);
    setErrorMessage(null);
  }

  async function processTextFile(file: File) {
    const lower = file.name.toLowerCase();
    const isValidExt = ACCEPTED_TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!isValidExt) {
      setErrorMessage("Please upload a .txt, .md, .csv, or .json source file.");
      return;
    }
    try {
      const content = await file.text();
      if (!content.trim()) {
        setErrorMessage("That file appears to be empty. Choose another file or paste content.");
        return;
      }
      setTextContent(content.slice(0, 40_000));
      setSourceName(file.name.slice(0, 200));
      setTextSourceType(detectTextSourceType(file.name));
      setErrorMessage(null);
      if (content.length > 40_000) {
        toast.info("Source text was trimmed to 40,000 characters to fit the import limit.");
      }
    } catch {
      setErrorMessage("Could not read that file. Try pasting its text directly.");
    }
  }

  function processImageFile(file: File) {
    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      setErrorMessage("Upload a PNG, JPEG, WebP, or GIF image.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErrorMessage(
        `Image is ${formatBytes(file.size)}. Please compress or choose an image under 1.8 MB.`,
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!IMAGE_DATA_URL_PATTERN.test(result)) {
        setErrorMessage("Unsupported image encoding. Try a standard PNG, JPEG, WebP, or GIF file.");
        return;
      }
      setImageDataUrl(result);
      setImageFileSize(file.size);
      setSourceName(file.name.slice(0, 200));
      setErrorMessage(null);
    };
    reader.onerror = () => {
      setErrorMessage("Failed to read the selected image file.");
    };
    reader.readAsDataURL(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, mode: InputMode) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    if (mode === "image") {
      processImageFile(file);
    } else {
      void processTextFile(file);
    }
  }

  async function handleCompile() {
    setErrorMessage(null);
    if (inputMode === "image" && !imageDataUrl) {
      setErrorMessage("Upload a poster or screenshot image to generate questions.");
      return;
    }
    if (inputMode === "text" && !textContent.trim()) {
      setErrorMessage("Paste source text, upload a document, or choose an example.");
      return;
    }

    const parsedCount = questionCount.trim() ? Number(questionCount.trim()) : undefined;
    if (
      parsedCount !== undefined &&
      (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 30)
    ) {
      setErrorMessage("Approximate question count must be a whole number between 1 and 30.");
      return;
    }

    const runId = ++compileSeqRef.current;
    setIsCompiling(true);
    try {
      const result = await compileMutation.mutateAsync({
        sourceType: inputMode === "image" ? "image" : textSourceType,
        sourceName: sourceName.trim() || (inputMode === "image" ? "Uploaded poster" : "Pasted spec"),
        content: inputMode === "text" ? textContent.slice(0, 40_000) : undefined,
        imageDataUrl: inputMode === "image" ? imageDataUrl ?? undefined : undefined,
        instructions: instructions.trim(),
        questionCount: parsedCount,
        baseDesign,
        provider,
      });
      if (compileSeqRef.current !== runId) return;
      setCompiled(result);
      setEditedProposal(result.proposal);
      setSaveRequestId(createUuid());
    } catch (err) {
      if (compileSeqRef.current !== runId) return;
      const message =
        err instanceof Error ? err.message : "Could not generate questions from this source.";
      setErrorMessage(
        `${message} Try shortening the source, switching providers, or trying again in a moment.`,
      );
    } finally {
      if (compileSeqRef.current === runId) {
        setIsCompiling(false);
      }
    }
  }

  function handleCancelCompile() {
    compileSeqRef.current += 1;
    setIsCompiling(false);
    toast.info("Compilation cancelled.");
  }

  function updateProposal(updater: (prev: AiProposal) => AiProposal) {
    setEditedProposal((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      setSaveRequestId(createUuid());
      return next;
    });
  }

  async function handleCommit(asNewDraft = false) {
    if (!editedProposal || !compiled) return;
    if (!editedProposal.title.trim()) {
      setErrorMessage("Form title cannot be empty.");
      return;
    }
    if (editedProposal.questions.length === 0) {
      setErrorMessage("Keep at least one question before applying or saving.");
      return;
    }
    const emptyLabel = editedProposal.questions.find((q) => !q.label.trim());
    if (emptyLabel) {
      setErrorMessage("Every question needs a non-empty label.");
      return;
    }

    const activeKeys = new Set(editedProposal.questions.map((q) => q.key));
    const activeCitations = compiled.citations.filter((c) => activeKeys.has(c.questionKey));

    if (onApplyProposal && !asNewDraft) {
      onApplyProposal(editedProposal, activeCitations);
      toast.success("Questions imported.");
      onOpenChange(false);
      return;
    }

    setErrorMessage(null);
    try {
      const saved = await saveDraftMutation.mutateAsync({
        proposal: editedProposal,
        citations: activeCitations,
        requestId: saveRequestId,
      });
      void utils.form.getUserForms.invalidate();
      void utils.form.getWorkspaceOverview.invalidate();
      toast.success(onApplyProposal ? "New draft saved in your workspace." : "Draft form saved. Opening Builder…");
      onOpenChange(false);
      // Stay in the editor so unpublished changes to the current form survive.
      if (!onApplyProposal) router.push(`/dashboard/forms/${saved.formId}/edit`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save this draft.",
      );
    }
  }

  function handleDialogOpenChange(next: boolean) {
    if (!next && saveDraftMutation.isPending) return;
    if (!next && isCompiling) {
      compileSeqRef.current += 1;
      setIsCompiling(false);
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogBackdrop className="r2-dialog-backdrop" />
      <DialogContent className="professional-ui r2-dialog-content">
        <header className="r2-dialog-header">
          <div>
            <DialogTitle className="r2-dialog-title">
              <Sparkles size={18} aria-hidden="true" />
              Import questions
            </DialogTitle>
            <DialogDescription className="r2-dialog-desc">
              Paste text or upload a document or image. Review each question alongside
              its source before saving.
            </DialogDescription>
          </div>
          <DialogClose className="r2-dialog-close" aria-label="Close import">
            <X size={16} aria-hidden="true" />
          </DialogClose>
        </header>

        <div className="r2-dialog-body axe-scrollbar">
          {errorMessage && (
            <div className="r2-error-box" role="alert">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <AlertCircle size={16} aria-hidden="true" />
                {errorMessage}
              </span>
            </div>
          )}

          {isCompiling ? (
            <div className="r2-loading-card" role="status" aria-live="polite">
              <Loader2 size={24} className="console-spinner" aria-hidden="true" />
              <strong>
                Reading {sourceName.trim() || (inputMode === "image" ? "image" : "source")}…
              </strong>
              <p>
                Finding questions, answer choices and references in your source.
              </p>
              <button type="button" className="console-button" onClick={handleCancelCompile}>
                Stop waiting
              </button>
            </div>
          ) : editedProposal && compiled ? (
            <>
              <div className="r2-summary-card">
                <div className="r2-panel-head" style={{ alignItems: "center" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <span className="r2-suite-eyebrow">
                      <ShieldCheck size={13} aria-hidden="true" />
                      {citedCount}/{editedProposal.questions.length} questions cited
                    </span>
                    {qualityReport && (
                      <span className="r2-quality-pill" data-grade={qualityReport.grade}>
                        Quality {qualityReport.grade} · {qualityReport.score}/100
                      </span>
                    )}
                  </div>
                  <button type="button" className="console-button" onClick={resetResults}>
                    <RotateCcw size={14} aria-hidden="true" />
                    Edit source
                  </button>
                </div>
                <p>{compiled.extractedSummary || editedProposal.summary}</p>
              </div>

              <div className="r2-stage-meta-grid">
                <div className="r2-field">
                  <label htmlFor="r2-src-form-title">Form title</label>
                  <input
                    id="r2-src-form-title"
                    className="r2-input"
                    value={editedProposal.title}
                    maxLength={255}
                    onChange={(event) =>
                      updateProposal((prev) => ({ ...prev, title: event.target.value }))
                    }
                  />
                </div>
                <div className="r2-field">
                  <label htmlFor="r2-src-form-desc">Description</label>
                  <input
                    id="r2-src-form-desc"
                    className="r2-input"
                    value={editedProposal.description}
                    maxLength={5000}
                    onChange={(event) =>
                      updateProposal((prev) => ({ ...prev, description: event.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="r2-question-list">
                {editedProposal.questions.map((question, index) => {
                  const citation = citationsByKey.get(question.key);
                  return (
                    <article key={question.key} className="r2-question-card">
                      <div className="r2-question-head">
                        <div className="r2-question-meta">
                          <span className="r2-index-pill">Q{index + 1}</span>
                          <span className="r2-type-pill">{question.type.replace(/_/g, " ")}</span>
                          {question.options.length > 0 && (
                            <span className="r2-meta-pill">
                              {question.options.length} options
                            </span>
                          )}
                        </div>
                        <div className="r2-question-actions">
                          <button
                            type="button"
                            className="r2-icon-toggle"
                            aria-pressed={question.required}
                            onClick={() =>
                              updateProposal((prev) => ({
                                ...prev,
                                questions: prev.questions.map((q) =>
                                  q.key === question.key ? { ...q, required: !q.required } : q,
                                ),
                              }))
                            }
                          >
                            <Check size={12} aria-hidden="true" />
                            Required
                          </button>
                          <button
                            type="button"
                            className="r2-icon-toggle r2-danger-btn"
                            aria-label={`Delete question ${index + 1}`}
                            onClick={() =>
                              updateProposal((prev) => removeQuestionSafely(prev, question.key))
                            }
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="r2-field">
                        <label htmlFor={`r2-q-label-${question.key}`} className="r2-sr-only">
                          Question {index + 1} label
                        </label>
                        <input
                          id={`r2-q-label-${question.key}`}
                          className="r2-input"
                          value={question.label}
                          maxLength={500}
                          onChange={(event) =>
                            updateProposal((prev) => ({
                              ...prev,
                              questions: prev.questions.map((q) =>
                                q.key === question.key ? { ...q, label: event.target.value } : q,
                              ),
                            }))
                          }
                        />
                      </div>

                      {question.options.length > 0 && (
                        <div className="r2-chip-list">
                          {question.options.slice(0, 6).map((opt) => (
                            <span key={opt.value} className="r2-meta-pill">
                              {opt.label}
                            </span>
                          ))}
                          {question.options.length > 6 && (
                            <span className="r2-meta-pill">+{question.options.length - 6} more</span>
                          )}
                        </div>
                      )}

                      {citation && (
                        <div className="r2-citation-box">
                          <div className="r2-citation-head">
                            <span className="r2-confidence-pill" data-level={citation.confidence}>
                              {citation.confidence} confidence
                            </span>
                            {citation.sourceLocation && (
                              <span className="r2-meta-pill">{citation.sourceLocation}</span>
                            )}
                          </div>
                          {citation.sourceQuote && (
                            <p className="r2-citation-quote">
                              <Quote
                                size={11}
                                aria-hidden="true"
                                style={{ display: "inline", marginRight: 5 }}
                              />
                              “{citation.sourceQuote}”
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
                {editedProposal.questions.length === 0 && (
                  <div className="r2-empty-state">
                    <h3>No questions remaining</h3>
                    <p>Edit your source to generate new questions.</p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="r2-template-row">
                <span className="r2-template-label">Quick samples</span>
                {SAMPLE_SOURCES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    className="r2-template-chip"
                    onClick={() => handleLoadSample(sample)}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    {sample.label}
                  </button>
                ))}
              </div>

              <Tabs
                value={inputMode}
                onValueChange={(next) => {
                  if (next === "text" || next === "image") {
                    setInputMode(next);
                    setErrorMessage(null);
                  }
                }}
              >
                <TabsList className="r2-tabs-list" aria-label="Source input mode">
                  <TabsTab value="text" className="r2-tabs-tab">
                    <FileText size={14} aria-hidden="true" />
                    Paste / File
                  </TabsTab>
                  <TabsTab value="image" className="r2-tabs-tab">
                    <ImageIcon size={14} aria-hidden="true" />
                    Poster / Screenshot Image
                  </TabsTab>
                </TabsList>

                <TabsPanel value="text" className="r2-stage-panel">
                  <div
                    className="r2-dropzone"
                    data-drag={isDragging}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => handleDrop(e, "text")}
                  >
                    <Upload size={18} aria-hidden="true" />
                    <strong>Drop a .txt, .md, .csv, or .json file here</strong>
                    <p>Or choose a file from your computer, or paste content below.</p>
                    <input
                      ref={textFileInputRef}
                      type="file"
                      accept=".txt,.md,.markdown,.csv,.json,text/plain,text/markdown,text/csv,application/json"
                      className="r2-sr-only"
                      onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        const file = event.target.files?.[0];
                        if (file) void processTextFile(file);
                        event.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      className="console-button"
                      onClick={() => textFileInputRef.current?.click()}
                    >
                      Choose text file
                    </button>
                  </div>

                  <div className="r2-stage-meta-grid">
                    <div className="r2-field">
                      <label htmlFor="r2-source-name">Source name</label>
                      <input
                        id="r2-source-name"
                        className="r2-input"
                        placeholder="e.g. hackfest-2026-circular.md"
                        maxLength={200}
                        value={sourceName}
                        onChange={(event) => setSourceName(event.target.value)}
                      />
                    </div>
                    <div className="r2-field">
                      <label htmlFor="r2-source-type">Detected format</label>
                      <select
                        id="r2-source-type"
                        className="r2-select"
                        value={textSourceType}
                        onChange={(event) =>
                          setTextSourceType(event.target.value as TextSourceType)
                        }
                      >
                        <option value="text">Plain text (.txt)</option>
                        <option value="markdown">Markdown (.md)</option>
                        <option value="csv">CSV outline (.csv)</option>
                        <option value="json">JSON schema / spec (.json)</option>
                      </select>
                    </div>
                  </div>

                  <div className="r2-field">
                    <label htmlFor="r2-source-content">Source content</label>
                    <textarea
                      id="r2-source-content"
                      className="r2-textarea axe-scrollbar"
                      style={{ minHeight: 150 }}
                      placeholder="Paste a circular, SOP, syllabus, CSV table, or JSON spec…"
                      maxLength={40_000}
                      value={textContent}
                      onChange={(event) => setTextContent(event.target.value)}
                    />
                    <span className="r2-char-hint">
                      {textContent.length.toLocaleString()} / 40,000 chars
                    </span>
                  </div>
                </TabsPanel>

                <TabsPanel value="image" className="r2-stage-panel">
                  <div
                    className="r2-dropzone"
                    data-drag={isDragging}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => handleDrop(e, "image")}
                  >
                    <ImageIcon size={20} aria-hidden="true" />
                    <strong>Drop a poster, flyer, or form screenshot</strong>
                    <p>PNG, JPEG, WebP, or GIF up to 1.8 MB.</p>
                    <input
                      ref={imageFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="r2-sr-only"
                      onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        const file = event.target.files?.[0];
                        if (file) processImageFile(file);
                        event.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      className="console-button"
                      onClick={() => imageFileInputRef.current?.click()}
                    >
                      Choose image
                    </button>
                  </div>

                  {imageDataUrl && (
                    <div className="r2-image-preview">
                      <img src={imageDataUrl} alt={sourceName || "Uploaded source preview"} />
                      <div className="r2-image-preview-meta">
                        <span>
                          {sourceName || "Uploaded image"} · {formatBytes(imageFileSize)}
                        </span>
                        <button
                          type="button"
                          className="r2-icon-toggle r2-danger-btn"
                          onClick={() => {
                            setImageDataUrl(null);
                            setImageFileSize(0);
                          }}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          Remove image
                        </button>
                      </div>
                    </div>
                  )}
                </TabsPanel>
              </Tabs>

              <div className="r2-controls-grid">
                <div className="r2-field r2-field-wide">
                  <label htmlFor="r2-src-instructions">Extra instructions (optional)</label>
                  <input
                    id="r2-src-instructions"
                    className="r2-input"
                    maxLength={2000}
                    placeholder="e.g. Group contact details first, keep labels concise, add consent checkbox"
                    value={instructions}
                    onChange={(event) => setInstructions(event.target.value)}
                  />
                </div>
                <div className="r2-field">
                  <label htmlFor="r2-src-count">Target questions</label>
                  <input
                    id="r2-src-count"
                    type="number"
                    min={1}
                    max={30}
                    className="r2-input"
                    placeholder="Auto"
                    value={questionCount}
                    onChange={(event) => setQuestionCount(event.target.value)}
                  />
                </div>
                <div className="r2-field">
                  <label htmlFor="r2-src-provider">AI provider</label>
                  <select
                    id="r2-src-provider"
                    className="r2-select"
                    value={provider}
                    onChange={(event) => setProvider(event.target.value as Provider)}
                  >
                    <option value="openrouter">OpenRouter</option>
                    <option value="gemini">Gemini</option>
                  </select>
                </div>
              </div>
            </>
          )}
        </div>

        <footer className="r2-dialog-footer">
          <span className="r2-meta-pill">
            {editedProposal
              ? `${editedProposal.questions.length} question${editedProposal.questions.length === 1 ? "" : "s"} ready`
              : "Review questions before saving"}
          </span>
          <div className="r2-dialog-footer-actions">
            <DialogClose className="console-button" disabled={saveDraftMutation.isPending}>
              Cancel
            </DialogClose>
            {onApplyProposal && editedProposal && compiled && (
              <button
                type="button"
                className="console-button"
                disabled={saveDraftMutation.isPending || !editedProposal.questions.length}
                onClick={() => void handleCommit(true)}
              >
                {saveDraftMutation.isPending ? "Saving…" : "Save as new draft"}
              </button>
            )}
            {editedProposal && compiled ? (
              <button
                type="button"
                className="console-button console-primary"
                disabled={saveDraftMutation.isPending || editedProposal.questions.length === 0}
                onClick={() => void handleCommit()}
              >
                {saveDraftMutation.isPending && !onApplyProposal ? (
                  <>
                    <Loader2 size={15} className="console-spinner" aria-hidden="true" />
                    Saving draft…
                  </>
                ) : onApplyProposal ? (
                  <>
                    <Check size={15} aria-hidden="true" />
                    Replace questions
                  </>
                ) : (
                  <>
                    <Sparkles size={15} aria-hidden="true" />
                    Save as draft
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                className="console-button console-primary"
                disabled={isCompiling}
                onClick={() => void handleCompile()}
              >
                <Sparkles size={15} aria-hidden="true" />
                {isCompiling ? "Generating…" : "Generate questions"}
              </button>
            )}
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
