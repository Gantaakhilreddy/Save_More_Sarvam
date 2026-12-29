import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type IntroTone = "lime" | "sun" | "peri" | "pink" | "sky" | "violet" | "coral" | "mint";

const TONES: Record<IntroTone, { card: string; pill: string; icon: string; desc: string }> = {
  lime: {
    card: "border-[#25b559] bg-gradient-to-br from-[#9dff98] via-[#6cf286] to-[#3be374] text-[#0d2b15] shadow-[0_6px_0_#1f9849,0_18px_36px_-12px_rgba(47,212,109,0.45)] dark:border-[#6ff87d] dark:from-[#164a28] dark:via-[#123c22] dark:to-[#0f2f1c] dark:text-[#e8ffec] dark:shadow-[0_6px_0_#0f3b1e,0_0_30px_-8px_rgba(78,240,136,0.35)]",
    pill: "bg-white/85 text-[#0d2d15] shadow-[0_2px_0_rgba(13,45,21,0.2)] dark:bg-[#77f87b] dark:text-[#0d2d15]",
    icon: "text-[#0d2d15]",
    desc: "text-[#0d2b15]/85 dark:text-[#d5fce0]",
  },
  sun: {
    card: "border-[#e0a31a] bg-gradient-to-br from-[#fff08a] via-[#ffde59] to-[#ffc233] text-[#422900] shadow-[0_6px_0_#c98a09,0_18px_36px_-12px_rgba(255,196,54,0.45)] dark:border-[#ffe269] dark:from-[#4e3808] dark:via-[#3e2c07] dark:to-[#2e2105] dark:text-[#fff6cc] dark:shadow-[0_6px_0_#2b1f03,0_0_30px_-8px_rgba(255,214,84,0.32)]",
    pill: "bg-white/85 text-[#452b00] shadow-[0_2px_0_rgba(69,43,0,0.2)] dark:bg-[#ffe269] dark:text-[#452b00]",
    icon: "text-[#452b00]",
    desc: "text-[#422900]/85 dark:text-[#ffecb0]",
  },
  peri: {
    card: "border-[#4858db] bg-gradient-to-br from-[#8ea2ff] via-[#6d80ff] to-[#8a61ff] text-white shadow-[0_6px_0_#3948b8,0_18px_36px_-12px_rgba(92,112,255,0.48)] dark:border-[#8ca0ff] dark:from-[#26326e] dark:via-[#202a5c] dark:to-[#2b1f5e] dark:text-white dark:shadow-[0_6px_0_#1a224d,0_0_30px_-8px_rgba(111,135,255,0.40)]",
    pill: "bg-white/25 text-white backdrop-blur-sm border border-white/40 dark:bg-[#7d92ff] dark:text-[#0d153d]",
    icon: "text-white dark:text-[#0d153d]",
    desc: "text-white/90",
  },
  pink: {
    card: "border-[#db469f] bg-gradient-to-br from-[#ffb8e4] via-[#ff88d1] to-[#f45cb6] text-[#45092d] shadow-[0_6px_0_#b93182,0_18px_36px_-12px_rgba(244,92,182,0.45)] dark:border-[#ff88d1] dark:from-[#52183a] dark:via-[#42132e] dark:to-[#320e23] dark:text-[#ffe5f5] dark:shadow-[0_6px_0_#310b22,0_0_30px_-8px_rgba(255,136,209,0.36)]",
    pill: "bg-white/85 text-[#4a0a30] shadow-[0_2px_0_rgba(74,10,48,0.2)] dark:bg-[#ff88d1] dark:text-[#44092d]",
    icon: "text-[#4a0a30]",
    desc: "text-[#45092d]/85 dark:text-[#ffd3ee]",
  },
  sky: {
    card: "border-[#2799d4] bg-gradient-to-br from-[#a3e7ff] via-[#6ed2ff] to-[#3ab2ff] text-[#063254] shadow-[0_6px_0_#1d78ad,0_18px_36px_-12px_rgba(58,178,255,0.45)] dark:border-[#72d5ff] dark:from-[#123d57] dark:via-[#0f3147] dark:to-[#0c2638] dark:text-[#e3f7ff] dark:shadow-[0_6px_0_#092030,0_0_30px_-8px_rgba(114,213,255,0.35)]",
    pill: "bg-white/85 text-[#063254] shadow-[0_2px_0_rgba(6,50,84,0.2)] dark:bg-[#72d5ff] dark:text-[#063254]",
    icon: "text-[#063254]",
    desc: "text-[#063254]/85 dark:text-[#c7efff]",
  },
  violet: {
    card: "border-[#844be0] bg-gradient-to-br from-[#d9beff] via-[#b88fff] to-[#9562f7] text-[#280e52] shadow-[0_6px_0_#6334c2,0_18px_36px_-12px_rgba(149,98,247,0.45)] dark:border-[#b68eff] dark:from-[#372063] dark:via-[#2c1950] dark:to-[#22133e] dark:text-[#f2e8ff] dark:shadow-[0_6px_0_#1d1036,0_0_30px_-8px_rgba(182,142,255,0.38)]",
    pill: "bg-white/85 text-[#2a1154] shadow-[0_2px_0_rgba(42,17,84,0.2)] dark:bg-[#b68eff] dark:text-[#210b45]",
    icon: "text-[#2a1154]",
    desc: "text-[#280e52]/85 dark:text-[#e4d4ff]",
  },
  coral: {
    card: "border-[#e06a38] bg-gradient-to-br from-[#ffc6ab] via-[#ff9d74] to-[#ff7b52] text-[#451500] shadow-[0_6px_0_#b84517,0_18px_36px_-12px_rgba(255,123,82,0.45)] dark:border-[#ff9d74] dark:from-[#542412] dark:via-[#421c0e] dark:to-[#32150a] dark:text-[#ffece4] dark:shadow-[0_6px_0_#301308,0_0_30px_-8px_rgba(255,157,116,0.35)]",
    pill: "bg-white/85 text-[#451500] shadow-[0_2px_0_rgba(69,21,0,0.2)] dark:bg-[#ff946b] dark:text-[#451500]",
    icon: "text-[#451500]",
    desc: "text-[#451500]/85 dark:text-[#ffd9ca]",
  },
  mint: {
    card: "border-[#1fa88e] bg-gradient-to-br from-[#9cffea] via-[#66ebd0] to-[#2bd1b0] text-[#04362c] shadow-[0_6px_0_#168a73,0_18px_36px_-12px_rgba(43,209,176,0.45)] dark:border-[#66ebd0] dark:from-[#10453b] dark:via-[#0d3730] dark:to-[#0a2b25] dark:text-[#e0fff8] dark:shadow-[0_6px_0_#08241f,0_0_30px_-8px_rgba(102,235,208,0.35)]",
    pill: "bg-white/85 text-[#04362c] shadow-[0_2px_0_rgba(4,54,44,0.2)] dark:bg-[#66ebd0] dark:text-[#04362c]",
    icon: "text-[#04362c]",
    desc: "text-[#04362c]/85 dark:text-[#c7fff2]",
  },
};

export function SectionIntro({
  icon: Icon,
  badge,
  title,
  description,
  tone = "peri",
  action,
  className,
}: {
  icon: LucideIcon;
  badge: string;
  title: string;
  description: string;
  tone?: IntroTone;
  action?: ReactNode;
  className?: string;
}) {
  const style = TONES[tone];
  return (
    <section
      className={cn(
        "fundie-pop-bounce relative z-0 mb-6 block overflow-hidden rounded-[24px] border-2 p-4 transition-transform duration-300 sm:mb-8 sm:rounded-[28px] sm:p-6 lg:mb-10",
        style.card,
        className,
      )}
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <span
            className={cn(
              "inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider",
              style.pill,
            )}
          >
            <Icon className={cn("size-3.5 shrink-0", style.icon)} />
            <span className="truncate">{badge}</span>
          </span>
          <h1 className="font-display text-2xl font-bold leading-[1.16] tracking-tight sm:text-3xl lg:text-4xl">
            {title}
          </h1>
          <p className={cn("max-w-2xl text-sm font-medium leading-relaxed sm:text-[15px]", style.desc)}>
            {description}
          </p>
        </div>
        {action ? (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto md:max-w-[48%] md:shrink-0 md:justify-end md:pt-1">
            {action}
          </div>
        ) : null}
      </div>
    </section>
  );
}
