import assert from "node:assert/strict";
import test from "node:test";
import { composeBriefing, habitStreak, toMinor, formatMoney, addRecurrence } from "./logic.ts";

test("briefing uses the counts it is given", () => {
  const text = composeBriefing({
    name: "Mira",
    hour: 9,
    tasksToday: [
      { title: "Send the proposal", priority: "high" },
      { title: "Review notes", priority: "med" },
      { title: "Walk", priority: "low" },
    ],
    openTasks: 4,
    eventsToday: [{ title: "Design review", time: "2:00 PM" }],
    reminders: [],
    billsSoon: [{ name: "Electricity" }],
  });
  assert.match(text, /Good morning, Mira/);
  assert.match(text, /3 tasks/);
  assert.match(text, /1 appointment/);
  assert.match(text, /1 bill/);
  assert.match(text, /Send the proposal/);
  assert.doesNotMatch(text, /three important tasks today, one upcoming appointment and a pending payment/i);
});

test("empty day does not invent obligations", () => {
  const text = composeBriefing({
    name: "",
    hour: 20,
    tasksToday: [],
    openTasks: 0,
    eventsToday: [],
    reminders: [],
    billsSoon: [],
  });
  assert.match(text, /Good evening/);
  assert.match(text, /Nothing waiting/);
});

test("money converts major units and formats INR", () => {
  assert.equal(toMinor("12.5", "USD"), 1250);
  assert.equal(toMinor("500", "JPY"), 500);
  assert.equal(toMinor("-1", "USD"), null);
  assert.match(formatMoney(250000, "INR", "en-IN"), /2,500/);
});

test("habit streak counts consecutive days", () => {
  assert.equal(habitStreak(["2026-04-01", "2026-04-02", "2026-04-03"], "2026-04-03"), 3);
  assert.equal(habitStreak(["2026-04-01", "2026-04-03"], "2026-04-03"), 1);
});

test("recurrence steps a timestamp", () => {
  const next = addRecurrence("2026-04-01T10:00:00.000Z", "weekly");
  assert.equal(next, "2026-04-08T10:00:00.000Z");
});
