const BEARER_KEY = "grok-auth.bearer-token";

function tokenFromBody(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const row = data as { token?: unknown; session?: { token?: unknown } | null };
  if (typeof row.token === "string" && row.token) return row.token;
  if (typeof row.session?.token === "string" && row.session.token) return row.session.token;
  return "";
}

/** The preview iframe cannot keep the session cookie. Persist the token the auth API returns instead. */
export function installSessionBridge(): void {
  if (typeof window === "undefined") return;
  const flag = window as Window & { __lifeosSessionBridge?: boolean };
  if (flag.__lifeosSessionBridge) return;
  flag.__lifeosSessionBridge = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await original(input, init);
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes("/api/auth/")) return response;
      const headerToken = response.headers.get("set-auth-token");
      let token = headerToken && !headerToken.includes(".") ? headerToken : "";
      if (!token) {
        const bodyToken = tokenFromBody(await response.clone().json().catch(() => null));
        token = bodyToken;
      }
      if (!token && headerToken) token = headerToken;
      if (token) window.sessionStorage.setItem(BEARER_KEY, token);
    } catch {
      /* storage or header access can fail in a locked-down frame */
    }
    return response;
  };
}

installSessionBridge();
