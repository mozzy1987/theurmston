import assert from "node:assert/strict";
import test from "node:test";

import {
  activateNewSession,
  appendDraw,
  buildRemainingNumbers,
  countAllDraws,
  createEmptyLedger,
  ledgerToCsv,
  ledgerFromBackup,
  toBackup,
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

test("CSV export includes every session, cleared ones first, with draw order kept", () => {
  const ledger = createEmptyLedger();
  const first = activateNewSession(ledger, 200, NOW, () => "session-a");
  appendDraw(first, 17, NOW);
  appendDraw(first, 3, new Date("2026-12-10T12:00:05.000Z"));
  const second = activateNewSession(ledger, 250, new Date("2026-12-10T12:05:00.000Z"), () => "session-b");
  appendDraw(second, 250, new Date("2026-12-10T12:06:00.000Z"));

  assert.equal(countAllDraws(ledger), 3);
  const lines = ledgerToCsv(ledger, { formatLocal: () => "10/12/2026 12:00:00" }).trimEnd().split("\r\n");
  assert.equal(lines.length, 4);
  assert.equal(lines[0], "Session,Session status,Range,Draw order,Number,Drawn at (local),Drawn at (UTC),Session started (UTC),Session ID");
  assert.equal(lines[1], "1,Cleared,1 to 200,1,17,10/12/2026 12:00:00,2026-12-10T12:00:00.000Z,2026-12-10T12:00:00.000Z,session-a");
  assert.equal(lines[2].split(",")[4], "3");
  assert.equal(lines[3], "2,Current,1 to 250,1,250,10/12/2026 12:00:00,2026-12-10T12:06:00.000Z,2026-12-10T12:05:00.000Z,session-b");
});

test("CSV export is empty when nothing has been drawn and quotes awkward values", () => {
  const ledger = createEmptyLedger();
  const session = activateNewSession(ledger, 200, NOW, () => "session-a");
  assert.equal(ledgerToCsv(ledger), "");
  appendDraw(session, 5, NOW);
  const csv = ledgerToCsv(ledger, { formatLocal: () => 'a,"b"' });
  assert.ok(csv.includes('"a,""b"""'));
});
