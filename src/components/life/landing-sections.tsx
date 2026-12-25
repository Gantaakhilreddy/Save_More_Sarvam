import { useEffect, useState } from "react";

const sections = [
  { id: "integrations", label: "Integrations" },
  { id: "features", label: "Features" },
  { id: "plans", label: "Plans" },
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
    <nav aria-label="On this page" className="section-navigation">
      {sections.map(({ id, label }) => (
        <a key={id} href={`#${id}`} className="section-link" aria-current={active === id ? "location" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
