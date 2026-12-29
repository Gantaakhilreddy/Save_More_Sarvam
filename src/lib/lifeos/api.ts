import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

function rec(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" ? (input as Record<string, unknown>) : {};
}
function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}
function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v);
}
function bool(v: unknown): boolean {
  return v === true;
}

export const listVoiceAgents = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listVoiceAgentsData } = await import("./studio-agents.server");
    return listVoiceAgentsData(context.userId);
  });

export const createVoiceAgent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      name: string;
      description?: string;
      languageCode?: string;
      speaker?: string;
      systemPrompt?: string;
      externalAppId?: string;
      capabilities?: string[];
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const { createVoiceAgentData } = await import("./studio-agents.server");
    return createVoiceAgentData(context.userId, data);
  });

export const toggleVoiceAgentDeploy = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; deployed: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleVoiceAgentDeployData } = await import("./studio-agents.server");
    return toggleVoiceAgentDeployData(context.userId, data.id, data.deployed);
  });

export const deleteVoiceAgent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteVoiceAgentData } = await import("./studio-agents.server");
    return deleteVoiceAgentData(context.userId, data.id);
  });

export const logVoiceAgentTurn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: { agentId?: number | null; mode: string; languageCode: string; transcript: string; reply: string; status: string }) =>
      input,
  )
  .handler(async ({ context, data }) => {
    const { logVoiceAgentTurnData } = await import("./studio-agents.server");
    return logVoiceAgentTurnData(context.userId, data);
  });

export const listPlans = createServerFn({ method: "GET" }).handler(async () => {
  const { listPlansPublic } = await import("./data.server");
  return listPlansPublic();
});

// ---- Advanced Financial Intelligence (Bill Hunter, Impulse Guard, Bachat Saathi, Bhav) ----

export const listBillAuditReports = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listBillAuditReportsData } = await import("./fin-intel.server");
    return listBillAuditReportsData(context.userId);
  });

export const analyzeBillAudit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      merchant?: string;
      billDate?: string;
      currency?: string;
      sourceKind?: "text" | "scan" | "manual";
      rawText?: string;
      originalTotal?: number | string;
      subtotal?: number | string;
      tax?: number | string;
      taxRatePct?: number | string;
      discount?: number | string;
      items?: { name: string; qty?: number; amount: number | string }[];
      fees?: { label: string; amount: number | string }[];
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const { analyzeBillAuditData } = await import("./fin-intel.server");
    return analyzeBillAuditData(context.userId, data);
  });

export const addAuditedBillToExpenses = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { reportId: number; useCalculated?: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { addAuditedBillToExpensesData } = await import("./fin-intel.server");
    return addAuditedBillToExpensesData(context.userId, data.reportId, data.useCalculated);
  });

export const deleteBillAuditReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteBillAuditReportData } = await import("./fin-intel.server");
    return deleteBillAuditReportData(context.userId, data.id);
  });

export const listImpulseChecks = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listImpulseChecksData } = await import("./fin-intel.server");
    return listImpulseChecksData(context.userId);
  });

export const runImpulseCheck = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      itemName: string;
      amount: number | string;
      category?: string;
      scenario?: string;
      tenureMonths?: number;
      annualRatePct?: number;
      existingEmis?: number | string;
      monthlyIncomeOverride?: number | string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const { runImpulseCheckData } = await import("./fin-intel.server");
    return runImpulseCheckData(context.userId, data);
  });

export const simulateNegotiationTurn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      scenario: "limited_time" | "bnpl" | "no_cost_emi" | "subscription" | "card_upgrade" | "electronics";
      itemName: string;
      userReply: string;
      languageCode?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const { simulateNegotiationTurnData } = await import("./fin-intel.server");
    return simulateNegotiationTurnData(context.userId, data);
  });

export const deleteImpulseCheck = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteImpulseCheckData } = await import("./fin-intel.server");
    return deleteImpulseCheckData(context.userId, data.id);
  });

export const listCreditCardsAndUsage = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input?: { cycleId?: string }) => input)
  .handler(async ({ context, data }) => {
    const { listCreditCardsAndUsageData } = await import("./fin-intel.server");
    return listCreditCardsAndUsageData(context.userId, data?.cycleId);
  });

export const addCreditCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      cardName: string;
      issuer: string;
      network?: string;
      rewardType?: "cashback" | "points";
      currency?: string;
      annualFee?: number | string;
      defaultRewardPct: number | string;
      categoryRates?: Record<string, number>;
      monthlyCap?: number | string;
      minSpend?: number | string;
      fxFeePct?: number | string;
      verifiedNote?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const { addCreditCardData } = await import("./fin-intel.server");
    return addCreditCardData(context.userId, data);
  });

export const logCardUsage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: { cardId: number; category: string; spend: number | string; cashback?: number | string; description?: string; cycleId?: string }) =>
      input,
  )
  .handler(async ({ context, data }) => {
    const { logCardUsageData } = await import("./fin-intel.server");
    return logCardUsageData(context.userId, data);
  });

export const deleteCreditCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteCreditCardData } = await import("./fin-intel.server");
    return deleteCreditCardData(context.userId, data.id);
  });

export const recommendCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { description: string; amount: number | string; category?: string; isInternational?: boolean; cycleId?: string }) => input)
  .handler(async ({ context, data }) => {
    const { recommendCardData } = await import("./fin-intel.server");
    return recommendCardData(context.userId, data);
  });

export const listFilingAnalyses = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { listFilingAnalysesData } = await import("./fin-intel.server");
    return listFilingAnalysesData(context.userId);
  });

export const extractFilingFields = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { filingText: string; sourceDocName?: string }) => input)
  .handler(async ({ context, data }) => {
    const { extractFilingFieldsData } = await import("./fin-intel.server");
    return extractFilingFieldsData(context.userId, data);
  });

export const analyzeCompanyFiling = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      companyName: string;
      ticker?: string;
      exchange?: "NSE" | "BSE";
      period?: string;
      sourceDocName?: string;
      filingText?: string;
      metrics?: {
        revenueGrowthPct?: number | null;
        profitGrowthPct?: number | null;
        debtToEquity?: number | null;
        operatingCashFlowPositive?: boolean | null;
        promoterPledgePct?: number | null;
        auditorRedFlag?: boolean | null;
        relatedPartyRisk?: "low" | "moderate" | "high" | null;
      };
      languageCode?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const { analyzeCompanyFilingData } = await import("./fin-intel.server");
    return analyzeCompanyFilingData(context.userId, data);
  });

export const deleteFilingAnalysis = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteFilingAnalysisData } = await import("./fin-intel.server");
    return deleteFilingAnalysisData(context.userId, data.id);
  });

export const loadWorkspace = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { loadWorkspace: load } = await import("./data.server");
    return load(context.userId);
  });

export const saveOnboarding = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; timezone: string; currency: string; locale: string; focus: string[]; sample: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { saveOnboarding: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; timezone: string; currency: string; locale: string; theme: string }) => input)
  .handler(async ({ context, data }) => {
    const { updateProfile: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateLocale = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { locale: string }) => input)
  .handler(async ({ context, data }) => {
    const { updateLocale: run } = await import("./data.server");
    return run(context.userId, data.locale);
  });

export const setWidgets = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { widgets: string[] }) => input)
  .handler(async ({ context, data }) => {
    const { setWidgets: run } = await import("./data.server");
    return run(context.userId, data.widgets);
  });

export const setPlan = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { planId: string }) => input)
  .handler(async ({ context, data }) => {
    const { setPlan: run } = await import("./data.server");
    return run(context.userId, data.planId);
  });

export const createTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => rec(input))
  .handler(async ({ context, data }) => {
    const { createTask: run } = await import("./data.server");
    return run(context.userId, {
      title: str(data.title),
      notes: str(data.notes),
      priority: str(data.priority),
      dueAt: str(data.dueAt) || null,
      category: str(data.category),
      recurrence: str(data.recurrence),
      visibility: str(data.visibility),
      status: str(data.status),
    });
  });

export const updateTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => rec(input))
  .handler(async ({ context, data }) => {
    const { updateTask: run } = await import("./data.server");
    return run(context.userId, {
      id: num(data.id),
      title: str(data.title),
      notes: str(data.notes),
      priority: str(data.priority),
      dueAt: str(data.dueAt) || null,
      category: str(data.category),
      recurrence: str(data.recurrence),
      visibility: str(data.visibility),
      status: str(data.status),
    });
  });

export const setTaskStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; status: string }) => input)
  .handler(async ({ context, data }) => {
    const { setTaskStatus: run } = await import("./data.server");
    return run(context.userId, data.id, data.status);
  });

export const scheduleTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; start: string | null; end: string | null }) => input)
  .handler(async ({ context, data }) => {
    const { scheduleTask: run } = await import("./data.server");
    return run(context.userId, data.id, data.start, data.end);
  });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteTask: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createSubtask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { taskId: number; title: string }) => input)
  .handler(async ({ context, data }) => {
    const { createSubtask: run } = await import("./data.server");
    return run(context.userId, data.taskId, data.title);
  });

export const toggleSubtask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; done: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleSubtask: run } = await import("./data.server");
    return run(context.userId, data.id, data.done);
  });

export const deleteSubtask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteSubtask: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => rec(input))
  .handler(async ({ context, data }) => {
    const { createEvent: run } = await import("./data.server");
    return run(context.userId, {
      title: str(data.title),
      location: str(data.location),
      notes: str(data.notes),
      startsAt: str(data.startsAt),
      endsAt: str(data.endsAt),
      allDay: bool(data.allDay),
      recurrence: str(data.recurrence),
      reminderMinutes: data.reminderMinutes == null || data.reminderMinutes === "" ? null : num(data.reminderMinutes),
      visibility: str(data.visibility),
    });
  });

export const updateEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => rec(input))
  .handler(async ({ context, data }) => {
    const { updateEvent: run } = await import("./data.server");
    return run(context.userId, {
      id: num(data.id),
      title: str(data.title),
      location: str(data.location),
      notes: str(data.notes),
      startsAt: str(data.startsAt),
      endsAt: str(data.endsAt),
      recurrence: str(data.recurrence),
      reminderMinutes: data.reminderMinutes == null || data.reminderMinutes === "" ? null : num(data.reminderMinutes),
      visibility: str(data.visibility),
    });
  });

export const deleteEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteEvent: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createReminder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; remindAt: string; visibility?: string }) => input)
  .handler(async ({ context, data }) => {
    const { createReminder: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const toggleReminder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; done: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleReminder: run } = await import("./data.server");
    return run(context.userId, data.id, data.done);
  });

export const deleteReminder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteReminder: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createMemory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; body: string; folder: string; tags: string }) => input)
  .handler(async ({ context, data }) => {
    const { createMemory: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateMemory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; title: string; body: string; folder: string; tags: string; pinned: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { updateMemory: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteMemory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteMemory: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createDocument = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    filename: string;
    mime: string;
    sizeBytes: number;
    textContent: string;
    dataUrl: string;
    tags: string;
    category: string;
    expiresOn: string | null;
  }) => input)
  .handler(async ({ context, data }) => {
    const { createDocument: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const getDocument = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { getDocument: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const deleteDocument = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteDocument: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createTransaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    kind: string;
    amount: string;
    currency?: string;
    category?: string;
    subcategory?: string;
    paymentMethod?: string;
    merchant?: string;
    note?: string;
    occurredOn?: string;
    account?: string;
    counterpartyAccount?: string;
  }) => input)
  .handler(async ({ context, data }) => {
    const { createTransaction: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateTransaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    id: number;
    kind?: string;
    amount?: string;
    currency?: string;
    category?: string;
    note?: string;
    occurredOn?: string;
    account?: string;
    counterpartyAccount?: string;
  }) => input)
  .handler(async ({ context, data }) => {
    const { updateTransaction: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const saveFinanceConfig = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    monthlySalary: string;
    salaryDay: number;
    salaryDescription?: string;
    effectiveFromCycle?: string;
    currency?: string;
    destinationAccount?: string;
    autoSalaryEnabled?: boolean;
    monthlySavings: string;
    monthlyInvestment: string;
    emergencyReserve?: string;
    autoMonthEndTransfer?: boolean;
    goalAllocationMode?: string;
  }) => input)
  .handler(async ({ context, data }) => {
    const { saveFinanceConfig: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const createRecurringAllocation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    name: string;
    category?: string;
    amount: string;
    currency?: string;
    cadence?: string;
    priority?: number;
    destinationAccount?: string;
  }) => input)
  .handler(async ({ context, data }) => {
    const { createRecurringAllocation: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const toggleRecurringAllocation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; enabled: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleRecurringAllocation: run } = await import("./data.server");
    return run(context.userId, data.id, data.enabled);
  });

export const deleteRecurringAllocation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteRecurringAllocation: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const runFinanceCycles = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { forceSalaryCycle?: string; forceMonthEndCycle?: string } | undefined) => input ?? {})
  .handler(async ({ context, data }) => {
    const { runFinanceCycles: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const createSavingsGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    name: string;
    category?: string;
    description?: string;
    targetAmount: string;
    currentAmount?: string;
    currency?: string;
    targetDate?: string | null;
    priority?: string;
    allocationPct?: number;
  }) => input)
  .handler(async ({ context, data }) => {
    const { createSavingsGoal: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateSavingsGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    id: number;
    name?: string;
    category?: string;
    description?: string;
    targetAmount?: string;
    currency?: string;
    targetDate?: string | null;
    priority?: string;
    status?: string;
    allocationPct?: number;
  }) => input)
  .handler(async ({ context, data }) => {
    const { updateSavingsGoal: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const contributeToSavingsGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    goalId: number;
    amount: string;
    note?: string;
    recordTransfer?: boolean;
  }) => input)
  .handler(async ({ context, data }) => {
    const { contributeToSavingsGoal: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteSavingsGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteSavingsGoal: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const assessPurchaseAffordability = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    name: string;
    amount: string;
    category?: string;
    description?: string;
    deadline?: string;
  }) => input)
  .handler(async ({ context, data }) => {
    const { assessPurchaseAffordability: run } = await import("./ai.server");
    return run(context.userId, data);
  });

export const confirmBillProposal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    extractionId: number;
    action: "save_bill" | "save_expense" | "dismiss";
    amount?: string;
    provider?: string;
    category?: string;
    dueDate?: string;
    invoiceDate?: string;
    cadence?: string;
    createReminderDays?: number | null;
    allowDuplicate?: boolean;
  }) => input)
  .handler(async ({ context, data }) => {
    const { confirmBillProposal: run } = await import("./bills.server");
    return run(context.userId, data);
  });

export const deleteTransaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteTransaction: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const upsertBudget = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { category: string; amount: string; month: string; currency?: string; warningPct?: number; criticalPct?: number }) => input)
  .handler(async ({ context, data }) => {
    const { upsertBudget: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteBudget = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteBudget: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createBill = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; amount: string; currency?: string; cadence?: string; nextDue: string; category?: string; paymentAccount?: string; reminderDays?: number; notes?: string }) => input)
  .handler(async ({ context, data }) => {
    const { createBill: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateBill = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; name?: string; amount?: string; nextDue?: string; cadence?: string; category?: string; active?: boolean; status?: string }) => input)
  .handler(async ({ context, data }) => {
    const { updateBill: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const markBillPaid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { markBillPaid: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const deleteBill = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteBill: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; details?: string; deadline?: string | null }) => input)
  .handler(async ({ context, data }) => {
    const { createGoal: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; title: string; details: string; deadline: string | null; status: string; progress: number }) => input)
  .handler(async ({ context, data }) => {
    const { updateGoal: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteGoal: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const toggleMilestone = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; done: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleMilestone: run } = await import("./data.server");
    return run(context.userId, data.id, data.done);
  });

export const deleteMilestone = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteMilestone: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createHabit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; cadence: string }) => input)
  .handler(async ({ context, data }) => {
    const { createHabit: run } = await import("./data.server");
    return run(context.userId, data.title, data.cadence);
  });

export const toggleHabit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { habitId: number; day: string; on: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleHabit: run } = await import("./data.server");
    return run(context.userId, data.habitId, data.day, data.on);
  });

export const deleteHabit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteHabit: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createTrip = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => rec(input))
  .handler(async ({ context, data }) => {
    const { createTrip: run } = await import("./data.server");
    return run(context.userId, {
      title: str(data.title),
      destination: str(data.destination),
      startsOn: str(data.startsOn) || null,
      endsOn: str(data.endsOn) || null,
      budget: str(data.budget),
      notes: str(data.notes),
      currency: str(data.currency),
    });
  });

export const updateTrip = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => rec(input))
  .handler(async ({ context, data }) => {
    const { updateTrip: run } = await import("./data.server");
    return run(context.userId, {
      id: num(data.id),
      title: str(data.title),
      destination: str(data.destination),
      startsOn: str(data.startsOn) || null,
      endsOn: str(data.endsOn) || null,
      budget: str(data.budget),
      notes: str(data.notes),
      status: str(data.status),
      currency: str(data.currency),
    });
  });

export const deleteTrip = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteTrip: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createTripItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { tripId: number; kind: string; title: string; detail?: string }) => input)
  .handler(async ({ context, data }) => {
    const { createTripItem: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const toggleTripItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; done: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleTripItem: run } = await import("./data.server");
    return run(context.userId, data.id, data.done);
  });

export const deleteTripItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteTripItem: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createAutomation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; triggerType: string; config: Record<string, number> }) => input)
  .handler(async ({ context, data }) => {
    const { createAutomation: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const toggleAutomation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; enabled: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { toggleAutomation: run } = await import("./data.server");
    return run(context.userId, data.id, data.enabled);
  });

export const deleteAutomation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteAutomation: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const runAutomations = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { force: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { runAutomations: run } = await import("./data.server");
    return run(context.userId, data.force);
  });

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { markNotificationsRead: run } = await import("./data.server");
    return run(context.userId);
  });

export const listMessages = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { conversationId: number }) => input)
  .handler(async ({ context, data }) => {
    const { listMessages: run } = await import("./data.server");
    return run(context.userId, data.conversationId);
  });

export const deleteConversation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteConversation: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { text: string; conversationId: number | null }) => input)
  .handler(async ({ context, data }) => {
    const { runAssistant } = await import("./ai.server");
    return runAssistant(context.userId, data.text, data.conversationId);
  });

export const applyProposal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { blocks: { title: string; start: string; end: string }[] }) => input)
  .handler(async ({ context, data }) => {
    const { applyProposal: run } = await import("./ai.server");
    return run(context.userId, data.blocks);
  });

export const confirmDelete = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { type: string; id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteOwned } = await import("./data.server");
    return deleteOwned(context.userId, data.type, data.id);
  });

export const undoCreated = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { items: { type: string; id: number }[] }) => input)
  .handler(async ({ context, data }) => {
    const { undoCreated: run } = await import("./data.server");
    return run(context.userId, data.items);
  });

export const rewriteBriefing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { draft: string; day: string }) => input)
  .handler(async ({ context, data }) => {
    const { rewriteBriefing: run } = await import("./ai.server");
    return run(context.userId, data.draft, data.day);
  });

export const summarizeDocument = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { summarizeDocument: run } = await import("./ai.server");
    return run(context.userId, data.id);
  });

export const summarizeMemory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; body: string }) => input)
  .handler(async ({ context, data }) => {
    const { summarizeMemory: run } = await import("./ai.server");
    return run(context.userId, data.title, data.body);
  });

export const draftRoadmap = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; details: string; deadline: string | null }) => input)
  .handler(async ({ context, data }) => {
    const { draftRoadmap: run } = await import("./ai.server");
    return run(context.userId, data.title, data.details, data.deadline);
  });

export const saveRoadmap = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { goalId: number; milestones: { title: string; dueOn?: string | null }[] }) => input)
  .handler(async ({ context, data }) => {
    const { saveRoadmap: run } = await import("./ai.server");
    return run(context.userId, data.goalId, data.milestones);
  });

export const seedSample = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { seedSample: run } = await import("./data.server");
    return run(context.userId);
  });

export const clearSample = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { clearSample: run } = await import("./data.server");
    return run(context.userId);
  });

export const exportData = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { exportData: run } = await import("./data.server");
    return run(context.userId);
  });

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { phrase: string }) => input)
  .handler(async ({ context, data }) => {
    const { deleteAccount: run } = await import("./data.server");
    return run(context.userId, data.phrase);
  });

export const createHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string }) => input)
  .handler(async ({ context, data }) => {
    const { createHousehold: run } = await import("./data.server");
    return run(context.userId, data.name);
  });

export const joinHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { code: string }) => input)
  .handler(async ({ context, data }) => {
    const { joinHousehold: run } = await import("./data.server");
    return run(context.userId, data.code);
  });

export const leaveHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { leaveHousehold: run } = await import("./data.server");
    return run(context.userId);
  });

export const createSupport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { subject: string; body: string }) => input)
  .handler(async ({ context, data }) => {
    const { createSupport: run } = await import("./data.server");
    return run(context.userId, data.subject, data.body);
  });

export const loadAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { loadAdmin: run } = await import("./data.server");
    return run(context.userId);
  });

export const updatePlanLimits = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; aiDaily: number; memoryLimit: number; automationLimit: number; docLimit: number; taskLimit: number }) => input)
  .handler(async ({ context, data }) => {
    const { updatePlanLimits: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const setSupportStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; status: string }) => input)
  .handler(async ({ context, data }) => {
    const { setSupportStatus: run } = await import("./data.server");
    return run(context.userId, data.id, data.status);
  });

export const saveCalendarConnection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { provider: "google" | "outlook"; label?: string; feedUrl: string }) => input)
  .handler(async ({ context, data }) => {
    const { saveCalendarConnection: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteCalendarConnection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { provider: "google" | "outlook" }) => input)
  .handler(async ({ context, data }) => {
    const { deleteCalendarConnection: run } = await import("./data.server");
    return run(context.userId, data.provider);
  });

export const syncCalendarConnection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { provider: "google" | "outlook" }) => input)
  .handler(async ({ context, data }) => {
    const { syncCalendarConnection: run } = await import("./data.server");
    return run(context.userId, data.provider);
  });

export const importIcsEvents = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { provider: "google" | "outlook"; icsText: string }) => input)
  .handler(async ({ context, data }) => {
    const { importIcsEvents: run } = await import("./data.server");
    return run(context.userId, data.provider, data.icsText);
  });

export const exportIcsCalendar = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { exportIcsCalendar: run } = await import("./data.server");
    return run(context.userId);
  });

export const draftEmailWithAi = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { instruction: string; recipientName?: string; recipientEmail?: string; tone?: string; provider?: string }) => input)
  .handler(async ({ context, data }) => {
    const { draftEmailWithAi: run } = await import("./ai.server");
    return run(context.userId, data);
  });

export const updateEmailDraft = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; recipientName?: string; recipientEmail?: string; subject: string; body: string; provider?: string }) => input)
  .handler(async ({ context, data }) => {
    const { updateEmailDraft: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const markEmailDraftSent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { markEmailDraftSent: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const deleteEmailDraft = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteEmailDraft: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createContact = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; email?: string; role?: string; relationship?: string; preferredTone?: string; signature?: string; notes?: string }) => input)
  .handler(async ({ context, data }) => {
    const { createContact: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateContact = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; name: string; email?: string; role?: string; relationship?: string; preferredTone?: string; signature?: string; notes?: string }) => input)
  .handler(async ({ context, data }) => {
    const { updateContact: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteContact = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteContact: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; description?: string; priority?: string; deadline?: string | null; color?: string }) => input)
  .handler(async ({ context, data }) => {
    const { createProject: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateProject = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; name: string; description?: string; status?: string; priority?: string; deadline?: string | null; progress?: number; color?: string }) => input)
  .handler(async ({ context, data }) => {
    const { updateProject: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteProject: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const createTripExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { tripId: number; title: string; category?: string; amount: string; currency: string; spentOn?: string }) => input)
  .handler(async ({ context, data }) => {
    const { createTripExpense: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const deleteTripExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { deleteTripExpense: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const markEmailDraftOpened = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { markEmailDraftOpened: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const setMemoryArchive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; archived: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { setMemoryArchive: run } = await import("./data.server");
    return run(context.userId, data.id, data.archived);
  });

export const trashMemory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { trashMemory: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const restoreMemory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { restoreMemory: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const duplicateTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number }) => input)
  .handler(async ({ context, data }) => {
    const { duplicateTask: run } = await import("./data.server");
    return run(context.userId, data.id);
  });

export const bulkCompleteTasks = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { ids: number[] }) => input)
  .handler(async ({ context, data }) => {
    const { bulkCompleteTasks: run } = await import("./data.server");
    return run(context.userId, data.ids);
  });

export const saveNotificationPrefs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bills: boolean; tasks: boolean; calendar: boolean; goals: boolean; budgets: boolean; proactive: boolean; emailDrafts: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { saveNotificationPrefs: run } = await import("./data.server");
    return run(context.userId, data);
  });

export const updateTaskExtras = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; estimatedMinutes?: number | null; projectId?: number | null; startAt?: string | null }) => input)
  .handler(async ({ context, data }) => {
    const { updateTaskExtras: run } = await import("./data.server");
    return run(context.userId, data.id, data);
  });

export const updateTripMeta = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; companions?: string; transport?: string; accommodation?: string; bookingRefs?: string }) => input)
  .handler(async ({ context, data }) => {
    const { updateTripMeta: run } = await import("./data.server");
    return run(context.userId, data.id, data);
  });

export const updateContactExtras = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; firstName?: string; lastName?: string; organization?: string; phone?: string; category?: string; favorite?: boolean }) => input)
  .handler(async ({ context, data }) => {
    const { updateContactExtras: run } = await import("./data.server");
    return run(context.userId, data.id, data);
  });

export const saveDocumentOcrText = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: number; text: string; status: "done" | "error" }) => input)
  .handler(async ({ context, data }) => {
    const { saveDocumentOcrText: run } = await import("./data.server");
    return run(context.userId, data.id, data.text, data.status);
  });
