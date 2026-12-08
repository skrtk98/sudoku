import {
  generatePuzzle, rowOf, columnOf, boxOf, GENERATOR_VERSION, SUPPORTED_VERSIONS,
  DIFFICULTIES, DEFAULT_DIFFICULTY,
} from "./sudoku.mjs";
import { gradePuzzle } from "./logic.mjs";

const board = document.querySelector("#board");
const keypad = document.querySelector("#keypad");
const status = document.querySelector("#status");
const remaining = document.querySelector("#remaining");
const undo = document.querySelector("#undo");
const erase = document.querySelector("#erase");
const notes = document.querySelector("#notes");
const resetButton = document.querySelector("#reset");
const levelLabel = document.querySelector("#level");
const difficultyButtons = [...document.querySelectorAll("[data-difficulty]")];
const digits = Array.from({ length: 9 }, (_, index) => index + 1);
const rows = digits.map(() => {
  const row = document.createElement("div");
  row.className = "board-row";
  row.setAttribute("role", "row");
  board.append(row);
  return row;
});

const cells = Array.from({ length: 81 }, (_, index) => {
  const cell = document.createElement("button");
  cell.type = "button";
  cell.className = "cell";
  cell.setAttribute("role", "gridcell");
  cell.addEventListener("focus", () => {
    if (selected !== index) select(index);
  });
  // Safari does not focus a button on click, and the board only hears keys
  // while one of its cells has focus, so focus the cell explicitly.
  cell.addEventListener("click", () => {
    if (document.activeElement === cell) select(index);
    else cell.focus();
  });
  rows[rowOf(index)].append(cell);
  return cell;
});

const STORAGE_KEY = "sudoku-progress";
const DIFFICULTY_KEY = "sudoku-difficulty";
const SAVED_GAMES_LIMIT = 30;
const LEVEL_LABELS = { 1: "かんたん", 2: "ふつう", 3: "むずかしい" };

let gameKey;
let difficulty;
let loading = false;
let loadingTimer;
let requestId = 0;
let puzzle;
let values;
let marks;
let history;
let selected;
let noteMode;
let solved;

function freshSeed() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readSavedGames() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function writeSavedGames(games) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(games));
  } catch {
    // Storage can be full, blocked or unavailable; the game still works.
  }
}

function readDifficulty() {
  try {
    const saved = localStorage.getItem(DIFFICULTY_KEY);
    return DIFFICULTIES.includes(saved) ? saved : DEFAULT_DIFFICULTY;
  } catch {
    return DEFAULT_DIFFICULTY;
  }
}

function writeDifficulty(value) {
  try {
    localStorage.setItem(DIFFICULTY_KEY, value);
  } catch {
    // Remembering the choice is only a convenience.
  }
}

function buildPuzzle({ seed, version, difficulty }) {
  const puzzle = generatePuzzle(seed, { version, difficulty });
  return { puzzle, level: gradePuzzle(puzzle.givens) };
}

let worker = null;
let workerRequestId = 0;
const workerRequests = new Map();

try {
  worker = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
  worker.addEventListener("message", ({ data }) => {
    workerRequests.get(data.id)?.resolve(data);
    workerRequests.delete(data.id);
  });
  // If the worker cannot start, build puzzles on the page instead.
  worker.addEventListener("error", () => {
    worker = null;
    for (const { request, resolve } of workerRequests.values()) resolve(buildPuzzle(request));
    workerRequests.clear();
  });
} catch {
  worker = null;
}

function requestPuzzle(request) {
  if (!worker) return Promise.resolve(buildPuzzle(request));
  return new Promise((resolve) => {
    const id = ++workerRequestId;
    workerRequests.set(id, { request, resolve });
    worker.postMessage({ id, ...request });
  });
}

function setLoading(value) {
  loading = value;
  board.classList.toggle("loading", value);
  board.setAttribute("aria-busy", String(value));
  clearTimeout(loadingTimer);
  // Only mention the wait when it is long enough to notice.
  // When loading ends, the caller starts the new game, which renders it.
  if (!value) return;
  loadingTimer = setTimeout(() => { status.textContent = "問題を作っています…"; }, 150);
  if (puzzle) render();
  else for (const button of [...keypad.children, undo, erase, notes, resetButton]) button.disabled = true;
}

function isCellIndex(index) {
  return Number.isInteger(index) && index >= 0 && index < 81;
}

function isDigit(value) {
  return Number.isInteger(value) && value >= 0 && value <= 9;
}

function isMark(mark) {
  return Number.isInteger(mark) && (mark & ~0b1111111110) === 0;
}

function isValidProgress(game) {
  if (!game || !Array.isArray(game.values) || !Array.isArray(game.marks) ||
    !Array.isArray(game.history) || game.values.length !== 81 || game.marks.length !== 81) {
    return false;
  }
  const fitsPuzzle = (value, index) =>
    isDigit(value) && (!puzzle.givens[index] || value === puzzle.givens[index]);
  return game.values.every(fitsPuzzle) &&
    game.marks.every(isMark) &&
    game.history.every((entry) => entry && isCellIndex(entry.index) && !puzzle.givens[entry.index] &&
      isDigit(entry.value) && isMark(entry.mark));
}

function saveProgress() {
  const games = readSavedGames();
  if (history.length === 0) {
    delete games[gameKey];
  } else {
    games[gameKey] = { values, marks, history, updated: Date.now() };
    const oldest = Object.keys(games)
      .sort((first, second) => (games[second]?.updated ?? 0) - (games[first]?.updated ?? 0))
      .slice(SAVED_GAMES_LIMIT);
    for (const key of oldest) delete games[key];
  }
  writeSavedGames(games);
}

// Opens the puzzle named by the URL, or a new one when `create` is set or the
// URL names none. `wanted` is the difficulty for a new puzzle.
async function loadGame(create = false, wanted = difficulty ?? readDifficulty()) {
  const url = new URL(location.href);
  let seed = url.searchParams.get("seed");
  const versionParam = url.searchParams.get("v");
  let version = versionParam === null ? 1 : Number(versionParam);
  // Version 1 puzzles have no difficulty setting.
  let level = version === 1 ? null : url.searchParams.get("d") ?? DEFAULT_DIFFICULTY;
  const unsupported = Boolean(seed) &&
    !(SUPPORTED_VERSIONS.includes(version) && (version === 1 || DIFFICULTIES.includes(level)));
  if (create || !seed || unsupported) {
    seed = freshSeed();
    version = GENERATOR_VERSION;
    level = wanted;
    url.searchParams.set("seed", seed);
    url.searchParams.set("v", String(version));
    url.searchParams.set("d", level);
    if (create) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }

  const id = ++requestId;
  setLoading(true);
  const built = await requestPuzzle({ seed, version, difficulty: level ?? undefined });
  // A later request (another click, or Back) replaced this one.
  if (id !== requestId) return;

  puzzle = built.puzzle;
  difficulty = level;
  gameKey = version === 1 ? `1:${seed}` : `${version}:${level}:${seed}`;
  levelLabel.textContent = LEVEL_LABELS[built.level] ?? "とてもむずかしい";
  for (const button of difficultyButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.difficulty === difficulty));
  }
  setLoading(false);

  const saved = readSavedGames()[gameKey];
  if (isValidProgress(saved)) {
    startGame(saved);
  } else {
    startGame();
  }
  if (unsupported) {
    status.textContent = "このリンクの問題はこのバージョンでは開けないため、新しい問題を用意しました。";
  }
}

function startGame(saved) {
  values = saved ? [...saved.values] : [...puzzle.givens];
  marks = saved ? [...saved.marks] : Array(81).fill(0);
  history = saved ? saved.history.map(({ index, value, mark }) => ({ index, value, mark })) : [];
  selected = values.indexOf(0);
  if (selected === -1) selected = puzzle.givens.indexOf(0);
  noteMode = false;
  render();
  updateStatus();
  if (board.contains(document.activeElement)) cells[selected].focus();
}

function updateStatus() {
  if (solved) status.textContent = "完成！おめでとうございます。";
  else if (values.every(Boolean)) status.textContent = "同じ列・行・ブロックで数字が重複しています。";
  else status.textContent = "";
}

function focusSelected() {
  cells[selected].focus();
}

function related(first, second) {
  return rowOf(first) === rowOf(second) ||
    columnOf(first) === columnOf(second) ||
    boxOf(first) === boxOf(second);
}

function render() {
  solved = values.every((value, index) => value === puzzle.solution[index]);
  const selectedValue = values[selected];
  const locked = solved || loading;
  for (const [index, cell] of cells.entries()) {
    const value = values[index];
    const given = Boolean(puzzle.givens[index]);
    const conflict = !given && value !== 0 && values.some(
      (other, peer) => index !== peer && value === other && related(index, peer)
    );
    const candidates = digits.filter((digit) => marks[index] & (1 << digit));
    cell.tabIndex = index === selected ? 0 : -1;
    cell.setAttribute("aria-selected", String(index === selected));
    cell.setAttribute("aria-readonly", String(given));
    const description = value || (candidates.length ? `メモ ${candidates.join("、")}` : "空欄");
    cell.setAttribute("aria-label",
      `${rowOf(index) + 1}行 ${columnOf(index) + 1}列、${description}${conflict ? "、重複" : ""}`);
    cell.classList.toggle("related", related(index, selected));
    cell.classList.toggle("match", value !== 0 && value === selectedValue);
    cell.classList.toggle("selected", index === selected);
    cell.classList.toggle("conflict", conflict);
    cell.textContent = value || "";
    if (candidates.length) {
      const pencil = document.createElement("span");
      pencil.className = "pencil";
      pencil.setAttribute("aria-hidden", "true");
      for (const digit of digits) {
        const item = document.createElement("span");
        item.textContent = candidates.includes(digit) ? digit : "";
        pencil.append(item);
      }
      cell.append(pencil);
    }
  }

  remaining.textContent = `残り ${values.filter((value) => !value).length} マス`;
  undo.disabled = loading || history.length === 0;
  resetButton.disabled = loading || history.length === 0;
  erase.disabled = locked || Boolean(puzzle.givens[selected]) || !(values[selected] || marks[selected]);
  notes.disabled = locked;
  notes.setAttribute("aria-pressed", String(noteMode));
  for (const button of keypad.children) button.disabled = locked;
}

function select(index) {
  selected = index;
  render();
}

function enterDigit(digit) {
  if (loading || solved || puzzle.givens[selected]) return;
  const value = values[selected];
  const mark = marks[selected];
  if (digit && noteMode && value) return;
  const nextValue = noteMode && digit ? 0 : digit;
  const nextMark = noteMode && digit ? mark ^ (1 << digit) : 0;
  if (value === nextValue && mark === nextMark) return;

  history.push({ index: selected, value, mark });
  values[selected] = nextValue;
  marks[selected] = nextMark;
  saveProgress();
  render();
  updateStatus();
}

for (const digit of digits) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = digit;
  button.addEventListener("click", () => {
    enterDigit(digit);
    focusSelected();
  });
  keypad.append(button);
}

board.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const row = rowOf(selected);
  const column = columnOf(selected);
  const moves = {
    ArrowUp: row > 0 ? -9 : 0,
    ArrowDown: row < 8 ? 9 : 0,
    ArrowLeft: column > 0 ? -1 : 0,
    ArrowRight: column < 8 ? 1 : 0,
  };

  if (Object.hasOwn(moves, event.key)) {
    event.preventDefault();
    cells[selected + moves[event.key]].focus();
  } else if (/^[1-9]$/.test(event.key)) {
    event.preventDefault();
    enterDigit(Number(event.key));
  } else if (["Backspace", "Delete", "0"].includes(event.key)) {
    event.preventDefault();
    enterDigit(0);
  }
});

undo.addEventListener("click", () => {
  const { index, value, mark } = history.pop();
  values[index] = value;
  marks[index] = mark;
  saveProgress();
  select(index);
  updateStatus();
  focusSelected();
});
erase.addEventListener("click", () => {
  enterDigit(0);
  focusSelected();
});
notes.addEventListener("click", () => {
  noteMode = !noteMode;
  render();
  focusSelected();
});

for (const button of difficultyButtons) {
  button.addEventListener("click", () => {
    writeDifficulty(button.dataset.difficulty);
    loadGame(true, button.dataset.difficulty);
  });
}
document.querySelector("#new-game").addEventListener("click", () => loadGame(true));
resetButton.addEventListener("click", () => {
  if (!window.confirm("入力した数字とメモをすべて消して、最初からやり直しますか？")) return;
  history = [];
  saveProgress();
  startGame();
  focusSelected();
});
document.querySelector("#share").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    status.textContent = "この問題のリンクをコピーしました。";
  } catch {
    window.prompt("この問題のリンクをコピーしてください。", location.href);
  }
});
window.addEventListener("popstate", () => loadGame());

loadGame();
