import { generatePuzzle, rowOf, columnOf, boxOf } from "./sudoku.mjs";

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
  cell.addEventListener("focus", () => select(index));
  cell.addEventListener("click", () => select(index));
  rows[rowOf(index)].append(cell);
  return cell;
});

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

function loadGame(create = false) {
  const url = new URL(location.href);
  let seed = url.searchParams.get("seed");
  if (create || !seed) {
    seed = freshSeed();
    url.searchParams.set("seed", seed);
    if (create) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }
  puzzle = generatePuzzle(seed);
  reset();
}

function reset() {
  values = [...puzzle.givens];
  marks = Array(81).fill(0);
  selected = values.indexOf(0);
  history = [];
  noteMode = false;
  status.textContent = "";
  render();
  if (board.contains(document.activeElement)) cells[selected].focus();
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
  render();
  if (solved) status.textContent = "完成！おめでとうございます。";
  else if (values.every(Boolean)) status.textContent = "同じ列・行・ブロックで数字が重複しています。";
  else status.textContent = "";
}

for (const digit of digits) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = digit;
  button.addEventListener("click", () => enterDigit(digit));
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
  status.textContent = "";
  cells[index].focus();
  select(index);
});
erase.addEventListener("click", () => {
  enterDigit(0);
  cells[selected].focus();
});
notes.addEventListener("click", () => {
  noteMode = !noteMode;
  render();
});

document.querySelector("#new-game").addEventListener("click", () => loadGame(true));
document.querySelector("#reset").addEventListener("click", reset);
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
