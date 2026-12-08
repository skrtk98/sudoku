import {
  generatePuzzle, rowOf, columnOf, boxOf, GENERATOR_VERSION, SUPPORTED_VERSIONS,
} from "./sudoku.mjs";

const board = document.querySelector("#board");
const keypad = document.querySelector("#keypad");
const status = document.querySelector("#status");
const remaining = document.querySelector("#remaining");
const undo = document.querySelector("#undo");
const erase = document.querySelector("#erase");
const notes = document.querySelector("#notes");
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
const SAVED_GAMES_LIMIT = 30;

let gameKey;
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

function loadGame(create = false) {
  const url = new URL(location.href);
  let seed = url.searchParams.get("seed");
  const versionParam = url.searchParams.get("v");
  let version = versionParam === null ? 1 : Number(versionParam);
  const unsupported = Boolean(seed) && !SUPPORTED_VERSIONS.includes(version);
  if (create || !seed || unsupported) {
    seed = freshSeed();
    version = GENERATOR_VERSION;
    url.searchParams.set("seed", seed);
    url.searchParams.set("v", String(version));
    if (create) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }
  gameKey = `${version}:${seed}`;
  puzzle = generatePuzzle(seed, version);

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
  undo.disabled = history.length === 0;
  erase.disabled = solved || Boolean(puzzle.givens[selected]) || !(values[selected] || marks[selected]);
  notes.disabled = solved;
  notes.setAttribute("aria-pressed", String(noteMode));
  for (const button of keypad.children) button.disabled = solved;
}

function select(index) {
  selected = index;
  render();
}

function enterDigit(digit) {
  if (solved || puzzle.givens[selected]) return;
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

document.querySelector("#new-game").addEventListener("click", () => loadGame(true));
document.querySelector("#reset").addEventListener("click", () => {
  if (history.length && !window.confirm("入力した数字とメモをすべて消して、最初からやり直しますか？")) return;
  history = [];
  saveProgress();
  startGame();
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
