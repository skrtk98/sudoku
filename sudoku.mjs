const ALL_DIGITS = 0b1111111110;
const cells = Array.from({ length: 81 }, (_, index) => index);

export const rowOf = (index) => Math.floor(index / 9);
export const columnOf = (index) => index % 9;
export const boxOf = (index) => Math.floor(rowOf(index) / 3) * 3 + Math.floor(columnOf(index) / 3);

function seededRandom(seed) {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function search(board, limit, random) {
  const rows = new Uint16Array(9);
  const columns = new Uint16Array(9);
  const boxes = new Uint16Array(9);

  function toggle(index, bit) {
    rows[rowOf(index)] ^= bit;
    columns[columnOf(index)] ^= bit;
    boxes[boxOf(index)] ^= bit;
  }

  function candidates(index) {
    return ALL_DIGITS & ~(rows[rowOf(index)] | columns[columnOf(index)] | boxes[boxOf(index)]);
  }

  for (const index of cells) {
    const digit = board[index];
    if (digit === 0) continue;
    const bit = 1 << digit;
    if (!(candidates(index) & bit)) return { count: 0 };
    toggle(index, bit);
  }

  let count = 0;
  let solution;

  function visit() {
    let selected = -1;
    let choices;
    for (const index of cells) {
      if (board[index]) continue;
      const mask = candidates(index);
      if (!mask) return;
      const available = [];
      for (let digit = 1; digit <= 9; digit++) {
        if (mask & (1 << digit)) available.push(digit);
      }
      if (!choices || available.length < choices.length) {
        selected = index;
        choices = available;
        if (choices.length === 1) break;
      }
    }

    if (selected === -1) {
      count++;
      solution ??= [...board];
      return;
    }

    for (const digit of random ? shuffle(choices, random) : choices) {
      const bit = 1 << digit;
      board[selected] = digit;
      toggle(selected, bit);
      visit();
      toggle(selected, bit);
      board[selected] = 0;
      if (count === limit) break;
    }
  }

  visit();
  return { count, solution };
}

// Shared links are `?v=<version>&seed=<seed>`; a link without `v` is version 1.
// Version 1 must keep producing the same puzzle for every seed, and
// test/sudoku.test.mjs pins its output. To change how puzzles are made, add a
// new version alongside it rather than editing this one.
export const GENERATOR_VERSION = 1;
export const SUPPORTED_VERSIONS = [1];

export function generatePuzzle(seed, version = GENERATOR_VERSION) {
  if (!SUPPORTED_VERSIONS.includes(version)) {
    throw new RangeError(`Unsupported puzzle version: ${version}`);
  }
  const random = seededRandom(seed);
  const { solution } = search(Array(81).fill(0), 1, random);
  const givens = [...solution];
  let remaining = 81;
  for (const index of shuffle(cells, random)) {
    givens[index] = 0;
    if (search(givens, 2).count !== 1) {
      givens[index] = solution[index];
      continue;
    }
    remaining--;
    if (remaining === 32) break;
  }
  return { givens, solution };
}
