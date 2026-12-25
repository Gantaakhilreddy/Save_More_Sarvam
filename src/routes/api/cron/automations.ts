import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { runAutomations, runFinanceCycles } from "@/lib/lifeos/data.server";

/**
 * Server-side scheduled automation runner.
 * Processes LifeOS notifications AND automated monthly salary credits,
 * savings/investment deductions, and month-end transfers for every user.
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
            { ok: false, error: "Scheduled runner is not configured on this server." },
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
        const finUsers = await sql<{ user_id: string }>`select distinct user_id from finance_configs`;
        let finSalary = 0;
        let finSavings = 0;
        let finInvestments = 0;
        let finMonthEnd = 0;
        for (const u of finUsers) {
          const fin = await runFinanceCycles(u.user_id);
          finSalary += fin.salaryCredits;
          finSavings += fin.savingsTransfers;
          finInvestments += fin.investmentTransfers;
          finMonthEnd += fin.monthEndTransfers;
        }
        return Response.json({
          ok: true,
          usersChecked: users.length,
          automationsRan: totalRan,
          finance: {
            usersChecked: finUsers.length,
            salaryCredits: finSalary,
            savingsTransfers: finSavings,
            investmentTransfers: finInvestments,
            monthEndTransfers: finMonthEnd,
          },
        });
      },
    },
  },
});
