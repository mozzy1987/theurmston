import assert from "node:assert/strict";
import test from "node:test";

import {
  activateNewSession,
  appendDraw,
  buildRemainingNumbers,
  createEmptyLedger,
  ledgerFromBackup,
  toBackup,
  sessionToCsv,
  validateLedger,
} from "../state-store.js";

const NOW = new Date("2026-12-10T12:00:00.000Z");

test("a new session starts empty and locks its declared range", () => {
  const ledger = createEmptyLedger();
  const session = activateNewSession(ledger, 200, NOW, () => "session-a");
  assert.equal(session.range, 200);
  assert.equal(session.draws.length, 0);
  assert.equal(buildRemainingNumbers(session).length, 200);
  assert.ok(validateLedger(ledger));
});

test("appendDraw records stable order and prevents duplicate results", () => {
  const ledger = createEmptyLedger();
  const session = activateNewSession(ledger, 250, NOW, () => "session-a");
  appendDraw(session, 42, NOW);
  appendDraw(session, 7, new Date("2026-12-10T12:00:01.000Z"));
  assert.deepEqual(session.draws.map(({ order, number }) => ({ order, number })), [
    { order: 1, number: 42 },
    { order: 2, number: 7 },
  ]);
  assert.throws(() => appendDraw(session, 42, NOW), /already been drawn/);
});

test("starting another session closes but preserves the previous one", () => {
  const ledger = createEmptyLedger();
  const first = activateNewSession(ledger, 200, NOW, () => "session-a");
  appendDraw(first, 1, NOW);
  const second = activateNewSession(ledger, 250, NOW, () => "session-b");
  assert.equal(first.status, "closed");
  assert.equal(second.status, "active");
  assert.equal(ledger.sessions.length, 2);
  assert.equal(ledger.sessions[0].draws[0].number, 1);
});

test("backup round-trip preserves all verified sessions", () => {
  const ledger = createEmptyLedger();
  const session = activateNewSession(ledger, 200, NOW, () => "session-a");
  appendDraw(session, 100, NOW);
  const restored = ledgerFromBackup(toBackup(ledger));
  assert.deepEqual(restored, ledger);
  assert.notEqual(restored, ledger);
});

test("tampered backups with duplicate draws are rejected", () => {
  const ledger = createEmptyLedger();
  const session = activateNewSession(ledger, 200, NOW, () => "session-a");
  appendDraw(session, 12, NOW);
  session.draws.push({ order: 2, number: 12, drawnAt: NOW.toISOString() });
  assert.equal(validateLedger(ledger), false);
});

test("CSV export contains only the current draw, in draw order", () => {
  const ledger = createEmptyLedger();
  const first = activateNewSession(ledger, 200, NOW, () => "session-a");
  appendDraw(first, 17, NOW);
  appendDraw(first, 3, new Date("2026-12-10T12:00:05.000Z"));
  const second = activateNewSession(ledger, 250, new Date("2026-12-10T12:05:00.000Z"), () => "session-b");
  appendDraw(second, 250, new Date("2026-12-10T12:06:00.000Z"));
  appendDraw(second, 9, new Date("2026-12-10T12:07:00.000Z"));

  const lines = sessionToCsv(second, { formatLocal: () => "10/12/2026 12:06:00" }).trimEnd().split("\r\n");
  assert.deepEqual(lines, [
    "Draw order,Number,Drawn at (local),Drawn at (UTC),Range",
    "1,250,10/12/2026 12:06:00,2026-12-10T12:06:00.000Z,1 to 250",
    "2,9,10/12/2026 12:06:00,2026-12-10T12:07:00.000Z,1 to 250",
  ]);
  assert.ok(!lines.some((line) => /^\d+,(17|3),/.test(line)), "cleared draw leaked into export");
});

test("CSV export is empty for a fresh draw and quotes awkward values", () => {
  const ledger = createEmptyLedger();
  const session = activateNewSession(ledger, 200, NOW, () => "session-a");
  assert.equal(sessionToCsv(session), "");
  appendDraw(session, 5, NOW);
  const csv = sessionToCsv(session, { formatLocal: () => 'a,"b"' });
  assert.ok(csv.includes('"a,""b"""'));
});
