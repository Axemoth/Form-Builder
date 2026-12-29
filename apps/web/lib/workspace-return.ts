const returnKey = "axeform_workspace_return";

export function workspacePath(value: string | null) {
  if (!value || !/^\/dashboard(?:[/?#]|$)/.test(value)) return null;
  const url = new URL(value, "https://workspace.invalid");
  if (!/^\/dashboard(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}

export function rememberWorkspaceReturn() {
  const url = new URL(window.location.href);
  const path = workspacePath(url.pathname + url.search + url.hash);
  if (!path) return;
  try {
    sessionStorage.setItem(returnKey, path);
  } catch {
    // Signing in still works if session storage is unavailable.
  }
}

export function takeWorkspaceReturn() {
  try {
    const path = sessionStorage.getItem(returnKey);
    sessionStorage.removeItem(returnKey);
    return workspacePath(path) ?? "/dashboard";
  } catch {
    // The default dashboard works without session storage.
  }
  return "/dashboard";
}
