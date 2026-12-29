const STATE_KEY = "axeform_google_oauth_state";

export function createGoogleAuthorizationUrl(authUrl: string, state: string, storage: Storage) {
  storage.setItem(STATE_KEY, state);
  const url = new URL(authUrl);
  url.searchParams.set("state", state);
  return url.toString();
}

export function consumeGoogleOAuthState(state: string | null, storage: Storage) {
  const expectedState = storage.getItem(STATE_KEY);
  storage.removeItem(STATE_KEY);
  return !!state && !!expectedState && state === expectedState;
}

function isLoopback(url: URL) {
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  );
}

export function localGoogleContinuation(authUrl: string, currentUrl: string, returnPath: string) {
  const authorization = new URL(authUrl);
  const current = new URL(currentUrl);
  const callbackValue = authorization.searchParams.get("redirect_uri");
  if (
    authorization.protocol !== "https:" ||
    authorization.hostname !== "accounts.google.com" ||
    !callbackValue
  )
    return null;
  const callback = new URL(callbackValue);
  if (!isLoopback(current) || !isLoopback(callback) || current.origin === callback.origin)
    return null;
  const destination = new URL("/login", callback.origin);
  destination.searchParams.set("google", "continue");
  const safeReturn = safeWorkspaceReturn(returnPath);
  if (safeReturn) destination.searchParams.set("return", safeReturn);
  return destination.toString();
}

export function safeWorkspaceReturn(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  const url = new URL(value, "http://localhost");
  return url.origin === "http://localhost" &&
    url.pathname === "/dashboard" &&
    url.searchParams.get("create") === "true"
    ? url.pathname + url.search
    : null;
}

export function restoreGoogleWorkspaceReturn(value: string | null, storage: Storage) {
  const path = safeWorkspaceReturn(value);
  if (path) storage.setItem("axeform_workspace_return", path);
}
