import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Banknote,
  Bot,
  Building2,
  Calculator,
  Calendar,
  Check,
  CreditCard,
  FileSearch,
  Flame,
  Globe,
  Infinity as InfinityIcon,
  Library,
  ListChecks,
  Mail,
  Moon,
  PiggyBank,
  Plane,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  Volume2,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { LandingSections } from "@/components/life/landing-sections";
import { Mark } from "@/components/life/mark";
import { Button } from "@/components/life/ui";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({ component: Landing });

const MONEY_TOOLS = [
  {
    icon: Banknote,
    badge: "Auto Flow",
    title: "Automated Monthly Salary",
    body: "Separate Main Available, Savings, and Investments balances with auto-allocations, month-end sweeps, and frozen cycle history.",
    card: "border-[#25b559] bg-gradient-to-br from-[#9dff98] via-[#6cf286] to-[#3be374] text-[#0d2b15] shadow-[0_6px_0_#1f9849] dark:border-[#6ff87d] dark:from-[#164a28] dark:to-[#0f2f1c] dark:text-[#e8ffec] dark:shadow-[0_6px_0_#0f3b1e]",
    pill: "bg-white/85 text-[#0d2d15] dark:bg-[#77f87b] dark:text-[#0d2d15]",
  },
  {
    icon: Receipt,
    badge: "Smart Capture",
    title: "Auto-Log & Bill Scanner",
    body: "Type 'Spent 1500 on groceries via UPI' for instant logging with Undo, or scan receipts & PDFs with vision extraction.",
    card: "border-[#e06a38] bg-gradient-to-br from-[#ffc6ab] via-[#ff9d74] to-[#ff7b52] text-[#451500] shadow-[0_6px_0_#b84517] dark:border-[#ff9d74] dark:from-[#542412] dark:to-[#32150a] dark:text-[#ffece4] dark:shadow-[0_6px_0_#301308]",
    pill: "bg-white/85 text-[#451500] dark:bg-[#ff946b] dark:text-[#451500]",
  },
  {
    icon: Calculator,
    badge: "5-Rule Engine",
    title: "Smart EMI Planner",
    body: "Check 7 loan types against 30% core EMI, 40% total cap, 20-30-40 home, 20/4/10 car, and lender FOIR — pure math.",
    card: "border-[#1fa88e] bg-gradient-to-br from-[#9cffea] via-[#66ebd0] to-[#2bd1b0] text-[#04362c] shadow-[0_6px_0_#168a73] dark:border-[#66ebd0] dark:from-[#10453b] dark:to-[#0a2b25] dark:text-[#e0fff8] dark:shadow-[0_6px_0_#08241f]",
    pill: "bg-white/85 text-[#04362c] dark:bg-[#66ebd0] dark:text-[#04362c]",
  },
  {
    icon: FileSearch,
    badge: "Fee Hunter",
    title: "Bill Checker",
    body: "Audits bills for hidden fees, duplicate items, and GST errors, masks OTP/card numbers, and drafts dispute messages.",
    card: "border-[#db469f] bg-gradient-to-br from-[#ffb8e4] via-[#ff88d1] to-[#f45cb6] text-[#45092d] shadow-[0_6px_0_#b93182] dark:border-[#ff88d1] dark:from-[#52183a] dark:to-[#320e23] dark:text-[#ffe5f5] dark:shadow-[0_6px_0_#310b22]",
    pill: "bg-white/85 text-[#4a0a30] dark:bg-[#ff88d1] dark:text-[#44092d]",
  },
  {
    icon: ShieldAlert,
    badge: "Impulse Guard",
    title: "Buy or Wait?",
    body: "Scores every purchase for affordability and impulse risk with EMI breakdowns and a built-in negotiation coach.",
    card: "border-[#e0a31a] bg-gradient-to-br from-[#fff08a] via-[#ffde59] to-[#ffc233] text-[#422900] shadow-[0_6px_0_#c98a09] dark:border-[#ffe269] dark:from-[#4e3808] dark:to-[#2e2105] dark:text-[#fff6cc] dark:shadow-[0_6px_0_#2b1f03]",
    pill: "bg-white/85 text-[#452b00] dark:bg-[#ffe269] dark:text-[#452b00]",
  },
  {
    icon: CreditCard,
    badge: "Bachat Saathi",
    title: "Best Card Optimizer",
    body: "Picks your top cashback card per category and FX fee while storing reward metadata only — never card numbers or CVV.",
    card: "border-[#4858db] bg-gradient-to-br from-[#8ea2ff] via-[#6d80ff] to-[#8a61ff] text-white shadow-[0_6px_0_#3948b8] dark:border-[#8ca0ff] dark:from-[#26326e] dark:to-[#2b1f5e] dark:text-white dark:shadow-[0_6px_0_#1a224d]",
    pill: "bg-white/25 text-white border border-white/40 dark:bg-[#7d92ff] dark:text-[#0d153d]",
  },
  {
    icon: Building2,
    badge: "Bhav Auto-Fill",
    title: "Stock Check",
    body: "Upload or paste quarterly filings to auto-fill revenue, profit, D/E, pledge, cash flow, and auditor remarks with risk flags.",
    card: "border-[#2799d4] bg-gradient-to-br from-[#a3e7ff] via-[#6ed2ff] to-[#3ab2ff] text-[#063254] shadow-[0_6px_0_#1d78ad] dark:border-[#72d5ff] dark:from-[#123d57] dark:to-[#0c2638] dark:text-[#e3f7ff] dark:shadow-[0_6px_0_#092030]",
    pill: "bg-white/85 text-[#063254] dark:bg-[#72d5ff] dark:text-[#063254]",
  },
  {
    icon: Target,
    badge: "Motivation",
    title: "Spendies, Streaks & Exports",
    body: "Essentials/Lifestyle/Impulse bubbles, goal rings, daily streaks, XP badges, and one-click PDF, Excel (.xlsx), and CSV exports.",
    card: "border-[#844be0] bg-gradient-to-br from-[#d9beff] via-[#b88fff] to-[#9562f7] text-[#280e52] shadow-[0_6px_0_#6334c2] dark:border-[#b68eff] dark:from-[#372063] dark:to-[#22133e] dark:text-[#f2e8ff] dark:shadow-[0_6px_0_#1d1036]",
    pill: "bg-white/85 text-[#2a1154] dark:bg-[#b68eff] dark:text-[#210b45]",
  },
] as const;

const WORKSPACE_FEATURES = [
  {
    icon: Sparkles,
    title: "Unlimited AI Assistant",
    body: "Zero daily message limits, zero token caps, and zero rate throttling. Streams answers strictly from your own records with tool actions.",
    iconClass: "bg-gradient-to-br from-[#8ea2ff] to-[#815dff] text-white shadow-[0_3px_0_#3948b8]",
  },
  {
    icon: Calendar,
    title: "My Day & Calendar",
    body: "Drag unscheduled tasks onto hourly slots alongside synced Google and Outlook .ics feeds with conflict detection and free-slot finding.",
    iconClass: "bg-gradient-to-br from-[#a3e7ff] to-[#3ab2ff] text-[#063254] shadow-[0_3px_0_#1d78ad]",
  },
  {
    icon: ListChecks,
    title: "Tasks & Projects",
    body: "Switch cleanly between List, Board, and Calendar views with subtasks, priorities, filters, and crisp green completion animations.",
    iconClass: "bg-gradient-to-br from-[#9dff98] to-[#3be374] text-[#0d2b15] shadow-[0_3px_0_#1f9849]",
  },
  {
    icon: Mail,
    title: "Smart Email Drafting",
    body: "Ask in plain language to draft emails with your Contact Book tone and signature, then launch Gmail or Outlook pre-filled in one click.",
    iconClass: "bg-gradient-to-br from-[#ffb8e4] to-[#f45cb6] text-[#45092d] shadow-[0_3px_0_#b93182]",
  },
  {
    icon: Library,
    title: "Memory, Docs & Travel",
    body: "Private searchable notes with trash recovery, PDF/image document vault with expiry tracking, goals, habits, and trip packing lists.",
    iconClass: "bg-gradient-to-br from-[#fff08a] to-[#ffc233] text-[#422900] shadow-[0_3px_0_#c98a09]",
  },
  {
    icon: ShieldCheck,
    title: "Private & Secure by Design",
    body: "Server-only API keys, Better Auth isolation, PostgreSQL Row Level Security, zero-PII telemetry, and one-click JSON export or account erase.",
    iconClass: "bg-gradient-to-br from-[#9cffea] to-[#2bd1b0] text-[#04362c] shadow-[0_3px_0_#168a73]",
  },
] as const;

const LANGUAGES = [
  { label: "English", code: "en" },
  { label: "हिन्दी", code: "hi" },
  { label: "తెలుగు", code: "te" },
  { label: "தமிழ்", code: "ta" },
  { label: "ಕನ್ನಡ", code: "kn" },
  { label: "മലയാളം", code: "ml" },
  { label: "বাংলা", code: "bn" },
  { label: "मराठी", code: "mr" },
  { label: "ગુજરાતી", code: "gu" },
  { label: "ਪੰਜਾਬੀ", code: "pa" },
] as const;

const INTEGRATIONS = [
  "Unlimited AI Assistant",
  "Google Calendar (.ics)",
  "Outlook Calendar (.ics)",
  "Gmail Compose",
  "Outlook Mail",
  "Bill & PDF Scanning",
  "PDF / Excel / CSV Exports",
] as const;

function Landing() {
  const { user, isPending } = useCurrentUserState();
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggleTheme() {
    const next = document.documentElement.classList.toggle("dark");
    setIsDark(next);
    localStorage.setItem("lifeos-theme", next ? "dark" : "light");
  }

  return (
    <div className="landing-page min-h-screen overflow-x-clip text-ink">
      {/* Sticky Glass Header matching Shell */}
      <header className="landing-header sticky top-0 z-30 border-b border-line/80 bg-card/82 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:px-6 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2 transition-opacity hover:opacity-85">
            <Mark className="size-7 sm:size-8" />
            <span className="font-display text-lg font-bold tracking-tight sm:text-2xl">LifeOS</span>
          </Link>

          <LandingSections />

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="motion-control grid size-9 shrink-0 place-items-center rounded-full border border-line bg-paper text-muted hover:text-ink sm:size-10"
            >
              {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            {isPending ? (
              <span className="h-9 w-24 rounded-full bg-line sm:h-10" aria-label="Loading" />
            ) : user ? (
              <Link to="/home">
                <Button intent="lime" size="sm" className="sm:h-10 sm:px-5 sm:text-sm">
                  Open App <ArrowRight className="size-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login" search={{ mode: "in" }} className="hidden sm:inline-flex">
                  <Button intent="quiet" size="sm" className="sm:h-10 sm:px-4">Sign in</Button>
                </Link>
                <Link to="/login" search={{ mode: "up" }}>
                  <Button intent="lime" size="sm" className="sm:h-10 sm:px-5 sm:text-sm">
                    Get started <ArrowRight className="size-3.5 sm:size-4" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="route-surface">
        {/* Vibrant Fundie Hero */}
        <section className="mx-auto max-w-7xl px-3.5 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-12 lg:px-8 lg:pt-16">
          <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-12">
            <div className="stagger min-w-0 space-y-5">
              <span className="inline-flex max-w-full items-center gap-2 rounded-full border-2 border-[#25b559] bg-good-soft px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0d2d15] shadow-[0_3px_0_#1f9849] dark:border-[#6ff87d] dark:bg-[#132f22] dark:text-[#77f87b]">
                <span className="live-dot text-good" />
                100% Free · Unlimited AI Usage
              </span>

              <h1 className="font-display text-4xl font-bold leading-[1.03] tracking-tight sm:text-5xl lg:text-6xl xl:text-[4.2rem]">
                Your life &amp; money.{" "}
                <span className="bg-gradient-to-r from-[#596eff] via-[#8a5cff] to-[#f45cb6] bg-clip-text text-transparent">
                  One joyful OS.
                </span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                Track tasks, calendars, notes, automated monthly salary, bills, EMIs, and savings goals — powered by{" "}
                <strong className="font-semibold text-ink">Sarvam AI</strong> across{" "}
                <strong className="font-semibold text-ink">10 Indian languages</strong> with zero limits.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to={user ? "/home" : "/login"}>
                  <Button intent="lime" className="h-12 px-6 text-sm font-extrabold sm:px-7 sm:text-base">
                    {user ? "Open LifeOS" : "Start free"} <ArrowRight className="size-4" />
                  </Button>
                </Link>
                <a href="#money">
                  <Button intent="quiet" className="h-12 px-5 text-sm font-bold sm:text-base">
                    Explore 12 money tools
                  </Button>
                </a>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-card px-3 py-1 text-xs font-extrabold text-ink shadow-xs">
                  <Wallet className="size-3.5 text-good" /> ₹0 Forever
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-card px-3 py-1 text-xs font-extrabold text-ink shadow-xs">
                  <InfinityIcon className="size-3.5 text-accent" /> Unlimited Assistant
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-card px-3 py-1 text-xs font-extrabold text-ink shadow-xs">
                  <Globe className="size-3.5 text-warn" /> 10 Languages
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-card px-3 py-1 text-xs font-extrabold text-ink shadow-xs">
                  <ShieldCheck className="size-3.5 text-good" /> RLS Isolated
                </span>
              </div>
            </div>

            {/* Live Fundie Workspace Preview */}
            <div className="fundie-card fundie-pop-bounce min-w-0 overflow-hidden bg-card p-3 sm:p-4" aria-label="Illustrative LifeOS workspace preview">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <Mark className="size-6" />
                  <span className="font-display text-sm font-bold">LifeOS Workspace</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-good-soft px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-good">
                  <span className="live-dot" /> Sample Preview
                </span>
              </div>

              <div className="grid gap-3">
                {/* Lime Savings Hero Card */}
                <div className="fundie-hero-lime p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] opacity-80">
                        <PiggyBank className="size-3.5" /> Savings Account
                      </p>
                      <p className="mt-1 font-display text-3xl font-bold leading-none num sm:text-4xl">₹10,000.00</p>
                    </div>
                    <span className="fundie-wobble grid size-11 shrink-0 place-items-center rounded-2xl border-2 border-[#c23b8f] bg-gradient-to-br from-[#ffaae1] to-[#ff66c0] text-[#45062c] shadow-[0_4px_0_#b22a7b]">
                      <TrendingUp className="size-5 stroke-[2.6]" />
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-extrabold">
                    <span className="rounded-full bg-[#0d2b15]/15 px-2.5 py-1 text-[#092411]">Available: ₹13,000</span>
                    <span className="rounded-full bg-white/70 px-2.5 py-1 text-[#0c3316]">Savings Rate: 33.3%</span>
                  </div>
                </div>

                {/* Peri Briefing Banner */}
                <div className="fundie-hero-peri p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-white/90">
                      <Sparkles className="size-3.5" /> Daily AI Briefing
                    </p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold">
                      <Volume2 className="size-3" /> Read aloud
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold leading-snug text-white">
                    Three tasks due today and your salary split posted automatically. Ask anything — unlimited AI.
                  </p>
                </div>

                {/* Bottom 2-Col Mini Row */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="fundie-hero-sun p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wide text-[#422900]">
                        <Flame className="size-3.5" /> 5-Day Streak
                      </span>
                      <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-extrabold text-[#422900]">LV 4</span>
                    </div>
                    <div className="mt-2.5 grid grid-cols-5 gap-1">
                      {["M", "T", "W", "T", "F"].map((d, i) => (
                        <span
                          key={`${d}-${i}`}
                          className="grid h-7 place-items-center rounded-lg bg-[#ff7d1a] text-[10px] font-extrabold text-white shadow-[0_2px_0_#bf4d00]"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[20px] border-2 border-line bg-paper p-3.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Quick Check</p>
                    <ul className="mt-2 space-y-1.5 text-xs font-semibold">
                      {[
                        { text: "Salary auto-credited", done: true },
                        { text: "Electricity bill scanned", done: true },
                        { text: "Review EMI rule check", done: false },
                      ].map((row) => (
                        <li key={row.text} className="flex items-center gap-2">
                          <span
                            className={cn(
                              "grid size-4 shrink-0 place-items-center rounded-full border-2",
                              row.done ? "border-good bg-good text-white" : "border-muted/40",
                            )}
                          >
                            {row.done ? <Check className="size-2.5 stroke-[3]" /> : null}
                          </span>
                          <span className={cn("truncate", row.done && "text-muted line-through")}>{row.text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Smooth Integrations Chip Strip */}
        <section id="integrations" className="mx-auto max-w-7xl px-3.5 pb-8 sm:px-6 lg:px-8">
          <div className="fundie-card flex flex-col gap-3 bg-card p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-5">
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-muted">Works seamlessly with</p>
            <div className="flex flex-wrap gap-2">
              {INTEGRATIONS.map((name) => (
                <span
                  key={name}
                  className="rounded-full border-2 border-line bg-paper px-3 py-1 text-xs font-bold text-ink"
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Colorful 8-Card Money & Financial Intelligence Grid */}
        <section id="money" className="mx-auto max-w-7xl px-3.5 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="fundie-pill-tag inline-flex items-center gap-1.5">
                <Wallet className="size-3.5" /> Save More Money Hub
              </span>
              <h2 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                12 tools that guard every rupee.
              </h2>
              <p className="mt-2 text-sm text-muted sm:text-base">
                Every balance, EMI rule, bill audit, and card ranking runs on deterministic backend math — never LLM guesswork.
              </p>
            </div>
          </div>

          <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MONEY_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <article
                  key={tool.title}
                  className={cn(
                    "card-interactive flex flex-col justify-between rounded-[26px] border-2 p-5",
                    tool.card,
                  )}
                >
                  <div>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider",
                        tool.pill,
                      )}
                    >
                      <Icon className="size-3.5 shrink-0" />
                      {tool.badge}
                    </span>
                    <h3 className="mt-3 font-display text-xl font-bold leading-tight">{tool.title}</h3>
                    <p className="mt-2 text-xs font-medium leading-relaxed opacity-90 sm:text-[13px]">
                      {tool.body}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Full Workspace Capabilities */}
        <section id="features" className="mx-auto max-w-7xl px-3.5 py-10 sm:px-6 sm:py-14 lg:px-8">
          <div className="max-w-2xl">
            <span className="fundie-pill-tag inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" /> Complete Life OS
            </span>
            <h2 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              Everything organized. Nothing noisy.
            </h2>
          </div>

          <div className="stagger mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WORKSPACE_FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <article key={f.title} className="fundie-card card-interactive p-5 sm:p-6">
                  <span className={cn("grid size-12 place-items-center rounded-2xl", f.iconClass)}>
                    <Icon className="size-5" />
                  </span>
                  <h3 className="mt-4 font-display text-xl font-bold sm:text-2xl">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 10 Indian Languages + Voice Agents Studio */}
        <section id="languages" className="mx-auto max-w-7xl px-3.5 py-10 sm:px-6 sm:py-14 lg:px-8">
          <div className="fundie-hero-peri rounded-[30px] p-5 sm:p-8 lg:p-10">
            <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/40 bg-white/20 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white backdrop-blur-sm">
                  <Globe className="size-3.5" /> 10 Indian Languages
                </span>
                <h2 className="mt-3 font-display text-3xl font-bold leading-tight text-white sm:text-4xl">
                  Speak, scan &amp; save in your own language.
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-white/90 sm:text-base">
                  Understands native scripts, code-mixed chat (Hinglish, Tenglish, Tanglish), and normalizes 8 Indic numeral scripts automatically — like{" "}
                  <strong className="rounded-lg bg-white/20 px-2 py-0.5 font-mono">₹౭౦౦ → ₹700</strong>.
                </p>

                <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {LANGUAGES.map((l) => (
                    <div
                      key={l.code}
                      className="flex items-center justify-between gap-1 rounded-2xl border border-white/30 bg-white/16 px-3 py-2 text-xs font-bold text-white backdrop-blur-sm"
                    >
                      <span className="truncate">{l.label}</span>
                      <span className="text-[10px] uppercase opacity-75">{l.code}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="min-w-0 rounded-[26px] border-2 border-white/25 bg-[#171c2b]/90 p-5 text-white shadow-xl backdrop-blur-md sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#77f87b]">
                    <Bot className="size-4" /> Voice Agents Studio
                  </span>
                  <span className="rounded-full bg-white/12 px-2.5 py-0.5 text-[10px] font-bold text-white/90">
                    Live Test Console
                  </span>
                </div>
                <h3 className="mt-2 font-display text-2xl font-bold">Build, deploy &amp; talk live</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-white/75 sm:text-sm">
                  Configure custom voice personas with allowed LifeOS capabilities (tasks, calendar, money, reminders, memory, and email) and chat by text or mic.
                </p>
                <div className="mt-5 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[#72d5ff]/50 bg-[#72d5ff]/12 p-3 text-center">
                    <p className="text-[10px] font-extrabold uppercase text-[#72d5ff]">Listen</p>
                    <p className="mt-0.5 text-sm font-extrabold">Saaras STT</p>
                  </div>
                  <div className="rounded-2xl border border-[#8ea2ff]/50 bg-[#8ea2ff]/15 p-3 text-center">
                    <p className="text-[10px] font-extrabold uppercase text-[#a8b8ff]">Think + Act</p>
                    <p className="mt-0.5 text-sm font-extrabold">Tool Calling</p>
                  </div>
                  <div className="rounded-2xl border border-[#77f87b]/50 bg-[#77f87b]/12 p-3 text-center">
                    <p className="text-[10px] font-extrabold uppercase text-[#77f87b]">Speak</p>
                    <p className="mt-0.5 text-sm font-extrabold">Bulbul TTS</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 100% Free Forever CTA */}
        <section id="plans" className="mx-auto max-w-7xl px-3.5 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="fundie-hero-lime mx-auto max-w-4xl rounded-[32px] p-6 text-center sm:p-10 lg:p-12">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-[#0d2d15] shadow-[0_2px_0_rgba(13,45,21,0.18)]">
              <Check className="size-3.5 stroke-[3]" /> 100% Free · Zero Limits
            </span>
            <h2 className="mt-4 font-display text-3xl font-bold leading-tight text-[#0d2b15] sm:text-5xl">
              All features, completely free.
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm font-medium leading-relaxed text-[#0d2b15]/85 sm:text-base">
              No paid plans, no upgrades, no daily AI message limits, and no credit card needed. Save more money, scan bills, organize your week, travel smarter, and share with your household.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to={user ? "/home" : "/login"}>
                <Button intent="ink" className="h-12 px-7 text-sm font-extrabold sm:text-base">
                  {user ? "Open LifeOS" : "Get started free"} <ArrowRight className="size-4" />
                </Button>
              </Link>
              <a href="#money">
                <Button intent="quiet" className="h-12 border-[#0d2b15]/20 bg-white/75 px-6 text-sm font-bold text-[#0d2b15] hover:bg-white">
                  <Plane className="size-4" /> See what’s inside
                </Button>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer matching workspace styling */}
      <footer className="border-t-2 border-line/80 bg-card/70 py-7 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-3.5 text-center text-xs text-muted sm:flex-row sm:px-6 sm:text-start lg:px-8">
          <div className="flex items-center gap-2">
            <Mark className="size-5" />
            <span className="font-display text-sm font-bold text-ink">LifeOS</span>
            <span>· Your life. One intelligent system.</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a href="#money" className="hover:text-ink">Money Hub</a>
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#languages" className="hover:text-ink">10 Languages</a>
            <span className="text-line">|</span>
            <span>100% Free · Unlimited AI</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
