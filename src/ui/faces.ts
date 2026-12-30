import * as THREE from 'three';
import type { Species } from '../engine/builds.ts';
import { makeRandom } from '../engine/rng.ts';

// The monkeys' faces and fur, painted with brush strokes. The left half of a face picture goes on the front of the
// head and the right half on the back. Inside a half, (0, 0) is the middle of the head and y points up.

export type Look = 'calm' | 'blink' | 'hurt' | 'happy' | 'mog';
export const HALF = 0.3; // the picture reaches this far from the middle, in head units

interface Colors { hair: string; dark: string; light: string; skin: string; shade: string; mask?: string; cap?: string }
const COLORS: Record<Species, Colors> = {
  gorilla:   { hair: '#453a3a', dark: '#241c1f', light: '#6d5f5c', skin: '#7d6a62', shade: '#443532' },
  orangutan: { hair: '#b9552a', dark: '#77300f', light: '#e58a4e', skin: '#b98a6c', shade: '#6e452f' },
  chimp:     { hair: '#57392b', dark: '#2c1a13', light: '#805a43', skin: '#dcae88', shade: '#8a573c' },
  gibbon:    { hair: '#d6b882', dark: '#94713f', light: '#f4e2b8', skin: '#5c494a', shade: '#2c2023', mask: '#f7ead0' },
  capuchin:  { hair: '#c9a874', dark: '#7b5c39', light: '#ecd7a6', skin: '#cf9c7c', shade: '#80513a', mask: '#ead9ae', cap: '#2b1c17' },
};

export function texture(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
export type Pen = CanvasRenderingContext2D;
export const line = (g: Pen, color: string, wide: number, points: number[][], alpha = 1) => {
  g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = wide; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i++) { // a soft curve through the middles
    const [a, b] = [points[i], points[i + 1]];
    const last = i === points.length - 2;
    g.quadraticCurveTo(a[0], a[1], last ? b[0] : (a[0] + b[0]) / 2, last ? b[1] : (a[1] + b[1]) / 2);
  }
  if (points.length === 2) g.lineTo(points[1][0], points[1][1]);
  g.stroke();
  g.globalAlpha = 1;
};
export const oval = (g: Pen, color: string, x: number, y: number, w: number, h: number, alpha = 1, turn = 0) => {
  g.globalAlpha = alpha; g.fillStyle = color; g.beginPath(); g.ellipse(x, y, w, h, turn, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
};
/** A soft smudge, for shading. */
export const smudge = (g: Pen, color: string, x: number, y: number, w: number, h: number, alpha: number) => {
  g.save();
  g.translate(x, y); g.scale(w, h);
  const fade = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  fade.addColorStop(0, color); fade.addColorStop(1, color + '00');
  g.globalAlpha = alpha; g.fillStyle = fade; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill();
  g.restore();
};

const painted = new Map<string, THREE.Texture>();
export function faceOf(species: Species, look: Look): THREE.Texture {
  const key = species + look;
  if (!painted.has(key)) painted.set(key, paintHead(species, look));
  return painted.get(key)!;
}

function paintHead(species: Species, look: Look) {
  const c = COLORS[species];
  const random = makeRandom(11);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size * 2; canvas.height = size;
  const g = canvas.getContext('2d')!;
  const zoom = size / (HALF * 2);
  for (const back of [false, true]) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.save();
    g.beginPath(); g.rect(back ? size : 0, 0, size, size); g.clip();
    g.setTransform(zoom, 0, 0, -zoom, back ? size * 1.5 : size / 2, size / 2);
    g.fillStyle = c.hair; g.fillRect(-1, -1, 2, 2);
    // Hair grows away from the face.
    for (let i = 0; i < 260; i++) {
      const [x, y] = [(random() - 0.5) * 0.6, (random() - 0.5) * 0.6];
      const far = Math.hypot(x, y) || 1;
      const long = 0.02 + random() * 0.035;
      const [dx, dy] = back ? [0, -1] : [x / far, y / far];
      line(g, random() < 0.5 ? c.dark : c.light, 0.004 + random() * 0.008, [[x, y], [x + dx * long, y + dy * long]], 0.22);
    }
    smudge(g, c.dark, 0, -0.26, 0.3, 0.14, 0.7);
    if (c.cap) { // a dark cap with a peak in the middle
      g.fillStyle = c.cap;
      g.beginPath();
      if (back) g.rect(-1, 0.02, 2, 1);
      else { g.moveTo(-0.3, 0.09); g.quadraticCurveTo(-0.1, 0.17, -0.04, 0.125); g.quadraticCurveTo(0, 0.09, 0.04, 0.125); g.quadraticCurveTo(0.1, 0.17, 0.3, 0.09); g.lineTo(0.3, 0.4); g.lineTo(-0.3, 0.4); }
      g.fill();
    }
    if (!back) paintFace(g, species, c, look, random);
    g.restore();
  }
  return texture(canvas);
}

function paintFace(g: Pen, species: Species, c: Colors, look: Look, random: () => number) {
  // Pale fur around the face, then the bare skin: a lobe around each eye, and the muzzle.
  const lobes = (color: string, grow: number, alpha = 1) => {
    for (const s of [-1, 1]) oval(g, color, s * 0.058, 0.045, 0.082 + grow, 0.066 + grow, alpha);
    oval(g, color, 0, -0.09, 0.115 + grow, 0.095 + grow, alpha);
  };
  if (c.mask) { lobes(c.mask, 0.05, 0.6); lobes(c.mask, 0.035); }
  lobes(c.shade, 0.012, 0.55);
  lobes(c.skin, 0);
  for (const s of [-1, 1]) { oval(g, c.skin, s * 0.215, 0.02, 0.03, 0.05); smudge(g, c.shade, s * 0.21, 0.015, 0.025, 0.04, 0.9); } // ears
  if (species === 'orangutan') for (const s of [-1, 1]) { smudge(g, c.shade, s * 0.165, -0.02, 0.055, 0.13, 0.9); smudge(g, '#d6a886', s * 0.16, 0, 0.03, 0.08, 0.6); }
  // Broad strokes of light and shade.
  const light = species === 'gorilla' ? '#a89184' : species === 'gibbon' ? '#8a7271' : '#f6d6b4';
  for (const s of [-1, 1]) {
    smudge(g, c.shade, s * 0.06, 0.045, 0.07, 0.045, 0.75); // deep sockets
    smudge(g, light, s * 0.075, -0.015, 0.045, 0.03, 0.55); // cheeks
    smudge(g, c.shade, s * 0.11, -0.09, 0.04, 0.08, 0.6);
  }
  smudge(g, light, 0, 0.1, 0.09, 0.03, 0.5);
  smudge(g, light, 0, 0, 0.022, 0.07, 0.6);
  smudge(g, light, 0, -0.085, 0.075, 0.028, 0.5);
  smudge(g, c.shade, 0, -0.17, 0.11, 0.04, 0.7);
  for (let i = 0; i < 46; i++) { // the brush shows
    const [x, y] = [(random() - 0.5) * 0.2, -0.16 + random() * 0.25];
    line(g, random() < 0.5 ? c.shade : light, 0.006, [[x, y], [x + (random() - 0.5) * 0.02, y - 0.012 - random() * 0.02]], 0.13);
  }

  const ink = '#1a0f0e';
  for (const s of [-1, 1]) {
    const p = (points: number[][]) => points.map(([x, y]) => [x * s, y]);
    if (look === 'hurt') {
      line(g, ink, 0.013, p([[0.105, 0.075], [0.035, 0.043]]));
      line(g, ink, 0.013, p([[0.035, 0.043], [0.105, 0.012]]));
    } else if (look === 'blink') {
      line(g, ink, 0.013, p([[0.024, 0.03], [0.064, 0.022], [0.108, 0.045]]));
    } else {
      const shut = look === 'mog' ? 0.6 : look === 'happy' ? 0.35 : 0; // how far the lids have come together
      const top = (y: number) => y - shut * 0.026;
      const low = (y: number) => y + shut * 0.012;
      g.save();
      g.beginPath();
      g.moveTo(s * 0.018, top(0.03));
      g.quadraticCurveTo(s * 0.062, top(0.068), s * 0.12, top(0.08));
      g.quadraticCurveTo(s * 0.115, low(0.012), s * 0.064, low(0.003));
      g.quadraticCurveTo(s * 0.03, low(0.006), s * 0.018, top(0.03));
      g.fillStyle = '#fffaf0'; g.fill(); g.clip();
      smudge(g, '#8f7f78', s * 0.066, 0.078, 0.06, 0.018, 0.6); // shadow of the lid
      oval(g, species === 'gibbon' || species === 'gorilla' ? '#6b3a16' : '#4a2a18', s * 0.062, 0.035, 0.0155, 0.0165);
      oval(g, '#0b0606', s * 0.062, 0.035, 0.009, 0.0105);
      oval(g, '#ffffff', s * 0.062 + 0.006, 0.041, 0.004, 0.004);
      g.restore();
      line(g, ink, 0.0135, p([[0.014, top(0.027)], [0.062, top(0.069)], [0.124, top(0.081)]])); // the heavy upper lid
      line(g, ink, 0.0055, p([[0.024, low(0.014)], [0.064, low(-0.001)], [0.114, low(0.018)]]));
    }
    line(g, c.shade, 0.006, p([[0.034, -0.014], [0.068, -0.024], [0.108, -0.006]]), 0.8); // bags
    // Eyebrows come down to the middle, except when it is pleased.
    const brow = look === 'happy' ? [[0.022, 0.09], [0.066, 0.118], [0.122, 0.094]] : [[0.01, 0.05], [0.06, 0.098], [0.134, 0.118]];
    line(g, c.cap ?? c.dark, 0.021, p(brow));
    line(g, c.cap ?? ink, 0.012, p(brow), 0.7);
    if (look !== 'happy') line(g, c.shade, 0.007, p([[0.009, 0.062], [0.014, 0.088]])); // frown
    line(g, c.shade, 0.006, p([[0.02, 0.118], [0.06, 0.13], [0.1, 0.124]]), 0.6);
    // Nose, and the fold from there to the mouth.
    line(g, c.shade, 0.007, p([[0.017, 0.012], [0.02, -0.022], [0.04, -0.046]]), 0.7);
    line(g, c.shade, 0.008, p([[0.04, -0.04], [0.052, -0.06], [0.034, -0.071]]));
    oval(g, ink, s * 0.02, -0.059, 0.0135, 0.0088, 1, s * 0.45);
    line(g, c.shade, 0.007, p([[0.058, -0.052], [0.092, -0.08], [0.096, -0.118]]), 0.8);
    if (look === 'mog') { // cheekbones and a jaw to match
      line(g, c.shade, 0.02, p([[0.135, -0.03], [0.1, -0.075], [0.085, -0.13]]), 0.8);
      line(g, light, 0.012, p([[0.14, -0.005], [0.105, -0.03], [0.075, -0.035]]), 0.7);
    }
  }
  if (look === 'hurt' || look === 'happy') {
    const up = look === 'happy' ? 1 : -1;
    g.beginPath();
    g.moveTo(-0.074, -0.118 + up * 0.012);
    g.quadraticCurveTo(0, -0.118 - up * 0.014, 0.074, -0.118 + up * 0.012);
    g.quadraticCurveTo(0.05, -0.175, 0, -0.178);
    g.quadraticCurveTo(-0.05, -0.175, -0.074, -0.118 + up * 0.012);
    g.fillStyle = '#3a0f12'; g.fill();
    g.save(); g.clip();
    g.fillStyle = '#efe6cf'; g.fillRect(-0.08, -0.134, 0.16, 0.022);
    for (const x of [-0.045, -0.022, 0, 0.022, 0.045]) line(g, '#8f7f6a', 0.003, [[x, -0.1], [x, -0.134]]);
    oval(g, '#a8434a', 0, -0.18, 0.04, 0.022);
    g.restore();
    g.strokeStyle = ink; g.lineWidth = 0.008; g.stroke();
  } else if (look === 'mog') {
    line(g, ink, 0.01, [[-0.066, -0.128], [-0.01, -0.127], [0.05, -0.12], [0.078, -0.1]]); // a smirk
    line(g, c.shade, 0.01, [[0, -0.172], [0, -0.2]], 0.9); // cleft chin
  } else {
    line(g, ink, 0.0105, [[-0.082, -0.132], [-0.045, -0.114], [0, -0.121], [0.045, -0.114], [0.082, -0.132]]);
    line(g, c.shade, 0.007, [[-0.035, -0.145], [0, -0.152], [0.035, -0.145]], 0.9);
  }
}

const coats = new Map<string, THREE.Texture>();
/** Brush strokes. In white, they only darken or lighten the paint that is already there. */
export function brushwork(tint = '#ffffff'): THREE.Texture {
  const known = coats.get(tint);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const random = makeRandom(5);
  g.fillStyle = '#dedede'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 230; i++) {
    const [x, y, long] = [random() * 128, random() * 128, 8 + random() * 22];
    const lean = (random() - 0.5) * 6;
    for (const ox of [-128, 0, 128]) for (const oy of [-128, 0]) line(g, random() < 0.55 ? '#a9a09c' : '#ffffff', 1 + random() * 3, [[x + ox, y + oy], [x + ox + lean, y + oy + long]], 0.2);
  }
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = tint; g.fillRect(0, 0, 128, 128);
  const coat = texture(canvas);
  coats.set(tint, coat);
  return coat;
}
