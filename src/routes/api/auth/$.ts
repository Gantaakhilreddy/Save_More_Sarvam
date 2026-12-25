import { createFileRoute } from "@tanstack/react-router";
import { getCookie } from "@tanstack/react-start/server";
import { auth, SESSION_TOKEN_COOKIE } from "@/lib/auth/server";

const TOKEN_HEADER = "set-auth-token";

function tokenFromSetCookie(headers: Headers): string {
  const cookies = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const prefix = `${SESSION_TOKEN_COOKIE}=`;
  for (const cookie of cookies) {
    if (!cookie.startsWith(prefix)) continue;
    const raw = cookie.slice(prefix.length).split(";")[0];
    if (raw) {
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return "";
}

function tokenFromJar(): string {
  try {
    return getCookie(SESSION_TOKEN_COOKIE) ?? "";
  } catch {
    return "";
  }
}

async function handle(request: Request): Promise<Response> {
  const res = await auth.handler(request);
  if (res.headers.get(TOKEN_HEADER)) return res;
  const token = tokenFromSetCookie(res.headers) || tokenFromJar();
  if (!token) return res;
  const headers = new Headers(res.headers);
  headers.set(TOKEN_HEADER, token);
  const exposed = headers.get("access-control-expose-headers") ?? "";
  if (!exposed.toLowerCase().includes(TOKEN_HEADER)) {
    headers.set("access-control-expose-headers", exposed ? `${exposed}, ${TOKEN_HEADER}` : TOKEN_HEADER);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
