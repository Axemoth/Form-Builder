import { needsReviewerAccess, protectSuite } from "../shared/suite-policy";
import { aiSuiteGenerateInputSchema } from "../shared/review2";
import { geminiSchema } from "./services/ai";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DESIGN } from "../shared/design";
import {
  analyzeFormQuality,
  analyzeLogicGraph,
  traceVisiblePath,
  type QualityField,
} from "../shared/form-quality";
import {
  generateFromProvider,
  sanitizeModelProposalJson,
  stripJsonFences,
} from "./services/ai";
import {
  compileSourceToForm,
  generateSuiteFromProvider,
  runInterviewTurn,
  simulateFormResponses,
  type SimField,
} from "./services/ai-review2";

function restoreEnv(keys: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(keys)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

test("deterministic JSON sanitizer trims fences, normalizes null arrays, dedupes option values, and strips empty options on non-choice fields", () => {
  assert.equal(stripJsonFences('Sure! Here is JSON:\n```json\n{"a":1}\n```'), '{"a":1}');
  const cleaned = sanitizeModelProposalJson({
    title: null,
    description: null,
    assumptions: null,
    questions: [
      {
        key: " role ",
        type: "single_select",
        label: " Role ",
        placeholder: null,
        required: true,
        options: [
          { label: "Dev", value: "eng" },
          { label: "Senior Dev", value: "eng" },
          { label: "Design Lead", value: "" },
        ],
      },
      {
        key: "notes",
        type: "short_text",
        label: "Notes",
        options: [],
      },
      {
        key: "agree",
        type: "checkbox",
        label: "Agree",
        options: null,
      },
    ],
  }) as {
    title: string;
    assumptions: unknown[];
    questions: Array<{ key: string; options: Array<{ label: string; value: string }> }>;
  };

  assert.equal(cleaned.title, "");
  assert.deepEqual(cleaned.assumptions, []);
  assert.equal(cleaned.questions[0]!.key, "role");
  assert.deepEqual(
    cleaned.questions[0]!.options.map((o) => o.value),
    ["eng", "eng-2", "design_lead"],
  );
  assert.deepEqual(cleaned.questions[1]!.options, []);
  assert.deepEqual(cleaned.questions[2]!.options, []);
});

test("provider fallback retries once on backup provider after 429", async () => {
  const originalFetch = globalThis.fetch;
  const saved = {
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  process.env.OPENROUTER_API_KEY = "or-test";
  process.env.GEMINI_API_KEY = "gm-test";
  const calledUrls: string[] = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    calledUrls.push(u);
    if (u.includes("openrouter.ai")) {
      return new Response("rate limited", { status: 429 });
    }
    return Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              {
                text: JSON.stringify({
                  title: "Fallback Form",
                  description: "Served by backup",
                  questions: [{ key: "q1", type: "short_text", label: "Your name", required: true }],
                  summary: "Done",
                  assumptions: [],
                  unsupportedRequests: [],
                  clarification: null,
                }),
              },
            ],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 15, candidatesTokenCount: 25 },
    });
  };
  try {
    const result = await generateFromProvider({
      provider: "openrouter",
      prompt: "Create a quick signup form",
      mode: "questions",
      preferences: {},
      baseDesign: structuredClone(DEFAULT_DESIGN),
      locks: { logo: true, companyName: true, colors: true, fonts: true },
      sourceProposal: {
        title: "Old",
        description: "",
        questions: [],
        design: structuredClone(DEFAULT_DESIGN),
        summary: "",
        assumptions: [],
        unsupportedRequests: [],
        clarification: null,
      },
    });
    assert.equal(calledUrls.length, 2);
    assert.ok(calledUrls[0]!.includes("openrouter.ai"));
    assert.ok(calledUrls[1]!.includes("generativelanguage.googleapis.com"));
    assert.equal(result.proposal.title, "Fallback Form");
    assert.equal(result.provider, "gemini");
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(saved);
  }
});

test("analyzeFormQuality catches bias, PII without consent, WCAG contrast failures, circular logic, unreachable values, and grades clean forms A", () => {
  const lowContrast = structuredClone(DEFAULT_DESIGN);
  lowContrast.colors.page = "#ffffff";
  lowContrast.colors.text = "#e5e5e5";

  const messyFields: QualityField[] = [
    { id: "email", type: "email", label: "Work email", required: true, order: 0 },
    {
      id: "bias",
      type: "rating",
      label: "How amazing was our service today?",
      required: true,
      order: 1,
    },
    { id: "cycA", type: "short_text", label: "Loop A", required: false, order: 2, validations: { logic: { fieldId: "cycB", value: "x" } } },
    { id: "cycB", type: "short_text", label: "Loop B", required: false, order: 3, validations: { logic: { fieldId: "cycA", value: "y" } } },
    {
      id: "choice",
      type: "single_select",
      label: "Plan",
      required: true,
      order: 4,
      options: [
        { label: "Free", value: "free" },
        { label: "Pro", value: "pro" },
      ],
    },
    {
      id: "ghost",
      type: "short_text",
      label: "Enterprise seat count",
      required: false,
      order: 5,
      validations: { logic: { fieldId: "choice", value: "enterprise" } },
    },
  ];

  const badReport = analyzeFormQuality({
    title: "Customer check-in",
    description: "",
    fields: messyFields,
    themeConfig: lowContrast,
  });
  assert.ok(badReport.issues.some((i) => i.id.startsWith("bias-")));
  assert.ok(badReport.issues.some((i) => i.id === "pii-without-consent"));
  assert.ok(badReport.issues.some((i) => i.id.startsWith("contrast-")));
  assert.ok(badReport.issues.some((i) => i.id.startsWith("logic-cycle-")));
  assert.ok(badReport.issues.some((i) => i.id === "logic-unreachable-ghost"));
  assert.ok(badReport.score < 80, `Expected degraded score < 80, got ${badReport.score}`);

  const cleanFields: QualityField[] = [
    { id: "name", type: "short_text", label: "Full name", placeholder: "Alex Rivera", required: true, order: 0 },
    { id: "email", type: "email", label: "Email address", placeholder: "alex@example.com", required: true, order: 1 },
    { id: "rating", type: "rating", label: "Overall satisfaction", required: true, order: 2 },
    {
      id: "consent",
      type: "checkbox",
      label: "I agree to the privacy policy and data use terms",
      required: true,
      order: 3,
    },
  ];
  const goodReport = analyzeFormQuality({
    title: "Post-event feedback",
    description: "Takes under 1 minute. Your feedback helps us improve future workshops.",
    fields: cleanFields,
    themeConfig: structuredClone(DEFAULT_DESIGN),
  });
  assert.equal(goodReport.grade, "A");
  assert.ok(goodReport.score >= 90);
});

test("analyzeLogicGraph and traceVisiblePath resolve conditional chains and cycles accurately", () => {
  const fields: QualityField[] = [
    {
      id: "plan",
      type: "single_select",
      label: "Plan",
      required: true,
      order: 0,
      options: [
        { label: "Free", value: "free" },
        { label: "Team", value: "team" },
      ],
    },
    {
      id: "seats",
      type: "number",
      label: "Team seats",
      required: true,
      order: 1,
      validations: { logic: { fieldId: "plan", value: "team" } },
    },
    {
      id: "missing_ref",
      type: "short_text",
      label: "Broken field",
      required: false,
      order: 2,
      validations: { logic: { fieldId: "deleted_field", value: "yes" } },
    },
  ];
  const graph = analyzeLogicGraph(fields);
  assert.deepEqual(graph.missingTargetIds, ["missing_ref"]);
  assert.equal(graph.maxDepth, 1);
  assert.equal(graph.edges.length, 2);

  const hiddenPath = traceVisiblePath(fields, { plan: "free" });
  assert.deepEqual(hiddenPath.visibleIds, ["plan"]);
  assert.deepEqual(hiddenPath.hiddenIds, ["seats", "missing_ref"]);

  const revealedPath = traceVisiblePath(fields, { plan: "team" });
  assert.deepEqual(revealedPath.visibleIds, ["plan", "seats"]);
  assert.equal(revealedPath.triggeredEdges.length, 1);
});

test("simulateFormResponses executes 5 deterministic personas covering branches, validation friction, and completion rate", async () => {
  const fields: SimField[] = [
    { id: "name", type: "short_text", label: "Full name", required: true, order: 0 },
    { id: "email", type: "email", label: "Work email", required: true, order: 1 },
    {
      id: "role",
      type: "single_select",
      label: "Role",
      required: true,
      order: 2,
      options: [
        { label: "Engineer", value: "eng" },
        { label: "Manager", value: "mgr" },
      ],
    },
    {
      id: "team_size",
      type: "number",
      label: "Team size",
      required: false,
      order: 3,
      validations: { min: 1, max: 500, logic: { fieldId: "role", value: "mgr" } },
    },
    { id: "notes", type: "long_text", label: "Additional details", required: false, order: 4 },
  ];

  const sim = await simulateFormResponses({
    title: "Beta Signup",
    fields,
    useAiCritique: false,
  });

  assert.equal(sim.personas.length, 5);
  assert.equal(sim.aiCritique, null);
  assert.ok(sim.predictedCompletionRate > 0 && sim.predictedCompletionRate <= 100);
  assert.ok(sim.avgEstimatedSeconds > 0);
  assert.equal(sim.distribution.length, fields.length);

  const branchPersona = sim.personas.find((p) => p.archetype === "branch_explorer")!;
  assert.equal(branchPersona.answers.role, "mgr");
  assert.ok(branchPersona.answers.team_size !== undefined);

  const adversarial = sim.personas.find((p) => p.archetype === "adversarial")!;
  assert.equal(adversarial.wouldSubmit, false);
  assert.ok(adversarial.validationErrors.length >= 2);
});

test("suite plans accept blank titles but require one slot per form when names are supplied", () => {
  const input = { prompt: "Student workshop", stageCount: 2 };
  assert.equal(aiSuiteGenerateInputSchema.safeParse(input).success, true);
  assert.equal(aiSuiteGenerateInputSchema.safeParse({ ...input, formNames: ["Registration"] }).success, false);
  assert.deepEqual(
    aiSuiteGenerateInputSchema.parse({ ...input, formNames: [" Registration ", ""] }).formNames,
    ["Registration", ""],
  );
});

test("suite generation respects planned titles, creates fallback edges and rejects a wrong form count", async () => {
  const originalFetch = globalThis.fetch;
  const saved = { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY };
  process.env.OPENROUTER_API_KEY = "test";
  let callCount = 0;
  globalThis.fetch = async () => {
    callCount++;
    return Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({
              suiteName: "Hackathon Flow",
              description: "End-to-end event lifecycle",
              summary: "3 connected forms",
              designRecipe: "technical",
              designPalette: "midnight",
              designAccent: "#22d3ee",
              stages: [
                {
                  stageKey: "register",
                  role: "Registration",
                  title: "Register",
                  questions: [{ key: "email", type: "email", label: "Email", required: true }],
                },
                {
                  stageKey: "checkin",
                  role: "Check-in",
                  title: "Check In",
                  questions: [{ key: "team", type: "short_text", label: "Team name", required: true }],
                },
                {
                  stageKey: "feedback",
                  role: "Feedback",
                  title: "Post-event Feedback",
                  questions: [{ key: "score", type: "rating", label: "Overall rating", required: true }],
                },
              ],
              edges: [],
            }),
          },
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 200 },
    });
  };
  try {
    const res = await generateSuiteFromProvider({
      provider: "openrouter",
      prompt: "Create a 3-stage hackathon workflow",
      stageCount: 3,
      formNames: ["Team sign-up", "", "Rate your experience"],
    });
    assert.equal(callCount, 1);
    assert.equal(res.suite.stages.length, 3);
    assert.deepEqual(res.suite.stages.map((stage) => stage.title), [
      "Team sign-up", "Check In", "Rate your experience",
    ]);
    assert.equal(res.suite.edges.length, 2);
    assert.equal(res.suite.edges[0]!.fromKey, "register");
    assert.equal(res.suite.edges[0]!.toKey, "checkin");
    assert.equal(res.suite.edges[1]!.fromKey, "checkin");
    assert.equal(res.suite.edges[1]!.toKey, "feedback");
    assert.equal(res.suite.design.colors.primary, "#22d3ee");
    assert.equal(res.suite.design.typography.headingFont, "mono");

    // The provider keeps returning three forms, even after the repair request.
    await assert.rejects(
      generateSuiteFromProvider({ provider: "openrouter", prompt: "Two forms", stageCount: 2 }),
      /could not produce a valid form suite/i,
    );
    assert.equal(callCount, 3);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(saved);
  }
});

test("compileSourceToForm handles text and multimodal image payloads for OpenRouter and Gemini with citations", async () => {
  const originalFetch = globalThis.fetch;
  const saved = {
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  process.env.OPENROUTER_API_KEY = "or-test";
  process.env.GEMINI_API_KEY = "gm-test";
  const fakeImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const bodies: Array<{ url: string; body: any }> = [];

  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body));
    bodies.push({ url: String(url), body });
    const payload = JSON.stringify({
      title: "Intake Sheet",
      description: "Compiled from source",
      extractedSummary: "2 questions extracted",
      designRecipe: "minimal",
      designPalette: "cobalt",
      questions: [
        { key: "full_name", type: "short_text", label: "Full name", required: true },
        { key: "contact_email", type: "email", label: "Email", required: true },
      ],
      citations: [
        { questionKey: "full_name", sourceQuote: "Name: ________", sourceLocation: "Line 1", confidence: "high" },
        { questionKey: "orphan_key", sourceQuote: "ignore me", sourceLocation: "Line 9", confidence: "low" },
      ],
    });
    if (String(url).includes("openrouter.ai")) {
      return Response.json({
        choices: [{ finish_reason: "stop", message: { content: payload } }],
      });
    }
    return Response.json({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: payload }] } }],
    });
  };
  try {
    const textResult = await compileSourceToForm({
      provider: "openrouter",
      sourceType: "text",
      sourceName: "intake.txt",
      content: "Name: ________\nEmail: ________",
      instructions: "",
    });
    assert.equal(typeof bodies[0]!.body.messages[0].content, "string");
    assert.equal(textResult.output.citations.length, 1);
    assert.equal(textResult.output.citations[0]!.questionKey, "full_name");

    await compileSourceToForm({
      provider: "openrouter",
      sourceType: "image",
      sourceName: "sheet.png",
      imageDataUrl: fakeImage,
      instructions: "Extract fields",
    });
    assert.ok(Array.isArray(bodies[1]!.body.messages[0].content));
    assert.equal(bodies[1]!.body.messages[0].content[1].type, "image_url");
    assert.equal(bodies[1]!.body.messages[0].content[1].image_url.url, fakeImage);

    await compileSourceToForm({
      provider: "gemini",
      sourceType: "image",
      sourceName: "sheet.png",
      imageDataUrl: fakeImage,
      instructions: "Extract fields",
    });
    assert.equal(bodies[2]!.body.contents[0].parts[1].inlineData.mimeType, "image/png");
    assert.ok(bodies[2]!.body.contents[0].parts[1].inlineData.data.length > 0);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(saved);
  }
});

test("runInterviewTurn extracts answers via LLM and falls back deterministically when no key or 429 occurs", async () => {
  const originalFetch = globalThis.fetch;
  const saved = {
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  const fields: SimField[] = [
    { id: "email", type: "email", label: "Work email", required: true, order: 0 },
    {
      id: "plan",
      type: "single_select",
      label: "Plan",
      required: true,
      order: 1,
      options: [
        { label: "Starter", value: "starter" },
        { label: "Enterprise", value: "enterprise" },
      ],
    },
    { id: "rating", type: "rating", label: "Interest level", required: true, order: 2 },
    {
      id: "seats",
      type: "number",
      label: "Seat count",
      required: true,
      order: 3,
      validations: { min: 1, logic: { fieldId: "plan", value: "enterprise" } },
    },
  ];

  try {
    // 1. No API key configured -> deterministic rule-based extraction.
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const offline = await runInterviewTurn({
      title: "Sales Demo",
      fields,
      history: [],
      userMessage: "I'm sam@acme.io, interested in Enterprise, rating 5/5",
      currentAnswers: {},
    });
    assert.equal(offline.usedFallback, true);
    assert.equal(offline.extractedAnswers.email, "sam@acme.io");
    assert.equal(offline.extractedAnswers.plan, "enterprise");
    assert.equal(offline.extractedAnswers.rating, 5);
    // Conditional required field `seats` revealed because plan === "enterprise"
    assert.deepEqual(offline.missingRequiredFieldIds, ["seats"]);
    assert.equal(offline.readyToConfirm, false);

    // 2. LLM happy path via mocked OpenRouter.
    process.env.OPENROUTER_API_KEY = "or-test";
    globalThis.fetch = async () =>
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                assistantMessage: "Awesome, got your team size! Everything is ready to submit.",
                extracted: [
                  { fieldId: "seats", value: 25 },
                  { fieldId: "unknown_field", value: "ignored" },
                ],
                extractedEmail: null,
              }),
            },
          },
        ],
      });
    const aiTurn = await runInterviewTurn({
      title: "Sales Demo",
      fields,
      history: [],
      userMessage: "We have 25 seats",
      currentAnswers: offline.extractedAnswers,
      respondentEmail: "sam@acme.io",
    });
    assert.equal(aiTurn.usedFallback, false);
    assert.equal(aiTurn.extractedAnswers.seats, 25);
    assert.equal(aiTurn.extractedAnswers.unknown_field, undefined);
    assert.deepEqual(aiTurn.missingRequiredFieldIds, []);
    assert.equal(aiTurn.readyToConfirm, true);

    // 3. HTTP 429 -> graceful deterministic fallback without throwing.
    globalThis.fetch = async () => new Response("rate limited", { status: 429 });
    const rateLimited = await runInterviewTurn({
      title: "Sales Demo",
      fields,
      history: [],
      userMessage: "40",
      currentAnswers: offline.extractedAnswers,
      respondentEmail: "sam@acme.io",
    });
    assert.equal(rateLimited.usedFallback, true);
    assert.equal(rateLimited.extractedAnswers.seats, 40);
    assert.equal(rateLimited.readyToConfirm, true);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(saved);
  }
});

test("Gemini compacts question variants without changing the source schema", () => {
  const variants = Array.from({length:9}, () => ({properties:{key:{type:"string"}, type:{type:"string"}}}));
  const source = {type:"array",maxItems:40,items:{anyOf:variants}};
  const compact = geminiSchema(source) as any;
  assert.equal(compact.items.type,"object");
  assert.ok(compact.items.properties.type.enum.includes("number"));
  assert.equal(compact.maxItems,undefined);
  assert.equal(source.maxItems,40);
});

test("a roll number format blocks invalid synthetic answers", async () => {
  const result = await simulateFormResponses({title:"College",fields:[
    {id:"roll",label:"Roll number",type:"short_text",required:true,validations:{pattern:"^CS[0-9]{3}$"}}
  ]});
  assert.equal(result.predictedCompletionRate,0);
  assert.ok(result.personas.every(p=>!p.wouldSubmit));
});

test("additional branch probes cover the middle choice", async () => {
  const options = ["attendee","mentor","judge"].map(value=>({label:value,value}));
  const result = await simulateFormResponses({title:"Roles",fields:[
    {id:"role",label:"Role",type:"single_select",required:true,order:0,options},
    ...options.map(({value},i)=>({id:value,label:value,type:"short_text",order:i+1,required:true,
      validations:{logic:{fieldId:"role",value}}}))
  ]});
  assert.ok(result.personas.some(p=>p.answers.role==="mentor" && p.answers.mentor));
});

test("only matching question keys may pass between public stages and reviewer steps stay separate", () => {
  const stages = ["Registration","Project submission","Judge evaluation","Feedback"].map((title,i)=>({
    title,stageKey:String(i),role:"Participant",questions:[{key:"team",type:"short_text"}]
  }));
  const edges = [0,1,2].map(i=>({fromKey:String(i),toKey:String(i+1),handoffFields:["team","email"],autoRedirect:true}));
  const result = protectSuite({stages,edges} as Parameters<typeof protectSuite>[0]);
  assert.deepEqual(result.edges.map(e=>e.autoRedirect),[true,false,false]);
  assert.deepEqual(result.edges.map(e=>e.handoffFields),[["team"],[],[]]);
  assert.ok(needsReviewerAccess("reviewer","Scores"));
});
