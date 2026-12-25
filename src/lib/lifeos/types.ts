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
  account: string; // 'main' | 'savings' | 'investments'
  counterpartyAccount: string;
  direction: string; // 'credit' | 'debit' | ''
  cycleId: string;
  reference: string;
  status: string; // 'completed' | 'pending' | 'cancelled'
};

export type RecurringAllocation = {
  id: number;
  name: string;
  category: string;
  amountMinor: number;
  currency: string;
  cadence: string;
  priority: number;
  destinationAccount: "main" | "savings" | "investments";
  enabled: boolean;
};

export type FinanceAuditLog = {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  detail: string;
  amountMinor: number | null;
  currency: string;
  createdAt: string;
};

export type FinanceConfig = {
  monthlySalaryMinor: number;
  salaryDay: number;
  salaryDescription: string;
  effectiveFromCycle: string;
  currency: string;
  destinationAccount: string;
  autoSalaryEnabled: boolean;
  monthlySavingsMinor: number;
  monthlyInvestmentMinor: number;
  emergencyReserveMinor: number;
  autoMonthEndTransfer: boolean;
  goalAllocationMode: "priority" | "percent" | "equal";
  updatedAt: string;
};

export type FinanceAccount = {
  account: "main" | "savings" | "investments";
  currency: string;
  balanceMinor: number;
};

export type FinanceCycle = {
  id: number;
  cycleId: string;
  currency: string;
  salaryCreditedMinor: number;
  salaryCreditedAt: string | null;
  savingsAllocatedMinor: number;
  savingsAllocatedAt: string | null;
  investmentAllocatedMinor: number;
  investmentAllocatedAt: string | null;
  otherAllocatedMinor: number;
  totalExpensesMinor: number;
  monthEndTransferredMinor: number;
  monthEndTransferredAt: string | null;
  closingBalanceMinor: number;
  status: string;
  detail: string;
};

export type SavingsGoalContribution = {
  id: number;
  goalId: number;
  amountMinor: number;
  currency: string;
  source: string;
  cycleId: string;
  note: string;
  contributedOn: string;
};

export type SavingsGoal = {
  id: number;
  name: string;
  category: string;
  description: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  currency: string;
  targetDate: string | null;
  priority: "low" | "med" | "high";
  status: "active" | "paused" | "completed";
  allocationPct: number;
  progressPct: number;
  remainingMinor: number;
  contributions: SavingsGoalContribution[];
};

export type PurchaseVerdict =
  | "necessary_and_affordable"
  | "necessary_but_unaffordable"
  | "not_necessary_now"
  | "affordable_not_recommended"
  | "unaffordable";

export type PurchaseAssessment = {
  verdict: PurchaseVerdict;
  verdictLabel: string;
  affordable: boolean;
  necessary: boolean;
  goodTimeNow: boolean;
  recommendation: string;
  waitingAdvice: string;
  alternativeSuggestion: string;
  aiAvailable: boolean;
  deterministic: {
    purchaseAmountMinor: number;
    incomeMinor: number;
    savingsAllocatedMinor: number;
    investmentAllocatedMinor: number;
    expenseMinor: number;
    upcomingBillsMinor: number;
    emergencyReserveMinor: number;
    safeToSpendMinor: number;
    remainingAfterMinor: number;
    shortfallMinor: number;
    monthsToSaveIfShort: number | null;
    savingsAccountBalanceMinor: number;
    investmentsBalanceMinor: number;
    impactsBills: boolean;
    impactsReserve: boolean;
  };
};

export type Budget = {
  id: number;
  category: string;
  amountMinor: number;
  currency: string;
  month: string;
  warningPct: number;
  criticalPct: number;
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
  status: string; // 'upcoming' | 'paid' | 'cancelled'
  paymentAccount: string;
  lastPaidOn: string | null;
  reminderDays: number;
  notes: string;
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

export type BillProposal = {
  extractionId: number;
  documentId: number | null;
  provider: string;
  billTitle: string;
  invoiceNumber: string;
  subtotalMinor: number | null;
  taxMinor: number | null;
  totalPayableMinor: number | null;
  currency: string;
  invoiceDate: string | null;
  dueDate: string | null;
  paymentDate: string | null;
  paymentStatus: "unpaid" | "paid" | "unknown";
  category: string;
  description: string;
  recurrenceHint: string;
  lineItems: { description: string; amountMinor: number | null; quantity?: number }[];
  confidence: "high" | "medium" | "low";
  needsAmountConfirmation: boolean;
  duplicateWarning: string;
  recurringSuggestion: string;
  status: "proposed" | "saved_bill" | "saved_expense" | "dismissed";
  linkedBillId: number | null;
  linkedTransactionId: number | null;
};

export type MessageMeta = {
  proposal?: { summary: string; blocks: ScheduleBlock[] };
  created?: { type: string; id: number }[];
  pending?: { summary: string; tool: string; args: Record<string, string | number> };
  emailDraft?: EmailDraft;
  billProposal?: BillProposal;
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
  financeConfig: FinanceConfig;
  financeAccounts: FinanceAccount[];
  financeCycles: FinanceCycle[];
  recurringAllocations: RecurringAllocation[];
  savingsGoals: SavingsGoal[];
  financeAuditLogs: FinanceAuditLog[];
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
