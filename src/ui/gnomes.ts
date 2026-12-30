import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRandom } from '../engine/rng.ts';
import { line, oval, smudge, texture, type Pen } from './faces.ts';
import { retro } from './retro.ts';
import { egg, limb, melt, skin, type Shape } from './sculpt.ts';

// Garden gnomes, made like the monkeys: sculpted in one piece, then painted by hand. The left half of a picture is
// projected onto the front of the shape and the right half onto the back.

interface Area { wide: number; low: number; high: number } // what the picture covers, in arena units
const BODY: Area = { wide: 0.38, low: -0.04, high: 0.78 };
const HEAD: Area = { wide: 0.36, low: -0.2, high: 0.76 };
const NECK = 0.7; // how high up the head sits

const at = (x: number, y: number, z: number) => ({ x, y, z });
const both = (make: (s: number) => Shape[]) => [-1, 1].flatMap(make);

function wrap(shape: Shape, area: Area, deep: number, cube: number): THREE.BufferGeometry {
  const g = skin(shape, at(-area.wide, area.low, -deep), at(area.wide, area.high, deep + 0.1), cube).toNonIndexed(); // so front and back can part ways
  const [spots, normals] = [g.attributes.position, g.attributes.normal];
  const uv: number[] = [];
  for (let i = 0; i < spots.count; i += 3) {
    const back = normals.getZ(i) + normals.getZ(i + 1) + normals.getZ(i + 2) < -0.6;
    for (let k = i; k < i + 3; k++) uv.push(((spots.getX(k) + area.wide) / (area.wide * 2) + (back ? 1 : 0)) / 2, (spots.getY(k) - area.low) / (area.high - area.low));
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Short, in a shirt that is far too long, on legs like twigs. */
const sculptBody = () => wrap(melt([
  limb(at(0, 0.32, 0), at(0, 0.58, 0), 0.18, 0.12),
  egg(0, 0.25, 0, 0.215, 0.05, 0.19), // the hem
  egg(0, 0.42, 0.02, 0.19, 0.13, 0.17),
  ...both((s) => [
    limb(at(s * 0.08, 0.26, 0), at(s * 0.085, 0.05, 0), 0.027, 0.025),
    limb(at(s * 0.085, 0.038, 0), at(s * 0.11, 0.045, 0.13), 0.042, 0.052),
    limb(at(s * 0.11, 0.045, 0.13), at(s * 0.12, 0.12, 0.22), 0.04, 0.02), // the toes curl up
    limb(at(s * 0.12, 0.58, 0), at(s * 0.25, 0.44, 0.02), 0.052, 0.05),
    limb(at(s * 0.25, 0.44, 0.02), at(s * 0.3, 0.29, 0.07), 0.05, 0.066), // sleeves that hang
    egg(s * 0.31, 0.225, 0.08, 0.04, 0.05, 0.04),
  ]),
], 0.02), BODY, 0.24, 0.036);

/** Mostly hat. It comes down over the eyes, so only the nose and the ears stick out. */
const sculptHead = () => wrap(melt([
  egg(0, 0, 0, 0.14, 0.14, 0.13),
  egg(0, -0.05, 0.155, 0.06, 0.05, 0.07),
  egg(0, 0.05, 0.015, 0.3, 0.052, 0.28), // the brim
  limb(at(0, 0.1, 0), at(-0.02, 0.33, -0.03), 0.215, 0.145), limb(at(-0.02, 0.33, -0.03), at(0.03, 0.53, -0.07), 0.145, 0.08),
  limb(at(0.03, 0.53, -0.07), at(0.17, 0.63, -0.08), 0.08, 0.045), limb(at(0.17, 0.63, -0.08), at(0.28, 0.53, -0.07), 0.045, 0.03), // and flops over
  ...both((s) => [limb(at(s * 0.12, -0.04, 0), at(s * 0.31, -0.065, -0.02), 0.04, 0.016)]),
], 0.022), HEAD, 0.28, 0.037);

/** A beard of long, separate strands. Each one is a thin tube that hangs over the belly and tapers to a point. */
function growBeard(): THREE.BufferGeometry {
  const random = makeRandom(7);
  const strands: THREE.BufferGeometry[] = [];
  const strand = (points: number[][], thick: number, shade: number) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const [steps, sides] = [7, 4];
    const g = new THREE.TubeGeometry(curve, steps, 1, sides);
    const [spots, uv, middle] = [g.attributes.position, g.attributes.uv, new THREE.Vector3()];
    for (let i = 0; i < spots.count; i++) {
      const t = Math.floor(i / (sides + 1)) / steps;
      curve.getPointAt(t, middle);
      const r = thick * (t < 0.15 ? 0.8 + t : 1 - ((t - 0.15) / 0.85) ** 2 * 0.92);
      spots.setXYZ(i, middle.x + (spots.getX(i) - middle.x) * r, middle.y + (spots.getY(i) - middle.y) * r, middle.z + (spots.getZ(i) - middle.z) * r);
      uv.setXY(i, (shade + 0.5) / 4, 1 - t);
    }
    strands.push(g);
  };
  for (const [row, count] of [[0, 8], [1, 7]]) for (let i = 0; i < count; i++) { // a back row, and a front row in the gaps
    const side = (i / (count - 1)) * 2 - 1;
    const x = side * (row ? 0.1 : 0.125);
    const long = 0.29 - Math.abs(side) * 0.09 - random() * 0.05;
    const wave = (random() - 0.5) * 0.04;
    const deep = 0.215 + row * 0.022 - side * side * 0.05;
    strand([[x, -0.075, 0.1 + row * 0.02 - side * side * 0.03], [x * 1.25 + wave, -0.08 - long * 0.3, deep], [x * 1.3 - wave, -0.08 - long * 0.65, deep + 0.012], [x * 1.12 + wave, -0.08 - long, deep - 0.005]], 0.021, Math.floor(random() * 4));
  }
  for (const s of [-1, 1]) for (const k of [0, 1]) strand([[s * 0.015, -0.09, 0.17], [s * (0.09 + k * 0.03), -0.095 - k * 0.012, 0.185], [s * (0.15 + k * 0.03), -0.19 + k * 0.03, 0.165], [s * (0.16 + k * 0.05), -0.27 + k * 0.05, 0.16]], 0.022, 3 - k); // moustache
  return mergeGeometries(strands);
}

/** Opens a canvas in arena units and paints the front, then the back. */
function picture(area: Area, draw: (g: Pen, back: boolean, random: () => number) => void) {
  const zoom = 256 / (area.wide * 2);
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = Math.round((area.high - area.low) * zoom);
  const g = canvas.getContext('2d')!;
  const random = makeRandom(21);
  for (const back of [false, true]) {
    g.save();
    g.beginPath(); g.rect(back ? 256 : 0, 0, 256, canvas.height); g.clip();
    g.setTransform(zoom, 0, 0, -zoom, back ? 384 : 128, area.high * zoom);
    draw(g, back, random);
    g.restore();
  }
  return texture(canvas);
}
const fill = (g: Pen, color: string, low: number, high: number) => { g.fillStyle = color; g.fillRect(-1, low, 2, high - low); };

interface Coat { cloth: string; fold: string; shine: string; hat: string; hatDark: string; hatLight: string }
const COATS: Coat[] = [
  { cloth: '#e0982c', fold: '#9a5a16', shine: '#ffc861', hat: '#cf2f26', hatDark: '#7c1518', hatLight: '#f46a4e' },
  { cloth: '#6f8a3a', fold: '#40541e', shine: '#a3bd5c', hat: '#c9762a', hatDark: '#7c4012', hatLight: '#f0a653' },
  { cloth: '#4f78a0', fold: '#2b4765', shine: '#86aed0', hat: '#cf2f26', hatDark: '#7c1518', hatLight: '#f46a4e' },
];
const [SKIN, FLUSH, SHADE, INK] = ['#eab08a', '#e0705c', '#a8603f', '#2a1712'];

const paintBody = (c: Coat) => picture(BODY, (g, back) => {
  fill(g, c.cloth, -1, 2);
  for (const s of [-1, 1]) { // folds that fall from the belt
    smudge(g, c.shine, s * 0.1, 0.54, 0.08, 0.07, 0.6);
    for (const x of [0.05, 0.11, 0.17]) line(g, c.fold, 0.011, [[s * x * 0.9, 0.305], [s * x, 0.265], [s * x * 1.08, 0.225]], 0.65);
    line(g, c.shine, 0.012, [[s * 0.2, 0.54], [s * 0.27, 0.43]], 0.6);
    line(g, c.fold, 0.012, [[s * 0.15, 0.53], [s * 0.2, 0.43], [s * 0.22, 0.31]], 0.7);
  }
  line(g, c.fold, 0.016, [[-0.23, 0.222], [0, 0.216], [0.23, 0.222]]);
  fill(g, SKIN, -1, 0.203); // bare, bony legs
  for (const s of [-1, 1]) line(g, SHADE, 0.009, [[s * 0.065, 0.142], [s * 0.1, 0.142]], 0.8);
  fill(g, '#3d271c', -1, 0.088);
  for (const s of [-1, 1]) {
    oval(g, '#3d271c', s * 0.13, 0.1, 0.03, 0.045); // the curled toes
    smudge(g, '#8a6248', s * 0.11, 0.06, 0.04, 0.026, 0.8);
    g.fillStyle = SKIN; g.fillRect(s > 0 ? 0.245 : -0.4, 0.14, 0.155, 0.118); // hands
    line(g, c.fold, 0.02, [[s * 0.24, 0.26], [s * 0.38, 0.26]]);
  }
  line(g, '#4a2b1a', 0.05, [[-0.225, 0.338], [0, 0.33], [0.225, 0.338]]); // belt
  line(g, '#8a5a34', 0.007, [[-0.22, 0.358], [0, 0.35], [0.22, 0.358]]);
  if (back) return;
  g.strokeStyle = INK; g.lineWidth = 0.034; g.strokeRect(-0.045, 0.293, 0.09, 0.074);
  g.strokeStyle = '#f0c04a'; g.lineWidth = 0.021; g.strokeRect(-0.045, 0.293, 0.09, 0.074); // buckle
});

const paintHead = (c: Coat) => picture(HEAD, (g, back) => {
  fill(g, back ? '#dcd8d2' : SKIN, -1, 1);
  if (back) for (let x = -0.14; x < 0.15; x += 0.02) line(g, '#a9a6ab', 0.006, [[x, 0.02], [x * 1.05, -0.14]], 0.7);
  for (const s of [-1, 1]) { oval(g, SKIN, s * 0.24, -0.05, 0.1, 0.05); if (!back) { smudge(g, FLUSH, s * 0.24, -0.055, 0.06, 0.02, 0.8); smudge(g, FLUSH, s * 0.085, -0.065, 0.045, 0.035, 0.8); } }
  if (!back) {
    smudge(g, SHADE, 0, 0, 0.17, 0.045, 0.9); // the shadow of the hat
    oval(g, '#7a2a28', 0, -0.122, 0.036, 0.014); // mouth
    oval(g, '#e88a70', 0, -0.05, 0.064, 0.053); // nose
    smudge(g, '#c8483c', 0.006, -0.074, 0.052, 0.028, 0.8);
    oval(g, '#ffd9c4', -0.018, -0.034, 0.014, 0.01, 0.9);
  }
  g.fillStyle = c.hat; g.fillRect(-1, 0.004, 2, 2);
  smudge(g, c.hatLight, -0.07, 0.3, 0.06, 0.18, 0.8);
  smudge(g, c.hatDark, 0.15, 0.26, 0.07, 0.2, 0.7);
  line(g, c.hatDark, 0.014, [[-0.23, 0.1], [0, 0.12], [0.23, 0.1]], 0.8);
  line(g, c.hatLight, 0.012, [[-0.28, 0.05], [0, 0.035], [0.28, 0.05]], 0.7); // the edge of the brim
  for (const [x, y] of [[-0.1, 0.29], [-0.06, 0.4], [0.02, 0.52]]) line(g, c.hatDark, 0.012, [[x, y], [x + 0.06, y - 0.026], [x + 0.13, y + 0.004]], 0.7); // creases
});

/** Four shades of grey, one for each kind of strand, darker at the root. */
function paintBeard() {
  const canvas = document.createElement('canvas');
  canvas.width = 32; canvas.height = 32;
  const g = canvas.getContext('2d')!;
  ['#b9b5b8', '#d5d1cd', '#ece8e0', '#fbf8f0'].forEach((color, i) => {
    const fade = g.createLinearGradient(0, 0, 0, 32);
    fade.addColorStop(0, '#8f8b90'); fade.addColorStop(0.35, color); fade.addColorStop(1, color);
    g.fillStyle = fade; g.fillRect(i * 8, 0, 8, 32);
  });
  return texture(canvas);
}

let clay: THREE.BufferGeometry[] | null = null;
let grey: THREE.Material | null = null;
const dressed = new Map<number, [THREE.Material, THREE.Material]>();
/** Puts gnome number `i` into `parent`. The head turns on its own. */
export function buildGnome(parent: THREE.Object3D, i: number) {
  clay ??= [sculptBody(), sculptHead(), growBeard()];
  grey ??= retro({ map: paintBeard() });
  const which = i % COATS.length;
  if (!dressed.has(which)) dressed.set(which, [retro({ map: paintBody(COATS[which]) }), retro({ map: paintHead(COATS[which]) })]);
  const [cloth, face] = dressed.get(which)!;
  const head = new THREE.Group();
  head.position.y = NECK;
  head.add(new THREE.Mesh(clay[1], face), new THREE.Mesh(clay[2], grey));
  parent.add(new THREE.Mesh(clay[0], cloth), head);
  return { head };
}
