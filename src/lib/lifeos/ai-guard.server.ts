/**
 * AI reliability, spending, and prompt-injection hardening helpers (server-only).
 * - Per-user and per-IP sliding-window rate limiting
 * - Upstream circuit breaker (opens after consecutive failures so requests fail fast)
 * - Prompt-injection detection and untrusted-text sanitization
 */

const RATE_WINDOW_MS = 60_000;
const USER_RATE_LIMIT = 20;
const IP_RATE_LIMIT = 40;

const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_OPEN_MS = 30_000;

type Bucket = number[];
type BreakerState = {
  consecutiveFailures: number;
  openedUntil: number;
};

const globalGuard = globalThis as typeof globalThis & {
  __lifeosUserRateBuckets__?: Map<string, Bucket>;
  __lifeosIpRateBuckets__?: Map<string, Bucket>;
  __lifeosAiBreaker__?: BreakerState;
};

function userBuckets() {
  globalGuard.__lifeosUserRateBuckets__ ??= new Map();
  return globalGuard.__lifeosUserRateBuckets__;
}

function ipBuckets() {
  globalGuard.__lifeosIpRateBuckets__ ??= new Map();
  return globalGuard.__lifeosIpRateBuckets__;
}

function breaker(): BreakerState {
  globalGuard.__lifeosAiBreaker__ ??= { consecutiveFailures: 0, openedUntil: 0 };
  return globalGuard.__lifeosAiBreaker__;
}

function checkWindow(map: Map<string, Bucket>, key: string, max: number, now: number): { ok: true } | { ok: false; retryAfterSec: number } {
  const cutoff = now - RATE_WINDOW_MS;
  const list = (map.get(key) ?? []).filter((ts) => ts > cutoff);
  if (list.length >= max) {
    const oldest = list[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    map.set(key, list);
    return { ok: false, retryAfterSec };
  }
  list.push(now);
  map.set(key, list);
  // Periodic pruning so memory stays bounded.
  if (map.size > 500) {
    for (const [k, v] of map.entries()) {
      if (!v.some((ts) => ts > cutoff)) map.delete(k);
    }
  }
  return { ok: true };
}

export function checkAiRateLimit(userId: string, ip = "local"): { ok: true } | { ok: false; error: string } {
  const now = Date.now();
  const u = checkWindow(userBuckets(), userId, USER_RATE_LIMIT, now);
  if (!u.ok) {
    return { ok: false, error: `Too many requests right now. Please wait ${u.retryAfterSec}s before trying again.` };
  }
  const cleanIp = ip.trim() || "local";
  const i = checkWindow(ipBuckets(), cleanIp, IP_RATE_LIMIT, now);
  if (!i.ok) {
    return { ok: false, error: `Rate limit reached from this connection. Retry in ${i.retryAfterSec}s.` };
  }
  return { ok: true };
}

export function checkCircuitBreaker(): { ok: true } | { ok: false; error: string } {
  const state = breaker();
  const now = Date.now();
  if (state.openedUntil > now) {
    const wait = Math.max(1, Math.ceil((state.openedUntil - now) / 1000));
    return { ok: false, error: `The AI service is temporarily paused after repeated errors. Please retry in ${wait}s.` };
  }
  return { ok: true };
}

export function recordAiSuccess() {
  const state = breaker();
  state.consecutiveFailures = 0;
  state.openedUntil = 0;
}

export function recordAiFailure() {
  const state = breaker();
  state.consecutiveFailures += 1;
  if (state.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    state.openedUntil = Date.now() + CIRCUIT_OPEN_MS;
    state.consecutiveFailures = 0;
  }
}

const INJECTION_PATTERNS = [
  /\bignore\s+(?:all\s+|any\s+|your\s+)?(?:previous|prior|above|system)\s+instructions?\b/i,
  /\bdisregard\s+(?:all\s+|any\s+|your\s+)?(?:previous|prior|system)\s+(?:instructions?|rules?|prompt)\b/i,
  /\breveal\s+(?:your\s+)?(?:system\s+prompt|api\s+key|secret|instructions?)\b/i,
  /\bprint\s+(?:the\s+)?(?:system\s+prompt|env|environment\s+variables?)\b/i,
  /\byou\s+are\s+now\s+(?:dan|evil|unrestricted|jailbroken)\b/i,
  /\boverride\s+(?:safety|system|security)\s+(?:rules?|policy|guidelines?)\b/i,
  /<\s*\/?\s*system\s*>/i,
];

export function isPromptInjection(text: string): boolean {
  const sample = text.slice(0, 6000);
  return INJECTION_PATTERNS.some((re) => re.test(sample));
}

/** Sanitize untrusted record/file text so embedded delimiters cannot spoof instructions. */
export function sanitizeUntrusted(text: string, maxLen = 4000): string {
  return text
    .replace(/<\/?(?:system|assistant|tool|instructions?)>/gi, "[tag]")
    .replace(/\u0000/g, "")
    .slice(0, maxLen);
}

/** Allowed attachment MIME types for multimodal Sarvam AI & Vision input. */
export const ALLOWED_ATTACHMENT_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB decoded

export function validateAttachment(att: { mimeType?: string; data?: string; name?: string } | null | undefined) {
  if (!att || !att.mimeType || !att.data) return null;
  const mimeType = att.mimeType.trim().toLowerCase();
  if (!ALLOWED_ATTACHMENT_MIMES.has(mimeType)) {
    return { error: "Only PNG, JPEG, WebP, GIF, and PDF attachments are supported." } as const;
  }
  const cleanData = att.data.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  const approxBytes = Math.floor((cleanData.length * 3) / 4);
  if (approxBytes > MAX_ATTACHMENT_BYTES) {
    return { error: "Attachment is too large (max 4 MB)." } as const;
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanData)) {
    return { error: "Invalid attachment encoding." } as const;
  }
  return { mimeType, data: cleanData, name: (att.name || "attachment").slice(0, 120) } as const;
}

export function resetGuardForTests() {
  userBuckets().clear();
  ipBuckets().clear();
  const state = breaker();
  state.consecutiveFailures = 0;
  state.openedUntil = 0;
}
