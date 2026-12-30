import { protectSuite } from "../../shared/suite-policy";
import { isSafeRegex } from "../../shared/pattern";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  aiProposalSchema,
  type AiQuestion,
} from "../../shared/ai";
import { DEFAULT_DESIGN, designSchema, type FormDesign } from "../../shared/design";
import {
  estimateFieldSeconds,
  traceVisiblePath,
  type QualityField,
} from "../../shared/form-quality";
import {
  aiSuiteProposalSchema,
  simulationResultSchema,
  sourceCompileOutputSchema,
  type AiSuiteProposal,
  type InterviewMessage,
  type InterviewTurnOutput,
  type SimulationPersona,
  type SimulationResult,
  type SourceCitation,
  type SourceCompileOutput,
} from "../../shared/review2";
import {
  AI_DESIGN_GUIDE,
  AI_DESIGN_PALETTES,
  AI_DESIGN_RECIPES,
  accentChanges,
  ensureReadableAiColors,
  directionChanges,
  type DesignContent,
} from "./ai-design";
import {
  backupProvider,
  callProviderChat,
  defaultProvider,
  hexColor,
  mergeDesign,
  modelQuestion,
  parseJsonLenient,
  providerConfig,
  resolveAvailableProvider,
  sanitizeQuestionRecord,
  withoutAssets,
  type AiProvider,
} from "./ai";

const UNLOCKED_BRAND = { logo: false, companyName: false, colors: false, fonts: false };

function toStrictJsonSchema(schema: z.ZodTypeAny) {
  return z.toJSONSchema(schema, {
    target: "draft-7",
    override: ({ jsonSchema }) => {
      delete jsonSchema.default;
      if (!jsonSchema.properties?.key || !jsonSchema.properties?.type) return;
      for (const field of ["min", "max", "minLength", "maxLength", "options"]) {
        const property = jsonSchema.properties[field];
        if (typeof property !== "object" || (property.type !== "null" && property.maxItems !== 0))
          continue;
        delete jsonSchema.properties[field];
        jsonSchema.required = jsonSchema.required?.filter((key) => key !== field);
      }
    },
  }) as Record<string, unknown>;
}

function slugKey(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 72);
  return cleaned || fallback;
}

type ModelQuestionValue = z.infer<typeof modelQuestion>;

function normalizeQuestionList(rawQuestions: unknown[]): {
  questions: Record<string, unknown>[];
  keyMap: Map<string, string>;
} {
  const keyMap = new Map<string, string>();
  const usedKeys = new Set<string>();
  const sanitized: Record<string, unknown>[] = rawQuestions
    .filter((q): q is Record<string, unknown> => !!q && typeof q === "object" && !Array.isArray(q))
    .map((q) => sanitizeQuestionRecord(q) as Record<string, unknown>)
    .map((q, idx): Record<string, unknown> => {
      const originalKey = typeof q.key === "string" && q.key.trim() ? q.key.trim() : `q_${idx + 1}`;
      let nextKey = originalKey.slice(0, 100);
      let suffix = 2;
      while (usedKeys.has(nextKey)) {
        nextKey = `${originalKey.slice(0, 90)}_${suffix++}`;
      }
      usedKeys.add(nextKey);
      if (!keyMap.has(originalKey)) keyMap.set(originalKey, nextKey);
      return {
        ...q,
        key: nextKey,
        placeholder: typeof q.placeholder === "string" ? q.placeholder : "",
        required: typeof q.required === "boolean" ? q.required : false,
        options: Array.isArray(q.options) ? q.options : [],
        min: q.min === undefined ? null : q.min,
        max: q.max === undefined ? null : q.max,
        minLength: q.minLength === undefined ? null : q.minLength,
        maxLength: q.maxLength === undefined ? null : q.maxLength,
        dependsOn: q.dependsOn === undefined || q.dependsOn === "" ? null : q.dependsOn,
        dependsValue: q.dependsValue === undefined ? null : q.dependsValue,
      };
    });

  // Drop clearly broken conditional references deterministically to save repair calls.
  const byKey = new Map(sanitized.map((q) => [String(q.key), q]));
  const normalized: Record<string, unknown>[] = sanitized.map((q): Record<string, unknown> => {
    const dep = q.dependsOn;
    const val = q.dependsValue;
    if (typeof dep !== "string" || val === null || val === undefined) {
      return { ...q, dependsOn: null, dependsValue: null };
    }
    const mappedDep = keyMap.get(dep) ?? dep;
    const parent = byKey.get(mappedDep);
    if (!parent || mappedDep === q.key) {
      return { ...q, dependsOn: null, dependsValue: null };
    }
    if (parent.type === "single_select" || parent.type === "multi_select") {
      const opts = Array.isArray(parent.options)
        ? (parent.options as { label: string; value: string }[])
        : [];
      const exact = opts.find((o) => o.value === String(val));
      const byLabel = !exact
        ? opts.find((o) => o.label.toLowerCase() === String(val).toLowerCase())
        : undefined;
      if (exact) return { ...q, dependsOn: mappedDep, dependsValue: exact.value };
      if (byLabel) return { ...q, dependsOn: mappedDep, dependsValue: byLabel.value };
      return { ...q, dependsOn: null, dependsValue: null };
    }
    if (parent.type === "checkbox" && typeof val !== "boolean") {
      const s = String(val).toLowerCase();
      if (s === "true" || s === "yes") return { ...q, dependsOn: mappedDep, dependsValue: true };
      if (s === "false" || s === "no") return { ...q, dependsOn: mappedDep, dependsValue: false };
      return { ...q, dependsOn: null, dependsValue: null };
    }
    if ((parent.type === "number" || parent.type === "rating") && typeof val !== "number") {
      const n = Number(val);
      if (Number.isFinite(n)) return { ...q, dependsOn: mappedDep, dependsValue: n };
      return { ...q, dependsOn: null, dependsValue: null };
    }
    if (
      ["short_text", "long_text", "email", "date"].includes(String(parent.type)) &&
      typeof val !== "string"
    ) {
      return { ...q, dependsOn: mappedDep, dependsValue: String(val) };
    }
    return { ...q, dependsOn: mappedDep };
  });

  // Break any remaining conditional cycles deterministically.
  for (const q of normalized) {
    const seen = new Set<string>([String(q.key)]);
    let cursor: string | null = typeof q.dependsOn === "string" ? q.dependsOn : null;
    while (cursor) {
      if (seen.has(cursor)) {
        q.dependsOn = null;
        q.dependsValue = null;
        break;
      }
      seen.add(cursor);
      const nextParent = normalized.find((item) => item.key === cursor);
      cursor = nextParent && typeof nextParent.dependsOn === "string" ? nextParent.dependsOn : null;
    }
  }

  return { questions: normalized, keyMap };
}

function modelQuestionsToAiQuestions(questions: ModelQuestionValue[]): AiQuestion[] {
  return questions.map((q) => ({
    key: q.key,
    type: q.type,
    label: q.label,
    placeholder: q.placeholder,
    required: q.required,
    options: q.options,
    validation: {
      ...(q.min === null ? {} : { min: q.min }),
      ...(q.max === null ? {} : { max: q.max }),
      ...(q.minLength === null ? {} : { minLength: q.minLength }),
      ...(q.maxLength === null ? {} : { maxLength: q.maxLength }),
      ...(q.dependsOn === null || q.dependsValue === null
        ? {}
        : { logic: { fieldId: q.dependsOn, value: q.dependsValue } }),
    },
  }));
}

function buildSharedDesign(
  baseDesign: FormDesign | undefined,
  spec: {
    designRecipe: (typeof AI_DESIGN_RECIPES)[number] | null;
    designPalette: (typeof AI_DESIGN_PALETTES)[number] | null;
    designAccent: string | null;
  },
  forms: DesignContent[],
): FormDesign {
  const base = baseDesign ?? structuredClone(DEFAULT_DESIGN);
  const recipe = directionChanges(base, spec.designRecipe, spec.designPalette, forms, true);
  const starting = mergeDesign(base, recipe, UNLOCKED_BRAND);
  const accent = spec.designAccent ? accentChanges(spec.designAccent, starting) : [];
  const merged = mergeDesign(starting, accent, UNLOCKED_BRAND);
  return designSchema.parse(ensureReadableAiColors(merged, [...recipe, ...accent], UNLOCKED_BRAND));
}

// ==========================================
// 1. Multi-Form Workflow Suite Generator
// ==========================================

const suiteStageModelSchema = z.object({
  stageKey: z.string().min(1).max(80),
  role: z.string().min(1).max(120),
  title: z.string().min(1).max(255),
  description: z.string().max(5000).default(""),
  isMultiPage: z.boolean().default(false),
  questions: z.array(modelQuestion).min(1).max(25),
  successMessage: z.string().max(500).default("Thanks! Your response has been recorded."),
});

const suiteEdgeModelSchema = z.object({
  fromKey: z.string().min(1).max(80),
  toKey: z.string().min(1).max(80),
  label: z.string().min(1).max(160),
  handoffFields: z.array(z.string().min(1).max(100)).max(8).default([]),
  autoRedirect: z.boolean().default(true),
});

const suiteModelSchema = z.object({
  suiteName: z.string().min(1).max(255),
  description: z.string().max(3000).default(""),
  summary: z.string().max(1200).default(""),
  designRecipe: z.enum(AI_DESIGN_RECIPES).nullable().default(null),
  designPalette: z.enum(AI_DESIGN_PALETTES).nullable().default(null),
  designAccent: hexColor.nullable().default(null),
  stages: z.array(suiteStageModelSchema).min(2).max(5),
  edges: z.array(suiteEdgeModelSchema).max(12).default([]),
  assumptions: z.array(z.string().max(500)).max(15).default([]),
});

const suiteJsonSchema = toStrictJsonSchema(suiteModelSchema);

export function buildSuitePrompt(input: {
  prompt: string;
  stageCount: number;
  formNames?: string[];
  baseDesign?: FormDesign;
  audience?: string;
  tone?: string;
  language?: string;
}) {
  return {
    instruction: [
      `Design a connected multi-form workflow suite with exactly ${input.stageCount} sequential forms (stages) in ONE JSON response.`,
      "Each stage is an independent form serving a distinct lifecycle step (e.g., Application -> Screening -> Onboarding -> Follow-up Feedback).",
      "If formNames is supplied, design each form for its listed title in that order. Choose a title for blank entries.",
      "Choose one shared visual identity based on the audience and context. Pick designRecipe for composition and typography, designPalette for mood, and designAccent only for a specific accent. Honor named styles. Size the composition for the longest stage. Write short distinct titles and a useful next step for each stage.",
      "Every stage must have a unique stageKey, concise audience-appropriate questions (use requested counts, otherwise 4–8 as needed), unique option values on choice fields, and valid conditional dependencies within the same stage.",
      "Use role for the respondent role. Connect stages via edges (fromKey -> toKey). Never auto-redirect to or from judges, reviewers, or staff. Only hand off matching field keys for the same respondent.",
      "Return only JSON matching the schema. Do not include images or markdown.",
    ],
    request: input.prompt,
    stageCount: input.stageCount,
    formNames: input.formNames,
    preferences: {
      audience: input.audience,
      tone: input.tone,
      language: input.language,
    },
    designGuide: {
      recipes: AI_DESIGN_GUIDE.recipes,
      palettes: AI_DESIGN_GUIDE.palettes,
    },
    ...(input.baseDesign ? { baseDesignSummary: { colors: withoutAssets(input.baseDesign).colors } } : {}),
  };
}

export function normalizeSuiteRaw(decoded: unknown): Record<string, unknown> {
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return {};
  const obj = { ...(decoded as Record<string, unknown>) };
  obj.suiteName =
    typeof obj.suiteName === "string" && obj.suiteName.trim()
      ? obj.suiteName.trim().slice(0, 255)
      : "Generated Form Suite";
  obj.description = typeof obj.description === "string" ? obj.description : "";
  obj.summary = typeof obj.summary === "string" ? obj.summary : "";
  obj.assumptions = Array.isArray(obj.assumptions)
    ? obj.assumptions.filter((x): x is string => typeof x === "string").map((s) => s.slice(0, 500))
    : [];
  obj.designRecipe = obj.designRecipe ?? null;
  obj.designPalette = obj.designPalette ?? null;
  obj.designAccent =
    typeof obj.designAccent === "string" && /^#[\da-f]{6}$/i.test(obj.designAccent)
      ? obj.designAccent
      : null;

  const rawStages = Array.isArray(obj.stages) ? obj.stages : [];
  const usedStageKeys = new Set<string>();
  const stageKeyMap = new Map<string, string>();
  const stages = rawStages
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object" && !Array.isArray(s))
    .slice(0, 5)
    .map((stage, idx) => {
      const rawKey =
        typeof stage.stageKey === "string" && stage.stageKey.trim()
          ? stage.stageKey.trim()
          : `stage_${idx + 1}`;
      const baseKey = slugKey(rawKey, `stage_${idx + 1}`);
      let stageKey = baseKey;
      let suffix = 2;
      while (usedStageKeys.has(stageKey)) {
        stageKey = `${baseKey.slice(0, 70)}_${suffix++}`;
      }
      usedStageKeys.add(stageKey);
      if (!stageKeyMap.has(rawKey)) stageKeyMap.set(rawKey, stageKey);
      const { questions } = normalizeQuestionList(
        Array.isArray(stage.questions) ? stage.questions : [],
      );
      return {
        stageKey,
        role:
          typeof stage.role === "string" && stage.role.trim()
            ? stage.role.trim().slice(0, 120)
            : `Stage ${idx + 1}`,
        title:
          typeof stage.title === "string" && stage.title.trim()
            ? stage.title.trim().slice(0, 255)
            : `Form ${idx + 1}`,
        description: typeof stage.description === "string" ? stage.description : "",
        isMultiPage: typeof stage.isMultiPage === "boolean" ? stage.isMultiPage : false,
        questions,
        successMessage:
          typeof stage.successMessage === "string" && stage.successMessage.trim()
            ? stage.successMessage.trim().slice(0, 500)
            : "Thanks! Your response has been recorded.",
      };
    });

  obj.stages = stages;

  const validStageKeys = new Set(stages.map((s) => s.stageKey));
  const rawEdges = Array.isArray(obj.edges) ? obj.edges : [];
  const edges = rawEdges
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && !Array.isArray(e))
    .map((edge) => {
      const fromKey =
        typeof edge.fromKey === "string" ? (stageKeyMap.get(edge.fromKey) ?? edge.fromKey) : "";
      const toKey =
        typeof edge.toKey === "string" ? (stageKeyMap.get(edge.toKey) ?? edge.toKey) : "";
      return {
        fromKey,
        toKey,
        label:
          typeof edge.label === "string" && edge.label.trim()
            ? edge.label.trim().slice(0, 160)
            : "Next stage",
        handoffFields: Array.isArray(edge.handoffFields)
          ? edge.handoffFields
              .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
              .slice(0, 8)
          : [],
        autoRedirect: typeof edge.autoRedirect === "boolean" ? edge.autoRedirect : true,
      };
    })
    .filter(
      (edge) =>
        validStageKeys.has(edge.fromKey) &&
        validStageKeys.has(edge.toKey) &&
        edge.fromKey !== edge.toKey,
    )
    .slice(0, 12);

  if (edges.length === 0 && stages.length >= 2) {
    for (let i = 0; i < stages.length - 1; i++) {
      const from = stages[i]!;
      const to = stages[i + 1]!;
      edges.push({
        fromKey: from.stageKey,
        toKey: to.stageKey,
        label: `Continue to ${to.role}`.slice(0, 160),
        handoffFields: [],
        autoRedirect: true,
      });
    }
  }
  obj.edges = edges;
  return obj;
}

export async function generateSuiteFromProvider(input: {
  provider: AiProvider;
  prompt: string;
  stageCount: number;
  formNames?: string[];
  baseDesign?: FormDesign;
  audience?: string;
  tone?: string;
  language?: string;
}): Promise<{
  suite: AiSuiteProposal;
  inputTokens: number | null;
  outputTokens: number | null;
  provider: AiProvider;
}> {
  const timeout = Math.max(1000, Math.min(Number(process.env.AI_SUITE_TIMEOUT_MS) || 120000, 120000));
  const deadline = Date.now() + Math.min(timeout * 2, 120000);
  const request = buildSuitePrompt(input);
  let usedProvider = input.provider;
  let repair: { previousOutput: string; issues: unknown } | undefined;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let inComplete = true;
  let outComplete = true;

  for (let attempt = 0; attempt < 2; attempt++) {
    let content: string | undefined;
    let phase = "provider";
    let truncated = false;
    let signal: AbortSignal | undefined;
    try {
      const promptText = repair
        ? JSON.stringify({
            originalRequest: request,
            repair: {
              instruction: "Fix the validation errors and return the complete suite JSON.",
              ...repair,
            },
          })
        : JSON.stringify(request);
      const call = await callProviderChat({
        provider: usedProvider,
        prompt: promptText,
        schema: suiteJsonSchema,
        schemaName: "form_suite_proposal",
        maxTokens: 8192,
        deadline,
        timeoutMs: timeout,
      });
      usedProvider = call.provider;
      signal = call.signal;
      truncated = call.truncated;
      content = call.content;
      if (call.inputTokens !== null) inputTokens = (inputTokens || 0) + call.inputTokens;
      else inComplete = false;
      if (call.outputTokens !== null) outputTokens = (outputTokens || 0) + call.outputTokens;
      else outComplete = false;
      phase = "response";
      if (
        !content ||
        call.hasError ||
        (usedProvider === "openrouter" && (call.refused || call.finishReason !== "stop")) ||
        (usedProvider === "gemini" && call.finishReason !== "STOP")
      ) {
        throw new Error("provider returned no complete suite");
      }
      phase = "json";
      const decoded = normalizeSuiteRaw(parseJsonLenient(content));
      phase = "structure";
      const parsed = suiteModelSchema.refine((result) => result.stages.length === input.stageCount, {
        message: `Return exactly ${input.stageCount} forms.`,
        path: ["stages"],
      }).parse(decoded);
      const design = buildSharedDesign(
        input.baseDesign,
        parsed,
        parsed.stages.map((stage, index) => ({
          title: input.formNames?.[index]?.trim() || stage.title,
          questions: stage.questions,
        })),
      );
      const suite = aiSuiteProposalSchema.parse({
        suiteName: parsed.suiteName,
        description: parsed.description,
        summary: parsed.summary,
        design,
        stages: parsed.stages.map((stage, index) => ({
          stageKey: stage.stageKey,
          role: stage.role,
          title: input.formNames?.[index]?.trim() || stage.title,
          description: stage.description,
          isMultiPage: stage.isMultiPage,
          questions: modelQuestionsToAiQuestions(stage.questions),
          successMessage: stage.successMessage,
        })),
        edges: parsed.edges,
        assumptions: parsed.assumptions,
      });
      return {
        suite: protectSuite(suite),
        inputTokens: inComplete ? inputTokens : null,
        outputTokens: outComplete ? outputTokens : null,
        provider: usedProvider,
      };
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      if (
        attempt === 0 &&
        (truncated || (content && ["json", "structure"].includes(phase))) &&
        Date.now() < deadline &&
        !signal?.aborted
      ) {
        repair = {
          previousOutput: truncated ? "" : (content ?? "").slice(0, 24000),
          issues:
            error instanceof z.ZodError
              ? error.issues.slice(0, 12).map((i) => ({ path: i.path, message: i.message }))
              : [{ message: truncated ? "Output truncated; keep copy concise." : "Return valid suite JSON." }],
        };
        continue;
      }
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message:
          signal?.aborted || (error instanceof Error && error.name === "TimeoutError")
            ? "Suite generation timed out. Please try again."
            : "The AI could not produce a valid form suite. Try a clearer prompt or fewer stages.",
      });
    }
  }
  throw new TRPCError({ code: "BAD_GATEWAY", message: "Unable to generate form suite." });
}

// ==========================================
// 2. Source-to-Form Compiler (Text/CSV/JSON/Image)
// ==========================================

const sourceCitationModelSchema = z.object({
  questionKey: z.string().min(1).max(100),
  sourceQuote: z.string().max(400),
  sourceLocation: z.string().max(120).default(""),
  confidence: z.enum(["high", "medium", "low"]).default("high"),
});

const sourceCompileModelSchema = z.object({
  title: z.string().min(1).max(255),
  description: z.string().max(5000).default(""),
  extractedSummary: z.string().max(1000).default(""),
  designRecipe: z.enum(AI_DESIGN_RECIPES).nullable().default(null),
  designPalette: z.enum(AI_DESIGN_PALETTES).nullable().default(null),
  designAccent: hexColor.nullable().default(null),
  formFlow: z.enum(["single-page", "one-question-at-a-time"]).nullable().default(null),
  questions: z.array(modelQuestion).min(1).max(30),
  citations: z.array(sourceCitationModelSchema).max(40).default([]),
  summary: z.string().max(1000).default(""),
  assumptions: z.array(z.string().max(500)).max(20).default([]),
  unsupportedRequests: z.array(z.string().max(500)).max(20).default([]),
  clarification: z.string().max(500).nullable().default(null),
});

const sourceCompileJsonSchema = toStrictJsonSchema(sourceCompileModelSchema);

function normalizeSourceCompileRaw(decoded: unknown, fallbackTitle: string): Record<string, unknown> {
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return {};
  const obj = { ...(decoded as Record<string, unknown>) };
  const { questions, keyMap } = normalizeQuestionList(
    Array.isArray(obj.questions) ? obj.questions : [],
  );
  const validKeys = new Set(questions.map((q) => String(q.key)));
  const rawCitations = Array.isArray(obj.citations) ? obj.citations : [];
  const citations: SourceCitation[] = rawCitations
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object" && !Array.isArray(c))
    .map((c) => {
      const rawKey = typeof c.questionKey === "string" ? c.questionKey.trim() : "";
      const questionKey = keyMap.get(rawKey) ?? rawKey;
      const conf: SourceCitation["confidence"] =
        c.confidence === "high" || c.confidence === "medium" || c.confidence === "low"
          ? c.confidence
          : "medium";
      return {
        questionKey,
        sourceQuote: typeof c.sourceQuote === "string" ? c.sourceQuote.slice(0, 400) : "",
        sourceLocation: typeof c.sourceLocation === "string" ? c.sourceLocation.slice(0, 120) : "",
        confidence: conf,
      };
    })
    .filter((c) => c.questionKey && validKeys.has(c.questionKey))
    .slice(0, 40);

  return {
    title:
      typeof obj.title === "string" && obj.title.trim()
        ? obj.title.trim().slice(0, 255)
        : fallbackTitle.slice(0, 255) || "Compiled Form",
    description: typeof obj.description === "string" ? obj.description : "",
    extractedSummary: typeof obj.extractedSummary === "string" ? obj.extractedSummary.slice(0, 1000) : "",
    designRecipe: obj.designRecipe ?? null,
    designPalette: obj.designPalette ?? null,
    designAccent:
      typeof obj.designAccent === "string" && /^#[\da-f]{6}$/i.test(obj.designAccent)
        ? obj.designAccent
        : null,
    formFlow:
      obj.formFlow === "single-page" || obj.formFlow === "one-question-at-a-time"
        ? obj.formFlow
        : null,
    questions,
    citations,
    summary: typeof obj.summary === "string" ? obj.summary.slice(0, 1000) : "",
    assumptions: Array.isArray(obj.assumptions)
      ? obj.assumptions.filter((x): x is string => typeof x === "string").map((s) => s.slice(0, 500))
      : [],
    unsupportedRequests: Array.isArray(obj.unsupportedRequests)
      ? obj.unsupportedRequests
          .filter((x): x is string => typeof x === "string")
          .map((s) => s.slice(0, 500))
      : [],
    clarification:
      typeof obj.clarification === "string" && obj.clarification.trim()
        ? obj.clarification.trim().slice(0, 500)
        : null,
  };
}

export async function compileSourceToForm(input: {
  provider: AiProvider;
  sourceType: "text" | "markdown" | "csv" | "json" | "image";
  sourceName: string;
  content?: string;
  imageDataUrl?: string;
  instructions: string;
  questionCount?: number;
  baseDesign?: FormDesign;
}): Promise<{
  output: SourceCompileOutput;
  inputTokens: number | null;
  outputTokens: number | null;
  provider: AiProvider;
}> {
  const timeout = Math.max(1000, Math.min(Number(process.env.AI_TIMEOUT_MS) || 60000, 120000));
  const deadline = Date.now() + Math.min(timeout * 2, 120000);
  const request = {
    instruction: [
      `Convert this ${input.sourceType} source into a complete, ready-to-answer AxeForm definition.`,
      "Extract every real input/field/column accurately. Infer the best field type (short_text, long_text, email, number, single_select, multi_select, checkbox, rating, date).",
      "For every generated question, add a citation linking questionKey to a concise verbatim sourceQuote (max 200 chars), sourceLocation (e.g., 'Row 1', 'Section 2', 'Line 14', or 'Top of sheet'), and confidence ('high' | 'medium' | 'low').",
      "Match the composition and typography to the document and its audience. Preserve the visual intent of a legible source. Prefer compact legible controls for dense records, a distinctive invitation for events, or a calm reading column for narrative questions. Honor explicit styling instructions.",
      "Do not ask clarification unless the source is completely unreadable. Return only JSON.",
    ],
    sourceType: input.sourceType,
    sourceName: input.sourceName,
    ...(input.instructions ? { instructions: input.instructions } : {}),
    ...(input.questionCount ? { targetQuestionCount: input.questionCount } : {}),
    ...(input.sourceType !== "image" ? { content: input.content ?? "" } : {}),
    designGuide: {
      recipes: AI_DESIGN_GUIDE.recipes,
      palettes: AI_DESIGN_GUIDE.palettes,
    },
  };

  let usedProvider = input.provider;
  let repair: { previousOutput: string; issues: unknown } | undefined;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let inComplete = true;
  let outComplete = true;

  for (let attempt = 0; attempt < 2; attempt++) {
    let content: string | undefined;
    let phase = "provider";
    let truncated = false;
    let signal: AbortSignal | undefined;
    try {
      const promptText = repair
        ? JSON.stringify({
            originalRequest: request,
            repair: {
              instruction: "Fix the schema errors and return the complete compiled form JSON.",
              ...repair,
            },
          })
        : JSON.stringify(request);
      const call = await callProviderChat({
        provider: usedProvider,
        prompt: promptText,
        imageDataUrl: input.sourceType === "image" ? input.imageDataUrl : undefined,
        schema: sourceCompileJsonSchema,
        schemaName: "compiled_form_source",
        maxTokens: 8192,
        deadline,
        timeoutMs: timeout,
      });
      usedProvider = call.provider;
      signal = call.signal;
      truncated = call.truncated;
      content = call.content;
      if (call.inputTokens !== null) inputTokens = (inputTokens || 0) + call.inputTokens;
      else inComplete = false;
      if (call.outputTokens !== null) outputTokens = (outputTokens || 0) + call.outputTokens;
      else outComplete = false;
      phase = "response";
      if (
        !content ||
        call.hasError ||
        (usedProvider === "openrouter" && (call.refused || call.finishReason !== "stop")) ||
        (usedProvider === "gemini" && call.finishReason !== "STOP")
      ) {
        throw new Error("provider returned no complete compiled form");
      }
      phase = "json";
      const decoded = normalizeSourceCompileRaw(parseJsonLenient(content), input.sourceName);
      phase = "structure";
      const parsed = sourceCompileModelSchema.parse(decoded);
      const design = buildSharedDesign(input.baseDesign, parsed, [parsed]);
      const proposal = aiProposalSchema.parse({
        title: parsed.title,
        description: parsed.description,
        questions: modelQuestionsToAiQuestions(parsed.questions),
        design,
        isMultiPage: parsed.formFlow ? parsed.formFlow === "one-question-at-a-time" : false,
        summary: parsed.summary || parsed.extractedSummary,
        assumptions: parsed.assumptions,
        unsupportedRequests: parsed.unsupportedRequests,
        clarification: parsed.clarification,
      });
      const output = sourceCompileOutputSchema.parse({
        proposal,
        citations: parsed.citations,
        extractedSummary: parsed.extractedSummary,
      });
      return {
        output,
        inputTokens: inComplete ? inputTokens : null,
        outputTokens: outComplete ? outputTokens : null,
        provider: usedProvider,
      };
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      if (
        attempt === 0 &&
        (truncated || (content && ["json", "structure"].includes(phase))) &&
        Date.now() < deadline &&
        !signal?.aborted
      ) {
        repair = {
          previousOutput: truncated ? "" : (content ?? "").slice(0, 24000),
          issues:
            error instanceof z.ZodError
              ? error.issues.slice(0, 12).map((i) => ({ path: i.path, message: i.message }))
              : [{ message: truncated ? "Output truncated; keep citations short." : "Return valid JSON." }],
        };
        continue;
      }
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message:
          signal?.aborted || (error instanceof Error && error.name === "TimeoutError")
            ? "Source compilation timed out. Please try again."
            : "Could not compile this source into a valid form. Try a smaller excerpt or clearer instructions.",
      });
    }
  }
  throw new TRPCError({ code: "BAD_GATEWAY", message: "Unable to compile source." });
}

// ==========================================
// 3. Deterministic 5-Persona Simulator (+ optional AI critique)
// ==========================================

export type SimField = QualityField & { id: string; type: string; label: string; required: boolean };

function sampleValidText(field: SimField, variant: "happy" | "terse" | "edge"): string {
  const minLen = field.validations?.minLength ?? 0;
  const maxLen = field.validations?.maxLength;
  const lower = field.label.toLowerCase();
  let base: string;
  if (lower.includes("name")) base = variant === "edge" ? "O'Connor-Sato" : variant === "terse" ? "Alex" : "Priya Sharma";
  else if (lower.includes("company") || lower.includes("org")) base = variant === "terse" ? "Acme" : "Northstar Labs";
  else if (lower.includes("phone")) base = "+1 555 014 8920";
  else if (lower.includes("url") || lower.includes("website")) base = "https://example.org";
  else if (field.type === "long_text") {
    base =
      variant === "terse"
        ? "Quick feedback."
        : variant === "edge"
          ? "Boundary check: testing accented text (café), punctuation & symbols #42."
          : "The onboarding flow was clear and fast, though adding keyboard shortcuts would help power users.";
  } else {
    base = variant === "terse" ? "Okay" : "Ready to proceed";
  }

  if (minLen > base.length) {
    base = `${base} ${"detail ".repeat(Math.ceil((minLen - base.length) / 7))}`.trim();
  }
  if (typeof maxLen === "number" && maxLen > 0 && base.length > maxLen) {
    base = base.slice(0, maxLen).trim() || "x".repeat(Math.min(maxLen, minLen || 1));
  }
  return base;
}

function sampleValidValue(
  field: SimField,
  archetype: SimulationPersona["archetype"],
): unknown {
  const opts = field.options ?? [];
  switch (field.type) {
    case "email":
      return archetype === "edge_case"
        ? "edge+qa@sub.example.org"
        : archetype === "mobile_impatient"
          ? "dev@test.io"
          : "priya.sharma@example.com";
    case "number": {
      const min = field.validations?.min;
      const max = field.validations?.max;
      if (archetype === "edge_case") return typeof max === "number" ? max : typeof min === "number" ? min : 0;
      if (typeof min === "number" && typeof max === "number") return Math.round((min + max) / 2);
      if (typeof min === "number") return min + 1;
      if (typeof max === "number") return Math.max(0, max - 1);
      return 42;
    }
    case "rating": {
      const min = Math.max(1, field.validations?.min ?? 1);
      const max = Math.min(5, field.validations?.max ?? 5);
      if (archetype === "edge_case") return min;
      if (archetype === "mobile_impatient") return Math.min(max, 3);
      return max;
    }
    case "single_select":
      if (!opts.length) return "";
      if (archetype === "edge_case") return opts[opts.length - 1]!.value;
      return opts[0]!.value;
    case "multi_select":
      if (!opts.length) return [];
      if (archetype === "edge_case") return opts.map((o) => o.value);
      return [opts[0]!.value];
    case "checkbox":
      return true;
    case "date":
      return archetype === "edge_case" ? "2024-02-29" : "2026-06-15";
    case "long_text":
    case "short_text":
    default:
      return sampleValidText(
        field,
        archetype === "edge_case" ? "edge" : archetype === "mobile_impatient" ? "terse" : "happy",
      );
  }
}

function validatePersonaAnswers(
  fields: SimField[],
  visibleIds: Set<string>,
  answers: Record<string, unknown>,
): string[] {
  const errors: string[] = [];
  for (const field of fields) {
    if (!visibleIds.has(field.id)) continue;
    const val = answers[field.id];
    const isBlank =
      val === undefined ||
      val === null ||
      val === "" ||
      (Array.isArray(val) && val.length === 0);
    if (field.required && isBlank) {
      errors.push(`"${field.label}" is required.`);
      continue;
    }
    if (isBlank) continue;
    if (typeof val === "string" && field.type === "email" &&
        (val.trim().length < (field.validations?.minLength ?? 0) || val.trim().length > (field.validations?.maxLength ?? Infinity)))
      errors.push(field.label + " violates email length limits.");
    if (field.type === "multi_select" && (!Array.isArray(val) ||
        val.some(v => !field.options?.some(o => o.value === v))))
      errors.push(field.label + " contains an unknown option.");
    if (field.type === "email" && (typeof val !== "string" || !z.email().safeParse(val).success)) {
      errors.push(`"${field.label}" rejected invalid email.`);
    } else if (field.type === "number") {
      const n = Number(val);
      if (!Number.isFinite(n)) errors.push(`"${field.label}" expects a number.`);
      else {
        if (typeof field.validations?.min === "number" && n < field.validations.min)
          errors.push(`"${field.label}" below min (${field.validations.min}).`);
        if (typeof field.validations?.max === "number" && n > field.validations.max)
          errors.push(`"${field.label}" above max (${field.validations.max}).`);
      }
    } else if (field.type === "rating") {
      const n = Number(val);
      const min = Math.max(1, field.validations?.min ?? 1);
      const max = Math.min(5, field.validations?.max ?? 5);
      if (!Number.isInteger(n) || n < min || n > max)
        errors.push(`"${field.label}" rating must be ${min}–${max}.`);
    } else if (field.type === "checkbox" && field.required && val !== true) {
      errors.push(`"${field.label}" must be checked.`);
    } else if (field.type === "date" && (typeof val !== "string" || !z.iso.date().safeParse(val).success)) {
      errors.push(`"${field.label}" must be YYYY-MM-DD.`);
    } else if (field.type === "short_text" || field.type === "long_text") {
      if (typeof val === "string") {
        const pattern = field.validations?.pattern;
        if (pattern) {
          try {
            if (val.length > 5000 || !isSafeRegex(pattern) || !new RegExp(pattern).test(val))
              errors.push(field.label + " failed format validation.");
          } catch {
            errors.push(field.label + " has an invalid format rule.");
          }
        }
        if (typeof field.validations?.minLength === "number" && val.length < field.validations.minLength)
          errors.push(`"${field.label}" shorter than minLength (${field.validations.minLength}).`);
        if (typeof field.validations?.maxLength === "number" && val.length > field.validations.maxLength)
          errors.push(`"${field.label}" exceeds maxLength (${field.validations.maxLength}).`);
      }
    } else if (field.type === "single_select" && field.options?.length) {
      if (!field.options.some((o) => o.value === String(val)))
        errors.push(`"${field.label}" received an unknown option.`);
    }
  }
  return errors;
}

const critiqueModelSchema = z.object({
  headline: z.string().max(240),
  topRisks: z.array(z.string().max(240)).max(6),
  quickWins: z.array(z.string().max(240)).max(6),
});

const critiqueJsonSchema = toStrictJsonSchema(critiqueModelSchema);

export async function simulateFormWithUsage(input: {
  title: string;
  description?: string;
  fields: SimField[];
  useAiCritique?: boolean;
  provider?: AiProvider;
}): Promise<{
  result: SimulationResult;
  usedAi: boolean;
  provider: AiProvider | null;
  inputTokens: number | null;
  outputTokens: number | null;
}> {
  const ordered = [...input.fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const fieldById = new Map(ordered.map((f) => [f.id, f]));

  const buildPersona = (
    id: string,
    name: string,
    archetype: SimulationPersona["archetype"],
    device: "mobile" | "desktop",
    summary: string,
    seed: Record<string, unknown> = {},
  ): SimulationPersona => {
    const answers: Record<string, unknown> = { ...seed };
    const frictionNotes: string[] = [];

    if (archetype === "branch_explorer") {
      // Seed trigger values so conditional questions reveal across multi-level chains.
      for (let pass = 0; pass < 3; pass++) {
        for (const field of ordered) {
          const logic = field.validations?.logic;
          if (!logic || !fieldById.has(logic.fieldId)) continue;
          const parent = fieldById.get(logic.fieldId)!;
          if (parent.type === "multi_select") {
            const existing = Array.isArray(answers[parent.id]) ? (answers[parent.id] as string[]) : [];
            if (!existing.includes(String(logic.value))) {
              answers[parent.id] = [...existing, String(logic.value)];
            }
          } else if (answers[parent.id] === undefined) {
            answers[parent.id] = logic.value;
          }
        }
      }
    }

    const firstRequired = ordered.find((f) => f.required);
    for (const field of ordered) {
      if (archetype === "mobile_impatient" && !field.required) continue;
      if (archetype === "adversarial") {
        if (firstRequired && field.id === firstRequired.id) {
          answers[field.id] = field.type === "checkbox" ? false : "";
          continue;
        }
        if (field.type === "email") {
          answers[field.id] = "not-an-email";
          continue;
        }
        if (field.type === "number") {
          answers[field.id] =
            typeof field.validations?.max === "number"
              ? field.validations.max + 10
              : typeof field.validations?.min === "number"
                ? field.validations.min - 10
                : -99999;
          continue;
        }
        if (field.type === "date") {
          answers[field.id] = "31/13/2099";
          continue;
        }
        if (
          (field.type === "short_text" || field.type === "long_text") &&
          typeof field.validations?.minLength === "number" &&
          field.validations.minLength > 3
        ) {
          answers[field.id] = "no";
          continue;
        }
        if (field.type === "checkbox" && field.required) {
          answers[field.id] = false;
          continue;
        }
      }
      if (answers[field.id] === undefined) {
        answers[field.id] = sampleValidValue(field, archetype);
      }
    }

    const path = traceVisiblePath(ordered, answers);
    const visibleSet = new Set(path.visibleIds);
    // Keep only answers for visible fields so hidden conditional answers don't skew coverage.
    const visibleAnswers: Record<string, unknown> = {};
    for (const fId of path.visibleIds) {
      if (answers[fId] !== undefined && answers[fId] !== "") {
        visibleAnswers[fId] = answers[fId];
      }
    }

    const rawSeconds = path.visibleIds.reduce((sum, fId) => {
      const f = fieldById.get(fId);
      return sum + (f ? estimateFieldSeconds(f) : 0);
    }, 0);
    const estimatedSeconds = Math.round(device === "mobile" ? rawSeconds * 1.25 : rawSeconds);
    const validationErrors = validatePersonaAnswers(ordered, visibleSet, visibleAnswers);

    const visibleLongTexts = path.visibleIds.filter((fId) => fieldById.get(fId)?.type === "long_text");
    const requiredLongTexts = visibleLongTexts.filter((fId) => fieldById.get(fId)?.required);
    if (archetype === "mobile_impatient") {
      if (estimatedSeconds > 90) frictionNotes.push("Form takes over 90 seconds on mobile.");
      if (requiredLongTexts.length > 0)
        frictionNotes.push(`${requiredLongTexts.length} required essay field(s) raise mobile drop-off risk.`);
      if (path.visibleIds.length > 8)
        frictionNotes.push(`${path.visibleIds.length} visible questions feel long on a phone screen.`);
    }
    if (archetype === "branch_explorer" && path.triggeredEdges.length > 0) {
      frictionNotes.push(`Triggered ${path.triggeredEdges.length} conditional branch(es).`);
    }
    if (archetype === "edge_case") {
      const bounded = ordered.filter(
        (f) => f.validations?.min !== undefined || f.validations?.max !== undefined || f.validations?.minLength !== undefined,
      );
      if (bounded.length > 0)
        frictionNotes.push(`Verified boundary limits on ${bounded.length} constrained field(s).`);
    }
    if (archetype === "adversarial" && validationErrors.length > 0) {
      frictionNotes.push(`Validation blocked ${validationErrors.length} invalid input(s).`);
    }

    let dropoffRisk: SimulationPersona["dropoffRisk"] = "low";
    if (
      archetype === "adversarial" ||
      (archetype === "mobile_impatient" && (estimatedSeconds > 120 || requiredLongTexts.length >= 2)) ||
      validationErrors.length > 1
    ) {
      dropoffRisk = "high";
    } else if (
      estimatedSeconds > 80 ||
      (archetype === "mobile_impatient" && (requiredLongTexts.length >= 1 || path.visibleIds.length > 7)) ||
      validationErrors.length === 1
    ) {
      dropoffRisk = "medium";
    }

    const wouldSubmit =
      ordered.length > 0 &&
      validationErrors.length === 0 &&
      !(archetype === "mobile_impatient" && dropoffRisk === "high");

    return {
      id,
      name,
      archetype,
      summary,
      device,
      answers: visibleAnswers,
      visibleCount: path.visibleIds.length,
      hiddenCount: path.hiddenIds.length,
      estimatedSeconds,
      dropoffRisk,
      frictionNotes,
      validationErrors,
      wouldSubmit,
    };
  };

  const personas: SimulationPersona[] = [
    buildPersona(
      "happy_path",
      "Priya Sharma",
      "happy_path",
      "desktop",
      "Completes every visible field cleanly with thoughtful answers.",
    ),
    buildPersona(
      "mobile_impatient",
      "Devon Brooks",
      "mobile_impatient",
      "mobile",
      "Skips optional questions on mobile and bounces if the form feels heavy.",
    ),
    buildPersona(
      "edge_case",
      "Mina Takahashi",
      "edge_case",
      "desktop",
      "Exercises min/max bounds, accented text, and leap-day dates.",
    ),
    buildPersona(
      "branch_explorer",
      "Mateo Silva",
      "branch_explorer",
      "mobile",
      "Actively triggers conditional rules to test nested branches.",
    ),
    buildPersona(
      "adversarial",
      "QA Stress Bot",
      "adversarial",
      "mobile",
      "Submits blank required fields, bad emails, and out-of-range numbers to verify guards.",
    ),
  ];

  // Explore mutually exclusive choices missed by the baseline personas.
  const humanPersonas = personas.filter((p) => p.archetype !== "adversarial");
  const visited = new Set(personas.flatMap(p => traceVisiblePath(ordered, p.answers).visibleIds));
  for (const target of ordered) {
    if (visited.has(target.id) || personas.length >= 25) continue;
    const seed: Record<string, unknown> = {};
    let cursor: SimField | undefined = target;
    const seen = new Set<string>();
    while (cursor?.validations?.logic && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      const rule: NonNullable<NonNullable<SimField["validations"]>["logic"]> = cursor.validations.logic;
      cursor = fieldById.get(rule.fieldId);
      if (!cursor) break;
      seed[cursor.id] = cursor.type === "multi_select" ? [String(rule.value)] : rule.value;
    }
    if (!traceVisiblePath(ordered,seed).visibleIds.includes(target.id)) continue;
    const extra = buildPersona("branch_" + personas.length, "Branch: " + target.label,
      "branch_explorer", "desktop", "Checks an additional conditional path.", seed);
    personas.push(extra);
    for (const id of traceVisiblePath(ordered,extra.answers).visibleIds) visited.add(id);
  }
  const baseRate =
    ordered.length === 0
      ? 0
      : (humanPersonas.filter((p) => p.wouldSubmit).length / humanPersonas.length) * 100;
  const avgEstimatedSeconds = Math.round(
    personas.reduce((sum, p) => sum + p.estimatedSeconds, 0) / personas.length,
  );
  const lengthPenalty = Math.max(0, Math.floor((avgEstimatedSeconds - 60) / 20) * 3);
  const predictedCompletionRate =
    ordered.length === 0 ? 0 : Math.max(0, Math.min(100, Math.round(baseRate - lengthPenalty)));

  const distribution = ordered.map((field) => {
    const counts = new Map<string, number>();
    let answered = 0;
    for (const p of personas) {
      const val = p.answers[field.id];
      const empty = val === undefined || val === null || val === "" || (Array.isArray(val) && val.length === 0);
      if (empty) continue;
      answered++;
      if (Array.isArray(val)) {
        for (const item of val) {
          const key = String(item);
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      } else {
        const key = String(val).slice(0, 80);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const samples = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([value, count]) => ({ value, count }));
    return {
      fieldId: field.id,
      label: field.label,
      type: field.type,
      coveragePct: Math.round((answered / personas.length) * 100),
      samples,
    };
  });

  let aiCritique: SimulationResult["aiCritique"] = null;
  let usedAi = false;
  let usedProvider: AiProvider | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;

  if (input.useAiCritique) {
    const selected = resolveAvailableProvider(input.provider);
    if (providerConfig(selected).key) {
      try {
        const timeout = Math.max(1000, Math.min(Number(process.env.AI_TIMEOUT_MS) || 30000, 60000));
        const call = await callProviderChat({
          provider: selected,
          prompt: JSON.stringify({
            instruction:
              "Give a concise UX critique based on these simulated results. Preserve all validation bounds in suggestions. Do not infer how the UI displays errors or what real respondents do. Return only JSON.",
            title: input.title,
            fieldCount: ordered.length,
            predictedCompletionRate,
            avgEstimatedSeconds,
            fields: ordered.map((f) => ({
              label: f.label,
              type: f.type,
              required: f.required,
              hasLogic: !!f.validations?.logic,
              min: f.validations?.min,
              max: f.validations?.max,
            })),
            personaRisks: personas.map((p) => ({
              archetype: p.archetype,
              dropoffRisk: p.dropoffRisk,
              frictionNotes: p.frictionNotes,
              validationErrors: p.validationErrors.slice(0, 4),
            })),
          }),
          schema: critiqueJsonSchema,
          schemaName: "simulation_critique",
          maxTokens: 1024,
          deadline: Date.now() + timeout,
          timeoutMs: timeout,
        });
        if (call.content && !call.hasError && !call.refused && !call.truncated) {
          aiCritique = critiqueModelSchema.parse(parseJsonLenient(call.content));
          usedAi = true;
          usedProvider = call.provider;
          inputTokens = call.inputTokens;
          outputTokens = call.outputTokens;
        }
      } catch {
        aiCritique = null;
      }
    }
  }

  const result = simulationResultSchema.parse({
    personas,
    predictedCompletionRate,
    avgEstimatedSeconds,
    distribution,
    aiCritique,
  });

  return { result, usedAi, provider: usedProvider, inputTokens, outputTokens };
}

export async function simulateFormResponses(input: {
  title: string;
  description?: string;
  fields: SimField[];
  useAiCritique?: boolean;
  provider?: AiProvider;
}): Promise<SimulationResult> {
  const { result } = await simulateFormWithUsage(input);
  return result;
}

// ==========================================
// 4. Conversational Interview Turn Runner
// ==========================================

export type InterviewField = SimField;

function isBlankAnswer(field: InterviewField, val: unknown): boolean {
  if (val === undefined || val === null || val === "") return true;
  if (Array.isArray(val) && val.length === 0) return true;
  if (field.type === "checkbox" && field.required && val !== true) return true;
  return false;
}

function coerceFieldValue(field: InterviewField, raw: unknown): unknown {
  if (raw === undefined || raw === null) return undefined;
  switch (field.type) {
    case "single_select": {
      const needle = String(raw).trim().toLowerCase();
      if (!needle || !field.options?.length) return undefined;
      const hit = field.options.find(
        (o) => o.value.toLowerCase() === needle || o.label.toLowerCase() === needle,
      );
      return hit?.value;
    }
    case "multi_select": {
      if (!field.options?.length) return undefined;
      const items = Array.isArray(raw)
        ? raw.map((v) => String(v).trim())
        : String(raw)
            .split(/[,;\n]+/)
            .map((v) => v.trim())
            .filter(Boolean);
      const matched: string[] = [];
      for (const item of items) {
        const lower = item.toLowerCase();
        const hit = field.options.find(
          (o) => o.value.toLowerCase() === lower || o.label.toLowerCase() === lower,
        );
        if (hit && !matched.includes(hit.value)) matched.push(hit.value);
      }
      return matched.length ? matched : undefined;
    }
    case "rating": {
      const n = Number(raw);
      const min = Math.max(1, field.validations?.min ?? 1);
      const max = Math.min(5, field.validations?.max ?? 5);
      return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
    }
    case "number": {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, "").trim());
      if (!Number.isFinite(n)) return undefined;
      if (typeof field.validations?.min === "number" && n < field.validations.min) return undefined;
      if (typeof field.validations?.max === "number" && n > field.validations.max) return undefined;
      return n;
    }
    case "checkbox": {
      if (typeof raw === "boolean") return raw;
      const s = String(raw).trim().toLowerCase();
      if (["true", "yes", "y", "agree", "accept", "confirm", "i agree", "checked"].includes(s))
        return true;
      if (["false", "no", "n", "disagree", "decline", "unchecked"].includes(s)) return false;
      return undefined;
    }
    case "email": {
      const s = String(raw).trim().toLowerCase();
      return z.email().safeParse(s).success ? s : undefined;
    }
    case "date": {
      const s = String(raw).trim();
      return z.iso.date().safeParse(s).success ? s : undefined;
    }
    case "short_text":
    case "long_text":
    default: {
      const s = String(raw).trim();
      if (!s) return undefined;
      if (typeof field.validations?.maxLength === "number" && s.length > field.validations.maxLength)
        return s.slice(0, field.validations.maxLength);
      return s;
    }
  }
}

function computeInterviewCompleteness(
  fields: InterviewField[],
  mergedAnswers: Record<string, unknown>,
  requireEmail: boolean,
  respondentEmail: string | null,
) {
  const path = traceVisiblePath(fields, mergedAnswers);
  const byId = new Map(fields.map((f) => [f.id, f]));
  const missingRequiredFieldIds = path.visibleIds.filter((id) => {
    const f = byId.get(id);
    return f && ((f.required && isBlankAnswer(f, mergedAnswers[id])) ||
      validatePersonaAnswers([f], new Set([id]), mergedAnswers).length > 0);
  });
  const missingEmail = requireEmail && !z.email().safeParse(respondentEmail).success;
  return {
    missingRequiredFieldIds,
    readyToConfirm: missingRequiredFieldIds.length === 0 && !missingEmail,
    missingEmail,
  };
}

function formatQuestionPrompt(field: InterviewField): string {
  const opts = field.options?.length
    ? ` (Options: ${field.options.map((o) => o.label).join(", ")})`
    : field.type === "rating"
      ? " (1 to 5)"
      : field.type === "checkbox"
        ? " (Yes / No)"
        : field.type === "date"
          ? " (YYYY-MM-DD)"
          : "";
  return `${field.label}${opts}`;
}

function extractAnswersRuleBased(
  fields: InterviewField[],
  currentAnswers: Record<string, unknown>,
  userMessage: string,
  requireEmail: boolean,
  currentEmail?: string,
): { extractedAnswers: Record<string, unknown>; extractedEmail: string | null } {
  const extracted: Record<string, unknown> = {};
  const msg = userMessage.trim();
  const lower = msg.toLowerCase();

  let extractedEmail: string | null = currentEmail ?? null;
  const emailMatch = msg.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch?.[0]) {
    const normalized = emailMatch[0].toLowerCase();
    extractedEmail = normalized;
    for (const f of fields) {
      if (f.type === "email" && isBlankAnswer(f, currentAnswers[f.id])) {
        extracted[f.id] = normalized;
        break;
      }
    }
  }

  const path = traceVisiblePath(fields, { ...currentAnswers, ...extracted });
  const visibleFields = path.visibleIds
    .map((id) => fields.find((f) => f.id === id)!)
    .filter(Boolean);
  const nextRequired = visibleFields.find(
    (f) => f.required && isBlankAnswer(f, { ...currentAnswers, ...extracted }[f.id]),
  );

  // Ratings: explicit phrase or standalone 1-5 when next required is rating.
  let ratingUsed = false;
  for (const f of visibleFields) {
    if (f.type !== "rating" || !isBlankAnswer(f, currentAnswers[f.id])) continue;
    const explicit = msg.match(/(?:rate|rating|score)?\s*\b([1-5])\s*(?:\/\s*5|out of 5|stars?)\b/i);
    const solo = nextRequired?.id === f.id ? msg.match(/^([1-5])$/) : null;
    const picked = explicit?.[1] ?? solo?.[1];
    if (picked) {
      const coerced = coerceFieldValue(f, Number(picked));
      if (coerced !== undefined) {
        extracted[f.id] = coerced;
        ratingUsed = true;
      }
    }
  }

  // Exact option label/value matching for select fields.
  for (const f of visibleFields) {
    if (
      (f.type !== "single_select" && f.type !== "multi_select") ||
      !f.options?.length ||
      !isBlankAnswer(f, currentAnswers[f.id])
    )
      continue;
    const hits = f.options.filter((o) => {
      const labelEsc = o.label.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const valEsc = o.value.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return (
        lower === o.label.toLowerCase() ||
        lower === o.value.toLowerCase() ||
        new RegExp(`\\b${labelEsc}\\b`, "i").test(lower) ||
        new RegExp(`\\b${valEsc}\\b`, "i").test(lower)
      );
    });
    if (hits.length > 0) {
      extracted[f.id] = f.type === "multi_select" ? hits.map((h) => h.value) : hits[0]!.value;
    }
  }

  // ISO dates.
  const dateMatch = msg.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (dateMatch?.[1]) {
    const targetDate = visibleFields.find((f) => f.type === "date" && isBlankAnswer(f, currentAnswers[f.id]));
    if (targetDate) {
      const coerced = coerceFieldValue(targetDate, dateMatch[1]);
      if (coerced !== undefined) extracted[targetDate.id] = coerced;
    }
  }

  // Numbers.
  if (!ratingUsed) {
    const numMatch = msg.match(/-?\d+(?:\.\d+)?/);
    if (numMatch?.[0]) {
      const targetNum =
        (nextRequired?.type === "number" ? nextRequired : undefined) ??
        visibleFields.find((f) => f.type === "number" && isBlankAnswer(f, currentAnswers[f.id]));
      if (targetNum && (nextRequired?.id === targetNum.id || msg.split(/\s+/).length <= 4)) {
        const coerced = coerceFieldValue(targetNum, Number(numMatch[0]));
        if (coerced !== undefined) extracted[targetNum.id] = coerced;
      }
    }
  }

  // Checkboxes.
  const checkboxTarget =
    (nextRequired?.type === "checkbox" ? nextRequired : undefined) ??
    visibleFields.find(
      (f) =>
        f.type === "checkbox" &&
        isBlankAnswer(f, currentAnswers[f.id]) &&
        /\b(agree|consent|confirm|accept)\b/i.test(lower),
    );
  if (checkboxTarget) {
    if (/\b(yes|agree|accept|confirm|true|checked|i do)\b/i.test(lower)) {
      extracted[checkboxTarget.id] = true;
    } else if (/^(no|disagree|decline|false)$/i.test(lower)) {
      extracted[checkboxTarget.id] = false;
    }
  }

  // Short / long text for the next pending required question if nothing matched that field yet.
  const greetingOnly = /^(hi|hello|hey|start|begin|ok|ready|sure)[!.]*$/i.test(msg);
  if (
    nextRequired &&
    (nextRequired.type === "short_text" || nextRequired.type === "long_text") &&
    extracted[nextRequired.id] === undefined &&
    !greetingOnly &&
    (!emailMatch || msg.replace(emailMatch[0], "").trim().length > 0) &&
    Object.keys(extracted).length === 0
  ) {
    const coerced = coerceFieldValue(nextRequired, msg);
    if (coerced !== undefined) extracted[nextRequired.id] = coerced;
  }

  if (requireEmail && !extractedEmail && emailMatch?.[0]) {
    extractedEmail = emailMatch[0].toLowerCase();
  }

  return { extractedAnswers: extracted, extractedEmail };
}

const interviewModelSchema = z.object({
  assistantMessage: z.string().min(1).max(2000),
  extracted: z
    .array(
      z.object({
        fieldId: z.string().min(1).max(120),
        value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
      }),
    )
    .max(40)
    .default([]),
  extractedEmail: z.string().max(255).nullable().default(null),
});

const interviewJsonSchema = toStrictJsonSchema(interviewModelSchema);

function buildFallbackMessage(
  fields: InterviewField[],
  extractedCount: number,
  missingRequiredFieldIds: string[],
  missingEmail: boolean,
): string {
  const ack = extractedCount > 0 ? `Got it — captured ${extractedCount} answer${extractedCount > 1 ? "s" : ""}. ` : "";
  if (missingRequiredFieldIds.length === 0 && !missingEmail) {
    return `${ack}I have everything needed! Please review your answers and confirm when you're ready to submit.`;
  }
  if (missingEmail && missingRequiredFieldIds.length === 0) {
    return `${ack}Could you share your email address before we submit?`;
  }
  const nextField = fields.find((f) => f.id === missingRequiredFieldIds[0]);
  return nextField
    ? `${ack}Next question: ${formatQuestionPrompt(nextField)}`
    : `${ack}Please share the next detail.`;
}

export async function runInterviewTurnWithUsage(input: {
  title: string;
  description?: string | null;
  requireEmail?: boolean;
  fields: InterviewField[];
  history: InterviewMessage[];
  userMessage: string;
  currentAnswers: Record<string, unknown>;
  respondentEmail?: string;
  provider?: AiProvider;
  allowAi?: boolean;
}): Promise<{
  output: InterviewTurnOutput;
  usedAi: boolean;
  provider: AiProvider | null;
  inputTokens: number | null;
  outputTokens: number | null;
}> {
  const ordered = [...input.fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const fieldById = new Map(ordered.map((f) => [f.id, f]));
  const requireEmail = !!input.requireEmail;
  const allowAi = input.allowAi !== false;

  const primary = resolveAvailableProvider(input.provider);
  const hasKey = !!(providerConfig(primary).key || backupProvider(primary));

  if (allowAi && hasKey) {
    try {
      const timeout = Math.max(1000, Math.min(Number(process.env.AI_TIMEOUT_MS) || 20000, 45000));
      const pathNow = traceVisiblePath(ordered, input.currentAnswers);
      const visibleFields = pathNow.visibleIds.map((id) => fieldById.get(id)!).filter(Boolean);
      const call = await callProviderChat({
        provider: primary,
        prompt: JSON.stringify({
          instruction: [
            "You are a warm, concise conversational form assistant helping a respondent complete this form.",
            "Extract ALL field values the user provided in userMessage into extracted: [{ fieldId, value }]. Use exact fieldId values and exact option values for select fields. Ignore anything not stated or invalid.",
            "If the user gave an email address and the form asks for email, set extractedEmail.",
            "Write a short, natural assistantMessage (1–2 sentences) acknowledging captured details and asking for the next missing required field, or inviting them to confirm and submit if done.",
            "Return only JSON.",
          ],
          formTitle: input.title,
          requireEmail,
          currentEmail: input.respondentEmail ?? null,
          fields: visibleFields.map((f) => ({
            fieldId: f.id,
            type: f.type,
            label: f.label,
            required: f.required,
            ...(f.options?.length ? { options: f.options } : {}),
            ...(f.validations?.min !== undefined ? { min: f.validations.min } : {}),
            ...(f.validations?.max !== undefined ? { max: f.validations.max } : {}),
          })),
          currentAnswers: input.currentAnswers,
          recentHistory: input.history.slice(-8),
          userMessage: input.userMessage,
        }),
        schema: interviewJsonSchema,
        schemaName: "interview_turn",
        maxTokens: 1024,
        deadline: Date.now() + timeout,
        timeoutMs: timeout,
      });

      if (
        call.content &&
        !call.hasError &&
        !call.refused &&
        !call.truncated &&
        ((call.provider === "openrouter" && call.finishReason === "stop") ||
          (call.provider === "gemini" && call.finishReason === "STOP"))
      ) {
        const parsed = interviewModelSchema.parse(parseJsonLenient(call.content));
        const extractedAnswers: Record<string, unknown> = {};
        for (const item of parsed.extracted) {
          const field = fieldById.get(item.fieldId);
          if (!field) continue;
          const coerced = coerceFieldValue(field, item.value);
          if (coerced !== undefined) extractedAnswers[field.id] = coerced;
        }
        let extractedEmail: string | null = input.respondentEmail ?? null;
        if (parsed.extractedEmail && z.email().safeParse(parsed.extractedEmail.trim().toLowerCase()).success) {
          extractedEmail = parsed.extractedEmail.trim().toLowerCase();
        } else {
          const emailMatch = input.userMessage.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
          if (emailMatch?.[0]) extractedEmail = emailMatch[0].toLowerCase();
        }

        const merged = { ...input.currentAnswers, ...extractedAnswers };
        const completeness = computeInterviewCompleteness(ordered, merged, requireEmail, extractedEmail);
        const message = buildFallbackMessage(
          ordered,
          Object.keys(extractedAnswers).length,
          completeness.missingRequiredFieldIds,
          completeness.missingEmail,
        );

        return {
          output: {
            assistantMessage: message,
            extractedAnswers,
            extractedEmail,
            missingRequiredFieldIds: completeness.missingRequiredFieldIds,
            readyToConfirm: completeness.readyToConfirm,
            usedFallback: false,
            note: null,
          },
          usedAi: true,
          provider: call.provider,
          inputTokens: call.inputTokens,
          outputTokens: call.outputTokens,
        };
      }
    } catch {
      // Gracefully fall back to deterministic rule-based extraction.
    }
  }

  const fb = extractAnswersRuleBased(
    ordered,
    input.currentAnswers,
    input.userMessage,
    requireEmail,
    input.respondentEmail,
  );
  const merged = { ...input.currentAnswers, ...fb.extractedAnswers };
  const completeness = computeInterviewCompleteness(ordered, merged, requireEmail, fb.extractedEmail);
  const assistantMessage = buildFallbackMessage(
    ordered,
    Object.keys(fb.extractedAnswers).length,
    completeness.missingRequiredFieldIds,
    completeness.missingEmail,
  );

  return {
    output: {
      assistantMessage,
      extractedAnswers: fb.extractedAnswers,
      extractedEmail: fb.extractedEmail,
      missingRequiredFieldIds: completeness.missingRequiredFieldIds,
      readyToConfirm: completeness.readyToConfirm,
      usedFallback: true,
      note: !allowAi
        ? "Using built-in extraction while daily AI quota is paused."
        : hasKey
          ? "Using built-in extraction while the AI provider is temporarily unavailable."
          : "Using built-in extraction (no AI provider configured).",
    },
    usedAi: false,
    provider: null,
    inputTokens: null,
    outputTokens: null,
  };
}

export async function runInterviewTurn(input: {
  title: string;
  description?: string | null;
  requireEmail?: boolean;
  fields: InterviewField[];
  history: InterviewMessage[];
  userMessage: string;
  currentAnswers: Record<string, unknown>;
  respondentEmail?: string;
  provider?: AiProvider;
  allowAi?: boolean;
}): Promise<InterviewTurnOutput> {
  const { output } = await runInterviewTurnWithUsage(input);
  return output;
}

export { defaultProvider };
