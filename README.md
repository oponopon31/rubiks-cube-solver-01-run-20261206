[![Bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/oponopon31/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/oponopon31/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

# Rubik's Cube solver

Kociemba two-phase solver, written from scratch: cubie model, Kociemba
coordinates (twist, flip, slice, corner/edge permutation indexes) with move
tables and single- plus pair-pruning tables (twist/flip, twist/slice,
flip/slice, corner/middle-edge, U-D-edge/middle-edge) built by BFS at
startup. The search is iterative deepening on total length in 48
orientation variants (24 whole-cube rotations, each on the cube and its
inverse, applied by conjugation), targeting 20 moves with a bounded
19-move improvement pass in the winning variant. All budgets are node
counts, never the wall clock, so two runs write the same bytes. Practice
set: 660,923 of 1,000,000 (house baseline two-phase 1.0.0 scores 585,405
on the same set).
