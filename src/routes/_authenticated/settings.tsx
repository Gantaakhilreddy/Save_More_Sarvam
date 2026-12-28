import { createFileRoute, Link } from "@tanstack/react-router";
import { Calendar, Mail, Settings, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Card, Field, Select, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { LanguageSelector } from "@/components/life/language-selector";
import { signOut } from "@/lib/auth/client";
import { UserButton } from "@/lib/auth/gates";
import { clearSample, createHousehold, createSupport, deleteAccount, exportData, joinHousehold, leaveHousehold, seedSample, updateProfile } from "@/lib/lifeos/api";
import { CURRENCIES } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";

export const Route = createFileRoute("/_authenticated/settings")({ component: SettingsPage });

function SettingsPage() {
  const ws = useLife((s) => s.ws);
  const { lang, setLang, t } = useI18n();
  const [home, setHome] = useState("Home");
  const [code, setCode] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [phrase, setPhrase] = useState("");
  if (!ws) return null;
  const p = ws.profile;
  const googleConn = ws.calendarConnections.find((c) => c.provider === "google");
  const outlookConn = ws.calendarConnections.find((c) => c.provider === "outlook");

  function setTheme(theme: string) {
    if (theme === "dark") document.documentElement.classList.add("dark");
    else if (theme === "light") document.documentElement.classList.remove("dark");
    else document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
    localStorage.setItem("lifeos-theme", theme === "system" ? "" : theme);
    if (theme === "system") localStorage.removeItem("lifeos-theme");
  }

  return (
    <div className="max-w-3xl space-y-6">
      <SectionIntro
        icon={Settings}
        badge="Preferences"
        title={t("settings.title")}
        description="Customize your profile, currency, theme, display language across 10 Indian languages, linked calendars, household sharing, and data exports."
        tone="violet"
      />

      <Card>
        <h2 className="mb-4 font-display text-2xl">{t("settings.profile")}</h2>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void commit(() => updateProfile({
            data: {
              name: String(data.get("name") || ""),
              timezone: String(data.get("timezone") || "UTC"),
              currency: String(data.get("currency") || "INR"),
              locale: lang,
              theme: String(data.get("theme") || "system"),
            },
          }), t("settings.profileSaved"));
        }}>
          <Field label={t("settings.name")}><TextInput name="name" defaultValue={p.preferredName} /></Field>
          <Field label={t("settings.timezone")}><TextInput name="timezone" defaultValue={p.timezone} /></Field>
          <Field label={t("settings.currency")}>
            <Select name="currency" defaultValue={p.currency}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
          <Field label={t("settings.theme")}>
            <Select name="theme" defaultValue={p.theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="system">{t("settings.theme.system")}</option><option value="light">{t("settings.theme.light")}</option><option value="dark">{t("settings.theme.dark")}</option>
            </Select>
          </Field>
          <div className="sm:col-span-2 space-y-2 rounded-xl border border-line bg-paper/50 p-3.5">
            <p className="text-sm font-medium text-ink">{t("settings.languageLabel")}</p>
            <LanguageSelector variant="pills" value={lang} onChange={(code) => setLang(code)} />
            <p className="text-xs text-muted">{t("settings.languageHint")}</p>
          </div>
          <div className="flex items-end">
            <Button type="submit" intent="primary" className="w-full sm:w-auto">{t("settings.saveProfile")}</Button>
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-4 font-display text-2xl">{t("settings.integrations")}</h2>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper/60 p-3.5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent"><Sparkles className="size-4" /></span>
              <div>
                <p className="text-sm font-medium">LifeOS Assistant</p>
                <p className="text-xs text-muted">Configured securely on the server — credentials are never sent to your browser.</p>
              </div>
            </div>
            <Badge tone={ws.aiAvailable ? "good" : "warn"}>{ws.aiAvailable ? "Connected" : "Temporarily unavailable"}</Badge>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper/60 p-3.5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"><Calendar className="size-4" /></span>
              <div>
                <p className="text-sm font-medium">Google Calendar</p>
                <p className="text-xs text-muted">
                  {googleConn ? `${googleConn.eventCount} event(s) synced via iCal (.ics)` : "Connect with your secret iCal (.ics) feed URL or import an .ics file."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={googleConn ? "google" : "neutral"}>{googleConn ? "Linked" : "Not linked"}</Badge>
              <Link to="/calendar"><Button size="sm" intent="quiet">Manage</Button></Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper/60 p-3.5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300"><Calendar className="size-4" /></span>
              <div>
                <p className="text-sm font-medium">Outlook Calendar</p>
                <p className="text-xs text-muted">
                  {outlookConn ? `${outlookConn.eventCount} event(s) synced via iCal (.ics)` : "Connect with your published Outlook ICS link or import an .ics file."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={outlookConn ? "outlook" : "neutral"}>{outlookConn ? "Linked" : "Not linked"}</Badge>
              <Link to="/calendar"><Button size="sm" intent="quiet">Manage</Button></Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper/60 p-3.5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-ink/8 text-ink"><Mail className="size-4" /></span>
              <div>
                <p className="text-sm font-medium">Automated Email Drafting (Gmail & Outlook)</p>
                <p className="text-xs text-muted">AI writes and saves drafts automatically, then opens Gmail or Outlook pre-filled in one click.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone="good">Ready</Badge>
              <Link to="/assistant"><Button size="sm" intent="quiet">Open assistant</Button></Link>
            </div>
          </div>
        </div>
        {p.isAdmin ? (
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <Link to="/admin" className="text-accent hover:underline">Admin</Link>
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="mb-3 font-display text-2xl">Household</h2>
        {p.householdId ? (
          <div className="text-sm">
            <p>{p.householdName} · code {p.householdCode} · {p.householdMembers} people</p>
            <Button className="mt-3" intent="quiet" onClick={() => void commit(() => leaveHousehold(), "Left household")}>Leave</Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <TextInput value={home} onChange={(e) => setHome(e.target.value)} className="max-w-xs" />
            <Button onClick={() => void commit(() => createHousehold({ data: { name: home } }), "Household created")}>Create</Button>
            <TextInput value={code} onChange={(e) => setCode(e.target.value)} placeholder="Join code" className="max-w-xs" />
            <Button intent="quiet" onClick={() => void commit(() => joinHousehold({ data: { code } }), "Joined")}>Join</Button>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-display text-2xl">Sample data</h2>
        <div className="flex flex-wrap gap-2">
          <Button intent="quiet" onClick={() => void commit(() => seedSample(), "Sample week loaded")}>Load a sample week</Button>
          <Button intent="ghost" onClick={() => void commit(() => clearSample(), "Sample data cleared")}>Clear sample data</Button>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 font-display text-2xl">Support</h2>
        <div className="space-y-3">
          <Field label="Subject"><TextInput value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field label="Message"><TextArea value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          <Button onClick={() => void commit(() => createSupport({ data: { subject, body } }), "Sent to the product owner").then((ok) => ok && setBody(""))}>Send</Button>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 font-display text-2xl">Your data</h2>
        <div className="space-y-4">
          <Button intent="quiet" onClick={() => void exportData().then((data) => {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "lifeos-export.json";
            a.click();
            URL.revokeObjectURL(url);
          })}>Export JSON</Button>
          <div className="border-t border-line pt-4">
            <Field label="Type DELETE to erase this account">
              <TextInput value={phrase} onChange={(e) => setPhrase(e.target.value)} className="max-w-xs" />
            </Field>
            <Button intent="danger" className="mt-3" onClick={() => void deleteAccount({ data: { phrase } }).then(async (res) => {
              if (!res.ok) toast.error(res.error);
              else {
                toast.success("Account deleted");
                await signOut("/");
              }
            })}>Delete account</Button>
          </div>
          <div className="pt-2"><UserButton /></div>
        </div>
      </Card>
    </div>
  );
}
