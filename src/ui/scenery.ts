import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TREES, WORLD } from '../engine/brawl.ts';
import { SHOPS } from '../engine/shop.ts';
import { makeRandom } from '../engine/rng.ts';
import { copyPaint, facet, retro, type RetroMaterial } from './retro.ts';
import { buildGnome } from './gnomes.ts';
import { barkTexture, branchTexture, groundTexture, speckle, toTexture } from './textures.ts';

/** Low evening sun comes over the viewer's right shoulder, so shadows stretch away to the back left. */
export const SHADOW = new THREE.Vector3(-0.72, 0, -0.69);

/** The forest: giant trees, fog, mushroom houses, a graveyard, gnomes and, later, the fire. */
export class Scenery {
  private scene: THREE.Scene;
  private movers: ((time: number) => void)[] = [];
  private trunks: { x: number; z: number; r: number; paint: RetroMaterial[]; seen: number; tall: number }[] = [];
  private flames: { mesh: THREE.Mesh; angle: number; size: number; off: number }[] = [];
  private scorch: THREE.Mesh;
  private still: THREE.Object3D[] = [];
  private turf = toTexture(speckle(['#5b6b32', '#4c5c2c', '#6b7a3a', '#55602f', '#7a7a3c'], 32, 5));
  private bark = [barkTexture(false), barkTexture(true)];
  private shade = retro({ color: '#120b0a', opacity: 0.42, glow: true });
  private guests: { x: number; z: number }[] = [];
  private window = retro({ color: '#ffb52e', glow: true });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const ground = this.add(new THREE.PlaneGeometry(110, 110, 50, 50), retro({ map: groundTexture(), repeat: [9, 9] }), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    for (const t of TREES) this.bigTree(t);
    this.farTrees();
    this.houses();
    this.graveyard();
    this.undergrowth();
    this.gnomes();
    SHOPS.forEach((s, i) => this.hut(s, i));
    this.lights();
    this.bake();
    // The fire starts out of sight and closes in.
    const hot = ['#ffd24a', '#ff8a2a', '#ff5320'].map((color) => retro({ color, glow: true, fog: false }));
    const cone = facet(new THREE.ConeGeometry(0.3, 1, 5).translate(0, 0.5, 0));
    const random = makeRandom(3);
    for (let i = 0; i < 90; i++) {
      const mesh = new THREE.Mesh(cone, hot[i % 3]);
      mesh.visible = false;
      this.scene.add(mesh);
      this.flames.push({ mesh, angle: (i / 90) * Math.PI * 2, size: 0.6 + random() * 0.9, off: random() * 0.7 });
    }
    this.scorch = this.add(new THREE.RingGeometry(1, 14, 48, 1).rotateX(-Math.PI / 2), retro({ color: '#ff4a14', glow: true, opacity: 0.3 }), 0, 0.03, 0);
    this.scorch.visible = false;
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene) {
    const mesh = new THREE.Mesh(facet(geometry), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  private group(x: number, y: number, z: number, turn = 0, size = 1, still = true) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = turn;
    g.scale.setScalar(size);
    this.scene.add(g);
    if (still) this.still.push(g);
    return g;
  }
  /** Joins still objects that share a material, so the graphics card draws hundreds of things in a few steps. */
  private bake() {
    const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const object of this.still) {
      object.updateMatrixWorld(true);
      object.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        byMaterial.set(o.material, [...(byMaterial.get(o.material) ?? []), (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld)]);
      });
      this.scene.remove(object);
    }
    for (const [material, shapes] of byMaterial) this.scene.add(new THREE.Mesh(mergeGeometries(shapes), material));
  }

  /** A long soft shadow on the ground. */
  private shadow(x: number, z: number, wide: number, long: number) {
    const g = this.group(x, 0.012 + (this.still.length % 9) * 0.0012, z, Math.atan2(SHADOW.x, SHADOW.z));
    const shape = new THREE.Shape([new THREE.Vector2(-wide, 0), new THREE.Vector2(wide, 0), new THREE.Vector2(wide * 0.8, long), new THREE.Vector2(-wide * 0.8, long)]);
    this.add(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), this.shade, 0, 0, 0, g).scale.y = -1;
  }

  /** A tree that stands in the clearing. It fades when it would hide someone. */
  private bigTree({ x, z, r }: { x: number; z: number; r: number }) {
    const paint = retro({ map: this.bark[1], repeat: [3, 5] });
    const tree = this.group(x, 0, z, x * 3, 1, false);
    this.add(new THREE.CylinderGeometry(r * 0.8, r, 15, 11, 6), paint, 0, 7.5, 0, tree);
    for (let i = 0; i < 6; i++) { // roots
      const a = (i / 6) * Math.PI * 2 + x;
      const root = this.add(new THREE.ConeGeometry(r * 0.34, r * 2, 5), paint, Math.sin(a) * r * 0.95, 0.12, Math.cos(a) * r * 0.95, tree);
      root.rotation.set(Math.cos(a) * 1.15, 0, -Math.sin(a) * 1.15);
      root.position.y = r * 0.3;
    }
    this.trunks.push({ x, z, r, paint: [paint], seen: 1, tall: 99 });
    this.shadow(x, z, r * 0.95, 9);
  }

  /** Hazy trunks and drooping firs all around, which make the clearing feel deep in the woods. */
  private farTrees() {
    const random = makeRandom(12);
    const trunk = retro({ map: this.bark[0], repeat: [3, 6] });
    const fir = retro({ map: branchTexture() });
    fir.side = THREE.DoubleSide;
    for (let i = 0; i < 74; i++) {
      const angle = random() * Math.PI * 2;
      const far = WORLD + 2.8 + random() * 17;
      const [x, z] = [Math.sin(angle) * far, Math.cos(angle) * far];
      if (z > 9 && Math.abs(x) < 24) continue; // the viewer stands here
      const g = this.group(x, 0, z, random() * 6);
      const thin = i % 2 === 0;
      const r = thin ? 0.16 + random() * 0.14 : 0.5 + random() * 0.7;
      this.add(new THREE.CylinderGeometry(r * 0.75, r * 1.1, 16, 8), trunk, 0, 8, 0, g);
      if (thin) for (let k = 0; k < 15; k++) { // branches get shorter toward the top
        const high = 1.3 + k * 0.62;
        const long = 2.9 - k * 0.14;
        const fan = this.add(new THREE.PlaneGeometry(long, long * 0.55), fir, 0, high, 0, g);
        fan.rotation.y = k * 2.4;
        fan.translateX(long * 0.48);
      }
    }
  }

  /** Little homes in giant toadstools, with a lamp in the window. */
  private houses() {
    const wall = retro({ map: toTexture(speckle(['#a08a72', '#8b7661', '#b39d83'], 16, 4)) });
    const caps = [['#8f2f35', '#7a262d', '#a23c40'], ['#3f4668', '#343a58', '#4d5579']].map((c, i) => retro({ map: toTexture(speckle(c, 16, 3 + i)) }));
    const spot = retro({ color: '#d9cbb8' });
    const dark = retro({ color: '#1a1210' });
    [[-6.5, -13.2, 0.35, 0], [7.6, -12.6, -0.4, 1], [13.8, -1.5, -1.2, 0], [-13.6, 3.6, 1.35, 1], [12.6, 6.6, -1.7, 0]].forEach(([x, z, turn, kind]) => {
      const g = this.group(x, 0, z, turn, 1.5);
      this.add(new THREE.CylinderGeometry(0.62, 0.78, 1.15, 10), wall, 0, 0.57, 0, g);
      this.add(new THREE.SphereGeometry(1.35, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), caps[kind], 0, 1.05, 0, g).scale.y = 0.72;
      this.add(new THREE.CylinderGeometry(1.33, 0.7, 0.14, 12), wall, 0, 1, 0, g);
      for (let i = 0; i < 9; i++) {
        const [a, h] = [i * 2.4, 0.35 + (i % 3) * 0.32];
        this.add(new THREE.IcosahedronGeometry(0.13), spot, Math.sin(a) * Math.cos(h) * 1.3, 1.05 + Math.sin(h) * 0.93, Math.cos(a) * Math.cos(h) * 1.3, g).scale.y = 0.6;
      }
      this.add(new THREE.BoxGeometry(0.42, 0.72, 0.1), dark, 0, 0.36, 0.72, g);
      this.add(new THREE.CylinderGeometry(0.21, 0.21, 0.1, 10).rotateX(Math.PI / 2), dark, 0, 0.72, 0.72, g);
      this.add(new THREE.BoxGeometry(0.2, 0.26, 0.08), this.window, 0.5, 0.68, 0.56, g);
      this.pool(x + Math.sin(turn + 0.5) * 2.4, z + Math.cos(turn + 0.5) * 2.4, 1.4);
    });
  }
  /** Lamplight lying on the ground. */
  private pool(x: number, z: number, r: number) {
    for (const [i, size] of [1.25, 0.95, 0.65, 0.35].entries()) { // discs on discs, for a soft edge
      const glow = this.add(new THREE.CircleGeometry(r * size, 18).rotateX(-Math.PI / 2), retro({ color: '#ff8a1e', glow: true, opacity: 0.1 }), x, 0.02 + i * 0.004, z);
      this.movers.push((t) => { glow.scale.setScalar(1 + Math.sin(t * 7 + x) * 0.03); });
    }
  }

  private graveyard() {
    const iron = retro({ color: '#201b20' });
    const stone = retro({ map: toTexture(speckle(['#6d6769', '#5b5658', '#7d7678'], 16, 8)) });
    for (let i = 0; i <= 5; i++) {
      const x = -4 + i * 2.1;
      const g = this.group(x, 0, -16.5 - Math.sin(i) * 0.3);
      this.add(new THREE.BoxGeometry(0.42, 1.9, 0.42), stone, 0, 0.95, 0, g);
      this.add(new THREE.ConeGeometry(0.4, 0.5, 4), stone, 0, 2.1, 0, g).rotation.y = Math.PI / 4;
      if (i === 5) break;
      for (const y of [0.3, 1.3]) this.add(new THREE.BoxGeometry(2, 0.06, 0.05), iron, 1.05, y, 0, g);
      for (let k = 0; k < 8; k++) {
        this.add(new THREE.BoxGeometry(0.05, 1.4, 0.05), iron, 0.3 + k * 0.22, 0.75, 0, g);
        this.add(new THREE.ConeGeometry(0.06, 0.16, 4), iron, 0.3 + k * 0.22, 1.52, 0, g);
      }
    }
    for (const [x, z, lean] of [[-2.4, -13.8, 0.08], [0.4, -14.6, -0.12], [2.6, -13.6, 0.05], [4.4, -14.9, -0.05]]) {
      const g = this.group(x, 0, z, lean * 3);
      this.add(new THREE.BoxGeometry(0.75, 0.9, 0.18), stone, 0, 0.45, 0, g).rotation.z = lean;
      this.add(new THREE.CylinderGeometry(0.375, 0.375, 0.18, 10).rotateX(Math.PI / 2), stone, -lean * 0.8, 0.9, 0, g);
    }
  }

  private undergrowth() {
    const random = makeRandom(21);
    const blade = [retro({ color: '#5a5a2c' }), retro({ color: '#3f4426' })];
    const cap = ['#a53a34', '#c98a3a', '#8a7bb0'].map((color) => retro({ color }));
    const stalk = retro({ color: '#cbb99a' });
    const rock = retro({ map: toTexture(speckle(['#5f5654', '#4e4746', '#6f6663'], 16, 6)) });
    for (let i = 0; i < 230; i++) {
      const angle = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * 17;
      const [x, z] = [Math.sin(angle) * r, Math.cos(angle) * r];
      if (TREES.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.1)) continue;
      if (Math.abs(x - 4.6) < 1.8 && z > 7.4) continue; // where monkeys pose for close-ups
      const g = this.group(x, 0, z, random() * 6, 0.9 + random() * 0.7);
      const wild = r > WORLD + 0.5; // inside the clearing, every mushroom and rock is one you can pick up
      if (wild && i % 5 === 0) for (let k = 0; k < 3; k++) { // toadstools
        const h = 0.1 + random() * 0.12;
        this.add(new THREE.CylinderGeometry(0.02, 0.03, h, 5), stalk, k * 0.12, h / 2, (k % 2) * 0.1, g);
        this.add(new THREE.ConeGeometry(0.085, 0.08, 7), cap[i % 3], k * 0.12, h + 0.03, (k % 2) * 0.1, g);
      } else if (wild && i % 11 === 0) {
        this.add(new THREE.DodecahedronGeometry(0.16 + random() * 0.14), rock, 0, 0.06, 0, g);
      } else for (let k = 0; k < 4; k++) {
        const h = 0.14 + random() * 0.2;
        this.add(new THREE.ConeGeometry(0.03, h, 3), blade[k % 2], (k - 1.5) * 0.07, h / 2, (k % 2) * 0.05, g).rotation.z = (1.5 - k) * 0.25;
      }
    }
  }

  /** The locals have come to watch. */
  private gnomes() {
    for (let i = 0; i < 13; i++) {
      const a = 1.15 + (i / 12) * (Math.PI * 2 - 2.3); // not in front of the viewer
      const far = WORLD + 0.9 + (i % 3) * 0.5;
      const [x, z] = [Math.sin(a) * far, Math.cos(a) * far];
      const g = this.group(x, 0, z, a + Math.PI, 0.82, false);
      const { head } = buildGnome(g, i);
      this.movers.push((t) => {
        g.position.y = Math.max(0, Math.sin(t * 5 + i * 1.7)) * (Math.sin(t * 0.6 + i) > 0.55 ? 0.22 : 0); // now and then one gets excited
        this.follow(head, x, z, a + Math.PI);
      });
    }
  }

  /** A gnome's home: a grassy mound with a round door standing open, and a gnome in the shadows who watches you. */
  private hut({ x, z, r }: { x: number; z: number; r: number }, i: number) {
    const g = this.group(x, 0, z, Math.atan2(-x, z > 0 ? 3.5 : -z), 1, false);
    const part = (geometry: THREE.BufferGeometry, color: string, at: [number, number, number], glow = false) => this.add(geometry, retro({ color, glow }), ...at, g);
    const ball = (size: number) => new THREE.IcosahedronGeometry(size);
    const grass = retro({ map: this.turf, repeat: [5, 3] });
    // The hill, and a brow of turf hanging over the front.
    const hill = new THREE.SphereGeometry(1.5, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.06, 1.16, 1).translate(0, 0, -0.5);
    const spots = hill.attributes.position;
    for (let k = 0; k < spots.count; k++) spots.setZ(k, Math.min(spots.getZ(k), 0.5)); // sliced flat, or it would bulge out of the doorway
    this.add(hill, grass, 0, 0, 0, g);
    this.add(new THREE.TorusGeometry(1, 0.13, 5, 16, Math.PI).scale(1.4, 1.14, 1.5), grass, 0, 0.35, 0.56, g);
    for (let k = 0; k < 11; k++) { // tufts along the brow and over the hill
      const turn = (k / 10) * Math.PI;
      part(new THREE.ConeGeometry(0.05, 0.24 + (k * 5 % 4) * 0.05, 3), k % 2 ? '#5f7434' : '#75853c', [Math.cos(turn) * 1.4, 0.45 + Math.sin(turn) * 1.2, 0.5 - (k % 3) * 0.12]).rotation.z = -Math.cos(turn) * 0.7;
    }
    for (const [mx, my, mz, size] of [[-0.75, 1.42, -0.3, 1], [-0.95, 1.2, -0.1, 0.65], [0.2, 1.72, -0.5, 0.8]]) { // toadstools on the roof
      part(new THREE.CylinderGeometry(0.03 * size, 0.045 * size, 0.2 * size, 5), '#e6d8bd', [mx, my + 0.1 * size, mz]);
      part(new THREE.ConeGeometry(0.13 * size, 0.13 * size, 7), '#a8332c', [mx, my + 0.24 * size, mz]);
    }
    // The front: old stones around a round doorway.
    part(new THREE.CylinderGeometry(1, 1, 0.24, 18).rotateX(Math.PI / 2).scale(1.38, 1.12, 1), '#8a7c6a', [0, 0.35, 0.55]);
    for (let k = 0; k < 9; k++) { const turn = (k / 8) * Math.PI; part(new THREE.BoxGeometry(0.24, 0.17, 0.1), k % 2 ? '#a19480' : '#75695a', [Math.cos(turn) * 0.83, 0.66 + Math.sin(turn) * 0.76, 0.69]).rotation.z = turn + Math.PI / 2; }
    part(new THREE.TorusGeometry(0.64, 0.075, 5, 18), '#4e3322', [0, 0.66, 0.7]);
    part(new THREE.CircleGeometry(0.62, 18), '#0c0809', [0, 0.66, 0.685]);
    // The door, swung open.
    const door = new THREE.Group();
    door.position.set(-0.64, 0.66, 0.74);
    door.rotation.y = -2.5;
    g.add(door);
    const paintwork = ['#3f6b35', '#a8782a', '#7a2f2a', '#2f5a6b'][i];
    this.add(new THREE.CylinderGeometry(0.6, 0.6, 0.07, 18).rotateX(Math.PI / 2), retro({ color: paintwork }), 0.62, 0, 0, door);
    for (const side of [-1, 1]) {
      for (const k of [-1, 0, 1]) this.add(new THREE.BoxGeometry(0.022, 1.1 - Math.abs(k) * 0.16, 0.012), retro({ color: '#241812' }), 0.62 + k * 0.24, 0, side * 0.038, door); // planks
      this.add(ball(0.055), retro({ color: '#e0b04a' }), 0.62, 0, side * 0.07, door); // the knob belongs in the middle
    }
    // Round windows, with firelight behind them.
    const panes = [-1, 1].map((side) => {
      part(new THREE.TorusGeometry(0.18, 0.04, 4, 12), '#4e3322', [side * 1.05, 0.66, 0.69]);
      const pane = part(new THREE.CircleGeometry(0.17, 12), '#ffb347', [side * 1.05, 0.66, 0.685], true);
      part(new THREE.BoxGeometry(0.025, 0.34, 0.02), '#4e3322', [side * 1.05, 0.66, 0.7]);
      part(new THREE.BoxGeometry(0.34, 0.025, 0.02), '#4e3322', [side * 1.05, 0.66, 0.7]);
      return pane;
    });
    // A crooked chimney.
    part(new THREE.CylinderGeometry(0.13, 0.18, 0.75, 6), '#75695a', [0.72, 1.62, -0.65]).rotation.z = -0.14;
    part(new THREE.CylinderGeometry(0.19, 0.17, 0.1, 6), '#574c42', [0.77, 2, -0.65]).rotation.z = -0.14;
    // The garden: stepping stones, a lantern on a post, and a skull, because these are not nice gnomes.
    for (const [k, sx] of [0.05, -0.08, 0.1].entries()) part(new THREE.CylinderGeometry(0.2 - k * 0.02, 0.22, 0.05, 7), '#8a7c6a', [sx, 0.025, 1.02 + k * 0.4]);
    part(new THREE.CylinderGeometry(0.03, 0.045, 1, 5), '#4e3322', [0.86, 0.5, 0.98]).rotation.z = -0.06;
    part(new THREE.BoxGeometry(0.2, 0.03, 0.03), '#4e3322', [0.82, 0.98, 0.98]);
    const lantern = part(ball(0.09), '#ffc94a', [0.73, 0.86, 0.98], true);
    const skull = new THREE.Group();
    skull.position.set(1.12, 0, 0.92); skull.rotation.y = -0.3; g.add(skull);
    const bone = retro({ color: '#d8cfb8' });
    const hollow = retro({ color: '#0d080c' });
    this.add(new THREE.SphereGeometry(0.14, 8, 6), bone, 0, 0.13, 0, skull);
    this.add(new THREE.BoxGeometry(0.14, 0.09, 0.12), bone, 0, 0.03, 0.06, skull);
    for (const side of [-1, 1]) this.add(ball(0.042), hollow, side * 0.055, 0.13, 0.12, skull);

    const keeper = new THREE.Group();
    keeper.position.set(0.05, 0.08, 0.82);
    keeper.scale.setScalar(0.86);
    g.add(keeper);
    const { head } = buildGnome(keeper, i);
    // It stands in its own shadow.
    keeper.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = copyPaint(o.material as RetroMaterial); ((o.material as RetroMaterial).uniforms.color.value as THREE.Color).multiplyScalar(0.55); } });
    // Firelight on the path, and smoke. These are not part of the hut, because they are see-through already.
    const ahead = (d: number): [number, number] => [x + Math.sin(g.rotation.y) * d, z + Math.cos(g.rotation.y) * d];
    const pool = [1.9, 1.2].map((size, k) => { const [px, pz] = ahead(1.1); return this.add(new THREE.CircleGeometry(size, 16).rotateX(-Math.PI / 2), retro({ color: '#ffa640', glow: true, opacity: 0.1 }), px, 0.04 + k * 0.012, pz); });
    const flue = new THREE.Vector3(0.79, 2.1, -0.65).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y);
    const smoke = [0, 1, 2, 3].map(() => { const m = retro({ color: '#8f8480', opacity: 0.4 }); return { m, puff: this.add(ball(0.16), m, 0, 0, 0) }; });
    this.movers.push((t) => {
      keeper.position.y = 0.08 + Math.sin(t * 1.1 + i) * 0.02;
      const near = this.follow(head, x, z, g.rotation.y) < 3.2; // always watching
      head.rotation.z = near ? Math.sin(t * 2.2) * 0.3 : 0.12;
      const flicker = 1 + Math.sin(t * 9 + i) * 0.03 + Math.sin(t * 23 + i * 2) * 0.03;
      for (const p of panes) p.scale.setScalar(flicker);
      lantern.scale.setScalar(flicker * 1.05);
      for (const p of pool) p.scale.setScalar(flicker);
      smoke.forEach(({ m, puff }, k) => {
        const age = (t * 0.22 + k / 4 + i * 0.1) % 1;
        puff.position.set(x + flue.x + Math.sin(age * 5 + i) * 0.16 + age * 0.35, flue.y + age * 1.7, z + flue.z);
        puff.scale.setScalar(0.5 + age * 1.5);
        m.uniforms.opacity.value = 0.45 * (1 - age);
      });
    });
    // Everything needs a material of its own, so that one hut can fade without the others.
    const paint: RetroMaterial[] = [];
    g.traverse((o) => { if (o instanceof THREE.Mesh) { const own = copyPaint(o.material as RetroMaterial); o.material = own; paint.push(own); } });
    this.trunks.push({ x, z, r: r + 0.4, paint, seen: 1, tall: 2.6 });
    this.shadow(x, z, 1.5, 2.2);
  }

  /** Fireflies, drifting mist and flickering windows. */
  private lights() {
    const glow = retro({ color: '#ffd873', glow: true });
    for (let i = 0; i < 26; i++) {
      const fly = this.add(new THREE.IcosahedronGeometry(0.035), glow, 0, 0, 0);
      const [x, z] = [Math.sin(i * 2.4) * (3 + (i % 9)), Math.cos(i * 2.4) * (3 + (i % 9))];
      this.movers.push((t) => {
        fly.position.set(x + Math.sin(t * 0.4 + i) * 1.2, 0.9 + Math.sin(t * 0.9 + i * 2) * 0.5, z + Math.cos(t * 0.33 + i) * 1.2);
        fly.visible = Math.sin(t * 1.7 + i * 1.3) > -0.2;
      });
    }
    const mist = retro({ color: '#8a7672', glow: true, opacity: 0.1 });
    for (let i = 0; i < 7; i++) {
      const m = this.add(new THREE.CircleGeometry(4.5 + (i % 3), 16).rotateX(-Math.PI / 2), mist, 0, 0.35 + i * 0.05, 0);
      this.movers.push((t) => { m.position.x = Math.sin(t * 0.06 + i * 1.9) * 12; m.position.z = Math.cos(t * 0.045 + i * 2.3) * 9 - 2; });
    }
    this.movers.push((t) => { this.window.uniforms.color.value.set('#ffb52e').multiplyScalar(0.9 + Math.sin(t * 9) * 0.05 + Math.sin(t * 23) * 0.05); });
  }

  /** Makes trees see-through when they stand between the camera and someone worth seeing. */
  fade(camera: THREE.Vector3, watch: { x: number; z: number }[], dt: number) {
    for (const t of this.trunks) {
      const hides = watch.some((p) => {
        if (t.z < p.z - t.r * 0.5 || t.z > camera.z || p.z < t.z - t.tall) return false;
        const k = (camera.z - t.z) / (camera.z - p.z || 1); // how far along the line of sight the tree is
        return Math.abs(camera.x + (p.x - camera.x) * k - t.x) < t.r + 0.55 * k;
      });
      t.seen += ((hides ? (t.tall < 9 ? 0.4 : 0.22) : 1) - t.seen) * Math.min(1, dt * 9);
      const solid = t.seen > 0.97;
      for (const p of t.paint) {
        p.transparent = !solid;
        p.depthWrite = solid || t.tall < 9; // a hut is many small parts, which should not show through each other
        p.uniforms.opacity.value = solid ? 1 : t.seen;
      }
    }
  }

  /** Shows how far in the fire has come. */
  burn(radius: number) {
    const lit = radius < WORLD + 1;
    this.scorch.visible = lit;
    this.scorch.scale.set(radius, 1, radius);
    const time = performance.now() / 1000;
    const crowd = Math.max(0.5, Math.min(1, radius / 6)); // smaller flames when they are close together
    this.flames.forEach(({ mesh, angle, size, off }, i) => {
      mesh.visible = lit;
      if (!lit) return;
      const r = radius + off;
      mesh.position.set(Math.sin(angle) * r, 0, Math.cos(angle) * r);
      const w = size * crowd;
      mesh.scale.set(w, w * (1 + Math.sin(time * 11 + i * 2.1) * 0.3), w);
      mesh.rotation.y = time * 3 + i;
    });
  }

  /** Tells the gnomes who there is to look at. */
  stare(guests: { x: number; z: number }[]) { this.guests = guests; }

  /** Turns a gnome's head towards whoever is closest, as far as its neck allows. Answers how far away they are. */
  private follow(head: THREE.Object3D, x: number, z: number, facing: number) {
    let [turn, least] = [0, Infinity];
    for (const g of this.guests) {
      const far = Math.hypot(g.x - x, g.z - z);
      if (far < least) { least = far; turn = Math.atan2(g.x - x, g.z - z) - facing; }
    }
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    head.rotation.y += (Math.max(-1.4, Math.min(1.4, turn)) - head.rotation.y) * 0.08;
    return least;
  }

  update(time: number) { for (const move of this.movers) move(time); }
}
