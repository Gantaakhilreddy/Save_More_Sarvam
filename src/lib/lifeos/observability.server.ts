/** Emit operation timings without recording request contents. */
export async function measureOperation<T>(operation: string, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  let outcome: "ok" | "error" = "error";
  try {
    const result = await run();
    outcome = "ok";
    return result;
  } finally {
    console.info(JSON.stringify({
      event: "operation.duration",
      operation,
      outcome,
      durationMs: Math.round(performance.now() - start),
    }));
  }
}
