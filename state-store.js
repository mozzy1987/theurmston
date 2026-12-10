export const STORAGE_KEY = "the-vault-draw:ledger:v1";
export const LEDGER_VERSION = 1;
export const ALLOWED_RANGES = Object.freeze([200, 250]);

export function createEmptyLedger() {
  return {
    version: LEDGER_VERSION,
    currentSessionId: null,
    sessions: [],
  };
}

export function createSession(range, now = new Date(), idFactory = defaultIdFactory) {
  if (!ALLOWED_RANGES.includes(Number(range))) {
    throw new RangeError(`Range must be one of: ${ALLOWED_RANGES.join(", ")}.`);
  }

  const createdAt = toIso(now);
  return {
    id: idFactory(),
    range: Number(range),
    createdAt,
    updatedAt: createdAt,
    status: "active",
    sponsorShownFor: 0,
    draws: [],
  };
}

export function validateLedger(candidate) {
  if (!candidate || typeof candidate !== "object") return false;
  if (candidate.version !== LEDGER_VERSION || !Array.isArray(candidate.sessions)) return false;
  if (candidate.currentSessionId !== null && typeof candidate.currentSessionId !== "string") return false;

  const ids = new Set();
  for (const session of candidate.sessions) {
    if (!isValidSession(session) || ids.has(session.id)) return false;
    ids.add(session.id);
  }

  return candidate.currentSessionId === null || ids.has(candidate.currentSessionId);
}

export function normaliseLedger(candidate) {
  if (!validateLedger(candidate)) throw new Error("This is not a valid Vault Draw backup.");
  return structuredCloneSafe(candidate);
}

export function findCurrentSession(ledger) {
  return ledger.sessions.find((session) => session.id === ledger.currentSessionId) ?? null;
}

export function activateNewSession(ledger, range, now = new Date(), idFactory = defaultIdFactory) {
  const current = findCurrentSession(ledger);
  if (current) {
    current.status = "closed";
    current.updatedAt = toIso(now);
  }

  const session = createSession(range, now, idFactory);
  ledger.sessions.push(session);
  ledger.currentSessionId = session.id;
  return session;
}

export function buildRemainingNumbers(session) {
  const drawn = new Set(session.draws.map((draw) => draw.number));
  return Array.from({ length: session.range }, (_, index) => index + 1).filter((number) => !drawn.has(number));
}

export function appendDraw(session, number, now = new Date()) {
  if (session.status !== "active") throw new Error("This session is closed.");
  if (!Number.isInteger(number) || number < 1 || number > session.range) throw new RangeError("Draw number is outside this session's range.");
  if (session.draws.some((draw) => draw.number === number)) throw new Error("That number has already been drawn.");

  const drawnAt = toIso(now);
  const draw = { order: session.draws.length + 1, number, drawnAt };
  session.draws.push(draw);
  session.updatedAt = drawnAt;
  return draw;
}

export function loadLedger(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return createEmptyLedger();
  const parsed = JSON.parse(raw);
  if (!validateLedger(parsed)) throw new Error("Saved draw data is invalid.");
  return parsed;
}

export function saveLedger(storage, ledger) {
  if (!validateLedger(ledger)) throw new Error("Refusing to save invalid draw data.");
  storage.setItem(STORAGE_KEY, JSON.stringify(ledger));
}

export function toBackup(ledger) {
  if (!validateLedger(ledger)) throw new Error("Cannot back up invalid draw data.");
  return {
    format: "the-vault-draw-backup",
    exportedAt: new Date().toISOString(),
    ledger: structuredCloneSafe(ledger),
  };
}

export function ledgerFromBackup(candidate) {
  if (!candidate || candidate.format !== "the-vault-draw-backup") throw new Error("Unrecognised backup format.");
  return normaliseLedger(candidate.ledger);
}

export const CSV_COLUMNS = Object.freeze([
  "Session",
  "Session status",
  "Range",
  "Draw order",
  "Number",
  "Drawn at (local)",
  "Drawn at (UTC)",
  "Session started (UTC)",
  "Session ID",
]);

export function countAllDraws(ledger) {
  return ledger.sessions.reduce((total, session) => total + session.draws.length, 0);
}

/**
 * Every result in the browser ledger as CSV, including sessions that were
 * cleared, so the file is a complete record of what was drawn on this device.
 * Returns an empty string when there are no results.
 */
export function ledgerToCsv(ledger, { formatLocal = (date) => date.toISOString() } = {}) {
  if (!validateLedger(ledger)) throw new Error("Cannot export invalid draw data.");

  const rows = [];
  ledger.sessions.forEach((session, index) => {
    const status = session.id === ledger.currentSessionId ? "Current" : "Cleared";
    for (const draw of session.draws) {
      rows.push([
        index + 1,
        status,
        `1 to ${session.range}`,
        draw.order,
        draw.number,
        formatLocal(new Date(draw.drawnAt)),
        draw.drawnAt,
        session.createdAt,
        session.id,
      ]);
    }
  });

  if (rows.length === 0) return "";
  return `${[CSV_COLUMNS, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

function csvCell(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function isValidSession(session) {
  if (!session || typeof session !== "object") return false;
  if (typeof session.id !== "string" || !session.id || !ALLOWED_RANGES.includes(session.range)) return false;
  if (!["active", "closed"].includes(session.status) || !Array.isArray(session.draws)) return false;
  if (!isIsoDate(session.createdAt) || !isIsoDate(session.updatedAt)) return false;
  if (!Number.isInteger(session.sponsorShownFor) || session.sponsorShownFor < 0) return false;

  const seen = new Set();
  for (let index = 0; index < session.draws.length; index += 1) {
    const draw = session.draws[index];
    if (!draw || draw.order !== index + 1 || !Number.isInteger(draw.number)) return false;
    if (draw.number < 1 || draw.number > session.range || seen.has(draw.number) || !isIsoDate(draw.drawnAt)) return false;
    seen.add(draw.number);
  }
  return true;
}

function defaultIdFactory() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const random = globalThis.crypto?.getRandomValues?.(new Uint32Array(2));
  if (!random) throw new Error("Secure session IDs are unavailable in this browser.");
  return `session-${Date.now()}-${random[0].toString(16)}${random[1].toString(16)}`;
}

function toIso(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError("Invalid date.");
  return date.toISOString();
}

function isIsoDate(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function structuredCloneSafe(value) {
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}
