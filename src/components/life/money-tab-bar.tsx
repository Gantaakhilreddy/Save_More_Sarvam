import {
  Banknote,
  Building2,
  Calculator,
  CreditCard,
  FileSearch,
  ListFilter,
  PlusCircle,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type MoneyTab =
  | "overview"
  | "add"
  | "history"
  | "salary"
  | "goals"
  | "bills"
  | "affordability"
  | "emi"
  | "bill_hunter"
  | "impulse_guard"
  | "bachat_saathi"
  | "bhav";

type TabDef = {
  id: MoneyTab;
  label: string;
  icon: typeof Sparkles;
  activeClass: string;
  badge?: number;
  badgeTone?: "danger" | "good" | "accent";
};

export function MoneyTabBar({
  active,
  onChange,
  counts,
}: {
  active: MoneyTab;
  onChange: (tab: MoneyTab) => void;
  counts: {
    txns: number;
    goals: number;
    overdueBills: number;
    budgetsAndBills: number;
  };
}) {
  const tabs: TabDef[] = [
    {
      id: "overview",
      label: "Overview",
      icon: Sparkles,
      activeClass: "border-[#25b559] bg-gradient-to-b from-[#8cff88] to-[#3ee475] text-[#0d2d15] shadow-[0_4px_0_#1f9849]",
    },
    {
      id: "add",
      label: "Add & Scan",
      icon: PlusCircle,
      activeClass: "border-[#dc9d14] bg-gradient-to-b from-[#ffeb7f] to-[#ffc838] text-[#452b00] shadow-[0_4px_0_#c4860a]",
    },
    {
      id: "history",
      label: "History",
      icon: ListFilter,
      activeClass: "border-[#4858db] bg-gradient-to-b from-[#8599ff] to-[#5a6df5] text-white shadow-[0_4px_0_#3948b8]",
      badge: counts.txns > 0 ? counts.txns : undefined,
      badgeTone: "accent",
    },
    {
      id: "salary",
      label: "Monthly Salary",
      icon: Banknote,
      activeClass: "border-[#2799d4] bg-gradient-to-b from-[#8ee2ff] to-[#39b4f7] text-[#063254] shadow-[0_4px_0_#1d78ad]",
    },
    {
      id: "goals",
      label: "Savings Goals",
      icon: Target,
      activeClass: "border-[#d9469f] bg-gradient-to-b from-[#ff9fdc] to-[#f45cb6] text-[#44092d] shadow-[0_4px_0_#b93182]",
      badge: counts.goals > 0 ? counts.goals : undefined,
      badgeTone: "good",
    },
    {
      id: "bills",
      label: "Budgets & Bills",
      icon: Receipt,
      activeClass: "border-[#844be0] bg-gradient-to-b from-[#c7a1ff] to-[#915ef7] text-white shadow-[0_4px_0_#6334c2]",
      badge: counts.overdueBills > 0 ? counts.overdueBills : undefined,
      badgeTone: "danger",
    },
    {
      id: "affordability",
      label: "Can I Afford It?",
      icon: ShieldCheck,
      activeClass: "border-[#e06a38] bg-gradient-to-b from-[#ffb38a] to-[#ff7d47] text-[#451500] shadow-[0_4px_0_#b84517]",
    },
    {
      id: "emi",
      label: "Loan & EMI",
      icon: Calculator,
      activeClass: "border-[#1fa88e] bg-gradient-to-b from-[#7ef5dc] to-[#2bd1b0] text-[#04362c] shadow-[0_4px_0_#168a73]",
    },
    {
      id: "bill_hunter",
      label: "Bill Checker",
      icon: FileSearch,
      activeClass: "border-[#cf3b5b] bg-gradient-to-b from-[#ff8ba3] to-[#f24c6e] text-white shadow-[0_4px_0_#a3233e]",
    },
    {
      id: "impulse_guard",
      label: "Buy or Wait?",
      icon: ShieldAlert,
      activeClass: "border-[#cf8e0a] bg-gradient-to-b from-[#ffe475] to-[#ffb924] text-[#422a00] shadow-[0_4px_0_#a66d00]",
    },
    {
      id: "bachat_saathi",
      label: "Best Card",
      icon: CreditCard,
      activeClass: "border-[#4858db] bg-gradient-to-b from-[#8aa0ff] to-[#546cf5] text-white shadow-[0_4px_0_#3444b5]",
    },
    {
      id: "bhav",
      label: "Stock Check",
      icon: Building2,
      activeClass: "border-[#189c56] bg-gradient-to-b from-[#70f2ab] to-[#22c970] text-[#05331a] shadow-[0_4px_0_#117d43]",
    },
  ];

  return (
    <nav
      aria-label="Money sections"
      className="fundie-card flex flex-nowrap gap-2 overflow-x-auto bg-card p-2 snap-x snap-mandatory sm:flex-wrap sm:overflow-visible sm:p-2.5"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              "motion-control btn-tactile inline-flex h-10 shrink-0 snap-start items-center gap-2 rounded-full border-2 px-3.5 text-xs font-extrabold tracking-wide sm:px-4 sm:text-sm",
              isActive
                ? tab.activeClass
                : "border-line/90 bg-paper text-ink hover:border-accent/50 hover:bg-accent-soft/50",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span>{tab.label}</span>
            {tab.badge !== undefined ? (
              <span
                className={cn(
                  "num rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none",
                  isActive
                    ? "bg-black/15 text-current"
                    : tab.badgeTone === "danger"
                      ? "bg-danger/15 text-danger"
                      : tab.badgeTone === "good"
                        ? "bg-good-soft text-good"
                        : "bg-accent-soft text-accent",
                )}
              >
                {tab.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
