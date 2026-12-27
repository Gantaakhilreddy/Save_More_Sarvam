import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Calendar, Check, Library, Mail, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Mark } from "@/components/life/mark";
import { LandingSections } from "@/components/life/landing-sections";
import { Badge, Button } from "@/components/life/ui";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { listPlans } from "@/lib/lifeos/api";
import type { Plan } from "@/lib/lifeos/types";
export const Route = createFileRoute("/")({ component: Landing });
const FALLBACK: Plan[] = [
  { id: "free", name: "Free", priceLabel: "$0", blurb: "A clear day, basic tasks, and a small daily conversation with the assistant.", aiDaily: 12, aiTokenDaily: 25000, memoryLimit: 30, automationLimit: 2, docLimit: 5, taskLimit: 200 },
  { id: "plus", name: "Plus", priceLabel: "$12 / month", blurb: "A larger memory, more automations, and room to plan the whole week.", aiDaily: 80, aiTokenDaily: 150000, memoryLimit: 400, automationLimit: 12, docLimit: 40, taskLimit: 2000 },
  { id: "pro", name: "Pro", priceLabel: "$24 / month", blurb: "Document intelligence, a deep memory, and advanced planning.", aiDaily: 200, aiTokenDaily: 500000, memoryLimit: 4000, automationLimit: 40, docLimit: 250, taskLimit: 10000 },
  { id: "family", name: "Family", priceLabel: "$29 / month", blurb: "Everything in Pro, plus a shared household calendar and reminders.", aiDaily: 200, aiTokenDaily: 500000, memoryLimit: 4000, automationLimit: 40, docLimit: 250, taskLimit: 10000 },
];
const FEATURES = [
  { icon: Calendar, title: "Unified Day & Calendar", body: "Drag tasks onto hours alongside synced Google Calendar and Outlook feeds with .ics import and export." },
  { icon: Mail, title: "Automated Email Drafting", body: "Tell the assistant to write an email to anyone — it drafts, polishes, and opens Gmail or Outlook pre-filled." },
  { icon: Sparkles, title: "Personal AI Assistant", body: "Ask questions about your own tasks, bills, and notes. Create records, draft roadmaps, and rewrite briefings." },
  { icon: Library, title: "Memory & Documents", body: "Save notes and files in a private searchable vault with AI summaries when you need the gist fast." },
  { icon: Wallet, title: "Personal Money Ledger", body: "Track income, bills, and budgets you enter yourself with zero guesswork or invented balances." },
  { icon: ShieldCheck, title: "Private by Design", body: "API keys remain strictly server-side, every account sees only its own data, and export is one click." },
];
function Landing() {
  const { user, isPending } = useCurrentUserState();
  const [plans, setPlans] = useState<Plan[]>(FALLBACK);
  useEffect(() => {
    void listPlans()
      .then((rows) => { if (rows.length) setPlans(rows); })
      .catch(() => undefined);
  }, []);
  return (
    <div className="landing-page min-h-screen bg-paper text-ink">
      <header className="landing-header sticky top-0 z-30 border-b border-line/80 bg-paper/80 backdrop-blur-xl">
        <div className="landing-header-inner mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 transition-opacity hover:opacity-85">
            <Mark />
            <span className="font-display text-xl tracking-tight">LifeOS</span>
          </Link>
          <LandingSections />
          {isPending ? (
            <span className="h-10 w-24 rounded-full bg-line" aria-label="Loading" />
          ) : user ? (
            <Link to="/home" className="home-primary">Open LifeOS <ArrowRight className="size-4" /></Link>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login" search={{ mode: "in" }} className="motion-control rounded-full px-3 py-2 text-sm font-semibold hover:bg-ink/6">Sign in</Link>
              <Link to="/login" search={{ mode: "up" }} className="home-primary">Get started</Link>
            </div>
          )}
        </div>
      </header>
      <main className="route-surface">
        <section className="landing-hero">
          <div className="landing-hero-inner">
            <div className="landing-copy stagger">
              <p className="home-eyebrow">The personal workspace</p>
              <h1>Make room<br /> for your day.</h1>
              <p className="landing-lede">Bring your plans, tasks, documents, and finances into one considered workspace. LifeOS helps you see what matters next.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to={user ? "/home" : "/login"} className="home-primary">{user ? "Open LifeOS" : "Start free"} <ArrowRight className="size-4" /></Link>
                <a href="#features" className="landing-secondary">Explore features</a>
              </div>
              <p className="mt-6 text-xs text-muted">Your workspace, organized around your priorities.</p>
            </div>
            <div className="landing-preview" aria-label="Illustrative LifeOS workspace preview">
              <div className="preview-top"><span className="preview-dots"><i /><i /><i /></span><span>LifeOS workspace</span><span className="preview-live inline-flex items-center gap-1.5"><span className="live-dot text-good" />Preview</span></div>
              <div className="preview-body">
                <div className="preview-rail" aria-hidden="true">
                  <span className="preview-rail-mark"><Mark className="size-5" /></span>
                  <span className="preview-rail-active"><Calendar className="size-4" /></span>
                  <span><Check className="size-4" /></span><span><Library className="size-4" /></span><span><Wallet className="size-4" /></span>
                </div>
                <div className="preview-content">
                  <p className="preview-kicker">Monday overview</p>
                  <h2>Good morning.</h2>
                  <div className="preview-brief">
                    <span className="preview-brief-label"><Sparkles className="size-3.5" /> Daily briefing</span>
                    <p>Three tasks and one appointment on your calendar today.</p>
                  </div>
                  <div className="preview-list-heading"><span>Today’s priorities</span><span>03</span></div>
                  {["Review project proposal", "Prepare for design review", "Send meeting follow-up"].map((title, index) => (
                    <div className="preview-row" key={title}><span className="preview-check" /><span>{title}</span><small>{["High", "Today", "Today"][index]}</small></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
        <section id="integrations" className="border-y border-line bg-card/60 py-10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Works smoothly with</p>
            <div className="flex flex-wrap gap-2.5">
              {["Personal Assistant", "Google Calendar (.ics)", "Outlook Calendar (.ics)", "Gmail Compose", "Outlook Mail"].map((name) => (
                <span key={name} className="rounded-full border border-line bg-card px-4 py-1.5 text-xs font-medium text-ink shadow-xs">
                  {name}
                </span>
              ))}
            </div>
          </div>
        </section>
        <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">Capabilities</p>
            <h2 className="mt-2 font-display text-4xl">Everything organized. Nothing noisy.</h2>
          </div>
          <div className="stagger mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article key={f.title} className="feature-item card-interactive rounded-2xl bg-card p-6 shadow-card">
                <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                  <f.icon className="size-5" />
                </span>
                <h3 className="mt-4 font-display text-2xl">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="plans" className="mx-auto max-w-6xl border-t border-line px-4 py-20 sm:px-6">
          <div className="max-w-xl">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">Plans</p>
            <h2 className="mt-2 font-display text-4xl">Simple limits, zero surprises.</h2>
            <p className="mt-2 text-sm text-muted">
              Choosing a plan inside LifeOS updates your workspace limits immediately. Card checkout is not connected, so nothing is charged.
            </p>
          </div>
          <div className="stagger mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {plans.map((plan) => {
              const featured = plan.id === "pro";
              return (
                <article
                  key={plan.id}
                  className={featured
                    ? "card-interactive flex flex-col rounded-3xl bg-ink p-6 text-paper shadow-card-hover ring-1 ring-ink"
                    : "card-interactive flex flex-col rounded-3xl bg-card p-6 shadow-card"}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-2xl">{plan.name}</h3>
                    {featured ? <Badge tone="accent">Popular</Badge> : null}
                  </div>
                  <p className="num mt-2 text-lg font-medium">{plan.priceLabel}</p>
                  <p className={featured ? "mt-3 text-sm text-paper/75" : "mt-3 text-sm text-muted"}>{plan.blurb}</p>
                  <ul className={featured ? "mt-5 space-y-2 text-xs text-paper/80" : "mt-5 space-y-2 text-xs text-muted"}>
                    <li className="flex items-center gap-2"><Check className="size-3.5 text-accent" />{plan.aiDaily} assistant messages / day</li>
                    <li className="flex items-center gap-2"><Check className="size-3.5 text-accent" />{plan.memoryLimit} saved memories</li>
                    <li className="flex items-center gap-2"><Check className="size-3.5 text-accent" />{plan.automationLimit} automations</li>
                  </ul>
                  <Link to={user ? "/billing" : "/login"} className="mt-6">
                    <Button intent={featured ? "primary" : "quiet"} className="w-full">
                      {user ? "Select plan" : "Get started"}
                    </Button>
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="border-t border-line bg-card/60 py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-muted sm:px-6">
          <div className="flex items-center gap-2">
            <Mark className="size-5" />
            <span className="font-display text-sm text-ink">LifeOS</span>
            <span>· Your life. One intelligent system.</span>
          </div>
          <span>Private personal workspace</span>
        </div>
      </footer>
    </div>
  );
}
