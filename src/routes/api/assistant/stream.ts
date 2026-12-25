import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { runAssistantStream, type AssistantAttachmentInput } from "@/lib/lifeos/ai.server";

export const Route = createFileRoute("/api/assistant/stream")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let userId: string;
        if (!authConfigured) {
          userId = DEV_USER_ID;
        } else {
          const session = await auth.api.getSession({ headers: request.headers });
          if (!session?.user?.id) {
            return new Response(JSON.stringify({ error: "Unauthorized" }), {
              status: 401,
              headers: { "Content-Type": "application/json" },
            });
          }
          userId = session.user.id;
        }

        let payload: { text?: string; conversationId?: number | null; responseLanguage?: string; attachment?: AssistantAttachmentInput | null };
        try {
          payload = (await request.json()) as typeof payload;
        } catch {
          return new Response(JSON.stringify({ error: "Invalid request body" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const ip =
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          request.headers.get("x-real-ip")?.trim() ||
          "local";

        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const write = (event: unknown) => {
              try {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
              } catch {
                // Client disconnected mid-stream.
              }
            };
            try {
              await runAssistantStream(
                userId,
                {
                  text: typeof payload.text === "string" ? payload.text : "",
                  conversationId: typeof payload.conversationId === "number" ? payload.conversationId : null,
                  responseLanguage: typeof payload.responseLanguage === "string" ? payload.responseLanguage : "auto",
                  attachment: payload.attachment ?? null,
                  ip,
                },
                write,
              );
            } catch {
              write({ type: "error", error: "The assistant is temporarily unavailable. Please try again shortly." });
            } finally {
              try {
                controller.close();
              } catch {
                // Stream already closed.
              }
            }
          },
        });

        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
          },
        });
      },
    },
  },
});
