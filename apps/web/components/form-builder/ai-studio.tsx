"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Monitor,
  Plus,
  RotateCcw,
  Sparkles,
  Smartphone,
  Trash2,
  Undo2,
  Redo2,
  X,
  MessageSquare,
  PencilLine,
  ChevronRight,
  LayoutTemplate,
  BookmarkPlus,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Workflow,
  ArrowRightLeft,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "~/trpc/client";
import {
  DESIGN_TEMPLATES,
  DEFAULT_DESIGN,
  designFromTemplate,
  type FormDesign,
} from "@repo/trpc/shared/design";
import { analyzeFormQuality, contrastRatio } from "@repo/trpc/shared/form-quality";
import {
  aiProposalSchema,
  projectAiValidation,
  type AiProposal,
  type AiMode,
  type AiBrandLocks,
  AI_PROMPT_LIMIT,
} from "@repo/trpc/shared/ai";
import { BranchTools, ChangeReview } from "./draft-panels";
import {
  addFollowUp as insertFollowUp,
  followUpPrompt,
  type Answer,
  type Replay,
} from "./draft-tools";
import { FormPreview } from "./form-preview";
import {
  ProfessionalFormFrame,
  ProfessionalInput,
} from "~/components/form-renderer/professional-theme";
import { DESIGN_CONTROLS } from "./design-controls";
import { AiPromptComposer } from "./ai-prompt-composer";
import { AiTemplateGallery } from "./ai-template-gallery";
import { AiSaveDesignDialog } from "./ai-save-design-dialog";
import { PreviewZoom, previewSizing, type PreviewZoomMode } from "./preview-zoom";

type Question = AiProposal["questions"][number];
type SourceForm = {
  id: string;
  title: string;
  description: string | null;
  isMultiPage?: boolean;
  fields: {
    id: string;
    type: string;
    label: string;
    placeholder: string | null;
    required: boolean;
    validations?: unknown;
    options?: { label: string; value: string; order: number }[];
  }[];
};
type Props = {
  form: SourceForm;
  design: FormDesign;
  savedDesigns: { id: string; name: string; config: FormDesign }[];
  onDirtyChange: (dirty: boolean) => void;
  onBackToDesign: () => void;
};
type DraftHistory = { present: AiProposal; past: AiProposal[]; future: AiProposal[] };
type DraftAction = { type: "change"; value: AiProposal } | { type: "undo" | "redo" };
type AiRound = {
  id: number;
  prompt: string;
  mode: AiMode;
  summary: string;
  originalRequest?: string;
  status: "pending" | "review" | "kept" | "discarded" | "error" | "stopped" | "clarification";
};
const TOOLS = ["brief", "templates", "questions", "design"] as const;
function reducer(state: DraftHistory, action: DraftAction): DraftHistory {
  if (action.type === "change")
    return JSON.stringify(action.value) === JSON.stringify(state.present)
      ? state
      : { present: action.value, past: [...state.past.slice(-19), state.present], future: [] };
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
const FIELD_NAMES = {
  short_text: "Short answer",
  long_text: "Long answer",
  email: "Email",
  number: "Number",
  single_select: "Single choice",
  multi_select: "Multiple choice",
  checkbox: "Checkbox",
  rating: "Rating",
  date: "Date",
} as const;
const DIRECTIONS = [
  {
    id: "press",
    name: "Press",
    prompt:
      "Use the press recipe with a vermilion palette, bold sans headings on warm paper and a crisp split grid.",
  },
  {
    id: "botanical",
    name: "Botanical",
    prompt:
      "Use the botanical recipe with a sage palette, airy serif heading, a centered column and soft filled inputs.",
  },
  {
    id: "playbill",
    name: "Playbill",
    prompt:
      "Use the playbill recipe with a plum palette, a theatrical serif title, a dark gradient and blush highlights.",
  },
  {
    id: "ledger",
    name: "Ledger",
    prompt:
      "Use the ledger recipe with a slate palette, a compact wide layout, quiet blue rules and precise labels.",
  },
] as const;
const FOLLOW_UPS = [
  {
    name: "Event RSVP",
    question: "Will you attend?",
    choices: ["Yes", "No"],
    trigger: 0,
    follow: "How many seats should we reserve?",
    type: "number",
  },
  {
    name: "Feedback",
    question: "How was your experience?",
    choices: ["Great", "Okay", "Needs work"],
    trigger: 2,
    follow: "What could we improve?",
    type: "long_text",
  },
  {
    name: "Contact permission",
    question: "May we email you about this response?",
    choices: ["Yes", "No"],
    trigger: 0,
    follow: "Which email address should we use?",
    type: "email",
  },
] as const;
const RESTYLE_BRIEF = "Restyle this form and keep the existing questions.";
const EXAMPLES = [
  [
    "Employee onboarding",
    "Build an employee onboarding form with contact details, department, joining date and equipment choices. Ask for an operating system only if they choose a laptop. Make the welcome feel personal.",
  ],
  [
    "Customer feedback",
    "Make a short customer feedback form for a garden café. Ask for a satisfaction rating, what worked well and one suggestion. Include a friendly thank-you screen.",
  ],
  [
    "Event registration",
    "Create a theatre workshop registration form with name, email, session and dietary preferences. Show dietary details only when needed.",
  ],
  [
    "Job application",
    "Create a design fellowship application with contact details, experience, portfolio URL and availability. Present one question at a time.",
  ],
] as const;

function fromSource(form: SourceForm, design: FormDesign): AiProposal {
  return {
    title: form.title,
    description: form.description || "",
    design: structuredClone(design),
    isMultiPage: form.isMultiPage ?? false,
    questions: form.fields.map((field) => ({
      key: field.id,
      type: field.type as Question["type"],
      label: field.label,
      placeholder: field.placeholder || "",
      required: field.required,
      options: (field.options || []).map(({ label, value }) => ({ label, value })),
      validation: projectAiValidation(field.validations),
    })),
    summary: "",
    assumptions: [],
    unsupportedRequests: [],
    clarification: null,
  };
}

export function AiStudio({ form, design, savedDesigns, onDirtyChange, onBackToDesign }: Props) {
  const [initial] = useState(() => fromSource(form, design));
  const [history, dispatch] = useReducer(reducer, {
    present: initial,
    past: [],
    future: [],
  });
  const [proposal, setProposal] = useState<AiProposal | null>(null);
  const [proposalHistory, setProposalHistory] = useState<{
    past: AiProposal[];
    future: AiProposal[];
  }>({ past: [], future: [] });
  const draft = proposal || history.present;
  const [rehearsal, setRehearsal] = useState<{
    source: AiProposal;
    example: Replay;
    run: number;
  } | null>(null);
  const [brief, setBrief] = useState("");
  useEffect(() => {
    try {
      const key = "axeform_ai_prompt:" + form.id;
      const savedPrompt = sessionStorage.getItem(key);
      if (savedPrompt) {
        setBrief(savedPrompt.slice(0, AI_PROMPT_LIMIT));
        sessionStorage.removeItem(key);
        return;
      }
      const queryPrompt = new URLSearchParams(window.location.search).get("prompt");
      if (queryPrompt?.trim()) {
        setBrief(queryPrompt.trim().slice(0, AI_PROMPT_LIMIT));
      }
    } catch {
      // The editor still works when the browser blocks session storage.
    }
  }, [form.id]);
  const [rounds, setRounds] = useState<AiRound[]>([]);
  const [proposalRound, setProposalRound] = useState<number | null>(null);
  const staleRound = useRef<number | null>(null);
  const briefRef = useRef<HTMLTextAreaElement>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const latestRoundRef = useRef<HTMLDivElement>(null);
  const questionEditors = useRef(new Map<string, HTMLDetailsElement>());
  const [mode, setMode] = useState<AiMode>("both");
  const [direction, setDirection] = useState<(typeof DIRECTIONS)[number]>();
  const [compareRound, setCompareRound] = useState<number | null>(null);
  const [provider, setProvider] = useState<"openrouter" | "gemini">("openrouter");
  const [language, setLanguage] = useState("");
  const [tone, setTone] = useState("");
  const [audience, setAudience] = useState("");
  const [count, setCount] = useState("");
  const [locks, setLocks] = useState<AiBrandLocks>({
    logo: true,
    companyName: false,
    colors: false,
    fonts: false,
  });
  const [tool, setTool] = useState<(typeof TOOLS)[number]>("brief");
  const [designNotice, setDesignNotice] = useState("");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewZoom, setPreviewZoom] = useState<PreviewZoomMode>("readable");
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [screen, setScreen] = useState<"form" | "success" | "password" | "closed">("form");
  const [base, setBase] = useState("current");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedForm, setSavedForm] = useState<{ id: string; title: string } | null>(null);
  const [saveDesignOpen, setSaveDesignOpen] = useState(false);
  const saveDesignTrigger = useRef<HTMLButtonElement>(null);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial));
  const generation = useRef(0);
  const revision = useRef(0);
  const pendingSave = useRef<{ snapshot: string; id: string } | null>(null);
  const [staleProposal, setStaleProposal] = useState<AiProposal | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const status = trpc.ai.status.useQuery(undefined, { refetchOnWindowFocus: true });
  const providerChosen = useRef(false);
  const generate = trpc.ai.generate.useMutation();
  const saveDraft = trpc.ai.saveDraft.useMutation();
  const utils = trpc.useUtils();
  const dirty = JSON.stringify(draft) !== savedSnapshot;
  const hasResult =
    rounds.some((round) => ["review", "kept", "clarification"].includes(round.status)) ||
    !!proposal ||
    !!draft.summary;
  const latestRound = rounds.at(-1);
  useEffect(() => {
    if (tool === "brief" && panelRef.current)
      panelRef.current.scrollTop = Math.max(0, (latestRoundRef.current?.offsetTop ?? 0) - 12);
  }, [tool, latestRound]);
  const markRound = (id: number | null, update: Partial<AiRound>) =>
    setRounds((current) =>
      current.map((round) => (round.id === id ? { ...round, ...update } : round)),
    );
  function focusAssistant() {
    setPreviewExpanded(false);
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    requestAnimationFrame(() => {
      controlsRef.current?.scrollIntoView({ block: "nearest", behavior });
      briefRef.current?.focus({ preventScroll: true });
    });
  }
  function openSaveDesign(event: React.MouseEvent<HTMLButtonElement>) {
    saveDesignTrigger.current = event.currentTarget;
    setSaveDesignOpen(true);
  }
  function openEditor(next: "questions" | "design") {
    setPreviewExpanded(false);
    setTool(next);
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    requestAnimationFrame(() =>
      controlsRef.current?.scrollIntoView({ block: "nearest", behavior }),
    );
  }
  function editPreviewQuestion(id: string) {
    openEditor("questions");
    requestAnimationFrame(() => {
      const editor = questionEditors.current.get(id);
      if (!editor) return;
      editor.open = true;
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
      editor.scrollIntoView({ block: "nearest", behavior });
      editor.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!status.data || providerChosen.current) return;
    const preferred = status.data.provider;
    const alternative = preferred === "gemini" ? "openrouter" : "gemini";
    setProvider(
      status.data.providers[preferred] || !status.data.providers[alternative]
        ? preferred
        : alternative,
    );
  }, [status.data]);
  useEffect(() => {
    if (!canvas.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width || 0));
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);

  function edit(next: AiProposal) {
    revision.current++;
    setCompareRound(null);
    setError("");
    setSavedForm(null);
    if (proposal) {
      setProposalHistory((current) => ({
        past: [...current.past.slice(-19), structuredClone(proposal)],
        future: [],
      }));
      setProposal(next);
    } else dispatch({ type: "change", value: next });
  }
  function selectDesign(id: string, config: FormDesign) {
    setDirection(undefined);
    setBase(id);
    const next = structuredClone(config);
    // Choosing a visual template should not rename a company or replace form messages.
    if (id !== "current" && !id.startsWith("saved:")) {
      next.brand = {
        ...next.brand,
        name: draft.design.brand.name,
        logo: draft.design.brand.logo,
        cover: draft.design.brand.cover,
      };
      next.states = structuredClone(draft.design.states);
      next.copy = structuredClone(draft.design.copy);
    }
    if (id !== "current") next.fieldOverrides = structuredClone(draft.design.fieldOverrides);
    edit({ ...draft, design: next });
    setDesignNotice(
      `${id === "current" ? "Studio snapshot" : id === "blank" ? "Blank canvas" : savedDesigns.find((item) => `saved:${item.id}` === id)?.name || DESIGN_TEMPLATES.find((item) => item.id === id)?.name || "Design"} applied. Your questions are preserved.`,
    );
  }
  function changeQuestion(index: number, update: Partial<Question>) {
    const next = structuredClone(draft);
    next.questions[index] = { ...next.questions[index]!, ...update };
    edit(next);
  }
  function changeDesign(path: string, value: unknown) {
    setBase("custom");
    setDesignNotice("");
    const next = structuredClone(draft);
    const parts = path.split(".");
    let cursor = next.design as unknown as Record<string, unknown>;
    for (const key of parts.slice(0, -1)) cursor = cursor[key] as Record<string, unknown>;
    cursor[parts.at(-1)!] = value;
    edit(next);
  }
  const checksRef = useRef<HTMLDetailsElement>(null);
  function addFollowUp(block: (typeof FOLLOW_UPS)[number]) {
    if (
      draft.questions.length > 38 ||
      draft.clarification ||
      comparing ||
      busy ||
      saveDraft.isPending
    )
      return;
    const key = crypto.randomUUID(),
      child = crypto.randomUUID();
    const options = block.choices.map((label, i) => ({ label, value: "answer-" + i }));
    const parent: Question = {
      key,
      type: "single_select",
      label: block.question,
      placeholder: "",
      required: true,
      options,
      validation: {},
    };
    const follow: Question = {
      key: child,
      label: block.follow,
      type: block.type,
      placeholder: "",
      options: [],
      required: block.type !== "long_text",
      validation: {
        logic: { fieldId: key, value: options[block.trigger]!.value },
        ...(block.type === "number" ? { min: 1 } : {}),
      },
    };
    edit({ ...draft, questions: [...draft.questions, parent, follow] });
    setScreen("form");
    toast.success(
      "Follow-up added. Choose “" +
        options[block.trigger]!.label +
        "” in the preview to reveal it.",
    );
  }
  function openChecks() {
    setCompareRound(null);
    setPreviewExpanded(false);
    setTool("brief");
    requestAnimationFrame(() => {
      const el = checksRef.current;
      if (el) {
        el.open = true;
        el.querySelector("summary")?.focus();
        el.scrollIntoView({ block: "nearest" });
      }
    });
  }
  function planFix(prompt: string, visual: boolean) {
    const instructions =
      prompt + " Keep unrelated questions, validation and conditional rules intact.";
    const next = [brief.trim(), instructions].filter(Boolean).join("\n");
    if (next.length > AI_PROMPT_LIMIT) {
      toast.error("Shorten the current instructions to add this fix.");
      return;
    }
    setBrief(next);
    setMode(brief.trim() ? "both" : visual ? "design" : "questions");
    setDirection(undefined);
    focusAssistant();
  }
  function repairContrast() {
    const next = structuredClone(draft);
    const c = next.design.colors;
    for (const [fg, bg] of [
      ["text", "page"],
      ["label", "card"],
      ["inputText", "input"],
      ["buttonText", "primary"],
    ] as const) {
      if ((contrastRatio(c[fg], c[bg]) ?? 0) < 4.5)
        c[fg] = (contrastRatio("#000000", c[bg]) ?? 0) >= 4.5 ? "#000000" : "#ffffff";
    }
    edit(next);
  }
  function addBranch(parent: Question, answer: Answer, useAI: boolean) {
    if (useAI) {
      void handleGenerate(parent, answer);
      return;
    }
    try {
      const key = crypto.randomUUID();
      edit(insertFollowUp(draft, parent, answer, key));
      setScreen("form");
      editPreviewQuestion(key);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Check the selected answer.");
    }
  }

  function playBranch(example: Replay) {
    setScreen("form");
    setPreviewExpanded(false);
    setRehearsal((current) => ({ source: draft, example, run: (current?.run ?? 0) + 1 }));
    requestAnimationFrame(() => {
      const target = canvas.current?.querySelector<HTMLElement>('[data-highlighted="true"]');
      (target ?? canvas.current)?.scrollIntoView({ block: "center" });
    });
  }

  function showTools(panel: "questions" | "brief") {
    setPreviewExpanded(false);
    setCompareRound(null);
    setTool(panel);
    requestAnimationFrame(() => {
      const active = controlsRef.current?.querySelector<HTMLElement>(
        '[role="tabpanel"]:not([hidden])',
      );
      if (active) {
        active.scrollTop = 0;
        active.scrollIntoView({ block: "nearest" });
      }
    });
  }
  async function handleGenerate(target?: Question, trigger?: Answer) {
    if (
      (!target && !brief.trim()) ||
      busy ||
      saveDraft.isPending ||
      !configured ||
      outOfGenerations
    )
      return;
    const parsed = aiProposalSchema.safeParse(draft);
    if (!parsed.success) {
      setError(
        `Check your current draft before generating. ${parsed.error.issues[0]?.message || "Review the form details."}`,
      );
      return;
    }
    const requestMode = target ? "questions" : mode;
    if (trigger && (draft.questions.length >= 40 || draft.clarification || comparing)) return;
    const typedBrief =
      target && trigger
        ? followUpPrompt(target, trigger)
        : target
          ? "Rewrite only the label of question " +
            (draft.questions.findIndex((q) => q.key === target.key) + 1) +
            " (“" +
            target.label +
            "”) in concise, neutral language. Keep all keys, order, meaning, choices, conditions and other questions unchanged. Return the whole form."
          : brief.trim();
    const submittedBrief =
      direction && requestMode !== "questions"
        ? typedBrief + "\n\n" + direction.prompt
        : typedBrief;
    if (submittedBrief.length > AI_PROMPT_LIMIT) {
      setError(
        `Shorten your instructions by ${submittedBrief.length - AI_PROMPT_LIMIT} characters or remove the visual style.`,
      );
      return;
    }
    const ticket = ++generation.current;
    const startingRevision = revision.current;
    const snapshot = parsed.data;
    const previousRound = rounds.find(({ id }) => id === proposalRound);
    const originalRequest =
      snapshot.clarification && previousRound
        ? (previousRound.originalRequest ?? previousRound.prompt)
        : undefined;
    setBusy(true);
    setCompareRound(null);
    setError("");
    if (staleProposal) markRound(staleRound.current, { status: "discarded" });
    setStaleProposal(null);
    setRounds((current) => [
      ...current.slice(-7),
      {
        id: ticket,
        prompt: submittedBrief,
        mode: requestMode,
        status: "pending",
        summary: "",
        originalRequest,
      },
    ]);
    try {
      let result = await generate.mutateAsync({
        formId: form.id,
        prompt: submittedBrief,
        direction: requestMode !== "questions" ? direction?.id : undefined,
        ...(originalRequest && snapshot.clarification
          ? { clarificationContext: { request: originalRequest, question: snapshot.clarification } }
          : {}),
        mode: requestMode,
        provider,
        baseDesign: snapshot.design,
        preferences: {
          language: language.trim() || undefined,
          tone: tone || undefined,
          audience: audience.trim() || undefined,
          questionCount: target
            ? snapshot.questions.length + (trigger ? 1 : 0)
            : count && mode !== "design"
              ? Math.min(40, Math.max(1, Math.trunc(Number(count)) || 1))
              : undefined,
        },
        locks,
        currentProposal: snapshot,
      });
      if (ticket !== generation.current) return;
      if (target && trigger) {
        result = insertFollowUp(snapshot, target, trigger, crypto.randomUUID(), result);
      } else if (target) {
        const rewritten = result.questions.find((q) => q.key === target.key);
        if (!rewritten || result.clarification || rewritten.label === target.label)
          throw new Error(
            "No reliable rewrite came back for that question. The original is unchanged.",
          );
        result = {
          ...snapshot,
          questions: snapshot.questions.map((q) =>
            q.key === target.key ? { ...q, label: rewritten.label } : q,
          ),
          summary: "Reworded one question. The other questions and rules are unchanged.",
        };
      }
      markRound(ticket, {
        status: result.clarification ? "clarification" : "review",
        summary: result.clarification || result.summary || "Your updated draft is ready to review.",
      });
      if (!target) {
        setBrief((current) => (current.trim() === typedBrief ? "" : current));
        setDirection(undefined);
      }
      if (startingRevision !== revision.current) {
        staleRound.current = ticket;
        setStaleProposal(result);
        setError(
          "You edited the draft during generation. Your edits are preserved. Review the generated version when ready.",
        );
      } else {
        if (proposal && !snapshot.clarification) dispatch({ type: "change", value: snapshot });
        if (proposal)
          markRound(proposalRound, { status: snapshot.clarification ? "discarded" : "kept" });
        setProposal(result);
        if (trigger) {
          setScreen("form");
          toast.success("Follow-up ready. Replay its path to test the condition.");
        }
        setProposalHistory({ past: [], future: [] });
        if (requestMode !== "questions") setBase("custom");
        setDesignNotice("");
        setProposalRound(ticket);
        setSavedForm(null);
      }
    } catch (cause) {
      if (ticket === generation.current) {
        markRound(ticket, {
          status: "error",
          summary:
            "This request did not change your draft. You can edit the instructions and try again.",
        });
        setError(cause instanceof Error ? cause.message : "Unable to generate a form. Try again.");
      }
    } finally {
      if (ticket === generation.current) setBusy(false);
      void status.refetch();
    }
  }
  async function handleSave() {
    const parsed = aiProposalSchema.safeParse(draft);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(
        `${issue?.path.join(" → ") || "Draft"}: ${issue?.message || "Check the form details."}`,
      );
      return;
    }
    if (draft.clarification) {
      setError("Answer the clarification and generate an updated draft before saving.");
      return;
    }
    const snapshot = JSON.stringify(parsed.data);
    const saveIdentity = JSON.stringify({ mode, proposal: parsed.data });
    const savingRevision = revision.current;
    if (pendingSave.current?.snapshot !== saveIdentity)
      pendingSave.current = { snapshot: saveIdentity, id: crypto.randomUUID() };
    setError("");
    try {
      const result = await saveDraft.mutateAsync({
        sourceFormId: form.id,
        proposal: parsed.data,
        mode,
        requestId: pendingSave.current.id,
      });
      if (revision.current === savingRevision) {
        setSavedSnapshot(snapshot);
        setSavedForm({ id: result.formId, title: parsed.data.title });
        dispatch({ type: "change", value: parsed.data });
        setProposal(null);
        markRound(proposalRound, { status: "kept" });
      }
      void utils.form.invalidate();
      toast.success(
        revision.current === savingRevision
          ? "Saved as a new draft. Open it to continue editing or publish."
          : "Saved the earlier version. Your latest edits are still unsaved.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this draft.");
    }
  }
  const preview = previewSizing(device, width, previewZoom);
  const comparison = proposal ? history.present : initial;
  const comparing =
    !!proposal && !draft.clarification && compareRound === proposalRound && compareRound !== null;
  const previewDraft = comparing ? comparison : draft;
  const replay =
    !comparing && screen === "form" && rehearsal?.source === draft ? rehearsal : undefined;
  const required = previewDraft.questions.filter((question) => question.required).length;
  const saveDisabled =
    comparing || saveDraft.isPending || busy || !!draft.clarification || !draft.questions.length;
  const questionDiff = {
    added: draft.questions.filter((q) => !comparison.questions.some((old) => old.key === q.key))
      .length,
    removed: comparison.questions.filter((q) => !draft.questions.some((next) => next.key === q.key))
      .length,
    changed: draft.questions.filter((q) => {
      const old = comparison.questions.find((item) => item.key === q.key);
      return old && JSON.stringify(old) !== JSON.stringify(q);
    }).length,
  };
  const qualityReport = analyzeFormQuality({
    title: previewDraft.title,
    description: previewDraft.description,
    fields: previewDraft.questions.map((question, order) => ({
      id: question.key,
      type: question.type,
      label: question.label,
      placeholder: question.placeholder,
      required: question.required,
      order,
      options: question.options,
      validations: question.validation,
    })),
    themeConfig: previewDraft.design,
  });
  const alternativeProvider = provider === "openrouter" ? "gemini" : "openrouter";
  const alternativeAvailable = status.data?.providers[alternativeProvider] ?? false;
  const isQuotaError = /429|quota|rate.?limit|limit reached|exhausted|free.?tier/i.test(error);
  const configured = status.data?.providers[provider] ?? false;
  const outOfGenerations = status.data?.quota.remaining === 0;
  const model =
    status.data?.models?.[provider] ??
    (status.data?.provider === provider ? status.data.model : undefined);

  return (
    <section className="ai-studio" aria-label="AI form studio">
      <div className="ai-studio-banner">
        <span className="ai-studio-icon">
          <Sparkles size={22} />
        </span>
        <div className="ai-studio-title">
          <h2>AI Studio</h2>
          <p>
            {model
              ? `${model} · ${status.data?.quota.remaining} requests left today`
              : "Build and refine your form"}
          </p>
        </div>
        <div className="ai-banner-actions">
          <Link href="/dashboard/suites" className="r2-ai-suite-link">
            <Workflow size={13} aria-hidden="true" />
            Multi-Form Suite
          </Link>
          <button type="button" className="console-button" onClick={onBackToDesign}>
            <ArrowLeft size={15} /> Back to design controls
          </button>
          <span className="ai-draft-badge" aria-live="polite">
            {savedForm
              ? "Saved draft"
              : proposal
                ? "Review AI changes"
                : dirty
                  ? "Unsaved working draft"
                  : "Your working draft"}
          </span>
          {savedForm ? (
            <Link className="ai-primary" href={`/dashboard/forms/${savedForm.id}/design`}>
              Open form <ChevronRight size={14} />
            </Link>
          ) : (
            <button
              type="button"
              className="ai-primary"
              disabled={saveDisabled}
              onClick={handleSave}
            >
              {saveDraft.isPending ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Check size={14} />
              )}
              Save draft
            </button>
          )}
        </div>
      </div>
      <div className={`ai-workspace${previewExpanded ? " ai-preview-expanded" : ""}`}>
        <Tabs
          render={<aside ref={controlsRef} aria-label="AI form controls" />}
          value={tool}
          onValueChange={(value) => {
            if (value) setTool(value as (typeof TOOLS)[number]);
          }}
          className="ai-controls"
          style={previewExpanded ? { display: "none" } : undefined}
        >
          <TabsList className="ai-tool-tabs" aria-label="AI tools">
            {TOOLS.map((item) => (
              <TabsTab key={item} value={item}>
                {item === "brief"
                  ? "AI assistant"
                  : item === "templates"
                    ? "Templates"
                    : item === "questions"
                      ? `Questions (${draft.questions.length})`
                      : "Design"}
              </TabsTab>
            ))}
          </TabsList>
          {designNotice && (
            <p className="ai-template-notice" role="status">
              {designNotice}
            </p>
          )}
          <TabsPanel value="templates" className="ai-controls-scroll">
            <AiTemplateGallery
              selected={base}
              currentDesign={design}
              savedDesigns={savedDesigns}
              onSelect={selectDesign}
              onSaveDesign={openSaveDesign}
              savingDisabled={busy}
            />
          </TabsPanel>
          <TabsPanel value="brief" className="ai-controls-scroll" ref={panelRef}>
            <div className="ai-panel-content">
              {proposal && !draft.clarification && !comparing && (
                <ChangeReview
                  key={proposalRound}
                  previous={comparison}
                  draft={draft}
                  onEdit={edit}
                  disabled={busy || saveDraft.isPending}
                />
              )}
              <div className="ai-conversation" aria-label="AI conversation">
                {!!rounds.length && (
                  <div className="ai-conversation-heading">
                    <MessageSquare size={14} />
                    <strong>Recent requests</strong>
                  </div>
                )}
                {rounds.map((round) => (
                  <div
                    key={round.id}
                    className="ai-round"
                    data-status={round.status}
                    ref={round.id === latestRound?.id ? latestRoundRef : undefined}
                  >
                    <div className="ai-user-message">
                      <span>
                        You{" "}
                        <small>
                          {round.mode === "questions"
                            ? "Questions"
                            : round.mode === "design"
                              ? "Design"
                              : "Questions + design"}
                        </small>
                      </span>
                      <p>{round.prompt}</p>
                    </div>
                    <div className="ai-assistant-message">
                      <span>
                        <Sparkles size={12} />
                        {round.status === "pending"
                          ? "Working on your draft"
                          : round.status === "error" || round.status === "stopped"
                            ? "Studio"
                            : "AI update"}
                        <small>
                          {round.status === "kept"
                            ? "Kept"
                            : round.status === "discarded"
                              ? "Discarded"
                              : round.status === "review"
                                ? "Ready to review"
                                : round.status === "clarification"
                                  ? "Needs your answer"
                                  : ""}
                        </small>
                      </span>
                      {round.status === "pending" ? (
                        <div className="ai-thinking" role="status">
                          <Loader2 size={13} className="animate-spin" />
                          Using your latest questions and design…
                        </div>
                      ) : (
                        <p>{round.summary}</p>
                      )}
                    </div>
                  </div>
                ))}
                {!draft.clarification && (
                  <div className="ai-direction">
                    <div>
                      <strong>Visual style</strong>
                      <small>{direction ? "Next request" : "AI chooses by default"}</small>
                    </div>
                    <ToggleGroup
                      className="ai-direction-options"
                      aria-label="Visual style for the next AI request"
                      value={direction ? [direction.id] : []}
                      disabled={busy || saveDraft.isPending}
                      onValueChange={([id]) => {
                        const selected = DIRECTIONS.find((item) => item.id === id);
                        setDirection(selected);
                        if (!selected) {
                          if (brief === RESTYLE_BRIEF) setBrief("");
                          return;
                        }
                        if (!brief.trim() && draft.questions.length) {
                          setMode("design");
                          setBrief(RESTYLE_BRIEF);
                        } else if (mode === "questions" || !draft.questions.length) {
                          setMode("both");
                        }
                      }}
                    >
                      {DIRECTIONS.map((item) => (
                        <Toggle key={item.id} value={item.id} title={item.prompt}>
                          <span data-style={item.id} aria-hidden="true">
                            Aa
                            <Check size={12} strokeWidth={3} />
                          </span>
                          {item.name}
                        </Toggle>
                      ))}
                    </ToggleGroup>
                    {direction && (
                      <small>
                        {direction.prompt}{" "}
                        {locks.colors || locks.fonts ? "Brand locks still apply." : ""}
                      </small>
                    )}
                  </div>
                )}
                {!draft.clarification && (
                  <>
                    <details className="axe-ai-assist" ref={checksRef}>
                      <summary>
                        Quality check · {qualityReport.issues.length}{" "}
                        {qualityReport.issues.length === 1 ? "suggestion" : "suggestions"}
                      </summary>
                      <p>
                        About {Math.max(1, Math.ceil(qualityReport.stats.estimatedSeconds / 60))}{" "}
                        min · {qualityReport.stats.conditionalCount} conditional questions
                      </p>
                      {qualityReport.issues.some((i) => i.id.startsWith("contrast-")) && (
                        <Button
                          className="ai-secondary"
                          type="button"
                          disabled={comparing || busy || locks.colors || saveDraft.isPending}
                          onClick={repairContrast}
                        >
                          {locks.colors
                            ? "Unlock colors to repair contrast"
                            : "Repair text contrast"}
                        </Button>
                      )}
                      {!qualityReport.issues.length && (
                        <p>No issues found by the automatic checks.</p>
                      )}
                      {qualityReport.issues.map((issue, index) => (
                        <div className="axe-ai-note" key={issue.id + index}>
                          <strong>{issue.title}</strong>
                          <p>
                            {issue.detail} {issue.suggestion}
                          </p>
                          {issue.fieldId && (
                            <Button
                              type="button"
                              disabled={comparing}
                              className="ai-text-button"
                              onClick={() => editPreviewQuestion(issue.fieldId!)}
                            >
                              Edit question
                            </Button>
                          )}
                          <Button
                            className="ai-text-button"
                            type="button"
                            disabled={busy || comparing || saveDraft.isPending}
                            onClick={() =>
                              planFix(
                                issue.fixPrompt ??
                                  [issue.fieldLabel, issue.suggestion].filter(Boolean).join(" — "),
                                issue.category === "accessibility",
                              )
                            }
                          >
                            Add fix to instructions
                          </Button>
                        </div>
                      ))}
                    </details>
                    <details className="axe-ai-assist">
                      <summary>Insert a conditional follow-up</summary>
                      <p>Add a pair of linked questions to the draft. No AI request needed.</p>
                      {FOLLOW_UPS.map((block) => (
                        <Button
                          type="button"
                          key={block.name}
                          disabled={
                            draft.questions.length > 38 || busy || comparing || saveDraft.isPending
                          }
                          onClick={() => addFollowUp(block)}
                          className="axe-ai-block"
                        >
                          <strong>{block.name}</strong>
                          <span>
                            “{block.choices[block.trigger]}” → {block.follow}
                          </span>
                        </Button>
                      ))}
                      {draft.questions.length > 38 && (
                        <p>Free up two question slots to add a follow-up.</p>
                      )}
                    </details>
                  </>
                )}
                {!rounds.length && (
                  <div className="ai-starters">
                    <strong>Start with an example</strong>
                    <div className="ai-example-prompts">
                      {EXAMPLES.map(([label, prompt]) => (
                        <button
                          type="button"
                          key={label}
                          onClick={() => {
                            setBrief(prompt);
                            setMode("both");
                            focusAssistant();
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <details className="ai-starting-settings" open={rounds.length === 0}>
                <summary>
                  Design & preferences<span>Templates, brand locks, language and AI provider</span>
                </summary>
                <div className="ai-detail-body">
                  <label className="studio-control">
                    <span>Start with a design</span>
                    <select
                      value={base}
                      onChange={(event) => {
                        const value = event.target.value;
                        const config =
                          value === "current"
                            ? design
                            : value === "blank"
                              ? DEFAULT_DESIGN
                              : value.startsWith("saved:")
                                ? savedDesigns.find((item) => item.id === value.slice(6))?.config
                                : designFromTemplate(value);
                        if (config) selectDesign(value, config);
                      }}
                    >
                      {base === "custom" && (
                        <option value="custom">Current preview (edited)</option>
                      )}
                      <option value="current">Studio design snapshot</option>
                      <option value="blank">Blank canvas</option>
                      <optgroup label="Templates">
                        {DESIGN_TEMPLATES.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </optgroup>
                      {!!savedDesigns.length && (
                        <optgroup label="My designs">
                          {savedDesigns.map((item) => (
                            <option key={item.id} value={`saved:${item.id}`}>
                              {item.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="ai-text-button"
                    onClick={() => setTool("templates")}
                  >
                    <LayoutTemplate size={13} /> Browse template previews
                  </button>
                  <button
                    type="button"
                    className="ai-text-button"
                    onClick={() => selectDesign("current", design)}
                  >
                    <RotateCcw size={13} />
                    Use latest Studio design
                  </button>
                  <details className="ai-details">
                    <summary>Audience, language & tone</summary>
                    <div className="ai-detail-body">
                      <label className="studio-control">
                        <span>Audience</span>
                        <input
                          value={audience}
                          maxLength={200}
                          onChange={(event) => setAudience(event.target.value)}
                          placeholder="e.g. New employees"
                        />
                      </label>
                      <label className="studio-control">
                        <span>Language</span>
                        <input
                          value={language}
                          maxLength={60}
                          onChange={(event) => setLanguage(event.target.value)}
                          placeholder="English, Hindi, Gujarati…"
                        />
                        {mode === "questions" && (
                          <small className="studio-section-note">
                            Choose Questions and design to translate buttons and screen messages
                            too.
                          </small>
                        )}
                      </label>
                      <label className="studio-control">
                        <span>Tone</span>
                        <select value={tone} onChange={(event) => setTone(event.target.value)}>
                          <option value="">Infer from prompt</option>
                          {["Professional", "Friendly", "Concise", "Academic"].map((value) => (
                            <option key={value}>{value}</option>
                          ))}
                        </select>
                      </label>
                      <label className="studio-control">
                        <span>Approximate questions</span>
                        <input
                          type="number"
                          min={1}
                          max={40}
                          placeholder="Infer from prompt"
                          value={count}
                          onChange={(event) => setCount(event.target.value)}
                          onBlur={() => {
                            if (count)
                              setCount(
                                String(Math.min(40, Math.max(1, Math.trunc(Number(count)) || 1))),
                              );
                          }}
                        />
                      </label>
                    </div>
                  </details>
                  {mode !== "questions" && (
                    <fieldset className="ai-brand-locks">
                      <legend>Keep my branding</legend>
                      {(
                        [
                          ["logo", "Logo & images"],
                          ["companyName", "Company name"],
                          ["colors", "Brand colours"],
                          ["fonts", "Fonts"],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={locks[key]}
                            onChange={(event) =>
                              setLocks({ ...locks, [key]: event.target.checked })
                            }
                          />
                          {label}
                        </label>
                      ))}
                      <small>
                        {locks.colors || locks.fonts
                          ? "AI will preserve the selected brand details, even when you choose a new style."
                          : "Select any brand details you want AI to keep."}
                      </small>
                    </fieldset>
                  )}
                  <details className="ai-details ai-connection-settings">
                    <summary>AI connection</summary>
                    <div className="ai-detail-body">
                      <label className="studio-control">
                        <span>Provider</span>
                        <select
                          value={provider}
                          onChange={(event) => {
                            providerChosen.current = true;
                            setProvider(event.target.value as typeof provider);
                          }}
                        >
                          <option value="openrouter">
                            OpenRouter
                            {status.data && !status.data.providers.openrouter
                              ? " (unavailable)"
                              : ""}
                          </option>
                          <option value="gemini">
                            Google Gemini
                            {status.data && !status.data.providers.gemini ? " (unavailable)" : ""}
                          </option>
                        </select>
                      </label>
                      <p className="studio-section-note">
                        {status.data
                          ? `${status.data.quota.remaining} of ${status.data.quota.limit} daily generations remaining for your account.`
                          : "Checking connection…"}
                      </p>
                      <button
                        type="button"
                        className="ai-text-button"
                        onClick={() => void status.refetch()}
                      >
                        Check connection again
                      </button>
                    </div>
                  </details>
                </div>
              </details>
            </div>
          </TabsPanel>
          <TabsPanel value="questions" className="ai-controls-scroll">
            <div className="ai-panel-content">
              <BranchTools
                draft={draft}
                add={addBranch}
                play={playBranch}
                disabled={busy || saveDraft.isPending || comparing || !!draft.clarification}
                canGenerate={configured && !outOfGenerations}
              />
              <label className="studio-control">
                <span>Form title</span>
                <input
                  value={draft.title}
                  maxLength={255}
                  onChange={(event) => edit({ ...draft, title: event.target.value })}
                />
              </label>
              <label className="studio-control">
                <span>Description</span>
                <textarea
                  rows={3}
                  maxLength={5000}
                  value={draft.description}
                  onChange={(event) => edit({ ...draft, description: event.target.value })}
                />
              </label>
              {draft.questions.map((question, index) => (
                <details
                  key={question.key}
                  ref={(element) => {
                    if (element) questionEditors.current.set(question.key, element);
                    else questionEditors.current.delete(question.key);
                  }}
                  className="ai-question-editor"
                  open={draft.questions.length === 1}
                >
                  <summary>
                    <span>{index + 1}</span>
                    {question.label || "Untitled question"}
                    <small>{FIELD_NAMES[question.type]}</small>
                  </summary>
                  <div className="ai-detail-body">
                    <label className="studio-control">
                      <span>Question</span>
                      <input
                        value={question.label}
                        maxLength={500}
                        onChange={(event) => changeQuestion(index, { label: event.target.value })}
                      />
                    </label>
                    <Button
                      type="button"
                      className="ai-secondary"
                      disabled={
                        !configured ||
                        busy ||
                        outOfGenerations ||
                        comparing ||
                        !!draft.clarification ||
                        saveDraft.isPending
                      }
                      onClick={() => void handleGenerate(question)}
                    >
                      <Sparkles size={14} />
                      Rewrite just this question
                    </Button>
                    <label className="studio-control">
                      <span>Answer type</span>
                      <select
                        value={question.type}
                        onChange={(event) => {
                          const type = event.target.value as Question["type"];
                          changeQuestion(index, {
                            type,
                            validation: question.validation.logic
                              ? { logic: question.validation.logic }
                              : {},
                            options: ["single_select", "multi_select"].includes(type)
                              ? question.options.length
                                ? question.options
                                : [
                                    { label: "Option 1", value: "option-1" },
                                    { label: "Option 2", value: "option-2" },
                                  ]
                              : [],
                          });
                        }}
                      >
                        {Object.entries(FIELD_NAMES).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="studio-control">
                      <span>Placeholder</span>
                      <input
                        value={question.placeholder}
                        maxLength={500}
                        onChange={(event) =>
                          changeQuestion(index, { placeholder: event.target.value })
                        }
                      />
                    </label>
                    <label className="ai-checkbox">
                      <input
                        type="checkbox"
                        checked={question.required}
                        onChange={(event) =>
                          changeQuestion(index, { required: event.target.checked })
                        }
                      />
                      Required question
                    </label>
                    {["single_select", "multi_select"].includes(question.type) && (
                      <div className="ai-options-editor">
                        <span>Answer choices</span>
                        {question.options.map((option, optionIndex) => (
                          <div key={`${question.key}-${optionIndex}`}>
                            <input
                              aria-label={`Choice ${optionIndex + 1}`}
                              value={option.label}
                              maxLength={200}
                              onChange={(event) =>
                                changeQuestion(index, {
                                  options: question.options.map((item, i) =>
                                    i === optionIndex
                                      ? { ...item, label: event.target.value }
                                      : item,
                                  ),
                                })
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Remove choice ${optionIndex + 1}`}
                              disabled={question.options.length <= 1}
                              onClick={() =>
                                changeQuestion(index, {
                                  options: question.options.filter((_, i) => i !== optionIndex),
                                })
                              }
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          disabled={question.options.length >= 50}
                          onClick={() =>
                            changeQuestion(index, {
                              options: [
                                ...question.options,
                                {
                                  label: `Option ${question.options.length + 1}`,
                                  value: crypto.randomUUID(),
                                },
                              ],
                            })
                          }
                        >
                          <Plus size={14} />
                          Add choice
                        </button>
                      </div>
                    )}
                    {["short_text", "long_text", "number", "rating"].includes(question.type) && (
                      <div className="ai-two-columns">
                        {(question.type === "short_text" || question.type === "long_text"
                          ? (["minLength", "maxLength"] as const)
                          : (["min", "max"] as const)
                        ).map((key) => (
                          <label className="studio-control" key={key}>
                            <span>
                              {key === "minLength"
                                ? "Minimum characters"
                                : key === "maxLength"
                                  ? "Maximum characters"
                                  : key === "min"
                                    ? "Minimum value"
                                    : "Maximum value"}
                            </span>
                            <input
                              type="number"
                              value={question.validation[key] ?? ""}
                              onChange={(event) => {
                                const validation = { ...question.validation };
                                if (!event.target.value) delete validation[key];
                                else validation[key] = Number(event.target.value);
                                changeQuestion(index, { validation });
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    )}
                    <label className="studio-control">
                      <span>Show this question when</span>
                      <select
                        value={question.validation.logic?.fieldId || ""}
                        onChange={(event) => {
                          const validation = { ...question.validation };
                          if (!event.target.value) delete validation.logic;
                          else validation.logic = { fieldId: event.target.value, value: "" };
                          changeQuestion(index, { validation });
                        }}
                      >
                        <option value="">Always visible</option>
                        {question.validation.logic &&
                          draft.questions
                            .slice(index + 1)
                            .filter((item) => item.key === question.validation.logic?.fieldId)
                            .map((item) => (
                              <option key={item.key} value={item.key}>
                                {item.label} · later question
                              </option>
                            ))}
                        {draft.questions.slice(0, index).map((item) => (
                          <option value={item.key} key={item.key}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {question.validation.logic &&
                      (() => {
                        const logic = question.validation.logic;
                        const parent = draft.questions.find((item) => item.key === logic.fieldId);
                        return (
                          <label className="studio-control">
                            <span>Answer equals</span>
                            {parent?.options.length ? (
                              <select
                                value={String(logic.value)}
                                onChange={(event) =>
                                  changeQuestion(index, {
                                    validation: {
                                      ...question.validation,
                                      logic: { ...logic, value: event.target.value },
                                    },
                                  })
                                }
                              >
                                <option value="">Choose an answer</option>
                                {parent.options.map((item) => (
                                  <option key={item.value} value={item.value}>
                                    {item.label}
                                  </option>
                                ))}
                              </select>
                            ) : parent?.type === "checkbox" ? (
                              <select
                                value={String(logic.value)}
                                onChange={(event) =>
                                  changeQuestion(index, {
                                    validation: {
                                      ...question.validation,
                                      logic: { ...logic, value: event.target.value === "true" },
                                    },
                                  })
                                }
                              >
                                <option value="">Choose an answer</option>
                                <option value="true">Checked</option>
                                <option value="false">Unchecked</option>
                              </select>
                            ) : (
                              <input
                                value={String(logic.value)}
                                onChange={(event) =>
                                  changeQuestion(index, {
                                    validation: {
                                      ...question.validation,
                                      logic: {
                                        ...logic,
                                        value:
                                          parent?.type === "number" || parent?.type === "rating"
                                            ? Number(event.target.value)
                                            : event.target.value,
                                      },
                                    },
                                  })
                                }
                              />
                            )}
                          </label>
                        );
                      })()}
                    <div className="ai-question-actions">
                      <button
                        type="button"
                        aria-label="Move question up"
                        disabled={index === 0}
                        onClick={() => {
                          const questions = [...draft.questions];
                          [questions[index - 1], questions[index]] = [
                            questions[index]!,
                            questions[index - 1]!,
                          ];
                          edit({ ...draft, questions });
                        }}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Move question down"
                        disabled={index === draft.questions.length - 1}
                        onClick={() => {
                          const questions = [...draft.questions];
                          [questions[index], questions[index + 1]] = [
                            questions[index + 1]!,
                            questions[index]!,
                          ];
                          edit({ ...draft, questions });
                        }}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = structuredClone(draft);
                          next.questions = next.questions.filter((_, i) => i !== index);
                          for (const item of next.questions)
                            if (item.validation.logic?.fieldId === question.key)
                              delete item.validation.logic;
                          delete next.design.fieldOverrides[question.key];
                          edit(next);
                        }}
                      >
                        <Trash2 size={14} />
                        Remove
                      </button>
                    </div>
                  </div>
                </details>
              ))}
              <button
                type="button"
                className="ai-secondary"
                disabled={draft.questions.length >= 40}
                onClick={() =>
                  edit({
                    ...draft,
                    questions: [
                      ...draft.questions,
                      {
                        key: crypto.randomUUID(),
                        type: "short_text",
                        label: "New question",
                        placeholder: "",
                        required: false,
                        options: [],
                        validation: {},
                      },
                    ],
                  })
                }
              >
                <Plus size={15} />
                Add a question
              </button>
            </div>
          </TabsPanel>
          <TabsPanel value="design" className="ai-controls-scroll">
            <div className="ai-panel-content">
              <label className="studio-control">
                <span>Respondent flow</span>
                <select
                  value={draft.isMultiPage ? "step" : "page"}
                  onChange={(event) =>
                    edit({ ...draft, isMultiPage: event.target.value === "step" })
                  }
                >
                  <option value="page">Single page</option>
                  <option value="step">One question at a time</option>
                </select>
              </label>
              <p className="studio-section-note">
                Fine-tune the generated design. Manual edits remain under your control, including
                locked branding.
              </p>
              {DESIGN_CONTROLS.map((section) => (
                <details className="ai-details" key={section.title}>
                  <summary>{section.title}</summary>
                  <div className="ai-detail-body">
                    {section.controls.map((control) => {
                      const value = control.path
                        .split(".")
                        .reduce(
                          (current, key) => (current as Record<string, unknown>)?.[key],
                          draft.design as unknown,
                        );
                      return (
                        <label key={control.path} className="studio-control">
                          <span>{control.label}</span>
                          {control.kind === "select" ? (
                            <select
                              value={String(value ?? control.options?.[0]?.[0] ?? "")}
                              onChange={(event) => changeDesign(control.path, event.target.value)}
                            >
                              {control.options?.map(([key, label]) => (
                                <option key={key} value={key}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          ) : control.kind === "toggle" ? (
                            <input
                              type="checkbox"
                              checked={Boolean(value)}
                              onChange={(event) => changeDesign(control.path, event.target.checked)}
                            />
                          ) : control.kind === "image" ? (
                            <>
                              <input
                                type="url"
                                aria-label={`${control.label} HTTPS URL`}
                                placeholder={
                                  String(value).startsWith("data:")
                                    ? "Uploaded image retained"
                                    : "https://…"
                                }
                                value={String(value).startsWith("data:") ? "" : String(value)}
                                onChange={(event) => changeDesign(control.path, event.target.value)}
                              />
                              <input
                                type="file"
                                aria-label={`Upload ${control.label}`}
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  if (!file) return;
                                  if (
                                    !/^image\/(png|jpeg|webp|gif)$/.test(file.type) ||
                                    file.size > 300000
                                  ) {
                                    setError("Choose a PNG, JPEG, WebP, or GIF under 300 KB.");
                                    return;
                                  }
                                  const reader = new FileReader();
                                  const snapshot = structuredClone(draft);
                                  const atRevision = revision.current;
                                  reader.onload = () => {
                                    if (revision.current !== atRevision) {
                                      setError(
                                        "Your design changed while the image loaded. Please select the file again.",
                                      );
                                      return;
                                    }
                                    const path = control.path.split(".");
                                    let target = snapshot.design as unknown as Record<
                                      string,
                                      unknown
                                    >;
                                    for (const key of path.slice(0, -1))
                                      target = target[key] as Record<string, unknown>;
                                    target[path.at(-1)!] = String(reader.result);
                                    edit(snapshot);
                                  };
                                  reader.onerror = () => setError("Unable to read this image.");
                                  reader.readAsDataURL(file);
                                }}
                              />
                              {Boolean(value) && (
                                <button
                                  type="button"
                                  onClick={() => changeDesign(control.path, "")}
                                >
                                  Remove image
                                </button>
                              )}
                            </>
                          ) : (
                            <input
                              type={
                                control.kind === "color"
                                  ? "color"
                                  : control.kind === "range"
                                    ? "number"
                                    : "text"
                              }
                              min={control.min}
                              max={control.max}
                              step={control.step}
                              maxLength={control.kind === "text" ? control.max : undefined}
                              value={String(value ?? "")}
                              onChange={(event) =>
                                changeDesign(
                                  control.path,
                                  control.kind === "range"
                                    ? Number(event.target.value)
                                    : event.target.value,
                                )
                              }
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </details>
              ))}
              <button
                type="button"
                className="ai-secondary"
                disabled={busy || comparing}
                onClick={openSaveDesign}
              >
                <BookmarkPlus size={14} /> Save reusable design
              </button>
            </div>
          </TabsPanel>
          {direction && (
            <div className="ai-direction-active">
              <span>
                Next style · <strong>{direction.name}</strong>
              </span>
              <button
                type="button"
                aria-label="Remove visual style"
                disabled={busy}
                onClick={() => {
                  setDirection(undefined);
                  if (brief === RESTYLE_BRIEF) setBrief("");
                }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          <AiPromptComposer
            language={language}
            logo={draft.design.brand.logo}
            onLogoChange={(logo) => changeDesign("brand.logo", logo)}
            value={brief}
            onChange={setBrief}
            mode={mode}
            onModeChange={(nextMode) => {
              if (nextMode === "questions") {
                setDirection(undefined);
                if (brief === RESTYLE_BRIEF) setBrief("");
              }
              setMode(nextMode);
            }}
            busy={busy}
            saving={saveDraft.isPending}
            configured={configured}
            unavailableReason={
              status.error
                ? "Couldn't check the AI connection."
                : status.isLoading
                  ? "Checking AI connection…"
                  : !configured
                    ? "AI connection needed"
                    : outOfGenerations
                      ? "Daily AI limit reached"
                      : undefined
            }
            onConnectionSettings={() => {
              setTool("brief");
              requestAnimationFrame(() => {
                const settings =
                  controlsRef.current?.querySelector<HTMLDetailsElement>(".ai-starting-settings");
                const connection =
                  settings?.querySelector<HTMLDetailsElement>(".ai-connection-settings");
                if (settings) settings.open = true;
                if (connection) {
                  connection.open = true;
                  connection.querySelector("summary")?.focus();
                }
              });
            }}
            hasResult={hasResult}
            questionCount={draft.questions.length}
            inputRef={briefRef}
            onGenerate={() => void handleGenerate()}
            onCancel={() => {
              markRound(generation.current, {
                status: "stopped",
                summary: "Stopped waiting for this request. Your current draft is preserved.",
              });
              generation.current++;
              setBusy(false);
              setError("");
            }}
          />
        </Tabs>
        <div className="ai-preview-area">
          <div className="ai-preview-heading">
            <div>
              <h4 aria-live="polite">
                {comparing
                  ? "Previous version"
                  : proposal && !draft.clarification
                    ? "Review AI changes"
                    : "Live preview"}
              </h4>
            </div>
            <div>
              <button type="button" onClick={openSaveDesign} disabled={busy || comparing}>
                <BookmarkPlus size={13} /> Save design
              </button>
              <button type="button" onClick={() => openEditor("questions")}>
                <PencilLine size={13} />
                Edit questions
              </button>
              <button type="button" onClick={focusAssistant}>
                <MessageSquare size={13} />
                Ask AI
              </button>
            </div>
          </div>
          <div className="ai-preview-toolbar">
            <div>
              <button
                type="button"
                aria-pressed={device === "desktop"}
                onClick={() => setDevice("desktop")}
              >
                <Monitor size={15} />
                Desktop
              </button>
              <button
                type="button"
                aria-pressed={device === "mobile"}
                onClick={() => setDevice("mobile")}
              >
                <Smartphone size={15} />
                Mobile
              </button>
            </div>
            {device === "desktop" && (
              <PreviewZoom label="AI preview zoom" value={previewZoom} onChange={setPreviewZoom} />
            )}
            <select
              aria-label="AI preview screen"
              value={screen}
              onChange={(event) => setScreen(event.target.value as typeof screen)}
            >
              <option value="form">Questions</option>
              <option value="success">Success screen</option>
              <option value="password">Password screen</option>
              <option value="closed">Closed screen</option>
            </select>
            <button
              type="button"
              onClick={openChecks}
              disabled={!!draft.clarification}
              className="r2-ai-quality-pill"
              data-grade={qualityReport.grade}
              title={`${qualityReport.issues.length} quality check note(s)`}
            >
              <ShieldCheck size={12} aria-hidden="true" />
              Quality {qualityReport.score} · Grade {qualityReport.grade}
            </button>
            <div>
              <button
                type="button"
                aria-label={previewExpanded ? "Show AI controls" : "Expand AI preview"}
                aria-pressed={previewExpanded}
                onClick={() => setPreviewExpanded((current) => !current)}
              >
                {previewExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                aria-label="Undo draft change"
                type="button"
                disabled={
                  !(proposal ? proposalHistory.past.length : history.past.length) ||
                  saveDraft.isPending
                }
                onClick={() => {
                  revision.current++;
                  setCompareRound(null);
                  setSavedForm(null);
                  setError("");
                  setDesignNotice("");
                  setBase("custom");
                  if (proposal && proposalHistory.past.length) {
                    setProposal(proposalHistory.past.at(-1)!);
                    setProposalHistory({
                      past: proposalHistory.past.slice(0, -1),
                      future: [proposal, ...proposalHistory.future],
                    });
                  } else dispatch({ type: "undo" });
                }}
              >
                <Undo2 size={15} />
              </button>
              <button
                aria-label="Redo draft change"
                type="button"
                disabled={
                  !(proposal ? proposalHistory.future.length : history.future.length) ||
                  saveDraft.isPending
                }
                onClick={() => {
                  revision.current++;
                  setCompareRound(null);
                  setSavedForm(null);
                  setError("");
                  setDesignNotice("");
                  setBase("custom");
                  if (proposal && proposalHistory.future.length) {
                    setProposal(proposalHistory.future[0]!);
                    setProposalHistory({
                      past: [...proposalHistory.past, proposal],
                      future: proposalHistory.future.slice(1),
                    });
                  } else dispatch({ type: "redo" });
                }}
              >
                <Redo2 size={15} />
              </button>
            </div>
          </div>
          {error && (
            <div className="ai-error" role="alert">
              {error}
            </div>
          )}
          {(outOfGenerations || isQuotaError) && (
            <div className="r2-ai-quota-banner" role="status">
              <span>
                <strong>
                  {outOfGenerations ? "Daily AI limit reached." : "AI provider is busy."}
                </strong>{" "}
                {outOfGenerations
                  ? "Both providers share your daily limit. You can still edit and save this draft."
                  : alternativeAvailable
                    ? "Try the other provider or wait a moment before retrying."
                    : "Wait a moment before retrying or check your AI connection settings."}
              </span>
              {!outOfGenerations && alternativeAvailable && (
                <button
                  type="button"
                  className="r2-ai-switch-provider"
                  onClick={() => {
                    providerChosen.current = true;
                    setProvider(alternativeProvider);
                    setError("");
                  }}
                >
                  <ArrowRightLeft size={12} aria-hidden="true" />
                  Switch to {alternativeProvider === "gemini" ? "Gemini" : "OpenRouter"}
                </button>
              )}
            </div>
          )}
          {staleProposal && (
            <div className="ai-proposal-bar">
              <p>
                A generated version is ready. Loading it replaces the preview; your working draft
                stays available through Discard.
              </p>
              <button
                type="button"
                onClick={() => {
                  revision.current++;
                  setSavedForm(null);
                  if (!draft.clarification)
                    dispatch({ type: "change", value: structuredClone(draft) });
                  markRound(proposalRound, { status: draft.clarification ? "discarded" : "kept" });
                  setProposal(staleProposal);
                  setProposalHistory({ past: [], future: [] });
                  setBase("custom");
                  setDesignNotice("");
                  setProposalRound(staleRound.current);
                  setStaleProposal(null);
                  setError("");
                }}
              >
                Review generated version
              </button>
              <button
                type="button"
                onClick={() => {
                  markRound(staleRound.current, { status: "discarded" });
                  setStaleProposal(null);
                  setError("");
                }}
              >
                Dismiss
              </button>
            </div>
          )}
          {draft.clarification && (
            <div className="ai-notice">
              <strong>A little more detail</strong>
              <p>{draft.clarification}</p>
              <button
                type="button"
                onClick={() => {
                  focusAssistant();
                }}
              >
                Answer in the prompt
              </button>
            </div>
          )}
          <div className="ai-draft-summary">
            <span>
              {previewDraft.questions.length}{" "}
              {previewDraft.questions.length === 1 ? "question" : "questions"}
            </span>
            <span>{previewDraft.isMultiPage ? "One question at a time" : "Single page"}</span>
            <span>{required} required</span>
            <span>
              ~{Math.max(1, Math.ceil(qualityReport.stats.estimatedSeconds / 60))} min estimated
            </span>
            {!comparing &&
              (questionDiff.added > 0 || questionDiff.removed > 0 || questionDiff.changed > 0) && (
                <span>
                  {questionDiff.added} added · {questionDiff.changed} changed ·{" "}
                  {questionDiff.removed} removed
                </span>
              )}
          </div>
          {!draft.clarification && !comparing && (
            <div className="axe-branch-links">
              {proposal && (
                <Button type="button" className="ai-text-button" onClick={() => showTools("brief")}>
                  Review individual edits
                </Button>
              )}
              {qualityReport.stats.conditionalCount > 0 && (
                <Button
                  type="button"
                  className="ai-text-button"
                  onClick={() => showTools("questions")}
                >
                  Test paths ({qualityReport.stats.conditionalCount})
                </Button>
              )}
              {replay && (
                <>
                  <span role="status">
                    Sample answers loaded · {replay.example.visible} questions on this path
                  </span>
                  <Button
                    type="button"
                    className="ai-text-button"
                    onClick={() => setRehearsal(null)}
                  >
                    Clear sample answers
                  </Button>
                </>
              )}
            </div>
          )}
          {(draft.summary ||
            draft.assumptions.length > 0 ||
            draft.unsupportedRequests.length > 0) && (
            <details className="ai-result-notes" open={draft.unsupportedRequests.length > 0}>
              <summary>About this draft</summary>
              {draft.summary && <p>{draft.summary}</p>}
              {draft.assumptions.length > 0 && (
                <>
                  <strong>Assumptions to review</strong>
                  <ul>
                    {draft.assumptions.map((value, i) => (
                      <li key={i}>{value}</li>
                    ))}
                  </ul>
                </>
              )}
              {draft.unsupportedRequests.length > 0 && (
                <>
                  <strong>Features needing attention</strong>
                  <ul>
                    {draft.unsupportedRequests.map((value, i) => (
                      <li key={i}>{value}</li>
                    ))}
                  </ul>
                </>
              )}
            </details>
          )}
          {proposal && (
            <div className="ai-proposal-bar">
              {!draft.clarification && (
                <>
                  <p>
                    {comparing
                      ? "Viewing your draft before this request."
                      : "Apply to keep these edits here. Save to create a new form."}
                  </p>
                  <Toggle
                    className="ai-compare"
                    pressed={comparing}
                    disabled={busy || saveDraft.isPending}
                    onPressedChange={(pressed) => setCompareRound(pressed ? proposalRound : null)}
                  >
                    <ArrowRightLeft size={14} aria-hidden="true" />
                    Compare with previous
                  </Toggle>
                  <button
                    type="button"
                    disabled={comparing || saveDraft.isPending}
                    onClick={() => {
                      revision.current++;
                      dispatch({ type: "change", value: draft });
                      markRound(proposalRound, { status: "kept" });
                      setProposal(null);
                    }}
                  >
                    <Check size={14} />
                    Apply draft
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={saveDraft.isPending}
                onClick={() => {
                  revision.current++;
                  markRound(proposalRound, { status: "discarded" });
                  setProposal(null);
                  setBase("custom");
                  setDesignNotice("");
                  setError("");
                }}
              >
                Discard proposal
              </button>
            </div>
          )}
          <div className="ai-preview-canvas" ref={canvas}>
            <div
              className={`ai-preview-device ${device}`}
              style={{ width: preview.width, zoom: preview.scale }}
            >
              {screen === "form" ? (
                <FormPreview
                  key={comparing ? "previous" : replay ? "replay-" + replay.run : "draft"}
                  replay={replay?.example}
                  highlightedFieldIds={replay ? [replay.example.target] : undefined}
                  title={previewDraft.title}
                  description={previewDraft.description}
                  fields={previewDraft.questions.map((question, order) => ({
                    id: question.key,
                    type: question.type,
                    label: question.label,
                    placeholder: question.placeholder,
                    required: question.required,
                    order,
                    validations: question.validation,
                    options: question.options.map((option, index) => ({ ...option, order: index })),
                  }))}
                  themeName="custom"
                  themeConfig={previewDraft.design}
                  isMultiPage={previewDraft.isMultiPage}
                  onEditField={comparing ? undefined : editPreviewQuestion}
                />
              ) : (
                <ProfessionalFormFrame
                  themeName="custom"
                  themeConfig={previewDraft.design}
                  title={
                    screen === "password"
                      ? previewDraft.design.states.passwordHeading
                      : previewDraft.title
                  }
                  description={
                    screen === "password"
                      ? previewDraft.design.states.passwordMessage
                      : previewDraft.description
                  }
                  preview
                >
                  <div
                    className={
                      screen === "password" ? "professional-question-form" : "professional-success"
                    }
                  >
                    <Sparkles size={32} style={{ color: previewDraft.design.colors.primary }} />
                    {screen !== "password" && (
                      <h2>
                        {screen === "success"
                          ? previewDraft.design.states.successHeading
                          : previewDraft.design.states.closedHeading}
                      </h2>
                    )}
                    {screen !== "password" && (
                      <p>
                        {screen === "success"
                          ? previewDraft.design.states.successMessage
                          : previewDraft.design.states.closedMessage}
                      </p>
                    )}
                    {screen === "password" && (
                      <>
                        <ProfessionalInput
                          label={previewDraft.design.copy.passwordLabel}
                          type="password"
                          disabled
                          placeholder={previewDraft.design.copy.passwordPlaceholder}
                        />
                        <button type="button" className="professional-submit" disabled>
                          {previewDraft.design.copy.passwordSubmit} →
                        </button>
                      </>
                    )}
                  </div>
                </ProfessionalFormFrame>
              )}
            </div>
          </div>
          <div className="ai-save-bar">
            <p>
              {savedForm
                ? "Your new draft is saved."
                : "Save creates a separate draft with your current questions and design."}
              <small>The source form and its responses are preserved.</small>
            </p>
            {savedForm ? (
              <Link className="ai-primary" href={`/dashboard/forms/${savedForm.id}/design`}>
                Open saved draft →
              </Link>
            ) : (
              <button
                type="button"
                className="ai-primary"
                disabled={saveDisabled}
                onClick={handleSave}
              >
                {saveDraft.isPending ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Check size={15} />
                )}
                Save as new draft
              </button>
            )}
          </div>
          <button
            type="button"
            className="ai-text-button"
            disabled={saveDraft.isPending}
            onClick={() => {
              if (dirty && !window.confirm("Restore the original form and discard this AI draft?"))
                return;
              generation.current++;
              revision.current++;
              setBusy(false);
              setProposal(null);
              setProposalHistory({ past: [], future: [] });
              setBase("current");
              setDesignNotice("");
              setStaleProposal(null);
              dispatch({ type: "change", value: structuredClone(initial) });
              setSavedSnapshot(JSON.stringify(initial));
              setDirection(undefined);
              setCompareRound(null);
              setBrief("");
              setMode("both");
              setRounds([]);
              setProposalRound(null);
              setError("");
              setSavedForm(null);
            }}
          >
            <RotateCcw size={13} />
            Restore original working draft
          </button>
        </div>
      </div>
      <AiSaveDesignDialog
        open={saveDesignOpen}
        onOpenChange={setSaveDesignOpen}
        design={draft.design}
        returnFocusRef={saveDesignTrigger}
      />
    </section>
  );
}
