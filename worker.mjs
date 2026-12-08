// Builds puzzles off the main thread: a hard puzzle can take a few hundred
// milliseconds on a slow phone, which would otherwise freeze the page.
import { generatePuzzle } from "./sudoku.mjs";
import { gradePuzzle } from "./logic.mjs";

self.addEventListener("message", ({ data: { id, seed, version, difficulty } }) => {
  const puzzle = generatePuzzle(seed, { version, difficulty });
  self.postMessage({ id, puzzle, level: gradePuzzle(puzzle.givens) });
});
