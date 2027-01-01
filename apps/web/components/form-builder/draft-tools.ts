import { aiProposalSchema, type AiProposal, type AiQuestion } from "@repo/trpc/shared/ai";
import { estimateFieldSeconds } from "@repo/trpc/shared/form-quality";
import { getVisibleFields } from "../form-renderer/form-validation";

export type Answer = { label: string; value: string | number | boolean };
export function choices(q: AiQuestion): Answer[] {
  switch (q.type) {
    case "single_select":
    case "multi_select":
      return q.options.filter((o) => o.value.trim() && o.label.trim());
    case "checkbox":
      if (q.required) return [{ label: "Checked", value: true }];
      return [
        { label: "Checked", value: true },
        { label: "Unchecked", value: false },
      ];
    case "rating":
      return [1, 2, 3, 4, 5]
        .filter((n) => n >= (q.validation.min ?? 1) && n <= (q.validation.max ?? 5))
        .map((value) => ({ value, label: value + " / 5" }));
    default:
      return [];
  }
}

export function followUpPrompt(parent: AiQuestion, answer: Answer) {
  return (
    "Keep every existing question and key. Add exactly one new, optional long_text follow-up question with a new key immediately after the question " +
    JSON.stringify(parent.label) +
    " (key " +
    JSON.stringify(parent.key) +
    "). Ask for a specific, useful detail related to the answer " +
    JSON.stringify(answer.label) +
    ". Show it only when dependsOn is " +
    JSON.stringify(parent.key) +
    " and dependsValue is " +
    JSON.stringify(answer.value) +
    ". Return the complete form. Do not ask for personal data."
  );
}

// Only take the new question's wording. Existing questions and the condition stay under the author's control.
export function addFollowUp(
  draft: AiProposal,
  parent: AiQuestion,
  answer: Answer,
  key: string,
  result?: AiProposal,
): AiProposal {
  const index = draft.questions.findIndex((q) => q.key === parent.key);
  if (index < 0 || !choices(draft.questions[index]!).some((o) => o.value === answer.value))
    throw Error("Choose an existing answer.");
  if (draft.questions.length >= 40) throw Error("Free up one of the 40 question slots first.");
  const additions = result?.questions.filter(
    (q) => !draft.questions.some((old) => old.key === q.key),
  );
  if (
    result &&
    (result.clarification ||
      additions?.length !== 1 ||
      draft.questions.some((q) => q.label.trim() === additions[0]?.label.trim()))
  )
    throw Error(
      "AI did not return one distinct follow-up. Your draft is unchanged. Add it manually or try again.",
    );
  const question: AiQuestion = {
    key,
    type: "long_text",
    label:
      additions?.[0]?.label ??
      "What would you like us to know about your answer “" + answer.label + "”?",
    required: false,
    placeholder: "",
    options: [],
    validation: { logic: { fieldId: parent.key, value: answer.value } },
  };
  const questions = [...draft.questions];
  questions.splice(index + 1, 0, question);
  return {
    ...draft,
    questions,
    ...(result
      ? {
          summary: "Added one follow-up for “" + answer.label + "”. Other questions are unchanged.",
        }
      : {}),
  };
}

export type Replay = {
  target: string;
  answers: Record<string, unknown>;
  steps: string[];
  visible: number;
  seconds: number;
};
export function replayFor(questions: AiQuestion[], target: string): Replay | null {
  const byId = new Map(questions.map((q) => [q.key, q]));
  const answers = new Map<string, unknown>(),
    steps: string[] = [];
  let q = byId.get(target);
  if (!q?.validation.logic) return null;
  const seen = new Set([target]);
  while (q.validation.logic) {
    const { fieldId, value } = q.validation.logic;
    const parent: AiQuestion | undefined = byId.get(fieldId);
    if (!parent || seen.has(fieldId)) return null;
    seen.add(fieldId);
    const option = choices(parent).find((o) => o.value === value);
    if (["single_select", "multi_select", "checkbox", "rating"].includes(parent.type) && !option)
      return null;
    if (
      parent.type === "number" &&
      (typeof value !== "number" ||
        value < (parent.validation.min ?? -Infinity) ||
        value > (parent.validation.max ?? Infinity))
    )
      return null;
    steps.unshift(parent.label + " → " + (option?.label ?? String(value)));
    answers.set(fieldId, parent.type === "multi_select" ? [value] : value);
    q = parent;
  }
  const values = Object.fromEntries(answers);
  const visible = getVisibleFields(
    questions.map((q) => ({ ...q, id: q.key, validations: q.validation })),
    values,
  );
  if (!visible.some((f) => f.id === target)) return null;
  return {
    target,
    answers: values,
    steps,
    visible: visible.length,
    seconds: visible.reduce((s, f) => s + estimateFieldSeconds(f), 0),
  };
}

export type Change = { title: string; before?: string; after?: string; undo: () => AiProposal };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function changes(before: AiProposal, after: AiProposal) {
  const items: Change[] = [];
  for (const property of ["title", "description", "isMultiPage", "design"] as const) {
    const name = {
      title: "Title",
      description: "Description",
      isMultiPage: "Page layout",
      design: "Form design",
    }[property];
    if (
      property === "isMultiPage"
        ? !!before.isMultiPage === !!after.isMultiPage
        : same(before[property], after[property])
    )
      continue;
    const value = (p: AiProposal) =>
      property === "design"
        ? p.design.colors.primary +
          " · " +
          (p.design.typography.headingFont ?? p.design.typography.font)
        : property === "isMultiPage"
          ? p.isMultiPage
            ? "One question at a time"
            : "Single page"
          : p[property] || "(empty)";
    items.push({
      title: name,
      before: value(before),
      after: value(after),
      undo: () => ({ ...after, [property]: before[property] }),
    });
  }
  const old = new Map(before.questions.map((q) => [q.key, q]));
  const now = new Map(after.questions.map((q) => [q.key, q]));
  const describe = (q: AiQuestion) =>
    q.label +
    " · " +
    q.type.replaceAll("_", " ") +
    (q.required ? " · required" : " · optional") +
    (q.options.length ? " · " + q.options.map((o) => o.label).join(", ") : "") +
    (q.placeholder ? " · Hint “" + q.placeholder + "”" : "") +
    (q.validation.logic ? " · Show for " + String(q.validation.logic.value) : "") +
    Object.entries(q.validation)
      .filter(([k]) => k !== "logic")
      .map(([k, v]) => " · " + k + " " + String(v))
      .join("");
  for (const key of new Set([...old.keys(), ...now.keys()])) {
    const a = old.get(key),
      b = now.get(key);
    if (same(a, b)) continue;
    const details =
      a && b
        ? ["label", "type", "required", "placeholder", "validation", "options"]
            .filter((k) => !same(a[k as keyof AiQuestion], b[k as keyof AiQuestion]))
            .join(", ")
        : "";
    items.push({
      title: !a ? "Added question" : !b ? "Removed question" : "Changed " + details,
      before: a && describe(a),
      after: b && describe(b),
      undo: () => {
        const next = structuredClone(after);
        const index = next.questions.findIndex((q) => q.key === key);
        if (!a) {
          if (next.questions.some((q) => q.validation.logic?.fieldId === key))
            throw Error("Revert dependent follow-ups first.");
          next.questions.splice(index, 1);
          delete next.design.fieldOverrides[key];
        } else if (index >= 0) next.questions[index] = a;
        else {
          const following = before.questions
            .slice(before.questions.indexOf(a) + 1)
            .find((q) => now.has(q.key));
          next.questions.splice(
            following
              ? next.questions.findIndex((q) => q.key === following.key)
              : next.questions.length,
            0,
            a,
          );
          const style = before.design.fieldOverrides[key];
          if (style) next.design.fieldOverrides[key] = style;
        }
        return next;
      },
    });
  }
  if (
    !same(
      [...old.keys()].filter((k) => now.has(k)),
      [...now.keys()].filter((k) => old.has(k)),
    )
  ) {
    items.push({
      title: "Question order",
      undo: () => {
        const ordered = before.questions.filter((q) => now.has(q.key)).map((q) => now.get(q.key)!);
        return {
          ...after,
          questions: after.questions.map((q) => (old.has(q.key) ? ordered.shift()! : q)),
        };
      },
    });
  }
  return items;
}

export function revert(change: Change) {
  const next = change.undo();
  for (const key of Object.keys(next.design.fieldOverrides)) {
    if (!next.questions.some((q) => q.key === key)) {
      const design = structuredClone(next.design);
      delete design.fieldOverrides[key];
      next.design = design;
    }
  }
  const parsed = aiProposalSchema.safeParse(next);
  if (!parsed.success)
    throw Error("This change needs another edit first. " + parsed.error.issues[0]?.message);
  return parsed.data;
}
