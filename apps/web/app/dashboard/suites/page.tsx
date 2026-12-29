"use client";
import { needsReviewerAccess, protectSuite } from "@repo/trpc/shared/suite-policy";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import {
  AlertCircle,
  ArrowRight,
  BriefcaseBusiness,
  CodeXml,
  GraduationCap,
  Check,
  Eye,
  Layers2,
  Loader2,
  MessageSquareText,
  PencilLine,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";
import { AI_PROMPT_LIMIT } from "@repo/trpc/shared/ai";
import { analyzeFormQuality, type FormQualityReport } from "@repo/trpc/shared/form-quality";
import type { AiSuiteProposal, SuiteEdge, SuiteStageProposal } from "@repo/trpc/shared/review2";
import { FormPreview } from "~/components/form-builder/form-preview";
import { trpc } from "~/trpc/client";

type Provider = "openrouter" | "gemini";

const DEMO_TEMPLATES = [
  {
    label: "Hackathon",
    icon: CodeXml,
    formNames: ["Team registration", "Project submission", "Judge evaluation", "Participant feedback"],
    audience: "Students and judges",
    tone: "energetic",
    prompt:
      "Run a college hackathon. Collect team details and project links, let judges score innovation and impact, and ask participants what to improve. Reuse team names where possible.",
  },
  {
    label: "Hiring",
    icon: BriefcaseBusiness,
    formNames: ["Job application", "Take-home assignment", "Interviewer feedback"],
    audience: "Applicants and interviewers",
    tone: "professional",
    prompt:
      "Hire an engineer. Ask applicants for their portfolio and experience, collect a link to their assignment, and give interviewers a private scorecard.",
  },
  {
    label: "Campus event",
    icon: GraduationCap,
    formNames: ["Workshop registration", "Event check-in", "Workshop feedback"],
    audience: "Students attending a workshop",
    tone: "friendly",
    prompt:
      "Organize a campus workshop. Let students choose a session, check in when they arrive and rate the workshop afterwards. Carry their name and email across forms.",
  },
];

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

function truncateText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function extractPaletteSwatches(design: unknown): string[] {
  if (!design || typeof design !== "object") return [];
  const colors = (design as { colors?: Record<string, unknown> }).colors;
  if (!colors || typeof colors !== "object") return [];
  return [colors.page, colors.card, colors.primary, colors.buttonText].filter(
    (v): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
  );
}

function computeStageQuality(
  stage: SuiteStageProposal,
  design: AiSuiteProposal["design"],
): FormQualityReport {
  return analyzeFormQuality({
    title: stage.title,
    description: stage.description,
    fields: stage.questions.map((q, index) => ({
      id: q.key,
      type: q.type,
      label: q.label,
      placeholder: q.placeholder,
      required: q.required,
      order: index,
      options: q.options,
      validations: q.validation,
    })),
    themeConfig: design,
  });
}

function removeStageQuestionSafely(stage: SuiteStageProposal, keyToRemove: string): SuiteStageProposal {
  const nextQuestions = stage.questions
    .filter((q) => q.key !== keyToRemove)
    .map((q) => {
      if (q.validation.logic?.fieldId === keyToRemove) {
        const { logic: _removed, ...restValidation } = q.validation;
        return { ...q, validation: restValidation };
      }
      return q;
    });
  return { ...stage, questions: nextQuestions };
}

function WorkflowPipelineSvg({
  stages,
  edges,
  selectedKey,
  qualityByKey,
  interviewEnabled,
  onSelect,
}: {
  stages: SuiteStageProposal[];
  edges: SuiteEdge[];
  selectedKey: string;
  qualityByKey: Map<string, FormQualityReport>;
  interviewEnabled: boolean;
  onSelect: (stageKey: string) => void;
}) {
  const nodeW = 216;
  const nodeH = 108;
  const gapX = 96;
  const padX = 28;
  const padY = 26;
  const hasSkipEdges = edges.some((edge) => {
    const fromIdx = stages.findIndex((s) => s.stageKey === edge.fromKey);
    const toIdx = stages.findIndex((s) => s.stageKey === edge.toKey);
    return fromIdx >= 0 && toIdx >= 0 && Math.abs(toIdx - fromIdx) !== 1;
  });
  const svgW = Math.max(700, padX * 2 + stages.length * nodeW + Math.max(0, stages.length - 1) * gapX);
  const svgH = nodeH + padY * 2 + (hasSkipEdges ? 54 : 20);
  const nodeX = (idx: number) => padX + idx * (nodeW + gapX);
  const midY = padY + nodeH / 2;

  return (
    <div className="r2-graph-wrap axe-scrollbar">
      <svg
        className="r2-graph-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label="How your forms connect"
        style={{ minWidth: svgW * 0.9 }}
      >
        <defs>
          <marker
            id="r2-studio-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path
              d="M 0 1 L 10 5 L 0 9 z"
              style={{ fill: "var(--ui-link, var(--console-accent, #36591e))" }}
            />
          </marker>
        </defs>

        <g style={{ color: "var(--ui-link, var(--console-accent, #36591e))" }}>
          {edges.map((edge, idx) => {
            const fromIdx = stages.findIndex((s) => s.stageKey === edge.fromKey);
            const toIdx = stages.findIndex((s) => s.stageKey === edge.toKey);
            if (fromIdx < 0 || toIdx < 0) return null;

            const isSequential = toIdx === fromIdx + 1;
            const x1 = nodeX(fromIdx) + nodeW;
            const x2 = nodeX(toIdx) - 4;
            const count = edge.autoRedirect ? edge.handoffFields.length : 0;
            const pillText = count ? `${count} answer${count === 1 ? "" : "s"}` : "No answers";

            if (isSequential) {
              const cx = (x1 + x2) / 2;
              const pillW = Math.max(66, Math.min(gapX - 10, pillText.length * 6.2 + 14));
              return (
                <g key={`${edge.fromKey}-${edge.toKey}-${idx}`}>
                  <line
                    x1={x1}
                    y1={midY}
                    x2={x2}
                    y2={midY}
                    className="r2-graph-edge-path"
                    markerEnd="url(#r2-studio-arrow)"
                  />
                  <rect
                    x={cx - pillW / 2}
                    y={midY - 24}
                    width={pillW}
                    height={18}
                    rx={9}
                    className="r2-graph-edge-pill"
                  />
                  <text
                    x={cx}
                    y={midY - 12}
                    textAnchor="middle"
                    className="r2-graph-edge-text"
                  >
                    {truncateText(pillText, 14)}
                  </text>
                  <text
                    x={cx}
                    y={midY + 18}
                    textAnchor="middle"
                    style={{
                      fill: "var(--ui-muted, var(--console-muted, #50604f))",
                      font: "600 9px var(--font-geist-mono), ui-monospace, monospace",
                    }}
                  >
                    {edge.autoRedirect ? "Automatic" : "Separate link"}
                  </text>
                </g>
              );
            }

            const startX = nodeX(fromIdx) + nodeW / 2;
            const endX = nodeX(toIdx) + nodeW / 2;
            const arcY = padY + nodeH + 40;
            const d = `M ${startX} ${padY + nodeH} Q ${(startX + endX) / 2} ${arcY} ${endX} ${padY + nodeH + 4}`;
            return (
              <g key={`${edge.fromKey}-${edge.toKey}-${idx}`}>
                <path
                  d={d}
                  className="r2-graph-edge-path"
                  strokeDasharray="5 4"
                  markerEnd="url(#r2-studio-arrow)"
                />
                <text
                  x={(startX + endX) / 2}
                  y={arcY - 2}
                  textAnchor="middle"
                  className="r2-graph-edge-text"
                >
                  {truncateText(pillText, 22)}
                </text>
              </g>
            );
          })}
        </g>

        {stages.map((stage, idx) => {
          const x = nodeX(idx);
          const selected = stage.stageKey === selectedKey;
          const quality = qualityByKey.get(stage.stageKey);
          return (
            <g
              key={stage.stageKey}
              className="r2-graph-node"
              data-selected={selected}
              role="button"
              tabIndex={0}
              aria-label={`Select form ${idx + 1}: ${stage.title}`}
              onClick={() => onSelect(stage.stageKey)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(stage.stageKey);
                }
              }}
            >
              <rect
                x={x}
                y={padY}
                width={nodeW}
                height={nodeH}
                rx={8}
                className="r2-node-card"
              />
              <rect
                x={x}
                y={padY}
                width={nodeW}
                height={5}
                rx={2}
                fill={
                  selected
                    ? "var(--ui-link, var(--console-accent, #36591e))"
                    : "var(--ui-border, var(--console-line, #ccd8c9))"
                }
              />
              <text x={x + 14} y={padY + 26} className="r2-node-eyebrow">
                {`FORM ${idx + 1} · ${truncateText(stage.role.toUpperCase(), 18)}`}
              </text>
              <text x={x + 14} y={padY + 50} className="r2-node-title">
                {truncateText(stage.title, 24)}
              </text>
              <text x={x + 14} y={padY + 72} className="r2-node-meta">
                {`${stage.questions.length} question${stage.questions.length === 1 ? "" : "s"}` +
                  (quality ? ` · Grade ${quality.grade} (${quality.score})` : "")}
              </text>
              <text x={x + 14} y={padY + 92} className="r2-node-meta">
                {interviewEnabled ? "AI interview enabled" : "Regular form"}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function showDrafts(section: HTMLElement | null) {
  if (!section) return;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: "start" });
}

export default function SuiteStudioPage() {
  const router = useRouter();
  const utils = trpc.useUtils();

  const [prompt, setPrompt] = useState("");
  const [formNames, setFormNames] = useState<string[]>([]);
  const [stageCount, setStageCount] = useState(3);
  const [audience, setAudience] = useState("");
  const [tone, setTone] = useState("professional");
  const [provider, setProvider] = useState<Provider>("openrouter");
  const [enableInterviewMode, setEnableInterviewMode] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<AiSuiteProposal | null>(null);
  const [selectedStageKey, setSelectedStageKey] = useState<string>("");
  const [stageViewMode, setStageViewMode] = useState<"edit" | "preview">("edit");
  const [saveRequestId, setSaveRequestId] = useState<string>(() => createUuid());

  const genSeqRef = useRef(0);
  const generateMutation = trpc.suite.generateSuite.useMutation();
  const saveMutation = trpc.suite.saveSuite.useMutation();
  const suitesQuery = trpc.suite.listSuites.useQuery(undefined, { staleTime: 0 });

  const stageQualityMap = useMemo(() => {
    const map = new Map<string, FormQualityReport>();
    if (!proposal) return map;
    for (const stage of proposal.stages) {
      map.set(stage.stageKey, computeStageQuality(stage, proposal.design));
    }
    return map;
  }, [proposal]);

  const suiteQualitySummary = useMemo(() => {
    if (!proposal || proposal.stages.length === 0) return null;
    const reports = [...stageQualityMap.values()];
    const avg = Math.round(reports.reduce((sum, r) => sum + r.score, 0) / reports.length);
    const grade = avg >= 90 ? "A" : avg >= 80 ? "B" : avg >= 70 ? "C" : avg >= 55 ? "D" : "F";
    const totalQuestions = proposal.stages.reduce((sum, s) => sum + s.questions.length, 0);
    return { score: avg, grade, totalQuestions };
  }, [proposal, stageQualityMap]);

  const activeStageKey =
    proposal && proposal.stages.some((s) => s.stageKey === selectedStageKey)
      ? selectedStageKey
      : proposal?.stages[0]?.stageKey ?? "";

  function mutateProposal(updater: (prev: AiSuiteProposal) => AiSuiteProposal) {
    setProposal((prev) => {
      if (!prev) return prev;
      const next = protectSuite(updater(prev));
      setSaveRequestId(createUuid());
      return next;
    });
  }

  function applyTemplate(template: (typeof DEMO_TEMPLATES)[number]) {
    setPrompt(template.prompt);
    setStageCount(template.formNames.length);
    setFormNames(template.formNames);
    setAudience(template.audience);
    setTone(template.tone);
    setGenerateError(null);
  }

  async function handleGenerate() {
    if (!prompt.trim()) {
      setGenerateError("Describe what you need or choose an example.");
      return;
    }
    setGenerateError(null);
    const runId = ++genSeqRef.current;
    setIsGenerating(true);
    try {
      const result = await generateMutation.mutateAsync({
        prompt: prompt.trim(),
        formNames: Array.from({ length: stageCount }, (_, i) => formNames[i] ?? ""),
        stageCount,
        audience: audience.trim() || undefined,
        tone: tone.trim() || undefined,
        provider,
      });
      if (genSeqRef.current !== runId) return;
      const { design } = result;
      setProposal(design.brand.name === "Your brand"
        ? {
            ...result,
            design: {
              ...design,
              brand: { ...design.brand, name: result.suiteName.slice(0, 80) },
            },
          }
        : result);
      setSelectedStageKey(result.stages[0]?.stageKey ?? "");
      setStageViewMode("edit");
      setSaveRequestId(createUuid());
      toast.success(`Your ${result.stages.length} draft forms are ready to review.`);
    } catch (err) {
      if (genSeqRef.current !== runId) return;
      setGenerateError(
        err instanceof Error
          ? err.message
          : "Could not generate the suite. Try again in a moment.",
      );
    } finally {
      if (genSeqRef.current === runId) {
        setIsGenerating(false);
      }
    }
  }

  function handleCancelGenerate() {
    genSeqRef.current += 1;
    setIsGenerating(false);
    toast.info("Stopped waiting. Any late results will be ignored.");
  }

  async function handleSaveSuite() {
    if (!proposal) return;
    if (!proposal.suiteName.trim()) {
      toast.error("Give your suite a name before saving.");
      return;
    }
    const invalidStage = proposal.stages.find(
      (s) => !s.title.trim() || s.questions.length === 0 || s.questions.some((q) => !q.label.trim()),
    );
    if (invalidStage) {
      toast.error(
        `Check "${invalidStage.title || invalidStage.stageKey}": every stage needs a title and non-empty question labels.`,
      );
      setSelectedStageKey(invalidStage.stageKey);
      return;
    }

    try {
      const saved = await saveMutation.mutateAsync({
        requestId: saveRequestId,
        suite: proposal,
        enableInterviewMode,
      });
      void utils.suite.listSuites.invalidate();
      void utils.form.getUserForms.invalidate();
      void utils.form.getWorkspaceOverview.invalidate();
      toast.success(`Saved ${saved.formIds.length} connected draft forms.`);
      router.push(`/dashboard/suites/${saved.suiteId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save suite drafts.");
    }
  }

  const swatches = proposal ? extractPaletteSwatches(proposal.design) : [];

  return (
    <div className="r2-suite-page">
      <header className="r2-suite-header r2-studio-heading">
        <div className="r2-suite-header-copy">
          <h1>Suite Studio</h1>
          <p>Create a set of linked forms. Each form covers one step, from sign-up to feedback.</p>
        </div>
        <a href="#r2-library-heading" className="console-button">
          <Layers2 size={16} aria-hidden="true" /> Saved suites
        </a>
      </header>

      <section className="r2-composer" aria-labelledby="r2-composer-heading">
        <div className="r2-brief">
          <div className="r2-template-row">
            <span>Try an example</span>
            {DEMO_TEMPLATES.map((example) => (
              <button
                key={example.label}
                type="button"
                className="r2-template-chip"
                disabled={isGenerating}
                onClick={() => applyTemplate(example)}
              >
                <example.icon size={15} aria-hidden="true" />
                {example.label}
              </button>
            ))}
          </div>

          <div className="r2-field">
            <div className="r2-brief-heading">
              <h2 id="r2-composer-heading">
                <label htmlFor="r2-suite-prompt">What are you organizing?</label>
              </h2>
              <span className="r2-char-hint">
                {prompt.length.toLocaleString()} / {AI_PROMPT_LIMIT.toLocaleString()}
              </span>
            </div>
            <textarea
              id="r2-suite-prompt"
              className="r2-textarea axe-scrollbar"
              maxLength={AI_PROMPT_LIMIT}
              placeholder="For example, students register for a workshop, check in on arrival and give feedback afterwards."
              value={prompt}
              disabled={isGenerating}
              onChange={(event) => {
                setPrompt(event.target.value);
                setGenerateError(null);
              }}
            />
          </div>

          <div className="r2-brief-settings">
            <div className="r2-field">
              <label htmlFor="r2-suite-audience">Who will fill these out? <span>(optional)</span></label>
              <input
                id="r2-suite-audience"
                className="r2-input"
                maxLength={200}
                placeholder="Students, teachers, guests…"
                value={audience}
                aria-describedby="r2-audience-help"
                disabled={isGenerating}
                onChange={(event) => setAudience(event.target.value)}
              />
            </div>
            <div className="r2-field">
              <label htmlFor="r2-suite-tone">Writing style</label>
              <select
                id="r2-suite-tone"
                className="r2-select"
                value={tone}
                disabled={isGenerating}
                onChange={(event) => setTone(event.target.value)}
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="concise">Concise</option>
                <option value="academic">Academic</option>
                <option value="energetic">Energetic</option>
              </select>
            </div>
            <div className="r2-field">
              <label htmlFor="r2-suite-provider">AI provider</label>
              <select
                id="r2-suite-provider"
                className="r2-select"
                value={provider}
                disabled={isGenerating}
                onChange={(event) => setProvider(event.target.value as Provider)}
              >
                <option value="openrouter">OpenRouter</option>
                <option value="gemini">Gemini</option>
              </select>
            </div>
            <p id="r2-audience-help">This helps AI word the questions. It doesn’t restrict access.</p>
          </div>

          <label className="r2-switch-label">
            <MessageSquareText aria-hidden="true" size={20} />
            <span>
              Offer an AI interview on every form
              <small>People can answer in a chat or use the regular form. They can review their answers before submitting.</small>
            </span>
            <Switch
              className="r2-switch"
              aria-label="Offer an AI interview on every form"
              checked={enableInterviewMode}
              disabled={isGenerating}
              onCheckedChange={(checked) => setEnableInterviewMode(checked === true)}
            >
              <SwitchThumb className="r2-switch-thumb" />
            </Switch>
          </label>
        </div>

        <div className="r2-plan">
          <div>
            <h2>Number of forms</h2>
            <div className="r2-stage-count-group" role="group" aria-label="Number of forms">
              {[2, 3, 4, 5].map((count) => (
                <button
                  key={count}
                  type="button"
                  className="r2-stage-count-btn"
                  aria-pressed={stageCount === count}
                  disabled={isGenerating}
                  onClick={() => setStageCount(count)}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p id="r2-plan-help">Name each form or let AI choose.</p>
            <ol aria-label="Form order">
              {Array.from({ length: stageCount }, (_, i) => (
                <li key={i}>
                  <span aria-hidden="true">{i + 1}</span>
                  <input
                    aria-label={`Form ${i + 1} name`}
                    aria-describedby="r2-plan-help"
                    placeholder={`Form ${i + 1}`}
                    maxLength={255}
                    value={formNames[i] ?? ""}
                    disabled={isGenerating}
                    onChange={(event) => {
                      const next = [...formNames];
                      next[i] = event.target.value;
                      setFormNames(next);
                    }}
                  />
                </li>
              ))}
            </ol>
          </div>

          <div className="r2-plan-action">
            {generateError && (
              <div role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                {generateError}
              </div>
            )}
            <button
              type="button"
              disabled={isGenerating || !prompt.trim() || saveMutation.isPending}
              onClick={() => void handleGenerate()}
            >
              {isGenerating ? (
                <Loader2 size={17} className="console-spinner" aria-hidden="true" />
              ) : (
                <Sparkles size={17} aria-hidden="true" />
              )}
              {isGenerating ? `Generating ${stageCount} forms…` : `Generate ${stageCount} forms`}
            </button>
            <p role="status">
              {isGenerating ? (
                <>
                  This can take up to two minutes. Keep this page open.{" "}
                  <button type="button" onClick={handleCancelGenerate}>Stop waiting</button>
                </>
              ) : !prompt.trim() ? (
                "Choose an example or add a description to start."
              ) : proposal ? (
                "New drafts will replace your unsaved changes."
              ) : (
                "Review and edit the drafts before saving."
              )}
            </p>
          </div>
        </div>
      </section>

      {proposal && !isGenerating && (
        <section
          ref={showDrafts}
          tabIndex={-1}
          className="r2-panel"
          aria-labelledby="r2-workspace-heading"
        >
          <div className="r2-panel-head">
            <div style={{ display: "grid", gap: 6, flex: "1 1 380px", minWidth: 0 }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <span className="r2-suite-eyebrow">
                  <Workflow size={12} aria-hidden="true" />
                  Unsaved drafts
                </span>
                {suiteQualitySummary && (
                  <span className="r2-quality-pill" data-grade={suiteQualitySummary.grade}>
                    Quality {suiteQualitySummary.grade} · {suiteQualitySummary.score}/100 avg
                  </span>
                )}
                <span className="r2-meta-pill">
                  {proposal.stages.length} forms · {suiteQualitySummary?.totalQuestions ?? 0}{" "}
                  questions
                </span>
              </div>
              <h2 id="r2-workspace-heading" className="r2-sr-only">
                Review your forms
              </h2>
              <input
                aria-label="Suite name"
                className="r2-input"
                style={{ fontSize: 18, fontWeight: 700, padding: "8px 12px" }}
                maxLength={255}
                value={proposal.suiteName}
                onChange={(event) =>
                  mutateProposal((prev) => ({ ...prev, suiteName: event.target.value }))
                }
              />
              <textarea
                aria-label="Suite description"
                className="r2-input r2-draft-description"
                rows={3}
                maxLength={3000}
                placeholder="Describe what these forms are for"
                value={proposal.description}
                onChange={(event) =>
                  mutateProposal((prev) => ({ ...prev, description: event.target.value }))
                }
              />
            </div>

            <div className="r2-header-actions">
              <button
                type="button"
                className="console-button"
                disabled={saveMutation.isPending}
                onClick={() => {
                  setProposal(null);
                  setSelectedStageKey("");
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Discard draft
              </button>
              <button
                type="button"
                className="console-button console-primary"
                disabled={saveMutation.isPending}
                onClick={() => void handleSaveSuite()}
              >
                {saveMutation.isPending ? (
                  <>
                    <Loader2 size={15} className="console-spinner" aria-hidden="true" />
                    Saving drafts…
                  </>
                ) : (
                  <>
                    <Save size={15} aria-hidden="true" />
                    Save all drafts
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="r2-brand-strip">
            <span className="r2-template-label">Shared design</span>
            <div className="r2-swatch-row" aria-label="Shared palette colors">
              {swatches.map((hex, i) => (
                <span
                  key={`${hex}-${i}`}
                  className="r2-swatch"
                  style={{ background: hex }}
                  title={hex}
                />
              ))}
            </div>
            <span className="r2-meta-pill">Font: {proposal.design.typography.font}</span>
            <span className="r2-meta-pill">Layout: {proposal.design.layout.mode}</span>
            {proposal.design.brand.name && proposal.design.brand.name !== proposal.suiteName && (
              <span className="r2-meta-pill">Brand: {proposal.design.brand.name}</span>
            )}
          </div>

          <WorkflowPipelineSvg
            stages={proposal.stages}
            edges={proposal.edges}
            selectedKey={activeStageKey}
            qualityByKey={stageQualityMap}
            interviewEnabled={enableInterviewMode}
            onSelect={(key) => {
              setSelectedStageKey(key);
            }}
          />

          <Tabs
            value={activeStageKey}
            onValueChange={(next) => {
              if (typeof next === "string") setSelectedStageKey(next);
            }}
          >
            <TabsList className="r2-tabs-list" aria-label="Forms in this suite">
              {proposal.stages.map((stage, idx) => (
                <TabsTab key={stage.stageKey} value={stage.stageKey} className="r2-tabs-tab">
                  <span className="r2-index-pill">{idx + 1}</span>
                  <span>{truncateText(stage.title || stage.role, 32)}</span>
                </TabsTab>
              ))}
            </TabsList>

            {proposal.stages.map((stage, stageIdx) => {
              const outgoingEdgeIndex = proposal.edges.findIndex(
                (edge) => edge.fromKey === stage.stageKey,
              );
              const outgoingEdge =
                outgoingEdgeIndex >= 0 ? proposal.edges[outgoingEdgeIndex] : undefined;
              const targetStage = outgoingEdge
                ? proposal.stages.find((s) => s.stageKey === outgoingEdge.toKey)
                : undefined;
              const quality = stageQualityMap.get(stage.stageKey);
              const isReviewerLink = needsReviewerAccess(stage.role, stage.title) ||
                Boolean(targetStage && needsReviewerAccess(targetStage.role, targetStage.title));

              return (
                <TabsPanel key={stage.stageKey} value={stage.stageKey} className="r2-stage-panel">
                  <div className="r2-stage-toolbar">
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <span className="r2-index-pill">Form {stageIdx + 1}</span>
                      {quality && (
                        <span className="r2-quality-pill" data-grade={quality.grade}>
                          Quality {quality.grade} · {quality.score}/100
                        </span>
                      )}
                      {enableInterviewMode && (
                        <span className="r2-meta-pill">
                          <MessageSquareText size={12} aria-hidden="true" />
                          AI interview enabled
                        </span>
                      )}
                    </div>

                    <div className="r2-header-actions">
                      <button
                        type="button"
                        className={`console-button${stageViewMode === "edit" ? " console-primary" : ""}`}
                        onClick={() => setStageViewMode("edit")}
                      >
                        <PencilLine size={14} aria-hidden="true" />
                        Edit form
                      </button>
                      <button
                        type="button"
                        className={`console-button${stageViewMode === "preview" ? " console-primary" : ""}`}
                        onClick={() => setStageViewMode("preview")}
                      >
                        <Eye size={14} aria-hidden="true" />
                        Preview with theme
                      </button>
                    </div>
                  </div>

                  {outgoingEdge && (
                    <div className="r2-handoff-strip">
                      <div style={{ display: "grid", gap: 6 }}>
                        <span className="r2-template-label">
                          Next form · {targetStage?.title ?? outgoingEdge.toKey}
                        </span>
                        <div className="r2-chip-list">
                          {outgoingEdge.autoRedirect && outgoingEdge.handoffFields.length > 0 ? (
                            outgoingEdge.handoffFields.map((fieldKey) => (
                              <span key={fieldKey} className="r2-handoff-chip">
                                <ArrowRight size={11} aria-hidden="true" />
                                {stage.questions.find((question) => question.key === fieldKey)?.label ?? fieldKey.replaceAll("_", " ")}
                              </span>
                            ))
                          ) : (
                            <span className="r2-meta-pill">No answers carried over</span>
                          )}
                        </div>
                      </div>
                      <label className="r2-switch-label">
                        <Switch
                          className="r2-switch"
                          disabled={isReviewerLink}
                          checked={!isReviewerLink && outgoingEdge.autoRedirect}
                          onCheckedChange={(checked) =>
                            mutateProposal((prev) => ({
                              ...prev,
                              edges: prev.edges.map((edge, idx) =>
                                idx === outgoingEdgeIndex
                                  ? { ...edge, autoRedirect: checked === true }
                                  : edge,
                              ),
                            }))
                          }
                        >
                          <SwitchThumb className="r2-switch-thumb" />
                        </Switch>
                        <span>
                          {isReviewerLink
                            ? "Reviewers need a separate link. Set a password before publishing."
                            : "Open the next form automatically after submission"}
                        </span>
                      </label>
                    </div>
                  )}

                  {stageViewMode === "preview" ? (
                    <div className="r2-preview-frame">
                      <FormPreview
                        title={stage.title}
                        description={stage.description || null}
                        fields={stage.questions.map((q, index) => ({
                          id: q.key,
                          type: q.type,
                          label: q.label,
                          placeholder: q.placeholder,
                          required: q.required,
                          order: index,
                          validations: q.validation,
                          options: q.options.map((opt, optIdx) => ({
                            label: opt.label,
                            value: opt.value,
                            order: optIdx,
                          })),
                        }))}
                        submitButtonText={
                          outgoingEdge?.autoRedirect
                            ? "Continue to next stage"
                            : proposal.design.copy.submit
                        }
                        themeName="custom"
                        themeConfig={proposal.design}
                        isMultiPage={stage.isMultiPage}
                      />
                    </div>
                  ) : (
                    <>
                      <div className="r2-stage-meta-grid">
                        <div className="r2-field">
                          <label htmlFor={`r2-st-title-${stage.stageKey}`}>Form title</label>
                          <input
                            id={`r2-st-title-${stage.stageKey}`}
                            className="r2-input"
                            maxLength={255}
                            value={stage.title}
                            onChange={(event) =>
                              mutateProposal((prev) => ({
                                ...prev,
                                stages: prev.stages.map((s) =>
                                  s.stageKey === stage.stageKey
                                    ? { ...s, title: event.target.value }
                                    : s,
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="r2-field">
                          <label htmlFor={`r2-st-role-${stage.stageKey}`}>Who fills this out?</label>
                          <input
                            id={`r2-st-role-${stage.stageKey}`}
                            className="r2-input"
                            maxLength={120}
                            value={stage.role}
                            onChange={(event) =>
                              mutateProposal((prev) => ({
                                ...prev,
                                stages: prev.stages.map((s) =>
                                  s.stageKey === stage.stageKey
                                    ? { ...s, role: event.target.value }
                                    : s,
                                ),
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className="r2-field">
                        <label htmlFor={`r2-st-desc-${stage.stageKey}`}>Form description</label>
                        <textarea
                          id={`r2-st-desc-${stage.stageKey}`}
                          className="r2-textarea"
                          style={{ minHeight: 72 }}
                          maxLength={5000}
                          value={stage.description}
                          onChange={(event) =>
                            mutateProposal((prev) => ({
                              ...prev,
                              stages: prev.stages.map((s) =>
                                s.stageKey === stage.stageKey
                                  ? { ...s, description: event.target.value }
                                  : s,
                              ),
                            }))
                          }
                        />
                      </div>

                      <div className="r2-question-list">
                        {stage.questions.map((question, qIdx) => (
                          <article key={question.key} className="r2-question-card">
                            <div className="r2-question-head">
                              <div className="r2-question-meta">
                                <span className="r2-index-pill">Q{qIdx + 1}</span>
                                <span className="r2-type-pill">
                                  {question.type.replace(/_/g, " ")}
                                </span>
                              </div>
                              <div className="r2-question-actions">
                                <button
                                  type="button"
                                  className="r2-icon-toggle"
                                  aria-pressed={question.required}
                                  onClick={() =>
                                    mutateProposal((prev) => ({
                                      ...prev,
                                      stages: prev.stages.map((s) =>
                                        s.stageKey === stage.stageKey
                                          ? {
                                              ...s,
                                              questions: s.questions.map((q) =>
                                                q.key === question.key
                                                  ? { ...q, required: !q.required }
                                                  : q,
                                              ),
                                            }
                                          : s,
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
                                  disabled={stage.questions.length <= 1}
                                  aria-label={`Delete question ${qIdx + 1}`}
                                  title={
                                    stage.questions.length <= 1
                                      ? "Each form needs at least one question"
                                      : "Delete question"
                                  }
                                  onClick={() =>
                                    mutateProposal((prev) => ({
                                      ...prev,
                                      stages: prev.stages.map((s) =>
                                        s.stageKey === stage.stageKey
                                          ? removeStageQuestionSafely(s, question.key)
                                          : s,
                                      ),
                                    }))
                                  }
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            <div className="r2-field">
                              <label
                                htmlFor={`r2-sq-${stage.stageKey}-${question.key}`}
                                className="r2-sr-only"
                              >
                                Question {qIdx + 1} label
                              </label>
                              <input
                                id={`r2-sq-${stage.stageKey}-${question.key}`}
                                className="r2-input"
                                maxLength={500}
                                value={question.label}
                                onChange={(event) =>
                                  mutateProposal((prev) => ({
                                    ...prev,
                                    stages: prev.stages.map((s) =>
                                      s.stageKey === stage.stageKey
                                        ? {
                                            ...s,
                                            questions: s.questions.map((q) =>
                                              q.key === question.key
                                                ? { ...q, label: event.target.value }
                                                : q,
                                            ),
                                          }
                                        : s,
                                    ),
                                  }))
                                }
                              />
                            </div>

                            {question.options.length > 0 && (
                              <div className="r2-chip-list">
                                {question.options.map((opt) => (
                                  <span key={opt.value} className="r2-meta-pill">
                                    {opt.label}
                                  </span>
                                ))}
                              </div>
                            )}
                          </article>
                        ))}
                      </div>

                      {quality && quality.issues.length > 0 && (
                        <div className="r2-summary-card">
                          <span className="r2-template-label">Quality highlights</span>
                          <div style={{ display: "grid", gap: 4 }}>
                            {quality.issues.slice(0, 3).map((issue) => (
                              <p key={issue.id} style={{ fontSize: 12 }}>
                                <strong>{issue.title}:</strong> {issue.suggestion}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </TabsPanel>
              );
            })}
          </Tabs>
        </section>
      )}

      <section className="r2-panel" aria-labelledby="r2-library-heading">
        <div className="r2-panel-head">
          <div>
            <h2 id="r2-library-heading">Saved suites</h2>
            <p>Open a suite to publish forms, share links or see how many people finished each step.</p>
          </div>
          <span className="r2-meta-pill">
            {suitesQuery.data?.suites.length ?? 0} saved
          </span>
        </div>

        {suitesQuery.isLoading ? (
          <div className="r2-skeleton-grid" aria-busy="true">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="r2-skeleton-card" aria-hidden="true" />
            ))}
          </div>
        ) : suitesQuery.error?.data?.code === "UNAUTHORIZED" ? (
          <div className="r2-error-box" role="alert">
            <Link href="/login" className="console-button">Sign in to see your suites</Link>
          </div>
        ) : suitesQuery.isError ? (
          <div className="r2-error-box" role="alert">
            <span>Could not load your saved suites.</span>
            <button
              type="button"
              className="console-button"
              onClick={() => void suitesQuery.refetch()}
            >
              Try again
            </button>
          </div>
        ) : !suitesQuery.data?.suites.length ? (
          <div className="r2-empty-state">
            <Layers2 size={26} aria-hidden="true" />
            <h3>No saved suites yet</h3>
            <p>
              When you save your draft forms, they’ll appear here together.
            </p>
          </div>
        ) : (
          <div className="r2-library-grid">
            {suitesQuery.data.suites.map((suite) => {
              const orderedStages = [...suite.stages].sort((a, b) => a.stageOrder - b.stageOrder);
              const publishedCount = orderedStages.filter((s) => s.status === "published").length;
              const maxSubs = Math.max(1, ...orderedStages.map((s) => s.submissions));
              const accent = extractPaletteSwatches(suite.designConfig)[2];

              return (
                <article
                  key={suite.id}
                  className="r2-suite-card"
                  style={accent ? { borderTopColor: accent } : undefined}
                >
                  <div className="r2-suite-card-head">
                    <div style={{ minWidth: 0 }}>
                      <h3>{suite.name}</h3>
                      <p>{suite.description || suite.promptSummary || "Connected multi-form suite"}</p>
                    </div>
                    <span
                      className="console-status"
                      data-status={
                        publishedCount === orderedStages.length && orderedStages.length > 0
                          ? "published"
                          : "draft"
                      }
                    >
                      {publishedCount}/{orderedStages.length} live
                    </span>
                  </div>

                  <div className="r2-chip-list">
                    {orderedStages.map((stage, idx) => (
                      <span key={stage.formId} className="r2-meta-pill">
                        {idx + 1}. {truncateText(stage.stageRole || stage.title, 14)}
                      </span>
                    ))}
                  </div>

                  <div className="r2-mini-funnel" aria-label="Stage submission funnel">
                    <div className="r2-mini-funnel-bars">
                      {orderedStages.map((stage) => {
                        const pct =
                          stage.submissions === 0
                            ? 6
                            : Math.max(14, Math.round((stage.submissions / maxSubs) * 100));
                        return (
                          <div key={stage.formId} className="r2-mini-funnel-col">
                            <span
                              className="r2-mini-funnel-bar"
                              style={{ height: `${pct}%` }}
                              title={`${stage.title}: ${stage.submissions} submissions`}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="r2-mini-funnel-labels">
                      <span>S1: {orderedStages[0]?.submissions ?? 0}</span>
                      <span>
                        S{orderedStages.length}:{" "}
                        {orderedStages[orderedStages.length - 1]?.submissions ?? 0}
                      </span>
                    </div>
                  </div>

                  <div className="r2-suite-card-foot">
                    <span>
                      Updated{" "}
                      {new Date(suite.updatedAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                    <Link
                      href={`/dashboard/suites/${suite.id}`}
                      className="r2-link-chip r2-link-chip-accent"
                    >
                      Open Suite
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
