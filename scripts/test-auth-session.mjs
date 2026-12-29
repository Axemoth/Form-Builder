import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "../apps/web/node_modules/@tanstack/react-query/build/modern/index.js";
import { replaceAuthSession, clearRejectedSession, retryWorkspaceQuery } from "../apps/web/lib/auth-session.ts";
import { workspacePath } from "../apps/web/lib/workspace-return.ts";

function storage() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
}

test("one expired request clears only its own session and never retries authorization failures", () => {
  const store = storage();
  store.setItem("axeform_auth_token", "current");
  store.setItem("axeform_user_name", "Current user");
  assert.equal(clearRejectedSession(store, "old"), false);
  assert.equal(store.getItem("axeform_auth_token"), "current");
  assert.equal(clearRejectedSession(store, "current"), true);
  assert.equal(clearRejectedSession(store, "current"), false);
  assert.equal(store.getItem("axeform_user_name"), null);
  assert.equal(retryWorkspaceQuery(0, { data: { code: "UNAUTHORIZED" } }), false);
  assert.equal(retryWorkspaceQuery(0, { data: { httpStatus: 401 } }), false);
  assert.equal(retryWorkspaceQuery(0, { data: { httpStatus: 503 } }), true);
  assert.equal(retryWorkspaceQuery(2, new Error("network")), false);
});

test("sign-in may resume a local form editor but never leave the dashboard", () => {
  const editor = "/dashboard/forms/abc-123/edit?tab=design#preview";
  assert.equal(workspacePath(editor), editor);
  for (const path of ["//example.com", "/dashboard/../login", "/dashboard-other", "/dashboard/%2e%2e/"]) {
    assert.equal(workspacePath(path), null);
  }
});

test("switching accounts clears cached private data and cancels in-flight queries", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const store = storage();
  store.setItem("axeform_auth_token", "account-a");
  client.setQueryData(["private", "forms"], ["account-a form"]);
  let finish;
  const pending = client
    .fetchQuery({
      queryKey: ["private", "responses"],
      queryFn: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    })
    .catch(() => {});
  await replaceAuthSession(client, store, {
    token: "account-b",
    user: { name: "B", email: "b@example.com", avatar: null, role: "user" },
  });
  finish(["account-a response"]);
  await pending;
  assert.equal(client.getQueryData(["private", "forms"]), undefined);
  assert.equal(client.getQueryData(["private", "responses"]), undefined);
  assert.equal(store.getItem("axeform_auth_token"), "account-b");
  assert.equal(store.getItem("axeform_user_name"), "B");
  await replaceAuthSession(client, store, null);
  assert.equal(store.getItem("axeform_auth_token"), null);
  assert.equal(store.getItem("axeform_user_name"), null);
});
