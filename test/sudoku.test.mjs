import assert from "node:assert/strict";
import test from "node:test";
import { generatePuzzle, rowOf, columnOf, boxOf } from "../sudoku.mjs";

// Version 1 puzzles that links already in circulation depend on. If this test
// fails, the generator changed and old `?seed=` links now open different
// puzzles: restore the old behaviour and add a new version instead.
const VERSION_1 = {
  sunday: [
    "300849601000062034000050000006007200000986000895400703001000400649010000537000000",
    "352849671978162534164753928416537289723986145895421763281375496649218357537694812",
  ],
  a: [
    "000708040050903200009002800080000120790100500010006487208600000501030090006000750",
    "123768945857943261469512873684375129792184536315296487278659314541837692936421758",
  ],
  "0123456789abcdef": [
    "500000070862000940000063800080600000205000000740018290194030580007009010350000009",
    "513984672862571943479263851981625437235497168746318295194732586627859314358146729",
  ],
  数独: [
    "100000600008000300023568001580627900000004002204090006000003260006070039090000108",
    "145239687968741325723568491581627943639184752274395816857913264416872539392456178",
  ],
};

test("version 1 keeps producing the same puzzle for each seed", () => {
  for (const [seed, [givens, solution]] of Object.entries(VERSION_1)) {
    const puzzle = generatePuzzle(seed, 1);
    assert.equal(puzzle.givens.join(""), givens, `givens for seed ${seed}`);
    assert.equal(puzzle.solution.join(""), solution, `solution for seed ${seed}`);
  }
});

test("the default version is version 1", () => {
  assert.deepEqual(generatePuzzle("sunday"), generatePuzzle("sunday", 1));
});

test("an unknown version is rejected", () => {
  assert.throws(() => generatePuzzle("sunday", 2), RangeError);
});

test("solutions are valid and agree with the givens", () => {
  for (let index = 0; index < 50; index++) {
    const { givens, solution } = generatePuzzle(`check-${index}`);
    for (const group of [rowOf, columnOf, boxOf]) {
      for (let unit = 0; unit < 9; unit++) {
        const digits = solution.filter((_, cell) => group(cell) === unit).sort();
        assert.deepEqual(digits, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
      }
    }
    givens.forEach((digit, cell) => {
      if (digit) assert.equal(digit, solution[cell]);
    });
  }
});
