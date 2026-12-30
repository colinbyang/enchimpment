import type { ItemName, PowerName } from '../engine/shop.ts';
import { splitBanana } from './carving.ts';
import { paint } from './textures.ts';

// Little pictures for the bag and the gnome huts, painted on a 40 by 40 grid.

type Pen = CanvasRenderingContext2D;
const INK = '#22120d';
function blob(g: Pen, color: string, points: number[][], line = 2.5) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = color; g.fill();
  if (line) { g.strokeStyle = INK; g.lineWidth = line; g.stroke(); }
}
function oval(g: Pen, color: string, x: number, y: number, w: number, h: number, line = 2.5) {
  g.beginPath();
  g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  g.fillStyle = color; g.fill();
  if (line) { g.strokeStyle = INK; g.lineWidth = line; g.stroke(); }
}
function stroke(g: Pen, color: string, wide: number, points: number[][]) {
  for (const [c, w] of [[INK, wide + 3], [color, wide]] as [string, number][]) {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
  }
}

const DRAW: Record<ItemName | PowerName, (g: Pen) => void> = {
  banana: (g) => { g.scale(1.25, 1.25); splitBanana(g); },
  rock: (g) => {
    blob(g, '#8f8a86', [[5, 30], [8, 16], [18, 8], [29, 11], [36, 23], [33, 33], [12, 35]]);
    blob(g, '#bdb7b1', [[11, 18], [18, 11], [27, 13], [20, 20]], 0);
    blob(g, '#6b6664', [[33, 24], [32, 31], [14, 33], [24, 27]], 0);
  },
  twig: (g) => {
    stroke(g, '#8a5a34', 5, [[7, 34], [19, 21], [32, 6]]);
    stroke(g, '#a8733f', 4, [[8, 12], [20, 22], [34, 30]]);
    stroke(g, '#8a5a34', 3, [[21, 19], [21, 9]]);
    oval(g, '#6fae3c', 23, 7, 5, 3, 2);
  },
  mushroom: (g) => {
    blob(g, '#f0e2c6', [[14, 20], [26, 20], [28, 35], [12, 35]]);
    blob(g, '#c8372f', [[3, 23], [6, 12], [14, 5], [26, 5], [34, 12], [37, 23]]);
    for (const [x, y, r] of [[13, 13, 3.4], [25, 10, 3], [29, 18, 2.6], [19, 19, 2.4]]) oval(g, '#fff6e6', x, y, r, r * 0.85, 0);
  },
  burger: (g) => {
    tile(g);
    blob(g, '#d98f3c', [[6, 29], [34, 29], [31, 36], [9, 36]]); // stone-baked bun
    blob(g, '#6b6664', [[5, 24], [35, 24], [35, 29], [5, 29]], 2); // the patty is a rock
    blob(g, '#7cc94a', [[3, 21], [37, 21], [33, 25], [28, 22], [22, 26], [16, 22], [10, 25]], 1.5);
    blob(g, '#c8372f', [[5, 20], [8, 11], [15, 6], [25, 6], [32, 11], [35, 20]]); // and the top is a mushroom
    for (const [x, y] of [[13, 13], [22, 10], [28, 15]]) oval(g, '#fff6e6', x, y, 2.6, 2.2, 0);
    stroke(g, '#a8733f', 1.6, [[20, 7], [23, 1]]);
  },
  pill: (g) => {
    tile(g);
    stroke(g, '#050507', 15, [[12, 28], [28, 12]]);
    stroke(g, '#3a3a46', 15, [[12, 28], [18.5, 21.5]]);
    stroke(g, '#c9cbe0', 2.5, [[9, 25], [24, 9]]);
    for (const [x, y, r] of [[33, 27, 4], [29, 34, 2.5]]) blob(g, '#ffe26a', [[x, y - r], [x + r * 0.3, y - r * 0.3], [x + r, y], [x + r * 0.3, y + r * 0.3], [x, y + r], [x - r * 0.3, y + r * 0.3], [x - r, y], [x - r * 0.3, y - r * 0.3]], 0);
  },
  dust: (g) => { // a mushroom letting go of its spores
    tile(g);
    blob(g, '#f3e2c4', [[16, 17], [24, 17], [25, 30], [15, 30]]);
    blob(g, '#e23b3b', [[4, 18], [7, 10], [14, 5], [26, 5], [33, 10], [36, 18], [28, 20], [12, 20]]);
    for (const [x, y, r] of [[13, 11, 2.6], [23, 9, 2.2], [29, 14, 2]]) oval(g, '#fff6e2', x, y, r, r * 0.85, 0);
    for (const [x, y, r] of [[8, 25, 2], [12, 31, 1.6], [6, 33, 1.4], [30, 25, 2.2], [34, 30, 1.6], [28, 32, 1.8], [20, 35, 1.8], [11, 36, 1.2], [35, 23, 1.2], [32, 36, 1.3]]) oval(g, '#e6c66a', x, y, r, r, 0);
  },
  coconut: (g) => {
    oval(g, '#8a5a34', 20, 21, 15, 14);
    oval(g, '#b57b48', 15, 15, 7, 5, 0);
    for (const [x, y] of [[21, 19], [28, 19], [25, 25]]) oval(g, INK, x, y, 2.4, 2.6, 0);
    stroke(g, '#8a5a34', 1.5, [[18, 8], [16, 4]]);
  },
  jetpack: (g) => {
    tile(g);
    blob(g, '#ffcf33', [[13, 31], [18, 40], [23, 31]], 0); // flame
    blob(g, '#8c949e', [[12, 33], [15, 26], [22, 26], [25, 33]], 2); // nozzle
    blob(g, '#5fae3c', [[17, 9], [6, 3], [12, 11]], 1.5);
    blob(g, '#7cc94a', [[18, 9], [29, 2], [24, 11]], 1.5);
    oval(g, '#7a4a28', 18, 18, 12, 11);
    oval(g, '#a56c3e', 14, 14, 5, 4, 0);
    blob(g, '#fff6e6', [[17, 9], [21, 13], [18, 16], [22, 20], [19, 21], [14, 16], [16, 13]], 1.2); // the crack
    stroke(g, '#d9b06a', 2, [[7, 22], [18, 25], [30, 21]]); // rope
    blob(g, '#74c6ee', [[29, 15], [36, 15], [36, 28], [29, 28]], 2); // bottle of fuel
    blob(g, '#c4ecff', [[31, 17], [33, 17], [33, 26], [31, 26]], 0);
    blob(g, '#d9b06a', [[31, 10], [34, 10], [34, 15], [31, 15]], 1.5);
  },
  smoothie: (g) => {
    tile(g);
    stroke(g, '#ff5a6a', 2.5, [[23, 14], [27, 3], [33, 3]]);
    blob(g, '#ffe26a', [[9, 13], [30, 13], [26, 36], [13, 36]]);
    blob(g, '#fff5c0', [[12, 17], [16, 17], [17, 32], [14, 32]], 0);
    oval(g, '#fff9e2', 19, 13, 11, 4, 2);
    g.translate(-1, 0); g.scale(0.55, 0.55); splitBanana(g); // on the rim
  },
  jelly: (g) => {
    tile(g);
    oval(g, '#7a4a28', 20, 28, 15, 9);
    oval(g, '#fff6e6', 20, 24, 13, 5, 2);
    blob(g, '#dff4f2', [[10, 24], [12, 11], [17, 7], [24, 7], [29, 12], [30, 24]], 2);
    blob(g, '#ffffff', [[14, 20], [15, 13], [18, 10], [18, 20]], 0);
    oval(g, '#ff5a6a', 21, 6, 3.4, 3.4, 1.8);
  },
};
/** The blue plate behind powerups. */
function tile(g: Pen) {
  const sky = g.createLinearGradient(0, 0, 0, 40);
  sky.addColorStop(0, '#5fa4e6');
  sky.addColorStop(1, '#234a9a');
  g.fillStyle = sky;
  g.fillRect(0, 0, 40, 40);
}

const cache = new Map<string, string>();
const image = (name: keyof typeof DRAW, className: string) => {
  if (!cache.has(name)) cache.set(name, paint(40, DRAW[name]).toDataURL());
  return `<img class="icon ${className}" src="${cache.get(name)}" alt="">`;
};
export const itemIcon = (item: ItemName, className = '') => image(item, className);
export const powerIcon = (power: PowerName, className = '') => image(power, className);
