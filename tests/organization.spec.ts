import { test, expect } from "@playwright/test";

test("site admin creates a team, delegates access, shares a form and revokes the grant", async ({
  page,
}) => {
  const email = "lead@example.test";
  const person = {
    id: "lead",
    email,
    name: "Team lead",
    admin: false,
    until: null as string | null,
  };
  let created = false,
    added = false,
    shared = false;
  const form = { id: "form", title: "Project proposals", owner: "Alex", status: "draft" };
  await page.addInitScript(() => localStorage.setItem("axeform_auth_token", "test-session"));
  await page.route("**/trpc/**", async (route) => {
    const request = route.request();
    const method = new URL(request.url()).pathname.split("/").pop();
    let data: unknown = [];
    switch (method) {
      case "auth.me":
        data = { role: "admin", emailVerified: true, name: "Alex" };
        break;
      case "organization.list":
        data = {
          site: true,
          organizations: created ? [{ id: "org", name: "Robotics club", role: "Site admin" }] : [],
        };
        break;
      case "organization.create":
        expect(request.postDataJSON().name).toBe("Robotics club");
        created = true;
        data = { id: "org" };
        break;
      case "organization.details":
        data = {
          canGrant: true,
          canManage: true,
          people: added ? [person] : [],
          shared: shared ? [form] : [],
          available: shared ? [] : [form],
          history: [
            {
              id: "evt",
              description: "Created the organization",
              actor: "Alex",
              createdAt: new Date().toISOString(),
            },
          ],
        };
        break;
      case "organization.setAccess": {
        const body = request.postDataJSON();
        expect(body.email).toBe(email);
        expect(body.organizationId).toBe("org");
        added = true;
        person.admin = body.role === "admin";
        if (person.admin) expect(body.duration).toBe("hour");
        person.until = person.admin ? new Date(Date.now() + 3600000).toISOString() : null;
        data = { success: true };
        break;
      }
      case "organization.share":
        shared = request.postDataJSON().shared;
        data = { success: true };
        break;
    }
    return route.fulfill({ json: { result: { data } } });
  });
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/dashboard/organizations");
  await page.getByLabel("Organization name").fill("Robotics club");
  await page.getByRole("button", { name: "Create organization" }).click();
  await page.getByLabel("Account email").fill(email);
  await page.getByRole("combobox", { name: "Role", exact: true }).selectOption("admin");
  await page.getByRole("button", { name: "Grant admin access" }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Your forms", exact: true }).selectOption("form");
  await page.getByRole("button", { name: "Share form" }).click();
  await expect(page.getByRole("link", { name: "Responses", exact: true })).toHaveAttribute(
    "href",
    "/dashboard/forms/form/responses",
  );
  await expect(page.getByText(/Until /).first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Revoke admin" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Revoke admin" }).click();
  await expect(page.getByRole("button", { name: "Revoke admin" })).toHaveCount(0);
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  expect(person.admin).toBe(false);
});

test("a member with a stale cached site role only sees their own sharing controls", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("axeform_auth_token", "test-session");
    localStorage.setItem("axeform_user_role", "admin");
  });
  const adminQueries: string[] = [];
  await page.route("**/trpc/**", async (route) => {
    const method = new URL(route.request().url()).pathname.split("/").pop()!;
    if (method.startsWith("admin.")) adminQueries.push(method);
    const fixtures: Record<string, unknown> = {
      "auth.me": { role: "user", emailVerified: true, name: "Member" },
      "organization.list": {
        site: false,
        organizations: [{ id: "club", name: "Film club", role: "Member" }],
      },
      "organization.details": {
        canGrant: false,
        canManage: false,
        people: [],
        shared: [],
        available: [],
        history: [],
      },
    };
    return route.fulfill({ json: { result: { data: fixtures[method] ?? [] } } });
  });
  await page.goto("/dashboard/admin");
  await expect(page).toHaveURL(/dashboard\/organizations$/);
  await expect(page.getByText("Forms you share", { exact: false })).toBeVisible();
  await expect(page.getByText("Access history")).toHaveCount(0);
  await expect(page.getByLabel("Account email")).toHaveCount(0);
  expect(adminQueries).toEqual([]);
});
