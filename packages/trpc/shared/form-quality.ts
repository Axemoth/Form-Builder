import { type FormDesign } from "./design";

export interface QualityFieldOption {
  label: string;
  value: string;
}

export interface QualityFieldLogic {
  fieldId: string;
  value: string | number | boolean;
}

export interface QualityField {
  id: string;
  type: string;
  label: string;
  placeholder?: string | null;
  required: boolean;
  order?: number;
  options?: QualityFieldOption[];
  validations?: {
    min?: number;
    max?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    logic?: QualityFieldLogic;
  } | null;
}

export type QualityCategory = "clarity" | "fairness" | "privacy" | "accessibility" | "logic";
export type QualitySeverity = "error" | "warning" | "info";

export interface QualityIssue {
  id: string;
  category: QualityCategory;
  severity: QualitySeverity;
  fieldId?: string;
  fieldLabel?: string;
  title: string;
  detail: string;
  suggestion: string;
  fixPrompt?: string;
}

export interface LogicEdge {
  fromId: string;
  toId: string;
  value: string | number | boolean;
  label: string;
  isForward: boolean;
  isInvalidTarget: boolean;
  isCycle: boolean;
}

export interface LogicNode {
  id: string;
  label: string;
  type: string;
  order: number;
  required: boolean;
  depth: number;
  isRoot: boolean;
  isUnreachable: boolean;
  isCycle: boolean;
  isDeadEnd: boolean;
  incomingCount: number;
  outgoingCount: number;
}

export interface LogicGraphReport {
  nodes: LogicNode[];
  edges: LogicEdge[];
  cycles: string[][];
  unreachableIds: string[];
  missingTargetIds: string[];
  deadEndIds: string[];
  maxDepth: number;
  estimatedSeconds: number;
}

export interface FormQualityReport {
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  categoryScores: Record<QualityCategory, number>;
  issues: QualityIssue[];
  logic: LogicGraphReport;
  stats: {
    fieldCount: number;
    requiredCount: number;
    conditionalCount: number;
    estimatedSeconds: number;
    hasConsentField: boolean;
    collectsPii: boolean;
  };
}

function luminance(hex: string): number | null {
  if (!/^#[\da-f]{6}$/i.test(hex)) return null;
  const rgb = [1, 3, 5].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
}

export function contrastRatio(a: string, b: string): number | null {
  const l1 = luminance(a);
  const l2 = luminance(b);
  if (l1 === null || l2 === null) return null;
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const BIAS_PATTERNS: Array<{ pattern: RegExp; title: string; suggestion: string }> = [
  {
    pattern: /\b(how amazing|how awesome|how great|how wonderful|how helpful was our amazing|don't you agree|wouldn't you say|obviously|clearly|everyone knows)\b/i,
    title: "Leading or loaded wording",
    suggestion: "Phrase the question neutrally so respondents feel comfortable giving low or mixed scores.",
  },
  {
    pattern: /\b(best|worst)\b.*\?/i,
    title: "Extreme framing in question",
    suggestion: "Consider asking for a balanced rating or open feedback instead of extreme framing.",
  },
];

const PII_PATTERN = /\b(email|phone|mobile|address|street|ssn|aadhaar|aadhar|pan\s*number|passport|date of birth|dob|birth\s*date|national\s*id|license|credit\s*card|bank\s*account)\b/i;
const CONSENT_PATTERN = /\b(consent|agree|privacy|policy|terms|permission|data\s*use|gdpr|acknowledge)\b/i;

export function estimateFieldSeconds(field: QualityField): number {
  switch (field.type) {
    case "long_text":
      return 35;
    case "multi_select":
      return 12;
    case "single_select":
      return 9;
    case "short_text":
    case "email":
      return 11;
    case "number":
    case "date":
      return 8;
    case "rating":
      return 6;
    case "checkbox":
      return 5;
    default:
      return 10;
  }
}

export function analyzeLogicGraph(fields: QualityField[]): LogicGraphReport {
  const ordered = [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const indexById = new Map(ordered.map((f, i) => [f.id, i]));
  const byId = new Map(ordered.map((f) => [f.id, f]));
  const edges: LogicEdge[] = [];
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  const missingTargetIds = new Set<string>();
  const adjacency = new Map<string, string[]>();

  for (const field of ordered) {
    incoming.set(field.id, 0);
    outgoing.set(field.id, 0);
    adjacency.set(field.id, []);
  }

  for (const field of ordered) {
    const logic = field.validations?.logic;
    if (!logic || typeof logic !== "object" || !logic.fieldId) continue;
    const targetExists = byId.has(logic.fieldId);
    if (!targetExists) {
      missingTargetIds.add(field.id);
      edges.push({
        fromId: logic.fieldId,
        toId: field.id,
        value: logic.value,
        label: String(logic.value),
        isForward: false,
        isInvalidTarget: true,
        isCycle: false,
      });
      continue;
    }
    const fromIdx = indexById.get(logic.fieldId)!;
    const toIdx = indexById.get(field.id)!;
    incoming.set(field.id, (incoming.get(field.id) ?? 0) + 1);
    outgoing.set(logic.fieldId, (outgoing.get(logic.fieldId) ?? 0) + 1);
    adjacency.get(logic.fieldId)!.push(field.id);
    edges.push({
      fromId: logic.fieldId,
      toId: field.id,
      value: logic.value,
      label: formatConditionLabel(byId.get(logic.fieldId)!, logic.value),
      isForward: fromIdx > toIdx,
      isInvalidTarget: false,
      isCycle: false,
    });
  }

  const cycles: string[][] = [];
  const cycleIds = new Set<string>();
  const visitState = new Map<string, 1 | 2>();
  const stack: string[] = [];

  function dfs(id: string) {
    visitState.set(id, 1);
    stack.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const state = visitState.get(next);
      if (state === 1) {
        const start = stack.indexOf(next);
        const cycle = stack.slice(start);
        cycles.push(cycle);
        for (const member of cycle) cycleIds.add(member);
      } else if (!state) {
        dfs(next);
      }
    }
    stack.pop();
    visitState.set(id, 2);
  }

  for (const field of ordered) {
    if (!visitState.has(field.id)) dfs(field.id);
  }

  for (const edge of edges) {
    if (cycleIds.has(edge.fromId) && cycleIds.has(edge.toId)) {
      edge.isCycle = true;
    }
  }

  const unreachableIds = new Set<string>();
  for (const field of ordered) {
    const logic = field.validations?.logic;
    if (!logic) continue;
    if (missingTargetIds.has(field.id) || cycleIds.has(field.id)) {
      unreachableIds.add(field.id);
      continue;
    }
    const parent = byId.get(logic.fieldId);
    if (
      parent &&
      (parent.type === "single_select" || parent.type === "multi_select") &&
      Array.isArray(parent.options) &&
      parent.options.length > 0 &&
      !parent.options.some((o) => String(o.value) === String(logic.value))
    ) {
      unreachableIds.add(field.id);
    }
  }

  const depthMemo = new Map<string, number>();
  function computeDepth(id: string, visiting = new Set<string>()): number {
    if (depthMemo.has(id)) return depthMemo.get(id)!;
    if (visiting.has(id)) return 0;
    const field = byId.get(id);
    const parentId = field?.validations?.logic?.fieldId;
    if (!parentId || !byId.has(parentId)) {
      depthMemo.set(id, 0);
      return 0;
    }
    const next = new Set(visiting).add(id);
    const d = computeDepth(parentId, next) + 1;
    depthMemo.set(id, d);
    return d;
  }

  const nodes: LogicNode[] = ordered.map((field, index) => {
    const inc = incoming.get(field.id) ?? 0;
    const out = outgoing.get(field.id) ?? 0;
    const depth = computeDepth(field.id);
    const isConditional = !!field.validations?.logic;
    const isDeadEnd = isConditional && out === 0 && field.type === "single_select";
    return {
      id: field.id,
      label: field.label || `Question ${index + 1}`,
      type: field.type,
      order: index,
      required: field.required,
      depth,
      isRoot: !isConditional,
      isUnreachable: unreachableIds.has(field.id),
      isCycle: cycleIds.has(field.id),
      isDeadEnd,
      incomingCount: inc,
      outgoingCount: out,
    };
  });

  const maxDepth = nodes.reduce((max, n) => Math.max(max, n.depth), 0);
  const estimatedSeconds = ordered.reduce((sum, f) => sum + estimateFieldSeconds(f), 0);

  return {
    nodes,
    edges,
    cycles,
    unreachableIds: [...unreachableIds],
    missingTargetIds: [...missingTargetIds],
    deadEndIds: nodes.filter((n) => n.isDeadEnd).map((n) => n.id),
    maxDepth,
    estimatedSeconds,
  };
}

function formatConditionLabel(parent: QualityField, value: string | number | boolean): string {
  if (parent.type === "checkbox") return value ? "Yes / Checked" : "No / Unchecked";
  const matched = parent.options?.find((o) => String(o.value) === String(value));
  return matched ? matched.label : String(value);
}

export function traceVisiblePath(
  fields: QualityField[],
  answers: Record<string, unknown>,
): { visibleIds: string[]; hiddenIds: string[]; triggeredEdges: LogicEdge[] } {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const memo = new Map<string, boolean>();
  const triggeredEdges: LogicEdge[] = [];

  const isVisible = (field: QualityField, visiting: Set<string>): boolean => {
    const known = memo.get(field.id);
    if (known !== undefined) return known;
    if (visiting.has(field.id)) return false;
    const logic = field.validations?.logic;
    if (!logic || !logic.fieldId) {
      memo.set(field.id, true);
      return true;
    }
    const parent = byId.get(logic.fieldId);
    if (!parent) {
      memo.set(field.id, false);
      return false;
    }
    const next = new Set(visiting).add(field.id);
    const parentVisible = isVisible(parent, next);
    const actual = answers[logic.fieldId];
    const matched =
      parentVisible &&
      actual !== undefined &&
      actual !== "" &&
      (Array.isArray(actual)
        ? actual.map(String).includes(String(logic.value))
        : String(actual) === String(logic.value));
    if (matched) {
      triggeredEdges.push({
        fromId: parent.id,
        toId: field.id,
        value: logic.value,
        label: formatConditionLabel(parent, logic.value),
        isForward: false,
        isInvalidTarget: false,
        isCycle: false,
      });
    }
    memo.set(field.id, matched);
    return matched;
  };

  const visibleIds: string[] = [];
  const hiddenIds: string[] = [];
  for (const field of fields) {
    if (isVisible(field, new Set())) visibleIds.push(field.id);
    else hiddenIds.push(field.id);
  }
  return { visibleIds, hiddenIds, triggeredEdges };
}

function scoreToGrade(score: number): FormQualityReport["grade"] {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 55) return "D";
  return "F";
}

export function analyzeFormQuality(input: {
  title: string;
  description?: string | null;
  fields: QualityField[];
  themeConfig?: FormDesign | null;
}): FormQualityReport {
  const ordered = [...input.fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const issues: QualityIssue[] = [];
  const penalties: Record<QualityCategory, number> = {
    clarity: 0,
    fairness: 0,
    privacy: 0,
    accessibility: 0,
    logic: 0,
  };

  const add = (issue: QualityIssue, penalty: number) => {
    issues.push(issue);
    penalties[issue.category] = Math.min(100, penalties[issue.category] + penalty);
  };

  if (!input.title.trim()) {
    add(
      {
        id: "missing-title",
        category: "clarity",
        severity: "error",
        title: "Form is missing a title",
        detail: "Respondents need a clear title to understand what they are answering.",
        suggestion: "Add a short, specific title describing the purpose of the form.",
      },
      25,
    );
  }

  if (!(input.description || "").trim()) {
    add(
      {
        id: "missing-description",
        category: "clarity",
        severity: "info",
        title: "No intro description",
        detail: "A brief intro with expected time and purpose raises completion rates.",
        suggestion: "Add a 1–2 sentence description explaining why you're collecting answers.",
        fixPrompt: "Add a concise, welcoming form description explaining its purpose and estimated time.",
      },
      8,
    );
  }

  if (ordered.length === 0) {
    add(
      {
        id: "no-fields",
        category: "clarity",
        severity: "error",
        title: "No questions yet",
        detail: "Forms need at least one question before publishing.",
        suggestion: "Add questions manually or generate them with AI Studio.",
      },
      50,
    );
  }

  const labelCounts = new Map<string, number>();
  let collectsPii = false;
  let hasConsentField = false;

  for (const field of ordered) {
    const label = (field.label || "").trim();
    const norm = label.toLowerCase();
    if (norm) labelCounts.set(norm, (labelCounts.get(norm) ?? 0) + 1);

    if (field.type === "email" || PII_PATTERN.test(label)) {
      collectsPii = true;
    }
    if (field.type === "checkbox" && CONSENT_PATTERN.test(label)) {
      hasConsentField = true;
    }

    if (!label) {
      add(
        {
          id: `empty-label-${field.id}`,
          category: "accessibility",
          severity: "error",
          fieldId: field.id,
          title: "Question has no label",
          detail: "Screen readers and respondents cannot tell what this input asks for.",
          suggestion: "Write a clear, concise label for this field.",
        },
        22,
      );
      continue;
    }

    if (label.length > 140) {
      add(
        {
          id: `long-label-${field.id}`,
          category: "clarity",
          severity: "warning",
          fieldId: field.id,
          fieldLabel: label,
          title: "Question label is quite long",
          detail: `"${label.slice(0, 60)}…" is ${label.length} characters and may feel heavy on mobile.`,
          suggestion: "Shorten the main question and move extra examples to the placeholder.",
          fixPrompt: `Rewrite the question "${label}" so it is concise and mobile-friendly.`,
        },
        10,
      );
    }

    for (const rule of BIAS_PATTERNS) {
      if (rule.pattern.test(label)) {
        add(
          {
            id: `bias-${field.id}-${rule.title}`,
            category: "fairness",
            severity: "warning",
            fieldId: field.id,
            fieldLabel: label,
            title: rule.title,
            detail: `"${label}" may nudge respondents toward a specific answer.`,
            suggestion: rule.suggestion,
            fixPrompt: `Make "${label}" completely neutral and unbiased.`,
          },
          20,
        );
        break;
      }
    }

    if (/\band\b.+\band\b/i.test(label) && label.length > 50 && label.includes("?")) {
      add(
        {
          id: `double-barreled-${field.id}`,
          category: "fairness",
          severity: "info",
          fieldId: field.id,
          fieldLabel: label,
          title: "Possible double-barreled question",
          detail: `"${label}" may ask about multiple things in one input.`,
          suggestion: "Split unrelated topics into separate questions for cleaner analytics.",
          fixPrompt: `Split "${label}" into simpler single-topic questions.`,
        },
        10,
      );
    }

    if (
      (field.type === "single_select" || field.type === "multi_select") &&
      (!field.options || field.options.length < 2)
    ) {
      add(
        {
          id: `few-options-${field.id}`,
          category: "clarity",
          severity: "warning",
          fieldId: field.id,
          fieldLabel: label,
          title: "Choice question has fewer than 2 options",
          detail: `"${label}" offers only ${field.options?.length ?? 0} option(s).`,
          suggestion: "Add more meaningful options or switch to a checkbox/short text field.",
          fixPrompt: `Add balanced, realistic answer options to "${label}".`,
        },
        14,
      );
    }

    if (field.type === "short_text" && !field.placeholder?.trim()) {
      add(
        {
          id: `no-placeholder-${field.id}`,
          category: "accessibility",
          severity: "info",
          fieldId: field.id,
          fieldLabel: label,
          title: "Helpful example missing",
          detail: `"${label}" has no placeholder hint.`,
          suggestion: "Add a short example (never put required rules inside placeholder text).",
        },
        3,
      );
    }

    if (
      field.type === "long_text" &&
      field.required &&
      (field.validations?.minLength ?? 0) > 250
    ) {
      add(
        {
          id: `heavy-minlen-${field.id}`,
          category: "clarity",
          severity: "warning",
          fieldId: field.id,
          fieldLabel: label,
          title: "High minimum text length",
          detail: `Requiring ${field.validations?.minLength} characters can cause drop-offs.`,
          suggestion: "Lower minLength or make the question optional.",
        },
        10,
      );
    }
  }

  for (const [label, count] of labelCounts) {
    if (count > 1) {
      add(
        {
          id: `duplicate-label-${label}`,
          category: "clarity",
          severity: "warning",
          fieldLabel: label,
          title: "Duplicate question label",
          detail: `"${label}" appears ${count} times, making exported columns confusing.`,
          suggestion: "Differentiate each question label so exports stay unambiguous.",
          fixPrompt: `Rename duplicate "${label}" questions so each one is distinct.`,
        },
        12,
      );
    }
  }

  if (collectsPii && !hasConsentField) {
    add(
      {
        id: "pii-without-consent",
        category: "privacy",
        severity: "warning",
        title: "Personal data collected without consent checkbox",
        detail: "This form asks for personal contact or ID info without a privacy acknowledgment.",
        suggestion: "Add a required checkbox confirming how responses will be used.",
        fixPrompt: "Add a concise, required privacy consent checkbox at the end of the form.",
      },
      28,
    );
  }

  const requiredRatio = ordered.length
    ? ordered.filter((f) => f.required).length / ordered.length
    : 0;
  if (ordered.length >= 6 && requiredRatio > 0.85) {
    add(
      {
        id: "too-many-required",
        category: "clarity",
        severity: "info",
        title: "Almost every question is required",
        detail: `${Math.round(requiredRatio * 100)}% of fields are mandatory, which increases abandonment.`,
        suggestion: "Consider making non-essential follow-ups optional.",
      },
      8,
    );
  }

  const logic = analyzeLogicGraph(ordered);
  for (const cycle of logic.cycles) {
    add(
      {
        id: `logic-cycle-${cycle.join("-")}`,
        category: "logic",
        severity: "error",
        fieldId: cycle[0],
        title: "Circular conditional logic detected",
        detail: "A loop between conditional questions prevents respondents from ever seeing them.",
        suggestion: "Remove or re-point one condition in the cycle.",
        fixPrompt: "Fix the circular conditional logic so all questions are reachable.",
      },
      40,
    );
  }
  for (const id of logic.missingTargetIds) {
    add(
      {
        id: `logic-missing-${id}`,
        category: "logic",
        severity: "error",
        fieldId: id,
        title: "Condition references missing question",
        detail: "A question depends on a field that was deleted or renamed.",
        suggestion: "Update or clear the conditional rule.",
      },
      30,
    );
  }
  for (const id of logic.unreachableIds) {
    if (logic.cycles.some((c) => c.includes(id)) || logic.missingTargetIds.includes(id)) continue;
    const f = ordered.find((x) => x.id === id);
    add(
      {
        id: `logic-unreachable-${id}`,
        category: "logic",
        severity: "warning",
        fieldId: id,
        fieldLabel: f?.label,
        title: "Conditional value matches no option",
        detail: `"${f?.label ?? "Question"}" waits for an option value that does not exist.`,
        suggestion: "Update the trigger value to match one of the parent question's choices.",
      },
      22,
    );
  }
  const forwardEdges = logic.edges.filter((e) => e.isForward && !e.isCycle);
  if (forwardEdges.length > 0) {
    add(
      {
        id: "logic-forward-ref",
        category: "logic",
        severity: "info",
        fieldId: forwardEdges[0]!.toId,
        title: `${forwardEdges.length} forward conditional jump(s)`,
        detail: "A question depends on another question positioned later in the form.",
        suggestion: "Move controlling questions above the fields they reveal for smoother step flow.",
      },
      6,
    );
  }

  if (input.themeConfig) {
    const { colors } = input.themeConfig;
    const checks: Array<{ name: string; fg: string; bg: string; penalty: number }> = [
      { name: "Body text vs page background", fg: colors.text, bg: colors.page, penalty: 18 },
      { name: "Label text vs card background", fg: colors.label, bg: colors.card, penalty: 20 },
      { name: "Input text vs input background", fg: colors.inputText, bg: colors.input, penalty: 18 },
      { name: "Button text vs button fill", fg: colors.buttonText, bg: colors.primary, penalty: 18 },
    ];
    for (const check of checks) {
      const ratio = contrastRatio(check.fg, check.bg);
      if (ratio !== null && ratio < 4.5) {
        add(
          {
            id: `contrast-${check.name}`,
            category: "accessibility",
            severity: ratio < 3 ? "error" : "warning",
            title: `Low color contrast: ${check.name}`,
            detail: `Measured ratio is ${ratio.toFixed(1)}:1 (WCAG AA recommends at least 4.5:1).`,
            suggestion: "Adjust foreground or surface colors for stronger legibility.",
            fixPrompt: `Improve color contrast for "${check.name}" to meet WCAG AA 4.5:1.`,
          },
          check.penalty,
        );
      }
    }
    if (input.themeConfig.typography.bodySize < 14) {
      add(
        {
          id: "small-body-font",
          category: "accessibility",
          severity: "warning",
          title: "Body font size is under 14px",
          detail: `Current body size is ${input.themeConfig.typography.bodySize}px, which is hard to read on mobile.`,
          suggestion: "Increase body font size to at least 15px.",
        },
        10,
      );
    }
  }

  const categoryScores: Record<QualityCategory, number> = {
    clarity: Math.max(0, 100 - penalties.clarity),
    fairness: Math.max(0, 100 - penalties.fairness),
    privacy: Math.max(0, 100 - penalties.privacy),
    accessibility: Math.max(0, 100 - penalties.accessibility),
    logic: Math.max(0, 100 - penalties.logic),
  };

  const score = Math.round(
    categoryScores.clarity * 0.25 +
      categoryScores.fairness * 0.2 +
      categoryScores.privacy * 0.15 +
      categoryScores.accessibility * 0.2 +
      categoryScores.logic * 0.2,
  );

  return {
    score,
    grade: scoreToGrade(score),
    categoryScores,
    issues: issues.sort((a, b) => {
      const rank = { error: 0, warning: 1, info: 2 };
      return rank[a.severity] - rank[b.severity];
    }),
    logic,
    stats: {
      fieldCount: ordered.length,
      requiredCount: ordered.filter((f) => f.required).length,
      conditionalCount: ordered.filter((f) => !!f.validations?.logic).length,
      estimatedSeconds: logic.estimatedSeconds,
      hasConsentField,
      collectsPii,
    },
  };
}
