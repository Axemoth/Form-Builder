import { test, expect, type Page, type Route } from "@playwright/test";
import { mkdirSync } from "node:fs";
const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("500 (Internal Server Error)"))
      errors.push(message.text());
  });
});
test.afterEach(async ({ page }) => {
  expect(pageErrors.get(page) || [], "Uncaught browser errors").toEqual([]);
});
mkdirSync("tmp", { recursive: true });
import { DEFAULT_DESIGN, designFromTemplate } from "../packages/trpc/shared/design";
const formId = "11111111-1111-4111-8111-111111111111",
  fieldId = "22222222-2222-4222-8222-222222222222",
  savedId = "33333333-3333-4333-8333-333333333333";
const original = {
  key: fieldId,
  type: "short_text",
  label: "Original question",
  placeholder: "",
  required: false,
  options: [],
  validation: {},
};
const result = (title = "AI proposal") => ({
  title,
  description: "Generated description",
  questions: [{ ...original, label: "Generated question" }],
  design: structuredClone(DEFAULT_DESIGN),
  summary: "A generated draft",
  assumptions: ["A fictional audience"],
  unsupportedRequests: [],
  clarification: null,
});
const form = {
  id: formId,
  userId: "44444444-4444-4444-8444-444444444444",
  title: "Original form",
  description: "Original description",
  slug: "original",
  status: "draft",
  visibility: "public",
  themeName: "custom",
  themeConfig: DEFAULT_DESIGN,
  submitButtonText: "Submit",
  successMessage: null,
  redirectUrl: null,
  requireEmail: false,
  allowMultipleResponses: true,
  isMultiPage: false,
  fields: [
    {
      id: fieldId,
      type: "short_text",
      label: "Original question",
      placeholder: "",
      required: false,
      order: 0,
      validations: null,
      options: [],
    },
  ],
};
const status = (configured = true) => ({
  configured,
  provider: "openrouter",
  model: "test",
  providers: { openrouter: configured, gemini: false },
  quota: { limit: 20, used: 0, remaining: 20 },
});
type Fixture = {
  generateInputs: any[];
  saveInputs: any[];
  generateMode: "ok" | "error" | "delay" | "clarification";
  saveDelay: boolean;
  releaseGenerate: () => void;
  releaseSave: () => void;
  configured: boolean;
  presetInputs: any[];
  presetMode: "ok" | "error";
};
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}
async function setup(page: Page, options: { configured?: boolean; direct?: boolean } = {}) {
  const gen = deferred(),
    save = deferred();
  const f: Fixture = {
    generateInputs: [],
    saveInputs: [],
    generateMode: "ok",
    saveDelay: false,
    releaseGenerate: gen.resolve,
    releaseSave: save.resolve,
    configured: options.configured ?? true,
    presetInputs: [],
    presetMode: "ok",
  };
  const savedDesigns = [
    { id: savedId, name: "Saved brand", config: designFromTemplate("academic") },
  ];
  await page.addInitScript(() =>
    localStorage.setItem("axeform_auth_token", "fictional-test-token"),
  );
  await page.route("**/trpc/**", async (route: Route) => {
    const req = route.request(),
      url = new URL(req.url()),
      name = url.pathname.split("/").pop()!;
    let input: any = {};
    try {
      input = req.postDataJSON() ?? {};
    } catch {
      /* GET query */
    }
    const ok = async (data: any) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ result: { data } }),
      });
    if (name === "form.getFormById") return ok(form);
    if (name === "form.getSavedDesigns") return ok(savedDesigns);
    if (name === "form.saveDesignPreset") {
      f.presetInputs.push(input);
      if (f.presetMode === "error")
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              message: "Design could not be saved. Try again.",
              code: -32603,
              data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 },
            },
          }),
        });
      const id = `55555555-5555-4555-8555-${String(f.presetInputs.length).padStart(12, "0")}`;
      savedDesigns.unshift({
        id,
        name: input.name,
        config: { ...structuredClone(input.config), fieldOverrides: {} },
      });
      return ok({ id });
    }
    if (name === "form.getRecentNotifications") return ok([]);
    if (name === "auth.me")
      return ok({
        id: "44444444-4444-4444-8444-444444444444",
        name: "Test User",
        email: "test@example.test",
        emailVerified: true,
      });
    if (name === "ai.status") return ok(status(f.configured));
    if (name === "ai.generate") {
      f.generateInputs.push(input);
      if (f.generateMode === "delay") await gen.promise;
      if (f.generateMode === "error")
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              message: "Simulated provider failure",
              code: -32603,
              data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 },
            },
          }),
        });
      if (f.generateMode === "clarification" && f.generateInputs.length === 1)
        return ok({ ...result(), clarification: "Who is the audience?" });
      if (input.prompt === "Make the question friendlier")
        return ok({
          ...result(),
          questions: [{ ...original, label: "AI refined question" }],
        });
      if (input.prompt.includes("Add exactly one new, optional long_text")) {
        return ok({
          ...result("Unwanted replacement title"),
          questions: [
            { ...original, label: "Unexpected edit" },
            { ...original, key: "new", label: "Which topic should we cover?", required: true },
          ],
        });
      }
      const generated = result();
      if (input.direction === "botanical") generated.design.brand.motif = "botanical";
      generated.design.brand.logo = input.baseDesign.brand.logo;
      return ok(generated);
    }
    if (name === "ai.saveDraft") {
      f.saveInputs.push(input);
      if (f.saveDelay) await save.promise;
      return ok({ formId: savedId });
    }
    return ok([]);
  });
  await page.goto(`/dashboard/forms/${formId}/design${options.direct ? "#ai" : ""}`);
  if (!options.direct) await page.getByRole("button", { name: "Create with AI" }).click();
  await expect(page.getByRole("region", { name: "AI form studio" })).toBeVisible();
  return f;
}
async function describe(page: Page) {
  await page.getByLabel("AI instructions").fill("A fictional onboarding form");
}
async function generate(page: Page) {
  await describe(page);
  await page.getByRole("button", { name: "Generate form", exact: true }).click();
  await expect(page.getByRole("button", { name: "Apply draft" })).toBeVisible();
}
async function questions(page: Page) {
  await page.getByRole("tab", { name: /Questions \(/ }).click();
}

test("generate, edit, apply, undo, redo and save the accepted proposal", async ({ page }) => {
  const f = await setup(page);
  await generate(page);
  await expect(page.locator(".ai-conversation").getByText("A generated draft")).toBeVisible();
  await page.screenshot({ path: "tmp/ai-ux-desktop.png" });
  await questions(page);
  await page.getByLabel("Question", { exact: true }).fill("Edited generated question");
  await page.getByRole("button", { name: "Apply draft" }).click();
  await page.getByRole("button", { name: "Undo draft change" }).click();
  await expect(page.getByLabel("Form title")).toHaveValue("Original form");
  await page.getByRole("button", { name: "Redo draft change" }).click();
  await expect(page.getByLabel("Question", { exact: true })).toHaveValue(
    "Edited generated question",
  );
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect(page.getByRole("link", { name: /Open saved draft/ })).toHaveAttribute(
    "href",
    `/dashboard/forms/${savedId}/design`,
  );
  expect(f.saveInputs[0].proposal.questions[0].label).toBe("Edited generated question");
  expect(f.saveInputs[0].proposal.title).toBe("AI proposal");
  await page.getByRole("button", { name: "Undo draft change" }).click();
  await expect(page.getByRole("link", { name: /Open saved draft/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save as new draft" })).toBeEnabled();
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect.poll(() => f.saveInputs.length).toBe(2);
});
test("keyboard style selection and comparing proposals preserve the requested design", async ({
  page,
}) => {
  const fixture = await setup(page);
  await describe(page);
  const botanical = page.getByRole("button", { name: "Botanical", exact: true });
  await botanical.focus();
  await page.keyboard.press("Space");
  await expect(botanical).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Generate form" }).click();
  const canvas = page.locator(".ai-preview-canvas");
  const compare = page.getByRole("button", { name: "Compare with previous" });
  await expect(compare).toBeVisible();
  expect(fixture.generateInputs[0].direction).toBe("botanical");
  await expect(canvas.locator('[data-art="botanical"]')).toBeVisible();
  await compare.click();
  await expect(canvas.getByRole("heading", { name: "Original form" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as new draft" })).toBeDisabled();
  await compare.click();
  await expect(canvas.getByRole("heading", { name: "AI proposal" })).toBeVisible();
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect.poll(() => fixture.saveInputs.length).toBe(1);
  expect(fixture.saveInputs[0].proposal.design.brand.motif).toBe("botanical");
});

test("provider failure leaves the working draft intact", async ({ page }) => {
  const f = await setup(page);
  await questions(page);
  await page.getByLabel("Form title").fill("My changes");
  await page.getByRole("tab", { name: "AI assistant" }).click();
  f.generateMode = "error";
  await describe(page);
  await page.getByRole("button", { name: /Generate/ }).click();
  await expect(page.locator(".ai-error")).toContainText("Simulated provider failure");
  await questions(page);
  await expect(page.getByLabel("Form title")).toHaveValue("My changes");
});
test("stopping generation ignores its eventual result", async ({ page }) => {
  const f = await setup(page);
  f.generateMode = "delay";
  await describe(page);
  await page.getByRole("button", { name: /Generate/ }).click();
  await page.getByRole("button", { name: "Stop waiting", exact: true }).click();
  f.releaseGenerate();
  await expect(
    page.getByText("Stopped waiting for this request. Your current draft is preserved.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply draft" })).toHaveCount(0);
  await questions(page);
  await expect(page.getByLabel("Form title")).toHaveValue("Original form");
});
test("edits during generation preserve an existing proposal and are recoverable after review", async ({
  page,
}) => {
  const f = await setup(page);
  await generate(page);
  await page.getByRole("tab", { name: "AI assistant" }).click();
  f.generateMode = "delay";
  await page.getByLabel("AI instructions").fill("Refine the form");
  await page.getByRole("button", { name: "Update with AI" }).click();
  await questions(page);
  await page.getByLabel("Form title").fill("Edited while waiting");
  f.releaseGenerate();
  await expect(
    page.getByText("You edited the draft during generation", { exact: false }),
  ).toBeVisible();
  await expect(page.getByLabel("Form title")).toHaveValue("Edited while waiting");
  await page.getByRole("button", { name: "Review generated version" }).click();
  await page.getByRole("button", { name: "Discard proposal" }).click();
  await expect(page.getByLabel("Form title")).toHaveValue("Edited while waiting");
});
test("edits made during save survive the response", async ({ page }) => {
  const f = await setup(page);
  await generate(page);
  await page.getByRole("button", { name: "Apply draft" }).click();
  await questions(page);
  f.saveDelay = true;
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await page.getByLabel("Form title").fill("Newer edit");
  f.releaseSave();
  await expect(page.getByLabel("Form title")).toHaveValue("Newer edit");
  await expect(page.getByRole("link", { name: /Open saved draft/ })).toHaveCount(0);
  expect(f.saveInputs[0].proposal.title).toBe("AI proposal");
});
test("template, mode and branding locks reach generation", async ({ page }) => {
  const f = await setup(page);
  await page.getByLabel("Start with a design").selectOption("corporate");
  await page.getByLabel("AI can change").selectOption("both");
  await page.getByLabel("Brand colours").uncheck();
  await describe(page);
  await page.getByRole("button", { name: /Generate/ }).click();
  await expect(page.getByRole("button", { name: "Apply draft" })).toBeVisible();
  expect(f.generateInputs[0].mode).toBe("both");
  expect(f.generateInputs[0].locks).toEqual({
    logo: true,
    companyName: false,
    colors: false,
    fonts: false,
  });
  expect(f.generateInputs[0].baseDesign.brand.name).toBe(DEFAULT_DESIGN.brand.name);
});

test("template gallery changes an editable proposal without replacing manual questions and supports undo", async ({
  page,
}) => {
  const f = await setup(page);
  await generate(page);
  await questions(page);
  await page.getByLabel("Question", { exact: true }).fill("Keep this manual label");
  await page.getByRole("tab", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "Use Feedback design", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Use Feedback design", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "Feedback applied" })).toBeVisible();
  await expect(page.locator(".ai-studio .custom-form")).toHaveClass(/custom-layout-centered/);
  await page.getByRole("button", { name: "Undo draft change" }).click();
  await expect(page.locator(".ai-studio .custom-form")).toHaveClass(/custom-layout-split/);
  await page.getByRole("button", { name: "Redo draft change" }).click();
  await expect(page.locator(".ai-studio .custom-form")).toHaveClass(/custom-layout-centered/);
  await page.locator(".ai-controls-scroll").evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.locator(".ai-controls").screenshot({ path: "tmp/ai-template-gallery.png" });
  await questions(page);
  await expect(page.getByLabel("Question", { exact: true })).toHaveValue("Keep this manual label");
  await page.getByRole("button", { name: "Apply draft" }).click();
  await page.getByRole("button", { name: "Undo draft change" }).click();
  await page.getByRole("button", { name: "Redo draft change" }).click();
  await page.getByRole("tab", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "Use Saved brand design", exact: true }).click();
  await page.getByRole("button", { name: "Use Studio snapshot", exact: true }).click();
  await expect(page.locator(".ai-studio .custom-brand-header")).toContainText(
    DEFAULT_DESIGN.brand.name,
  );
  await page.getByRole("button", { name: "Use Saved brand design", exact: true }).click();
  await page.getByLabel("AI instructions").fill("Improve the layout, keeping my questions");
  await page.getByLabel("AI can change").selectOption("design");
  await page.getByRole("button", { name: "Update with AI", exact: true }).click();
  await expect.poll(() => f.generateInputs.length).toBe(2);
  expect(f.generateInputs[1].currentProposal.questions[0].label).toBe("Keep this manual label");
  expect(f.generateInputs[1].baseDesign.typography.font).toBe("serif");
  await expect(page.getByRole("button", { name: "Apply draft" })).toBeVisible();
  await page.getByRole("button", { name: "Use Feedback design", exact: true }).click();
  await page.getByRole("button", { name: "Discard proposal" }).click();
  await expect(
    page.getByRole("button", { name: "Use Feedback design", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Restore original working draft" }).click();
  await expect(page.locator(".ai-studio .custom-form")).toHaveClass(/custom-layout-split/);
  await questions(page);
  await expect(page.getByLabel("Question", { exact: true })).toHaveValue("Original question");
});

test("save an AI design with manual edits, then reuse its independent copy after reloading", async ({
  page,
}) => {
  const f = await setup(page);
  await generate(page);
  await page.getByRole("tab", { name: "Design", exact: true }).click();
  await page
    .locator(".ai-studio summary")
    .filter({ hasText: /^Brand & imagery$/ })
    .click();
  await page.getByLabel("Brand name", { exact: true }).fill("Northstar AI");
  await page.getByRole("button", { name: "Save design", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Save reusable design" });
  await expect(dialog.getByRole("button", { name: "Save to My designs" })).toBeDisabled();
  await dialog.getByLabel("Design name").fill("Northstar reusable AI");
  await dialog.getByRole("button", { name: "Save to My designs" }).click();
  await expect(dialog).not.toBeVisible();
  expect(f.presetInputs).toHaveLength(1);
  expect(f.presetInputs[0].name).toBe("Northstar reusable AI");
  expect(f.presetInputs[0].config.brand.name).toBe("Northstar AI");
  expect(f.presetInputs[0]).not.toHaveProperty("questions");
  expect(f.presetInputs[0].config.fieldOverrides).toEqual({});
  await page.getByLabel("Brand name", { exact: true }).fill("Changed after saving");
  page.once("dialog", (event) => event.accept());
  await page.getByRole("button", { name: "Restore original working draft" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Create with AI", exact: true }).click();
  await page.getByRole("tab", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "Use Northstar reusable AI design", exact: true }).click();
  await page.getByRole("tab", { name: "Design", exact: true }).click();
  await page
    .locator(".ai-studio summary")
    .filter({ hasText: /^Brand & imagery$/ })
    .click();
  await expect(page.getByLabel("Brand name", { exact: true })).toHaveValue("Northstar AI");
  await questions(page);
  await expect(page.getByLabel("Question", { exact: true })).toHaveValue("Original question");
  expect(f.saveInputs).toHaveLength(0);
});

test("reusable design save errors preserve the name and current draft on mobile in dark mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const f = await setup(page);
  await page.getByLabel("Website appearance").selectOption("dark");
  await page.getByRole("tab", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "Save current design", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Save reusable design" });
  await dialog.getByLabel("Design name").fill("Retry my design");
  f.presetMode = "error";
  await dialog.getByRole("button", { name: "Save to My designs" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Design could not be saved. Try again.");
  await expect(dialog.getByLabel("Design name")).toHaveValue("Retry my design");
  await expect(dialog).toHaveCSS("background-color", "rgb(23, 29, 25)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "tmp/ai-save-design-dark-mobile.png" });
  f.presetMode = "ok";
  await dialog.getByRole("button", { name: "Save to My designs" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Use Retry my design design", exact: true }),
  ).toBeVisible();
});

test("desktop previews use readable sizing, can expand, and offer fit-to-panel without changing the draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const f = await setup(page);
  const input = page.locator(".ai-preview-device .professional-input").first();
  await expect(page.getByLabel("AI preview zoom")).toHaveValue("readable");
  await expect(page.locator(".ai-preview-device")).toHaveCSS("zoom", "1");
  const readable = await input.boundingBox();
  expect(readable!.height).toBeGreaterThanOrEqual(44);
  const normalWidth = (await page.locator(".ai-preview-canvas").boundingBox())!.width;
  await page.getByRole("button", { name: "Expand AI preview", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "AI form controls" })).not.toBeVisible();
  await expect
    .poll(async () => (await page.locator(".ai-preview-canvas").boundingBox())!.width)
    .toBeGreaterThan(normalWidth + 150);
  await page.locator(".ai-preview-canvas").screenshot({ path: "tmp/ai-readable-desktop.png" });
  await page.getByRole("button", { name: "Edit questions", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "AI form controls" })).toBeVisible();
  await page.getByLabel("AI preview zoom").selectOption("fit");
  await expect.poll(async () => (await input.boundingBox())!.height).toBeLessThan(readable!.height);
  await page.getByLabel("AI preview zoom").selectOption("readable");
  await page.getByRole("button", { name: "Back to design controls", exact: true }).click();
  await expect(page.getByLabel("Design preview zoom")).toHaveValue("readable");
  await expect(page.locator(".studio-preview-device")).toHaveCSS("zoom", "1");
  expect(
    (await page.locator(".studio-preview-device .professional-input").first().boundingBox())!
      .height,
  ).toBeGreaterThanOrEqual(44);
  expect(f.saveInputs).toHaveLength(0);
  expect(f.presetInputs).toHaveLength(0);
});

test("dashboard form options remain readable in dark mode with mouse and keyboard focus", async ({
  page,
}) => {
  await setup(page);
  const dashboardForm = {
    ...form,
    hasPassword: false,
    isArchived: false,
    expiresAt: null,
    responseCount: 0,
  };
  await page.route("**/trpc/form.getUserForms**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        result: {
          data: {
            forms: [dashboardForm],
            total: 1,
          },
        },
      }),
    }),
  );
  await page.goto("/dashboard");
  await page.getByLabel("Website appearance").selectOption("dark");
  const trigger = page.getByRole("button", { name: "Actions for Original form", exact: true });
  await trigger.click();
  const menu = page.getByRole("menu");
  const labels = [
    "Edit form",
    "Settings",
    "Responses",
    "Analytics",
    "Open form",
    "Duplicate form",
    "Publish",
    "Archive form",
  ];
  const contrast = async () =>
    menu.evaluate((element) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      const luminance = (color: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
          const n = value / 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        });
        return r! * 0.2126 + g! * 0.7152 + b! * 0.0722;
      };
      return [...element.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) => {
        let parent: HTMLElement | null = item;
        let background = "";
        while (parent) {
          background = getComputedStyle(parent).backgroundColor;
          if (background !== "rgba(0, 0, 0, 0)" && background !== "transparent") break;
          parent = parent.parentElement;
        }
        const foreground = luminance(getComputedStyle(item).color),
          surface = luminance(background);
        return {
          label: item.textContent?.trim(),
          ratio: (Math.max(foreground, surface) + 0.05) / (Math.min(foreground, surface) + 0.05),
        };
      });
    });
  for (const label of labels) {
    const item = menu.getByRole("menuitem", { name: label, exact: true });
    await expect(item).toBeVisible();
    await expect(item).toBeEnabled();
  }
  for (const item of await contrast()) expect(item.ratio, item.label).toBeGreaterThanOrEqual(4.5);
  await menu.getByRole("menuitem", { name: "Settings", exact: true }).hover();
  for (const item of await contrast())
    expect(item.ratio, `hover: ${item.label}`).toBeGreaterThanOrEqual(4.5);
  await page.keyboard.press("ArrowDown");
  for (const item of await contrast())
    expect(item.ratio, `keyboard: ${item.label}`).toBeGreaterThanOrEqual(4.5);
  await menu.screenshot({ path: "tmp/dashboard-menu-dark.png" });
  await page.keyboard.press("Escape");
  dashboardForm.status = "published";
  await page.reload();
  await trigger.click();
  await expect(menu.getByRole("menuitem", { name: "Unpublish", exact: true })).toBeVisible();
  for (const item of await contrast()) expect(item.ratio, item.label).toBeGreaterThanOrEqual(4.5);
  await page.keyboard.press("Escape");
  await page.getByLabel("Website appearance").selectOption("light");
  await trigger.click();
  for (const item of (await contrast()).filter((item) =>
    labels.slice(0, 6).includes(item.label || ""),
  ))
    expect(item.ratio, `light: ${item.label}`).toBeGreaterThanOrEqual(4.5);
  await page.keyboard.press("Escape");
});

test("the workspace loads, filters by keyboard, and carries the brief into AI Studio", async ({
  page,
}) => {
  const fixture = await setup(page, { direct: true });
  const list = deferred();
  const createInputs: unknown[] = [];
  const json = (data: unknown) => ({ json: { result: { data } } });
  await page.route("**/trpc/form.getWorkspaceOverview**", (route) =>
    route.fulfill(json({ forms: 1, published: 0, responses: 0 })),
  );
  await page.route("**/trpc/form.getUserForms**", async (route) => {
    await list.promise;
    const input = JSON.parse(new URL(route.request().url()).searchParams.get("input") ?? "{}");
    const forms =
      input.status === "published" || input.search
        ? []
        : [{ ...form, createdAt: "2026-11-11T00:00:00.000Z", responseCount: 0 }];
    await route.fulfill(json({ forms, total: forms.length }));
  });
  await page.route("**/trpc/form.createForm", (route) => {
    createInputs.push(route.request().postDataJSON());
    return route.fulfill(json({ id: formId }));
  });
  await page.goto("/dashboard");
  await expect(page.getByText("Loading forms…", { exact: true })).toBeAttached();
  list.resolve();
  await expect(page.getByRole("link", { name: "Original form", exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "All forms" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Published" })).toBeChecked();
  await expect(page.getByText("No forms with this status")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("searchbox", { name: "Search forms" }).fill("nonexistent");
  await expect(page.getByText("No matching forms")).toBeVisible();

  const brief = "A three-step printmaking workshop signup with Midnight and Lime colours";
  await page.getByLabel("Describe your form").fill(brief);
  await page.getByRole("button", { name: "Draft form" }).click();
  const dialog = page.getByRole("dialog", { name: "Start in AI Studio" });
  await dialog.getByLabel("Form title").fill("Printmaking signup");
  await dialog.getByRole("button", { name: "Open AI Studio" }).click();
  await expect(page.getByLabel("AI instructions")).toHaveValue(brief);
  expect(createInputs).toEqual([
    expect.objectContaining({
      title: "Printmaking signup",
      themeName: "custom",
      designTemplate: "midnight-lime",
    }),
  ]);
  expect(fixture.generateInputs).toHaveLength(0);
});

test("the UI SDK sign-in fields send credentials and return to AI creation", async ({ page }) => {
  const credentials: unknown[] = [];
  await page.route("**/trpc/**", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (name === "auth.me") {
      const signedIn = Boolean(route.request().headers().authorization);
      return route.fulfill({
        json: {
          result: {
            data: signedIn ? { id: form.userId, name: "Test User", emailVerified: true } : null,
          },
        },
      });
    }
    if (name === "auth.login") {
      credentials.push(route.request().postDataJSON());
      return route.fulfill({
        json: {
          result: {
            data: {
              token: "test-login-token",
              user: { name: "Test User", email: "hello@example.test", avatar: null, role: "user" },
            },
          },
        },
      });
    }
    return route.fulfill({ json: { result: { data: [] } } });
  });
  await page.goto("/dashboard?create=true&ai=true");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email address").fill("hello@example.test");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("example-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?create=true&ai=true$/);
  await expect(page.getByRole("dialog", { name: "Start in AI Studio" })).toBeVisible({
    timeout: 15000,
  });
  expect(credentials).toEqual([{ email: "hello@example.test", password: "example-password" }]);
});

test("website appearance persists while the form canvas keeps its own colours", async ({
  page,
}) => {
  await setup(page);
  const canvas = page.locator(".ai-studio .custom-form");
  const before = await canvas.evaluate((element) => ({
    color: getComputedStyle(element).color,
    background: getComputedStyle(element).backgroundColor,
  }));
  await page.getByLabel("Website appearance").selectOption("dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
  const after = await canvas.evaluate((element) => ({
    color: getComputedStyle(element).color,
    background: getComputedStyle(element).backgroundColor,
  }));
  expect(after).toEqual(before);
  await expect(page.locator(".ai-controls")).toHaveCSS("background-color", "rgb(23, 29, 25)");
  await page.screenshot({ path: "tmp/ai-studio-dark.png" });
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByLabel("Website appearance")).toHaveValue("dark");
  await page.getByLabel("Website appearance").selectOption("light");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByLabel("Website appearance").selectOption("system");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("dark appearance covers the home and sign-in pages on desktop and mobile", async ({
  page,
}) => {
  await page.route("**/trpc/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result: { data: [] } }),
    }),
  );
  await page.goto("/");
  await page.getByLabel("Website appearance").selectOption("dark");
  await expect(page.locator(".marketing-site")).toHaveCSS("background-color", "rgb(17, 21, 19)");
  await page.screenshot({ path: "tmp/home-dark-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("Website appearance")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: "tmp/home-dark-mobile.png" });
  await page.goto("/login");
  await expect(page.locator(".auth-page")).toHaveCSS("background-color", "rgb(23, 29, 25)");
  await expect(page.getByLabel("Website appearance")).toHaveValue("dark");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: "tmp/login-dark-mobile.png" });
  await page.getByLabel("Website appearance").selectOption("light");
  await expect(page.locator(".auth-page")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});
test("unconfigured connection is explained and generation disabled", async ({ page }) => {
  await setup(page, { configured: false, direct: true });
  await describe(page);
  await expect(page.getByText("AI connection needed")).toBeVisible();
  await expect(page.getByRole("button", { name: /Generate/ })).toBeDisabled();
});
test("clarification must be answered before saving", async ({ page }) => {
  const f = await setup(page);
  f.generateMode = "clarification";
  await describe(page);
  await page.getByRole("button", { name: "Generate form" }).click();
  await expect(page.locator(".ai-notice").getByText("Who is the audience?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as new draft" })).toBeDisabled();
  await page.getByRole("button", { name: "Answer in the prompt" }).click();
  await page.getByLabel("AI instructions").fill("New employees");
  await page.getByRole("button", { name: "Update with AI" }).click();
  await expect(page.getByRole("button", { name: "Apply draft" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as new draft" })).toBeEnabled();
  expect(f.generateInputs[1].prompt).toBe("New employees");
  expect(f.generateInputs[1].currentProposal.clarification).toBe("Who is the audience?");
  expect(f.generateInputs[1].clarificationContext).toEqual({
    request: "A fictional onboarding form",
    question: "Who is the audience?",
  });
});

test("AI tools support keyboard navigation and preview the flow saved with the draft", async ({
  page,
}) => {
  const f = await setup(page);
  const assistant = page.getByRole("tab", { name: "AI assistant" });
  const design = page.getByRole("tab", { name: "Design", exact: true });
  await assistant.focus();
  await assistant.press("End");
  await expect(design).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Design" })).toBeVisible();
  await design.press("ArrowLeft");
  await page.getByRole("button", { name: "Add a question" }).click();
  await design.click();
  await page.getByLabel("Respondent flow").selectOption("step");
  const preview = page.locator(".ai-preview-device");
  await expect(preview.getByText("Original question", { exact: true })).toBeVisible();
  await expect(preview.getByText("New question", { exact: true })).toHaveCount(0);
  await preview.getByRole("button", { name: /Next/ }).click();
  await expect(preview.getByText("New question", { exact: true })).toBeVisible();
  await preview.getByRole("button", { name: "Back" }).click();
  await expect(preview.getByText("Original question", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect.poll(() => f.saveInputs[0]?.proposal.isMultiPage).toBe(true);
});

test("dismissing a clarification restores the previous working draft", async ({ page }) => {
  const f = await setup(page);
  f.generateMode = "clarification";
  await describe(page);
  await page.getByRole("button", { name: "Generate form" }).click();
  await expect(page.getByRole("button", { name: "Discard proposal" })).toBeVisible();
  await page.getByRole("button", { name: "Discard proposal" }).click();
  await expect(
    page.locator(".ai-preview-device").getByText("Original question", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".ai-notice")).toHaveCount(0);
});

test("a logo uploaded in the chat stays on the preview and the saved AI draft", async ({
  page,
}) => {
  const f = await setup(page);
  const picker = page.getByLabel("Form logo file");
  const preview = page.locator(".ai-preview-device .custom-brand-header img");
  await picker.setInputFiles({
    name: "bad.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(page.getByText(/Choose a PNG/)).toBeVisible();
  const logo =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S3sAAAAASUVORK5CYII=";
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload logo" }).click();
  await (
    await chooser
  ).setFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(logo, "base64") });
  await expect(page.getByRole("button", { name: "Replace logo" })).toBeVisible();
  await expect(preview).toHaveAttribute("src", `data:image/png;base64,${logo}`);
  await generate(page);
  await expect(preview).toHaveAttribute("src", `data:image/png;base64,${logo}`);
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect
    .poll(() => f.saveInputs[0]?.proposal.design.brand.logo)
    .toBe(`data:image/png;base64,${logo}`);
  await page.getByRole("button", { name: "Remove form logo" }).click();
  await expect(preview).toHaveCount(0);
});
test("mobile layout has no page overflow and supports conditional preview", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await questions(page);
  await page.getByRole("button", { name: "Add a question" }).click();
  const cards = page.locator(".ai-question-editor");
  await cards.nth(0).locator("summary").click();
  await cards.nth(0).getByLabel("Answer type").selectOption("checkbox");
  await cards.nth(1).locator("summary").click();
  await cards.nth(1).getByLabel("Show this question when").selectOption(fieldId);
  await cards.nth(1).getByLabel("Answer equals").selectOption("true");
  await page.getByRole("button", { name: "Mobile", exact: true }).click();
  const preview = page.locator(".ai-preview-device.mobile");
  await expect(preview).toBeVisible();
  await expect(preview.getByText("New question")).toHaveCount(0);
  await preview.getByRole("checkbox").check();
  await expect(preview.getByText("New question")).toBeVisible();
  const composer = page.getByLabel("AI instructions");
  await composer.scrollIntoViewIfNeeded();
  await expect(composer).toBeInViewport();
  await page.screenshot({ path: "tmp/ai-ux-mobile.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByRole("tab", { name: "Design", exact: true }).click();
  await composer.scrollIntoViewIfNeeded();
  await expect(composer).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("manual question edits are sent to AI without applying or saving first", async ({ page }) => {
  const f = await setup(page);
  await generate(page);
  await page.locator(".editable-form-preview-question").first().hover();
  await page.getByRole("button", { name: "Edit Generated question" }).click();
  await expect(page.getByLabel("Question", { exact: true })).toBeFocused();
  await page.getByLabel("Question", { exact: true }).fill("Manually revised question");
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await expect(page.getByRole("tab", { name: /Questions \(/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByLabel("AI instructions")).toBeFocused();
  const composer = page.getByLabel("AI instructions");
  await expect(composer).toBeVisible();
  await composer.fill("Make the question friendlier");
  await composer.press("Control+Enter");
  await expect.poll(() => f.generateInputs.length).toBe(2);
  expect(f.generateInputs[1].currentProposal.questions[0].label).toBe("Manually revised question");
  await expect(page.getByLabel("Question", { exact: true })).toHaveValue("AI refined question");
  await page.getByRole("button", { name: "Apply draft" }).click();
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect(page.getByRole("link", { name: /Open saved draft/ })).toBeVisible();
  expect(f.saveInputs[0].proposal.questions[0].label).toBe("AI refined question");
});

test("composer stays visible across editing panels and preserves new typing while waiting", async ({
  page,
}) => {
  const f = await setup(page);
  await questions(page);
  const composer = page.getByLabel("AI instructions");
  await expect(composer).toBeVisible();
  await page.getByRole("tab", { name: "Design", exact: true }).click();
  await expect(composer).toBeVisible();
  f.generateMode = "delay";
  await composer.fill("Create an onboarding form");
  await page.getByRole("button", { name: "Generate form", exact: true }).click();
  await composer.fill("Add a question about accessibility next");
  f.releaseGenerate();
  await expect(page.getByRole("button", { name: "Apply draft" })).toBeVisible();
  await expect(composer).toHaveValue("Add a question about accessibility next");
  await page.getByRole("button", { name: "Update with AI" }).click();
  await expect.poll(() => f.generateInputs.length).toBe(2);
  await expect(composer).toHaveValue("");
});

test("Google sign-in continues on the local callback origin", async ({ page }) => {
  let exchangedCode = false;
  let googleState = "";
  await page.route("**/trpc/**", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    let data: unknown = [];
    if (name === "auth.getSupportedAuthenticationProviders") {
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      auth.searchParams.set("redirect_uri", "http://localhost:3000/auth/callback/google");
      data = [
        {
          provider: "GOOGLE_OAUTH",
          displayName: "Google",
          displayText: "Sign in with Google",
          authUrl: auth.toString(),
        },
      ];
    } else if (name === "auth.loginWithGoogleCode") {
      exchangedCode = route.request().postDataJSON().code === "fake-code";
      data = {
        token: "google-test-token",
        user: {
          id: "44444444-4444-4444-8444-444444444444",
          name: "Test User",
          email: "test@example.test",
          avatar: null,
          role: "user",
        },
      };
    } else if (name === "auth.me") {
      data = {
        id: "44444444-4444-4444-8444-444444444444",
        name: "Test User",
        email: "test@example.test",
        avatar: null,
        role: "user",
        emailVerified: true,
      };
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result: { data } }),
    });
  });
  await page.route("https://accounts.google.com/**", async (route) => {
    const auth = new URL(route.request().url());
    googleState = auth.searchParams.get("state") ?? "";
    const callback = new URL(auth.searchParams.get("redirect_uri")!);
    callback.searchParams.set("state", googleState);
    callback.searchParams.set("code", "fake-code");
    await route.fulfill({ status: 302, headers: { location: callback.toString() } });
  });
  await page.goto("http://127.0.0.1:3000/login");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL("http://localhost:3000/dashboard");
  expect(googleState).toMatch(/^[0-9a-f]{64}$/);
  expect(exchangedCode).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("axeform_auth_token"))).toBe(
    "google-test-token",
  );
});

test("AI Studio follow-up blocks work offline, undo and save real branching logic", async ({
  page,
}) => {
  const f = await setup(page, { configured: false });
  await page.getByText("Insert a conditional follow-up").click();
  const rsvp = page.getByRole("button", { name: /Event RSVP.*Yes/ });
  await rsvp.click();
  await expect(page.getByRole("tab", { name: /Questions \(3\)/ })).toBeVisible();
  await page.getByRole("button", { name: "Undo draft change" }).click();
  await expect(page.getByRole("tab", { name: /Questions \(1\)/ })).toBeVisible();
  await page.getByRole("button", { name: "Redo draft change" }).click();
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect.poll(() => f.saveInputs.length).toBe(1);
  const [, parent, child] = f.saveInputs[0].proposal.questions;
  expect(child.validation.logic).toEqual({ fieldId: parent.key, value: parent.options[0].value });
  expect(child.validation.min).toBe(1);
  expect(f.generateInputs).toHaveLength(0);
});
test("AI Studio targeted rewrite keeps draft title, logic and unsent instructions", async ({
  page,
}) => {
  const f = await setup(page);
  await describe(page);
  await questions(page);
  await page.getByRole("button", { name: "Rewrite just this question" }).click();
  await expect(page.getByRole("button", { name: "Apply draft" })).toBeVisible();
  await expect(page.getByLabel("AI instructions")).toHaveValue("A fictional onboarding form");
  await expect(page.getByLabel("Form title")).toHaveValue("Original form");
  await expect(page.getByLabel("Question", { exact: true })).toHaveValue("Generated question");
  expect(f.generateInputs[0].mode).toBe("questions");
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect.poll(() => f.saveInputs.length).toBe(1);
  expect(f.saveInputs[0].proposal.questions[0]).toEqual({
    ...original,
    label: "Generated question",
  });
});
test("AI Studio translates into the chosen language and turns checks into editable instructions", async ({
  page,
}) => {
  await setup(page);
  await page.getByText("Audience, language & tone", { exact: true }).click();
  await page.getByLabel("Language", { exact: true }).fill("Gujarati");
  await page.getByRole("button", { name: "Translate form" }).click();
  await expect(page.getByLabel("AI instructions")).toHaveValue(/into Gujarati/);
  await page.getByRole("button", { name: /Quality .*Grade/ }).click();
  await page.getByRole("button", { name: "Add fix to instructions" }).first().click();
  await expect(page.getByLabel("AI instructions")).toHaveValue(
    /into Gujarati[\s\S]*Keep unrelated questions/,
  );
});

test("answer-specific AI follow-ups replay the selected answer and save only the intended change", async ({
  page,
}) => {
  const f = await setup(page);
  await questions(page);
  await page.getByRole("combobox", { name: "Answer type", exact: true }).selectOption("checkbox");
  await page.getByRole("combobox", { name: "With this answer" }).selectOption({ label: "Checked" });
  await page.getByRole("button", { name: "Suggest with AI" }).click();
  await expect(page.getByRole("button", { name: "Apply draft" })).toBeVisible();
  const preview = page.locator(".ai-preview-device");
  await expect(preview.getByText("Which topic should we cover?")).toHaveCount(0);
  await page.getByRole("button", { name: "Replay path" }).click();
  await expect(preview.getByRole("checkbox")).toBeChecked();
  await expect(preview.getByText("Which topic should we cover?", { exact: true })).toBeVisible();
  await expect(preview.getByText("Path target")).toBeVisible();
  await page.getByRole("button", { name: "Clear sample answers" }).click();
  await expect(preview.getByText("Which topic should we cover?")).toHaveCount(0);
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect.poll(() => f.saveInputs.length).toBe(1);
  const saved = f.saveInputs[0].proposal;
  expect(saved.title).toBe("Original form");
  expect(saved.questions[0].label).toBe("Original question");
  expect(saved.questions[1]).toMatchObject({
    type: "long_text",
    required: false,
    validation: { logic: { fieldId, value: true } },
  });
  expect(f.generateInputs[0].preferences.questionCount).toBe(2);
});
test("selective review can revert a title without dropping the AI question", async ({ page }) => {
  const f = await setup(page);
  await generate(page);
  await page.getByRole("button", { name: "Review individual edits" }).click();
  await page.getByRole("button", { name: "Revert title", exact: true }).click();
  await expect(page.getByRole("button", { name: "Revert title", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo draft change" }).click();
  await expect(page.getByRole("button", { name: "Revert title", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Redo draft change" }).click();
  await page.getByRole("button", { name: "Apply draft" }).click();
  await page.getByRole("button", { name: "Save as new draft" }).click();
  await expect.poll(() => f.saveInputs.length).toBe(1);
  expect(f.saveInputs[0].proposal.title).toBe("Original form");
  expect(f.saveInputs[0].proposal.questions[0].label).toBe("Generated question");
});
test("manual follow-ups work without a provider in step mode on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const f = await setup(page, { configured: false });
  await questions(page);
  await page.getByRole("combobox", { name: "Answer type", exact: true }).selectOption("rating");
  await page.getByRole("combobox", { name: "With this answer" }).selectOption({ label: "2 / 5" });
  await expect(page.getByRole("button", { name: "Suggest with AI" })).toBeDisabled();
  await page.getByRole("button", { name: "Add manually" }).click();
  await page.getByRole("tab", { name: "Design", exact: true }).click();
  await page.getByLabel("Respondent flow").selectOption("step");
  await page.getByRole("button", { name: /Test paths/ }).click();
  await page.getByRole("button", { name: "Replay path" }).click();
  await expect(page.locator(".ai-preview-device").getByText("Path target")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(f.generateInputs).toHaveLength(0);
});
