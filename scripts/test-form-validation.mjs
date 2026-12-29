import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFormSchema,
  getFirstInvalidStep,
  getVisibleFields,
  resolveVisibleStep,
} from "../apps/web/components/form-renderer/form-validation.ts";

const fields = [
  { id: "choice", type: "multi_select", required: true },
  {
    id: "details",
    type: "short_text",
    required: true,
    validations: { logic: { fieldId: "choice", value: "other" } },
  },
  { id: "quantity", type: "number", required: false, validations: { min: 2 } },
  { id: "date", type: "date", required: false },
  { id: "agree", type: "checkbox", required: true },
];
const form = { fields, requireEmail: false };
const base = {
  respondentEmail: "",
  emailMeCopy: false,
  choice: ["standard"],
  details: "",
  quantity: "",
  date: "",
  agree: true,
};

test("hidden required fields do not block submission, including stale invalid answers", () => {
  assert.equal(buildFormSchema(form, base).safeParse(base).success, true);
  const shown = { ...base, choice: ["other"] };
  assert.equal(buildFormSchema(form, shown).safeParse(shown).success, false);
  const answered = { ...shown, details: "Details" };
  assert.equal(buildFormSchema(form, answered).safeParse(answered).success, true);
});

test("multi-select and checkbox required checks and optional bounds are enforced", () => {
  for (const values of [
    { ...base, choice: [] },
    { ...base, agree: false },
    { ...base, quantity: "1" },
    { ...base, date: "not-a-date" },
  ])
    assert.equal(buildFormSchema(form, values).safeParse(values).success, false);
  const values = { ...base, quantity: "2", date: "2026-11-03" };
  const result = buildFormSchema(form, values).safeParse(values);
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.quantity, 2);
});

test("email is required when requesting a response copy", () => {
  const values = { ...base, emailMeCopy: true };
  assert.equal(buildFormSchema(form, values).safeParse(values).success, false);
  assert.equal(
    buildFormSchema(form, { ...values, respondentEmail: "a@example.com" }).safeParse({
      ...values,
      respondentEmail: "a@example.com",
    }).success,
    true,
  );
});

test("a hidden parent cannot activate a descendant using its stale answer", () => {
  const chained = {
    requireEmail: false,
    fields: [
      { id: "root", type: "single_select", required: true },
      {
        id: "parent",
        type: "single_select",
        required: false,
        validations: { logic: { fieldId: "root", value: "yes" } },
      },
      {
        id: "child",
        type: "short_text",
        required: true,
        validations: { logic: { fieldId: "parent", value: "show" } },
      },
    ],
  };
  const hidden = { respondentEmail: "", emailMeCopy: false, root: "no", parent: "show", child: "" };
  assert.equal(buildFormSchema(chained, hidden).safeParse(hidden).success, true);
  const visible = { ...hidden, root: "yes" };
  assert.equal(buildFormSchema(chained, visible).safeParse(visible).success, false);
});

test("a later controller preserves its step and submission returns to an earlier revealed question", () => {
  const form = {
    requireEmail: false,
    fields: [
      {
        id: "details",
        type: "short_text",
        required: true,
        validations: { logic: { fieldId: "choice", value: "other" } },
      },
      { id: "choice", type: "single_select", required: true },
    ],
  };
  const values = { respondentEmail: "", emailMeCopy: false, choice: "", details: "" };
  const before = getVisibleFields(form.fields, values).map((field) => field.id);
  assert.deepEqual(before, ["choice"]);
  values.choice = "other";
  const after = getVisibleFields(form.fields, values).map((field) => field.id);
  assert.deepEqual(after, ["details", "choice"]);
  assert.equal(resolveVisibleStep(before, after, 0), 1);
  const validation = buildFormSchema(form, values).safeParse(values);
  assert.equal(validation.success, false);
  if (!validation.success) {
    const errors = Object.fromEntries(
      validation.error.issues.map((issue) => [issue.path[0], issue]),
    );
    assert.equal(getFirstInvalidStep(after, errors, false), 0);
    assert.equal(getFirstInvalidStep(after, errors, true), 1);
  }
  values.details = "Provided";
  assert.equal(buildFormSchema(form, values).safeParse(values).success, true);
  values.choice = "standard";
  const hiddenAgain = getVisibleFields(form.fields, values).map((field) => field.id);
  assert.equal(resolveVisibleStep(after, hiddenAgain, 1), 0);
});

test("custom validation copy is used while existing themes keep their messages", () => {
  const copy = {
    invalidRequired: "REQUIRED",
    invalidEmail: "EMAIL",
    invalidNumber: "NUMBER",
    invalidFields: "INVALID",
  };
  const missing = { ...base, choice: [] };
  const result = buildFormSchema(form, missing, copy).safeParse(missing);
  assert.equal(result.success, false);
  if (!result.success) assert.equal(result.error.issues[0].message, "REQUIRED");
  const badNumber = { ...base, quantity: "1" };
  const number = buildFormSchema(form, badNumber, copy).safeParse(badNumber);
  assert.equal(number.success, false);
  if (!number.success) assert.equal(number.error.issues[0].message, "NUMBER");
  const standard = buildFormSchema(form, missing).safeParse(missing);
  assert.equal(standard.success, false);
  if (!standard.success)
    assert.equal(standard.error.issues[0].message, "Please pick at least one option.");
});

test("rating and email bounds and calendar dates match submission rules", () => {
  const form = {
    requireEmail: false,
    fields: [
      { id: "rating", type: "rating", required: false, validations: { min: 2, max: 4 } },
      {
        id: "email",
        type: "email",
        required: false,
        validations: { minLength: 12, maxLength: 20 },
      },
      { id: "date", type: "date", required: false },
    ],
  };
  const values = {
    respondentEmail: "",
    emailMeCopy: false,
    rating: undefined,
    email: "",
    date: "",
  };
  const valid = (overrides) => {
    const input = { ...values, ...overrides };
    return buildFormSchema(form, input).safeParse(input).success;
  };
  for (const rating of [1, 5, 2.5, -1, 6])
    assert.equal(valid({ rating }), false, `rating ${rating}`);
  for (const rating of [0, 2, 4]) assert.equal(valid({ rating }), true, `rating ${rating}`);
  assert.equal(valid({ email: "a@b.co" }), false);
  assert.equal(valid({ email: "long-address@example.com" }), false);
  assert.equal(valid({ email: " USER@EXAMPLE.COM " }), true);
  for (const date of ["2026-02-30", "2025-02-29", "2026-1-01", "November 1, 2026"])
    assert.equal(valid({ date }), false, date);
  assert.equal(valid({ date: "2024-02-29" }), true);
});
