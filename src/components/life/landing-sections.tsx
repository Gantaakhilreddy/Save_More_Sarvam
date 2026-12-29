import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const sections = [
  { id: "money", label: "Money" },
  { id: "features", label: "Features" },
  { id: "languages", label: "Languages" },
  { id: "plans", label: "Free" },
] as const;

export function LandingSections() {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const update = () => {
      let current: string | null = null;
      const offset = (document.querySelector(".landing-header")?.getBoundingClientRect().height ?? 64) + 32;
      for (const { id } of sections) {
        const target = document.getElementById(id);
        if (target && target.getBoundingClientRect().top <= offset) current = id;
      }
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        current = sections.at(-1)?.id ?? current;
      }
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("hashchange", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("hashchange", update);
    };
  }, []);

  return (
    <nav aria-label="On this page" className="hidden items-center gap-1 rounded-full border-2 border-line/80 bg-card/90 p-1 shadow-xs md:flex">
      {sections.map(({ id, label }) => {
        const isActive = active === id;
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-current={isActive ? "location" : undefined}
            className={cn(
              "motion-control rounded-full px-3.5 py-1.5 text-xs font-extrabold tracking-wide",
              isActive
                ? "bg-gradient-to-b from-[#8cff88] to-[#3ee475] text-[#0d2d15] shadow-[0_2px_0_#1f9849]"
                : "text-muted hover:bg-ink/5 hover:text-ink",
            )}
          >
            {label}
          </a>
        );
      })}
    </nav>
  );
}
