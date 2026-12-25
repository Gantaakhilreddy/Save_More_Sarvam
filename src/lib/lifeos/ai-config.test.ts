import assert from "node:assert/strict";
import test from "node:test";
import {
  APPROVED_LOW_COST_MODELS,
  chunkTextForEmbedding,
  cosineSimilarity,
  DEFAULT_SARVAM_MODELS,
  estimateCostMicros,
  getAiConfig,
  getCachedAiResult,
  getFallbackModels,
  isBlockedModel,
  PUBLIC_AI_MESSAGES,
  resetAiCacheForTests,
  routeAssistantTask,
  selectSarvamModel,
  setCachedAiResult,
} from "./ai-config.server.ts";

test("exact low-cost Sarvam model defaults match specification", () => {
  assert.equal(DEFAULT_SARVAM_MODELS.chat, "sarvam-105b-conversations");
  assert.equal(DEFAULT_SARVAM_MODELS.reasoning, "sarvam-105b");
  assert.equal(DEFAULT_SARVAM_MODELS.classify, "glm5.3-flash");
  assert.equal(DEFAULT_SARVAM_MODELS.prism, "sarvam-prism");
  assert.equal(DEFAULT_SARVAM_MODELS.longDoc, "deepseekv4.1-flash-1017");
  assert.equal(DEFAULT_SARVAM_MODELS.stt, "saaras:v4");
  assert.equal(DEFAULT_SARVAM_MODELS.dictate, "saaras:v4");
  assert.equal(DEFAULT_SARVAM_MODELS.tts, "bulbul:v4-flash");
  assert.equal(DEFAULT_SARVAM_MODELS.vision, "sarvam-vision-v1");
  assert.equal(DEFAULT_SARVAM_MODELS.embedding, "embeddinggemma-2");
  assert.equal(DEFAULT_SARVAM_MODELS.translateConversational, "mayura:v1");
  assert.equal(DEFAULT_SARVAM_MODELS.translateFormal, "sarvam-translate:v1");
});

test("selectSarvamModel routes every capability to its exact designated model", () => {
  const cfg = getAiConfig();
  assert.equal(selectSarvamModel("chat", undefined, cfg).model, "sarvam-105b-conversations");
  assert.equal(selectSarvamModel("briefing", undefined, cfg).model, "sarvam-105b-conversations");
  assert.equal(selectSarvamModel("financial_explanation", undefined, cfg).model, "sarvam-105b-conversations");
  assert.equal(selectSarvamModel("voice_reply", undefined, cfg).model, "sarvam-105b-conversations");

  const reasoning = selectSarvamModel("complex_reasoning", undefined, cfg);
  assert.equal(reasoning.model, "sarvam-105b");
  assert.equal(reasoning.reasoningEffort, "low");

  assert.equal(selectSarvamModel("classification", undefined, cfg).model, "glm5.3-flash");
  assert.equal(selectSarvamModel("intent", undefined, cfg).model, "glm5.3-flash");
  assert.equal(selectSarvamModel("short_summary", undefined, cfg).model, "sarvam-105b-conversations");

  // Short document stays on fast chat model; long document routes to deepseekv4.1-flash-1017
  assert.equal(selectSarvamModel("long_document", { contentChars: 1200 }, cfg).model, "sarvam-105b-conversations");
  assert.equal(selectSarvamModel("long_document", { contentChars: 20_000 }, cfg).model, "deepseekv4.1-flash-1017");

  assert.equal(selectSarvamModel("prism_decision", undefined, cfg).model, "sarvam-prism");
  assert.equal(selectSarvamModel("stt", undefined, cfg).model, "saaras:v4");
  assert.equal(selectSarvamModel("dictate", undefined, cfg).model, "saaras:v4");
  assert.equal(selectSarvamModel("tts", undefined, cfg).model, "bulbul:v4-flash");
  assert.equal(selectSarvamModel("vision", undefined, cfg).model, "sarvam-vision-v1");
  assert.equal(selectSarvamModel("embedding", undefined, cfg).model, "embeddinggemma-2");

  const trConv = selectSarvamModel("translate", { translateStyle: "conversational" }, cfg);
  assert.equal(trConv.model, "mayura:v1");
  assert.equal(trConv.maxInputChars, 1000);

  const trFormal = selectSarvamModel("translate", { translateStyle: "formal" }, cfg);
  assert.equal(trFormal.model, "sarvam-translate:v1");
  assert.equal(trFormal.maxInputChars, 2000);
});

test("routeAssistantTask keeps ordinary prompts on sarvam-105b-conversations", () => {
  const cfg = getAiConfig();
  assert.equal(routeAssistantTask("What is on my calendar today?", false, cfg).model, "sarvam-105b-conversations");
  assert.equal(routeAssistantTask("How much can I safely spend this month?", false, cfg).model, "sarvam-105b-conversations");
  assert.equal(
    routeAssistantTask("Compare trade-offs and build a step-by-step roadmap for my exam.", false, cfg).model,
    "sarvam-105b",
  );
  assert.equal(routeAssistantTask("x".repeat(12_000), false, cfg).model, "deepseekv4.1-flash-1017");
});

test("deprecated and expensive models are blocked and fallbacks stay low-cost", () => {
  for (const bad of ["sarvam-m", "sarvam-30b", "glm-5.3", "deepseek-pro", "kimi-pro", "gpt-4o", "claude-3", "gemini-2.5-flash"]) {
    assert.equal(isBlockedModel(bad), true, `${bad} must be blocked`);
  }
  const cfg = getAiConfig();
  const chatFallbacks = getFallbackModels("sarvam-105b-conversations", cfg);
  assert.deepEqual(chatFallbacks, ["glm5.3-flash"]);
  for (const primary of Object.values(DEFAULT_SARVAM_MODELS)) {
    for (const fb of getFallbackModels(primary, cfg)) {
      assert.equal(APPROVED_LOW_COST_MODELS.has(fb), true);
      assert.equal(isBlockedModel(fb), false);
    }
  }
});

test("public error messages never expose model IDs, env vars, or provider internals", () => {
  const forbidden = ["sarvam", "api_key", ".env", "bulbul", "saaras", "glm5", "deepseek", "mayura", "embeddinggemma"];
  for (const msg of Object.values(PUBLIC_AI_MESSAGES)) {
    const low = msg.toLowerCase();
    for (const token of forbidden) {
      assert.equal(low.includes(token), false, `Public message leaked "${token}": ${msg}`);
    }
  }
});

test("cost estimation, embedding chunking, cosine similarity, and TTL cache work deterministically", () => {
  assert.ok(estimateCostMicros("sarvam-105b-conversations", 1000, 500) < estimateCostMicros("sarvam-105b", 1000, 500));
  assert.equal(estimateCostMicros("glm5.3-flash", 1000, 0), 10_000);

  const chunks = chunkTextForEmbedding("A".repeat(1700), 800, 120);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.length <= 800));

  assert.equal(Math.round(cosineSimilarity([1, 0, 0], [1, 0, 0]) * 100), 100);
  assert.equal(Math.round(cosineSimilarity([1, 0], [0, 1]) * 100), 0);

  resetAiCacheForTests();
  setCachedAiResult("k1", "cached-value", 5000);
  assert.equal(getCachedAiResult("k1"), "cached-value");
  assert.equal(getCachedAiResult("missing"), null);
});
