import assert from "node:assert/strict";
import test from "node:test";

import {
  DRAW_ENGINE_CONSTANTS,
  createNumberPool,
  drawFromPool,
  pickDisplayNumber,
  rejectionLimit,
  uniformIndex,
} from "../draw-engine.js";

test("rejection limit is the largest exact multiple inside the uint32 range", () => {
  for (const size of [1, 3, 6, 200, 250]) {
    const limit = rejectionLimit(size);
    assert.equal(limit % size, 0);
    assert.ok(limit <= DRAW_ENGINE_CONSTANTS.UINT32_RANGE);
    assert.ok(limit + size > DRAW_ENGINE_CONSTANTS.UINT32_RANGE);
  }
});

test("uniformIndex rejects the biased tail before applying modulo", () => {
  const values = [0xffff_ffff, 4];
  const index = uniformIndex(3, () => values.shift());
  assert.equal(index, 1);
  assert.equal(values.length, 0, "the first value must have been rejected");
});

test("uniformIndex rejects invalid pool sizes and invalid entropy", () => {
  assert.throws(() => uniformIndex(0), RangeError);
  assert.throws(() => uniformIndex(3, () => -1), RangeError);
  assert.throws(() => uniformIndex(3, () => 2 ** 32), RangeError);
});

test("drawing consumes exactly one item from the selected index", () => {
  const pool = [10, 20, 30, 40];
  const result = drawFromPool(pool, () => 2);
  assert.equal(result, 30);
  assert.deepEqual(pool, [10, 20, 40]);
});

test("a complete 1–250 session contains every number exactly once", () => {
  const pool = createNumberPool(250);
  const results = [];
  while (pool.length) results.push(drawFromPool(pool));
  assert.equal(results.length, 250);
  assert.equal(new Set(results).size, 250);
  assert.deepEqual([...results].sort((a, b) => a - b), createNumberPool(250));
});

test("boundary values map only to valid indices", () => {
  for (const size of [1, 2, 7, 200, 250]) {
    const lastAccepted = rejectionLimit(size) - 1;
    const index = uniformIndex(size, () => lastAccepted);
    assert.ok(index >= 0 && index < size);
  }
});

test("animation frames only show numbers still in play and never repeat back-to-back", () => {
  const pool = createNumberPool(200);
  const drawn = new Set();
  for (let i = 0; i < 150; i += 1) drawn.add(drawFromPool(pool));
  const rollPool = [...pool, 999];
  let previous = null;
  for (let frame = 0; frame < 20000; frame += 1) {
    const shown = pickDisplayNumber(rollPool, previous);
    assert.ok(rollPool.includes(shown));
    assert.ok(!drawn.has(shown), `already-drawn number ${shown} was shown`);
    assert.notEqual(shown, previous);
    previous = shown;
  }
});

test("animation with one number left simply shows that number", () => {
  assert.equal(pickDisplayNumber([42], 42), 42);
  assert.throws(() => pickDisplayNumber([]), RangeError);
});
