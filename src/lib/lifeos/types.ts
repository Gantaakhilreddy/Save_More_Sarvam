export type Err = { ok: false; error: string };
export type Result<T extends object = { ok: true }> = ({ ok: true } & T) | Err;

export type Plan = {
  id: string;
  name: string;
  priceLabel: string;
  blurb: string;
  aiDaily: number;
  aiTokenDaily: number;
  memoryLimit: number;
  automationLimit: number;
  docLimit: number;
  taskLimit: number;
};

export type NotificationPrefs = {
  bills: boolean;
  tasks: boolean;
  calendar: boolean;
  goals: boolean;
  budgets: boolean;
  proactive: boolean;
  emailDrafts: boolean;
};

export type Profile = {
  userId: string;
  preferredName: string;
  timezone: string;
  currency: string;
  locale: string;
  theme: string;
  focusAreas: string[];
  onboarded: boolean;
  planId: string;
  isAdmin: boolean;
  householdId: string | null;
  householdName: string | null;
  householdCode: string | null;
  householdMembers: number;
  widgets: string[];
  briefingDay: string;
  briefingText: string;
  email: string;
  notificationPrefs: NotificationPrefs;
  aiVoiceLang: string;
  aiVoiceSpeaker: string;
};

export type Project = {
  id: number;
  name: string;
  description: string;
  status: string;
  priority: string;
  deadline: string | null;
  progress: number;
  color: string;
  createdAt: string;
  updatedAt: string;
};

export type Subtask = { id: number; taskId: number; title: string; done: boolean };

export type Task = {
  id: number;
  title: string;
  notes: string;
  status: string;
  priority: string;
  dueAt: string | null;
  startAt: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  estimatedMinutes: number | null;
  actualMinutes: number | null;
  projectId: number | null;
  dependsOnTaskId: number | null;
  isTemplate: boolean;
  category: string;
  recurrence: string;
  visibility: string;
  source: string;
  completedAt: string | null;
  mine: boolean;
  ownerName: string;
  subtasks: Subtask[];
};

export type CalEvent = {
  id: number;
  title: string;
  location: string;
  notes: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  recurrence: string;
  reminderMinutes: number | null;
  category: string;
  color: string;
  projectId: number | null;
  visibility: string;
  source: string;
  mine: boolean;
  ownerName: string;
};

export type CalendarSyncRun = {
  id: number;
  provider: string;
  syncMode: string;
  status: string;
  importedCount: number;
  updatedCount: number;
  detail: string;
  ranAt: string;
};

export type Reminder = {
  id: number;
  title: string;
  remindAt: string;
  done: boolean;
  visibility: string;
  source: string;
  mine: boolean;
  ownerName: string;
};

export type Memory = {
  id: number;
  title: string;
  body: string;
  folder: string;
  tags: string;
  pinned: boolean;
  archived: boolean;
  deletedAt: string | null;
  isMeeting: boolean;
  projectId: number | null;
  source: string;
  updatedAt: string;
};

export type DocItem = {
  id: number;
  filename: string;
  mime: string;
  sizeBytes: number;
  snippet: string;
  tags: string;
  category: string;
  expiresOn: string | null;
  summary: string;
  version: number;
  ocrStatus: string;
  extractedJson: string;
  projectId: number | null;
  source: string;
  createdAt: string;
  hasPreview: boolean;
};

export type Txn = {
  id: number;
  kind: string; // 'income' | 'expense' | 'refund' | 'transfer'
  amountMinor: number;
  currency: string;
  category: string;
  subcategory: string;
  paymentMethod: string;
  merchant: string;
  recurrence: string;
  note: string;
  occurredOn: string;
  source: string;
};

export type Budget = {
  id: number;
  category: string;
  amountMinor: number;
  currency: string;
  month: string;
};

export type Bill = {
  id: number;
  name: string;
  amountMinor: number;
  currency: string;
  cadence: string;
  nextDue: string;
  category: string;
  active: boolean;
  source: string;
};

export type Milestone = { id: number; goalId: number; title: string; done: boolean; dueOn: string | null };

export type Goal = {
  id: number;
  title: string;
  details: string;
  category: string;
  weeklyTarget: string;
  monthlyTarget: string;
  deadline: string | null;
  status: string;
  progress: number;
  source: string;
  milestones: Milestone[];
};

export type Habit = {
  id: number;
  title: string;
  cadence: string;
  frequency: string;
  scheduledTime: string;
  source: string;
  logs: string[];
};

export type TripItem = { id: number; tripId: number; kind: string; title: string; detail: string; done: boolean };

export type TripExpense = {
  id: number;
  tripId: number;
  title: string;
  category: string;
  amountMinor: number;
  currency: string;
  spentOn: string;
};

export type Trip = {
  id: number;
  title: string;
  destination: string;
  startsOn: string | null;
  endsOn: string | null;
  budgetMinor: number;
  currency: string;
  notes: string;
  companions: string;
  transport: string;
  accommodation: string;
  bookingRefs: string;
  status: string;
  source: string;
  items: TripItem[];
  expenses: TripExpense[];
};

export type Automation = {
  id: number;
  name: string;
  triggerType: string;
  config: Record<string, number>;
  enabled: boolean;
  lastRunAt: string | null;
  lastError: string;
  source: string;
};

export type AutomationRun = {
  id: number;
  automationId: number | null;
  status: string;
  detail: string;
  ranAt: string;
};

export type Conversation = { id: number; title: string; createdAt: string };

export type ChatMessage = {
  id: number;
  role: string;
  content: string;
  meta: MessageMeta;
  createdAt: string;
};

export type ScheduleBlock = { title: string; start: string; end: string };

export type CalendarConnection = {
  id: number;
  provider: "google" | "outlook";
  label: string;
  feedUrl: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string;
  eventCount: number;
};

export type Contact = {
  id: number;
  name: string;
  firstName: string;
  lastName: string;
  organization: string;
  phone: string;
  email: string;
  role: string;
  relationship: string;
  category: string;
  favorite: boolean;
  preferredTone: string;
  signature: string;
  notes: string;
  source: string;
  createdAt: string;
  updatedAt: string;
};

export type EmailDraft = {
  id: number;
  recipientName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  tone: string;
  provider: string;
  status: string;
  sendStatus: "drafted" | "opened" | "user_confirmed_sent" | "verified_sent";
  openedAt: string | null;
  templateName: string;
  source: string;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MessageMeta = {
  proposal?: { summary: string; blocks: ScheduleBlock[] };
  created?: { type: string; id: number }[];
  pending?: { summary: string; tool: string; args: Record<string, string | number> };
  emailDraft?: EmailDraft;
};

export type Notice = {
  id: number;
  title: string;
  body: string;
  href: string;
  read: boolean;
  priority: string;
  category: string;
  createdAt: string;
};

export type AiAuditLog = {
  id: number;
  action: string;
  riskLevel: string;
  outcome: string;
  detail: string;
  tokens: number;
  createdAt: string;
};

export type Workspace = {
  profile: Profile;
  plan: Plan;
  plans: Plan[];
  aiUsed: number;
  aiTokensUsed: number;
  aiProvider: "sarvam";
  aiAvailable: boolean;
  smtpAvailable: boolean;
  googleOAuthAvailable: boolean;
  outlookOAuthAvailable: boolean;
  projects: Project[];
  tasks: Task[];
  events: CalEvent[];
  calendarSyncRuns: CalendarSyncRun[];
  reminders: Reminder[];
  memories: Memory[];
  documents: DocItem[];
  transactions: Txn[];
  budgets: Budget[];
  bills: Bill[];
  goals: Goal[];
  habits: Habit[];
  trips: Trip[];
  automations: Automation[];
  automationRuns: AutomationRun[];
  conversations: Conversation[];
  notifications: Notice[];
  calendarConnections: CalendarConnection[];
  emailDrafts: EmailDraft[];
  contacts: Contact[];
  aiAuditLogs: AiAuditLog[];
};
