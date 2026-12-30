import * as THREE from 'three';

// Digital clay. A shape is a function that says how far a point is from its surface (negative means inside).
// Shapes melt into each other where they meet, so a body made of many of them still has a single smooth skin.

export type Shape = (x: number, y: number, z: number) => number;
type P = { x: number; y: number; z: number };

/** A limb: thick at one end, thinner at the other, and round at both. */
export function limb(a: P, b: P, from: number, to: number): Shape {
  const [bx, by, bz] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const long = bx * bx + by * by + bz * bz || 1e-6;
  return (x, y, z) => {
    const [px, py, pz] = [x - a.x, y - a.y, z - a.z];
    const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / long));
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (from + (to - from) * t);
  };
}
/** An egg with its own width, height and depth. */
export function egg(cx: number, cy: number, cz: number, w: number, h: number, d: number): Shape {
  return (x, y, z) => {
    const [px, py, pz] = [(x - cx) / w, (y - cy) / h, (z - cz) / d];
    const near = Math.hypot(px, py, pz);
    return (near * (near - 1)) / (Math.hypot(px / w, py / h, pz / d) || 1e-6);
  };
}
/** A box with rounded corners. */
export function block(cx: number, cy: number, cz: number, w: number, h: number, d: number, round: number): Shape {
  return (x, y, z) => {
    const [px, py, pz] = [Math.abs(x - cx) - w + round, Math.abs(y - cy) - h + round, Math.abs(z - cz) - d + round];
    return Math.hypot(Math.max(px, 0), Math.max(py, 0), Math.max(pz, 0)) + Math.min(0, Math.max(px, py, pz)) - round;
  };
}
/** Melts shapes together. `soft` is how wide the seam is. */
export function melt(shapes: Shape[], soft: number): Shape {
  return (x, y, z) => {
    let all = Infinity;
    for (const shape of shapes) {
      const d = shape(x, y, z);
      if (all === Infinity) { all = d; continue; }
      const h = Math.max(soft - Math.abs(all - d), 0) / soft;
      all = Math.min(all, d) - (h * h * soft) / 4;
    }
    return all;
  };
}

/**
 * Wraps a skin around a shape ("surface nets"). Space is cut into little cubes. Every cube that the surface passes
 * through gets one corner of the skin, and corners of neighboring cubes are joined up into triangles.
 */
export function skin(shape: Shape, low: P, high: P, cube: number): THREE.BufferGeometry {
  const [nx, ny, nz] = [high.x - low.x, high.y - low.y, high.z - low.z].map((n) => Math.ceil(n / cube) + 1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const far = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) far[at(i, j, k)] = shape(low.x + i * cube, low.y + j * cube, low.z + k * cube);
  const corner = new Int32Array(nx * ny * nz).fill(-1);
  const spots: number[] = [];
  const faces: number[] = [];
  const slope = (x: number, y: number, z: number) => {
    const e = cube * 0.2;
    const n = new THREE.Vector3(shape(x + e, y, z) - shape(x - e, y, z), shape(x, y + e, z) - shape(x, y - e, z), shape(x, y, z + e) - shape(x, y, z - e));
    return n.normalize();
  };
  const normals: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    // The middle of all the places where the surface cuts an edge of this cube.
    let [sx, sy, sz, cuts] = [0, 0, 0, 0];
    for (let a = 0; a < 8; a++) for (const step of [1, 2, 4]) {
      if (a & step) continue;
      const b = a | step;
      const da = far[at(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))];
      const db = far[at(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))];
      if (da < 0 === db < 0) continue;
      const t = da / (da - db);
      sx += (a & 1) + (step === 1 ? t : 0); sy += ((a >> 1) & 1) + (step === 2 ? t : 0); sz += (a >> 2) + (step === 4 ? t : 0);
      cuts++;
    }
    if (!cuts) continue;
    let [x, y, z] = [low.x + (i + sx / cuts) * cube, low.y + (j + sy / cuts) * cube, low.z + (k + sz / cuts) * cube];
    const n = slope(x, y, z);
    const off = Math.max(-cube, Math.min(cube, shape(x, y, z))); // pull it exactly onto the surface
    x -= n.x * off; y -= n.y * off; z -= n.z * off;
    corner[at(i, j, k)] = spots.length / 3;
    spots.push(x, y, z);
    normals.push(n.x, n.y, n.z);
  }
  // Around each cut edge there are four cubes: join them.
  const join = (a: number, b: number, c: number, d: number, flip: boolean) => faces.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = far[at(i, j, k)] < 0;
    const c = (di: number, dj: number, dk: number) => corner[at(i - di, j - dj, k - dk)];
    if (here !== far[at(i + 1, j, k)] < 0) join(c(0, 1, 1), c(0, 0, 1), c(0, 0, 0), c(0, 1, 0), !here);
    if (here !== far[at(i, j + 1, k)] < 0) join(c(1, 0, 1), c(1, 0, 0), c(0, 0, 0), c(0, 0, 1), !here);
    if (here !== far[at(i, j, k + 1)] < 0) join(c(1, 1, 0), c(0, 1, 0), c(0, 0, 0), c(1, 0, 0), !here);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(faces);
  return g;
}
