"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crosshair,
  Loader2,
  Monitor,
  Play,
  ShieldCheck,
  Smartphone,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@ui-sdk/react/meter";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { AI_FIELD_TYPES } from "@repo/trpc/shared/ai";
import { type QualityField, traceVisiblePath } from "@repo/trpc/shared/form-quality";
import type { SimulationPersona, SimulationResult } from "@repo/trpc/shared/review2";
import { trpc } from "~/trpc/client";

export interface SimulatorPanelProps {
  title: string;
  description: string;
  fields: QualityField[];
  onHighlightIdsChange?: (ids: string[]) => void;
}

type AiFieldType = (typeof AI_FIELD_TYPES)[number];

const ALLOWED_TYPES = new Set<string>(AI_FIELD_TYPES);

const ARCHETYPE_LABELS: Record<SimulationPersona["archetype"], string> = {
  happy_path: "Happy Path",
  mobile_impatient: "Mobile Impatient",
  edge_case: "Edge Case",
  branch_explorer: "Branch Explorer",
  adversarial: "Adversarial",
};

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

function formatAnswer(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  return String(value);
}

function riskTone(risk: SimulationPersona["dropoffRisk"]): "ok" | "warn" | "err" {
  if (risk === "low") return "ok";
  if (risk === "medium") return "warn";
  return "err";
}

export function SimulatorPanel({
  title,
  description,
  fields,
  onHighlightIdsChange,
}: SimulatorPanelProps) {
  const [useAiCritique, setUseAiCritique] = useState(false);
  const [provider, setProvider] = useState<"openrouter" | "gemini">("openrouter");
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [inspectedPersonaId, setInspectedPersonaId] = useState<string | null>(null);

  const simulateMutation = trpc.ai.simulateForm.useMutation();

  const fieldLabelMap = useMemo(
    () => new Map(fields.map((f, idx) => [f.id, f.label || `Question ${idx + 1}`])),
    [fields],
  );

  useEffect(() => {
    return () => {
      onHighlightIdsChange?.([]);
    };
  }, [onHighlightIdsChange]);

  const handleRunSimulation = async () => {
    if (fields.length === 0) {
      toast.error("Add at least one question before running a simulation.");
      return;
    }

    try {
      const payloadFields = fields.map((f, idx) => ({
        id: f.id,
        type: (ALLOWED_TYPES.has(f.type) ? f.type : "short_text") as AiFieldType,
        label: f.label,
        placeholder: f.placeholder ?? undefined,
        required: f.required,
        order: f.order ?? idx,
        options: f.options?.map((o) => ({ label: o.label, value: o.value })),
        validations: f.validations
          ? {
              min: f.validations.min,
              max: f.validations.max,
              minLength: f.validations.minLength,
              maxLength: f.validations.maxLength,
              pattern: f.validations.pattern,
              logic: f.validations.logic,
            }
          : null,
      }));

      const data = await simulateMutation.mutateAsync({
        title: title || "Untitled form",
        description: description || "",
        fields: payloadFields,
        useAiCritique,
        provider: useAiCritique ? provider : undefined,
      });

      setResult(data);
      if (useAiCritique && !data.aiCritique) toast.warning("AI feedback is unavailable. You can still review the test results.");
      setInspectedPersonaId(null);
      onHighlightIdsChange?.([]);
      toast.success(
        useAiCritique
          ? "Simulation complete."
          : "Sample answers tested.",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Simulation failed.";
      toast.error(message);
    }
  };

  const handleInspectPersona = (persona: SimulationPersona) => {
    if (inspectedPersonaId === persona.id) {
      setInspectedPersonaId(null);
      onHighlightIdsChange?.([]);
      return;
    }
    setInspectedPersonaId(persona.id);
    const trace = traceVisiblePath(fields, persona.answers);
    onHighlightIdsChange?.(trace.visibleIds);
  };

  const submitCount = result ? result.personas.filter((p) => p.wouldSubmit).length : 0;

  return (
    <div className="r2-panel">
      <div className="r2-sandbox-banner">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
          <ShieldCheck size={16} aria-hidden="true" />
          Test answers won’t appear in Responses.
        </span>
      </div>

      <div className="r2-card r2-sim-controls">
        <button
          type="button"
          className="r2-btn r2-btn-primary"
          style={{ width: "100%", minHeight: 38, fontSize: 12.5 }}
          disabled={simulateMutation.isPending || fields.length === 0}
          onClick={handleRunSimulation}
        >
          {simulateMutation.isPending ? (
            <>
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              Testing different answer paths…
            </>
          ) : useAiCritique ? (
            <>
              <Sparkles size={14} aria-hidden="true" />
              Run test with AI feedback
            </>
          ) : (
            <>
              <Play size={14} aria-hidden="true" />
              Test with sample answers
            </>
          )}
        </button>

        {fields.length === 0 && (
          <p className="r2-quality-sub">Add at least one question to test completion and branching.</p>
        )}

        <div className="r2-sim-ai-row">
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontSize: 11.5,
              fontWeight: 600,
              color: "var(--r2-ink)",
              cursor: "pointer",
            }}
          >
            <Switch
              checked={useAiCritique}
              onCheckedChange={setUseAiCritique}
              className="r2-switch"
            >
              <SwitchThumb className="r2-switch-thumb" />
            </Switch>
            Ask AI to suggest improvements
          </label>

          {useAiCritique && (
            <Select
              value={provider}
              onValueChange={(next) => {
                if (next === "openrouter" || next === "gemini") setProvider(next);
              }}
              items={[
                { value: "openrouter", label: "OpenRouter" },
                { value: "gemini", label: "Gemini" },
              ]}
            >
              <SelectTrigger aria-label="AI critique provider" className="r2-select-trigger">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="r2-select-content">
                <SelectItem value="openrouter" className="r2-select-item">
                  OpenRouter
                  <SelectItemIndicator />
                </SelectItem>
                <SelectItem value="gemini" className="r2-select-item">
                  Gemini
                  <SelectItemIndicator />
                </SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {simulateMutation.error && (
        <div
          role="alert"
          className="r2-issue-card"
          data-severity="error"
          style={{ fontSize: 12, color: "var(--r2-err)" }}
        >
          {simulateMutation.error.message}
        </div>
      )}

      {result && (
        <>
          <div className="r2-kpi-grid">
            <div className="r2-kpi-card">
              <span className="r2-section-label">Estimated completion</span>
              <span
                className="r2-kpi-value"
                style={{
                  color:
                    result.predictedCompletionRate >= 80
                      ? "var(--r2-ok)"
                      : result.predictedCompletionRate >= 55
                        ? "var(--r2-warn)"
                        : "var(--r2-err)",
                }}
              >
                {Math.round(result.predictedCompletionRate)}%
              </span>
            </div>
            <div className="r2-kpi-card">
              <span className="r2-section-label">Average time</span>
              <span className="r2-kpi-value">
                {formatDuration(result.avgEstimatedSeconds)}
              </span>
            </div>
            <div className="r2-kpi-card">
              <span className="r2-section-label">Tests completed</span>
              <span className="r2-kpi-value">
                {submitCount} / {result.personas.length}
              </span>
            </div>
          </div>

          {result.aiCritique && (
            <div className="r2-critique-card">
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={14} color="var(--r2-accent)" aria-hidden="true" />
                <span className="r2-section-label" style={{ color: "var(--r2-accent)" }}>
                  AI suggestions
                </span>
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--r2-ink)", lineHeight: 1.35 }}>
                {result.aiCritique.headline}
              </div>
              <div className="r2-critique-cols">
                {result.aiCritique.topRisks.length > 0 && (
                  <div>
                    <div className="r2-section-label" style={{ color: "var(--r2-err)" }}>
                      Top Risks
                    </div>
                    <ul className="r2-critique-list">
                      {result.aiCritique.topRisks.map((risk) => (
                        <li key={risk}>{risk}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.aiCritique.quickWins.length > 0 && (
                  <div>
                    <div className="r2-section-label" style={{ color: "var(--r2-ok)" }}>
                      Quick Wins
                    </div>
                    <ul className="r2-critique-list">
                      {result.aiCritique.quickWins.map((win) => (
                        <li key={win}>{win}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            <div className="r2-section-label">Test respondents</div>
            {result.personas.map((persona) => {
              const isInspected = inspectedPersonaId === persona.id;
              const tone = riskTone(persona.dropoffRisk);
              const answerEntries = Object.entries(persona.answers);
              return (
                <article
                  key={persona.id}
                  className="r2-persona-card"
                  data-active={isInspected}
                >
                  <div className="r2-persona-head">
                    <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      {persona.device === "mobile" ? (
                        <Smartphone size={14} color="var(--r2-muted)" aria-hidden="true" />
                      ) : (
                        <Monitor size={14} color="var(--r2-muted)" aria-hidden="true" />
                      )}
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--r2-ink)" }}>
                        {persona.name}
                      </span>
                      <span className="r2-chip r2-chip-muted">
                        {ARCHETYPE_LABELS[persona.archetype]}
                      </span>
                    </div>
                    <span className={`r2-chip r2-chip-${tone}`}>
                      {persona.dropoffRisk} risk
                    </span>
                  </div>

                  <p className="r2-issue-detail">{persona.summary}</p>

                  <div className="r2-stats-row">
                    <span className={`r2-chip ${persona.wouldSubmit ? "r2-chip-ok" : "r2-chip-err"}`}>
                      {persona.wouldSubmit ? (
                        <CheckCircle2 size={11} aria-hidden="true" />
                      ) : (
                        <XCircle size={11} aria-hidden="true" />
                      )}
                      {persona.wouldSubmit ? "Would submit" : "Likely dropoff"}
                    </span>
                    <span className="r2-chip r2-chip-muted">
                      <Clock size={11} aria-hidden="true" />
                      {formatDuration(persona.estimatedSeconds)}
                    </span>
                    <span className="r2-chip r2-chip-muted">
                      {persona.visibleCount} shown · {persona.hiddenCount} hidden
                    </span>
                  </div>

                  {persona.frictionNotes.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                      {persona.frictionNotes.map((note) => (
                        <span key={note} className="r2-chip r2-chip-warn" style={{ whiteSpace: "normal" }}>
                          <AlertTriangle size={11} aria-hidden="true" />
                          {note}
                        </span>
                      ))}
                    </div>
                  )}

                  {persona.validationErrors.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                      {persona.validationErrors.map((errText) => (
                        <span key={errText} className="r2-chip r2-chip-err" style={{ whiteSpace: "normal" }}>
                          <XCircle size={11} aria-hidden="true" />
                          {errText}
                        </span>
                      ))}
                    </div>
                  )}

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button
                      type="button"
                      className={`r2-btn r2-btn-sm ${isInspected ? "r2-btn-primary" : ""}`}
                      onClick={() => handleInspectPersona(persona)}
                    >
                      <Crosshair size={12} aria-hidden="true" />
                      {isInspected ? "Hide Path" : "Inspect Path"}
                    </button>
                  </div>

                  {isInspected && (
                    <div className="r2-persona-answers">
                      <div className="r2-section-label">Synthetic Answers</div>
                      {answerEntries.length === 0 ? (
                        <span className="r2-quality-sub">No answers submitted by this persona.</span>
                      ) : (
                        answerEntries.map(([fieldId, answer]) => (
                          <div key={fieldId} className="r2-persona-answer-row">
                            <span style={{ color: "var(--r2-muted)", fontWeight: 600 }}>
                              {fieldLabelMap.get(fieldId) ?? fieldId}
                            </span>
                            <span style={{ color: "var(--r2-ink)", fontWeight: 650, textAlign: "right" }}>
                              {formatAnswer(answer)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {result.distribution.length > 0 && (
            <div className="r2-card" style={{ display: "flex", flexDirection: "column", gap: 11 }}>
              <div className="r2-section-label">Simulated Field Coverage & Distribution</div>
              <div className="r2-dist-list">
                {result.distribution.map((item) => {
                  const tone = item.coveragePct >= 60 ? "ok" : item.coveragePct >= 20 ? "warn" : "err";
                  return (
                    <div key={item.fieldId} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <Meter
                        value={item.coveragePct}
                        min={0}
                        max={100}
                        format={{ style: "decimal" }}
                        className="r2-meter"
                      >
                        <div className="r2-meter-row">
                          <MeterLabel className="r2-meter-label">
                            {item.label || item.fieldId}
                          </MeterLabel>
                          <MeterValue className="r2-meter-value">
                            {Math.round(item.coveragePct)}%
                          </MeterValue>
                        </div>
                        <MeterTrack className="r2-meter-track">
                          <MeterIndicator className="r2-meter-indicator" data-tone={tone} />
                        </MeterTrack>
                      </Meter>
                      {item.samples.length > 0 && (
                        <div className="r2-dist-samples">
                          {item.samples.map((sample) => (
                            <span key={`${item.fieldId}-${sample.value}`} className="r2-chip r2-chip-muted">
                              {sample.value} ×{sample.count}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
