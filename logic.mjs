// A human-style solver used to grade puzzles. It only applies deductions a
// person can make, easiest first, and reports the hardest kind it needed.
//
// Level 1: naked and hidden singles.
// Level 2: locked candidates, naked and hidden pairs.
// Level 3: naked and hidden triples, X-wing, swordfish and XY-wing.
//
// Every technique here is sound, so a puzzle this solver finishes has exactly
// one solution.

export const LEVELS = [1, 2, 3];

const ALL_DIGITS = 0b1111111110;
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const CELLS = Array.from({ length: 81 }, (_, index) => index);
const ROWS = DIGITS.map((_, row) => CELLS.filter((cell) => Math.floor(cell / 9) === row));
const COLUMNS = DIGITS.map((_, column) => CELLS.filter((cell) => cell % 9 === column));
const BOXES = DIGITS.map((_, box) => CELLS.filter((cell) =>
  Math.floor(Math.floor(cell / 9) / 3) * 3 + Math.floor((cell % 9) / 3) === box));
const UNITS = [...ROWS, ...COLUMNS, ...BOXES];
const PEERS = CELLS.map((cell) => [...new Set(
  UNITS.filter((unit) => unit.includes(cell)).flat().filter((other) => other !== cell),
)]);
const PEER_SETS = PEERS.map((peers) => new Set(peers));

const bitCount = (mask) => {
  let count = 0;
  for (let rest = mask; rest; rest &= rest - 1) count++;
  return count;
};

const digitsOf = (mask) => DIGITS.filter((digit) => mask & (1 << digit));

function combinations(items, size, start = 0, chosen = [], result = []) {
  if (chosen.length === size) {
    result.push([...chosen]);
    return result;
  }
  for (let index = start; index <= items.length - (size - chosen.length); index++) {
    chosen.push(items[index]);
    combinations(items, size, index + 1, chosen, result);
    chosen.pop();
  }
  return result;
}

class Grid {
  constructor(givens) {
    this.values = [...givens];
    this.candidates = new Uint16Array(81);
    this.broken = false;
    for (const cell of CELLS) {
      if (this.values[cell]) continue;
      let mask = ALL_DIGITS;
      for (const peer of PEERS[cell]) mask &= ~(1 << this.values[peer]);
      this.candidates[cell] = mask;
    }
  }

  place(cell, digit) {
    this.values[cell] = digit;
    this.candidates[cell] = 0;
    for (const peer of PEERS[cell]) {
      if (this.values[peer] === digit) this.broken = true;
      this.candidates[peer] &= ~(1 << digit);
    }
  }

  // Removes `mask` from each cell's candidates; reports whether any changed.
  eliminate(cells, mask) {
    let changed = false;
    for (const cell of cells) {
      if (this.values[cell] || !(this.candidates[cell] & mask)) continue;
      this.candidates[cell] &= ~mask;
      if (!this.candidates[cell]) this.broken = true;
      changed = true;
    }
    return changed;
  }

  // Cells in `unit` that can still hold `digit`.
  places(unit, digit) {
    const bit = 1 << digit;
    return unit.filter((cell) => this.candidates[cell] & bit);
  }
}

function nakedSingles(grid) {
  let changed = false;
  for (const cell of CELLS) {
    const mask = grid.candidates[cell];
    if (!grid.values[cell] && bitCount(mask) === 1) {
      grid.place(cell, digitsOf(mask)[0]);
      changed = true;
    }
  }
  return changed;
}

function hiddenSingles(grid) {
  for (const unit of UNITS) {
    for (const digit of DIGITS) {
      const places = grid.places(unit, digit);
      if (places.length === 1) {
        grid.place(places[0], digit);
        return true;
      }
    }
  }
  return false;
}

// Pointing and claiming: a digit confined to one line inside a box, or to one
// box inside a line, cannot appear elsewhere in the other.
function lockedCandidates(grid) {
  for (const box of BOXES) {
    for (const digit of DIGITS) {
      const places = grid.places(box, digit);
      if (places.length < 2) continue;
      for (const lines of [ROWS, COLUMNS]) {
        const line = lines.find((unit) => places.every((cell) => unit.includes(cell)));
        if (line && grid.eliminate(line.filter((cell) => !box.includes(cell)), 1 << digit)) {
          return true;
        }
      }
    }
  }
  for (const line of [...ROWS, ...COLUMNS]) {
    for (const digit of DIGITS) {
      const places = grid.places(line, digit);
      if (places.length < 2) continue;
      const box = BOXES.find((unit) => places.every((cell) => unit.includes(cell)));
      if (box && grid.eliminate(box.filter((cell) => !line.includes(cell)), 1 << digit)) {
        return true;
      }
    }
  }
  return false;
}

// `size` cells in a unit that share exactly `size` candidates.
function nakedSubset(size) {
  return (grid) => {
    for (const unit of UNITS) {
      const open = unit.filter((cell) => !grid.values[cell]);
      if (open.length <= size) continue;
      const small = open.filter((cell) => bitCount(grid.candidates[cell]) <= size);
      for (const group of combinations(small, size)) {
        const mask = group.reduce((union, cell) => union | grid.candidates[cell], 0);
        if (bitCount(mask) !== size) continue;
        if (grid.eliminate(open.filter((cell) => !group.includes(cell)), mask)) return true;
      }
    }
    return false;
  };
}

// `size` digits in a unit that fit only in the same `size` cells.
function hiddenSubset(size) {
  return (grid) => {
    for (const unit of UNITS) {
      const open = unit.filter((cell) => !grid.values[cell]);
      if (open.length <= size) continue;
      const digits = DIGITS.filter((digit) => {
        const count = grid.places(unit, digit).length;
        return count >= 2 && count <= size;
      });
      for (const group of combinations(digits, size)) {
        const cells = new Set(group.flatMap((digit) => grid.places(unit, digit)));
        if (cells.size !== size) continue;
        const keep = group.reduce((mask, digit) => mask | (1 << digit), 0);
        if (grid.eliminate([...cells], ALL_DIGITS & ~keep)) return true;
      }
    }
    return false;
  };
}

// X-wing (size 2) and swordfish (size 3).
function fish(size) {
  return (grid) => {
    for (const digit of DIGITS) {
      for (const [bases, covers, crossOf] of [
        [ROWS, COLUMNS, (cell) => cell % 9],
        [COLUMNS, ROWS, (cell) => Math.floor(cell / 9)],
      ]) {
        const lines = bases
          .map((unit) => grid.places(unit, digit))
          .filter((places) => places.length >= 2 && places.length <= size);
        for (const group of combinations(lines, size)) {
          const crosses = new Set(group.flat().map(crossOf));
          if (crosses.size !== size) continue;
          const inFish = new Set(group.flat());
          const targets = [...crosses].flatMap((cross) => covers[cross])
            .filter((cell) => !inFish.has(cell));
          if (grid.eliminate(targets, 1 << digit)) return true;
        }
      }
    }
    return false;
  };
}

function xyWing(grid) {
  const pairs = CELLS.filter((cell) => !grid.values[cell] && bitCount(grid.candidates[cell]) === 2);
  for (const pivot of pairs) {
    const pivotMask = grid.candidates[pivot];
    const wings = pairs.filter((cell) => PEER_SETS[pivot].has(cell) &&
      bitCount(grid.candidates[cell] & pivotMask) === 1);
    for (const [first, second] of combinations(wings, 2)) {
      const firstMask = grid.candidates[first];
      const secondMask = grid.candidates[second];
      const shared = firstMask & secondMask;
      if (bitCount(shared) !== 1 || shared & pivotMask) continue;
      if ((firstMask & pivotMask) === (secondMask & pivotMask)) continue;
      const targets = PEERS[first].filter((cell) => cell !== second && PEER_SETS[second].has(cell));
      if (grid.eliminate(targets, shared)) return true;
    }
  }
  return false;
}

const TECHNIQUES = [
  [1, nakedSingles],
  [1, hiddenSingles],
  [2, lockedCandidates],
  [2, nakedSubset(2)],
  [2, hiddenSubset(2)],
  [3, nakedSubset(3)],
  [3, hiddenSubset(3)],
  [3, fish(2)],
  [3, xyWing],
  [3, fish(3)],
];

// Solves `givens` with techniques up to `maxLevel`. `level` is the hardest
// level used, or null when the techniques could not finish the puzzle.
export function solveLogically(givens, maxLevel = 3) {
  const grid = new Grid(givens);
  let level = 1;
  search: while (!grid.broken) {
    for (const [techniqueLevel, technique] of TECHNIQUES) {
      if (techniqueLevel > maxLevel) break;
      if (technique(grid)) {
        level = Math.max(level, techniqueLevel);
        continue search;
      }
    }
    break;
  }
  const solved = !grid.broken && grid.values.every(Boolean);
  return { solved, level: solved ? level : null, values: grid.values };
}

// The difficulty a person meets: 1–3, or null if it needs guessing.
export function gradePuzzle(givens) {
  return solveLogically(givens).level;
}
