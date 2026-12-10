import { createNumberPool, drawFromPool, pickDisplayNumber } from "./draw-engine.js";
import { playClick, prepareSound } from "./sound.js";
import {
  STORAGE_KEY,
  activateNewSession,
  appendDraw,
  buildRemainingNumbers,
  createEmptyLedger,
  findCurrentSession,
  loadLedger,
  saveLedger,
  sessionToCsv,
} from "./state-store.js";

// Event-day configuration. These values can be changed in code without touching the interface.
const CONFIG = Object.freeze({
  defaultRange: 200,
  allowedRanges: [200, 250],
  shuffleAnimationMs: 2200,
  resultDisplayMs: 3200,
  shuffleFrameMs: 60,
});

const elements = {
  rangeSelect: document.querySelector("#range-select"),
  drawButton: document.querySelector("#draw-button"),
  clearButton: document.querySelector("#clear-button"),
  exportButton: document.querySelector("#export-button"),
  drawButtonMeta: document.querySelector("#draw-button-meta"),
  drawButtonHint: document.querySelector("#draw-button-hint"),
  numberDisplay: document.querySelector("#number-display"),
  drawnNumber: document.querySelector("#drawn-number"),
  numberCaption: document.querySelector("#number-caption"),
  drawTitle: document.querySelector("#draw-title"),
  drawSubtitle: document.querySelector("#draw-subtitle"),
  numberGrid: document.querySelector("#number-grid"),
  historyList: document.querySelector("#history-list"),
  drawnCount: document.querySelector("#drawn-count"),
  remainingCount: document.querySelector("#remaining-count"),
  historyTotal: document.querySelector("#history-total"),
  toast: document.querySelector("#toast"),
  announcer: document.querySelector("#a11y-announcer"),
  drawOverlay: document.querySelector("#draw-overlay"),
  overlayLabel: document.querySelector("#overlay-label"),
  overlayNumber: document.querySelector("#overlay-number"),
};

let ledger = createEmptyLedger();
let session = null;
let remainingNumbers = [];
let isDrawing = false;
let toastTimer = null;
let storageAvailable = true;

initialise();

function initialise() {
  try {
    ledger = loadLedger(localStorage);
  } catch (error) {
    console.warn("Local save could not be loaded:", error);
    storageAvailable = canUseStorage();
    ledger = createEmptyLedger();
  }

  session = findCurrentSession(ledger);
  if (!session) {
    session = activateNewSession(ledger, CONFIG.defaultRange);
    persist();
  }

  remainingNumbers = buildRemainingNumbers(session);
  elements.rangeSelect.value = String(session.range);
  bindEvents();
  renderAll();
  registerServiceWorker();
}

function bindEvents() {
  elements.drawButton.addEventListener("click", handleDraw);
  elements.clearButton.addEventListener("click", handleClearDraw);
  elements.exportButton.addEventListener("click", handleExport);
  elements.rangeSelect.addEventListener("change", handleRangeChange);
  document.addEventListener("keydown", handleKeyboard);
  document.addEventListener("keyup", handleKeyRelease);
  window.addEventListener("storage", handleExternalStorageChange);
}

async function handleDraw() {
  if (isDrawing || remainingNumbers.length === 0) return;
  isDrawing = true;
  prepareSound(); // Must run inside the tap/key press so iPads allow sound.
  elements.drawButton.disabled = true;
  elements.clearButton.disabled = true;
  elements.exportButton.disabled = true;
  elements.rangeSelect.disabled = true;
  elements.numberDisplay.classList.remove("reveal");
  elements.numberDisplay.classList.add("drawing");
  elements.drawnNumber.textContent = "•••";
  elements.numberCaption.textContent = "Drawing";
  elements.drawTitle.textContent = "Drawing a number";
  elements.drawSubtitle.textContent = "Please wait.";

  let number;
  let draw;
  try {
    number = drawFromPool(remainingNumbers);
    draw = appendDraw(session, number);
    // The result is persisted before the animation reveals it. Reloading cannot reroll it.
    persistOrThrow();
  } catch (error) {
    if (draw) session.draws.pop();
    if (number) remainingNumbers.push(number);
    isDrawing = false;
    elements.numberDisplay.classList.remove("drawing");
    renderAll();
    showToast(`Draw stopped: ${error.message}`);
    return;
  }

  await playDrawSequence(number);
  elements.numberDisplay.classList.remove("drawing");
  elements.numberDisplay.classList.add("reveal");
  elements.drawnNumber.textContent = String(number);
  elements.numberCaption.textContent = `Draw ${draw.order}`;
  elements.drawTitle.textContent = `Number ${number}`;
  elements.drawSubtitle.textContent = "This number has been recorded and cannot be drawn again.";
  renderBoard();
  renderHistory();
  updateCounters();
  elements.announcer.textContent = `Draw ${draw.order}: number ${number}`;
  isDrawing = false;
  updateControls();

}

function handleClearDraw() {
  if (isDrawing || session.draws.length === 0) return;

  const confirmed = window.confirm(
    "Clear the current draw and start again? The completed session will stay saved in this browser.",
  );
  if (!confirmed) return;

  const previousLedger = typeof structuredClone === "function"
    ? structuredClone(ledger)
    : JSON.parse(JSON.stringify(ledger));
  const range = session.range;

  try {
    session = activateNewSession(ledger, range);
    remainingNumbers = buildRemainingNumbers(session);
    persistOrThrow();
    elements.rangeSelect.value = String(range);
    renderAll();
    showToast("New draw started. The previous session remains saved.");
  } catch (error) {
    ledger = previousLedger;
    session = findCurrentSession(ledger);
    remainingNumbers = buildRemainingNumbers(session);
    renderAll();
    showToast(`Could not clear the draw: ${error.message}`);
  }
}

async function playDrawSequence(result) {
  elements.drawOverlay.classList.add("active", "cycling");
  elements.drawOverlay.setAttribute("aria-hidden", "false");
  elements.overlayLabel.textContent = "Drawing";
  elements.overlayNumber.textContent = "—";
  document.body.classList.add("draw-overlay-open");

  // Roll only through numbers still in play (plus this result). Numbers already
  // drawn never flash up on screen. The result itself was fixed before this point.
  const rollPool = [...remainingNumbers, result];
  let shown = null;
  let frame = 0;
  const startedAt = performance.now();
  while (performance.now() - startedAt < CONFIG.shuffleAnimationMs) {
    shown = pickDisplayNumber(rollPool, shown);
    elements.overlayNumber.textContent = String(shown);
    playClick(frame);
    frame += 1;
    await wait(CONFIG.shuffleFrameMs);
  }

  elements.drawOverlay.classList.remove("cycling");
  elements.drawOverlay.classList.add("result-shown");
  elements.overlayLabel.textContent = "Number drawn";
  elements.overlayNumber.textContent = String(result);
  elements.announcer.textContent = `Number drawn: ${result}`;
  await wait(CONFIG.resultDisplayMs);

  elements.drawOverlay.classList.remove("active", "result-shown");
  document.body.classList.remove("draw-overlay-open");
  await wait(250);
  elements.drawOverlay.setAttribute("aria-hidden", "true");
}

function handleRangeChange() {
  if (session.draws.length > 0) {
    elements.rangeSelect.value = String(session.range);
    showToast("The range is locked after the first draw.");
    return;
  }

  const range = Number(elements.rangeSelect.value);
  if (!CONFIG.allowedRanges.includes(range)) return;
  session.range = range;
  session.updatedAt = new Date().toISOString();
  remainingNumbers = createNumberPool(range);
  persist();
  renderAll();
  showToast(`Range set to 1–${range}.`);
}

function renderAll() {
  renderBoard();
  renderHistory();
  updateCounters();
  updateControls();

  const lastDraw = session.draws.at(-1);
  if (lastDraw) {
    elements.drawnNumber.textContent = String(lastDraw.number);
    elements.numberCaption.textContent = `Draw ${lastDraw.order}`;
    elements.drawTitle.textContent = `Number ${lastDraw.number}`;
    elements.drawSubtitle.textContent = "Latest result.";
  } else {
    elements.drawnNumber.textContent = "—";
    elements.numberCaption.textContent = "Awaiting first draw";
    elements.drawTitle.textContent = "Ready to draw";
    elements.drawSubtitle.textContent = "Choose the range before the first draw.";
  }

}

function renderBoard() {
  const drawn = new Set(session.draws.map((entry) => entry.number));
  const latest = session.draws.at(-1)?.number;
  const fragment = document.createDocumentFragment();
  elements.numberGrid.style.setProperty("--grid-rows", String(Math.ceil(session.range / 20)));

  for (let number = 1; number <= session.range; number += 1) {
    const cell = document.createElement("span");
    cell.className = "grid-number";
    cell.textContent = String(number);
    cell.setAttribute("role", "listitem");
    if (drawn.has(number)) {
      cell.classList.add("drawn");
      cell.setAttribute("aria-label", `Number ${number}, drawn`);
    } else {
      cell.setAttribute("aria-label", `Number ${number}, available`);
    }
    if (number === latest) cell.classList.add("latest");
    fragment.appendChild(cell);
  }

  elements.numberGrid.replaceChildren(fragment);
}

function renderHistory() {
  if (session.draws.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-history";
    empty.innerHTML = "<strong>No results yet</strong><small>Every draw will appear here in order.</small>";
    elements.historyList.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  [...session.draws].reverse().forEach((draw, index) => {
    const item = document.createElement("li");
    item.className = `history-item${index === 0 ? " latest" : ""}`;
    const date = new Date(draw.drawnAt);
    item.innerHTML = `
      <span class="history-number">${draw.number}</span>
      <span class="history-order"><strong>Draw ${draw.order}</strong><small>${formatDate(date)}</small></span>
      <time class="history-time" datetime="${draw.drawnAt}">${formatTime(date)}</time>
    `;
    fragment.appendChild(item);
  });
  elements.historyList.replaceChildren(fragment);
}

function updateCounters() {
  const drawn = session.draws.length;
  const remaining = session.range - drawn;
  elements.drawnCount.textContent = String(drawn);
  elements.remainingCount.textContent = String(remaining);
  elements.historyTotal.textContent = `${drawn} ${drawn === 1 ? "result" : "results"}`;
  elements.drawButtonMeta.textContent = remaining > 0 ? `${remaining} ${remaining === 1 ? "number" : "numbers"} available` : "All numbers drawn";
}

function updateControls() {
  const complete = remainingNumbers.length === 0;
  elements.rangeSelect.disabled = session.draws.length > 0 || isDrawing;
  elements.drawButton.disabled = isDrawing || complete || !storageAvailable;
  elements.clearButton.disabled = isDrawing || session.draws.length === 0 || !storageAvailable;
  elements.exportButton.disabled = isDrawing || session.draws.length === 0;
  elements.drawButtonHint.hidden = complete || !storageAvailable;
  if (!storageAvailable) elements.drawButtonMeta.textContent = "Reliable browser storage required";
  if (complete) {
    elements.drawTitle.textContent = "Draw complete";
    elements.drawSubtitle.textContent = "Every number in this session has been drawn exactly once.";
  }
}

function persist() {
  try {
    persistOrThrow();
    return true;
  } catch (error) {
    console.error(error);
    storageAvailable = false;
    return false;
  }
}

function persistOrThrow() {
  saveLedger(localStorage, ledger);
  storageAvailable = true;
}

function isDrawKey(event) {
  const key = event.code === "Space" || event.key === " " || event.code === "Enter" || event.code === "NumpadEnter";
  return key && !event.altKey && !event.ctrlKey && !event.metaKey;
}

// Space (or Enter) always means Draw, even when a button still has focus after
// being clicked, so the keyboard can never trigger Clear draw or Export by accident.
function handleKeyboard(event) {
  if (!isDrawKey(event)) return;
  if (event.target instanceof Element && event.target.matches("select, input, textarea")) return;
  event.preventDefault();
  if (event.target instanceof HTMLButtonElement) event.target.blur();
  if (event.repeat) return; // Holding the key down does not queue extra draws.
  handleDraw();
}

// Browsers activate a focused button when Space is released; stop that so only one draw happens.
function handleKeyRelease(event) {
  if (isDrawKey(event) && event.target instanceof HTMLButtonElement) event.preventDefault();
}

async function handleExport() {
  if (isDrawing) return;
  elements.exportButton.blur();

  let csv;
  try {
    csv = sessionToCsv(session, { formatLocal: formatCsvLocal });
  } catch (error) {
    showToast(`Export failed: ${error.message}`);
    return;
  }
  if (!csv) {
    showToast("There are no results to export yet.");
    return;
  }

  const filename = `christmas-square-draw-results-${fileStamp(new Date())}.csv`;
  // The byte-order mark makes Excel open the file as UTF-8.
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });

  // An iPad app added to the Home Screen cannot download files, so use the share sheet there.
  if (navigator.standalone === true && typeof File === "function" && navigator.canShare) {
    const file = new File([blob], filename, { type: "text/csv" });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Christmas Square Draw results" });
        showToast("Results exported.");
      } catch (error) {
        if (error?.name !== "AbortError") showToast(`Export failed: ${error.message}`);
      }
      return;
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast(`Results exported: ${filename}`);
}

function pad(value) { return String(value).padStart(2, "0"); }
function formatCsvLocal(date) {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
function fileStamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function handleExternalStorageChange(event) {
  if (event.key !== STORAGE_KEY || !event.newValue || isDrawing) return;
  try {
    const updated = JSON.parse(event.newValue);
    ledger = updated;
    session = findCurrentSession(ledger);
    remainingNumbers = buildRemainingNumbers(session);
    renderAll();
    showToast("Draw data updated from another tab.");
  } catch {
    // Ignore malformed external writes; the current verified state remains on screen.
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => console.warn("Offline cache unavailable:", error));
  });
}

function canUseStorage() {
  try {
    const key = "__vault_storage_test__";
    localStorage.setItem(key, "1");
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("show"), 3600);
}

function formatDate(date) { return new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric" }).format(date); }
function formatTime(date) { return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(date); }
function wait(ms) { return new Promise((resolve) => window.setTimeout(resolve, ms)); }
