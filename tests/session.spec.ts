import { test, expect } from "@playwright/test";

test("an expired workspace session prompts once before loading private data", async ({ page }) => {
  await page.addInitScript(() => {
    if (!location.pathname.startsWith("/dashboard")) return;
    localStorage.setItem("axeform_auth_token", "expired-test-session");
    localStorage.setItem("axeform_user_role", "admin");
  });
  const requests: string[] = [];
  await page.route("**/trpc/**", async route => {
    const procedure = new URL(route.request().url()).pathname.split("/").pop()!;
    requests.push(procedure);
    if (procedure === "auth.getSupportedAuthenticationProviders")
      return route.fulfill({ json: { result: { data: [] } } });
    return route.fulfill({
      status: 401,
      json: { error: { message: "Session expired", code: -32001,
        data: { code: "UNAUTHORIZED", httpStatus: 401 } } },
    });
  });
  await page.goto("/dashboard/suites");
  await expect(page).toHaveURL(/\/login\?session=expired$/);
  await expect(page.getByText(/Your session ended/)).toBeVisible();
  expect(requests.filter(name => name !== "auth.getSupportedAuthenticationProviders")).toEqual(["auth.me"]);
  expect(await page.evaluate(() => [
    localStorage.getItem("axeform_auth_token"), localStorage.getItem("axeform_user_role"),
    sessionStorage.getItem("axeform_workspace_return"),
  ])).toEqual([null, null, "/dashboard/suites"]);
});
