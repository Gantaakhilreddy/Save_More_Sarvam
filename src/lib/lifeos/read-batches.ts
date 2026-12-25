/**
 * Run independent reads with a bounded number in flight. The result order
 * matches the input order even when individual reads finish out of order.
 */
export async function readInBatches<T>(
  reads: readonly (() => Promise<T>)[],
  concurrency = 4,
): Promise<T[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("Concurrency must be a positive integer.");
  }
  const results = new Array<T>(reads.length);
  let next = 0;
  async function worker() {
    while (next < reads.length) {
      const index = next++;
      results[index] = await reads[index]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, reads.length) }, worker));
  return results;
}
