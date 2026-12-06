// Rubik's Cube solver entry: reads each instance's cube.txt, solves it with
// the two-phase solver in solver.mjs, writes solution.txt.
// Node 22, no dependencies, no clock reads, no network: every budget is a
// node count, so two runs write the same bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyMoves, cloneCube, fromFacelets, getTables, isSolved, movesToString, solveCube } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node budgets (deterministic): per cube at most CAP_PER_CUBE nodes, and no
// single (variant, target) attempt more than CAP_PER_ATTEMPT. Sized so the
// whole set runs well inside the 60 s wall on one CPU.
const CAP_PER_CUBE = 25000000;
const CAP_PER_ATTEMPT = 12000000;

const T = getTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(facelets);
  let text = '';
  if (cube) {
    const { moves } = solveCube(cube, T, CAP_PER_CUBE, CAP_PER_ATTEMPT);
    if (moves && moves.length > 0) {
      // Defensive: only write a solution that really solves the cube.
      const check = cloneCube(cube);
      applyMoves(check, moves);
      if (isSolved(check)) text = movesToString(moves);
    }
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), text + '\n');
}
