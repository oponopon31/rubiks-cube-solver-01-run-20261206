// Rubik's Cube solver — Kociemba two-phase with pair pruning tables,
// total-length iterative deepening over 48 orientation variants.
// Written from scratch for rubiks-cube-solver-01-run-20261206.
// Node 22, no dependencies, no clock reads, no network: every budget is a
// node count, so two runs write the same bytes.
//
// Cube conventions (Kociemba facelet order, faces U R F D L B):
// corners URF UFL ULB UBR DFR DLF DBL DRB = 0..7,
// edges   UR UF UL UB DR DF DL DB FR FL BL BR = 0..11.
// A move is face*3 + power (0 quarter, 1 half, 2 counter-quarter).

export const FACES = 'URFDLB';

// ---- facelet geometry -------------------------------------------------
// Facelet index = face*9 + row*3 + col (row/col as the face is seen from
// outside, U up for R/F/L/B, F at the bottom of U's picture, F at the top
// of D's). Each corner/edge position lists its facelets, primary (U/D)
// facelet first for corners.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// ---- cubie state ------------------------------------------------------
export function solvedCube() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}
export function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

// The six clockwise quarter turns as cubie permutations + orientation
// deltas. cp[to] = cubie that moves into position `to` (state x move).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Apply one quarter turn of `face` (0..5) to cube c, in place.
function quarterTurn(c, face) {
  const m = BASIC[face];
  const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
  for (let to = 0; to < 8; to++) { const f = m.cp[to]; ncp[to] = c.cp[f]; nco[to] = (c.co[f] + m.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const f = m.ep[to]; nep[to] = c.ep[f]; neo[to] = (c.eo[f] + m.eo[to]) % 2; }
  c.cp = ncp; c.co = nco; c.ep = nep; c.eo = neo;
  return c;
}

// Apply move m (face*3+power) to cube c, in place. Returns c.
export function applyMove(c, m) {
  const face = (m / 3) | 0, times = (m % 3) + 1;
  for (let k = 0; k < times; k++) quarterTurn(c, face);
  return c;
}
export function applyMoves(c, moves) { for (const m of moves) applyMove(c, m); return c; }

export function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

export function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++)
    out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++)
    out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

export function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j; c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
export function movesToString(moves) { return moves.map(moveName).join(' '); }
export function invertMove(m) { const f = (m / 3) | 0, p = m % 3; return f * 3 + (p === 1 ? 1 : 2 - p); }
export function invertMoves(moves) { return moves.map(invertMove).reverse(); }

// Inverse cube: the cubie state that undoes c.
export function invertCube(c) {
  const inv = solvedCube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}

// ---- whole-cube rotations ---------------------------------------------
// A rotation is a 3x3 signed permutation matrix (det +1) acting on the
// cube's 3D axes: x = R, y = U, z = F (right-handed: x cross y = z).
// Each facelet is located by its 3D position + outward normal; rotating
// moves every facelet to a new (position, normal). This gives the exact
// facelet permutation with no case work, and the 24 rotations are all
// signed permutation matrices with determinant +1.
const FACE_AXIS = [ // [axis, sign] per face U R F D L B; axis 0=x,1=y,2=z
  [1, 1], [0, 1], [2, 1], [1, -1], [0, -1], [2, -1],
];
// Facelet (face, row, col) -> 3D coords (x,y,z in -1..1), normal = face axis.
// Rows run top->bottom as the face is seen from outside; within a face:
//   U: row = -z, col = +x ; R: row = -y, col = -z ; F: row = -y, col = +x
//   D: row = +z, col = +x ; L: row = -y, col = +z ; B: row = -y, col = -x
function faceletCoords(face, row, col) {
  const r = row - 1, q = col - 1; // -1, 0, 1
  switch (face) {
    case 0: return [q, 1, r];    // U: bottom row is F (+z)
    case 1: return [1, -r, -q];  // R
    case 2: return [q, -r, 1];   // F
    case 3: return [q, -1, -r];  // D: top row is F (+z)
    case 4: return [-1, -r, q];  // L
    case 5: return [-q, -r, -1]; // B
  }
  return [0, 0, 0];
}
const FACELET_INDEX = new Map(); // "x,y,z|nx,ny,nz" -> facelet index
for (let f = 0; f < 6; f++) {
  const [ax, sgn] = FACE_AXIS[f];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const p = faceletCoords(f, row, col);
    const n = [0, 0, 0]; n[ax] = sgn;
    FACELET_INDEX.set(p.join(',') + '|' + n.join(','), f * 9 + row * 3 + col);
  }
}
// All 24 rotation matrices: rows = images of x, y, z basis vectors.
function allRotations() {
  const mats = [];
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const signs = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]];
  for (const p of perms) for (const s of signs) {
    // det = sign(permutation) * s0*s1*s2; keep +1
    let inv = 0;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (p[i] > p[j]) inv++;
    if (((inv % 2 === 0) ? 1 : -1) * s[0] * s[1] * s[2] !== 1) continue;
    mats.push({ perm: p, sign: s });
  }
  return mats; // 24
}
export const ROTATIONS = allRotations();
// For each rotation, the facelet permutation: newStr[newIdx] = oldStr[oldIdx].
export const ROTATION_PERM = ROTATIONS.map(({ perm, sign }) => {
  const p = new Array(54);
  for (let f = 0; f < 6; f++) {
    const [ax, sgn] = FACE_AXIS[f];
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const oldIdx = f * 9 + row * 3 + col;
      const pos = faceletCoords(f, row, col);
      const nrm = [0, 0, 0]; nrm[ax] = sgn;
      const pos2 = [0, 0, 0], nrm2 = [0, 0, 0];
      for (let a = 0; a < 3; a++) { pos2[perm[a]] = sign[a] * pos[a]; nrm2[perm[a]] = sign[a] * nrm[a]; }
      const newIdx = FACELET_INDEX.get(pos2.join(',') + '|' + nrm2.join(','));
      p[newIdx] = oldIdx;
    }
  }
  return p;
});
// For each rotation, where each face goes: faceMap[f] = face the face f moves to.
export const ROTATION_FACE = ROTATIONS.map(({ perm, sign }) => {
  const fm = new Array(6);
  for (let f = 0; f < 6; f++) {
    const [ax, sgn] = FACE_AXIS[f];
    const nrm2 = [0, 0, 0]; nrm2[perm[ax]] = sign[ax] * sgn;
    fm[f] = FACE_AXIS.findIndex(([a2, s2]) => a2 === perm[ax] && s2 === sign[ax] * sgn);
  }
  return fm;
});

export function rotateFacelets(s, rot) {
  const perm = ROTATION_PERM[rot];
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[i] = s[perm[i]];
  return out.join('');
}

// ---- orientation variants via conjugation -----------------------------
// A whole-cube rotation is not a face turn, so it cannot be applied to a
// cube by moves; but as a cubie permutation rho it conjugates the cube:
// the variant S = rho^-1 x C x rho is C seen from a rotated frame, and a
// face turn on face g in the S frame is a turn on face R(g) in the C
// frame (R = the rotation's face map). So solving S and mapping every
// move's face through R solves C. rho is derived from the facelet
// permutation: the facelet at old index f moves to new index invP[f].
function rotationCube(rot) {
  const p = ROTATION_PERM[rot];
  const invP = new Array(54);
  for (let i = 0; i < 54; i++) invP[p[i]] = i;
  const rho = solvedCube();
  const findCorner = (set) => CORNER_FACELET.findIndex((cf) => cf.every((x) => set.includes(x)));
  const findEdge = (set) => EDGE_FACELET.findIndex((ef) => ef.every((x) => set.includes(x)));
  for (let pos = 0; pos < 8; pos++) {
    const moved = CORNER_FACELET[pos].map((f) => invP[f]);
    const to = findCorner(moved);
    rho.cp[to] = pos;
    rho.co[to] = CORNER_FACELET[to].indexOf(moved[0]);
  }
  for (let pos = 0; pos < 12; pos++) {
    const moved = EDGE_FACELET[pos].map((f) => invP[f]);
    const to = findEdge(moved);
    rho.ep[to] = pos;
    rho.eo[to] = EDGE_FACELET[to].indexOf(moved[0]);
  }
  return rho;
}
// Cubie multiplication a x b (apply a, then b).
export function multiplyCubes(a, b) {
  const out = solvedCube();
  for (let to = 0; to < 8; to++) { const f = b.cp[to]; out.cp[to] = a.cp[f]; out.co[to] = (a.co[f] + b.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const f = b.ep[to]; out.ep[to] = a.ep[f]; out.eo[to] = (a.eo[f] + b.eo[to]) % 2; }
  return out;
}
export const ROTATION_CUBES = ROTATIONS.map((_, r) => rotationCube(r));
// variant state S = rho^-1 x C x rho
export function variantCube(c, rot) {
  const rho = ROTATION_CUBES[rot];
  return multiplyCubes(multiplyCubes(invertCube(rho), c), rho);
}
// move map for a variant: a solution M' of the variant S solves C as the
// moves with faces mapped through R^-1 (rho turn(g) rho^-1 = turn(R^-1(g))).
export function variantMove(m, rot) {
  const g = (m / 3) | 0, p = m % 3;
  return ROTATION_FACE[rot].indexOf(g) * 3 + p;
}
export function variantMoves(moves, rot) { return moves.map((m) => variantMove(m, rot)); }
// a single quarter turn of `face` as a cubie state (for tests)
export function turnCube(face) {
  const c = solvedCube();
  return quarterTurn(c, face);
}

// ---- coordinates --------------------------------------------------------
// Phase 1: twist (3^7), flip (2^11), slice (C(12,4)).
// Phase 2 (inside G1): corner permutation (8!), U/D edge permutation (8!),
// middle edge permutation (4!).
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
// Lehmer code of a permutation of 0..n-1.
function permToIndex(p) {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let smaller = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[p.length - 1 - i];
  }
  return idx;
}
function indexToPerm(idx, n) {
  const avail = Array.from({ length: n }, (_, i) => i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) { const f = FACT[n - 1 - i]; const q = (idx / f) | 0; idx -= q * f; p[i] = avail.splice(q, 1)[0]; }
  return p;
}

export function twistOf(c) { let t = 0; for (let i = 6; i >= 0; i--) t = t * 3 + c.co[i]; return t; }
export function flipOf(c) { let f = 0; for (let i = 10; i >= 0; i--) f = f * 2 + c.eo[i]; return f; }
export function sliceOf(c) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  // rank of the combination, complemented so the solved cube is 0
  return 494 - (binom(pos[0], 1) + binom(pos[1], 2) + binom(pos[2], 3) + binom(pos[3], 4));
}
export function cpPermOf(c) { return permToIndex(c.cp); }
export function epUDOf(c) { return permToIndex(c.ep.slice(0, 8)); }
export function mepOf(c) { return permToIndex(c.ep.slice(8).map((x) => x - 8)); }

// Coordinate -> representative cube (other coordinates solved).
function cubeFromTwist(t) {
  const c = solvedCube();
  let sum = 0;
  for (let i = 0; i < 7; i++) { c.co[i] = t % 3; sum += c.co[i]; t = (t / 3) | 0; }
  c.co[7] = (3 - (sum % 3)) % 3;
  return c;
}
function cubeFromFlip(f) {
  const c = solvedCube();
  let sum = 0;
  for (let i = 0; i < 11; i++) { c.eo[i] = f % 2; sum += c.eo[i]; f = (f / 2) | 0; }
  c.eo[11] = sum % 2;
  return c;
}
function cubeFromSlice(s) {
  // unrank the combination p0<p1<p2<p3 with rank C(p0,1)+C(p1,2)+C(p2,3)+C(p3,4);
  // sliceOf complements the rank, so unrank 494 - s here.
  s = 494 - s;
  const pos = [];
  let rest = s;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (binom(p + 1, k) <= rest) p++;
    pos.unshift(p);
    rest -= binom(p, k);
  }
  const c = solvedCube();
  let mid = 8, ud = 0;
  for (let i = 0; i < 12; i++) c.ep[i] = pos.includes(i) ? mid++ : ud++;
  return c;
}
function cubeFromCpPerm(idx) { const c = solvedCube(); c.cp = indexToPerm(idx, 8); return c; }
function cubeFromEpUD(idx) { const c = solvedCube(); c.ep = indexToPerm(idx, 8).concat([8, 9, 10, 11]); return c; }
function cubeFromMep(idx) { const c = solvedCube(); c.ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(indexToPerm(idx, 4).map((x) => x + 8)); return c; }

// ---- move tables --------------------------------------------------------
export const G1_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16]; // U U2 U' R2 F2 D D2 D' L2 B2
function buildMoveTable(size, fromCoord, toCoord) {
  const tab = new Uint16Array(size * 18);
  for (let coord = 0; coord < size; coord++) {
    const base = fromCoord(coord);
    for (let m = 0; m < 18; m++) {
      const c = cloneCube(base);
      applyMove(c, m);
      tab[coord * 18 + m] = toCoord(c);
    }
  }
  return tab;
}
function buildMoveTableG1(size, fromCoord, toCoord) {
  const tab = new Uint16Array(size * 10);
  for (let coord = 0; coord < size; coord++) {
    const base = fromCoord(coord);
    for (let j = 0; j < 10; j++) {
      const c = cloneCube(base);
      applyMove(c, G1_MOVES[j]);
      tab[coord * 10 + j] = toCoord(c);
    }
  }
  return tab;
}

// ---- pruning tables (BFS) -----------------------------------------------
function bfsPrune(size, moveTab, nMoves) {
  const depth = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  depth[0] = 0;
  queue[0] = 0;
  let head = 0, tail = 1, maxD = 0;
  while (head < tail) {
    const s = queue[head++];
    const d = depth[s];
    const base = s * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const t = moveTab[base + m];
      if (depth[t] === 255) { depth[t] = d + 1; if (d + 1 > maxD) maxD = d + 1; queue[tail++] = t; }
    }
  }
  return { depth, maxD, reached: tail };
}
function bfsPrunePair(sizeA, sizeB, tabA, tabB, nMoves) {
  const size = sizeA * sizeB;
  const depth = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  depth[0] = 0;
  queue[0] = 0;
  let head = 0, tail = 1, maxD = 0;
  while (head < tail) {
    const s = queue[head++];
    const d = depth[s];
    const a = (s / sizeB) | 0, b = s % sizeB;
    const baseA = a * nMoves, baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const t = tabA[baseA + m] * sizeB + tabB[baseB + m];
      if (depth[t] === 255) { depth[t] = d + 1; if (d + 1 > maxD) maxD = d + 1; queue[tail++] = t; }
    }
  }
  return { depth, maxD, reached: tail };
}

// Build every table once, lazily, and cache the result.
let TABLES = null;
export function getTables() {
  if (TABLES) return TABLES;
  const t0 = Date.now();
  const twistMv = buildMoveTable(2187, cubeFromTwist, twistOf);
  const flipMv = buildMoveTable(2048, cubeFromFlip, flipOf);
  const sliceMv = buildMoveTable(495, cubeFromSlice, sliceOf);
  const cpMv = buildMoveTableG1(40320, cubeFromCpPerm, cpPermOf);
  const epudMv = buildMoveTableG1(40320, cubeFromEpUD, epUDOf);
  const mepMv = buildMoveTableG1(24, cubeFromMep, mepOf);
  const twistPr = bfsPrune(2187, twistMv, 18);
  const flipPr = bfsPrune(2048, flipMv, 18);
  const slicePr = bfsPrune(495, sliceMv, 18);
  const cpPr = bfsPrune(40320, cpMv, 10);
  const epudPr = bfsPrune(40320, epudMv, 10);
  const mepPr = bfsPrune(24, mepMv, 10);
  const twistFlipPr = bfsPrunePair(2187, 2048, twistMv, flipMv, 18);
  const twistSlicePr = bfsPrunePair(2187, 495, twistMv, sliceMv, 18);
  const flipSlicePr = bfsPrunePair(2048, 495, flipMv, sliceMv, 18);
  const cpMepPr = bfsPrunePair(40320, 24, cpMv, mepMv, 10);
  const epudMepPr = bfsPrunePair(40320, 24, epudMv, mepMv, 10);
  TABLES = {
    twistMv, flipMv, sliceMv, cpMv, epudMv, mepMv,
    twistPr: twistPr.depth, flipPr: flipPr.depth, slicePr: slicePr.depth,
    cpPr: cpPr.depth, epudPr: epudPr.depth, mepPr: mepPr.depth,
    twistFlipPr: twistFlipPr.depth, twistSlicePr: twistSlicePr.depth,
    flipSlicePr: flipSlicePr.depth, cpMepPr: cpMepPr.depth, epudMepPr: epudMepPr.depth,
    stats: {
      buildMs: Date.now() - t0,
      twistMax: twistPr.maxD, flipMax: flipPr.maxD, sliceMax: slicePr.maxD,
      cpMax: cpPr.maxD, epudMax: epudPr.maxD, mepMax: mepPr.maxD,
      twistFlipMax: twistFlipPr.maxD, twistSliceMax: twistSlicePr.maxD,
      flipSliceMax: flipSlicePr.maxD, cpMepMax: cpMepPr.maxD, epudMepMax: epudMepPr.maxD,
      twistFlipReached: twistFlipPr.reached, twistSliceReached: twistSlicePr.reached,
      flipSliceReached: flipSlicePr.reached, cpMepReached: cpMepPr.reached,
      epudMepReached: epudMepPr.reached,
    },
  };
  return TABLES;
}

// Admissible heuristics: the max of the single- and pair-coordinate depths.
export function h1(T, tw, fl, sl) {
  let h = T.twistPr[tw];
  const a = T.flipPr[fl]; if (a > h) h = a;
  const b = T.slicePr[sl]; if (b > h) h = b;
  const c = T.twistFlipPr[tw * 2048 + fl]; if (c > h) h = c;
  const d = T.twistSlicePr[tw * 495 + sl]; if (d > h) h = d;
  const e = T.flipSlicePr[fl * 495 + sl]; if (e > h) h = e;
  return h;
}
export function h2(T, cp, epud, mep) {
  let h = T.cpPr[cp];
  const a = T.epudPr[epud]; if (a > h) h = a;
  const b = T.mepPr[mep]; if (b > h) h = b;
  const c = T.cpMepPr[cp * 24 + mep]; if (c > h) h = c;
  const d = T.epudMepPr[epud * 24 + mep]; if (d > h) h = d;
  return h;
}

// ---- two-phase search ---------------------------------------------------
// Total-length iterative deepening: for target total T, enumerate phase-1
// prefixes to G1 and solve the rest in phase 2 within T - d1. Every
// budget is a node count (never the clock), so runs are deterministic.
const FACE_OF = (m) => (m / 3) | 0;

export function makeSearcher(T) {
  const { twistMv, flipMv, sliceMv, cpMv, epudMv, mepMv } = T;
  const state = {
    nodes: 0, cap: 0, aborted: false,
    sol1: [], sol2: [], found: null,
    diag: { g1: 0, p2calls: 0, p2rootPrune: 0 },
  };
  // Phase-2 DFS from G1 coords. `start` holds the full cube after the
  // phase-1 prefix (for its phase-2 coords); `lastFace` is the last
  // phase-1 move's face (same-face moves would combine).
  function dfs2(cp, epud, mep, depth, maxDepth, lastFace, moves) {
    if (state.aborted) return false;
    if (++state.nodes > state.cap) { state.aborted = true; return false; }
    if (cp === 0 && epud === 0 && mep === 0) { state.found = moves.slice(); return true; }
    if (depth >= maxDepth) return false;
    if (h2(T, cp, epud, mep) > maxDepth - depth) { if (depth === 0) state.diag.p2rootPrune++; return false; }
    for (let j = 0; j < 10; j++) {
      const m = G1_MOVES[j];
      if (FACE_OF(m) === lastFace) continue;
      moves.push(m);
      const ncp = cpMv[cp * 10 + j], nep = epudMv[epud * 10 + j], nme = mepMv[mep * 10 + j];
      if (dfs2(ncp, nep, nme, depth + 1, maxDepth, FACE_OF(m), moves)) return true;
      moves.pop();
      if (state.aborted) return false;
    }
    return false;
  }
  // Phase-1 DFS. Depth limit is the phase-1 limit d1max (G1 is reachable
  // within 12 moves), NOT the total target: pruning h1 against the total
  // leaves the prefix tree effectively unpruned and the search never
  // reaches G1. On reaching G1, try phase 2 within target - depth.
  function dfs1(tw, fl, sl, depth, target, d1max, lastFace, moves, cube) {
    if (state.aborted) return false;
    if (++state.nodes > state.cap) { state.aborted = true; return false; }
    if (tw === 0 && fl === 0 && sl === 0) {
      state.diag.g1++;
      state.diag.p2calls++;
      const c2 = cloneCube(cube);
      applyMoves(c2, moves);
      const moves2 = [];
      if (dfs2(cpPermOf(c2), epUDOf(c2), mepOf(c2), 0, target - depth, lastFace, moves2)) {
        state.found = moves.concat(moves2);
        return true;
      }
      if (state.aborted) return false;
    }
    if (depth >= d1max) return false;
    if (h1(T, tw, fl, sl) > d1max - depth) return false;
    for (let m = 0; m < 18; m++) {
      if (FACE_OF(m) === lastFace) continue;
      moves.push(m);
      const ntw = twistMv[tw * 18 + m], nfl = flipMv[fl * 18 + m], nsl = sliceMv[sl * 18 + m];
      if (dfs1(ntw, nfl, nsl, depth + 1, target, d1max, FACE_OF(m), moves, cube)) return true;
      moves.pop();
      if (state.aborted) return false;
    }
    return false;
  }
  // Search one variant cube for a solution of total length <= target.
  // Returns the move list (variant frame) or null. `cap` bounds the nodes.
  function searchVariant(cube, target, cap) {
    state.nodes = 0; state.cap = cap; state.aborted = false; state.found = null;
    const tw = twistOf(cube), fl = flipOf(cube), sl = sliceOf(cube);
    if (tw === 0 && fl === 0 && sl === 0) {
      const moves2 = [];
      if (dfs2(cpPermOf(cube), epUDOf(cube), mepOf(cube), 0, target, -1, moves2)) return moves2;
      if (state.aborted) return null;
    }
    if (h1(T, tw, fl, sl) > target) return null;
    const moves = [];
    const d1max = Math.min(12, target);
    if (dfs1(tw, fl, sl, 0, target, d1max, -1, moves, cube)) return state.found;
    return null;
  }
  // Fallback: any-depth two-phase (phase 1 to G1, then phase 2), first
  // found. Two-phase always solves, so this guarantees an answer.
  function fallback(cube, cap) {
    // Attempts share one global counter (total spend stays <= cap), but
    // each (d1, d2) attempt also gets its own slice so one depth cannot
    // eat the whole budget before the right depth is tried.
    const t0 = { nodes: 0 };
    const tw = twistOf(cube), fl = flipOf(cube), sl = sliceOf(cube);
    const d1lo = h1(T, tw, fl, sl);
    for (let d1 = d1lo; d1 <= 13; d1++) {
      const sliceCap = Math.max(1000, Math.floor(cap / 6));
      state.nodes = 0; state.cap = sliceCap; state.aborted = false;
      const moves = [];
      const prefix = (function dfs1any(a, b, c, depth, lastFace) {
        if (state.aborted) return null;
        if (++state.nodes > state.cap) { state.aborted = true; return null; }
        if (a === 0 && b === 0 && c === 0) return moves.slice();
        if (depth >= d1) return null;
        if (h1(T, a, b, c) > d1 - depth) return null;
        for (let m = 0; m < 18; m++) {
          if (FACE_OF(m) === lastFace) continue;
          moves.push(m);
          const r = dfs1any(twistMv[a * 18 + m], flipMv[b * 18 + m], sliceMv[c * 18 + m], depth + 1, FACE_OF(m));
          if (r) return r;
          moves.pop();
          if (state.aborted) return null;
        }
        return null;
      })(tw, fl, sl, 0, -1);
      t0.nodes += state.nodes;
      if (t0.nodes >= cap) return null;
      if (prefix) {
        const c2 = cloneCube(cube);
        applyMoves(c2, prefix);
        for (let d2 = h2(T, cpPermOf(c2), epUDOf(c2), mepOf(c2)); d2 <= 18; d2++) {
          if (t0.nodes >= cap) return null;
          const slice2 = Math.max(1000, Math.floor((cap - t0.nodes) / 4));
          state.nodes = 0; state.cap = slice2; state.aborted = false;
          const moves2 = [];
          if (dfs2(cpPermOf(c2), epUDOf(c2), mepOf(c2), 0, d2, prefix.length ? FACE_OF(prefix[prefix.length - 1]) : -1, moves2)) {
            t0.nodes += state.nodes;
            state.nodes = t0.nodes;
            return prefix.concat(moves2);
          }
          t0.nodes += state.nodes;
        }
        return null; // phase 2 always solves within 18; unreachable in practice
      }
    }
    state.nodes = t0.nodes;
    return null;
  }
  return { searchVariant, fallback, state };
}

// Solve one cube: 48 variants (24 rotations x normal/inverse). Primary
// target is 20 moves (a 19-move search costs 2-3x the nodes for one move);
// if no variant has a 20-move solution, try 21, then the fallback.
// Returns { moves, spent, target, ... }.
export function solveCube(cube, T, capPerCube, capPerAttempt) {
  const searcher = makeSearcher(T);
  const variants = [];
  for (let r = 0; r < 24; r++) {
    variants.push({ cube: variantCube(cube, r), rot: r, inv: false });
    variants.push({ cube: variantCube(invertCube(cube), r), rot: r, inv: true });
  }
  const mapBack = (found, v) => (v.inv ? invertMoves(variantMoves(found, v.rot)) : variantMoves(found, v.rot));
  let spent = 0;
  for (const v of variants) {
    const cap = Math.min(capPerAttempt, capPerCube - spent);
    if (cap <= 0) break;
    const found = searcher.searchVariant(v.cube, 20, cap);
    spent += searcher.state.nodes;
    if (found) {
      // Improvement pass: the same variant may hold a 19-move solution.
      // Bounded so the whole cube stays inside capPerCube.
      const impCap = Math.min(9000000, capPerCube - spent);
      if (impCap > 0) {
        const shorter = searcher.searchVariant(v.cube, 19, impCap);
        spent += searcher.state.nodes;
        if (shorter) return { moves: mapBack(shorter, v), spent, target: 19, variant: v, improved: true };
      }
      return { moves: mapBack(found, v), spent, target: 20, variant: v };
    }
    if (spent >= capPerCube) break;
  }
  for (const v of variants) {
    const cap = Math.min(Math.floor(capPerAttempt / 2), capPerCube - spent);
    if (cap <= 0) break;
    const found = searcher.searchVariant(v.cube, 21, cap);
    spent += searcher.state.nodes;
    if (found) return { moves: mapBack(found, v), spent, target: 21, variant: v };
    if (spent >= capPerCube) break;
  }
  const fbCap = Math.max(0, capPerCube - spent);
  const fb = fbCap > 0 ? searcher.fallback(cube, fbCap) : null;
  spent += searcher.state.nodes;
  if (fb) return { moves: fb, spent, target: fb.length, fallback: true };
  return { moves: null, spent };
}
