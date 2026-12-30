// Redraws Cinzel on a coarse grid, which gives the menus their chunky lettering: node scripts/pixel-font.mjs
// Every filled square of the grid becomes part of the new letter, so the result is a real font. Cinzel's licence allows this (src/fonts/OFL.txt).
import fs from 'node:fs';
import opentype from 'opentype.js';
import wawoff2 from 'wawoff2';

const GRID = Number(process.argv[2] ?? 11); // squares per em: use the font at a multiple of this size to keep it sharp
const FILL = Number(process.argv[3] ?? 0.42); // how much of a square has to be covered
const UNIT = 100;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?\'":;-+&/()…';

const file = await wawoff2.decompress(fs.readFileSync('node_modules/@fontsource/cinzel/files/cinzel-latin-800-normal.woff2'));
const cinzel = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));

/** The outline as closed loops of points. */
function loops(path) {
  const all = [];
  let loop = [], at = [0, 0];
  for (const c of path.commands) {
    if (c.type === 'M') { if (loop.length) all.push(loop); loop = [[c.x, c.y]]; }
    else if (c.type === 'L') loop.push([c.x, c.y]);
    else if (c.type === 'Q' || c.type === 'C') {
      const p = c.type === 'Q' ? [at, [c.x1, c.y1], [c.x, c.y]] : [at, [c.x1, c.y1], [c.x2, c.y2], [c.x, c.y]];
      for (let i = 1; i <= 8; i++) {
        let q = p;
        while (q.length > 1) q = q.slice(1).map((b, k) => b.map((v, d) => q[k][d] + (v - q[k][d]) * (i / 8)));
        loop.push(q[0]);
      }
    }
    if (c.type !== 'Z') at = [c.x, c.y];
  }
  return loop.length ? [...all, loop] : all;
}
function inside(shape, x, y) {
  let winding = 0;
  for (const loop of shape) loop.forEach(([x1, y1], i) => {
    const [x2, y2] = loop[(i + 1) % loop.length];
    if ((y1 <= y) !== (y2 <= y) && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) winding += y2 > y1 ? 1 : -1;
  });
  return winding !== 0;
}

const glyphs = [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 6 * UNIT, path: new opentype.Path() }),
  new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: 4 * UNIT, path: new opentype.Path() })];
/** Walks around the outside of the filled squares. Overlapping shapes would cancel out, so every edge is used exactly once. */
function outline(cells) {
  const next = new Map(); // corner -> the corners its edges lead to
  const edge = (a, b) => next.set(String(a), [...(next.get(String(a)) ?? []), b]);
  for (const cell of cells) {
    const [x, y] = cell.split(',').map(Number);
    if (!cells.has(`${x},${y - 1}`)) edge([x, y], [x + 1, y]);
    if (!cells.has(`${x + 1},${y}`)) edge([x + 1, y], [x + 1, y + 1]);
    if (!cells.has(`${x},${y + 1}`)) edge([x + 1, y + 1], [x, y + 1]);
    if (!cells.has(`${x - 1},${y}`)) edge([x, y + 1], [x, y]);
  }
  const path = new opentype.Path();
  while (next.size) {
    const start = [...next.keys()][0].split(',').map(Number);
    const loop = [start];
    for (let at = start, way = null; ;) {
      const ways = next.get(String(at));
      // Where two squares only touch at a corner, turn right and stay on the same square.
      const right = way ? ways.findIndex(([x, y]) => x - at[0] === -way[1] && y - at[1] === way[0]) : 0;
      const [to] = ways.splice(Math.max(0, right), 1);
      if (!ways.length) next.delete(String(at));
      way = [to[0] - at[0], to[1] - at[1]];
      at = to;
      if (String(at) === String(start)) break;
      loop.push(at);
    }
    const corners = loop.filter(([x, y], k) => {
      const [[px, py], [nx, ny]] = [loop.at(k - 1), loop[(k + 1) % loop.length]];
      return !((px === x && nx === x) || (py === y && ny === y));
    });
    corners.forEach(([x, y], k) => path[k ? 'lineTo' : 'moveTo'](x * UNIT, -y * UNIT));
    path.close();
  }
  return path;
}
for (const letter of LETTERS) {
  const glyph = cinzel.charToGlyph(letter);
  const shape = loops(glyph.getPath(0, 0, GRID)); // y points down
  const wide = Math.max(2, Math.round((glyph.advanceWidth / cinzel.unitsPerEm) * GRID));
  const on = (x, y) => {
    let hits = 0;
    for (let i = 0; i < 64; i++) hits += inside(shape, x + ((i % 8) + 0.5) / 8, y + (Math.floor(i / 8) + 0.5) / 8);
    return hits / 64 >= FILL;
  };
  const cells = new Set();
  for (let y = -GRID; y < 4; y++) for (let x = -1; x <= wide + 1; x++) if (on(x, y)) cells.add(`${x},${y}`);
  if (process.argv[4]) { console.log(letter); for (let y = -8; y < 2; y++) console.log(Array.from({ length: wide + 2 }, (_, x) => (cells.has(`${x - 1},${y}`) ? '#' : '.')).join('')); }
  const path = outline(cells);
  glyphs.push(new opentype.Glyph({ name: `u${letter.codePointAt(0).toString(16)}`, unicode: letter.codePointAt(0), advanceWidth: wide * UNIT, path }));
}
const font = new opentype.Font({ familyName: 'Enchimp', styleName: 'Regular', unitsPerEm: GRID * UNIT, ascender: (GRID - 2) * UNIT, descender: -2 * UNIT, glyphs });
fs.writeFileSync('src/fonts/enchimp.otf', Buffer.from(font.toArrayBuffer()));
console.log('src/fonts/enchimp.otf', fs.statSync('src/fonts/enchimp.otf').size, 'bytes');
