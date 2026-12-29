"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  GitBranch,
  Minus,
  Plus,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import {
  analyzeLogicGraph,
  traceVisiblePath,
  type LogicEdge,
  type LogicNode,
  type QualityField,
} from "@repo/trpc/shared/form-quality";

export interface LogicGraphPanelProps {
  fields: QualityField[];
  selectedFieldId?: string | null;
  onSelectField?: (id: string) => void;
  onHighlightIdsChange?: (ids: string[]) => void;
}

const NODE_W = 196;
const NODE_H = 74;
const COL_GAP = 104;
const ROW_GAP = 26;
const PAD_X = 28;
const PAD_Y = 28;

function truncate(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function edgeKey(edge: Pick<LogicEdge, "fromId" | "toId" | "value">): string {
  return `${edge.fromId}=>${edge.toId}:${String(edge.value)}`;
}

function formatType(type: string): string {
  return type.replace(/_/g, " ");
}

export function LogicGraphPanel({
  fields,
  selectedFieldId,
  onSelectField,
  onHighlightIdsChange,
}: LogicGraphPanelProps) {
  const [simAnswers, setSimAnswers] = useState<Record<string, unknown>>({});
  const [syncPreview, setSyncPreview] = useState(true);
  const [zoom, setZoom] = useState(1);

  const orderedFields = useMemo(
    () => [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [fields],
  );

  const report = useMemo(() => analyzeLogicGraph(orderedFields), [orderedFields]);

  const controllingFields = useMemo(() => {
    const controllerIds = new Set(
      orderedFields
        .map((f) => f.validations?.logic?.fieldId)
        .filter((id): id is string => Boolean(id)),
    );
    return orderedFields.filter((f) => controllerIds.has(f.id));
  }, [orderedFields]);

  const hasActiveAnswers = useMemo(
    () =>
      Object.values(simAnswers).some((val) =>
        Array.isArray(val) ? val.length > 0 : val !== undefined && val !== "",
      ),
    [simAnswers],
  );

  const pathTrace = useMemo(
    () => traceVisiblePath(orderedFields, simAnswers),
    [orderedFields, simAnswers],
  );

  const visibleSet = useMemo(() => new Set(pathTrace.visibleIds), [pathTrace.visibleIds]);
  const triggeredEdgeSet = useMemo(
    () => new Set(pathTrace.triggeredEdges.map(edgeKey)),
    [pathTrace.triggeredEdges],
  );

  useEffect(() => {
    if (!onHighlightIdsChange) return;
    if (hasActiveAnswers && syncPreview) {
      onHighlightIdsChange(pathTrace.visibleIds);
    } else {
      onHighlightIdsChange([]);
    }
  }, [hasActiveAnswers, syncPreview, pathTrace.visibleIds, onHighlightIdsChange]);

  useEffect(() => {
    return () => {
      onHighlightIdsChange?.([]);
    };
  }, [onHighlightIdsChange]);

  const layout = useMemo(() => {
    const ghostNodes: LogicNode[] = [];
    const seenGhosts = new Set<string>();
    for (const edge of report.edges) {
      if (edge.isInvalidTarget && !seenGhosts.has(edge.fromId)) {
        seenGhosts.add(edge.fromId);
        ghostNodes.push({
          id: edge.fromId,
          label: "Missing field",
          type: "missing",
          order: -1,
          required: false,
          depth: 0,
          isRoot: true,
          isUnreachable: true,
          isCycle: false,
          isDeadEnd: false,
          incomingCount: 0,
          outgoingCount: 1,
        });
      }
    }

    const allNodes = [...ghostNodes, ...report.nodes];
    const columns = new Map<number, LogicNode[]>();
    for (const node of allNodes) {
      const list = columns.get(node.depth) ?? [];
      list.push(node);
      columns.set(node.depth, list);
    }

    const sortedDepths = [...columns.keys()].sort((a, b) => a - b);
    const positions = new Map<string, { x: number; y: number }>();
    let maxRows = 1;

    for (const depth of sortedDepths) {
      const colNodes = (columns.get(depth) ?? []).sort((a, b) => a.order - b.order);
      maxRows = Math.max(maxRows, colNodes.length);
      colNodes.forEach((node, rowIdx) => {
        positions.set(node.id, {
          x: PAD_X + depth * (NODE_W + COL_GAP),
          y: PAD_Y + rowIdx * (NODE_H + ROW_GAP),
        });
      });
    }

    const width = Math.max(
      460,
      PAD_X * 2 + (sortedDepths.length > 0 ? sortedDepths.length * NODE_W + (sortedDepths.length - 1) * COL_GAP : NODE_W),
    );
    const height = Math.max(220, PAD_Y * 2 + maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP);

    return { allNodes, positions, width, height, ghostIds: seenGhosts };
  }, [report.edges, report.nodes]);

  const setAnswer = (fieldId: string, value: unknown) => {
    setSimAnswers((prev) => {
      const next = { ...prev };
      if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
        delete next[fieldId];
      } else {
        next[fieldId] = value;
      }
      return next;
    });
  };

  const toggleMultiAnswer = (fieldId: string, optValue: string) => {
    setSimAnswers((prev) => {
      const current = Array.isArray(prev[fieldId]) ? (prev[fieldId] as string[]) : [];
      const exists = current.includes(optValue);
      const updated = exists ? current.filter((v) => v !== optValue) : [...current, optValue];
      const next = { ...prev };
      if (updated.length === 0) delete next[fieldId];
      else next[fieldId] = updated;
      return next;
    });
  };

  return (
    <div className="r2-panel">
      <div className="r2-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="r2-stats-row">
          <span className="r2-chip">{report.nodes.length} nodes</span>
          <span className="r2-chip">
            <GitBranch size={11} aria-hidden="true" />
            {report.edges.length} jump{report.edges.length === 1 ? "" : "s"}
          </span>
          <span className="r2-chip r2-chip-muted">Max depth {report.maxDepth}</span>
          {report.cycles.length > 0 && (
            <span className="r2-chip r2-chip-err">
              <XCircle size={11} aria-hidden="true" />
              {report.cycles.length} cycle{report.cycles.length === 1 ? "" : "s"}
            </span>
          )}
          {report.missingTargetIds.length > 0 && (
            <span className="r2-chip r2-chip-err">
              <XCircle size={11} aria-hidden="true" />
              {report.missingTargetIds.length} missing target{report.missingTargetIds.length === 1 ? "" : "s"}
            </span>
          )}
          {report.unreachableIds.length > 0 && (
            <span className="r2-chip r2-chip-warn">
              <AlertTriangle size={11} aria-hidden="true" />
              {report.unreachableIds.length} unreachable
            </span>
          )}
        </div>
        {report.deadEndIds.length > 0 && (
          <div className="r2-issue-suggestion">
            {report.deadEndIds.length} conditional choice question
            {report.deadEndIds.length === 1 ? " has" : "s have"} no follow-up branches yet.
          </div>
        )}
      </div>

      {report.edges.length === 0 ? (
        <div className="r2-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <GitBranch size={16} color="var(--r2-accent)" aria-hidden="true" />
            <span style={{ fontSize: 13, fontWeight: 700, color: "var(--r2-ink)" }}>
              Linear flow — no conditional rules yet
            </span>
          </div>
          <p className="r2-quality-sub">
            Every respondent currently sees all questions in sequence. Add a conditional rule on a
            field (or ask AI Studio to branch follow-ups) to reveal questions based on prior answers.
          </p>
          {orderedFields.length === 0 ? (
            <div className="r2-issue-suggestion">Add questions in the Fields tab to map your flow.</div>
          ) : (
            <div className="r2-linear-flow">
              {orderedFields.map((field, idx) => {
                const isSelected = field.id === selectedFieldId;
                return (
                  <div key={field.id}>
                    <button
                      type="button"
                      className="r2-linear-step"
                      data-selected={isSelected}
                      onClick={() => onSelectField?.(field.id)}
                    >
                      <span className="r2-chip r2-chip-muted">Q{idx + 1}</span>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {field.label || "Untitled question"}
                      </span>
                      <span style={{ fontSize: 10, color: "var(--r2-muted)", textTransform: "uppercase" }}>
                        {formatType(field.type)}
                      </span>
                    </button>
                    {idx < orderedFields.length - 1 && <div className="r2-linear-connector" />}
                  </div>
                );
              })}
              <div className="r2-linear-connector" />
              <div className="r2-chip r2-chip-ok" style={{ width: "fit-content" }}>
                <ArrowRight size={11} aria-hidden="true" />
                Submit form
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {controllingFields.length > 0 && (
            <div className="r2-debugger-bar">
              <div className="r2-debugger-head">
                <div>
                  <div className="r2-section-label">Live Path Debugger</div>
                  <div className="r2-quality-sub">
                    {hasActiveAnswers
                      ? `${pathTrace.visibleIds.length} visible · ${pathTrace.hiddenIds.length} hidden`
                      : "Toggle sample answers to trace active branches"}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--r2-muted)", cursor: "pointer" }}>
                    Sync preview
                    <Switch
                      checked={syncPreview}
                      onCheckedChange={setSyncPreview}
                      className="r2-switch"
                    >
                      <SwitchThumb className="r2-switch-thumb" />
                    </Switch>
                  </label>
                  {hasActiveAnswers && (
                    <button
                      type="button"
                      className="r2-btn r2-btn-sm"
                      onClick={() => setSimAnswers({})}
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="r2-debugger-controls">
                {controllingFields.map((field) => {
                  const val = simAnswers[field.id];
                  const qIndex = orderedFields.findIndex((f) => f.id === field.id) + 1;
                  return (
                    <div key={field.id} className="r2-debugger-field">
                      <div className="r2-debugger-field-label">
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          Q{qIndex}: {field.label || "Untitled"}
                        </span>
                        <span style={{ fontSize: 9.5, color: "var(--r2-muted)", textTransform: "uppercase" }}>
                          {formatType(field.type)}
                        </span>
                      </div>

                      {field.type === "single_select" && (
                        <div className="r2-debugger-options">
                          {(field.options ?? []).map((opt) => {
                            const active = String(val ?? "") === String(opt.value);
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                className="r2-dbg-opt"
                                aria-pressed={active}
                                onClick={() => setAnswer(field.id, active ? undefined : opt.value)}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {field.type === "multi_select" && (
                        <div className="r2-debugger-options">
                          {(field.options ?? []).map((opt) => {
                            const active = Array.isArray(val) && val.map(String).includes(String(opt.value));
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                className="r2-dbg-opt"
                                aria-pressed={active}
                                onClick={() => toggleMultiAnswer(field.id, opt.value)}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {field.type === "checkbox" && (
                        <div className="r2-debugger-options">
                          <button
                            type="button"
                            className="r2-dbg-opt"
                            aria-pressed={val === true}
                            onClick={() => setAnswer(field.id, val === true ? undefined : true)}
                          >
                            Yes / Checked
                          </button>
                          <button
                            type="button"
                            className="r2-dbg-opt"
                            aria-pressed={val === false}
                            onClick={() => setAnswer(field.id, val === false ? undefined : false)}
                          >
                            No / Unchecked
                          </button>
                        </div>
                      )}

                      {field.type === "rating" && (
                        <div className="r2-debugger-options">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              className="r2-dbg-opt"
                              aria-pressed={Number(val) === star}
                              onClick={() => setAnswer(field.id, Number(val) === star ? undefined : star)}
                            >
                              {star}★
                            </button>
                          ))}
                        </div>
                      )}

                      {!["single_select", "multi_select", "checkbox", "rating"].includes(field.type) && (
                        <input
                          type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                          className="r2-dbg-input"
                          aria-label={`Sample answer for ${field.label}`}
                          placeholder="Type sample value…"
                          value={val === undefined ? "" : String(val)}
                          onChange={(e) => setAnswer(field.id, e.target.value)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="r2-graph-shell">
            <div className="r2-graph-toolbar">
              <span className="r2-section-label">Conditional DAG</span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  className="r2-btn r2-btn-sm"
                  aria-label="Zoom out graph"
                  onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
                >
                  <Minus size={12} aria-hidden="true" />
                </button>
                <span className="r2-chip r2-chip-muted">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className="r2-btn r2-btn-sm"
                  aria-label="Zoom in graph"
                  onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                >
                  <Plus size={12} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="r2-graph-canvas axe-scrollbar">
              <svg
                width={Math.round(layout.width * zoom)}
                height={Math.round(layout.height * zoom)}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                role="img"
                aria-label="Interactive conditional logic graph"
              >
                <defs>
                  <marker
                    id="r2-arrow-default"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--r2-muted)" />
                  </marker>
                  <marker
                    id="r2-arrow-active"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--r2-accent)" />
                  </marker>
                  <marker
                    id="r2-arrow-err"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--r2-err)" />
                  </marker>
                  <marker
                    id="r2-arrow-warn"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--r2-warn)" />
                  </marker>
                  <filter id="r2-edge-glow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="0" stdDeviation="2.5" floodColor="var(--r2-accent)" floodOpacity="0.6" />
                  </filter>
                </defs>

                {report.edges.map((edge) => {
                  const fromPos = layout.positions.get(edge.fromId);
                  const toPos = layout.positions.get(edge.toId);
                  if (!fromPos || !toPos) return null;

                  const x1 = fromPos.x + NODE_W;
                  const y1 = fromPos.y + NODE_H / 2;
                  const x2 = toPos.x;
                  const y2 = toPos.y + NODE_H / 2;
                  const curve = Math.max(44, Math.abs(x2 - x1) * 0.45);
                  const pathD =
                    x2 >= x1
                      ? `M ${x1} ${y1} C ${x1 + curve} ${y1}, ${x2 - curve} ${y2}, ${x2} ${y2}`
                      : `M ${x1} ${y1} C ${x1 + 54} ${y1 - 44}, ${x2 - 54} ${y2 - 44}, ${x2} ${y2}`;

                  const midX = (x1 + x2) / 2;
                  const midY = x2 >= x1 ? (y1 + y2) / 2 : Math.min(y1, y2) - 34;
                  const pillText = truncate(edge.label, 14);
                  const pillW = Math.max(44, pillText.length * 6.4 + 16);

                  const isError = edge.isCycle || edge.isInvalidTarget;
                  const isTriggered = hasActiveAnswers && triggeredEdgeSet.has(edgeKey(edge));
                  const isDimmed = hasActiveAnswers && !isTriggered && !isError;

                  const stroke = isError
                    ? "var(--r2-err)"
                    : isTriggered
                      ? "var(--r2-accent)"
                      : edge.isForward
                        ? "var(--r2-warn)"
                        : "var(--r2-muted)";

                  const marker = isError
                    ? "url(#r2-arrow-err)"
                    : isTriggered
                      ? "url(#r2-arrow-active)"
                      : edge.isForward
                        ? "url(#r2-arrow-warn)"
                        : "url(#r2-arrow-default)";

                  return (
                    <g
                      key={edgeKey(edge)}
                      style={{ opacity: isDimmed ? 0.25 : 1, transition: "opacity 180ms ease" }}
                    >
                      <title>{`Show target when answer is "${edge.label}"`}</title>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={isTriggered ? 2.8 : 1.75}
                        strokeDasharray={isError ? "6 4" : edge.isForward ? "4 3" : undefined}
                        markerEnd={marker}
                        filter={isTriggered ? "url(#r2-edge-glow)" : undefined}
                      />
                      <rect
                        x={midX - pillW / 2}
                        y={midY - 10}
                        width={pillW}
                        height={20}
                        rx={10}
                        fill={isTriggered ? "var(--r2-accent)" : "var(--r2-surface)"}
                        stroke={isError ? "var(--r2-err)" : isTriggered ? "var(--r2-accent)" : "var(--r2-border)"}
                        strokeWidth={1}
                      />
                      <text
                        x={midX}
                        y={midY + 3.5}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={isTriggered ? 700 : 600}
                        fill={isTriggered ? "var(--r2-on-accent)" : isError ? "var(--r2-err)" : "var(--r2-ink)"}
                      >
                        {pillText}
                      </text>
                    </g>
                  );
                })}

                {layout.allNodes.map((node) => {
                  const pos = layout.positions.get(node.id);
                  if (!pos) return null;

                  const isGhost = layout.ghostIds.has(node.id);
                  const isSelected = node.id === selectedFieldId;
                  const isVisible = !hasActiveAnswers || visibleSet.has(node.id);
                  const isHiddenByTrace = hasActiveAnswers && !isVisible && !isGhost;

                  const stroke =
                    node.isCycle || isGhost
                      ? "var(--r2-err)"
                      : isSelected
                        ? "var(--r2-accent)"
                        : node.isUnreachable
                          ? "var(--r2-warn)"
                          : hasActiveAnswers && isVisible
                            ? "var(--r2-accent)"
                            : "var(--r2-border)";

                  const fill = isSelected
                    ? "var(--r2-tint)"
                    : isGhost
                      ? "color-mix(in srgb, var(--r2-err) 10%, var(--r2-surface))"
                      : "var(--r2-surface)";

                  const badgeText = isGhost
                    ? "Missing"
                    : node.isCycle
                      ? "Cycle"
                      : node.isUnreachable
                        ? "Unreachable"
                        : isHiddenByTrace
                          ? "Hidden"
                          : null;

                  const badgeColor =
                    isGhost || node.isCycle
                      ? "var(--r2-err)"
                      : node.isUnreachable
                        ? "var(--r2-warn)"
                        : "var(--r2-muted)";

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      className="r2-graph-node"
                      role={isGhost ? undefined : "button"}
                      tabIndex={isGhost ? undefined : 0}
                      aria-label={isGhost ? "Missing target field" : `Select question ${node.order + 1}: ${node.label}`}
                      style={{
                        opacity: isHiddenByTrace ? 0.4 : 1,
                        transition: "opacity 180ms ease",
                      }}
                      onClick={() => {
                        if (!isGhost) onSelectField?.(node.id);
                      }}
                      onKeyDown={(e) => {
                        if (!isGhost && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          onSelectField?.(node.id);
                        }
                      }}
                    >
                      <title>{isGhost ? `Missing field ID: ${node.id}` : node.label}</title>
                      <rect
                        className="r2-node-rect"
                        width={NODE_W}
                        height={NODE_H}
                        rx={10}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSelected || (hasActiveAnswers && isVisible && !isGhost) ? 2.2 : 1.4}
                        strokeDasharray={node.isCycle || isGhost ? "5 3" : undefined}
                      />
                      <text
                        x={12}
                        y={20}
                        fontSize={10}
                        fontWeight={700}
                        fill="var(--r2-muted)"
                      >
                        {isGhost ? "BROKEN REF" : `Q${node.order + 1}${node.required ? " *" : ""}`}
                      </text>
                      {badgeText ? (
                        <text
                          x={NODE_W - 12}
                          y={20}
                          textAnchor="end"
                          fontSize={9.5}
                          fontWeight={700}
                          fill={badgeColor}
                        >
                          {badgeText}
                        </text>
                      ) : (
                        <text
                          x={NODE_W - 12}
                          y={20}
                          textAnchor="end"
                          fontSize={9.5}
                          fontWeight={600}
                          fill="var(--r2-muted)"
                        >
                          {truncate(formatType(node.type), 12)}
                        </text>
                      )}
                      <text
                        x={12}
                        y={42}
                        fontSize={12}
                        fontWeight={700}
                        fill="var(--r2-ink)"
                      >
                        {truncate(node.label, 23)}
                      </text>
                      <text
                        x={12}
                        y={60}
                        fontSize={9.5}
                        fill="var(--r2-muted)"
                      >
                        {node.incomingCount} in · {node.outgoingCount} out · depth {node.depth}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="r2-graph-legend">
              <span>
                <span className="r2-legend-dot" style={{ background: "var(--r2-accent)" }} />
                Active path
              </span>
              <span>
                <span className="r2-legend-dot" style={{ background: "var(--r2-muted)" }} />
                Normal edge
              </span>
              <span>
                <span className="r2-legend-dot" style={{ background: "var(--r2-warn)" }} />
                Unreachable / forward
              </span>
              <span>
                <span className="r2-legend-dot" style={{ background: "var(--r2-err)" }} />
                Cycle / broken
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
