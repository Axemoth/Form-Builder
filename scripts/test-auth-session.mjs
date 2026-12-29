import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "../apps/web/node_modules/@tanstack/react-query/build/modern/index.js";
import { replaceAuthSession } from "../apps/web/lib/auth-session.ts";

function storage() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
}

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
