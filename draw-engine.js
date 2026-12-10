/**
 * Cryptographically secure, unbiased number selection.
 *
 * A raw 32-bit value is accepted only inside the largest multiple of the pool
 * size that fits in 2^32. Rejected values are sampled again. This removes the
 * small modulo bias introduced by `random % poolSize` alone.
 */

const UINT32_RANGE = 0x1_0000_0000;

export function secureRandomUint32() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Secure randomness is not available in this browser.");
  }

  const values = new Uint32Array(1);
  globalThis.crypto.getRandomValues(values);
  return values[0];
}

export function rejectionLimit(maxExclusive) {
  assertPoolSize(maxExclusive);
  return UINT32_RANGE - (UINT32_RANGE % maxExclusive);
}

export function uniformIndex(maxExclusive, randomUint32 = secureRandomUint32) {
  assertPoolSize(maxExclusive);
  const limit = rejectionLimit(maxExclusive);

  let value;
  do {
    value = randomUint32();
    if (!Number.isInteger(value) || value < 0 || value >= UINT32_RANGE) {
      throw new RangeError("The random source must return a 32-bit unsigned integer.");
    }
  } while (value >= limit);

  return value % maxExclusive;
}

export function createNumberPool(maxNumber) {
  assertPoolSize(maxNumber);
  return Array.from({ length: maxNumber }, (_, index) => index + 1);
}

export function drawFromPool(pool, randomUint32 = secureRandomUint32) {
  if (!Array.isArray(pool) || pool.length === 0) {
    throw new RangeError("Cannot draw from an empty pool.");
  }

  const index = uniformIndex(pool.length, randomUint32);
  const [number] = pool.splice(index, 1);
  return number;
}

/**
 * Picks a number to flash during the draw animation. Display only: the real
 * result is already chosen and saved before the animation starts.
 * Frames come only from `pool` (numbers still in play), so numbers that have
 * already been drawn never appear, and the same number is not shown twice in a row.
 */
export function pickDisplayNumber(pool, previous = null, randomUint32 = secureRandomUint32) {
  if (!Array.isArray(pool) || pool.length === 0) {
    throw new RangeError("Cannot pick from an empty pool.");
  }

  let shown;
  do {
    shown = pool[uniformIndex(pool.length, randomUint32)];
  } while (pool.length > 1 && shown === previous);
  return shown;
}

function assertPoolSize(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > UINT32_RANGE) {
    throw new RangeError("Pool size must be an integer from 1 to 2^32.");
  }
}

export const DRAW_ENGINE_CONSTANTS = Object.freeze({ UINT32_RANGE });
