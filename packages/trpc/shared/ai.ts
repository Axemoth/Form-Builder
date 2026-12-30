import { z } from "zod";
import { designSchema } from "./design";

export const AI_FIELD_TYPES = [
  "short_text",
  "long_text",
  "email",
  "number",
  "single_select",
  "multi_select",
  "checkbox",
  "rating",
  "date",
] as const;
export const aiModeSchema = z.enum(["questions", "design", "both"]);
export const AI_PROMPT_LIMIT = 6000;
export const aiClarificationContextSchema = z
  .object({
    request: z.string().trim().min(1).max(AI_PROMPT_LIMIT),
    question: z.string().trim().min(1).max(500),
  })
  .strict();
export const aiPreferencesSchema = z
  .object({
    language: z.string().max(80).optional(),
    tone: z.string().max(80).optional(),
    audience: z.string().max(200).optional(),
    questionCount: z.number().int().min(1).max(40).optional(),
  })
  .strict();
export const aiBrandLocksSchema = z
  .object({ logo: z.boolean(), companyName: z.boolean(), colors: z.boolean(), fonts: z.boolean() })
  .strict();
const validationSchema = z
  .object({
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    minLength: z.number().int().min(0).max(10000).optional(),
    maxLength: z.number().int().min(1).max(10000).optional(),
    pattern: z
      .string()
      .max(500)
      .refine((v) => {
        try {
          new RegExp(v);
          return !/\([^)]*[*+?][^)]*\)[*+?{]/.test(v) && !/[*+?]{2,}/.test(v);
        } catch {
          return false;
        }
      })
      .optional(),
    logic: z
      .object({
        fieldId: z.string().min(1).max(100),
        value: z.union([z.string().max(500), z.number().finite(), z.boolean()]),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      (v.min !== undefined && v.max !== undefined && v.min > v.max) ||
      (v.minLength !== undefined && v.maxLength !== undefined && v.minLength > v.maxLength)
    )
      ctx.addIssue({ code: "custom", message: "Invalid validation bounds" });
  });

// Compiler citations belong to the editor. Keep them out of model requests,
// leaving every other field for the proposal schema's normal strict checks.
export function projectAiValidation(value: unknown): z.infer<typeof validationSchema> {
  if (value == null) return {};
  const rules = value as z.infer<typeof validationSchema> & { sourceCitation?: unknown };
  if (!Object.hasOwn(rules, "sourceCitation")) return rules;
  const { sourceCitation: _citation, ...validation } = rules;
  return validation;
}

export const aiQuestionSchema = z
  .object({
    key: z.string().min(1).max(100),
    type: z.enum(AI_FIELD_TYPES),
    label: z.string().trim().min(1).max(500),
    placeholder: z.string().max(500),
    required: z.boolean(),
    options: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(200),
            value: z.string().trim().min(1).max(200),
          })
          .strict(),
      )
      .max(50),
    validation: validationSchema,
  })
  .strict();
export const aiProposalSchema = z
  .object({
    title: z.string().trim().min(1).max(255),
    description: z.string().max(5000),
    questions: z.array(aiQuestionSchema).max(40),
    design: designSchema,
    isMultiPage: z.boolean().optional(),
    summary: z.string().max(1000),
    assumptions: z.array(z.string().max(500)).max(20),
    unsupportedRequests: z.array(z.string().max(500)).max(20),
    clarification: z.string().max(500).nullable(),
  })
  .strict()
  .superRefine((p, ctx) => {
    const keys = new Set<string>();
    for (const q of p.questions) {
      if (keys.has(q.key)) ctx.addIssue({ code: "custom", message: "Duplicate question key" });
      keys.add(q.key);
      const choice = q.type === "single_select" || q.type === "multi_select";
      if ((choice && q.options.length < 1) || (!choice && q.options.length > 0))
        ctx.addIssue({ code: "custom", message: "Invalid options for question type" });
      if (new Set(q.options.map((o) => o.value)).size !== q.options.length)
        ctx.addIssue({ code: "custom", message: "Duplicate option value" });
      if (
        (q.validation.min !== undefined || q.validation.max !== undefined) &&
        q.type !== "number" &&
        q.type !== "rating"
      )
        ctx.addIssue({
          code: "custom",
          message: "Numeric bounds require a number or rating field",
        });
      if (
        q.type === "rating" &&
        ((q.validation.min !== undefined && q.validation.min < 1) ||
          (q.validation.max !== undefined && q.validation.max > 5))
      )
        ctx.addIssue({ code: "custom", message: "Rating bounds must be between 1 and 5" });
      if (
        (q.validation.minLength !== undefined || q.validation.maxLength !== undefined) &&
        !["short_text", "long_text", "email"].includes(q.type)
      )
        ctx.addIssue({ code: "custom", message: "Length bounds require a text field" });
    }
    for (const q of p.questions) {
      const logic = q.validation.logic;
      const parent = logic && p.questions.find((x) => x.key === logic.fieldId);
      if (
        logic &&
        parent &&
        (parent.type === "single_select" || parent.type === "multi_select") &&
        !parent.options.some((o) => o.value === logic.value)
      )
        ctx.addIssue({ code: "custom", message: "Conditional value must be an available option" });
      if (
        logic &&
        parent &&
        ["number", "rating"].includes(parent.type) &&
        typeof logic.value !== "number"
      )
        ctx.addIssue({ code: "custom", message: "Numeric conditions require a numeric value" });
      if (
        logic &&
        parent &&
        ["short_text", "long_text", "email", "date"].includes(parent.type) &&
        typeof logic.value !== "string"
      )
        ctx.addIssue({ code: "custom", message: "Text conditions require a text value" });
      if (logic && parent?.type === "checkbox" && typeof logic.value !== "boolean")
        ctx.addIssue({ code: "custom", message: "Checkbox condition must be true or false" });
    }
    for (const q of p.questions) {
      const seen = new Set([q.key]);
      let ref = q.validation.logic?.fieldId;
      while (ref) {
        if (!keys.has(ref) || seen.has(ref)) {
          ctx.addIssue({ code: "custom", message: "Invalid conditional reference or cycle" });
          break;
        }
        seen.add(ref);
        ref = p.questions.find((x) => x.key === ref)?.validation.logic?.fieldId;
      }
    }
  });
export type AiProposal = z.infer<typeof aiProposalSchema>;
export type AiQuestion = z.infer<typeof aiQuestionSchema>;
export type AiMode = z.infer<typeof aiModeSchema>;
export type AiPreferences = z.infer<typeof aiPreferencesSchema>;
export type AiBrandLocks = z.infer<typeof aiBrandLocksSchema>;
