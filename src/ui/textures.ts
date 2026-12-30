import * as THREE from 'three';
import { makeRandom } from '../engine/rng.ts';

// Every texture is painted here in code, so there are no image files to download.

export function paint(size: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d', { willReadFrequently: true })!);
  return canvas;
}

export function toTexture(canvas: HTMLCanvasElement): THREE.Texture {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Shrinks an emoji to a few pixels and removes the soft edges, which makes it pixel art. */
function pixelEmoji(emoji: string, size: number): HTMLCanvasElement {
  return paint(size, (g) => {
    const big = paint(96, (b) => {
      b.font = '76px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
      b.textAlign = 'center';
      b.textBaseline = 'middle';
      b.fillText(emoji, 48, 53);
    });
    g.drawImage(big, 0, 0, size, size);
    const image = g.getImageData(0, 0, size, size);
    for (let i = 0; i < image.data.length; i += 4) {
      for (let c = 0; c < 3; c++) image.data[i + c] = Math.round(image.data[i + c] / 36) * 36;
      image.data[i + 3] = image.data[i + 3] > 110 ? 255 : 0;
    }
    g.putImageData(image, 0, 0);
  });
}

const iconCache = new Map<string, string>();
/** An <img> tag with a pixelated icon, for menus. */
export function icon(emoji: string, className = ''): string {
  if (!iconCache.has(emoji)) iconCache.set(emoji, pixelEmoji(emoji, 22).toDataURL());
  return `<img class="icon ${className}" src="${iconCache.get(emoji)}" alt="">`;
}

/** Painted ground: mostly the first color, with a few soft patches of the others. */
export function speckle(colors: string[], size = 32, seed = 1): HTMLCanvasElement {
  const random = makeRandom(seed);
  return paint(size, (g) => {
    g.fillStyle = colors[0];
    g.fillRect(0, 0, size, size);
    g.globalAlpha = 0.45; // soft patches, so it reads as a surface and not as noise
    for (let i = 0; i < size * 0.8; i++) {
      g.fillStyle = colors[Math.floor(random() * colors.length)];
      const wide = 2 + Math.floor(random() * 4) * 2;
      g.fillRect(Math.floor((random() * size) / 2) * 2, Math.floor((random() * size) / 2) * 2, wide, 2);
    }
    g.globalAlpha = 1;
  });
}

/** Bark: deep vertical cracks, with moss gathering on one side. */
export function barkTexture(moss: boolean): THREE.Texture {
  const random = makeRandom(moss ? 31 : 17);
  return toTexture(paint(64, (g) => {
    g.fillStyle = '#5a4433';
    g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 260; i++) {
      g.globalAlpha = 0.5;
      g.fillStyle = ['#3a2a20', '#2c1f19', '#6f553f', '#4a372a'][Math.floor(random() * 4)];
      g.fillRect(Math.floor(random() * 64), Math.floor(random() * 64), 1 + Math.floor(random() * 2), 6 + Math.floor(random() * 16));
    }
    if (moss) for (let i = 0; i < 150; i++) {
      g.globalAlpha = 0.55;
      g.fillStyle = ['#8a7a2c', '#6d6a26', '#a88f38'][Math.floor(random() * 3)];
      g.fillRect(Math.floor((random() + random()) * 16), Math.floor(random() * 64), 2 + Math.floor(random() * 4), 2 + Math.floor(random() * 4));
    }
    g.globalAlpha = 1;
  }));
}

/** Forest floor: dark earth and soft pools of light, with needles, leaves, pebbles, moss and thin roots. All of it faint, so things to pick up stand out. */
export function groundTexture(): THREE.Texture {
  const random = makeRandom(5);
  return toTexture(paint(512, (g) => {
    g.fillStyle = '#5b4634';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 150; i++) {
      const [x, y, r] = [random() * 512, random() * 512, 18 + random() * 60];
      const light = random() < 0.3;
      for (const [dx, dy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
        const patch = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        const c = light ? '150,108,58' : random() < 0.5 ? '44,32,26' : '66,62,34';
        patch.addColorStop(0, `rgba(${c},0.5)`); patch.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = patch;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
    // Everything small is drawn in whole pixels, and what leaves one side comes back in on the other.
    const dot = (x: number, y: number, color: string, alpha: number, w = 1, h = 1) => {
      g.globalAlpha = alpha;
      g.fillStyle = color;
      g.fillRect(Math.floor(((x % 512) + 512) % 512), Math.floor(((y % 512) + 512) % 512), w, h);
    };
    const some = (colors: string[]) => colors[Math.floor(random() * colors.length)];
    for (let i = 0; i < 2600; i++) dot(random() * 512, random() * 512, some(['#6d543c', '#4a382b']), 0.3, 2, 1); // grain of the soil
    for (let i = 0; i < 9; i++) { // thin roots, wandering just under the surface
      let [x, y, way] = [random() * 512, random() * 512, random() * 7];
      for (let k = 0; k < 50 + random() * 60; k++) {
        dot(x, y + 1, '#2f221b', 0.35, 2, 1);
        dot(x, y, '#806347', 0.35, 2, 1);
        way += (random() - 0.5) * 0.5;
        x += Math.cos(way) * 1.5; y += Math.sin(way) * 1.5;
      }
    }
    for (let i = 0; i < 26; i++) { // moss, in loose clumps
      const [x, y] = [random() * 512, random() * 512];
      for (let k = 0; k < 26; k++) dot(x + (random() + random() - 1) * 26, y + (random() + random() - 1) * 20, some(['#5c5a2e', '#4d4a2a', '#6c6834']), 0.45, 2, 2);
    }
    for (let i = 0; i < 1500; i++) { // dry needles, lying every which way
      const [x, y, way, long] = [random() * 512, random() * 512, random() * Math.PI, 3 + random() * 4];
      const color = some(['#8f6d43', '#7c5f42', '#3d2e24', '#9c7a4c']);
      for (let k = 0; k < long; k++) dot(x + Math.cos(way) * k, y + Math.sin(way) * k, color, 0.42);
    }
    for (let i = 0; i < 90; i++) { // fallen leaves: a diamond with a darker half
      const [x, y, r] = [random() * 512, random() * 512, 2 + Math.floor(random() * 2)];
      const [light, dark] = some(['#94683a,#6b4728', '#86502f,#5c3522', '#8a7440,#61502c']).split(',');
      for (let k = -r; k <= r; k++) { const w = r - Math.abs(k); dot(x - w, y + k, light, 0.6, w + 1); dot(x + 1, y + k, dark, 0.6, w); }
    }
    for (let i = 0; i < 110; i++) { // half-buried pebbles, lit from above
      const [x, y, w] = [random() * 512, random() * 512, 2 + Math.floor(random() * 3)];
      dot(x, y + 2, '#2a1f19', 0.5, w + 1, 1);
      dot(x, y, '#75685c', 0.6, w, 2);
      dot(x, y, '#958674', 0.6, w - 1, 1);
    }
    g.globalAlpha = 1;
  }));
}

/** A drooping, ragged fir branch seen from the side, clear around the edges. */
export function branchTexture(): THREE.Texture {
  const random = makeRandom(9);
  return toTexture(paint(64, (g) => {
    g.fillStyle = '#2b2a22';
    for (let x = 0; x < 64; x++) {
      const droop = 12 + (x / 64) ** 1.6 * 16;
      const deep = 3 + (1 - Math.abs(x / 64 - 0.35)) * 16 * random();
      g.fillRect(x, droop, 1, deep);
      if (x % 5 === 0) g.fillRect(x, droop - 3, 3, 4);
    }
  }));
}

/** Wizard cloth: a dark shade of the player's color, covered in gold stars. */
export function starCloth(team: string): THREE.Texture {
  const c = new THREE.Color(team);
  const random = makeRandom(4);
  return toTexture(paint(64, (g) => {
    g.fillStyle = '#' + c.multiplyScalar(0.62).getHexString();
    g.fillRect(0, 0, 64, 64);
    for (const [x, y, r] of [[14, 16, 9], [44, 40, 11], [46, 9, 6], [14, 48, 7], [30, 28, 4], [62, 25, 4], [30, 58, 4]]) {
      const turn = random() * 6;
      g.fillStyle = '#e9bf55';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = turn + (i * Math.PI) / 5;
        g.lineTo(x + Math.sin(a) * (i % 2 ? r * 0.42 : r), y + Math.cos(a) * (i % 2 ? r * 0.42 : r));
      }
      g.fill();
    }
  }));
}
