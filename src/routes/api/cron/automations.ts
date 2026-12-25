import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { runAutomations } from "@/lib/lifeos/data.server";

/**
 * Server-side scheduled automation runner.
 * Trigger via Vercel Cron / GitHub Actions / system cron with:
 *   POST /api/cron/automations
 *   Authorization: Bearer <CRON_SECRET>
 */
export const Route = createFileRoute("/api/cron/automations")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env.CRON_SECRET?.trim();
        if (!expected) {
          return Response.json(
            { ok: false, error: "CRON_SECRET is not configured on the server." },
            { status: 503 },
          );
        }
        const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
        if (provided !== expected) {
          return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        }
        const sql = await getSql();
        const users = await sql<{ user_id: string }>`select distinct user_id from automations where enabled = true`;
        let totalRan = 0;
        for (const u of users) {
          const res = await runAutomations(u.user_id, false);
          if (res.ok) totalRan += res.ran;
        }
        return Response.json({ ok: true, usersChecked: users.length, automationsRan: totalRan });
      },
    },
  },
});
