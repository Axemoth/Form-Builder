import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DESIGN, parseDesign } from "../shared/design";
import { aiProposalSchema, projectAiValidation } from "../shared/ai";
import { generateFromProvider, mergeDesign, estimateCostMicros } from "./services/ai";
import {
  colorContrast,
  ensureReadableAiColors,
  paletteChanges,
  AI_DESIGN_PALETTES,
} from "./services/ai-design";
const base = structuredClone(DEFAULT_DESIGN);
const locks = { logo: true, companyName: true, colors: true, fonts: true };
const question = {
  key: "q1",
  type: "short_text" as const,
  label: "Name",
  placeholder: "",
  required: true,
  options: [],
  validation: {},
};
const proposal = {
  title: "Form",
  description: "",
  questions: [question],
  design: base,
  summary: "",
  assumptions: [],
  unsupportedRequests: [],
  clarification: null,
};

test("source citations stay out of AI proposals without dropping field rules or weakening validation", () => {
  const source = {
    minLength: 2,
    pattern: "^[A-Za-z]+$",
    sourceCitation: { sourceQuote: "Private source text", questionKey: "q1" },
  };
  const validation = projectAiValidation(source);
  const draft = { ...proposal, questions: [{ ...question, validation }] };
  assert.deepEqual(validation, { minLength: 2, pattern: "^[A-Za-z]+$" });
  assert.equal(source.sourceCitation.sourceQuote, "Private source text");
  assert.ok(aiProposalSchema.safeParse(draft).success);
  assert.deepEqual(projectAiValidation(null), {});
  for (const invalid of [source, projectAiValidation({ ...source, unsupported: true })]) {
    assert.equal(
      aiProposalSchema.safeParse({ ...draft, questions: [{ ...question, validation: invalid }] }).success,
      false,
    );
  }
});

test("a compact design recipe becomes a complete design while preserving scope, assets and locks", async () => {
  const originalFetch = globalThis.fetch,
    oldKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  const branded = structuredClone(base);
  branded.brand.logo = "https://example.test/my-logo.png";
  branded.brand.name = "Northstar";
  const current = { ...proposal, design: branded };
  const requestBodies: string[] = [];
  globalThis.fetch = async (_url, init) => {
    requestBodies.push(String(init?.body));
    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                title: "Do not change",
                description: "",
                questions: [],
                questionAction: "keep",
                designRecipe: "feedback",
                designPalette: "navy-teal",
                designChanges: [
                  { path: "layout.width", value: 820 },
                  { path: "colors.primary", value: "#ffffff" },
                ],
                summary: "Friendly feedback",
                assumptions: [],
                unsupportedRequests: [],
                clarification: null,
              }),
            },
          },
        ],
      }),
    );
  };
  try {
    const input = {
      provider: "openrouter" as const,
      prompt: "Make a friendly feedback design",
      mode: "design" as const,
      preferences: {},
      baseDesign: branded,
      locks: { ...locks, colors: false, fonts: false },
      sourceProposal: current,
    };
    const { proposal: generated } = await generateFromProvider(input);
    const prompt = JSON.parse(JSON.parse(requestBodies[0]!).messages[0].content);
    assert.ok(prompt.designGuide.recipes.some(({ id }: { id: string }) => id === "editorial"));
    assert.match(prompt.requestPriority, /Explicit requirements/);
    assert.ok(!requestBodies[0]!.includes("https://example.test/my-logo.png"));
    assert.equal(generated.design.layout.mode, "centered");
    assert.equal(generated.design.layout.width, 820);
    assert.equal(generated.design.fields.rating, "hearts");
    assert.equal(generated.design.colors.page, "#eef4f6");
    assert.equal(generated.design.brand.logo, "https://example.test/my-logo.png");
    assert.equal(generated.design.brand.name, "Northstar");
    assert.deepEqual(generated.questions, current.questions);
    assert.ok(
      colorContrast(generated.design.colors.buttonText, generated.design.colors.primary) >= 4.5,
    );
    const locked = await generateFromProvider({ ...input, locks });
    assert.deepEqual(locked.proposal.design.colors, branded.colors);
    assert.deepEqual(locked.proposal.design.typography, branded.typography);
    const appearanceOnly = await generateFromProvider({ ...input, mode: "both" });
    assert.equal(appearanceOnly.proposal.title, current.title);
    assert.deepEqual(appearanceOnly.proposal.questions, current.questions);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
  }
});

test("all curated palettes have readable text, fields and normal/hover buttons", () => {
  for (const id of AI_DESIGN_PALETTES) {
    const design = mergeDesign(base, paletteChanges(id), { ...locks, colors: false });
    for (const [text, surface] of [
      [design.colors.text, design.colors.page],
      [design.colors.label, design.colors.card],
      [design.colors.inputText, design.colors.input],
      [design.colors.buttonText, design.colors.primary],
      [design.colors.buttonText, design.buttons.hover],
    ]) {
      assert.ok(colorContrast(text!, surface!) >= 4.5, `${id}: ${text} on ${surface}`);
    }
  }
});

test("a compact design response can style a conditional question and change the respondent flow", async (t) => {
  const oldKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  t.after(() => {
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
  });
  t.mock.method(globalThis, "fetch", async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { messages } = JSON.parse(String(init?.body));
    const brief = JSON.parse(messages[0].content);
    assert.equal(brief.currentProposal.design, undefined);
    const content = JSON.stringify({
      title: "Equipment requests",
      designRecipe: "editorial",
      designPalette: "charcoal",
      designAccent: "#f9c74f",
      formFlow: "one-question-at-a-time",
      questions: [
        { key: "laptop", type: "checkbox", label: "Do you need a laptop?", required: true },
        {
          key: "os",
          type: "short_text",
          label: "Which operating system?",
          required: true,
          dependsOn: "laptop",
          dependsValue: true,
        },
      ],
      questionStyles: [{ key: "laptop", property: "radius", value: 18 }],
    });
    return Response.json({
      choices: [{ finish_reason: "stop", message: { content: `\`\`\`json\n${content}\n\`\`\`` } }],
    });
  });
  const { proposal: generated } = await generateFromProvider({
    provider: "openrouter",
    prompt:
      "Ask about laptop preferences. Use a dark design with a gold accent and one question at a time.",
    mode: "both",
    preferences: {},
    baseDesign: base,
    locks: { ...locks, colors: false, fonts: false },
    sourceProposal: proposal,
  });
  const [parent, followUp] = generated.questions;
  assert.equal(generated.isMultiPage, true);
  assert.equal(generated.design.colors.primary, "#f9c74f");
  assert.equal(generated.design.typography.headingFont, "serif");
  assert.equal(generated.design.fields.style, "underline");
  assert.equal(generated.design.fieldOverrides[parent!.key]?.radius, 18);
  assert.equal(followUp?.validation.logic?.fieldId, parent?.key);
});

test("invalid condition and truncated responses each receive a bounded repair", async (t) => {
  const oldKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  t.after(() => {
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
  });
  for (const problem of ["condition", "truncation", "empty"]) {
    let calls = 0;
    const fetchMock = t.mock.method(
      globalThis,
      "fetch",
      async (_url: RequestInfo | URL, init?: RequestInit) => {
        calls++;
        if (calls === 1 && problem === "truncation")
          return Response.json({
            choices: [{ finish_reason: "length", message: { content: '{"questions":[' } }],
          });
        if (calls === 2) {
          const { messages } = JSON.parse(String(init?.body));
          assert.match(
            JSON.parse(messages[0].content).repair.issues[0].message,
            /truncated|dependsValue|at least one question/,
          );
        }
        const questions =
          calls === 1 && problem === "empty"
            ? []
            : [
                {
                  key: "q1",
                  label: "Name",
                  type: "short_text",
                  required: true,
                  dependsOn: calls === 1 ? "q2" : null,
                },
              ];
        return Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: { content: JSON.stringify({ title: "Onboarding", questions }) },
            },
          ],
        });
      },
    );
    const { proposal: generated } = await generateFromProvider({
      provider: "openrouter",
      mode: "questions",
      prompt: "Make an onboarding form",
      preferences: {},
      baseDesign: base,
      locks,
      sourceProposal: proposal,
    });
    assert.equal(calls, 2);
    assert.equal(generated.questions.length, 1);
    fetchMock.mock.restore();
  }
});

test("saved designs retain valid branding and colors when one value needs a default", () => {
  const restored = parseDesign({
    ...base,
    brand: { ...base.brand, name: "Northstar", logoWidth: -1 },
    colors: { ...base.colors, primary: "#445588" },
  });
  assert.equal(restored.brand.name, "Northstar");
  assert.equal(restored.colors.primary, "#445588");
  assert.equal(restored.brand.logoWidth, base.brand.logoWidth);
});

test("AI colour guard repairs changed text pairs and leaves manual or locked designs alone", () => {
  const dark = structuredClone(base);
  dark.colors.card = "#101828";
  dark.colors.page = "#101828";
  dark.colors.input = "#101828";
  dark.colors.text = "#111111";
  dark.colors.inputText = "#111111";
  const changes = [
    { path: "colors.page", value: "#101828" },
    { path: "colors.card", value: "#101828" },
    { path: "colors.input", value: "#101828" },
  ];
  const repaired = ensureReadableAiColors(dark, changes, { ...locks, colors: false });
  assert.ok(colorContrast(repaired.colors.text, repaired.colors.card) >= 4.5);
  assert.ok(colorContrast(repaired.colors.inputText, repaired.colors.input) >= 4.5);
  assert.deepEqual(ensureReadableAiColors(dark, [], { ...locks, colors: false }), dark);
  assert.deepEqual(ensureReadableAiColors(dark, changes, locks), dark);
  const whiteHover = { ...base, buttons: { ...base.buttons, hover: "#ffffff" } };
  const corrected = ensureReadableAiColors(
    whiteHover,
    [{ path: "buttons.hover", value: "#ffffff" }],
    { ...locks, colors: false },
  );
  assert.ok(colorContrast(corrected.colors.buttonText, corrected.buttons.hover) >= 4.5);
});

test("invalid checkbox-group output is repaired once without losing its choices", async () => {
  const originalFetch = globalThis.fetch;
  const oldKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    const request = JSON.parse(String(init?.body));
    if (calls === 2) {
      const repair = JSON.parse(request.messages[0].content).repair;
      assert.ok(repair.issues.length > 0);
      assert.ok(repair.previousProposal.includes('"type":"checkbox"'));
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                title: "Event preferences",
                description: "",
                questions: [
                  {
                    key: "preferences",
                    type: calls === 1 ? "checkbox" : "multi_select",
                    label: "Dietary preferences",
                    placeholder: "",
                    required: false,
                    options: [
                      { label: "Vegetarian", value: "vegetarian" },
                      { label: "Vegan", value: "vegan" },
                    ],
                    min: null,
                    max: null,
                    minLength: null,
                    maxLength: null,
                    dependsOn: null,
                    dependsValue: null,
                  },
                ],
                designChanges: [],
                summary: "Ready",
                assumptions: [],
                unsupportedRequests: [],
                clarification: null,
              }),
            },
          },
        ],
        usage: { prompt_tokens: calls === 1 ? 10 : 12, completion_tokens: calls === 1 ? 20 : 30 },
      }),
    );
  };
  try {
    const result = await generateFromProvider({
      provider: "openrouter",
      prompt: "Create dietary preferences",
      mode: "both",
      preferences: {},
      baseDesign: base,
      locks,
      sourceProposal: proposal,
    });
    assert.equal(calls, 2);
    assert.equal(result.proposal.questions[0]?.type, "multi_select");
    assert.equal(result.proposal.questions[0]?.options.length, 2);
    assert.equal(result.inputTokens, 22);
    assert.equal(result.outputTokens, 50);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
  }
});

test("invalid design values get one repair and repeated invalid output stops after two calls", async () => {
  const originalFetch = globalThis.fetch;
  const oldKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  let calls = 0;
  let correctSecond = true;
  globalThis.fetch = async () => {
    calls++;
    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                title: "Form",
                description: "",
                questions: [],
                designChanges: [
                  {
                    path: "typography.font",
                    value: correctSecond && calls === 2 ? "serif" : "unsupported-font",
                  },
                ],
                summary: "Design",
                assumptions: [],
                unsupportedRequests: [],
                clarification: null,
              }),
            },
          },
        ],
      }),
    );
  };
  const input = {
    provider: "openrouter" as const,
    prompt: "Change typography",
    mode: "design" as const,
    preferences: {},
    baseDesign: base,
    locks: { ...locks, fonts: false },
    sourceProposal: proposal,
  };
  try {
    const before = structuredClone(base);
    const result = await generateFromProvider(input);
    assert.equal(result.proposal.design.typography.font, "serif");
    assert.equal(calls, 2);
    calls = 0;
    correctSecond = false;
    await assert.rejects(generateFromProvider(input), /after a repair attempt/);
    assert.equal(calls, 2);
    assert.deepEqual(base, before);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
  }
});
test("proposal validation rejects cycles, missing references, and duplicate values", () => {
  const q = (key: string, ref: string) => ({
    ...question,
    key,
    validation: { logic: { fieldId: ref, value: "yes" } },
  });
  assert.equal(
    aiProposalSchema.safeParse({ ...proposal, questions: [q("a", "b"), q("b", "a")] }).success,
    false,
  );
  assert.equal(
    aiProposalSchema.safeParse({ ...proposal, questions: [q("a", "missing")] }).success,
    false,
  );
  assert.equal(
    aiProposalSchema.safeParse({
      ...proposal,
      questions: [
        {
          ...question,
          type: "single_select",
          options: [
            { label: "A", value: "x" },
            { label: "B", value: "x" },
          ],
        },
      ],
    }).success,
    false,
  );
});
test("branding locks prevent provider design changes and preserve assets", () => {
  const b = structuredClone(base);
  b.brand.logo = "/brand/logo.png";
  const d = mergeDesign(
    b,
    [
      { path: "brand.name", value: "Changed" },
      { path: "colors.primary", value: "#000000" },
      { path: "typography.font", value: "serif" },
      { path: "layout.width", value: 900 },
      { path: "brand.logo", value: "https://bad.example/image.png" },
    ],
    locks,
  );
  assert.equal(d.brand.name, b.brand.name);
  assert.equal(d.colors.primary, b.colors.primary);
  assert.equal(d.typography.font, b.typography.font);
  assert.equal(d.brand.logo, b.brand.logo);
  assert.equal(d.layout.width, 900);
});
test("provider request strips assets and questions-only preserves design", async () => {
  const original = globalThis.fetch;
  const old = process.env.OPENROUTER_API_KEY;
  const oldModel = process.env.OPENROUTER_MODEL;
  process.env.OPENROUTER_MODEL = "nvidia/nemotron-3.5-super-vl:free";
  process.env.OPENROUTER_API_KEY = "test";
  const b = structuredClone(base);
  b.brand.logo = "/brand/secret.png";
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.ok(!String(init?.body).includes("/brand/secret.png"));
    assert.equal(body.response_format.type, "json_schema");
    assert.deepEqual(body.reasoning, { enabled: false });
    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                title: "Generated",
                description: "",
                questions: [
                  {
                    ...question,
                    min: null,
                    max: null,
                    minLength: null,
                    maxLength: null,
                    dependsOn: null,
                    dependsValue: null,
                  },
                ],
                designChanges: [{ path: "colors.primary", value: "#000000" }],
                summary: "Ready",
                assumptions: [],
                unsupportedRequests: [],
                clarification: null,
              }),
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 20 },
      }),
    );
  };
  try {
    const r = await generateFromProvider({
      provider: "openrouter",
      prompt: "Create a form",
      mode: "questions",
      preferences: {},
      baseDesign: b,
      locks,
      sourceProposal: proposal,
    });
    assert.deepEqual(r.proposal.design, b);
    assert.equal(r.proposal.title, "Generated");
    assert.equal(r.inputTokens, 10);
  } finally {
    globalThis.fetch = original;
    if (oldModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = oldModel;
    if (old === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = old;
  }
});
test("provider failure leaves no proposal", async () => {
  const original = globalThis.fetch;
  const old = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  globalThis.fetch = async () => new Response("error", { status: 500 });
  try {
    await assert.rejects(
      generateFromProvider({
        provider: "openrouter",
        prompt: "x",
        mode: "questions",
        preferences: {},
        baseDesign: base,
        locks,
        sourceProposal: proposal,
      }),
      /provider is temporarily unavailable/,
    );
  } finally {
    globalThis.fetch = original;
    if (old === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = old;
  }
});

test("design-only refinement preserves the current edited questions and title", async () => {
  const originalFetch = globalThis.fetch;
  const oldKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  const current = structuredClone(proposal);
  current.title = "My accepted draft";
  current.questions[0]!.label = "Manually edited question";
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                title: "Unwanted replacement",
                description: "Unwanted replacement",
                questions: [],
                designChanges: [{ path: "layout.width", value: 900 }],
                summary: "Updated layout",
                assumptions: [],
                unsupportedRequests: [],
                clarification: null,
              }),
            },
          },
        ],
      }),
    );
  try {
    const result = await generateFromProvider({
      provider: "openrouter",
      prompt: "Make the layout wider",
      mode: "design",
      preferences: {},
      baseDesign: base,
      locks,
      sourceProposal: proposal,
      currentProposal: current,
    });
    assert.equal(result.proposal.title, current.title);
    assert.equal(result.proposal.description, current.description);
    assert.deepEqual(result.proposal.questions, current.questions);
    assert.equal(result.proposal.design.layout.width, 900);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
  }
});

test("Gemini uses documented structured JSON configuration and rejects incomplete results", async () => {
  const original = globalThis.fetch;
  const old = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test";
  globalThis.fetch = async (url, init) => {
    assert.match(
      String(url),
      /generativelanguage\.googleapis\.com\/v1beta\/models\/.*:generateContent/,
    );
    const body = JSON.parse(String(init?.body));
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.equal(body.generationConfig.responseJsonSchema.type, "object");
    assert.equal(body.generationConfig.maxOutputTokens, 8192);
    return new Response(
      JSON.stringify({
        candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "{}" }] } }],
      }),
    );
  };
  try {
    await assert.rejects(
      generateFromProvider({
        provider: "gemini",
        prompt: "x",
        mode: "questions",
        preferences: {},
        baseDesign: base,
        locks,
        sourceProposal: proposal,
      }),
      /incomplete response/,
    );
  } finally {
    globalThis.fetch = original;
    if (old === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = old;
  }
});

test("cost estimation uses explicit prices only", () => {
  const oldIn = process.env.OPENROUTER_INPUT_USD_PER_MILLION,
    oldOut = process.env.OPENROUTER_OUTPUT_USD_PER_MILLION;
  try {
    delete process.env.OPENROUTER_INPUT_USD_PER_MILLION;
    delete process.env.OPENROUTER_OUTPUT_USD_PER_MILLION;
    assert.equal(estimateCostMicros("openrouter", 100, 200), null);
    process.env.OPENROUTER_INPUT_USD_PER_MILLION = "1";
    process.env.OPENROUTER_OUTPUT_USD_PER_MILLION = "2";
    assert.equal(estimateCostMicros("openrouter", 100, 200), 500);
  } finally {
    if (oldIn === undefined) delete process.env.OPENROUTER_INPUT_USD_PER_MILLION;
    else process.env.OPENROUTER_INPUT_USD_PER_MILLION = oldIn;
    if (oldOut === undefined) delete process.env.OPENROUTER_OUTPUT_USD_PER_MILLION;
    else process.env.OPENROUTER_OUTPUT_USD_PER_MILLION = oldOut;
  }
});

test("provider timeouts return an actionable error", async () => {
  const original = globalThis.fetch,
    old = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  globalThis.fetch = async () => {
    throw new DOMException("timed out", "TimeoutError");
  };
  try {
    await assert.rejects(
      generateFromProvider({
        provider: "openrouter",
        prompt: "x",
        mode: "questions",
        preferences: {},
        baseDesign: base,
        locks,
        sourceProposal: proposal,
      }),
      /timed out/,
    );
  } finally {
    globalThis.fetch = original;
    if (old === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = old;
  }
});
test("language copy changes are supported while questions mode preserves design", () => {
  const translated = mergeDesign(
    base,
    [
      { path: "copy.submit", value: "Enviar" },
      { path: "states.successHeading", value: "Gracias" },
    ],
    locks,
  );
  assert.equal(translated.copy.submit, "Enviar");
  assert.equal(translated.states.successHeading, "Gracias");
});

test("reasoning override applies only to the two Nemotron 3.5 model IDs", async () => {
  const original = globalThis.fetch,
    oldKey = process.env.OPENROUTER_API_KEY,
    oldModel = process.env.OPENROUTER_MODEL;
  process.env.OPENROUTER_API_KEY = "test";
  const requests: any[] = [];
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    return new Response("{}", { status: 500 });
  };
  try {
    for (const model of ["nvidia/nemotron-3.5-super-vl", "nvidia/another-model"]) {
      process.env.OPENROUTER_MODEL = model;
      await assert.rejects(
        generateFromProvider({
          provider: "openrouter",
          prompt: "x",
          mode: "questions",
          preferences: {},
          baseDesign: base,
          locks,
          sourceProposal: proposal,
        }),
      );
    }
    assert.deepEqual(requests[0].reasoning, { enabled: false });
    assert.equal(requests[1].reasoning, undefined);
  } finally {
    globalThis.fetch = original;
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = oldModel;
  }
});

test("valid forward conditional references remain editable", () => {
  const controlling = {
    ...question,
    key: "later",
    type: "single_select" as const,
    options: [{ label: "Yes", value: "yes" }],
  };
  const dependent = {
    ...question,
    key: "earlier",
    validation: { logic: { fieldId: "later", value: "yes" } },
  };
  assert.equal(
    aiProposalSchema.safeParse({ ...proposal, questions: [dependent, controlling] }).success,
    true,
  );
});
