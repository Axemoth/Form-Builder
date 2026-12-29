import assert from "node:assert/strict";
import test from "node:test";
import {
  createGoogleAuthorizationUrl,
  consumeGoogleOAuthState,
  localGoogleContinuation,
  restoreGoogleWorkspaceReturn,
} from "../apps/web/lib/google-oauth-state.ts";

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("Google authorization preserves parameters and consumes the matching state once", () => {
  const store = storage();
  const url = new URL(
    createGoogleAuthorizationUrl("https://accounts.google.com/auth?client_id=abc", "nonce", store),
  );
  assert.equal(url.searchParams.get("client_id"), "abc");
  assert.equal(url.searchParams.get("state"), "nonce");
  assert.equal(consumeGoogleOAuthState("nonce", store), true);
  assert.equal(consumeGoogleOAuthState("nonce", store), false);
});

test("Google callback rejects missing or mismatched state and clears it", () => {
  const store = storage();
  createGoogleAuthorizationUrl("https://accounts.google.com/auth", "nonce", store);
  assert.equal(consumeGoogleOAuthState("other", store), false);
  assert.equal(consumeGoogleOAuthState("nonce", store), false);
  createGoogleAuthorizationUrl("https://accounts.google.com/auth", "nonce", store);
  assert.equal(consumeGoogleOAuthState(null, store), false);
});

test("local origin transfer preserves the workspace return and keeps OAuth state on the callback origin", () => {
  const auth =
    "https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=" +
    encodeURIComponent("http://localhost:3000/auth/callback/google");
  const destination = new URL(
    localGoogleContinuation(auth, "http://127.0.0.1:3000/login", "/dashboard?create=true"),
  );
  assert.equal(destination.origin, "http://localhost:3000");
  assert.equal(destination.pathname, "/login");
  assert.equal(destination.searchParams.get("google"), "continue");
  const store = storage();
  restoreGoogleWorkspaceReturn(destination.searchParams.get("return"), store);
  assert.equal(store.getItem("axeform_workspace_return"), "/dashboard?create=true");
  assert.equal(localGoogleContinuation(auth, destination.href, ""), null);
  createGoogleAuthorizationUrl(auth, "nonce", store);
  assert.equal(consumeGoogleOAuthState("nonce", store), true);
});

test("origin transfer rejects nonlocal destinations and unsafe workspace paths", () => {
  const auth = (redirect) =>
    "https://accounts.google.com/auth?redirect_uri=" + encodeURIComponent(redirect);
  assert.equal(
    localGoogleContinuation(
      auth("https://evil.example/callback"),
      "http://127.0.0.1:3000/login",
      "",
    ),
    null,
  );
  assert.equal(
    localGoogleContinuation(
      auth("http://localhost:3000/callback"),
      "https://app.example/login",
      "",
    ),
    null,
  );
  const store = storage();
  restoreGoogleWorkspaceReturn("//evil.example/dashboard?create=true", store);
  assert.equal(store.getItem("axeform_workspace_return"), null);
});
