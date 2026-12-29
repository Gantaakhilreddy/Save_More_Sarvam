import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { ArrowLeft, KeyRound, MailCheck, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Mark } from "@/components/life/mark";
import { Button, Field, TextInput } from "@/components/life/ui";
import { WorkspaceIntro } from "@/components/life/workspace-intro";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

const getOAuthConfig = createServerFn({ method: "GET" }).handler(async () => {
  const authDisabled = process.env.VITE_AUTH_ENABLED?.trim() === "false";
  const directGoogle =
    !authDisabled &&
    Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
  const hasExplicitGrokBroker =
    !authDisabled &&
    Boolean(process.env.GROK_AUTH_CLIENT_ID?.trim() && process.env.GROK_AUTH_CLIENT_SECRET?.trim());
  return { directGoogle, hasExplicitGrokBroker };
});

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { mode: "in" | "up"; error?: string } => ({
    mode: search.mode === "in" ? "in" : "up",
    ...(typeof search.error === "string" && search.error ? { error: search.error } : {}),
  }),
  loader: () => getOAuthConfig(),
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
  const navigate = useNavigate();
  const { mode: initialMode, error: oauthError } = Route.useSearch();
  const { directGoogle, hasExplicitGrokBroker } = Route.useLoaderData();
  const { user, isPending } = useCurrentUserState();
  const inSandboxPreview =
    typeof window !== "undefined" && window.location.hostname.endsWith(".grok-sandbox.com");
  const brokerProviders =
    inSandboxPreview || hasExplicitGrokBroker
      ? GROK_PROVIDERS.filter((p) => !(directGoogle && p.idp === "google"))
      : [];
  const hasAnyOAuth = directGoogle || brokerProviders.length > 0;
  const [mode, setMode] = useState<"in" | "up">(initialMode);
  const [step, setStep] = useState<"form" | "verify" | "forgot-email" | "forgot-otp" | "forgot-password">("form");
  const [pendingEmail, setPendingEmail] = useState("");
  const [postVerifyRoute, setPostVerifyRoute] = useState<"/onboarding" | "/home">("/onboarding");
  const [otp, setOtp] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [info, setInfo] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(
    oauthError ? `Sign-in failed (${oauthError.replace(/_/g, " ")}). Please try again.` : "",
  );
  const [busy, setBusy] = useState(false);
  const redirectingRef = useRef(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setTimeout(() => setResendCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [resendCooldown]);

  if (!isPending && user && !redirectingRef.current) return <Navigate to="/home" />;

  function captureIssuedToken(data: unknown) {
    const issued = data && typeof data === "object" && "token" in data ? (data as { token?: unknown }).token : "";
    if (typeof issued === "string" && issued) {
      try {
        window.sessionStorage.setItem(BEARER_KEY, issued);
      } catch {
        /* ignore */
      }
    }
  }

  async function enterVerifyStep(targetEmail: string, nextRoute: "/onboarding" | "/home", triggerSend: boolean) {
    setPendingEmail(targetEmail);
    setPostVerifyRoute(nextRoute);
    setOtp("");
    setError("");
    setInfo("");
    setStep("verify");
    setResendCooldown(60);
    if (triggerSend) {
      const sendRes = await authClient.emailOtp.sendVerificationOtp({
        email: targetEmail,
        type: "email-verification",
      });
      if (sendRes.error) {
        setError(sendRes.error.message || "Could not send verification code. Click Resend to retry.");
        setResendCooldown(0);
        return;
      }
    }
    setInfo(`We sent a 6-digit verification code to ${targetEmail}. Check your inbox (and spam folder).`);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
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
        const rawMsg = (result.error.message || "").toLowerCase();
        const code = ("code" in result.error ? String(result.error.code || "") : "").toUpperCase();
        // If returning user hasn't verified email yet, send a fresh OTP and open verification step.
        if (code === "EMAIL_NOT_VERIFIED" || rawMsg.includes("not verified") || rawMsg.includes("verify your email")) {
          await enterVerifyStep(cleanEmail, "/home", true);
          return;
        }
        const message = friendlyAuthError(result.error.message, mode);
        if (mode === "up" && /already has an account/i.test(message)) setMode("in");
        setError(message);
        return;
      }

      // On sign-up with requireEmailVerification: true, Better Auth creates an unverified user and sends the OTP (no token).
      const userObj = result.data && "user" in result.data ? result.data.user : null;
      const verified = Boolean(userObj && typeof userObj === "object" && "emailVerified" in userObj && userObj.emailVerified);
      if (mode === "up" && !verified) {
        await enterVerifyStep(cleanEmail, "/onboarding", false);
        return;
      }

      captureIssuedToken(result.data);
      redirectingRef.current = true;
      await navigate({ to: mode === "up" ? "/onboarding" : "/home", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e: FormEvent) {
    e.preventDefault();
    setError("");
    const code = otp.replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) {
      setError("Enter the 6-digit code sent to your email.");
      return;
    }
    setBusy(true);
    try {
      const res = await authClient.emailOtp.verifyEmail({
        email: pendingEmail,
        otp: code,
        fetchOptions: { onSuccess: (ctx) => rememberSession(ctx.response) },
      });
      if (res.error) {
        setError(res.error.message || "Invalid or expired code. Please try again.");
        return;
      }
      captureIssuedToken(res.data);
      redirectingRef.current = true;
      await navigate({ to: postVerifyRoute, replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the code.");
    } finally {
      setBusy(false);
    }
  }

  async function resendOtp() {
    if (resendCooldown > 0 || !pendingEmail) return;
    setError("");
    setInfo("");
    setBusy(true);
    try {
      const res = await authClient.emailOtp.sendVerificationOtp({
        email: pendingEmail,
        type: "email-verification",
      });
      if (res.error) {
        setError(res.error.message || "Could not resend the code. Try again shortly.");
        return;
      }
      setResendCooldown(60);
      setInfo(`A new 6-digit code was sent to ${pendingEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the code.");
    } finally {
      setBusy(false);
    }
  }

  function openForgotPassword() {
    setResetEmail(email.trim().toLowerCase());
    setResetOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setInfo("");
    setStep("forgot-email");
  }

  function backToSignIn(prefillEmail?: string) {
    if (prefillEmail) setEmail(prefillEmail);
    setPassword("");
    setResetOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setInfo("");
    setMode("in");
    setStep("form");
  }

  async function requestResetOtp(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!cleanEmail.includes("@")) {
      setError("Enter a valid registered email.");
      return;
    }
    setBusy(true);
    try {
      const res = await authClient.emailOtp.requestPasswordReset({ email: cleanEmail });
      if (res.error) {
        setError(res.error.message || "Could not send reset code. Please try again.");
        return;
      }
      setResetEmail(cleanEmail);
      setResetOtp("");
      setResendCooldown(60);
      setInfo(`If an account exists for ${cleanEmail}, we sent a 6-digit password reset code. Check your inbox (and spam folder).`);
      setStep("forgot-otp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset code.");
    } finally {
      setBusy(false);
    }
  }

  async function resendResetOtp() {
    if (resendCooldown > 0 || !resetEmail) return;
    setError("");
    setInfo("");
    setBusy(true);
    try {
      const res = await authClient.emailOtp.requestPasswordReset({ email: resetEmail });
      if (res.error) {
        setError(res.error.message || "Could not resend the reset code. Try again shortly.");
        return;
      }
      setResendCooldown(60);
      setInfo(`If an account exists for ${resetEmail}, a new 6-digit reset code was sent.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the reset code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyResetOtp(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    const code = resetOtp.replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) {
      setError("Enter the 6-digit reset code sent to your email.");
      return;
    }
    setBusy(true);
    try {
      const res = await authClient.emailOtp.checkVerificationOtp({
        email: resetEmail,
        otp: code,
        type: "forget-password",
      });
      if (res.error) {
        setError(res.error.message || "Invalid or expired reset code. Please try again.");
        return;
      }
      setResetOtp(code);
      setNewPassword("");
      setConfirmPassword("");
      setInfo("Code verified. Choose a new password for your account.");
      setStep("forgot-password");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the reset code.");
    } finally {
      setBusy(false);
    }
  }

  async function submitNewPassword(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    const code = resetOtp.replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) {
      setError("Your verification code is missing. Enter it again.");
      setStep("forgot-otp");
      return;
    }
    if (newPassword.length < 8) {
      setError("Use at least 8 characters for your new password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const res = await authClient.emailOtp.resetPassword({
        email: resetEmail,
        otp: code,
        password: newPassword,
      });
      if (res.error) {
        const errCode = ("code" in res.error ? String(res.error.code || "") : "").toUpperCase();
        const rawMsg = (res.error.message || "").toLowerCase();
        if (errCode.includes("OTP") || errCode.includes("ATTEMPT") || rawMsg.includes("otp") || rawMsg.includes("expired") || rawMsg.includes("attempt")) {
          setResetOtp("");
          setStep("forgot-otp");
          setError(res.error.message || "That code is invalid or expired. Request a new code and try again.");
          return;
        }
        setError(res.error.message || "Could not update your password. Please try again.");
        return;
      }
      setEmail(resetEmail);
      setPassword("");
      setResetOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setMode("in");
      setStep("form");
      setInfo("Password updated! Sign in with your new password.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your password.");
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

  async function signInWithGoogle() {
    setError("");
    setBusy(true);
    try {
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/home",
        errorCallbackURL: "/login",
        disableRedirect: true,
      });
      if (res.error) {
        setError(res.error.message || "Google sign-in failed. Please try again.");
        setBusy(false);
        return;
      }
      if (res.data?.url) {
        window.location.href = res.data.url;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in didn't finish.");
      setBusy(false);
    }
  }

  return (
    <main className="fundie-auth-shell grid min-h-screen lg:grid-cols-2">
      <WorkspaceIntro />
      <section className="login-panel flex items-center justify-center px-4 py-12">
        <div className="fundie-card animate-pop-in w-full max-w-md p-7 sm:p-9">
          <Link to="/" className="mb-6 flex items-center gap-2.5 lg:hidden">
            <Mark />
            <span className="font-display text-2xl font-bold tracking-tight">LifeOS</span>
          </Link>
          <span className="fundie-pill-tag mb-3 inline-flex items-center gap-1.5">
            {step === "verify" ? <MailCheck className="size-3.5" /> : step === "forgot-password" ? <ShieldCheck className="size-3.5" /> : step.startsWith("forgot") ? <KeyRound className="size-3.5" /> : <Sparkles className="size-3.5" />}
            {step === "verify" ? "Email verification" : step === "forgot-email" ? "Password reset" : step === "forgot-otp" ? "Verify reset code" : step === "forgot-password" ? "Set new password" : "Workspace access"}
          </span>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            {step === "verify"
              ? "Check your inbox"
              : step === "forgot-email"
                ? "Reset password"
                : step === "forgot-otp"
                  ? "Enter reset OTP"
                  : step === "forgot-password"
                    ? "Choose new password"
                    : mode === "up"
                      ? "Create your space"
                      : "Welcome back"}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {step === "verify"
              ? `Enter the 6-digit OTP we sent to ${pendingEmail} to verify your email and continue.`
              : step === "forgot-email"
                ? "Enter your registered email and we'll send a 6-digit OTP before you can reset your password."
                : step === "forgot-otp"
                  ? `Enter the 6-digit reset OTP sent to ${resetEmail} to unlock password reset.`
                  : step === "forgot-password"
                    ? `Create a new password for ${resetEmail}. All previous sessions will be signed out.`
                    : "Fast setup with email and password. New accounts are verified with a 6-digit email OTP."}
          </p>

          {step === "verify" ? (
            <form onSubmit={(e) => void verifyOtp(e)} className="mt-6 space-y-3.5">
              <Field label="6-digit OTP code">
                <TextInput
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  className="text-center font-mono text-2xl font-bold tracking-[0.35em]"
                  autoFocus
                  required
                />
              </Field>
              {info ? <p className="rounded-2xl bg-good-soft px-3.5 py-2 text-xs font-semibold text-good">{info}</p> : null}
              {error ? <p className="rounded-2xl bg-danger/10 px-3.5 py-2 text-sm font-medium text-danger" role="alert">{error}</p> : null}
              <Button type="submit" intent="lime" className="h-12 w-full text-base font-bold" disabled={busy || otp.length !== 6}>
                {busy ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    Verifying…
                  </span>
                ) : "Verify & continue"}
              </Button>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { setStep("form"); setOtp(""); setError(""); setInfo(""); }}
                  className="inline-flex items-center gap-1 font-semibold text-muted hover:text-ink"
                >
                  <ArrowLeft className="size-3.5" /> Change email
                </button>
                <button
                  type="button"
                  disabled={busy || resendCooldown > 0}
                  onClick={() => void resendOtp()}
                  className="font-semibold text-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Resend OTP"}
                </button>
              </div>
            </form>
          ) : step === "forgot-email" ? (
            <form onSubmit={(e) => void requestResetOtp(e)} className="mt-6 space-y-3.5">
              <Field label="Registered email">
                <TextInput
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="you@example.com"
                  autoFocus
                  required
                />
              </Field>
              {info ? <p className="rounded-2xl bg-good-soft px-3.5 py-2 text-xs font-semibold text-good">{info}</p> : null}
              {error ? <p className="rounded-2xl bg-danger/10 px-3.5 py-2 text-sm font-medium text-danger" role="alert">{error}</p> : null}
              <Button type="submit" intent="lime" className="h-12 w-full text-base font-bold" disabled={busy}>
                {busy ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    Sending OTP…
                  </span>
                ) : "Send reset OTP"}
              </Button>
              <button
                type="button"
                disabled={busy}
                onClick={() => backToSignIn()}
                className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-muted hover:text-ink"
              >
                <ArrowLeft className="size-3.5" /> Back to sign in
              </button>
            </form>
          ) : step === "forgot-otp" ? (
            <form onSubmit={(e) => void verifyResetOtp(e)} className="mt-6 space-y-3.5">
              <Field label="6-digit reset OTP">
                <TextInput
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={resetOtp}
                  onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  className="text-center font-mono text-2xl font-bold tracking-[0.35em]"
                  autoFocus
                  required
                />
              </Field>
              {info ? <p className="rounded-2xl bg-good-soft px-3.5 py-2 text-xs font-semibold text-good">{info}</p> : null}
              {error ? <p className="rounded-2xl bg-danger/10 px-3.5 py-2 text-sm font-medium text-danger" role="alert">{error}</p> : null}
              <Button type="submit" intent="lime" className="h-12 w-full text-base font-bold" disabled={busy || resetOtp.length !== 6}>
                {busy ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    Checking OTP…
                  </span>
                ) : "Verify OTP"}
              </Button>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { setStep("forgot-email"); setResetOtp(""); setError(""); setInfo(""); setResendCooldown(0); }}
                  className="inline-flex items-center gap-1 font-semibold text-muted hover:text-ink"
                >
                  <ArrowLeft className="size-3.5" /> Change email
                </button>
                <button
                  type="button"
                  disabled={busy || resendCooldown > 0}
                  onClick={() => void resendResetOtp()}
                  className="font-semibold text-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Resend OTP"}
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => backToSignIn()}
                className="block pt-1 text-xs font-semibold text-muted hover:text-ink"
              >
                Back to sign in
              </button>
            </form>
          ) : step === "forgot-password" ? (
            <form onSubmit={(e) => void submitNewPassword(e)} className="mt-6 space-y-3.5">
              <Field label="New password">
                <TextInput
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  minLength={8}
                  autoFocus
                  required
                />
              </Field>
              <Field label="Confirm new password">
                <TextInput
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  minLength={8}
                  required
                />
              </Field>
              {info ? <p className="rounded-2xl bg-good-soft px-3.5 py-2 text-xs font-semibold text-good">{info}</p> : null}
              {error ? <p className="rounded-2xl bg-danger/10 px-3.5 py-2 text-sm font-medium text-danger" role="alert">{error}</p> : null}
              <Button type="submit" intent="lime" className="h-12 w-full text-base font-bold" disabled={busy}>
                {busy ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    Updating password…
                  </span>
                ) : "Reset password"}
              </Button>
              <button
                type="button"
                disabled={busy}
                onClick={() => backToSignIn(resetEmail)}
                className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-muted hover:text-ink"
              >
                <ArrowLeft className="size-3.5" /> Back to sign in
              </button>
            </form>
          ) : (
            <>
              <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-3.5">
                {mode === "up" ? (
                  <Field label="Name">
                    <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="What should we call you?" required />
                  </Field>
                ) : null}
                <Field label="Email">
                  <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required />
                </Field>
                <div className="space-y-1.5">
                  <Field label="Password">
                    <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "up" ? "new-password" : "current-password"} placeholder="At least 8 characters" required minLength={8} />
                  </Field>
                  {mode === "in" ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={openForgotPassword}
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                  ) : null}
                </div>
                {info ? <p className="rounded-2xl bg-good-soft px-3.5 py-2 text-xs font-semibold text-good">{info}</p> : null}
                {error ? <p className="rounded-2xl bg-danger/10 px-3.5 py-2 text-sm font-medium text-danger" role="alert">{error}</p> : null}
                <Button type="submit" intent="lime" className="h-12 w-full text-base font-bold" disabled={busy}>
                  {busy ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      {mode === "up" ? "Sending OTP…" : "Signing in…"}
                    </span>
                  ) : mode === "up" ? "Create account" : "Sign in"}
                </Button>
              </form>
              {hasAnyOAuth ? (
                <div className="mt-5 space-y-2">
                  {directGoogle ? (
                    <Button intent="quiet" className="w-full" type="button" disabled={busy} onClick={() => void signInWithGoogle()}>
                      <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                        <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                      </svg>
                      Continue with Google
                    </Button>
                  ) : null}
                  {brokerProviders.map((p) => (
                    <Button key={p.providerId} intent="quiet" className="w-full" type="button" disabled={busy} onClick={() => void provider(p.providerId)}>
                      Continue with {p.label}
                    </Button>
                  ))}
                </div>
              ) : null}
              <button
                type="button"
                className="mt-5 block w-full rounded-full py-2 text-center text-sm font-semibold text-accent transition-colors hover:bg-accent-soft"
                onClick={() => { setMode(mode === "up" ? "in" : "up"); setError(""); setInfo(""); }}
              >
                {mode === "up" ? "Already have an account? Sign in" : "New here? Create an account"}
              </button>
            </>
          )}
          <p className="mt-4 text-center text-xs text-muted">
            Password reset requires a 6-digit OTP sent to your registered email.
            {directGoogle ? " Google sign-in is also available." : brokerProviders.length > 0 ? " Google and X sign-in are also available." : ""}
          </p>
        </div>
      </section>
    </main>
  );
}
