"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crosshair,
  GitBranch,
  Info,
  Lock,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@ui-sdk/react/meter";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import {
  analyzeFormQuality,
  type QualityCategory,
  type QualityField,
  type QualityIssue,
} from "@repo/trpc/shared/form-quality";
import type { FormDesign } from "@repo/trpc/shared/design";

export interface QualityLinterPanelProps {
  title: string;
  description: string;
  fields: QualityField[];
  themeConfig?: FormDesign | null;
  onFocusField?: (id: string) => void;
  onOpenAiFix?: (prompt: string) => void;
}

const CATEGORIES: Array<{ id: "all" | QualityCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "clarity", label: "Clarity" },
  { id: "fairness", label: "Fairness / Bias" },
  { id: "privacy", label: "Privacy / PII" },
  { id: "accessibility", label: "Accessibility" },
  { id: "logic", label: "Logic Integrity" },
];

const METER_CATEGORIES: Array<{ id: QualityCategory; label: string }> = [
  { id: "clarity", label: "Clarity" },
  { id: "fairness", label: "Fairness / Bias" },
  { id: "privacy", label: "Privacy / PII" },
  { id: "accessibility", label: "Accessibility" },
  { id: "logic", label: "Logic Integrity" },
];

function scoreTone(score: number): "ok" | "warn" | "err" {
  if (score >= 85) return "ok";
  if (score >= 65) return "warn";
  return "err";
}

function toneColor(tone: "ok" | "warn" | "err"): string {
  if (tone === "ok") return "var(--r2-ok)";
  if (tone === "warn") return "var(--r2-warn)";
  return "var(--r2-err)";
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `~${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `~${mins}m` : `~${mins}m ${rem}s`;
}

function SeverityBadge({ severity }: { severity: QualityIssue["severity"] }) {
  if (severity === "error") {
    return (
      <span className="r2-chip r2-chip-err">
        <XCircle size={12} aria-hidden="true" />
        Error
      </span>
    );
  }
  if (severity === "warning") {
    return (
      <span className="r2-chip r2-chip-warn">
        <AlertTriangle size={12} aria-hidden="true" />
        Warning
      </span>
    );
  }
  return (
    <span className="r2-chip r2-chip-muted">
      <Info size={12} aria-hidden="true" />
      Info
    </span>
  );
}

export function QualityLinterPanel({
  title,
  description,
  fields,
  themeConfig,
  onFocusField,
  onOpenAiFix,
}: QualityLinterPanelProps) {
  const [selectedCategory, setSelectedCategory] = useState<"all" | QualityCategory>("all");

  const report = useMemo(
    () => analyzeFormQuality({ title, description, fields, themeConfig }),
    [title, description, fields, themeConfig],
  );

  const counts = useMemo(() => {
    const errors = report.issues.filter((i) => i.severity === "error").length;
    const warnings = report.issues.filter((i) => i.severity === "warning").length;
    const infos = report.issues.filter((i) => i.severity === "info").length;
    const byCategory: Record<QualityCategory, number> = {
      clarity: 0,
      fairness: 0,
      privacy: 0,
      accessibility: 0,
      logic: 0,
    };
    for (const issue of report.issues) {
      byCategory[issue.category] += 1;
    }
    return { errors, warnings, infos, byCategory };
  }, [report.issues]);

  const filteredIssues = useMemo(
    () =>
      selectedCategory === "all"
        ? report.issues
        : report.issues.filter((issue) => issue.category === selectedCategory),
    [report.issues, selectedCategory],
  );

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, report.score));
  const dashOffset = circumference - (clamped / 100) * circumference;
  const overallTone = scoreTone(report.score);
  const overallColor = toneColor(overallTone);

  const headline =
    report.score === 100
      ? "All clear and publish-ready"
      : report.score >= 85
        ? "Strong form quality"
        : report.score >= 65
          ? "A few polish items left"
          : "Critical quality fixes needed";

  const subtext =
    report.issues.length === 0
      ? "No issues found. Checks update as you edit."
      : `${counts.errors} error${counts.errors === 1 ? "" : "s"}, ${counts.warnings} warning${counts.warnings === 1 ? "" : "s"}, ${counts.infos} suggestion${counts.infos === 1 ? "" : "s"}`;

  return (
    <div className="r2-panel">
      <div className="r2-card r2-quality-hero">
        <div className="r2-gauge-wrap" role="img" aria-label={`Quality score ${report.score} out of 100, grade ${report.grade}`}>
          <svg className="r2-gauge-svg" viewBox="0 0 112 112" aria-hidden="true">
            <circle className="r2-gauge-track" cx="56" cy="56" r={radius} />
            <circle
              className="r2-gauge-arc"
              cx="56"
              cy="56"
              r={radius}
              stroke={overallColor}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="r2-gauge-center">
            <span className="r2-gauge-score">{report.score}</span>
            <span
              className={`r2-gauge-grade r2-chip-${overallTone}`}
            >
              Grade {report.grade}
            </span>
          </div>
        </div>
        <div className="r2-quality-summary">
          <span className="r2-section-label">Quality check</span>
          <div className="r2-quality-headline">{headline}</div>
          <p className="r2-quality-sub">{subtext}</p>
          <div className="r2-stats-row">
            <span className="r2-chip">
              <Clock size={11} aria-hidden="true" />
              {formatDuration(report.stats.estimatedSeconds)}
            </span>
            <span className="r2-chip">
              {report.stats.requiredCount} / {report.stats.fieldCount} required
            </span>
            <span className="r2-chip">
              <GitBranch size={11} aria-hidden="true" />
              {report.stats.conditionalCount} rule{report.stats.conditionalCount === 1 ? "" : "s"}
            </span>
            {report.stats.collectsPii ? (
              report.stats.hasConsentField ? (
                <span className="r2-chip r2-chip-ok">
                  <ShieldCheck size={11} aria-hidden="true" />
                  PII · Consent OK
                </span>
              ) : (
                <span className="r2-chip r2-chip-warn">
                  <Lock size={11} aria-hidden="true" />
                  PII · Needs consent
                </span>
              )
            ) : (
              <span className="r2-chip r2-chip-muted">
                <ShieldCheck size={11} aria-hidden="true" />
                No PII detected
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="r2-card">
        <div className="r2-section-label" style={{ marginBottom: 10 }}>
          Category Scores
        </div>
        <div className="r2-meters-grid">
          {METER_CATEGORIES.map(({ id, label }) => {
            const catScore = report.categoryScores[id];
            const tone = scoreTone(catScore);
            return (
              <Meter
                key={id}
                value={catScore}
                min={0}
                max={100}
                format={{ style: "decimal" }}
                className="r2-meter"
              >
                <div className="r2-meter-row">
                  <MeterLabel className="r2-meter-label">{label}</MeterLabel>
                  <MeterValue className="r2-meter-value">{catScore}/100</MeterValue>
                </div>
                <MeterTrack className="r2-meter-track">
                  <MeterIndicator className="r2-meter-indicator" data-tone={tone} />
                </MeterTrack>
              </Meter>
            );
          })}
        </div>
      </div>

      {report.score === 100 && report.issues.length === 0 ? (
        <div className="r2-all-clear">
          <CheckCircle2 size={32} color="var(--r2-ok)" aria-hidden="true" />
          <div className="r2-quality-headline">All clear — 100/100!</div>
          <p className="r2-quality-sub">
            Clarity, fairness, privacy, accessibility, and conditional logic checks all passed with zero issues.
          </p>
        </div>
      ) : (
        <div className="r2-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="r2-section-label">Filter Issues</div>
          <ToggleGroup
            className="r2-toggle-group"
            aria-label="Filter quality issues by category"
            value={[selectedCategory]}
            deselectable={false}
            onValueChange={(next) => {
              const first = next[0];
              if (first) setSelectedCategory(first as "all" | QualityCategory);
            }}
          >
            {CATEGORIES.map((cat) => {
              const count =
                cat.id === "all" ? report.issues.length : counts.byCategory[cat.id];
              return (
                <Toggle
                  key={cat.id}
                  value={cat.id}
                  className="r2-toggle-item r2-filter-pill"
                >
                  {cat.label} ({count})
                </Toggle>
              );
            })}
          </ToggleGroup>

          {filteredIssues.length === 0 ? (
            <div className="r2-issue-suggestion" style={{ textAlign: "center" }}>
              No issues in this category.
            </div>
          ) : (
            <div className="r2-issues-list axe-scrollbar">
              {filteredIssues.map((issue) => (
                <article
                  key={issue.id}
                  className="r2-issue-card"
                  data-severity={issue.severity}
                >
                  <div className="r2-issue-top">
                    <SeverityBadge severity={issue.severity} />
                    {issue.fieldLabel && (
                      <span
                        className="r2-chip r2-chip-muted"
                        style={{ maxWidth: "60%", overflow: "hidden", textOverflow: "ellipsis" }}
                        title={issue.fieldLabel}
                      >
                        {issue.fieldLabel}
                      </span>
                    )}
                  </div>
                  <div className="r2-issue-title">{issue.title}</div>
                  <p className="r2-issue-detail">{issue.detail}</p>
                  <div className="r2-issue-suggestion">{issue.suggestion}</div>
                  {(issue.fieldId && onFocusField) || (issue.fixPrompt && onOpenAiFix) ? (
                    <div className="r2-issue-actions">
                      {issue.fieldId && onFocusField && (
                        <button
                          type="button"
                          className="r2-btn r2-btn-sm"
                          onClick={() => onFocusField(issue.fieldId!)}
                        >
                          <Crosshair size={12} aria-hidden="true" />
                          Focus field
                        </button>
                      )}
                      {issue.fixPrompt && onOpenAiFix && (
                        <button
                          type="button"
                          className="r2-btn r2-btn-sm r2-btn-primary"
                          onClick={() => onOpenAiFix(issue.fixPrompt!)}
                        >
                          <Sparkles size={12} aria-hidden="true" />
                          Fix with AI
                        </button>
                      )}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
