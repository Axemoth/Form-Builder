import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_DESIGN,
  DEFAULT_FORM_COPY,
  designSchema,
  parseDesign,
} from "../packages/trpc/shared/design.ts";

test("old designs retain their appearance and receive default respondent copy", () => {
  const { copy, ...oldDesign } = structuredClone(DEFAULT_DESIGN);
  oldDesign.colors.primary = "#123456";
  const parsed = parseDesign(oldDesign);
  assert.equal(parsed.colors.primary, "#123456");
  assert.deepEqual(parsed.copy, DEFAULT_FORM_COPY);
});

test("partial translated copy is merged with English defaults", () => {
  const parsed = designSchema.parse({ ...DEFAULT_DESIGN, copy: { submit: "भेजें" } });
  assert.equal(parsed.copy.submit, "भेजें");
  assert.equal(parsed.copy.next, DEFAULT_FORM_COPY.next);
  assert.equal(designSchema.safeParse({ ...DEFAULT_DESIGN, copy: { submit: "" } }).success, false);
});
