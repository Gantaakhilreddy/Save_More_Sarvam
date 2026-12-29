import * as Dialog from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonStyles = cva(
  "motion-control btn-tactile inline-flex items-center justify-center gap-2 rounded-full font-semibold disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
  {
    variants: {
      intent: {
        primary: "btn-shine bg-accent text-accent-fg shadow-[0_3px_0_rgba(53,68,184,0.45)] hover:shadow-[0_5px_0_rgba(53,68,184,0.45)] hover:brightness-105 active:translate-y-[2px]",
        lime: "btn-shine border-2 border-[#25b559] bg-gradient-to-b from-[#8cff88] to-[#3ee475] text-[#0d2d15] shadow-[0_4px_0_#1f9849] hover:brightness-105 active:translate-y-[2px] active:shadow-[0_1px_0_#1f9849]",
        sun: "btn-shine border-2 border-[#dc9d14] bg-gradient-to-b from-[#ffeb7f] to-[#ffc838] text-[#452b00] shadow-[0_4px_0_#c4860a] hover:brightness-105 active:translate-y-[2px] active:shadow-[0_1px_0_#c4860a]",
        pink: "btn-shine border-2 border-[#d9469f] bg-gradient-to-b from-[#ff9fdc] to-[#f45cb6] text-[#44092d] shadow-[0_4px_0_#b93182] hover:brightness-105 active:translate-y-[2px]",
        ink: "btn-shine bg-ink text-paper shadow-sm hover:shadow-md hover:opacity-95",
        quiet: "border-2 border-line bg-card text-ink shadow-[0_2px_0_rgba(68,86,180,0.08)] hover:border-accent/50 hover:bg-paper active:translate-y-[1px]",
        ghost: "bg-transparent text-ink hover:bg-ink/6",
        danger: "bg-danger text-danger-fg shadow-sm hover:brightness-105 hover:shadow-md",
      },
      size: {
        md: "h-10 px-4 text-sm",
        sm: "h-9 px-3 text-xs sm:text-sm",
        icon: "size-10",
      },
    },
    defaultVariants: { intent: "ink", size: "md" },
  },
);

export function Button({
  intent,
  size,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonStyles>) {
  return <button className={cn(buttonStyles({ intent, size }), className)} {...props} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 flex items-baseline justify-between gap-2 text-muted">
        <span>{label}</span>
        {hint ? <span className="text-xs opacity-75">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

const control =
  "h-11 w-full rounded-xl border border-line bg-paper px-3.5 text-sm text-ink outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-muted/65 focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/15";

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(control, props.className)} />;
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(control, "h-auto min-h-28 py-2.5 leading-relaxed", props.className)} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(control, "h-auto py-2.5 leading-normal", className)}
    />
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={cn(
        "rounded-[24px] border-2 border-line/80 bg-card p-5 shadow-card transition-[box-shadow,transform,border-color] duration-300 ease-out",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "neutral" | "accent" | "good" | "warn" | "danger" | "google" | "outlook";
  className?: string;
  children: ReactNode;
}) {
  const styles = {
    neutral: "bg-ink/6 text-muted",
    accent: "bg-accent-soft text-accent",
    good: "bg-good-soft text-good",
    warn: "bg-warn-soft text-warn",
    danger: "bg-danger/12 text-danger",
    google: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    outlook: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  }[tone];
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", styles, className)}>
      {children}
    </span>
  );
}

export function Empty({ title, body, action, icon }: { title: string; body: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="animate-page-in rounded-2xl border border-dashed border-line bg-card/40 px-6 py-12 text-center">
      {icon ? <div className="mx-auto mb-3 grid size-11 place-items-center rounded-2xl bg-ink/5 text-muted">{icon}</div> : null}
      <h3 className="font-display text-xl">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">{body}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-ink/35" />
          <Dialog.Content className="dialog-content modal-content rounded-3xl bg-card p-6 shadow-card-hover focus:outline-none">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="font-display text-2xl leading-tight">{title}</Dialog.Title>
                {description ? <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description> : null}
              </div>
              <Dialog.Close className="grid size-10 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-ink/6 hover:text-ink" aria-label="Close">
                <X className="size-4" />
              </Dialog.Close>
            </div>
            <div className="mt-5">{children}</div>
          </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function PageHead({ title, lede, action }: { title: string; lede?: string; action?: ReactNode }) {
  return (
    <div className="fundie-card page-heading mb-6 flex flex-col gap-4 border-accent/25 bg-gradient-to-br from-accent-soft/65 via-card to-card p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-6">
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-2xl font-bold leading-tight tracking-tight sm:text-3xl lg:text-4xl">{title}</h1>
        {lede ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted sm:text-[15px]">{lede}</p> : null}
      </div>
      {action ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end">{action}</div> : null}
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <main className="workspace-loading" aria-busy="true" aria-label="Opening workspace">
      <div className="workspace-loading-rail" aria-hidden="true" />
      <div className="workspace-loading-body" aria-hidden="true">
        <div className="skeleton-line skeleton-title" />
        <div className="skeleton-line skeleton-subtitle" />
        <div className="skeleton-panel" />
        <div className="skeleton-grid"><div className="skeleton-panel" /><div className="skeleton-panel" /></div>
      </div>
      <span className="sr-only" role="status">Opening your workspace</span>
    </main>
  );
}

export function Sample({ source }: { source?: string }) {
  if (source === "google") return <Badge tone="google">Google</Badge>;
  if (source === "outlook") return <Badge tone="outlook">Outlook</Badge>;
  if (source === "ai") return <Badge tone="accent">AI</Badge>;
  if (source !== "sample") return null;
  return <Badge tone="warn">Sample</Badge>;
}

export function Priority({ value }: { value: string }) {
  const tone = value === "high" ? "danger" : value === "med" ? "warn" : "neutral";
  return <Badge tone={tone} className="uppercase tracking-wider">{value}</Badge>;
}

export function ThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-label="Thinking">
      <span className="thinking-dot size-1.5 rounded-full bg-accent" />
      <span className="thinking-dot size-1.5 rounded-full bg-accent" />
      <span className="thinking-dot size-1.5 rounded-full bg-accent" />
    </span>
  );
}

/**
 * Production-grade animated green completion checkbox/button used across
 * Tasks, Subtasks, Goals, Milestones, Habits, Travel, Bills, and Email Drafts.
 */
export function DoneCheck({
  checked,
  onToggle,
  label = "Mark done",
  size = "md",
  className,
}: {
  checked: boolean;
  onToggle: () => void;
  label?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const dim = size === "sm" ? "size-5" : "size-6";
  const icon = size === "sm" ? "size-3" : "size-3.5";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "motion-control btn-tactile relative grid shrink-0 place-items-center rounded-full border-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-good",
        dim,
        checked
          ? "done-check-pop border-good bg-good text-white shadow-sm shadow-good/30"
          : "border-muted/40 bg-transparent text-transparent hover:scale-105 hover:border-good hover:bg-good-soft/60",
        className,
      )}
    >
      {checked ? <span key="ring" className="done-ring-burst" aria-hidden="true" /> : null}
      <svg viewBox="0 0 16 16" fill="none" className={icon} aria-hidden="true">
        <path
          d="M3.5 8.5L6.5 11.5L12.5 4.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={checked ? "done-check-stroke" : ""}
        />
      </svg>
    </button>
  );
}
