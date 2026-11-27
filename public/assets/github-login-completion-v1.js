async function completeGithubLogin() {
  const callback = new URL(window.location.href);
  const code = callback.searchParams.get("code");
  const state = callback.searchParams.get("state");
  window.history.replaceState(null, "", callback.pathname);

  // The lock spans cookie receipt. A second copy of this document submits
  // only after the first response's session cookie is available.
  const destination = await navigator.locks.request("chile3x:github-login-completion:v1", async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 35000);
    try {
      const response = await fetch(callback.pathname, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        referrerPolicy: "origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, state }),
        signal: controller.signal,
      });
      const result = response.ok ? await response.json() : null;
      const path = result?.redirectTo;
      if (typeof path !== "string" || !path.startsWith("/admin")) throw new Error("No se recibió el resultado del acceso.");
      const target = new URL(path, window.location.origin);
      if (target.origin !== window.location.origin || (target.pathname !== "/admin" && !target.pathname.startsWith("/admin/"))) {
        throw new Error("No se pudo abrir el panel.");
      }
      return target.href;
    } finally {
      window.clearTimeout(timeout);
    }
  });
  window.location.replace(destination);
}

void completeGithubLogin().catch(() => {
  const progress = document.getElementById("github-login-progress");
  if (progress) progress.textContent = "El navegador no pudo completar el acceso. Puedes iniciar sesión nuevamente.";
});
