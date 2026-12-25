import { Link } from "@tanstack/react-router";
import { CalendarDays, Library, ListChecks } from "lucide-react";
import { Mark } from "@/components/life/mark";

const areas = [
  { icon: CalendarDays, label: "Calendar", detail: "See the day ahead" },
  { icon: ListChecks, label: "Tasks", detail: "Keep priorities in view" },
  { icon: Library, label: "Memory", detail: "Find what you saved" },
];

export function WorkspaceIntro() {
  return (
    <aside className="workspace-intro hidden lg:flex">
      <Link to="/" className="intro-brand">
        <Mark tone="paper" />
        <span>LifeOS</span>
      </Link>
      <div className="intro-content">
        <p className="intro-eyebrow">Personal workspace</p>
        <h2>One place for the day ahead.</h2>
        <p className="intro-description">Your plans, tasks, and saved information stay connected across your workspace.</p>
        <div className="intro-areas" aria-label="Workspace areas">
          {areas.map(({ icon: Icon, label, detail }) => (
            <div key={label} className="intro-area">
              <span className="intro-area-icon"><Icon className="size-5" /></span>
              <span><strong>{label}</strong><small>{detail}</small></span>
            </div>
          ))}
        </div>
      </div>
      <p className="intro-footer">LifeOS · Personal workspace</p>
    </aside>
  );
}
