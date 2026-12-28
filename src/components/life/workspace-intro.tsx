import { Link } from "@tanstack/react-router";
import { Flame, PiggyBank, Sparkles, TrendingUp } from "lucide-react";
import { Mark } from "@/components/life/mark";

const areas = [
  { icon: PiggyBank, label: "Smart Savings & Goals", detail: "Track goals, streaks & XP badges" },
  { icon: Sparkles, label: "Sarvam AI Assistant", detail: "Auto-log bills & expenses in 10 languages" },
  { icon: Flame, label: "Daily Momentum", detail: "Tasks, calendar, habits & money connected" },
];

export function WorkspaceIntro() {
  return (
    <aside className="workspace-intro hidden lg:flex">
      <Link to="/" className="intro-brand">
        <Mark tone="paper" />
        <span>LifeOS</span>
      </Link>
      <div className="intro-content">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-1 text-xs font-extrabold uppercase tracking-[0.12em] text-white backdrop-blur-md">
          <Sparkles className="size-3.5" /> Playful Personal OS
        </span>
        <h2 className="mt-4">Save, flex & stay ahead every day.</h2>
        <p className="intro-description">
          Your vibrant command center for savings goals, instant bill scanning, tasks, calendar, and multilingual AI.
        </p>

        {/* Playful Fundie Mini Preview Cards */}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="fundie-hero-lime p-4">
            <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">Savings vibe</p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-display text-2xl font-bold num">LEVEL UP</span>
              <TrendingUp className="fundie-wobble size-6 shrink-0" />
            </div>
            <p className="mt-1 text-[11px] font-bold opacity-85">Live DB-backed tracking</p>
          </div>
          <div className="fundie-hero-sun p-4">
            <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">Instant setup</p>
            <p className="mt-1 font-display text-2xl font-bold">10 Langs</p>
            <p className="mt-1 text-[11px] font-bold opacity-85">Zero-reload theme switch</p>
          </div>
        </div>

        <div className="intro-areas" aria-label="Workspace areas">
          {areas.map(({ icon: Icon, label, detail }) => (
            <div key={label} className="intro-area">
              <span className="intro-area-icon"><Icon className="size-5" /></span>
              <span><strong>{label}</strong><small>{detail}</small></span>
            </div>
          ))}
        </div>
      </div>
      <p className="intro-footer">LifeOS · Personal Life Operating System</p>
    </aside>
  );
}
