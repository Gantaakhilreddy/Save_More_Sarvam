/**
 * Transactional OTP email sender via Brevo HTTPS API (server-only, zero extra deps).
 * Endpoint: POST https://api.brevo.com/v3/smtp/email
 *
 * Required in production / Vercel env:
 *   BREVO_API_KEY=<xkeysib-...>
 *   BREVO_SENDER_EMAIL=<single verified sender email in Brevo>
 * Optional:
 *   BREVO_SENDER_NAME=LifeOS
 *
 * Local dev fallback (NODE_ENV !== "production"):
 *   If Brevo env vars are not set yet, logs the OTP to the server terminal so
 *   the verification flow can be tested immediately. Never logs OTP in production.
 */

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

export type OtpEmailType =
  | "sign-in"
  | "email-verification"
  | "forget-password"
  | "change-email";

function subjectFor(type: OtpEmailType): string {
  switch (type) {
    case "email-verification":
      return "Verify your LifeOS email";
    case "forget-password":
      return "Your LifeOS password reset code";
    case "change-email":
      return "Confirm your new LifeOS email";
    case "sign-in":
    default:
      return "Your LifeOS sign-in code";
  }
}

function headingFor(type: OtpEmailType): string {
  switch (type) {
    case "email-verification":
      return "Verify your email address";
    case "forget-password":
      return "Reset your password";
    case "change-email":
      return "Confirm your new email";
    case "sign-in":
    default:
      return "Your sign-in code";
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildHtml(otp: string, type: OtpEmailType): string {
  const heading = escapeHtml(headingFor(type));
  const safeOtp = escapeHtml(otp);
  return `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f0f3ff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#171c2b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:2px solid #dbe2f7;border-radius:24px;overflow:hidden;">
      <tr>
        <td style="padding:22px 28px;background:linear-gradient(135deg,#6f87ff,#815dff);color:#ffffff;">
          <strong style="font-size:20px;letter-spacing:-0.02em;">LifeOS</strong>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <h1 style="margin:0 0 10px;font-size:22px;color:#171c2b;">${heading}</h1>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.55;color:#5c6684;">
            Use the 6-digit verification code below. It expires in <strong>10 minutes</strong>.
          </p>
          <div style="margin:0 0 20px;padding:18px;border-radius:16px;background:#f0f3ff;border:2px dashed #596eff;text-align:center;">
            <span style="font-size:32px;font-weight:800;letter-spacing:0.32em;color:#171c2b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${safeOtp}</span>
          </div>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#5c6684;">
            If you didn't request this code, you can safely ignore this email. Never share your OTP with anyone.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendOtpEmail(input: {
  email: string;
  otp: string;
  type: OtpEmailType;
}): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY?.trim() || "";
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || "";
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || "LifeOS";
  const isProd = process.env.NODE_ENV === "production";

  if (!apiKey || !senderEmail) {
    if (!isProd) {
      console.info(
        `\n[DEV EMAIL OTP] To: ${input.email} | Type: ${input.type} | Code: ${input.otp}\n` +
          `  (Set BREVO_API_KEY and BREVO_SENDER_EMAIL in .env to send real emails via Brevo.)\n`,
      );
      return;
    }
    throw new Error("Email verification is not configured on the server (missing BREVO_API_KEY / BREVO_SENDER_EMAIL).");
  }

  const subject = subjectFor(input.type);
  const textContent = `${headingFor(input.type)}\n\nYour LifeOS verification code is: ${input.otp}\n\nThis code expires in 10 minutes. If you did not request it, ignore this email.`;
  const htmlContent = buildHtml(input.otp, input.type);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(BREVO_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: input.email }],
        subject,
        htmlContent,
        textContent,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 240);
      console.error("[email] Brevo send failed:", res.status, detail);
      throw new Error("Could not send verification email. Please try again.");
    }
  } finally {
    clearTimeout(timer);
  }
}
