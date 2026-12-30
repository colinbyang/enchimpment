import * as THREE from 'three';
import type { Species } from '../engine/builds.ts';
import { block, egg, limb, melt, skin, type Shape } from './sculpt.ts';

/** How each monkey is built, in arena units. The rules never see this. */
export interface Body {
  fur: string; dark: string; belly: string; paw: string; // painted from the back, to the sides, the front, the hands and feet
  size: number;          // of the head and trunk
  shoulders: number;     // how wide
  arm: [number, number]; // length of the upper arm and forearm
  thick: number;         // of the arms and legs
  tall: number;          // height of the shoulders
  hunch: number;         // how far it leans forward
  gut: number;           // how round the belly is
  ears: number;
}
export const BODIES: Record<Species, Body> = {
  gorilla:   { fur: '#4a3d3c', dark: '#1f1819', belly: '#8b7a72', paw: '#2a2021', size: 1.16, shoulders: 0.33,  arm: [0.42, 0.44], thick: 1.45, tall: 0.98, hunch: 0.68, gut: 1.25, ears: 0.6 },
  orangutan: { fur: '#b34f25', dark: '#6b2a10', belly: '#dd9560', paw: '#50342b', size: 1.06, shoulders: 0.265, arm: [0.46, 0.48], thick: 1.12, tall: 0.94, hunch: 0.58, gut: 1.3,  ears: 0.6 },
  chimp:     { fur: '#5b3b2c', dark: '#25160f', belly: '#b08360', paw: '#2c1d19', size: 0.98, shoulders: 0.225, arm: [0.38, 0.4],  thick: 0.94, tall: 0.94, hunch: 0.52,  gut: 1,    ears: 1.35 },
  gibbon:    { fur: '#c9a769', dark: '#7a5a2f', belly: '#f3e2b9', paw: '#33272a', size: 0.86, shoulders: 0.195, arm: [0.56, 0.62], thick: 0.8, tall: 0.99, hunch: 0.34, gut: 0.85, ears: 0.6 },
  capuchin:  { fur: '#8a6134', dark: '#35210f', belly: '#efdca9', paw: '#26201f', size: 0.82, shoulders: 0.17,  arm: [0.31, 0.33], thick: 0.78, tall: 0.84, hunch: 0.46, gut: 0.85, ears: 1.1 },
};
export const hipOf = (b: Body) => b.tall * 0.55;

export interface Joints { shoulder: THREE.Vector3; elbow: THREE.Vector3; hand: THREE.Vector3 }
/** The order of the bones in every skeleton. */
export const BONES = ['hips', 'trunk', 'upperL', 'foreL', 'handL', 'thighL', 'shinL', 'upperR', 'foreR', 'handR', 'thighR', 'shinR'] as const;

/** Sculpts everything below the head in one piece. `joints` say where the arms hang while it is being sculpted. */
export function sculptBody(b: Body, joints: Joints[]): THREE.BufferGeometry {
  const hip = hipOf(b);
  const up = b.tall - hip;
  const s = b.size;
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const parts: { bone: number; shape: Shape }[] = [
    { bone: 0, shape: egg(0, hip - 0.01, -0.02 * s, 0.13 * s * (0.6 + b.thick * 0.4), 0.13 * s, 0.11 * s) },
    { bone: 1, shape: egg(0, hip + up * 0.3, 0.0, 0.135 * s * b.gut, up * 0.52, 0.115 * s * b.gut) },
    { bone: 1, shape: egg(0, hip + up * 0.7, 0.0, b.shoulders * 0.8, up * 0.42, 0.125 * s) },
    { bone: 1, shape: limb(at(-b.shoulders * 0.72, hip + up * 0.9, -0.01), at(b.shoulders * 0.72, hip + up * 0.9, -0.01), 0.075 * b.thick, 0.075 * b.thick) },
    { bone: 1, shape: limb(at(0, hip + up * 0.85, -0.015), at(0, b.tall + 0.1 * s, 0.02), 0.12 * s, 0.075 * s) }, // neck
  ];
  joints.forEach(({ shoulder, elbow, hand }, i) => {
    const side = i ? 1 : -1;
    const first = 2 + i * 5;
    const r = 0.066 * b.thick;
    const palm = 0.05 + 0.024 * b.thick;
    const aim = hand.clone().sub(elbow).normalize();
    parts.push({ bone: first, shape: limb(shoulder, elbow, r * 1.22, r * 0.86) });
    parts.push({ bone: first + 1, shape: limb(elbow, hand, r * 0.95, Math.max(0.036, r * 0.66)) });
    parts.push({ bone: first + 2, shape: limb(hand, hand.clone().addScaledVector(aim, palm * 0.45), Math.max(0.036, r * 0.66), Math.max(0.036, r * 0.66)) }); // wrist
    const [knee, ankle] = [at(side * 0.115 * s, hip * 0.5, 0.012), at(side * 0.125 * s, 0.075, -0.012)];
    const leg = 0.078 * (0.45 + b.thick * 0.55) * (0.5 + s * 0.5);
    parts.push({ bone: first + 3, shape: limb(at(side * 0.082 * s, hip - 0.03, -0.01), knee, leg * 1.28, leg * 0.88) });
    parts.push({ bone: first + 4, shape: limb(knee, ankle, leg * 0.92, leg * 0.62) });
    parts.push({ bone: first + 4, shape: limb(ankle.clone().add(at(side * 0.004, -0.028, 0)), at(side * 0.16 * s, 0.04, 0.165 * s), leg * 0.68, leg * 0.84) }); // foot
  });
  const all = melt(parts.map((p) => p.shape), 0.055);
  const wide = Math.max(...joints.map((j) => Math.abs(j.hand.x))) + 0.2;
  const g = skin(all, { x: -wide, y: -0.06, z: -0.3 * s }, { x: wide, y: b.tall + 0.2 * s, z: 0.34 * s }, 0.038);

  const spots = g.attributes.position;
  const normals = g.attributes.normal;
  const [bones, weights, ink, uv]: number[][] = [[], [], [], []];
  const [fur, dark, belly, paw] = [b.fur, b.dark, b.belly, b.paw].map((c) => new THREE.Color(c));
  const color = new THREE.Color();
  const smooth = (from: number, to: number, v: number) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < spots.count; i++) {
    const [x, y, z] = [spots.getX(i), spots.getY(i), spots.getZ(i)];
    // Whichever bones are closest move this bit of skin.
    const pull = new Array(BONES.length).fill(Infinity);
    for (const p of parts) pull[p.bone] = Math.min(pull[p.bone], p.shape(x, y, z));
    const least = Math.min(...pull);
    const four = pull.map((d, bone) => ({ bone, w: Math.exp(-(d - least) / 0.022) })).sort((p, q) => q.w - p.w).slice(0, 4);
    const sum = four.reduce((t, f) => t + f.w, 0);
    for (const f of four) { bones.push(f.bone); weights.push(f.w / sum); }

    // Paint: a pale front, dark flanks, and limbs that darken toward black hands and feet.
    const main = four[0].bone;
    const nz = normals.getZ(i);
    const nx = normals.getX(i);
    color.copy(fur).lerp(dark, smooth(0.15, 1, Math.abs(nx)) * 0.55 + smooth(0.2, -0.9, nz) * 0.2);
    const front = smooth(0.1, 0.75, nz) * (1 - smooth(b.shoulders * 0.5, b.shoulders * 0.95, Math.abs(x)));
    if (main < 2 || y > hip * 0.8) color.lerp(belly, front * (main < 2 ? 0.95 : 0.35));
    if (main >= 2) {
      const j = joints[main < 7 ? 0 : 1];
      const kind = (main - 2) % 5;
      if (kind < 3) {
        if (kind < 2) color.lerp(belly, smooth(0.2, 0.9, nz) * 0.22);
        const down = kind === 0 ? 0 : j.elbow.distanceTo(new THREE.Vector3(x, y, z)) / j.elbow.distanceTo(j.hand);
        color.lerp(dark, smooth(0.1, 0.9, down) * 0.5).lerp(paw, smooth(0.8, 0.94, down));
      } else {
        color.lerp(belly, smooth(0.3, 0.95, nz) * 0.18 * smooth(0, hip, y));
        color.lerp(dark, smooth(hip * 0.75, 0.12, y) * 0.5).lerp(paw, smooth(0.13, 0.085, y));
      }
    }
    ink.push(color.r * 1.12, color.g * 1.12, color.b * 1.12);
    uv.push((x + z * 0.8) * 1.7, y * 1.7);
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  g.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** An open hand that hangs from its wrist, with the thumb forward and the palm toward the body. For the right side. */
export function sculptHand(b: Body): THREE.BufferGeometry {
  const p = 0.052 + 0.026 * b.thick;
  const at = (x: number, y: number, z: number) => ({ x: x * p, y: y * p, z: z * p });
  const long = b.arm[1] > 0.5 ? 1.25 : 1; // gibbons have hooks for hands
  const shapes = [limb(at(0, 0.35, 0), at(0, -0.5, 0), Math.max(0.04, 0.066 * b.thick * 0.72), p * 0.5), block(0, -p * 0.8, 0, p * 0.36, p * 0.62, p * 0.78, p * 0.28)];
  for (const f of [-1, 0, 1]) {
    const [root, knuckle, tip] = [at(0, -1.2, f * 0.56), at(0.02, -1.2 - 0.62 * long, f * 0.66), at(-0.42, -1.2 - 1.12 * long, f * 0.68)];
    shapes.push(limb(root, knuckle, p * 0.31, p * 0.28), limb(knuckle, tip, p * 0.28, p * 0.22));
  }
  shapes.push(limb(at(-0.1, -0.6, 0.6), at(-0.28, -1.0, 1.2), p * 0.32, p * 0.28), limb(at(-0.28, -1.0, 1.2), at(-0.38, -1.5, 1.3), p * 0.28, p * 0.22));
  const g = skin(melt(shapes, p * 0.16), at(-1.1, -3.1, -1.4), at(0.9, 0.9, 1.9), p * 0.16);
  const spots = g.attributes.position;
  const uv: number[] = [];
  for (let i = 0; i < spots.count; i++) uv.push((spots.getX(i) + spots.getZ(i)) * 1.7, spots.getY(i) * 1.7);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Sculpts a head, and lays the painted face over it from the front. A `chad` has the jaw of a statue. */
export function sculptHead(species: Species, half: number, chad: boolean): THREE.BufferGeometry {
  const { ears } = BODIES[species];
  const shapes = [
    egg(0, 0.035, -0.02, 0.178, 0.185, 0.185),
    egg(0, -0.05, 0.05, 0.142, 0.15, 0.13),
    egg(0, -0.09, 0.115, 0.105, 0.075, 0.092),
    limb({ x: -0.085, y: 0.082, z: 0.115 }, { x: 0.085, y: 0.082, z: 0.115 }, 0.042, 0.042),
    egg(0, -0.03, 0.17, 0.03, 0.045, 0.035),
    egg(-0.2, 0.02, -0.005, 0.022 + ears * 0.012, 0.05 * ears + 0.008, 0.02),
    egg(0.2, 0.02, -0.005, 0.022 + ears * 0.012, 0.05 * ears + 0.008, 0.02),
  ];
  if (species === 'gorilla') shapes.push(egg(0, 0.16, -0.06, 0.09, 0.09, 0.13));
  if (species === 'orangutan') shapes.push(egg(-0.15, -0.02, 0.05, 0.075, 0.135, 0.04), egg(0.15, -0.02, 0.05, 0.075, 0.135, 0.04), egg(0, -0.2, 0.09, 0.07, 0.08, 0.05));
  if (chad) shapes.push(block(0, -0.165, 0.075, 0.148, 0.082, 0.1, 0.022), block(0, -0.225, 0.135, 0.078, 0.05, 0.07, 0.02), egg(-0.13, -0.01, 0.105, 0.045, 0.026, 0.05), egg(0.13, -0.01, 0.105, 0.045, 0.026, 0.05));
  const g = skin(melt(shapes, 0.04), { x: -0.32, y: -0.32, z: -0.26 }, { x: 0.32, y: 0.32, z: 0.28 }, 0.026);
  // Triangles that face forward take the front half of the picture, the others the back half.
  const loose = g.toNonIndexed();
  const spots = loose.attributes.position;
  const normals = loose.attributes.normal;
  const uv: number[] = [];
  for (let i = 0; i < spots.count; i += 3) {
    const front = normals.getZ(i) + normals.getZ(i + 1) + normals.getZ(i + 2) > -0.3;
    for (let k = i; k < i + 3; k++) {
      const [x, y] = [spots.getX(k) / half, spots.getY(k) / half].map((v) => Math.max(-0.98, Math.min(0.98, v)));
      uv.push(front ? 0.25 + x * 0.25 : 0.75 - x * 0.25, 0.5 + y * 0.5);
    }
  }
  loose.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return loose;
}
