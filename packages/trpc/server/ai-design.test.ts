import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DESIGN, designSchema } from "../shared/design";
import { mergeDesign } from "./services/ai";
import {
  AI_DESIGN_PALETTES,
  AI_DESIGN_RECIPES,
  colorContrast,
  directionChanges,
  ensureReadableAiColors,
} from "./services/ai-design";
import { buildSuitePrompt } from "./services/ai-review2";

const unlocked = { logo: false, companyName: false, colors: false, fonts: false };
const brief = [{ title: "Spring workshop", questions: [{ type: "short_text", options: [] }] }];

test("every recipe and palette produces valid, readable fields, actions and introductions", () => {
  for (const recipe of AI_DESIGN_RECIPES) {
    for (const palette of [...AI_DESIGN_PALETTES, null]) {
      const changes = directionChanges(DEFAULT_DESIGN, recipe, palette, brief, true);
      const raw = mergeDesign(DEFAULT_DESIGN, changes, unlocked);
      const d = designSchema.parse(ensureReadableAiColors(raw, changes, unlocked));
      const c = d.colors;
      const pairs = [
        [c.text, c.page],
        [c.muted, c.page],
        [c.label, c.card],
        [c.inputText, c.input],
        [c.inputText, c.selected],
        [c.buttonText, c.primary],
        [c.buttonText, d.buttons.hover],
      ];
      if (d.background.kind === "gradient") {
        pairs.push([c.text, d.background.gradientTo], [c.muted, d.background.gradientTo]);
      }
      for (const [text, bg] of pairs) {
        assert.ok(colorContrast(text!, bg!) >= 4.5, `${recipe}/${palette} ${text} on ${bg}`);
      }
      if (d.fields.style === "filled") assert.notEqual(c.card, c.input);
    }
  }
});

test("a shared direction adapts to long stage names and option labels before explicit overrides", () => {
  const stages = [
    ...brief,
    {
      title: "Confirm your availability for the upcoming series of community workshops",
      questions: [
        { type: "single_select", options: [{ label: "I can volunteer every Saturday morning" }] },
      ],
    },
  ];
  const changes = directionChanges(DEFAULT_DESIGN, "technical", "midnight", stages, true);
  const design = mergeDesign(DEFAULT_DESIGN, changes, unlocked);
  assert.equal(design.brand.motif, "orbit");
  assert.equal(design.brand.name, "");
  assert.equal(design.brand.eyebrow, "");
  assert.equal(design.typography.headingSize, 38);
  assert.equal(design.mobile.headingSize, 27);
  assert.equal(design.fields.optionColumns, "1");
  const edited = mergeDesign(
    design,
    [
      { path: "typography.weight", value: 600 },
      { path: "fields.optionColumns", value: 2 },
      { path: "brand.motif", value: "none" },
    ],
    unlocked,
  );
  assert.equal(edited.typography.weight, "600");
  assert.equal(edited.fields.optionColumns, "2");
  assert.equal(edited.brand.motif, "none");
});

test("blank briefs receive a layout without silently restyling edited forms or locked branding", () => {
  assert.ok(directionChanges(DEFAULT_DESIGN, null, null, brief, true).length);
  assert.deepEqual(directionChanges(DEFAULT_DESIGN, null, null, brief, false), []);
  const base = structuredClone(DEFAULT_DESIGN);
  base.brand.name = "Dawn Club";
  base.brand.cover = "/brand/dawn.png";
  base.background.kind = "image";
  base.background.image = "/brand/sky.png";
  assert.deepEqual(directionChanges(base, null, null, brief, true), []);
  const changes = directionChanges(base, "playbill", "plum", brief, true);
  const result = mergeDesign(base, changes, {
    logo: true,
    companyName: true,
    fonts: true,
    colors: true,
  });
  assert.equal(result.brand.motif, undefined);
  assert.equal(result.brand.name, "Dawn Club");
  assert.equal(result.brand.cover, "/brand/dawn.png");
  assert.deepEqual(result.background, base.background);
  assert.deepEqual(result.colors, base.colors);
  assert.deepEqual(result.typography, base.typography);
  assert.equal(result.buttons.fontSize, base.buttons.fontSize);
  assert.equal(result.mobile.headingSize, base.mobile.headingSize);
});

test("suite prompts include composition and concrete color guidance without private art", () => {
  const base = structuredClone(DEFAULT_DESIGN);
  base.brand.logo = "/brand/private.png";
  const prompt = buildSuitePrompt({ prompt: "Book a retreat", stageCount: 2, baseDesign: base });
  assert.ok(
    prompt.designGuide.recipes.find(({ id }) => id === "botanical")?.description.includes("serif"),
  );
  assert.match(
    prompt.designGuide.palettes.find(({ id }) => id === "sage")!.accent,
    /^#[0-9a-f]{6}$/,
  );
  assert.ok(!JSON.stringify(prompt).includes(base.brand.logo));
});
