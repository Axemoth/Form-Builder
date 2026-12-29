"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquare,
  MessageSquareText,
  Palette,
  PencilLine,
  Radio,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { LoadingState } from "~/components/layout/loading-state";
import { trpc } from "~/trpc/client";

type EdgeRecord = {
  fromKey?: string;
  toKey?: string;
  label?: string;
  handoffFields?: string[];
  autoRedirect?: boolean;
};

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

function parseEdges(raw: unknown): EdgeRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is EdgeRecord => Boolean(item && typeof item === "object"));
}

export default function SuiteCommandCenterPage() {
  const params = useParams<{ suiteId: string }>();
  const router = useRouter();
  const utils = trpc.useUtils();
  const suiteId = params?.suiteId ?? "";

  const [selectedStageKey, setSelectedStageKey] = useState<string>("");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const suiteQuery = trpc.suite.getSuiteById.useQuery(
    { id: suiteId },
    { enabled: Boolean(suiteId), staleTime: 0 },
  );

  const publishMutation = trpc.suite.publishSuite.useMutation({
    onSuccess: (res) => {
      void utils.suite.getSuiteById.invalidate({ id: suiteId });
      void utils.suite.listSuites.invalidate();
      void utils.form.getUserForms.invalidate();
      void utils.form.getWorkspaceOverview.invalidate();
      toast.success(
        `Published ${res.publishedCount} form${res.publishedCount === 1 ? "" : "s"}. All links are live.`,
      );
    },
    onError: (err) => {
      toast.error(err.message || "Could not publish these forms.");
    },
  });

  const deleteMutation = trpc.suite.deleteSuite.useMutation({
    onSuccess: () => {
      void utils.suite.listSuites.invalidate();
      void utils.form.getUserForms.invalidate();
      void utils.form.getWorkspaceOverview.invalidate();
      toast.success("Suite deleted.");
      setIsDeleteOpen(false);
      router.push("/dashboard/suites");
    },
    onError: (err) => {
      toast.error(err.message || "Could not delete suite.");
    },
  });

  const stages = useMemo(() => {
    const raw = suiteQuery.data?.stages ?? [];
    return [...raw].sort((a, b) => a.stageOrder - b.stageOrder);
  }, [suiteQuery.data]);

  const edges = useMemo(
    () => parseEdges(suiteQuery.data?.edges),
    [suiteQuery.data?.edges],
  );

  const swatches = useMemo(
    () => extractPaletteSwatches(suiteQuery.data?.designConfig),
    [suiteQuery.data?.designConfig],
  );

  const publishedCount = stages.filter((s) => s.status === "published").length;
  const totalSubmissions = stages.reduce((sum, s) => sum + s.submissions, 0);
  const firstViews = stages[0]?.views ?? 0;

  const journeysStarted = stages[0]?.journeys ?? 0;
  const journeysCompleted = stages[stages.length - 1]?.journeys ?? 0;
  const overallConversionPct = journeysStarted ? Math.round(100 * journeysCompleted / journeysStarted) : 0;
  const maxFunnelValue = Math.max(
    1,
    ...stages.flatMap((s) => [s.views, s.submissions]),
  );

  const activeStageKey =
    selectedStageKey && stages.some((s) => s.stageKey === selectedStageKey)
      ? selectedStageKey
      : stages[0]?.stageKey ?? "";

  async function handleCopyLink(slug: string, mode?: "interview") {
    const path = `/f/${slug}${mode === "interview" ? "?mode=interview" : ""}`;
    const url = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(`${slug}:${mode ?? "classic"}`);
      toast.success(mode === "interview" ? "Interview link copied." : "Public link copied.");
      window.setTimeout(() => setCopiedSlug(null), 1800);
    } catch {
      toast.error("Could not copy link. Copy it from the opened form page.");
    }
  }

  function handleSelectNode(stageKey: string) {
    setSelectedStageKey(stageKey);
    const el = document.getElementById(`r2-stage-card-${stageKey}`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  if (suiteQuery.isLoading) {
    return (
      <div className="r2-suite-page">
        <Link href="/dashboard/suites" className="r2-back-link">
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Suite Studio
        </Link>
        <LoadingState label="Loading your forms and responses…" />
      </div>
    );
  }

  if (suiteQuery.isError || !suiteQuery.data) {
    return (
      <div className="r2-suite-page">
        <Link href="/dashboard/suites" className="r2-back-link">
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Suite Studio
        </Link>
        <div className="r2-error-box" role="alert">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <AlertCircle size={16} aria-hidden="true" />
            {suiteQuery.error?.message || "This suite could not be loaded."}
          </span>
          <button type="button" className="console-button" onClick={() => void suiteQuery.refetch()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const suite = suiteQuery.data;
  const nodeW = 224;
  const nodeH = 114;
  const gapX = 136;
  const padX = 28;
  const padY = 26;
  const svgW = Math.max(760, padX * 2 + stages.length * nodeW + Math.max(0, stages.length - 1) * gapX);
  const svgH = nodeH + padY * 2 + 24;
  const nodeX = (idx: number) => padX + idx * (nodeW + gapX);
  const midY = padY + nodeH / 2;

  return (
    <div className="r2-suite-page">
      <Link href="/dashboard/suites" className="r2-back-link">
        <ArrowLeft size={14} aria-hidden="true" />
        Back to Suite Studio
      </Link>

      <header className="r2-suite-header">
        <div className="r2-suite-header-copy">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span className="r2-suite-eyebrow">
              <Workflow size={12} aria-hidden="true" />
              Suite details
            </span>
            <span
              className="console-status"
              data-status={
                publishedCount === stages.length && stages.length > 0 ? "published" : "draft"
              }
            >
              {publishedCount}/{stages.length} published
            </span>
          </div>
          <h1>{suite.name}</h1>
          <p>{suite.description || suite.promptSummary || "Linked forms"}</p>
        </div>

        <div className="r2-header-actions">
          {stages.length > 0 && publishedCount === stages.length ? (
            <Link
              href={`/f/${stages[0]!.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="console-button console-primary"
            >
              <ExternalLink size={15} aria-hidden="true" /> Start with the first form
            </Link>
          ) : (
            <button
              type="button"
              className="console-button console-primary"
              disabled={publishMutation.isPending || stages.length === 0}
              onClick={() => publishMutation.mutate({ suiteId: suite.id })}
            >
              {publishMutation.isPending ? (
                <>
                  <Loader2 size={15} className="console-spinner" aria-hidden="true" />
                  Publishing…
                </>
              ) : (
                <>
                  <Radio size={15} aria-hidden="true" />
                  Publish all forms
                </>
              )}
            </button>
          )}
          <button
            type="button"
            className="console-button r2-danger-btn"
            disabled={deleteMutation.isPending}
            onClick={() => setIsDeleteOpen(true)}
          >
            <Trash2 size={15} aria-hidden="true" />
            Delete suite
          </button>
        </div>
      </header>

      {publishMutation.error && (
        <div className="r2-error-box" role="alert">
          {publishMutation.error.message}
          {publishMutation.error.message.includes("verify your email") && (
            <Link href="/dashboard" className="console-button">Go to email verification</Link>
          )}
        </div>
      )}

      {swatches.length > 0 && (
        <div className="r2-brand-strip">
          <span className="r2-template-label">Shared suite palette</span>
          <div className="r2-swatch-row">
            {swatches.map((hex, i) => (
              <span
                key={`${hex}-${i}`}
                className="r2-swatch"
                style={{ background: hex }}
                title={hex}
              />
            ))}
          </div>
          {suite.promptSummary && (
            <span className="r2-meta-pill">{truncateText(suite.promptSummary, 72)}</span>
          )}
        </div>
      )}

      <section className="r2-kpi-strip" aria-label="Suite overview metrics">
        <article className="r2-kpi">
          <span>FORMS</span>
          <strong>{stages.length}</strong>
          <small>{publishedCount} live · {stages.length - publishedCount} draft</small>
        </article>
        <article className="r2-kpi">
          <span>ENTRY VIEWS</span>
          <strong>{firstViews.toLocaleString()}</strong>
          <small>Visits to the first form</small>
        </article>
        <article className="r2-kpi">
          <span>TOTAL SUBMISSIONS</span>
          <strong>{totalSubmissions.toLocaleString()}</strong>
          <small>Across all forms</small>
        </article>
        <article className="r2-kpi">
          <span>LINKED COMPLETIONS</span>
          <strong>{overallConversionPct}%</strong>
          <small>
            {journeysCompleted} of {journeysStarted} started journeys completed
          </small>
        </article>
      </section>

      <section className="r2-panel" aria-labelledby="r2-live-graph-heading">
        <div className="r2-panel-head">
          <div>
            <h2 id="r2-live-graph-heading">How the forms connect</h2>
            <p>Select a form to edit it, see responses or share it.</p>
          </div>
        </div>

        <div className="r2-graph-wrap axe-scrollbar">
          <svg
            className="r2-graph-svg"
            viewBox={`0 0 ${svgW} ${svgH}`}
            role="img"
            aria-label="Live suite workflow pipeline graph"
          >
            <defs>
              <marker
                id="r2-live-arrow"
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
              {stages.slice(0, -1).map((stage, idx) => {
                const next = stages[idx + 1];
                if (!next) return null;
                const matchedEdge = edges.find(
                  (e) => e.fromKey === stage.stageKey && e.toKey === next.stageKey,
                );
                const carried = stage.handoffParams ?? [];
                const x1 = nodeX(idx) + nodeW;
                const x2 = nodeX(idx + 1) - 4;
                const cx = (x1 + x2) / 2;
                const label = carried.length
                  ? `${carried.length} answer${carried.length === 1 ? "" : "s"}`
                  : "No answers";
                const pillW = Math.max(72, Math.min(gapX - 18, label.length * 6.4 + 16));
                return (
                  <g key={`${stage.formId}-${next.formId}`}>
                    <line
                      x1={x1}
                      y1={midY}
                      x2={x2}
                      y2={midY}
                      className="r2-graph-edge-path"
                      markerEnd="url(#r2-live-arrow)"
                    />
                    <rect
                      x={cx - pillW / 2}
                      y={midY - 24}
                      width={pillW}
                      height={18}
                      rx={9}
                      className="r2-graph-edge-pill"
                    />
                    <text x={cx} y={midY - 12} textAnchor="middle" className="r2-graph-edge-text">
                      {truncateText(label, 14)}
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
                      {stage.redirectUrl || matchedEdge?.autoRedirect ? "Automatic" : "Separate link"}
                    </text>
                  </g>
                );
              })}
            </g>

            {stages.map((stage, idx) => {
              const x = nodeX(idx);
              const selected = stage.stageKey === activeStageKey;
              const isPublished = stage.status === "published";
              return (
                <g
                  key={stage.formId}
                  className="r2-graph-node"
                  data-selected={selected}
                  role="button"
                  tabIndex={0}
                  aria-label={`Focus stage ${idx + 1}: ${stage.title}`}
                  onClick={() => handleSelectNode(stage.stageKey)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      handleSelectNode(stage.stageKey);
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
                      isPublished
                        ? "var(--ui-success, var(--console-success, #315e32))"
                        : "var(--ui-warning, var(--console-warning, #6e471d))"
                    }
                  />
                  <text x={x + 14} y={padY + 26} className="r2-node-eyebrow">
                    {`S${idx + 1} · ${isPublished ? "PUBLISHED" : stage.status.toUpperCase()}`}
                  </text>
                  <text x={x + 14} y={padY + 50} className="r2-node-title">
                    {truncateText(stage.title, 25)}
                  </text>
                  <text x={x + 14} y={padY + 72} className="r2-node-meta">
                    {truncateText(stage.stageRole || "Stage", 28)}
                  </text>
                  <text x={x + 14} y={padY + 95} className="r2-node-meta">
                    {`${stage.views} ${stage.views === 1 ? "view" : "views"} · ${stage.submissions} ${stage.submissions === 1 ? "sub" : "subs"} · ${stage.fieldCount} ${stage.fieldCount === 1 ? "field" : "fields"}`}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      <section className="r2-panel" aria-labelledby="r2-funnel-heading">
        <div className="r2-panel-head">
          <div>
            <h2 id="r2-funnel-heading">Completion by form</h2>
            <p>We track progress when the same person continues to the next form. Manual links and reviewer forms start a new session.</p>
          </div>
          {firstViews === 0 && totalSubmissions === 0 ? (
            <span className="r2-meta-pill">Linked completion: 0%</span>
          ) : (
            <span
              className="r2-quality-pill"
              data-grade={
                overallConversionPct >= 40 ? "A" : overallConversionPct >= 15 ? "C" : "D"
              }
            >
              Linked completion: {overallConversionPct}%
            </span>
          )}
        </div>

        <div className="r2-funnel-list">
          {stages.map((stage, idx) => {
            const barWidth =
              stage.submissions === 0
                ? 0
                : Math.max(4, Math.round((stage.submissions / maxFunnelValue) * 100));
            const viewBarWidth =
              stage.views === 0 ? 0 : Math.max(4, Math.round((stage.views / maxFunnelValue) * 100));
            const stageConv =
              stage.views > 0
                ? Math.min(100, Math.round((stage.submissions / stage.views) * 100))
                : 0;
            const prevSubs = idx > 0 ? stages[idx - 1]?.submissions ?? 0 : 0;
            const handoffPct =
              idx > 0 && prevSubs > 0
                ? Math.min(100, Math.round((stage.linked / prevSubs) * 100))
                : null;

            return (
              <article key={stage.formId} className="r2-funnel-row">
                <div className="r2-funnel-row-head">
                  <div className="r2-funnel-row-title">
                    <span className="r2-index-pill">Form {idx + 1}</span>
                    <span>{stage.title}</span>
                  </div>
                  <div className="r2-funnel-row-stats">
                    <span>{stage.views.toLocaleString()} {stage.views === 1 ? "view" : "views"}</span>
                    <span>{stage.submissions.toLocaleString()} {stage.submissions === 1 ? "submission" : "submissions"}</span>
                    <span className="r2-meta-pill">{stageConv}% submitted</span>
                    {handoffPct !== null && (
                      <span className="r2-handoff-chip">
                        <ArrowRight size={11} aria-hidden="true" />
                        {handoffPct}% continued from form {idx}
                      </span>
                    )}
                  </div>
                </div>
                <div
                  className="r2-funnel-track"
                  title={`${stage.views} views`}
                  aria-label={`${stage.title} views bar`}
                >
                  <div
                    className="r2-funnel-bar"
                    style={{ width: `${viewBarWidth}%`, opacity: 0.34 }}
                  />
                </div>
                <div
                  className="r2-funnel-track"
                  title={`${stage.submissions} submissions`}
                  aria-label={`${stage.title} submissions bar`}
                >
                  <div className="r2-funnel-bar" style={{ width: `${barWidth}%` }} />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="r2-panel" aria-labelledby="r2-stages-heading">
        <div className="r2-panel-head">
          <div>
            <h2 id="r2-stages-heading">Forms in this suite</h2>
            <p>Edit a form or share its link after publishing.</p>
          </div>
        </div>

        <div className="r2-stages-grid">
          {stages.map((stage, idx) => {
            const prefix = `/dashboard/forms/${stage.formId}`;
            const publicPath = `/f/${stage.slug}`;
            const interviewPath = `/f/${stage.slug}?mode=interview`;
            const isCopied = copiedSlug === `${stage.slug}:classic`;
            const isInterviewCopied = copiedSlug === `${stage.slug}:interview`;

            return (
              <article
                key={stage.formId}
                id={`r2-stage-card-${stage.stageKey}`}
                className="r2-stage-card"
                data-selected={stage.stageKey === activeStageKey}
              >
                <div className="r2-stage-card-head">
                  <div style={{ minWidth: 0 }}>
                    <span className="r2-template-label">
                      Form {idx + 1} · {stage.stageRole || "Step"}
                    </span>
                    <h3>{stage.title}</h3>
                    {stage.description && <p>{stage.description}</p>}
                  </div>
                  <span className="console-status" data-status={stage.status}>
                    {stage.status}
                  </span>
                </div>

                <div className="r2-stage-stats">
                  <div>
                    <span>QUESTIONS</span>
                    <strong>{stage.fieldCount}</strong>
                  </div>
                  <div>
                    <span>VIEWS</span>
                    <strong>{stage.views.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span>SUBMISSIONS</span>
                    <strong>{stage.submissions.toLocaleString()}</strong>
                  </div>
                </div>

                {stage.handoffParams && stage.handoffParams.length > 0 && (
                  <div className="r2-chip-list">
                    <span className="r2-template-label" style={{ alignSelf: "center" }}>
                      Carries forward
                    </span>
                    {stage.handoffParams.map((field) => (
                      <span key={field} className="r2-handoff-chip">
                        <ArrowRight size={11} aria-hidden="true" />
                        {field.replaceAll("_", " ")}
                      </span>
                    ))}
                  </div>
                )}

                <div className="r2-stage-links">
                  <Link href={`${prefix}/edit`} className="r2-link-chip">
                    <PencilLine size={13} aria-hidden="true" />
                    Builder
                  </Link>
                  <Link href={`${prefix}/design`} className="r2-link-chip">
                    <Palette size={13} aria-hidden="true" />
                    Design Studio
                  </Link>
                  <Link href={`${prefix}/responses`} className="r2-link-chip">
                    <MessageSquare size={13} aria-hidden="true" />
                    Responses
                  </Link>
                  <Link href={`${prefix}/analytics`} className="r2-link-chip">
                    <BarChart3 size={13} aria-hidden="true" />
                    Analytics
                  </Link>
                  {stage.status === "published" && (
                    <>
                      <button
                        type="button"
                        className="r2-link-chip"
                        onClick={() => void handleCopyLink(stage.slug)}
                      >
                        {isCopied ? (
                          <Check size={13} aria-hidden="true" />
                        ) : (
                          <Copy size={13} aria-hidden="true" />
                        )}
                        {isCopied ? "Copied" : "Copy form link"}
                      </button>
                      <Link
                        href={publicPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="r2-link-chip r2-link-chip-accent"
                      >
                        <ExternalLink size={13} aria-hidden="true" />
                        Open live form
                      </Link>
                      {stage.interviewEnabled && (
                        <>
                          <Link
                            href={interviewPath}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="r2-link-chip"
                          >
                            <MessageSquareText size={13} aria-hidden="true" />
                            Open AI interview
                          </Link>
                          <button
                            type="button"
                            className="r2-link-chip"
                            onClick={() => void handleCopyLink(stage.slug, "interview")}
                            aria-label={`Copy interview link for ${stage.title}`}
                          >
                            {isInterviewCopied ? (
                              <Check size={13} aria-hidden="true" />
                            ) : (
                              <Copy size={13} aria-hidden="true" />
                            )}
                            Copy interview link
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <DialogBackdrop className="r2-dialog-backdrop" />
        <DialogContent className="professional-ui r2-dialog-content r2-dialog-content-sm">
          <header className="r2-dialog-header">
            <div>
              <DialogTitle className="r2-dialog-title">Delete this suite?</DialogTitle>
              <DialogDescription className="r2-dialog-desc">
                This removes “{suite.name}” from your Suite Studio library. Review stage links
                before confirming.
              </DialogDescription>
            </div>
            <DialogClose className="r2-dialog-close" aria-label="Close delete confirmation">
              <X size={16} aria-hidden="true" />
            </DialogClose>
          </header>
          <footer className="r2-dialog-footer" style={{ justifyContent: "flex-end" }}>
            <div className="r2-dialog-footer-actions">
              <DialogClose className="console-button" disabled={deleteMutation.isPending}>
                Cancel
              </DialogClose>
              <button
                type="button"
                className="console-button r2-danger-btn"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate({ suiteId: suite.id })}
              >
                {deleteMutation.isPending ? (
                  <>
                    <Loader2 size={14} className="console-spinner" aria-hidden="true" />
                    Deleting…
                  </>
                ) : (
                  <>
                    <Trash2 size={14} aria-hidden="true" />
                    Delete suite
                  </>
                )}
              </button>
            </div>
          </footer>
        </DialogContent>
      </Dialog>
    </div>
  );
}
