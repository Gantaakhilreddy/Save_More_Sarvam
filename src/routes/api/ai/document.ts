import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { analyzeUploadedBill } from "@/lib/lifeos/bills.server";
import {
  sarvamClassifyDocument,
  sarvamParseDocument,
  sarvamSplitDocument,
} from "@/lib/lifeos/sarvam.server";

const RECEIPT_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    merchant: { type: "string" },
    date: { type: "string" },
    total_amount: { type: "number" },
    currency: { type: "string" },
    suggested_category: { type: "string" },
    due_date: { type: "string" },
    document_type: { type: "string" },
    line_items: { type: "array", items: { type: "object" } },
  },
});

/**
 * Unified Sarvam Document AI gateway (`POST /api/ai/document`).
 * Supports: `parse` | `extract` | `classify` | `split`.
 * Extracted financial details are returned ONLY as a preview for explicit user
 * verification — never automatically saved as confirmed transactions.
 */
export const Route = createFileRoute("/api/ai/document")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = authConfigured
          ? (await auth.api.getSession({ headers: request.headers }))?.user?.id
          : DEV_USER_ID;
        if (!userId) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        const rate = checkAiRateLimit(userId);
        if (!rate.ok) return Response.json(rate, { status: 429 });

        const form = await request.formData().catch(() => null);
        const file = form?.get("file");
        const action = String(form?.get("action") ?? "parse");
        if (!(file instanceof File)) {
          return Response.json({ ok: false, error: "Document or image file is required." }, { status: 400 });
        }
        if (file.size > 10 * 1024 * 1024) {
          return Response.json({ ok: false, error: "File exceeds 10 MB." }, { status: 400 });
        }
        const bytes = new Uint8Array(await file.arrayBuffer());

        if (action === "extract") {
          const b64 = Buffer.from(bytes).toString("base64");
          const res = await analyzeUploadedBill(
            userId,
            { name: file.name || "bill", mimeType: file.type || "image/png", data: b64 },
            String(form?.get("hint") ?? ""),
          );
          if (!res.ok) return Response.json(res, { status: 502 });
          return Response.json({ ok: true, proposal: res.proposal, extracted: JSON.stringify(res.proposal) });
        }
        if (action === "classify") {
          const res = await sarvamClassifyDocument(bytes, file.name, file.type, undefined, userId);
          return Response.json(res, { status: res.ok ? 200 : 502 });
        }
        if (action === "split") {
          const res = await sarvamSplitDocument(bytes, file.name, file.type, userId);
          return Response.json(res, { status: res.ok ? 200 : 502 });
        }
        const res = await sarvamParseDocument(bytes, file.name, file.type, userId);
        return Response.json(res, { status: res.ok ? 200 : 502 });
      },
    },
  },
});
