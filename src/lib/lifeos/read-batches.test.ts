import test from "node:test";
import assert from "node:assert/strict";
import { readInBatches } from "./read-batches.ts";

test("bounded reads preserve input order", async () => {
  let active = 0;
  let peak = 0;
  const reads = [25, 5, 15, 1, 3].map((delay, index) => async () => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, delay));
    active--;
    return index;
  });
  assert.deepEqual(await readInBatches(reads, 2), [0, 1, 2, 3, 4]);
  assert.equal(peak, 2);
});

test("empty reads and invalid concurrency", async () => {
  assert.deepEqual(await readInBatches([]), []);
  await assert.rejects(readInBatches([], 0), RangeError);
});

test("read failures propagate", async () => {
  await assert.rejects(readInBatches([async () => { throw new Error("read failed"); }]), /read failed/);
});
