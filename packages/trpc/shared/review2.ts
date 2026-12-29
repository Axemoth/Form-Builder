import { z } from "zod";
import { AI_FIELD_TYPES, AI_PROMPT_LIMIT, aiProposalSchema } from "./ai";
import { designSchema } from "./design";

export const suiteEdgeSchema = z
  .object({
    fromKey: z.string().trim().min(1).max(80),
    toKey: z.string().trim().min(1).max(80),
    label: z.string().trim().min(1).max(160),
    handoffFields: z.array(z.string().trim().min(1).max(100)).max(8).default([]),
    autoRedirect: z.boolean().default(true),
  })
  .strict();

export const suiteStageProposalSchema = z
  .object({
    stageKey: z.string().trim().min(1).max(80),
    role: z.string().trim().min(1).max(120),
    title: z.string().trim().min(1).max(255),
    description: z.string().max(5000).default(""),
    isMultiPage: z.boolean().default(false),
    questions: aiProposalSchema.shape.questions.min(1).max(25),
    successMessage: z.string().max(500).default("Thanks! Your response has been recorded."),
  })
  .strict();

export const aiSuiteProposalSchema = z
  .object({
    suiteName: z.string().trim().min(1).max(255),
    description: z.string().max(3000).default(""),
    summary: z.string().max(1200).default(""),
    design: designSchema,
    stages: z.array(suiteStageProposalSchema).min(2).max(5),
    edges: z.array(suiteEdgeSchema).max(12).default([]),
    assumptions: z.array(z.string().max(500)).max(15).default([]),
  })
  .strict()
  .superRefine((suite, ctx) => {
    const keys = new Set<string>();
    for (const stage of suite.stages) {
      if (keys.has(stage.stageKey)) {
        ctx.addIssue({ code: "custom", message: `Duplicate stageKey: ${stage.stageKey}` });
      }
      keys.add(stage.stageKey);
    }
    for (const edge of suite.edges) {
      if (!keys.has(edge.fromKey) || !keys.has(edge.toKey) || edge.fromKey === edge.toKey) {
        ctx.addIssue({
          code: "custom",
          message: `Invalid workflow edge: ${edge.fromKey} -> ${edge.toKey}`,
        });
      }
    }
  });

export const aiSuiteGenerateInputSchema = z
  .object({
    prompt: z.string().trim().min(1).max(AI_PROMPT_LIMIT),
    stageCount: z.number().int().min(2).max(5).default(3),
    formNames: z.array(z.string().trim().max(255)).max(5).optional(),
    baseDesign: designSchema.optional(),
    audience: z.string().max(200).optional(),
    tone: z.string().max(80).optional(),
    language: z.string().max(80).optional(),
    provider: z.enum(["openrouter", "gemini"]).optional(),
  })
  .strict()
  .refine((input) => !input.formNames || input.formNames.length === input.stageCount, {
    message: "Include one name per form. Leave a name blank to let AI choose it.",
    path: ["formNames"],
  });

export const aiSuiteSaveInputSchema = z
  .object({
    requestId: z.string().uuid(),
    suite: aiSuiteProposalSchema,
    enableInterviewMode: z.boolean().default(false),
  })
  .strict();

export const sourceCitationSchema = z
  .object({
    questionKey: z.string().min(1).max(100),
    sourceQuote: z.string().max(400),
    sourceLocation: z.string().max(120).default(""),
    confidence: z.enum(["high", "medium", "low"]).default("high"),
  })
  .strict();

export const sourceCompileInputSchema = z
  .object({
    sourceType: z.enum(["text", "markdown", "csv", "json", "image"]),
    sourceName: z.string().max(200).default("Untitled source"),
    content: z.string().max(40_000).optional(),
    imageDataUrl: z
      .string()
      .max(2_500_000)
      .refine(
        (v) => /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v),
        "Upload a PNG, JPEG, WebP, or GIF image under 1.8 MB.",
      )
      .optional(),
    instructions: z.string().max(2000).default(""),
    questionCount: z.number().int().min(1).max(30).optional(),
    baseDesign: designSchema.optional(),
    provider: z.enum(["openrouter", "gemini"]).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.sourceType === "image" && !v.imageDataUrl) {
      ctx.addIssue({ code: "custom", message: "An image is required for image compilation." });
    }
    if (v.sourceType !== "image" && !(v.content || "").trim()) {
      ctx.addIssue({ code: "custom", message: "Paste or upload source text before compiling." });
    }
  });

export const sourceCompileOutputSchema = z
  .object({
    proposal: aiProposalSchema,
    citations: z.array(sourceCitationSchema).max(40),
    extractedSummary: z.string().max(1000).default(""),
  })
  .strict();

export const simulationPersonaSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    archetype: z.enum(["happy_path", "mobile_impatient", "edge_case", "branch_explorer", "adversarial"]),
    summary: z.string(),
    device: z.enum(["mobile", "desktop"]),
    answers: z.record(z.string(), z.unknown()),
    visibleCount: z.number().int(),
    hiddenCount: z.number().int(),
    estimatedSeconds: z.number().int(),
    dropoffRisk: z.enum(["low", "medium", "high"]),
    frictionNotes: z.array(z.string()),
    validationErrors: z.array(z.string()),
    wouldSubmit: z.boolean(),
  })
  .strict();

export const simulationInputSchema = z
  .object({
    title: z.string().max(255).default("Untitled form"),
    description: z.string().max(5000).default(""),
    fields: z.array(
      z.object({
        id: z.string().min(1).max(120),
        type: z.enum(AI_FIELD_TYPES),
        label: z.string().max(500),
        placeholder: z.string().max(500).optional(),
        required: z.boolean(),
        order: z.number().int().optional(),
        options: z
          .array(z.object({ label: z.string().max(200), value: z.string().max(200) }))
          .optional(),
        validations: z
          .object({
            min: z.number().finite().optional(),
            max: z.number().finite().optional(),
            minLength: z.number().int().optional(),
            maxLength: z.number().int().optional(),
            pattern: z.string().max(500).optional(),
            logic: z
              .object({
                fieldId: z.string().max(120),
                value: z.union([z.string(), z.number(), z.boolean()]),
              })
              .optional(),
          })
          .optional()
          .nullable(),
      }),
    ),
    useAiCritique: z.boolean().default(false),
    provider: z.enum(["openrouter", "gemini"]).optional(),
  })
  .strict();

export const simulationResultSchema = z
  .object({
    personas: z.array(simulationPersonaSchema).min(5).max(25),
    predictedCompletionRate: z.number().min(0).max(100),
    avgEstimatedSeconds: z.number().int().min(0),
    distribution: z.array(
      z.object({
        fieldId: z.string(),
        label: z.string(),
        type: z.string(),
        coveragePct: z.number().min(0).max(100),
        samples: z.array(z.object({ value: z.string(), count: z.number().int() })),
      }),
    ),
    aiCritique: z
      .object({
        headline: z.string(),
        topRisks: z.array(z.string()).max(6),
        quickWins: z.array(z.string()).max(6),
      })
      .nullable(),
  })
  .strict();

export const interviewMessageSchema = z
  .object({
    role: z.enum(["assistant", "user"]),
    content: z.string().max(4000),
  })
  .strict();

export const interviewTurnInputSchema = z
  .object({
    slug: z.string().min(1).max(255),
    password: z.string().max(255).optional(),
    history: z.array(interviewMessageSchema).max(30).default([]),
    userMessage: z.string().trim().min(1).max(2000),
    currentAnswers: z.record(z.string(), z.unknown()).default({}),
    respondentEmail: z.string().max(255).optional(),
  })
  .strict();

export const interviewTurnOutputSchema = z
  .object({
    assistantMessage: z.string().max(2000),
    extractedAnswers: z.record(z.string(), z.unknown()),
    extractedEmail: z.string().max(255).nullable().default(null),
    missingRequiredFieldIds: z.array(z.string()),
    readyToConfirm: z.boolean(),
    usedFallback: z.boolean().default(false),
    note: z.string().max(500).nullable().default(null),
  })
  .strict();

export type SuiteEdge = z.infer<typeof suiteEdgeSchema>;
export type SuiteStageProposal = z.infer<typeof suiteStageProposalSchema>;
export type AiSuiteProposal = z.infer<typeof aiSuiteProposalSchema>;
export type SourceCitation = z.infer<typeof sourceCitationSchema>;
export type SourceCompileOutput = z.infer<typeof sourceCompileOutputSchema>;
export type SimulationPersona = z.infer<typeof simulationPersonaSchema>;
export type SimulationResult = z.infer<typeof simulationResultSchema>;
export type InterviewMessage = z.infer<typeof interviewMessageSchema>;
export type InterviewTurnOutput = z.infer<typeof interviewTurnOutputSchema>;
