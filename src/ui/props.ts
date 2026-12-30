import * as THREE from 'three';
import type { ItemName } from '../engine/shop.ts';
import { facet, retro } from './retro.ts';
import { paint, toTexture } from './textures.ts';

// Small models: things lying on the ground, and the coconut jetpack.

const mesh = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: string, at: [number, number, number], glow = false) => {
  const m = new THREE.Mesh(facet(geometry), retro({ color, glow }));
  m.position.set(...at);
  parent.add(m);
  return m;
};

/** A coconut, with the three dark dots that make it one. */
export function buildCoconut(r = 0.19) {
  const nut = new THREE.Group();
  mesh(nut, new THREE.IcosahedronGeometry(r, 1), '#8a5a34', [0, 0, 0]);
  for (let i = 0; i < 3; i++) mesh(nut, new THREE.IcosahedronGeometry(r * 0.21), '#1e120c', [Math.sin(i * 2.1) * r * 0.37, Math.cos(i * 2.1) * r * 0.37, r * 0.9]);
  return nut;
}

const GLOW: Record<ItemName, string> = { twig: '#ffb45a', rock: '#cfd8ff', mushroom: '#ff8a7a', coconut: '#ffe9c0', banana: '#ffe03a' };
/** Something to pick up. The first child hovers and turns, over a ring that catches the eye. */
export function buildItem(kind: ItemName) {
  const g = new THREE.Group();
  const thing = new THREE.Group();
  if (kind === 'coconut') thing.add(buildCoconut(0.2));
  if (kind === 'rock') {
    mesh(thing, new THREE.DodecahedronGeometry(0.2), '#a9a39e', [0, 0, 0]).scale.set(1.15, 0.8, 1);
    mesh(thing, new THREE.DodecahedronGeometry(0.1), '#7f7a78', [0.2, -0.07, 0.1]);
  }
  if (kind === 'twig') {
    for (const [turn, lift] of [[0.35, 0], [-0.5, 0.07]]) {
      const stick = mesh(thing, new THREE.CylinderGeometry(0.03, 0.045, 0.62, 5), '#a8733f', [0, lift, 0]);
      stick.rotation.set(0, turn, Math.PI / 2 - 0.12);
    }
    mesh(thing, new THREE.CylinderGeometry(0.02, 0.028, 0.22, 4), '#8a5a34', [0.1, 0.12, 0]).rotation.z = -0.5;
    mesh(thing, new THREE.IcosahedronGeometry(0.07), '#6fae3c', [0.16, 0.22, 0]).scale.set(1.3, 0.5, 0.8);
  }
  if (kind === 'mushroom') {
    mesh(thing, new THREE.CylinderGeometry(0.07, 0.1, 0.26, 7), '#f0e2c6', [0, -0.04, 0]);
    mesh(thing, new THREE.SphereGeometry(0.23, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#d23f35', [0, 0.07, 0]).scale.y = 0.85;
    for (let i = 0; i < 5; i++) mesh(thing, new THREE.IcosahedronGeometry(0.045), '#fff6e6', [Math.sin(i * 1.26) * 0.15, 0.2, Math.cos(i * 1.26) * 0.15]);
  }
  if (kind === 'banana') {
    // Split open: the fruit stands up out of its peel.
    mesh(thing, new THREE.CylinderGeometry(0.06, 0.072, 0.24, 7), '#fff0b8', [0, 0.12, 0]);
    mesh(thing, new THREE.ConeGeometry(0.06, 0.09, 7), '#fff0b8', [0, 0.285, 0]);
    mesh(thing, new THREE.CylinderGeometry(0.088, 0.035, 0.2, 7), '#ffd62e', [0, -0.05, 0]);
    mesh(thing, new THREE.CylinderGeometry(0.022, 0.03, 0.07, 5), '#5b3c1c', [0, -0.17, 0]);
    for (let i = 0; i < 4; i++) { // four strips of peel, hanging outwards
      const strip = mesh(thing, new THREE.ConeGeometry(0.062, 0.26, 4).rotateX(Math.PI).scale(1, 1, 0.35).translate(0, -0.12, 0), i % 2 ? '#ffd62e' : '#f0b429', [Math.sin(i * 1.57) * 0.075, 0.07, Math.cos(i * 1.57) * 0.075]);
      strip.rotation.set(-0.95, i * 1.57, 0, 'YXZ');
    }
  }
  g.add(thing);
  mesh(g, new THREE.TorusGeometry(0.3, 0.022, 4, 12).rotateX(Math.PI / 2), GLOW[kind], [0, 0.04, 0], true);
  return g;
}

/** A cracked coconut tied up with rope, with a metal nozzle, leaves for fins and a bottle of fuel. */
export function buildJetpack() {
  const g = new THREE.Group();
  mesh(g, new THREE.IcosahedronGeometry(0.24, 1), '#7a4a28', [0, 0, 0]).scale.y = 1.15;
  mesh(g, new THREE.TorusGeometry(0.245, 0.03, 4, 12).rotateX(Math.PI / 2), '#d9b06a', [0, -0.07, 0]);
  mesh(g, new THREE.TorusGeometry(0.27, 0.026, 4, 12), '#d9b06a', [0, 0, 0]);
  for (let i = 0; i < 4; i++) mesh(g, new THREE.BoxGeometry(0.05, 0.1, 0.03), '#fff6e6', [(i % 2) * 0.05 - 0.02, 0.2 - i * 0.07, -0.225]).rotation.z = i % 2 ? 0.7 : -0.7; // the crack
  mesh(g, new THREE.CylinderGeometry(0.09, 0.17, 0.16, 8), '#9aa2ac', [0, -0.33, 0]);
  for (const side of [-1, 1]) mesh(g, new THREE.ConeGeometry(0.1, 0.4, 4), side > 0 ? '#5fae3c' : '#7cc94a', [side * 0.2, 0.3, 0]).rotation.set(0, 0, side * -0.95);
  mesh(g, new THREE.CylinderGeometry(0.07, 0.07, 0.26, 7), '#74c6ee', [0.31, -0.02, 0]);
  mesh(g, new THREE.CylinderGeometry(0.03, 0.03, 0.08, 6), '#d9b06a', [0.31, 0.15, 0]);
  const flame = new THREE.Group();
  flame.position.y = -0.4;
  mesh(flame, new THREE.ConeGeometry(0.15, 0.8, 7).rotateX(Math.PI).translate(0, -0.4, 0), '#ff8a2a', [0, 0, 0], true);
  mesh(flame, new THREE.ConeGeometry(0.08, 0.5, 6).rotateX(Math.PI).translate(0, -0.25, 0), '#fff3b0', [0, 0, 0.09], true);
  g.add(flame);
  return { pack: g, flame };
}

let swirl: THREE.Texture | null = null;
/** A white eye with a dark spiral in it. */
export const spiral = () => (swirl ??= toTexture(paint(32, (g) => {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 32, 32);
  g.beginPath();
  for (let i = 0; i <= 90; i++) { const a = i * 0.17; g.lineTo(16 + Math.cos(a) * a * 0.95, 16 + Math.sin(a) * a * 0.95); }
  g.strokeStyle = '#1d1418'; g.lineWidth = 3; g.stroke();
})));
