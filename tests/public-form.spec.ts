import { test, expect } from "@playwright/test";
import { DEFAULT_DESIGN } from "../packages/trpc/shared/design";

test("the Midnight & Lime homepage example validates and completes without submitting data", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let submissions = 0;
  await page.route("**/trpc/form.submitFormResponse**", (route) => {
    submissions++;
    return route.abort();
  });
  await page.goto("/");
  await page.getByRole("link", { name: "See an example" }).click();
  await expect(page.getByRole("heading", { name: "Design Workshop" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".professional-field-error")).toContainText("This field is required.");
  await page.getByLabel("Full name").fill("Example Attendee");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Email address").fill("attendee@example.test");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Saturday, 10:00 AM").check();
  await page.getByRole("button", { name: "Submit response" }).click();
  await expect(page.getByRole("heading", { name: "You’re on the list." })).toBeVisible();
  expect(submissions).toBe(0);
  await page.screenshot({ path: "tmp/midnight-demo-mobile.png" });
});

const first = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  hidden = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  consent = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
test("multi-page required answers validate and hidden questions do not block submission", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const submissions: any[] = [];
  const form = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    title: "Fictional test form",
    description: "",
    slug: "fictional",
    status: "published",
    themeName: "custom",
    themeConfig: DEFAULT_DESIGN,
    submitButtonText: "Submit response",
    successMessage: null,
    redirectUrl: null,
    requireEmail: false,
    notifyRespondent: false,
    isMultiPage: true,
    isPasswordProtected: false,
    passwordLocked: false,
    expired: false,
    responseLimitReached: false,
    fields: [
      {
        id: first,
        type: "multi_select",
        label: "Select attendance",
        required: true,
        order: 0,
        options: [
          { label: "Attending", value: "yes", order: 0 },
          { label: "Other", value: "other", order: 1 },
        ],
      },
      {
        id: hidden,
        type: "short_text",
        label: "Hidden required details",
        required: true,
        order: 1,
        validations: { logic: { fieldId: first, value: "other" } },
        options: [],
      },
      { id: consent, type: "checkbox", label: "Consent", required: true, order: 2, options: [] },
    ],
  };
  await page.route("**/trpc/**", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    let data: any = {};
    if (name === "form.getFormBySlug") data = form;
    else if (name === "form.submitFormResponse") {
      submissions.push(route.request().postDataJSON());
      data = {
        success: true,
        responseId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        message: "Submitted",
      };
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result: { data } }),
    });
  });
  await page.goto("/f/fictional");
  await expect(page.getByText("Select attendance")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".professional-field-error")).toContainText("This field is required.");
  await page.getByLabel("Attending").check();
  await expect(page.locator(".professional-field-error")).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("group", { name: /Consent/ })).toBeVisible();
  await expect(page.getByText("Hidden required details")).toHaveCount(0);
  await expect(page.locator(".professional-field-error")).toHaveCount(0);
  await page.getByRole("button", { name: "Submit response" }).click();
  await expect(page.locator(".professional-field-error")).toContainText("This field is required.");
  expect(submissions).toHaveLength(0);
  await page.getByLabel("I confirm").check();
  await page.getByRole("button", { name: "Submit response" }).click();
  await expect(page.getByText(DEFAULT_DESIGN.states.successHeading)).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(submissions[0].answers).toEqual(
    expect.arrayContaining([
      { fieldId: first, value: ["yes"] },
      { fieldId: consent, value: true },
    ]),
  );
  expect(submissions[0].answers.some((x: any) => x.fieldId === hidden)).toBe(false);
  expect(errors).toEqual([]);
});
