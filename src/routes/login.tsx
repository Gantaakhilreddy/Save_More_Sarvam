import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Mark } from "@/components/life/mark";
import { Button, Field, TextInput } from "@/components/life/ui";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { mode: "in" | "up" } => ({
    mode: search.mode === "in" ? "in" : "up",
  }),
  component: LoginPage,
});

const BEARER_KEY = "grok-auth.bearer-token";

/** Preview iframes can't keep the session cookie. The auth API returns the same token in this header. */
function rememberSession(response: Response) {
  const token = response.headers.get("set-auth-token");
  if (!token || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(BEARER_KEY, token);
  } catch {
    /* storage unavailable */
  }
}

function friendlyAuthError(message: string | undefined, mode: "in" | "up"): string {
  const text = (message || "").toLowerCase();
  if (text.includes("already") || text.includes("exist")) return "That email already has an account. Sign in with the password you chose.";
  if (text.includes("invalid email or password") || text.includes("invalid password") || text.includes("credential")) {
    return "That email and password don't match.";
  }
  if (text.includes("origin")) return "This page couldn't start a secure sign-in. Refresh and try again.";
  if (message) return message;
  return mode === "up" ? "Couldn't create the account." : "Couldn't sign in. Check the email and password.";
}

function LoginPage() {
  const { mode: initialMode } = Route.useSearch();
  const { user, isPending } = useCurrentUserState();
  const [mode, setMode] = useState<"in" | "up">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!isPending && user) return <Navigate to="/home" />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes("@")) {
      setError("Enter a valid email.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const result = mode === "up"
        ? await authClient.signUp.email({
            email: cleanEmail,
            password,
            name: name.trim() || cleanEmail.split("@")[0] || "Friend",
            callbackURL: "/home",
            fetchOptions: { onSuccess: (ctx) => rememberSession(ctx.response) },
          })
        : await authClient.signIn.email({
            email: cleanEmail,
            password,
            callbackURL: "/home",
            fetchOptions: { onSuccess: (ctx) => rememberSession(ctx.response) },
          });
      if (result.error) {
        const message = friendlyAuthError(result.error.message, mode);
        if (mode === "up" && /already has an account/i.test(message)) setMode("in");
        setError(message);
        return;
      }
      const issued = result.data && "token" in result.data ? result.data.token : "";
      if (typeof issued === "string" && issued) {
        try {
          window.sessionStorage.setItem(BEARER_KEY, issued);
        } catch {
          /* ignore */
        }
      }
      const session = await authClient.getSession();
      if (!session.data?.user) {
        setError("That account exists, but this browser did not keep the sign-in. Try once more.");
        return;
      }
      window.location.assign("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function provider(providerId: string) {
    setError("");
    setBusy(true);
    try {
      await signIn(providerId, { callbackURL: "/home" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "That sign-in didn't finish.");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-paper lg:grid-cols-2">
      <WorkspaceIntro />
      <section className="login-panel flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 flex items-center gap-2 lg:hidden">
            <Mark />
            <span className="font-display text-xl">LifeOS</span>
          </Link>
          <p className="home-eyebrow mb-2">Workspace access</p>
          <h1 className="font-display text-4xl">{mode === "up" ? "Create your space" : "Welcome back"}</h1>
          <p className="mt-2 text-sm text-muted">Use email and a password. Google and X are optional and open a separate window.</p>
          <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-3">
            {mode === "up" ? (
              <Field label="Name">
                <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              </Field>
            ) : null}
            <Field label="Email">
              <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </Field>
            <Field label="Password">
              <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "up" ? "new-password" : "current-password"} required minLength={8} />
            </Field>
            {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
            <Button type="submit" intent="primary" className="w-full" disabled={busy}>{busy ? "Please wait…" : mode === "up" ? "Create account" : "Sign in"}</Button>
          </form>
          <div className="mt-6 space-y-2">
            {GROK_PROVIDERS.map((p) => (
              <Button key={p.providerId} intent="quiet" className="w-full" type="button" disabled={busy} onClick={() => void provider(p.providerId)}>
                Continue with {p.label}
              </Button>
            ))}
          </div>
          <button type="button" className="mt-4 text-sm text-muted" onClick={() => { setMode(mode === "up" ? "in" : "up"); setError(""); }}>
            {mode === "up" ? "Already have an account? Sign in" : "New here? Create an account"}
          </button>
          <p className="mt-6 text-xs text-muted">Password reset by email isn't connected. If you use Google or X, sign in that way.</p>
        </div>
      </section>
    </main>
  );
}
import { WorkspaceIntro } from "@/components/life/workspace-intro";
