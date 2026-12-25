import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { sarvamParseDocument } from "@/lib/lifeos/sarvam.server";

export const Route = createFileRoute("/api/ai/vision")({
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
        if (!(file instanceof File)) {
          return Response.json({ ok: false, error: "Document or image file is required." }, { status: 400 });
        }
        if (file.size > 10 * 1024 * 1024) {
          return Response.json({ ok: false, error: "File exceeds 10 MB." }, { status: 400 });
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const res = await sarvamParseDocument(bytes, file.name, file.type);
        return Response.json(res, { status: res.ok ? 200 : 502 });
      },
    },
  },
});
