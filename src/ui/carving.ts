import { makeRandom } from '../engine/rng.ts';
import { paint } from './textures.ts';

// The look of the start screen, painted in code: the title, the scroll and the bananas.
// Each picture is handed to the stylesheet as a CSS variable.

type Pen = CanvasRenderingContext2D;
const INK = '#1a0d12';
const BANANA = 'M4 2 C1 15 8 30 27 30 L30 26 C20 25 12 16 9 2 Z';

/** A banana with its tip in the top left corner, which is where a cursor points. */
function banana(g: Pen, ripe = '#ffd23c', shade = '#d9912a') {
  const shape = new Path2D(BANANA);
  g.fillStyle = ripe; g.fill(shape);
  g.save();
  g.clip(shape);
  g.strokeStyle = shade; g.lineWidth = 5; g.stroke(new Path2D('M2 6 C1 18 9 31 28 31'));
  g.strokeStyle = '#fff3b0'; g.lineWidth = 1.6; g.stroke(new Path2D('M8 5 C10 16 17 24 26 27'));
  g.fillStyle = '#5a3a1a'; g.fillRect(0, 0, 14, 5); g.fillRect(27, 22, 5, 10);
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(shape);
}

/** A banana split open, on a 32 by 32 grid: it points up, with the peel hanging down around it. */
export function splitBanana(g: Pen) {
  const shape = (color: string, path: string) => {
    const p = new Path2D(path);
    g.fillStyle = color; g.fill(p);
    g.strokeStyle = INK; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(p);
  };
  shape('#fff0b8', 'M12 18 C10 10 12 4 17 1 C21 4 21 11 20 18 Z'); // the fruit
  g.strokeStyle = '#e0bf72'; g.lineWidth = 1.4; g.stroke(new Path2D('M18 5 C19 9 19 12 18 16'));
  shape('#ffd23c', 'M11 15 C6 10 1 13 1 23 C4 18 7 18 11 23 Z'); // the peel, hanging out to the sides
  shape('#ffd23c', 'M21 15 C26 10 31 13 31 23 C28 18 25 18 21 23 Z');
  shape('#f2b42c', 'M10 14 C12 18 14 17 16 20 C18 17 20 18 22 14 C24 21 22 26 18 28 L18 31 L14 31 L14 28 C10 26 8 21 10 14 Z');
}

/** Turns soft edges hard, so a drawing looks like pixels when it is blown up. */
function harden(g: Pen, w: number, h: number) {
  const image = g.getImageData(0, 0, w, h);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 120 ? 255 : 0;
  g.putImageData(image, 0, 0);
}

/** Like paint, for pictures that are not square. */
function sheet(w: number, h: number, draw: (g: Pen) => void): string {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d', { willReadFrequently: true })!);
  return canvas.toDataURL();
}

/** Old dark parchment. It is nearly plain, so that words on it are easy to read. */
function parchment(g: Pen) {
  const random = makeRandom(8);
  g.fillStyle = '#1f1812';
  g.fillRect(0, 0, 96, 96);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = ['#231b14', '#1b1510', '#261d15'][Math.floor(random() * 3)];
    g.fillRect(Math.floor(random() * 96), Math.floor(random() * 96), 1 + Math.floor(random() * 4), 1);
  }
}

/** The torn left side of the parchment, 10 wide. It joins up with itself, top to bottom. */
function torn(g: Pen) {
  for (let y = 0; y < 128; y++) {
    const turn = (y / 128) * Math.PI * 2;
    const out = Math.round(3 + Math.sin(turn * 3) * 1.4 + Math.sin(turn * 11 + 1) * 1.1 + (y % 41 < 3 ? 2 : 0));
    ['#0d0906', '#a67c43', '#6e4f2b', '#3a2a1a'].forEach((c, i) => { g.fillStyle = c; g.fillRect(out + i, y, 1, 1); });
    g.fillStyle = '#1f1812'; g.fillRect(out + 4, y, 10, 1);
  }
}

/** One end of the scroll: parchment rolled around a rod, with a gold knob on either side. 80 by 24, and only the middle stretches. */
function roll(g: Pen) {
  const band = (x: number, w: number, top: number, h: number, colors: string[]) => {
    g.fillStyle = '#0d0906'; g.fillRect(x, top - 1, w, h + 2);
    for (let y = 0; y < h; y++) { g.fillStyle = colors[Math.floor((y / h) * colors.length)]; g.fillRect(x, top + y, w, 1); }
  };
  const gold = ['#c98f2e', '#ffe9a0', '#f2c14e', '#d39a35', '#9a6420', '#5e3a14'];
  band(13, 54, 2, 20, ['#6e4f2b', '#a67c43', '#c39a5b', '#a67c43', '#8a6536', '#6e4f2b', '#523a20', '#3a2a1a']);
  for (const x of [1, 73]) band(x, 6, 7, 10, gold); // the knobs
  for (const x of [7, 69]) band(x, 4, 4, 16, gold); // the collars
  for (const x of [11, 66]) band(x, 3, 1, 22, gold);
  g.fillStyle = '#0d0906';
  for (const x of [0, 79]) g.fillRect(x, 8, 1, 8);
}

// The letters of the logo, drawn by hand: how wide each one is, then its strokes in a box that is 1 tall. None of them is quite straight.
const HAND: Record<string, [number, number[][][]]> = {
  E: [0.62, [[[0.08, 0.02], [0, 0.5], [0.06, 1]], [[0.05, 0.03], [0.3, 0.07], [0.6, -0.03]], [[0.02, 0.5], [0.25, 0.45], [0.48, 0.5]], [[0.05, 0.98], [0.3, 1.03], [0.64, 0.92]]]],
  N: [0.62, [[[0, 1.02], [0.05, 0.5], [0.02, 0.02]], [[0.02, 0.02], [0.26, 0.5], [0.6, 1]], [[0.6, 1], [0.64, 0.5], [0.59, -0.05]]]],
  C: [0.6, [[[0.6, 0.18], [0.36, -0.1], [0.02, 0.2], [-0.02, 0.72], [0.26, 1.1], [0.64, 0.84]]]],
  H: [0.62, [[[0.05, -0.02], [0, 0.5], [0.04, 1]], [[0.6, -0.05], [0.56, 0.5], [0.64, 1.02]], [[0.02, 0.55], [0.3, 0.46], [0.58, 0.5]]]],
  I: [0.86, []], // a banana stands in for this one
  M: [0.86, [[[0, 1.02], [0.06, 0.5], [0.12, 0.02]], [[0.12, 0.02], [0.24, 0.36], [0.42, 0.66]], [[0.42, 0.66], [0.56, 0.35], [0.72, -0.02]], [[0.72, -0.02], [0.76, 0.5], [0.87, 1]]]],
  P: [0.62, [[[0.05, 0.02], [0, 0.5], [0.05, 1.05]], [[0.04, 0.04], [0.46, -0.08], [0.7, 0.28], [0.46, 0.62], [0.02, 0.56]]]],
  T: [0.72, [[[0, 0.07], [0.36, -0.01], [0.74, 0.05]], [[0.37, 0.03], [0.33, 0.5], [0.4, 1.04]]]],
};

/** The name of the game, squeezed out of clay by someone with very big hands. */
function title(): string {
  const [w, h] = [470, 112];
  const small = 0.66; // drawn smaller, so it comes out in big pixels
  return sheet(w * small, Math.round(h * small), (g) => {
    g.scale(small, small);
    const random = makeRandom(12);
    const [tall, gap] = [52, 19];
    const letters = [...'ENCHIMPMENT'].map((l, k) => ({ strokes: HAND[l][1], wide: HAND[l][0] * tall, chimp: k > 1 && k < 7, lean: (random() - 0.5) * 0.2, hop: (random() - 0.5) * 13, grow: 0.94 + random() * 0.16 }));
    const stretch = (w - 34 - gap * (letters.length - 1)) / letters.reduce((sum, l) => sum + l.wide, 0);
    let banana = 0; // where it goes
    const layer = (color: (chimp: boolean) => string, thick: number, dx: number, dy: number) => {
      let x = 17;
      for (const l of letters) {
        if (!l.strokes.length) banana = x + (l.wide * stretch) / 2;
        g.save();
        g.translate(x + (l.wide * stretch) / 2 + dx, 72 + l.hop + dy);
        g.rotate(l.lean);
        g.strokeStyle = color(l.chimp); g.lineWidth = thick; g.lineCap = g.lineJoin = 'round';
        for (const points of l.strokes) {
          const p = points.map(([px, py]) => [px * tall * stretch - (l.wide * stretch) / 2, (py - 0.5) * tall * l.grow]);
          g.beginPath();
          g.moveTo(p[0][0], p[0][1]);
          for (let k = 1; k < p.length - 1; k++) { // a soft curve through the points
            const last = k === p.length - 2;
            g.quadraticCurveTo(p[k][0], p[k][1], last ? p[k + 1][0] : (p[k][0] + p[k + 1][0]) / 2, last ? p[k + 1][1] : (p[k][1] + p[k + 1][1]) / 2);
          }
          g.stroke();
        }
        g.restore();
        x += l.wide * stretch + gap;
      }
    };
    layer(() => '#120c08', 20, 0.5, 2.5);
    layer((c) => (c ? '#7a4a10' : '#5a4c2c'), 14, 0, 0.5); // each layer is thinner and further up, which makes it look round
    layer((c) => (c ? '#c98a1c' : '#94834f'), 11.5, -0.5, -0.6);
    layer((c) => (c ? '#f5c535' : '#c9ba83'), 8, -1, -1.6);
    layer((c) => (c ? '#ffe680' : '#e9deb0'), 3.6, -1.8, -3);
    for (let k = 0; k < 420; k++) { // thumb marks and crumbs, only where there is clay
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = random() < 0.6 ? '#3a2a1055' : '#fff6d044';
      g.beginPath(); g.ellipse(random() * w, 20 + random() * 92, 1 + random() * 2.4, 0.8 + random(), random() * 3, 0, 7); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.translate(banana, 66); g.rotate(0.1); g.scale(2.15, 2.15); g.translate(-16, -16);
    splitBanana(g);
    harden(g, w * small, Math.round(h * small));
  });
}

/** Paints everything once. */
export function carve() {
  const set = (name: string, url: string) => document.documentElement.style.setProperty(`--${name}`, `url(${url})`);
  const pixels = (ripe?: string, shade?: string) => paint(32, (g) => { banana(g, ripe, shade); harden(g, 32, 32); }).toDataURL();
  set('banana', paint(32, (g) => { splitBanana(g); harden(g, 32, 32); }).toDataURL());
  set('banana-small', paint(22, (g) => { g.scale(22 / 32, 22 / 32); splitBanana(g); harden(g, 22, 22); }).toDataURL());
  set('cursor', pixels());
  set('cursor-hot', pixels('#fff07a', '#ffa62b'));
  set('parchment', sheet(96, 96, parchment));
  set('torn-left', sheet(10, 128, torn));
  set('torn-right', sheet(10, 128, (g) => { g.translate(10, 0); g.scale(-1, 1); torn(g); }));
  set('roll', sheet(80, 24, roll));
  set('title', title());
}
