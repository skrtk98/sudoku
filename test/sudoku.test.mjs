import assert from "node:assert/strict";
import test from "node:test";
import {
  generatePuzzle, rowOf, columnOf, boxOf, DIFFICULTIES, GENERATOR_VERSION,
} from "../sudoku.mjs";
import { gradePuzzle, solveLogically } from "../logic.mjs";

// Puzzles that links already in circulation depend on. If one of these tests
// fails, the generator changed and old links now open different puzzles:
// restore the old behaviour and add a new version instead.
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

const VERSION_2 = {
  easy: {
    sunday: [
      "603000040584039000107000820000080001902005000030067052700004305000790200260503974",
      "623871549584239167197456823456382791972145638831967452719624385345798216268513974",
    ],
    数独: [
      "003070065701800940009000703000152400040007509070069018315040000090210004080003600",
      "823974165751836942469521783938152476146387529572469318315648297697215834284793651",
    ],
  },
  medium: {
    sunday: [
      "540000100000000402100006700900050070207030001010000000075008000060002000002043060",
      "549827136786315492123496758938251674257634981614789325475968213361572849892143567",
    ],
    数独: [
      "000008000003960070502403000105200000000150860306090000000000102040000009031000000",
      "794518326813962574562473981185236497429157863376894215658749132247381659931625748",
    ],
  },
  hard: {
    sunday: [
      "200810040706000050080000900350040000904002000600007300002000030000201508000004700",
      "293815647746923851185476923358149276974632185621587394512768439437291568869354712",
    ],
    数独: [
      "100820009000000600050400003040000260002510000900000008801000400000000300704900005",
      "163825749478139652259476183345798261682513974917642538821357496596284317734961825",
    ],
  },
};

const LEVEL_OF = { easy: 1, medium: 2, hard: 3 };

function assertValidSolution({ givens, solution }) {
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

test("version 1 keeps producing the same puzzle for each seed", () => {
  for (const [seed, [givens, solution]] of Object.entries(VERSION_1)) {
    const puzzle = generatePuzzle(seed, { version: 1 });
    assert.equal(puzzle.givens.join(""), givens, `givens for seed ${seed}`);
    assert.equal(puzzle.solution.join(""), solution, `solution for seed ${seed}`);
  }
});

test("version 2 keeps producing the same puzzle for each seed and difficulty", () => {
  for (const [difficulty, seeds] of Object.entries(VERSION_2)) {
    for (const [seed, [givens, solution]] of Object.entries(seeds)) {
      const puzzle = generatePuzzle(seed, { version: 2, difficulty });
      assert.equal(puzzle.givens.join(""), givens, `${difficulty} givens for seed ${seed}`);
      assert.equal(puzzle.solution.join(""), solution, `${difficulty} solution for seed ${seed}`);
    }
  }
});

test("new puzzles use version 2 and medium difficulty by default", () => {
  assert.equal(GENERATOR_VERSION, 2);
  assert.deepEqual(generatePuzzle("sunday"), generatePuzzle("sunday", { version: 2, difficulty: "medium" }));
});

test("an unknown version or difficulty is rejected", () => {
  assert.throws(() => generatePuzzle("sunday", { version: 3 }), RangeError);
  assert.throws(() => generatePuzzle("sunday", { version: 2, difficulty: "expert" }), RangeError);
});

test("version 1 solutions are valid and agree with the givens", () => {
  for (let index = 0; index < 50; index++) {
    assertValidSolution(generatePuzzle(`check-${index}`, { version: 1 }));
  }
});

test("version 2 puzzles match their difficulty and need no guessing", () => {
  for (const difficulty of DIFFICULTIES) {
    for (let index = 0; index < 15; index++) {
      const puzzle = generatePuzzle(`grade-${index}`, { version: 2, difficulty });
      assertValidSolution(puzzle);
      assert.equal(gradePuzzle(puzzle.givens), LEVEL_OF[difficulty], `${difficulty} seed grade-${index}`);
      // Logic alone reaches the stored solution, so it is the only one.
      assert.deepEqual(solveLogically(puzzle.givens).values, puzzle.solution);
    }
  }
});

test("easier techniques alone cannot finish harder puzzles", () => {
  for (let index = 0; index < 5; index++) {
    const medium = generatePuzzle(`limit-${index}`, { version: 2, difficulty: "medium" });
    assert.equal(solveLogically(medium.givens, 1).solved, false);
    const hard = generatePuzzle(`limit-${index}`, { version: 2, difficulty: "hard" });
    assert.equal(solveLogically(hard.givens, 2).solved, false);
  }
});

test("the solver never places a wrong digit, even when it gets stuck", () => {
  // Version 1 puzzles include ones that need guessing, which push every
  // technique as far as it goes before the solver gives up.
  let stuck = 0;
  for (let index = 0; index < 200; index++) {
    const { givens, solution } = generatePuzzle(`s${index}`, { version: 1 });
    const { solved, values } = solveLogically(givens);
    if (!solved) stuck++;
    values.forEach((digit, cell) => {
      if (digit) assert.equal(digit, solution[cell], `seed s${index}, cell ${cell}`);
    });
  }
  assert.ok(stuck > 0, "expected some puzzles that logic alone cannot finish");
});
