import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { indexContentEmbeddings, retrieveSemanticChunks } from "@/lib/lifeos/ai.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { getDocument } from "@/lib/lifeos/data.server";

export const Route = createFileRoute("/api/ai/embeddings")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = authConfigured
          ? (await auth.api.getSession({ headers: request.headers }))?.user?.id
          : DEV_USER_ID;
        if (!userId) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        const rate = checkAiRateLimit(userId);
        if (!rate.ok) return Response.json(rate, { status: 429 });

        const body = (await request.json().catch(() => ({}))) as {
          action?: "index" | "search";
          sourceType?: "document" | "memory";
          sourceId?: number;
          text?: string;
          query?: string;
          topK?: number;
        };
        const sourceType = body.sourceType === "memory" ? "memory" : "document";

        if (body.action === "index") {
          const sourceId = Number(body.sourceId);
          if (!Number.isFinite(sourceId) || sourceId <= 0) {
            return Response.json({ ok: false, error: "Valid sourceId is required." }, { status: 400 });
          }
          let text = typeof body.text === "string" ? body.text : "";
          if (!text && sourceType === "document") {
            const doc = await getDocument(userId, sourceId);
            text = doc ? `${doc.filename}\n${doc.summary}\n${doc.textContent}` : "";
          }
          if (!text.trim()) {
            return Response.json({ ok: false, error: "No text available to index." }, { status: 400 });
          }
          const res = await indexContentEmbeddings(userId, sourceType, sourceId, text);
          return Response.json(res, { status: res.ok ? 200 : 502 });
        }

        const query = typeof body.query === "string" ? body.query.trim() : "";
        if (!query) {
          return Response.json({ ok: false, error: "Search query is required." }, { status: 400 });
        }
        const topK = Math.max(1, Math.min(10, Number(body.topK) || 4));
        const matches = await retrieveSemanticChunks(userId, query, sourceType, topK);
        return Response.json({ ok: true, matches });
      },
    },
  },
});
