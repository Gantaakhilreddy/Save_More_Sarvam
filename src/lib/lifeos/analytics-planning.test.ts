import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProactiveInsights, computePersonalAnalytics } from "./analytics.ts";
import { computeFinancialSummary } from "./finance.ts";
import { autoPlanDay, findFreeSlots } from "./planning.ts";
import type { CalEvent, Task } from "./types.ts";

const baseTask: Task = {
  id: 1,
  title: "Finish spec",
  notes: "",
  status: "todo",
  priority: "high",
  dueAt: "2026-12-20T12:00:00Z",
  startAt: null,
  scheduledStart: null,
  scheduledEnd: null,
  estimatedMinutes: 60,
  actualMinutes: null,
  projectId: null,
  dependsOnTaskId: null,
  isTemplate: false,
  category: "Work",
  recurrence: "",
  visibility: "private",
  source: "user",
  completedAt: null,
  mine: true,
  ownerName: "Me",
  subtasks: [],
};

const baseEvent: CalEvent = {
  id: 10,
  title: "Standup",
  location: "",
  notes: "",
  startsAt: "2026-12-25T10:00:00Z",
  endsAt: "2026-12-25T11:00:00Z",
  allDay: false,
  recurrence: "",
  reminderMinutes: null,
  category: "Work",
  color: "",
  projectId: null,
  visibility: "private",
  source: "google",
  mine: true,
  ownerName: "Me",
};

test("finds free slots around synced calendar events", () => {
  const slots = findFreeSlots([baseEvent], "2026-12-25", "UTC", 9, 13);
  assert.equal(slots.length, 2);
  assert.equal(slots[0].label, "09:00–10:00");
  assert.equal(slots[1].label, "11:00–13:00");
});

test("auto-plans high-priority tasks without overlapping events", () => {
  const plan = autoPlanDay({
    tasks: [baseTask],
    events: [baseEvent],
    day: "2026-12-25",
    tz: "UTC",
    startHour: 9,
    endHour: 15,
  });
  assert.equal(plan.proposals.length, 1);
  assert.equal(plan.proposals[0].start, "2026-12-25T09:00:00.000Z");
});

test("computes analytics and flags overdue tasks", () => {
  const analytics = computePersonalAnalytics({
    tasks: [baseTask],
    habits: [],
    goals: [],
    trips: [],
    documents: [],
    today: "2026-12-25",
    timezone: "UTC",
  });
  assert.equal(analytics.overdueTasks, 1);
  assert.equal(analytics.taskCompletionRatePct, 0);

  const finance = computeFinancialSummary({
    transactions: [],
    budgets: [],
    bills: [],
    currency: "USD",
    month: "2026-12",
    today: "2026-12-25",
  });
  const insights = buildProactiveInsights({
    tasks: [baseTask],
    bills: [],
    goals: [],
    habits: [],
    documents: [],
    trips: [],
    pendingDraftCount: 1,
    finance,
    today: "2026-12-25",
    timezone: "UTC",
  });
  assert.ok(insights.some((i) => i.id === "overdue-tasks"));
  assert.ok(insights.some((i) => i.id === "pending-emails"));
});
