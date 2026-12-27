import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import {
  AudioLines,
  BarChart3,
  Bell,
  Bot,
  Calendar,
  Check,
  Files,
  FolderKanban,
  House,
  Library,
  ListChecks,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Search,
  Settings,
  Sun,
  Target,
  Wallet,
  Workflow,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Mark } from "@/components/life/mark";
import { useI18n } from "@/components/life/i18n-provider";
import { LanguageSelector } from "@/components/life/language-selector";
import { PanelDialog } from "@/components/life/panel-dialog";
import { markNotificationsRead, runAutomations } from "@/lib/lifeos/api";
import { formatWhen, todayKey } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import type { TranslationKey } from "@/lib/lifeos/translations";
import { cn } from "@/lib/utils";

const NAV: { to: string; labelKey: TranslationKey; icon: typeof House }[] = [
  { to: "/home", labelKey: "nav.home", icon: House },
  { to: "/assistant", labelKey: "nav.assistant", icon: MessageSquare },
  { to: "/day", labelKey: "nav.day", icon: Sun },
  { to: "/calendar", labelKey: "nav.calendar", icon: Calendar },
  { to: "/tasks", labelKey: "nav.tasks", icon: ListChecks },
  { to: "/projects", labelKey: "nav.projects", icon: FolderKanban },
  { to: "/memory", labelKey: "nav.memory", icon: Library },
  { to: "/documents", labelKey: "nav.documents", icon: Files },
  { to: "/money", labelKey: "nav.money", icon: Wallet },
  { to: "/goals", labelKey: "nav.goals", icon: Target },
  { to: "/travel", labelKey: "nav.travel", icon: Plane },
  { to: "/analytics", labelKey: "nav.analytics", icon: BarChart3 },
  { to: "/voice-agents", labelKey: "nav.voiceAgents", icon: Bot },
  { to: "/content-studio", labelKey: "nav.contentStudio", icon: AudioLines },
  { to: "/cowork", labelKey: "nav.cowork", icon: Workflow },
  { to: "/automations", labelKey: "nav.automations", icon: Workflow },
  { to: "/settings", labelKey: "nav.settings", icon: Settings },
];

const MOBILE: { to: string; labelKey: TranslationKey; icon: typeof House }[] = [
  { to: "/home", labelKey: "nav.home", icon: House },
  { to: "/day", labelKey: "nav.mobile.day", icon: Sun },
  { to: "/assistant", labelKey: "nav.mobile.ask", icon: MessageSquare },
  { to: "/tasks", labelKey: "nav.tasks", icon: ListChecks },
];

const NAV_SECTIONS: { labelKey: TranslationKey; items: typeof NAV }[] = [
  { labelKey: "nav.section.workspace", items: NAV.slice(0, 6) },
  { labelKey: "nav.section.lifeAreas", items: NAV.slice(6, 12) },
  { labelKey: "nav.section.aiStudio", items: NAV.slice(12, 15) },
  { labelKey: "nav.section.preferences", items: NAV.slice(15) },
];

export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { t, lang } = useI18n();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const previousPath = useRef(path);
  const contentRef = useRef<HTMLElement>(null);
  const ws = useLife((s) => s.ws);
  const refresh = useLife((s) => s.refresh);
  const [collapsed, setCollapsed] = useState(false);
  const [more, setMore] = useState(false);
  const [notes, setNotes] = useState(false);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState("");
  const [isDark, setIsDark] = useState(false);

  // Warm all primary section route chunks once the browser is idle so tab switches feel instant.
  useEffect(() => {
    const routes = NAV.map((n) => n.to).filter((to) => to !== path);
    let cancelled = false;
    const warm = async () => {
      for (const to of routes) {
        if (cancelled) break;
        try {
          await router.preloadRoute({ to });
        } catch {
          // Ignore preload failures (e.g. offline); navigation will retry.
        }
      }
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(() => void warm(), { timeout: 1500 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(() => void warm(), 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [router]);

  useEffect(() => {
    if (previousPath.current === path) return;
    previousPath.current = path;
    const frame = window.requestAnimationFrame(() => contentRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [path]);

  useEffect(() => {
    const saved = localStorage.getItem("lifeos-sidebar");
    if (saved === "collapsed") setCollapsed(true);
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  useEffect(() => {
    if (!ws) return;
    const theme = ws.profile.theme;
    if (theme === "light" || theme === "dark") {
      document.documentElement.classList.toggle("dark", theme === "dark");
      localStorage.setItem("lifeos-theme", theme);
      setIsDark(theme === "dark");
    }
  }, [ws]);

  useEffect(() => {
    if (!ws?.profile.onboarded) return;
    const key = `lifeos-auto-${todayKey(ws.profile.timezone)}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    void runAutomations({ data: { force: false } }).then((res) => {
      if (res.ok && res.ran > 0) void refresh();
    });
  }, [ws?.profile.onboarded, ws?.profile.timezone, refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((v) => !v);
      } else if (e.key === "Escape") {
        setPalette(false);
        setNotes(false);
        setMore(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unread = ws?.notifications.filter((n) => !n.read).length ?? 0;
  const draftCount = ws?.emailDrafts.filter((d) => d.status === "draft").length ?? 0;
  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const links = NAV.filter((n) => t(n.labelKey).toLowerCase().includes(q) || n.to.includes(q));
    const projects = q ? (ws?.projects ?? []).filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(q)).slice(0, 4) : [];
    const tasks = (ws?.tasks ?? []).filter((tk) => `${tk.title} ${tk.category}`.toLowerCase().includes(q)).slice(0, 5);
    const events = (ws?.events ?? []).filter((e) => `${e.title} ${e.location}`.toLowerCase().includes(q)).slice(0, 4);
    const memories = (ws?.memories ?? []).filter((m) => !m.deletedAt && `${m.title} ${m.body} ${m.tags}`.toLowerCase().includes(q)).slice(0, 4);
    const docs = q ? (ws?.documents ?? []).filter((d) => `${d.filename} ${d.category} ${d.tags}`.toLowerCase().includes(q)).slice(0, 4) : [];
    const goals = q ? (ws?.goals ?? []).filter((g) => g.title.toLowerCase().includes(q)).slice(0, 3) : [];
    const contacts = q ? (ws?.contacts ?? []).filter((c) => `${c.name} ${c.email} ${c.role}`.toLowerCase().includes(q)).slice(0, 3) : [];
    const trips = q ? (ws?.trips ?? []).filter((tr) => `${tr.title} ${tr.destination}`.toLowerCase().includes(q)).slice(0, 3) : [];
    return { links, projects, tasks, events, memories, docs, goals, contacts, trips };
  }, [query, ws, t]);

  function toggleSidebar() {
    setCollapsed((v) => {
      localStorage.setItem("lifeos-sidebar", v ? "open" : "collapsed");
      return !v;
    });
  }

  function toggleTheme() {
    const next = document.documentElement.classList.toggle("dark");
    setIsDark(next);
    localStorage.setItem("lifeos-theme", next ? "dark" : "light");
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <aside
        className={cn(
          "workspace-sidebar fixed inset-y-0 start-0 z-30 hidden flex-col border-e border-line bg-card md:flex",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <Link to="/home" className={cn("flex h-20 shrink-0 items-center gap-2.5 px-5 transition-opacity hover:opacity-85", collapsed && "justify-center px-0")}>
          <Mark />
          {collapsed ? null : <span className="font-display text-2xl font-semibold tracking-tight">LifeOS</span>}
        </Link>
        <nav aria-label="Primary" className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          {NAV_SECTIONS.map((section) => <div key={section.labelKey}>
          {!collapsed && <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.13em] text-muted">{t(section.labelKey)}</p>}
          <div className="space-y-1">{section.items.map((item) => {
            const label = t(item.labelKey);
            const active = path === item.to;
            const Icon = item.icon;
            const badge = item.to === "/automations" && draftCount > 0 ? draftCount : 0;
            return (
              <Link
                key={item.to}
                to={item.to}
                title={label}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-[background-color,color,transform,box-shadow] duration-200 ease-out",
                  active
                    ? "nav-item-active bg-accent-soft text-accent font-semibold"
                    : "text-muted hover:translate-x-0.5 hover:bg-ink/6 hover:text-ink",
                  collapsed && "justify-center px-0 hover:translate-x-0",
                )}
              >
                <Icon className="size-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                {collapsed ? null : <span className="flex-1 truncate">{label}</span>}
                {!collapsed && badge > 0 ? (
                  <span className={cn("num rounded-full px-1.5 py-0.5 text-[10px] font-semibold", active ? "bg-paper/20 text-paper" : "bg-accent-soft text-accent")}>
                    {badge}
                  </span>
                ) : null}
              </Link>
            );
          })}</div></div>)}
        </nav>
        <div className="space-y-1.5 border-t border-line/70 p-2.5">
          {ws && !collapsed ? (
            <Link to="/billing" className="block rounded-xl bg-paper/70 px-3 py-2.5 text-xs text-muted transition-colors hover:bg-paper hover:text-ink">
              <div className="flex items-center justify-between font-medium text-ink">
                <span>{ws.plan.name} plan</span>
                <span className="num text-muted">{ws.aiUsed}/{ws.plan.aiDaily}</span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                <div
                  className="progress-sheen h-full rounded-full bg-accent"
                  style={{ width: `${Math.min(100, Math.round((ws.aiUsed / Math.max(1, ws.plan.aiDaily)) * 100))}%` }}
                />
              </div>
            </Link>
          ) : null}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? t("nav.expandSidebar") : t("nav.collapseSidebar")}
            aria-expanded={!collapsed}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-medium text-muted transition-colors hover:bg-ink/6 hover:text-ink"
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            {collapsed ? null : t("nav.collapseSidebar")}
          </button>
        </div>
      </aside>

      <div className={cn("workspace-body md:ps-60", collapsed && "md:ps-16")}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line/80 bg-card/82 px-4 backdrop-blur-xl sm:px-8">
          <Link to="/home" className="flex items-center gap-2 md:hidden">
            <Mark className="size-7" />
            <span className="font-display text-lg">LifeOS</span>
          </Link>
          <div className="hidden items-center gap-2 text-sm text-muted md:flex" aria-label="Current location">
            <Link to="/home" className="motion-control hover:text-ink">{t("nav.section.workspace")}</Link><span aria-hidden="true" className="text-line">/</span>
            <span aria-current="page" className="font-semibold text-ink">{(() => { const found = NAV.find((item) => item.to === path); return found ? t(found.labelKey) : (path === "/billing" ? "Plans" : path === "/admin" ? "Admin" : t("nav.section.workspace")); })()}</span>
          </div>
          <button
            type="button"
            onClick={() => { setQuery(""); setPalette(true); }}
            className="ms-auto flex h-10 items-center gap-2.5 rounded-full border border-line bg-card/80 px-3.5 text-sm text-muted shadow-xs transition-[background-color,border-color,box-shadow] duration-200 hover:border-ink/20 hover:bg-card hover:text-ink"
          >
            <Search className="size-4" />
            <span className="hidden sm:inline">{t("common.search")}…</span>
            <kbd className="hidden rounded-md border border-line bg-paper px-1.5 py-0.5 text-[10px] font-medium text-muted sm:inline">Ctrl K</kbd>
          </button>
          <LanguageSelector variant="compact" />
          <button
            type="button"
            aria-label={t("nav.notifications")}
            onClick={() => setNotes((v) => !v)}
            className="relative grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-ink/6 hover:text-ink"
          >
            <Bell className="size-4" />
            {unread > 0 ? (
              <span className="absolute end-2 top-2 flex size-2.5 text-accent">
                <span className="live-dot size-2.5" />
              </span>
            ) : null}
          </button>
          <button
            type="button"
            aria-label={t("nav.toggleTheme")}
            onClick={toggleTheme}
            className="motion-control grid size-10 place-items-center rounded-full text-muted hover:bg-ink/6 hover:text-ink"
          >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </header>
        <main ref={contentRef} id="content" tabIndex={-1} className="route-surface mx-auto w-full max-w-[92rem] px-4 py-7 pb-28 sm:px-8 lg:py-9 md:pb-12">
          <div key={path} className="route-enter">
            {children}
          </div>
        </main>
      </div>

      <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-card md:hidden">
        {MOBILE.map((item) => {
          const Icon = item.icon;
          const active = path === item.to;
          return (
            <Link key={item.to} to={item.to} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors", active ? "text-accent" : "text-muted")}>
              <Icon className="size-5" />
              {t(item.labelKey)}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMore(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted">
          <Menu className="size-5" />
          {t("nav.more")}
        </button>
      </nav>

      <PanelDialog open={more} onClose={() => setMore(false)} title={t("nav.more")} placement="sheet">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl">{t("nav.more")}</h2>
              <button type="button" aria-label={t("common.close")} className="grid size-10 place-items-center rounded-full hover:bg-ink/6" onClick={() => setMore(false)}>
                <X className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {NAV.filter((n) => !MOBILE.some((m) => m.to === n.to)).map((item) => (
                <Link key={item.to} to={item.to} onClick={() => setMore(false)} className="flex h-12 items-center gap-2.5 rounded-xl px-3 text-sm font-medium hover:bg-ink/6">
                  <item.icon className="size-4 text-muted" />
                  {t(item.labelKey)}
                </Link>
              ))}
              <Link to="/billing" onClick={() => setMore(false)} className="flex h-12 items-center rounded-xl px-3 text-sm font-medium hover:bg-ink/6">
                Plans
              </Link>
              {ws?.profile.isAdmin ? (
                <Link to="/admin" onClick={() => setMore(false)} className="flex h-12 items-center rounded-xl px-3 text-sm font-medium hover:bg-ink/6">
                  Admin
                </Link>
              ) : null}
            </div>
      </PanelDialog>

      <PanelDialog open={notes} onClose={() => setNotes(false)} title={t("nav.notifications")} placement="notifications">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl">{t("nav.notifications")}</h2>
              <button
                type="button"
                className="rounded-full px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
                onClick={() => {
                  void markNotificationsRead().then(() => refresh());
                  toast.success(t("common.updated"));
                }}
              >
                {t("nav.markAllRead")}
              </button>
            </div>
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {(ws?.notifications ?? []).length === 0 ? <li className="py-6 text-center text-sm text-muted">{t("nav.noNotifications")}</li> : null}
              {ws?.notifications.map((n) => (
                <li key={n.id} className={cn("rounded-xl p-2.5 text-sm transition-colors hover:bg-paper", !n.read && "bg-accent-soft/50")}>
                  <Link to={(n.href || "/home") as "/home"} onClick={() => setNotes(false)} className="block">
                    <p className="font-medium text-ink">{n.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{n.body}</p>
                    <p className="mt-1 text-[11px] text-muted/80">{formatWhen(n.createdAt, ws.profile.timezone, lang, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
                  </Link>
                </li>
              ))}
            </ul>
      </PanelDialog>

      <PanelDialog open={palette} onClose={() => setPalette(false)} title={t("common.search")} placement="search">
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="size-4 text-muted" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("nav.searchPlaceholder")}
                className="h-14 w-full bg-transparent text-sm outline-none placeholder:text-muted/70"
              />
              <kbd className="rounded-md border border-line bg-paper px-1.5 py-0.5 text-[10px] text-muted">Esc</kbd>
            </div>
            <div className="max-h-96 space-y-1 overflow-y-auto p-2">
              {hits.links.map((l) => (
                <Link key={l.to} to={l.to} onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <l.icon className="size-4 text-muted" /> {t(l.labelKey)}
                </Link>
              ))}
              {hits.events.map((ev) => (
                <Link key={`e-${ev.id}`} to="/calendar" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <Calendar className="size-4 text-accent" /> <span className="truncate">{ev.title}</span>
                </Link>
              ))}
              {hits.tasks.map((t) => (
                <Link key={`t-${t.id}`} to="/tasks" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <Check className="size-4 text-good" /> <span className="truncate">{t.title}</span>
                </Link>
              ))}
              {hits.memories.map((m) => (
                <Link key={`m-${m.id}`} to="/memory" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <Library className="size-4 text-muted" /> <span className="truncate">{m.title}</span>
                </Link>
              ))}
              {hits.projects.map((p) => (
                <Link key={`p-${p.id}`} to="/projects" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <FolderKanban className="size-4 text-accent" /> <span className="truncate">{p.name}</span>
                </Link>
              ))}
              {hits.docs.map((d) => (
                <Link key={`d-${d.id}`} to="/documents" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <Files className="size-4 text-muted" /> <span className="truncate">{d.filename}</span>
                </Link>
              ))}
              {hits.goals.map((g) => (
                <Link key={`g-${g.id}`} to="/goals" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <Target className="size-4 text-good" /> <span className="truncate">{g.title}</span>
                </Link>
              ))}
              {hits.contacts.map((c) => (
                <Link key={`c-${c.id}`} to="/automations" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <MessageSquare className="size-4 text-accent" /> <span className="truncate">{c.name}{c.role ? ` · ${c.role}` : ""}</span>
                </Link>
              ))}
              {hits.trips.map((tr) => (
                <Link key={`tr-${tr.id}`} to="/travel" onClick={() => setPalette(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors hover:bg-ink/6">
                  <Plane className="size-4 text-accent" /> <span className="truncate">{tr.title}</span>
                </Link>
              ))}
              {!hits.links.length && !hits.projects.length && !hits.tasks.length && !hits.memories.length && !hits.events.length && !hits.docs.length && !hits.goals.length && !hits.contacts.length && !hits.trips.length ? (
                <p className="py-8 text-center text-sm text-muted">{t("common.noResults")}</p>
              ) : null}
            </div>
      </PanelDialog>
    </div>
  );
}
