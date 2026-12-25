import { createFileRoute } from "@tanstack/react-router";
import { Button, PageHead } from "@/components/life/ui";
import { setPlan } from "@/lib/lifeos/api";
import { commit, useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/billing")({ component: BillingPage });

function BillingPage() {
  const ws = useLife((s) => s.ws);
  if (!ws) return null;
  return (
    <div>
      <PageHead title="Plans" lede="Choosing a plan changes your limits immediately. No card is charged — checkout is not connected." />
      <p className="mb-4 text-sm text-muted">Assistant messages today: <span className="num">{ws.aiUsed} / {ws.plan.aiDaily}</span></p>
      <div className="grid gap-4 md:grid-cols-2">
        {ws.plans.map((plan) => (
          <article key={plan.id} className={cn("rounded-2xl p-5", plan.id === ws.profile.planId ? "bg-ink text-paper" : "bg-card shadow-card")}>
            <h2 className="font-display text-2xl">{plan.name}</h2>
            <p className="num mt-1 text-sm">{plan.priceLabel}</p>
            <p className={plan.id === ws.profile.planId ? "mt-3 text-sm text-paper/75" : "mt-3 text-sm text-muted"}>{plan.blurb}</p>
            <ul className={plan.id === ws.profile.planId ? "mt-3 space-y-1 text-sm text-paper/75" : "mt-3 space-y-1 text-sm text-muted"}>
              <li>{plan.aiDaily} assistant messages / day</li>
              <li>{plan.memoryLimit} memories · {plan.docLimit} documents</li>
              <li>{plan.automationLimit} automations · {plan.taskLimit} tasks</li>
            </ul>
            <Button
              className="mt-4"
              intent={plan.id === ws.profile.planId ? "quiet" : "primary"}
              disabled={plan.id === ws.profile.planId}
              onClick={() => void commit(() => setPlan({ data: { planId: plan.id } }), `${plan.name} is now your plan`)}
            >
              {plan.id === ws.profile.planId ? "Current plan" : "Use this plan"}
            </Button>
          </article>
        ))}
      </div>
    </div>
  );
}
