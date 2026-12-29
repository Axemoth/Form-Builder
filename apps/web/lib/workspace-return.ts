const returnKey = "axeform_workspace_return";

export function rememberWorkspaceReturn() {
  const url = new URL(window.location.href);
  if (url.pathname !== "/dashboard" || url.searchParams.get("create") !== "true") return;
  try {
    sessionStorage.setItem(returnKey, url.pathname + url.search);
  } catch {
    // Signing in still works if session storage is unavailable.
  }
}

export function takeWorkspaceReturn() {
  try {
    const path = sessionStorage.getItem(returnKey);
    sessionStorage.removeItem(returnKey);
    if (path?.startsWith("/dashboard?")) return path;
  } catch {
    // The default dashboard works without session storage.
  }
  return "/dashboard";
}
