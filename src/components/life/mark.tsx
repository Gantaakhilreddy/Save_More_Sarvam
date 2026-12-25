import { cn } from "@/lib/utils";

export function Mark({ className, tone = "ink" }: { className?: string; tone?: "ink" | "paper" }) {
  const tile = tone === "paper" ? "fill-paper" : "fill-ink";
  const ring = tone === "paper" ? "stroke-ink" : "stroke-paper";
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <rect width="32" height="32" rx="9" className={tile} />
      <circle cx="16" cy="16" r="7" fill="none" className={ring} strokeWidth="1.6" />
      <circle cx="16" cy="9" r="1.6" className="fill-accent" />
    </svg>
  );
}
