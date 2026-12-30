import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { randomUUID } from "node:crypto";
import {
  AI_FIELD_TYPES,
  aiProposalSchema,
  type AiMode,
  type AiBrandLocks,
  type AiProposal,
} from "../../shared/ai";
import { designSchema, fieldDesignSchema, type FormDesign } from "../../shared/design";
import {
  AI_DESIGN_RECIPES,
  AI_DESIGN_GUIDE,
  directionChanges,
  ensureReadableAiColors,
  AI_DESIGN_PALETTES,
  accentChanges,
  readableTextColor,
} from "./ai-design";

// Put field-specific constraints in the provider schema as well as application validation.
// A generic options array lets the model attach choices to text/boolean fields.
const questionVariants = AI_FIELD_TYPES.map((type) => {
  const choice = type === "single_select" || type === "multi_select";
  const numeric = type === "number" || type === "rating";
  const text = ["short_text", "long_text", "email"].includes(type);
  return z.object({
    key: z.string().min(1).max(100),
    type: z.literal(type),
    label: z.string().min(1).max(500),
    placeholder: z.string().max(500).default(""),
    required: z.boolean(),
    options: choice
      ? z
          .array(z.object({ label: z.string().min(1).max(200), value: z.string().min(1).max(200) }))
          .min(1)
          .max(50)
      : z
          .array(z.object({ label: z.string(), value: z.string() }))
          .max(0)
          .default([]),
    min: (type === "rating"
      ? z.number().int().min(1).max(5).nullable()
      : numeric
        ? z.number().nullable()
        : z.null()
    ).default(null),
    max: (type === "rating"
      ? z.number().int().min(1).max(5).nullable()
      : numeric
        ? z.number().nullable()
        : z.null()
    ).default(null),
    minLength: (text ? z.number().int().min(0).max(10000).nullable() : z.null()).default(null),
    maxLength: (text ? z.number().int().min(1).max(10000).nullable() : z.null()).default(null),
    dependsOn: z.string().min(1).max(100).nullable().default(null),
    dependsValue: z.union([z.string(), z.number(), z.boolean(), z.null()]).default(null),
  });
});
export const modelQuestion = z.union([questionVariants[0]!, ...questionVariants.slice(1)]);
export const hexColor = z.string().regex(/^#[\da-f]{6}$/i);
const styleValue = z.union([z.string(), z.number(), z.boolean()]);
const modelOutput = z.object({
  title: z.string().max(255).default(""),
  description: z.string().max(5000).default(""),
  questions: z.array(modelQuestion).max(40).default([]),
  questionAction: z.enum(["keep", "replace"]).default("replace"),
  designRecipe: z.enum(AI_DESIGN_RECIPES).nullable().default(null),
  designPalette: z.enum(AI_DESIGN_PALETTES).nullable().default(null),
  designAccent: hexColor.nullable().default(null),
  formFlow: z.enum(["single-page", "one-question-at-a-time"]).nullable().default(null),
  designChanges: z
    .array(z.object({ path: z.string(), value: styleValue }))
    .max(100)
    .default([]),
  questionStyles: z
    .array(
      z.object({
        key: z.string(),
        property: z.enum(fieldDesignSchema.keyof().options),
        value: styleValue,
      }),
    )
    .max(100)
    .default([]),
  summary: z.string().max(1000).default(""),
  assumptions: z.array(z.string().max(500)).max(20).default([]),
  unsupportedRequests: z.array(z.string().max(500)).max(20).default([]),
  clarification: z.string().trim().min(1).max(500).nullable().default(null),
});
const designOutputKeys = {
  designRecipe: true,
  designPalette: true,
  designAccent: true,
  formFlow: true,
  designChanges: true,
  questionStyles: true,
} as const;
const modelSchemas = {
  both: modelOutput,
  questions: modelOutput.omit({ ...designOutputKeys, questionAction: true }),
  design: modelOutput.omit({
    title: true,
    description: true,
    questions: true,
    questionAction: true,
  }),
};
const outputSchemas = Object.fromEntries(
  Object.entries(modelSchemas).map(([mode, schema]) => [
    mode,
    z.toJSONSchema(schema, {
      target: "draft-7",
      override: ({ jsonSchema }) => {
        delete jsonSchema.default;
        if (!jsonSchema.properties?.key || !jsonSchema.properties?.type) return;
        // Omit irrelevant question attributes from the provider contract. Local defaults still accept older responses.
        for (const field of ["min", "max", "minLength", "maxLength", "options"]) {
          const property = jsonSchema.properties[field];
          if (typeof property !== "object" || (property.type !== "null" && property.maxItems !== 0))
            continue;
          delete jsonSchema.properties[field];
          jsonSchema.required = jsonSchema.required?.filter((key) => key !== field);
        }
      },
    }),
  ]),
);
const designContract = Object.fromEntries(
  Object.entries(z.toJSONSchema(designSchema, { target: "draft-7" }).properties || {})
    .filter(([section]) => !["version", "fieldOverrides"].includes(section))
    .flatMap(([section, schema]) =>
      Object.entries((schema as { properties?: Record<string, unknown> }).properties || {})
        .filter(([key]) => !["logo", "cover", "image"].includes(key))
        .map(([key, value]) => {
          const spec = value as {
            type?: string;
            enum?: string[];
            minimum?: number;
            maximum?: number;
            maxLength?: number;
            pattern?: string;
          };
          return [
            `${section}.${key}`,
            spec.enum ??
              (spec.pattern
                ? "six-digit hex"
                : spec.minimum !== undefined
                  ? `${spec.type} ${spec.minimum}–${spec.maximum}`
                  : spec.maxLength
                    ? `text up to ${spec.maxLength} characters`
                    : spec.type),
          ];
        }),
    ),
);
export type AiProvider = "openrouter" | "gemini";
export function providerConfig(provider: AiProvider) {
  return provider === "gemini"
    ? {
        key: process.env.GEMINI_API_KEY || "",
        model: process.env.GEMINI_MODEL || "gemini-4-helium",
      }
    : {
        key: process.env.OPENROUTER_API_KEY || "",
        model: process.env.OPENROUTER_MODEL || "nvidia/nemotron-3.5-super-vl:free",
      };
}
export function defaultProvider(): AiProvider {
  return process.env.AI_PROVIDER === "gemini" ? "gemini" : "openrouter";
}
export function backupProvider(provider: AiProvider): AiProvider | null {
  const alternate: AiProvider = provider === "openrouter" ? "gemini" : "openrouter";
  return providerConfig(alternate).key ? alternate : null;
}
export function resolveAvailableProvider(requested?: AiProvider): AiProvider {
  const primary = requested || defaultProvider();
  if (providerConfig(primary).key) return primary;
  if (!requested) {
    const alternate = backupProvider(primary);
    if (alternate) return alternate;
  }
  return primary;
}
export function isNemotronModel(model: string): boolean {
  return ["nvidia/nemotron-3.5-super-vl:free", "nvidia/nemotron-3.5-super-vl"].includes(model);
}
export function stripJsonFences(content: string): string {
  const trimmed = content.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n?```$/i);
  if (fenced?.[1]) return fenced[1].trim();
  const inlineFence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (inlineFence?.[1]) return inlineFence[1].trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}
export function parseJsonLenient(content: string): unknown {
  return JSON.parse(stripJsonFences(content));
}
function slugOptionValue(label: string, index: number): string {
  const slug = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return slug || `option_${index + 1}`;
}
export function sanitizeQuestionRecord(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const q: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  if (typeof q.key === "string") q.key = q.key.trim();
  if (typeof q.label === "string") q.label = q.label.trim();
  if (q.placeholder === null) q.placeholder = "";
  const isChoice = q.type === "single_select" || q.type === "multi_select";
  if (q.options === null) {
    q.options = [];
  } else if (!isChoice && Array.isArray(q.options) && q.options.length === 0) {
    q.options = [];
  } else if (isChoice && Array.isArray(q.options)) {
    const usedValues = new Set<string>();
    q.options = q.options
      .filter((opt) => opt && typeof opt === "object" && !Array.isArray(opt))
      .map((opt, idx) => {
        const entry = opt as Record<string, unknown>;
        const label =
          typeof entry.label === "string" && entry.label.trim()
            ? entry.label.trim()
            : typeof entry.value === "string" && entry.value.trim()
              ? entry.value.trim()
              : `Option ${idx + 1}`;
        const rawVal =
          typeof entry.value === "string" && entry.value.trim()
            ? entry.value.trim()
            : slugOptionValue(label, idx);
        let value = rawVal;
        let suffix = 2;
        while (usedValues.has(value)) {
          value = `${rawVal.slice(0, 190)}-${suffix++}`;
        }
        usedValues.add(value);
        return { label: label.slice(0, 200), value: value.slice(0, 200) };
      });
  }
  if (q.dependsOn === "") q.dependsOn = null;
  if ((q.dependsOn === null || q.dependsOn === undefined) && q.dependsValue === "") {
    q.dependsValue = null;
  }
  return q;
}
export function sanitizeModelProposalJson(decoded: unknown): unknown {
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return decoded;
  const obj: Record<string, unknown> = { ...(decoded as Record<string, unknown>) };
  for (const arrayKey of [
    "questions",
    "designChanges",
    "questionStyles",
    "assumptions",
    "unsupportedRequests",
  ]) {
    if (obj[arrayKey] === null) obj[arrayKey] = [];
  }
  for (const stringKey of ["title", "description", "summary"]) {
    if (obj[stringKey] === null) obj[stringKey] = "";
  }
  if (obj.clarification === "") obj.clarification = null;
  if (Array.isArray(obj.questions)) {
    obj.questions = obj.questions.map(sanitizeQuestionRecord);
  }
  return obj;
}
export type ProviderContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };
export function parseDataUrlImage(
  dataUrl: string,
): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match?.[1] || !match[2]) return null;
  return { mimeType: match[1], data: match[2] };
}
// Gemini cannot compile the repeated union of nine bounded question schemas.
// Keep the generation grammar small. Zod still validates the full response.
export function geminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  function compact(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(compact);
    if (!value || typeof value !== "object") return value;
    const node = value as Record<string, unknown>;
    if (Array.isArray(node.anyOf) && node.anyOf.length === AI_FIELD_TYPES.length &&
        node.anyOf.every((item) => item.properties?.key && item.properties?.type)) {
      return {
        type: "object",
        properties: {
          key: { type: "string" }, type: { type: "string", enum: AI_FIELD_TYPES },
          label: { type: "string" }, placeholder: { type: "string" }, required: { type: "boolean" },
          options: { type: "array", items: { type: "object", properties: {
            label: { type: "string" }, value: { type: "string" }
          }, required: ["label","value"] } },
          min: { type: ["number","null"] }, max: { type: ["number","null"] },
          minLength: { type: ["integer","null"] }, maxLength: { type: ["integer","null"] },
          dependsOn: { type: ["string","null"] },
          dependsValue: { type: ["string","number","boolean","null"] }
        },
        required: ["key","type","label","required"]
      };
    }
    const omit = ["$schema","maxItems","minItems","pattern","minimum","maximum","default"];
    return Object.fromEntries(Object.entries(node).filter(([key,v]) =>
      !omit.includes(key) && !(["maxLength","minLength"].includes(key) && typeof v === "number")
    ).map(([key,v]) => [key,compact(v)]));
  }
  return compact(schema) as Record<string, unknown>;
}

export async function callProviderChat(input: {
  provider: AiProvider;
  prompt: string;
  imageDataUrl?: string;
  schema: Record<string, unknown>;
  schemaName: string;
  maxTokens?: number;
  deadline: number;
  timeoutMs: number;
  allowFallback?: boolean;
}): Promise<{
  provider: AiProvider;
  model: string;
  status: number;
  content: string | undefined;
  truncated: boolean;
  refused: boolean;
  hasError: boolean;
  finishReason: string | undefined;
  inputTokens: number | null;
  outputTokens: number | null;
  signal: AbortSignal;
}> {
  const maxTokens = input.maxTokens ?? 8192;
  let activeProvider: AiProvider = input.provider;
  let triedTransientRetry = false;
  let triedFallback = false;
  let totalInput = 0;
  let totalOutput = 0;
  let inputComplete = true;
  let outputComplete = true;

  for (;;) {
    const config = providerConfig(activeProvider);
    if (!config.key) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "The selected AI provider is not configured.",
      });
    }
    const remaining = input.deadline - Date.now();
    const signal = AbortSignal.timeout(Math.max(1, Math.min(input.timeoutMs, remaining)));
    let response: Response;
    try {
      const imageParts = input.imageDataUrl ? parseDataUrlImage(input.imageDataUrl) : null;
      const body =
        activeProvider === "openrouter"
          ? {
              model: config.model,
              max_tokens: maxTokens,
              // Nemotron enables reasoning by default; reserve this budget for structured JSON.
              ...(isNemotronModel(config.model) ? { reasoning: { enabled: false } } : {}),
              messages: [
                {
                  role: "user",
                  content: input.imageDataUrl
                    ? ([
                        { type: "text", text: input.prompt },
                        { type: "image_url", image_url: { url: input.imageDataUrl } },
                      ] satisfies ProviderContentPart[])
                    : input.prompt,
                },
              ],
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: input.schemaName,
                  strict: true,
                  schema: input.schema,
                },
              },
              provider: { require_parameters: true },
            }
          : {
              contents: [
                {
                  parts: imageParts
                    ? [{ text: input.prompt }, { inlineData: imageParts }]
                    : [{ text: input.prompt }],
                },
              ],
              generationConfig: {
                maxOutputTokens: config.model.includes("helium") ? Math.max(4096, maxTokens) : maxTokens,
                responseMimeType: "application/json",
                responseJsonSchema: geminiSchema(input.schema),
              },
            };
      response = await fetch(
        activeProvider === "openrouter"
          ? "https://openrouter.ai/api/v1/chat/completions"
          : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(activeProvider === "openrouter"
              ? { Authorization: `Bearer ${config.key}` }
              : { "x-goog-api-key": config.key }),
          },
          body: JSON.stringify(body),
          signal,
        },
      );
    } catch (networkError) {
      const isTimeout =
        signal.aborted ||
        (networkError instanceof Error &&
          (networkError.name === "TimeoutError" || networkError.name === "AbortError"));
      const fallback = !isTimeout && !triedFallback && input.allowFallback !== false
        ? backupProvider(activeProvider)
        : null;
      if (fallback && input.deadline - Date.now() > 500) {
        console.warn("AI provider network fallback", {
          fromProvider: activeProvider,
          toProvider: fallback,
        });
        activeProvider = fallback;
        triedFallback = true;
        continue;
      }
      throw networkError;
    }

    const status = response.status;
    if (
      (status === 502 || status === 503 || status === 504) &&
      !triedTransientRetry &&
      input.deadline - Date.now() > 1000
    ) {
      triedTransientRetry = true;
      const delayMs = 350 + Math.floor(Math.random() * 300);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    if ((status === 429 || status >= 500) && !triedFallback && input.allowFallback !== false) {
      const fallback = backupProvider(activeProvider);
      if (fallback && input.deadline - Date.now() > 500) {
        console.warn("AI provider status fallback", {
          fromProvider: activeProvider,
          toProvider: fallback,
          status,
        });
        activeProvider = fallback;
        triedFallback = true;
        continue;
      }
    }

    if (status === 429) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "The AI provider is busy or its quota is exhausted. Please try again later.",
      });
    }
    if (status === 401 || status === 403) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message:
          "The AI provider rejected the server API key or account access. Check the provider configuration.",
      });
    }
    if (!response.ok) {
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message:
          status >= 500
            ? "The AI provider is temporarily unavailable. Your draft is preserved; please retry shortly."
            : "The AI provider could not accept this request. Your draft is preserved.",
      });
    }

    const data: any = await response.json();
    const usedInput = data.usage?.prompt_tokens ?? data.usageMetadata?.promptTokenCount;
    const usedOutput = data.usage?.completion_tokens ?? data.usageMetadata?.candidatesTokenCount;
    if (typeof usedInput === "number" && Number.isFinite(usedInput) && usedInput >= 0) {
      totalInput += usedInput;
    } else {
      inputComplete = false;
    }
    if (typeof usedOutput === "number" && Number.isFinite(usedOutput) && usedOutput >= 0) {
      totalOutput += usedOutput;
    } else {
      outputComplete = false;
    }
    const truncated =
      data.choices?.[0]?.finish_reason === "length" ||
      data.candidates?.[0]?.finishReason === "MAX_TOKENS";
    const content =
      activeProvider === "openrouter"
        ? data.choices?.[0]?.message?.content
        : data.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("");
    const finishReason =
      activeProvider === "openrouter"
        ? data.choices?.[0]?.finish_reason
        : data.candidates?.[0]?.finishReason;
    const refused = activeProvider === "openrouter" && !!data.choices?.[0]?.message?.refusal;
    return {
      provider: activeProvider,
      model: config.model,
      status,
      content,
      truncated,
      refused,
      hasError: !!data.error,
      finishReason,
      inputTokens: inputComplete ? totalInput : null,
      outputTokens: outputComplete ? totalOutput : null,
      signal,
    };
  }
}
export function estimateCostMicros(
  provider: AiProvider,
  inputTokens: number | null,
  outputTokens: number | null,
): number | null {
  const prefix = provider === "gemini" ? "GEMINI" : "OPENROUTER";
  const inputRate = process.env[`${prefix}_INPUT_USD_PER_MILLION`];
  const outputRate = process.env[`${prefix}_OUTPUT_USD_PER_MILLION`];
  if (inputTokens === null || outputTokens === null || !inputRate || !outputRate) return null;
  const a = Number(inputRate),
    b = Number(outputRate);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) return null;
  const cost = Math.round(inputTokens * a + outputTokens * b);
  return Number.isSafeInteger(cost) && cost <= 2147483647 ? cost : null;
}
export function quotaLimit() {
  const n = Number(process.env.AI_DAILY_LIMIT || 20);
  return Number.isInteger(n) && n > 0 && n <= 10000 ? n : 20;
}
export function withoutAssets(design: FormDesign) {
  return {
    ...design,
    brand: { ...design.brand, logo: "", cover: "" },
    background: { ...design.background, image: "" },
    fieldOverrides: {},
  };
}
export function mergeDesign(
  base: FormDesign,
  changes: { path: string; value: string | number | boolean }[],
  locks: AiBrandLocks,
): FormDesign {
  const result = structuredClone(base) as unknown as Record<string, any>;
  for (const { path, value } of changes) {
    if (!Object.hasOwn(designContract, path)) {
      if (["brand.logo", "brand.cover", "background.image"].includes(path)) continue;
      throw new Error(`Unsupported design path: ${path}`);
    }
    if (
      (locks.companyName && path === "brand.name") ||
      (locks.logo &&
        (path === "brand.logoWidth" ||
          (path === "background.kind" && base.background.kind === "image"))) ||
      (locks.colors &&
        (path.startsWith("colors.") ||
          path.startsWith("background.") ||
          path === "buttons.hover")) ||
      (locks.fonts &&
        (path.startsWith("typography.") || path === "mobile.headingSize" || path === "buttons.fontSize"))
    )
      continue;
    const [section, key] = path.split(".");
    // These controls use numeric-looking string enums. Providers commonly
    // serialize them as numbers through the mixed-value designChanges schema.
    if (section && key) {
      result[section][key] =
        (path === "typography.weight" || path === "fields.optionColumns") && typeof value === "number"
          ? String(value)
          : value;
    }
  }
  return designSchema.parse(result);
}

function applyQuestionStyles(
  questions: AiProposal["questions"],
  design: FormDesign,
  styles: z.infer<typeof modelOutput>["questionStyles"],
  locks: AiBrandLocks,
) {
  const ids = new Map<string, string>();
  const colorEdits = new Map<string, Set<string>>();
  const knownKeys = new Set(questions.map(({ key }) => key));
  const fieldOverrides = { ...design.fieldOverrides };
  for (const { key, property, value } of styles) {
    if (!knownKeys.has(key))
      throw new Error("Question styles must reference a question key in this draft.");
    if (
      (locks.colors && ["background", "text", "label", "border"].includes(property)) ||
      (locks.fonts && property === "labelSize")
    )
      continue;
    const id = ids.get(key) ?? (z.uuid().safeParse(key).success ? key : randomUUID());
    ids.set(key, id);
    fieldOverrides[id] = fieldDesignSchema.parse({ ...fieldOverrides[id], [property]: value });
    const properties = colorEdits.get(id) ?? new Set<string>();
    properties.add(property);
    colorEdits.set(id, properties);
  }
  for (const [id, properties] of colorEdits) {
    const style = fieldOverrides[id]!;
    if (properties.has("background") || properties.has("text"))
      style.text = readableTextColor(
        style.text ?? design.colors.inputText,
        style.background ?? design.colors.input,
      );
    if (properties.has("label"))
      style.label = readableTextColor(style.label ?? design.colors.label, design.colors.card);
  }
  return {
    design: { ...design, fieldOverrides },
    questions: questions.map((question) => {
      const logic = question.validation.logic;
      return {
        ...question,
        key: ids.get(question.key) ?? question.key,
        validation: logic
          ? {
              ...question.validation,
              logic: { ...logic, fieldId: ids.get(logic.fieldId) ?? logic.fieldId },
            }
          : question.validation,
      };
    }),
  };
}
export async function generateFromProvider(input: {
  provider: AiProvider;
  prompt: string;
  mode: AiMode;
  direction?: "press" | "botanical" | "playbill" | "ledger";
  preferences: unknown;
  baseDesign: FormDesign;
  locks: AiBrandLocks;
  currentProposal?: AiProposal;
  sourceProposal: AiProposal;
  clarificationContext?: { request: string; question: string };
}): Promise<{
  proposal: AiProposal;
  inputTokens: number | null;
  outputTokens: number | null;
  provider?: AiProvider;
}> {
  const config = providerConfig(input.provider);
  if (!config.key)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "The selected AI provider is not configured.",
    });
  const current = input.currentProposal ?? input.sourceProposal;
  const existingQuestions = new Map(current.questions.map((q) => [q.key, q]));
  const canDesign = input.mode !== "questions";
  const canWrite = input.mode !== "design";
  const request = {
    instruction: [
      "Build or refine a ready-to-answer form within the chosen scope. Use the user's brief as requirements and the current draft as editable data. Return only JSON.",
      "Ask one concise clarification only if essential. Otherwise make reasonable assumptions, flag unsupported requirements, and summarize the actual changes.",
      ...(canWrite
        ? [
            "Write concise, audience-appropriate labels. Use the specific audience, purpose and vocabulary in the brief. Avoid filler, repetitive questions, and collecting unrelated data. Preserve keys, validation, option values and manual edits unless asked to change them. Use placeholders for helpful examples, never for essential instructions.",
            "Use short_text or long_text for free answers, single_select for one choice, multi_select for a group, and checkbox for a single boolean. Select choices have unique values. Ratings are 1–5. Use min/max for numbers or ratings and length bounds for text. Conditions require both dependsOn (another question key, preferably earlier) and dependsValue (an available option value or a matching primitive); otherwise set both to null.",
          ]
        : [
            "Keep the current title, description and questions. Return only design and review information.",
          ]),
      ...(canDesign
        ? [
            "Art-direct new forms and full redesigns for this audience. Imagine the real printed object behind the brief, such as a gallery poster, wedding invitation, field guide or lab record. Pick the closest recipe by composition and a palette by mood. Respect named directions. Tailor 2–5 details with designChanges, keeping the rest of the recipe intact.",
            "For new forms, use a concise title and one helpful sentence. Give copy.submit a specific action in the requested language. Set brand.eyebrow to a short contextual label only when it adds information. Leave it empty otherwise. Only use a real organization name provided by the user. Never invent a brand, date, price, promise or statistic.",
            "Use brand.motif sparingly when it belongs to the subject (orbit for astronomy or tech, botanical for nature, wave for audio or water, grid for architecture, arch for the arts). Choose none for plain or dense forms or if there is cover art. Keep long titles modest, option labels readable and tap targets at least 44px high.",
            "For targeted edits keep designRecipe and designPalette null. Preserve unrelated tokens, copy, brand identity and artwork. Use designAccent for an exact accent, and only change requested paths. For a question-only revision leave all styling unchanged.",
            "Use formFlow only when changing the respondent flow (single-page or one-question-at-a-time). Use questionStyles for deliberate emphasis on specific questions. Use supported design paths for styling, mobile spacing, progress, and copy. Images can be kept but cannot be generated or replaced.",
            "For translation use copy.* and states.* for interface and screen text. Preserve tokens like {value} and {max} exactly. Write titles and messages for the intended audience and form purpose.",
          ]
        : []),
      ...(input.mode === "both"
        ? [
            "Choose questionAction keep and return questions [] for appearance-only requests so the existing questions, title and description stay exact. Choose replace and return the complete question list for new forms, translations or question edits.",
          ]
        : []),
    ],
    request: input.prompt,
    ...(input.clarificationContext ? { clarificationContext: input.clarificationContext } : {}),
    mode: input.mode,
    preferences: input.preferences,
    ...(canDesign
      ? {
          baseDesign: withoutAssets(input.baseDesign),
          designContract,
          designGuide: AI_DESIGN_GUIDE,
          locks: input.locks,
          assets: {
            hasLogo: !!input.baseDesign.brand.logo,
            hasCover: !!input.baseDesign.brand.cover,
            hasBackgroundImage: !!input.baseDesign.background.image,
          },
          questionStyles:
            "Use a question key and one property per entry. Colors: background, text, label, border (six-digit hex). Size: radius 0–32, height 36–80, labelSize 11–24 (integers).",
        }
      : {}),
    requestPriority:
      "Explicit requirements take precedence over preferences. Cover each listed question, including conditional ones. For new forms infer a useful count from the brief when no count is given. For refinements keep the count unless the user asks to change it.",
    currentProposal: {
      title: current.title,
      description: current.description,
      isMultiPage: current.isMultiPage,
      questions: canWrite
        ? current.questions
        : current.questions.map(({ key, label, type }) => ({ key, label, type })),
    },
  };
  const timeout = Math.max(1000, Math.min(Number(process.env.AI_TIMEOUT_MS) || 60000, 120000));
  const deadline = Date.now() + Math.min(timeout * 2, 120000);
  let repair: { previousProposal: string; issues: unknown } | undefined;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let inputUsageComplete = true;
  let outputUsageComplete = true;
  let usedProvider: AiProvider = input.provider;
  for (let attempt = 0; attempt < 2; attempt++) {
    let signal: AbortSignal | undefined;
    let phase = "provider";
    let truncated = false;
    let status: number | undefined;
    let content: string | undefined;
    let activeModel = config.model;
    try {
      const requestPrompt = repair
        ? JSON.stringify({
            originalRequest: request,
            repair: {
              instruction:
                "Correct the previous proposal using these validation errors. Preserve the requested scope and branding locks. Return a complete corrected proposal.",
              ...repair,
            },
          })
        : JSON.stringify(request);
      const call = await callProviderChat({
        provider: usedProvider,
        prompt: requestPrompt,
        schema: outputSchemas[input.mode] as Record<string, unknown>,
        schemaName: "form_proposal",
        maxTokens: 8192,
        deadline,
        timeoutMs: timeout,
      });
      usedProvider = call.provider;
      activeModel = call.model;
      status = call.status;
      signal = call.signal;
      if (call.inputTokens !== null) inputTokens = (inputTokens || 0) + call.inputTokens;
      else inputUsageComplete = false;
      if (call.outputTokens !== null) outputTokens = (outputTokens || 0) + call.outputTokens;
      else outputUsageComplete = false;
      phase = "response";
      truncated = call.truncated;
      content = call.content;
      if (
        !content ||
        call.hasError ||
        (usedProvider === "openrouter" && (call.refused || call.finishReason !== "stop")) ||
        (usedProvider === "gemini" && call.finishReason !== "STOP")
      )
        throw new Error("provider returned no complete proposal");
      phase = "json";
      const decoded = sanitizeModelProposalJson(parseJsonLenient(content)) as Record<string, any>;
      phase = "structure";
      const out = modelOutput.parse(modelSchemas[input.mode].parse(decoded));
      const replaceQuestions = canWrite && out.questionAction === "replace" && !out.clarification;
      if (replaceQuestions && out.questions.length === 0)
        throw new Error("Return at least one question when generating or editing questions.");
      if (
        replaceQuestions &&
        out.questions.some((q) => (q.dependsOn === null) !== (q.dependsValue === null))
      )
        throw new Error("Conditional questions must include both dependsOn and dependsValue.");
      const questions = !replaceQuestions
        ? current.questions
        : out.questions.map((q) => {
            const original = existingQuestions.get(q.key);
            const pattern = original?.type === q.type ? original.validation.pattern : undefined;
            return {
              key: q.key,
              type: q.type,
              label: q.label,
              placeholder: q.placeholder,
              required: q.required,
              options: q.options,
              validation: {
                ...(pattern ? { pattern } : {}),
                ...(q.min === null ? {} : { min: q.min }),
                ...(q.max === null ? {} : { max: q.max }),
                ...(q.minLength === null ? {} : { minLength: q.minLength }),
                ...(q.maxLength === null ? {} : { maxLength: q.maxLength }),
                ...(q.dependsOn === null || q.dependsValue === null
                  ? {}
                  : { logic: { fieldId: q.dependsOn, value: q.dependsValue } }),
              },
            };
          });
      phase = "design";
      const recipe =
        !canDesign || out.clarification
          ? []
          : directionChanges(
              input.baseDesign,
              input.direction ?? out.designRecipe,
              input.direction ? null : out.designPalette,
              [{ title: replaceQuestions ? out.title.trim() || current.title : current.title, questions }],
              replaceQuestions && current.questions.length === 0,
            );
      let design = input.baseDesign;
      if (canDesign && !out.clarification) {
        const startingDesign = mergeDesign(input.baseDesign, recipe, input.locks);
        const changes = [
          ...(out.designAccent ? accentChanges(out.designAccent, startingDesign) : []),
          ...out.designChanges,
        ];
        design = ensureReadableAiColors(
          mergeDesign(startingDesign, changes, input.locks),
          [...recipe, ...changes],
          input.locks,
        );
      }
      phase = "proposal";
      const styled =
        canDesign && !out.clarification && out.questionStyles.length
          ? applyQuestionStyles(questions, design, out.questionStyles, input.locks)
          : { questions, design };
      const proposal = aiProposalSchema.parse({
        title: replaceQuestions ? out.title.trim() || current.title : current.title,
        description:
          replaceQuestions && Object.hasOwn(decoded, "description")
            ? out.description
            : current.description,
        ...styled,
        isMultiPage:
          canDesign && !out.clarification && out.formFlow
            ? out.formFlow === "one-question-at-a-time"
            : current.isMultiPage,
        summary: out.summary,
        assumptions: out.assumptions,
        unsupportedRequests: out.unsupportedRequests,
        clarification: out.clarification,
      });
      return {
        proposal,
        inputTokens: inputUsageComplete ? inputTokens : null,
        outputTokens: outputUsageComplete ? outputTokens : null,
        provider: usedProvider,
      };
    } catch (error) {
      if (error instanceof TRPCError) {
        console.warn("AI provider request failed", {
          provider: usedProvider,
          model: activeModel,
          status,
          code: error.code,
        });
        throw error;
      }
      if (
        attempt === 0 &&
        (truncated || (content && ["json", "structure", "design", "proposal"].includes(phase))) &&
        Date.now() < deadline &&
        !signal?.aborted
      ) {
        repair = {
          previousProposal: truncated ? "" : (content ?? "").slice(0, 24000),
          issues:
            error instanceof z.ZodError
              ? error.issues
                  .slice(0, 12)
                  .map((issue) => ({ path: issue.path, message: issue.message }))
              : [
                  {
                    message: truncated
                      ? "The output was truncated. Regenerate compact JSON. Keep all requested questions and use short copy, null for unused values, and only essential style changes."
                      : phase === "json"
                        ? "Return valid JSON matching the requested schema."
                        : error instanceof Error
                          ? error.message
                          : "Return valid JSON matching the requested schema.",
                  },
                ],
        };
        continue;
      }
      // Structural diagnostics only: never log prompts, generated content, assets, or credentials.
      console.warn("AI generation failed", {
        provider: usedProvider,
        model: activeModel,
        phase,
        status,
        issuePaths:
          error instanceof z.ZodError ? error.issues.map((issue) => issue.path) : undefined,
      });
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message:
          signal?.aborted || (error instanceof Error && error.name === "TimeoutError")
            ? "AI generation timed out. Please try again."
            : phase === "response"
              ? "The AI provider returned an incomplete response. Your draft is preserved; try fewer questions or retry shortly."
              : "The AI could not produce a valid form after a repair attempt. Your draft is preserved; try a more specific prompt.",
      });
    }
  }
  throw new TRPCError({ code: "BAD_GATEWAY", message: "Unable to generate a valid form." });
}
