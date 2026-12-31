import * as THREE from 'three';
import type { Species } from '../engine/builds.ts';
import { copyPaint, retro } from './retro.ts';
import { starCloth } from './textures.ts';
import { BODIES, hipOf, sculptBody, sculptHand, sculptHead, type Body, type Joints } from './bodies.ts';
import { HALF, brushwork, faceOf, type Look as Face } from './faces.ts';
import { buildJetpack, spiral } from './props.ts';

type V3 = [number, number, number];

import type { Hat, Look } from '../engine/looks.ts';
export { HATS, type Hat, type Look } from '../engine/looks.ts';
export type Mood = 'calm' | 'hurt' | 'happy';

/** Each player's hat, cape and ring color. */
export const TEAM = ['#ff4d4d', '#3f8cff', '#ffcf33', '#c266ff'];

// Smooth shading makes these simple shapes read as muscle and fur.
const BALL = new THREE.SphereGeometry(1, 10, 8);
const LIMB = new THREE.CylinderGeometry(0.82, 1, 1, 8, 1).translate(0, 0.5, 0); // stands on its joint, one unit long
const BOX = new THREE.BoxGeometry(1, 1, 1);
const SHARED = new Set<THREE.BufferGeometry>([BALL, LIMB, BOX]);

function put(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, at: V3, scale: V3 = [1, 1, 1], turn: V3 = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...at);
  mesh.scale.set(...scale);
  mesh.rotation.set(...turn);
  parent.add(mesh);
  return mesh;
}

/** Hats sit on top of a head whose radius is about 0.2. */
function addHat(head: THREE.Object3D, hat: Hat, cloth: THREE.Material) {
  const gold = retro({ color: '#ffdf6b', glow: true });
  const g = new THREE.Group();
  g.position.set(0, 0.13, -0.03);
  g.rotation.x = -0.16;
  head.add(g);
  const star = (at: V3, size: number) => { for (const turn of [0, Math.PI / 4]) put(g, BOX, gold, at, [size, size, 0.02], [0, 0, turn]); };
  if (hat === 'helmet') {
    put(head, BALL, retro({ color: '#bfeaff', opacity: 0.28, glow: true }), [0, 0.02, 0.04], [0.34, 0.33, 0.35]);
    put(head, new THREE.TorusGeometry(0.25, 0.045, 5, 12), cloth, [0, -0.2, 0.02], [1, 1, 1], [Math.PI / 2, 0, 0]);
    put(head, LIMB, retro({ color: '#d5dcf5' }), [0, 0.33, 0.02], [0.014, 0.17, 0.014]);
    put(head, BALL, gold, [0, 0.52, 0.02], [0.045, 0.045, 0.045]);
    return;
  }
  if (hat === 'hood') {
    put(g, new THREE.SphereGeometry(0.27, 10, 7, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5), cloth, [0, -0.09, 0], [1, 1.12, 1.1]);
    put(g, new THREE.ConeGeometry(0.12, 0.3, 7), cloth, [0, 0.17, -0.14], [1, 1, 1], [-0.95, 0, 0]);
    star([0, 0.16, 0.2], 0.075);
    return;
  }
  const brim = hat === 'wide' ? 0.44 : 0.32;
  put(g, new THREE.CylinderGeometry(brim * 0.94, brim, 0.03, 12), cloth, [0, 0, 0]);
  put(g, new THREE.CylinderGeometry(0.205, 0.215, 0.06, 10), gold, [0, 0.04, 0]);
  if (hat === 'crooked') {
    put(g, new THREE.CylinderGeometry(0.13, 0.2, 0.2, 9), cloth, [0, 0.12, 0]);
    put(g, new THREE.CylinderGeometry(0.075, 0.13, 0.18, 8), cloth, [0.04, 0.29, 0], [1, 1, 1], [0, 0, -0.45]);
    put(g, new THREE.ConeGeometry(0.078, 0.24, 8), cloth, [0.17, 0.4, 0], [1, 1, 1], [0, 0, -1.25]);
    star([0.29, 0.44, 0], 0.07);
  } else {
    const tall = hat === 'wide' ? 0.32 : 0.52;
    put(g, new THREE.ConeGeometry(0.2, tall, 10), cloth, [0, tall / 2 + 0.02, 0]);
    star([0, tall * 0.42, 0.135], 0.08);
    star([0, tall + 0.04, 0], 0.07);
  }
}

/** How much bigger a monkey gets after a burger. */
export const BIG = 1.35;
/** And how small one feels when it is mogged. */
export const SMALL = 0.82;
/** Winners do the griddy. */
type Act = 'hop' | 'griddy';
const DOWN = new THREE.Vector3(0, -1, 0);
const FLAT = new THREE.Vector3(0, -0.35, 0.94).normalize(); // a hand resting on the ground
/** Bones that have no shape of their own. They point down, and are stretched to length. */
interface Arm { side: number; upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; at: THREE.Vector3 }

/** Sculpting takes a moment, so every kind of monkey is only sculpted once. */
const clay = new Map<string, THREE.BufferGeometry>();
function sculpted(key: string, make: () => THREE.BufferGeometry) {
  let g = clay.get(key);
  if (!g) { clay.set(key, (g = make())); SHARED.add(g); }
  return g;
}

/** A hunched, long-armed wizard monkey. Its hands are told where to go and the arms bend to follow. */
export class MonkeyModel {
  readonly root = new THREE.Group();      // where it stands
  private goo = new THREE.Group();        // leans and stretches everything when it is made of jelly
  private rig = new THREE.Group();        // squash, shake and spin happen here
  private trunk = new THREE.Group();      // everything above the hips; leans
  private head = new THREE.Group();
  private face: THREE.Mesh;               // the head, with its face painted on
  private arms: Arm[] = [];
  private legs: THREE.Group[] = [];
  private shins: THREE.Object3D[] = [];
  private skeleton: THREE.Skeleton;
  private cape: THREE.Mesh;
  private tail: THREE.Group | null = null;
  private body: Body;
  private cloth: THREE.Texture;
  private species: Species;
  private live: Pose | null = null;
  private mooded: Mood = 'calm';
  private act: { name: Act; start: number; ms: number } | null = null;
  private phase = Math.random() * 6;
  private facing = 0;
  private shining = false;
  private bulk = 1;                       // grows after a burger
  private gelled = false;
  private pack = buildJetpack();
  private daze: THREE.Mesh[] = [];        // spiral eyes
  private stars = new THREE.Group();      // going round its head
  private bend = new THREE.Vector2();     // how far the jelly leans right now, and how fast that changes
  private bending = new THREE.Vector2();
  private before = 0;
  private elbows: V3 = [0.5, 0.1, -0.9];  // which way they point: outward, up, forward
  private knees: number[] | null = null;  // how far each one bends, if a dance decides that
  private spot = new THREE.Vector3();     // where it was put for a close-up
  /** How far a dance may go to either side. */
  room = 0;

  constructor(look: Look, team: string) {
    const b = (this.body = BODIES[look.species]);
    this.species = look.species;
    const cloth = retro({ map: (this.cloth = starCloth(team)) });
    cloth.side = THREE.DoubleSide;
    const plain = retro({ color: team });
    const s = b.size;
    this.goo.matrixAutoUpdate = false;
    this.root.add(this.goo);
    this.goo.add(this.rig);

    // Hips stay put; the trunk pivots on them.
    const hip = hipOf(b);
    const up = b.tall - hip;
    this.trunk.position.set(0, hip, 0);
    this.rig.add(this.trunk);
    // A cape down the back, and a plain collar.
    const drop = b.tall * 0.66;
    this.cape = put(this.trunk, new THREE.CylinderGeometry(b.shoulders * 0.62, b.shoulders * 1.25, drop, 10, 3, true, 1.35, Math.PI * 2 - 2.7).scale(1, 1, 0.85).translate(0, -drop / 2, 0), cloth, [0, up * 1.12, -0.04 * s]);
    put(this.trunk, new THREE.TorusGeometry(0.115 * s, 0.036 * s, 6, 12), plain, [0, up * 1.1, 0.012], [1, 1, 1], [Math.PI / 2 + 0.15, 0, 0]);
    put(this.trunk, BALL, retro({ color: '#ffdf6b', glow: true }), [0, up * 1.05, 0.14 * s], [0.036, 0.036, 0.022]);

    this.head.position.set(0, up * 1.1 + 0.2 * s, 0.035 * s);
    this.head.scale.setScalar(s);
    this.trunk.add(this.head);
    const H = this.head;
    this.face = put(H, sculpted(look.species, () => sculptHead(look.species, HALF, false)), retro({ map: faceOf(look.species, 'calm') }), [0, 0, 0]);
    // Get the rest of its faces ready now, so that the game does not stutter the first time they are needed.
    sculpted(look.species + ' chad', () => sculptHead(look.species, HALF, true));
    for (const f of ['blink', 'hurt', 'happy', 'mog'] as const) faceOf(look.species, f);
    for (const side of [-1, 1]) this.daze.push(put(H, new THREE.CircleGeometry(0.08, 10), retro({ map: spiral(), glow: true }), [side * 0.075, 0.05, 0.225], [1, 1, 1], [-0.15, 0, 0]));
    addHat(H, look.hat, cloth);
    for (let i = 0; i < 4; i++) for (const turn of [0, Math.PI / 4]) put(this.stars, BOX, retro({ color: '#ffdf6b', glow: true }), [Math.sin(i * 1.57) * 0.42, 0.3, Math.cos(i * 1.57) * 0.42], [0.09, 0.09, 0.03], [0, i * 1.57, turn]);
    H.add(this.stars);
    this.pack.pack.position.set(0, up * 0.75, -0.3 * s - 0.14);
    this.trunk.add(this.pack.pack);

    // The skeleton, first in the pose it is sculpted in: arms hanging a little away from the body.
    const [bone, far] = [() => { const o = new THREE.Object3D(); this.rig.add(o); return o; }, (b.arm[0] + b.arm[1]) * 0.985];
    for (const side of [-1, 1]) {
      this.arms.push({ side, upper: bone(), fore: bone(), hand: bone(), at: new THREE.Vector3() });
      const leg = new THREE.Group();
      leg.position.set(side * 0.09 * s, hip - 0.03, -0.01);
      const shin = new THREE.Object3D();
      shin.position.set(side * 0.025 * s, hip * 0.5 - hip + 0.03, 0.022);
      leg.add(shin);
      this.shins.push(shin);
      this.legs.push(leg);
      this.rig.add(leg);
    }
    const top = hip + up * 0.92;
    this.reach([-1, 1].map((side) => [side * (b.shoulders + Math.sin(0.5) * far), top - Math.cos(0.5) * far, 0.02]), [1, 1], 1);
    this.root.updateMatrixWorld(true);
    const joints: Joints[] = this.arms.map((a) => ({ shoulder: a.upper.position.clone(), elbow: a.fore.position.clone(), hand: a.hand.position.clone() }));
    const hips = new THREE.Object3D();
    this.rig.add(hips);
    const bones = [hips, this.trunk, ...this.arms.flatMap((a, i) => [a.upper, a.fore, a.hand, this.legs[i], this.shins[i]])];
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(bones as THREE.Bone[]);
    const hide = new THREE.SkinnedMesh(sculpted(look.species + ' body', () => sculptBody(b, joints)), retro({ map: brushwork() }));
    hide.frustumCulled = false; // it does not stay where it was sculpted
    this.rig.add(hide);
    hide.bind(this.skeleton, new THREE.Matrix4());
    const paw = retro({ map: brushwork('#' + new THREE.Color(b.paw).multiplyScalar(1.3).getHexString()) });
    for (const arm of this.arms) put(arm.hand, sculpted(look.species + ' hand', () => sculptHand(b)), paw, [0, 0, 0], [arm.side, 1, 1]);

    if (look.species === 'capuchin') {
      this.tail = new THREE.Group();
      this.tail.position.set(0, hip, -0.08);
      const curl = new THREE.CatmullRomCurve3([[0, 0, 0.02], [0, -0.08, -0.12], [0, -0.05, -0.27], [0, 0.12, -0.34], [0, 0.27, -0.27], [0, 0.27, -0.17]].map((p) => new THREE.Vector3(...p)));
      put(this.tail, new THREE.TubeGeometry(curl, 14, 0.024, 6), retro({ color: b.dark }), [0, 0, 0]);
      this.rig.add(this.tail);
    }
  }

  /** Frees graphics memory, except for the shapes every monkey shares. */
  discard() {
    this.root.removeFromParent();
    this.cloth.dispose();
    this.skeleton.dispose();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!SHARED.has(o.geometry)) o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }

  place(at: THREE.Vector3) {
    this.shine(false);
    this.act = null;
    this.live = null;
    this.facing = 0;
    this.root.position.copy(this.spot.copy(at));
    this.bulk = 1;
    this.rig.rotation.set(0, 0, 0);
  }
  /** Follows a fighter in the brawl. Call this every frame. */
  drive(pose: Pose) {
    this.live = pose;
    this.facing = pose.dazed ? Math.sin(performance.now() / 500) * 0.6 : pose.facing; // dizzy ones stagger round to show you their eyes
    this.root.position.set(pose.x, pose.y, pose.z);
    if (pose.kind !== 'ghost') this.mood(pose.kind === 'stun' || pose.kind === 'slip' ? 'hurt' : 'calm');
  }
  start(name: Act, ms = 1) { this.act = { name, start: performance.now(), ms }; }
  mood(mood: Mood) { this.mooded = mood; }

  /** Lights up brightly, to show that nothing can hit it right now. */
  shine(on: boolean) {
    if (on === this.shining) return;
    this.shining = on;
    const all = new Set<THREE.Material>();
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) all.add(o.material as THREE.Material); });
    // Materials belong to one monkey each; only their textures are shared.
    for (const m of all) ((m as THREE.ShaderMaterial).uniforms.color.value as THREE.Color).multiplyScalar(on ? 2.4 : 1 / 2.4);
  }
  /** Hard to see: only for whoever is invisible themselves, since nobody else sees them at all. */
  veil(on: boolean) {
    if (on === this.veiled) return;
    this.veiled = on;
    const all = new Set<THREE.ShaderMaterial>();
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) all.add(o.material as THREE.ShaderMaterial); });
    for (const m of all) {
      if (on) m.userData.solid = [m.uniforms.opacity.value, m.transparent];
      [m.uniforms.opacity.value, m.transparent] = on ? [m.uniforms.opacity.value * 0.38, true] : m.userData.solid;
    }
  }
  private veiled = false;
  /** Turns to coconut jelly: pale, glossy and a bit see-through. */
  private gel(on: boolean) {
    if (on === this.gelled) return;
    this.veil(false);
    this.shine(false); // both change the colors, so they must be undone in order
    this.gelled = on;
    const all = new Set<THREE.Material>();
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) all.add(o.material as THREE.Material); });
    for (const m of all as Set<THREE.ShaderMaterial>) {
      if (on) m.userData.was = [m.uniforms.opacity.value, m.uniforms.glow.value, m.transparent, m.uniforms.color.value.clone()];
      if (on) m.uniforms.color.value.lerp(new THREE.Color('#dffcf6'), 0.55).multiplyScalar(1.45); else m.uniforms.color.value.copy(m.userData.was[3]);
      [m.uniforms.opacity.value, m.uniforms.glow.value, m.transparent] = on ? [m.uniforms.opacity.value * 0.62, 0.8, true] : m.userData.was;
    }
  }
  /** Something hit the jelly. (dx, dz) is the way it was pushed. */
  wobble(dx: number, dz: number, power: number) { this.bending.x += dx * power; this.bending.y += dz * power; }
  /** Turns see-through, for good. */
  haunt() {
    this.veil(false);
    this.gel(false);
    this.shine(false);
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = copyPaint(o.material as THREE.ShaderMaterial);
      m.transparent = true;
      m.uniforms.opacity.value = 0.4;
      m.uniforms.glow.value = 0.7;
      o.material = m;
    });
  }

  update(now: number) {
    const time = now / 1000 + this.phase;
    const { rig, trunk, legs, head, body, live } = this;
    const dt = Math.min(0.04, (now - this.before) / 1000);
    this.before = now;
    const breath = Math.sin(time * 2.6);
    rig.position.set(0, 0, 0);
    rig.scale.setScalar(1);
    rig.rotation.order = 'XYZ';
    let turn = this.facing - rig.rotation.y;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    rig.rotation.set(0, rig.rotation.y + turn * 0.35, 0);
    trunk.rotation.set(body.hunch + breath * 0.02, 0, 0);
    // A burger makes everything bigger, and the belly most of all.
    this.bulk += ((live?.big ? BIG : live?.mogged ? SMALL : 1) - this.bulk) * Math.min(1, dt * 7);
    this.root.scale.setScalar(this.bulk);
    const belly = 1 + Math.max(0, this.bulk - 1) * 0.6;
    trunk.scale.set(belly + breath * 0.012, 1, belly + breath * 0.02);
    head.rotation.set(-body.hunch * 0.9, Math.sin(time * 0.7) * 0.12, Math.sin(time * 1.3) * 0.04);
    legs.forEach((l) => l.rotation.set(0, 0, 0));
    this.cape.rotation.x = 0.16 - body.hunch * 0.15 + Math.sin(time * 1.9) * 0.04;
    if (this.tail) this.tail.rotation.z = Math.sin(time * 2.4) * 0.25;

    // Standing: arms hanging down, a bit away from the body. A gibbon holds its arms up instead, as real ones do.
    const length = body.arm[0] + body.arm[1];
    const wide = body.shoulders + 0.15;
    const hands: V3[] = this.species === 'gibbon'
      ? [-1, 1].map((side) => [side * (wide + 0.42), 1.3 + Math.sin(time * 2 + side) * 0.05, 0.12])
      : [-1, 1].map((side) => [side * (wide + breath * 0.006), Math.max(0.25, body.tall * 0.95 - length * 0.93), 0.06 + body.hunch * 0.36]);
    let big = [1, 1];
    let grip = 18; // how quickly the hands follow
    if (this.live) ({ big, grip } = this.pose(this.live, time, hands, length));

    // Powerups.
    const dazed = !!live?.dazed;
    this.daze.forEach((d, i) => { d.visible = dazed; d.rotation.z = time * (i ? 7 : -7); });
    this.stars.visible = dazed;
    this.stars.rotation.y = time * 4;
    this.pack.pack.visible = !!live?.jet;
    this.pack.flame.scale.set(1, (live?.jet === 'aim' ? 0.5 : 1.3) + Math.sin(time * 60) * 0.25, 1);
    this.gel(!!live?.jelly);
    // The jelly is a spring: it leans away from a hit, gets longer that way, and wobbles back.
    const { bend, bending } = this;
    bending.addScaledVector(bend, -150 * dt).multiplyScalar(1 - 4 * dt);
    bend.addScaledVector(bending, dt).clampLength(0, 1.9);
    if (!live?.jelly) { bend.set(0, 0); bending.set(0, 0); }
    const [bx, bz] = live?.jelly ? [bend.x + Math.sin(time * 5) * 0.13, bend.y + Math.cos(time * 4.1) * 0.09] : [0, 0];
    const long = Math.hypot(bx, bz);
    const k = long > 0.01 ? 0.75 / Math.max(1, long) : 0; // stretch along the lean
    this.goo.matrix.set(1 + k * bx * bx, bx, k * bx * bz, 0, 0, 1 - Math.min(0.35, long * 0.2) + (live?.jelly ? Math.sin(time * 6.3) * 0.06 : 0), 0, 0, k * bx * bz, bz, 1 + k * bz * bz, 0, 0, 0, 0, 1);
    this.goo.matrixWorldNeedsUpdate = true;

    this.elbows = [0.5, 0.1, -0.9];
    this.knees = null;
    if (this.act) {
      const t = Math.min(1, (now - this.act.start) / this.act.ms);
      if (this.act.name === 'hop') {
        rig.position.y = Math.sin(t * Math.PI) * 0.16;
        if (t >= 1) this.act = null;
      } else grip = this.griddy((now - this.act.start) / 1000, hands, length);
    }
    // Knees bend when a leg leaves the ground.
    legs.forEach((l, i) => { this.shins[i].rotation.x = this.knees?.[i] ?? Math.max(0, -l.rotation.x) * 1.1 + Math.max(0, l.rotation.x) * 0.5; });
    if (!this.act && (!live || live.kind === 'run' || live.kind === 'slap' || live.kind === 'dizzy')) { // a crouch, to go with the hunched back
      const crouch = 0.25 + body.hunch * 0.45;
      legs.forEach((l, i) => { l.rotation.x -= crouch; this.shins[i].rotation.x += crouch * 1.9; });
      rig.position.y -= hipOf(body) * (1 - Math.cos(crouch)) * 0.95;
    }
    // Its expression is a different painting. The face of a monkey that mogs is a different sculpture too.
    const face: Face = this.mooded === 'hurt' ? 'hurt' : this.mooded === 'happy' ? 'happy' : live?.mog ? 'mog' : Math.sin(time * 1.1) > 0.99 ? 'blink' : 'calm';
    (this.face.material as THREE.ShaderMaterial).uniforms.map.value = faceOf(this.species, face);
    this.face.geometry = live?.mog ? sculpted(this.species + ' chad', () => sculptHead(this.species, HALF, true)) : sculpted(this.species, () => sculptHead(this.species, HALF, false));
    this.reach(hands, big, Math.min(1, grip / 60));
  }

  /**
   * The griddy: skips from one side to the other, swinging both arms, puts its goggles on halfway, then turns round and
   * comes back. `t` is in seconds. Returns how tightly the hands should follow.
   */
  private griddy(t: number, hands: V3[], length: number): number {
    const { rig, trunk, head, legs, body } = this;
    const sides = [-1, 1];
    const mix = (a: number, b: number, k: number) => a + (b - a) * k;
    const smooth = (from: number, to: number, v: number) => { const k = Math.min(1, Math.max(0, (v - from) / (to - from))); return k * k * (3 - 2 * k); };
    const hops = 10; // to get across
    const taps = t / 0.3875;
    const way = Math.floor(taps / hops) % 2 ? -1 : 1;
    const hop = taps % hops;
    const into = taps % 1;
    const lift = Math.sin(into * Math.PI);
    const seeing = smooth(3.8, 4.5, hop) * (1 - smooth(6.6, 7.2, hop));

    // Almost all of the traveling happens in the air.
    this.root.position.x = this.spot.x + way * this.room * ((2 * (Math.floor(hop) + smooth(0, 0.9, into))) / hops - 1);
    const ahead = 1 - 2 * smooth(hops - 0.6, hops, hop); // turns round on the last hop
    this.facing = way * ahead * mix(0.95, 0.3, seeing);
    rig.position.y = lift * 0.3;

    // One leg lands on its heel and is left behind. The other comes through with its knee up high.
    const stand = Math.floor(taps) % 2;
    this.knees = [0, 0];
    legs.forEach((l, i) => {
      if (i === stand) l.rotation.x = mix(-0.5, 0.35, smooth(0, 1, into));
      else l.rotation.x = mix(0.35, -0.5, smooth(0, 1, into)) - lift * 0.95;
      this.knees![i] = i === stand ? lift * 0.25 : lift * 1.75;
    });
    const sway = sides[stand] * lift;
    rig.rotation.z = sway * 0.07;
    trunk.rotation.set(0.3 - lift * 0.14, sway * 0.16, 0);
    head.rotation.set(-0.12 - lift * 0.08, -this.facing * 0.35, -sway * 0.08);
    this.cape.rotation.x = 0.2 + lift * 0.5;

    // Hands together on one landing and out wide on the next.
    const wide = 0.5 - 0.5 * Math.cos(taps * Math.PI);
    const reach = Math.min(length, 0.95);
    for (const i of [0, 1]) {
      const side = sides[i];
      const swung: V3 = [side * mix(0.07, body.shoulders + reach * 0.62, wide), mix(body.tall * 0.52, body.tall * 0.74, wide), mix(0.42 + i * 0.07, -0.1, wide)];
      const eyes: V3 = [side * 0.2 * body.size, body.tall + 0.1 * body.size, 0.5 * body.size];
      hands[i] = [0, 1, 2].map((k) => mix(swung[k], eyes[k], seeing)) as V3;
    }
    const tucked = [0.75, -1, 0.1]; // elbows low for the goggles
    this.elbows = this.elbows.map((v, k) => mix(v, tucked[k], seeing)) as V3;
    return 40;
  }

  /** Bends both arms so that the hands arrive at their targets. Arms stretch if they have to. */
  private reach(targets: V3[], big: number[], ease: number) {
    const { rig, trunk, body } = this;
    trunk.updateMatrix();
    const up = body.tall - hipOf(body);
    this.arms.forEach((arm, i) => {
      arm.at.lerp(new THREE.Vector3(...targets[i]), ease);
      const shoulder = new THREE.Vector3(arm.side * body.shoulders, up * 0.92, 0.02).applyMatrix4(trunk.matrix);
      const line = arm.at.clone().sub(shoulder);
      const far = Math.max(0.05, line.length());
      const [a, b] = body.arm;
      const stretch = Math.max(1, far / ((a + b) * 0.985));
      const [u, l] = [a * stretch, b * stretch];
      // Law of cosines: where along the line, and how far off it, the elbow sits.
      const along = Math.min(u, Math.max(-u, (u * u - l * l + far * far) / (2 * far)));
      const off = Math.sqrt(Math.max(0, u * u - along * along));
      const dir = line.divideScalar(far);
      const out = new THREE.Vector3(arm.side * this.elbows[0], this.elbows[1], this.elbows[2]);
      out.addScaledVector(dir, -out.dot(dir)).normalize();
      const elbow = shoulder.clone().addScaledVector(dir, along).addScaledVector(out, off);
      const bone = (o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => {
        const v = to.clone().sub(from);
        o.position.copy(from);
        o.scale.y = Math.max(0.01, v.length());
        o.quaternion.setFromUnitVectors(DOWN, v.normalize());
      };
      bone(arm.upper, shoulder, elbow);
      bone(arm.fore, elbow, arm.at);
      arm.hand.position.copy(arm.at);
      arm.hand.scale.setScalar(big[i]);
      arm.hand.quaternion.setFromUnitVectors(DOWN, arm.at.y < 0.2 ? FLAT : arm.at.clone().sub(elbow).normalize());
    });
    rig.updateMatrix();
  }

  /** Poses the body and moves the hand targets for whatever the fighter is doing. */
  private pose(p: Pose, time: number, hands: V3[], length: number): { big: number[]; grip: number } {
    const { rig, trunk, legs, head, body } = this;
    const flail = Math.sin(time * 24);
    const big = [1, 1];
    let grip = 24;
    const set = (i: number, x: number, y: number, z: number) => { hands[i] = [x, y, z]; };
    const sides = [-1, 1];
    if (p.kind === 'run' || p.kind === 'slap') {
      const effort = Math.min(1, p.speed / 2);
      const stride = Math.sin(time * (p.fast ? 38 : 13));
      legs.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * stride * (p.fast ? 1.5 : 0.75) * effort; });
      rig.position.y = Math.abs(stride) * 0.05 * effort;
      rig.rotation.z = stride * 0.05 * effort;
      this.cape.rotation.x += effort * 0.45;
      if (this.species === 'gibbon') hands.forEach((h, i) => { h[1] += stride * sides[i] * 0.1 * effort; });
      else { // loping along with its long arms swinging
        trunk.rotation.x += 0.22 * effort;
        head.rotation.x -= 0.16 * effort;
        hands.forEach((h, i) => { h[2] += stride * sides[i] * effort * 0.36 + 0.06 * effort; h[1] += Math.abs(stride) * 0.1 * effort; });
      }
    }
    if (p.fast && p.kind === 'run' && p.speed > 1) { // leaning into it, with its arms streaming out behind
      trunk.rotation.x = body.hunch + 0.45;
      head.rotation.x = -body.hunch - 0.35;
      this.cape.rotation.x += 0.7;
      for (const i of [0, 1]) set(i, sides[i] * (body.shoulders + 0.12 + flail * 0.12), 0.85 + Math.sin(time * 31 + i * 2) * 0.16, -length * 0.9);
      grip = 50;
    }
    if (p.jelly && p.kind === 'run') { // no bones: everything hangs and swings
      head.rotation.z = Math.sin(time * 5.3) * 0.5;
      trunk.rotation.z = Math.sin(time * 5) * 0.2;
      for (const i of [0, 1]) set(i, sides[i] * (body.shoulders + 0.1) + Math.sin(time * 5 + i) * 0.3, 0.12, 0.15 + Math.cos(time * 4.4 + i) * 0.25);
      grip = 9;
    }
    if (p.kind === 'slap') {
      // Wind up behind, then sweep across the front at full reach.
      const side = sides[p.arm];
      const t = p.progress;
      const sweep = Math.min(1, Math.max(0, (t - 0.22) / 0.34));
      const angle = side * (1.9 - sweep * 2.6);
      const far = t < 0.22 ? 0.5 : t < 0.62 ? 0.5 + (p.reach - 0.5) * Math.min(1, sweep * 2.2) : p.reach + (0.4 - p.reach) * ((t - 0.62) / 0.38);
      set(p.arm, Math.sin(angle) * far, 0.55 + (1 - sweep) * 0.25, Math.cos(angle) * far);
      trunk.rotation.y = side * (0.55 - sweep * 1.1);
      trunk.rotation.x *= 0.7;
      big[p.arm] = t > 0.15 && t < 0.75 ? 1.7 : 1.2;
      grip = 48;
    } else if (p.kind === 'dash') {
      rig.rotation.x = 0.35;
      rig.position.y = 0.06;
      rig.scale.set(0.92, 0.95, 1.15);
      for (const i of [0, 1]) set(i, sides[i] * 0.3, 0.5, -length * 0.75);
      legs.forEach((l, i) => { l.rotation.x = i ? 1.1 : 0.7; });
      this.cape.rotation.x += 0.8;
      head.rotation.x -= 0.3;
      grip = 50;
    } else if (p.kind === 'stun') {
      rig.rotation.set(-0.5, this.facing + time * 14, 0);
      rig.position.y = 0.14;
      for (const i of [0, 1]) set(i, sides[i] * length * 0.95, 0.7, 0);
      grip = 40;
    } else if (p.kind === 'dizzy') { // stunned but not flying
      rig.rotation.z = flail * 0.05;
      head.rotation.z = Math.sin(time * 7) * 0.4;
      trunk.rotation.x = body.hunch * 0.6;
      for (const i of [0, 1]) set(i, sides[i] * (body.shoulders + 0.28), 0.75 + flail * 0.08, 0.1);
    } else if (p.kind === 'slip') {
      rig.rotation.set(-1.3, this.facing, 0);
      rig.position.y = 0.24;
      for (const i of [0, 1]) set(i, sides[i] * length * 0.8, 0.8 + flail * 0.25 * sides[i], 0);
      legs.forEach((l, i) => { l.rotation.x = sides[i] * flail * 0.9; });
    } else if (p.kind === 'swing') {
      // Hands on the trunk, which is to one side, and feet flying outward.
      const lean = -p.side * 0.85;
      rig.rotation.z = lean;
      trunk.rotation.x = 0.1;
      head.rotation.x = -0.1;
      for (const i of [0, 1]) {
        const [x, y] = [p.side * p.reach, 0.62 + i * 0.16]; // as the world sees it; then undo the lean
        set(i, x * Math.cos(lean) + y * Math.sin(lean), y * Math.cos(lean) - x * Math.sin(lean), i * 0.26 - 0.1);
      }
      legs.forEach((l, i) => { l.rotation.x = 0.5 + sides[i] * (0.35 + Math.sin(time * 9) * 0.15); });
      this.cape.rotation.x += 0.35;
      grip = 60;
    } else if (p.kind === 'kick') {
      rig.rotation.x = -0.95;
      rig.position.y = 0.3;
      legs.forEach((l, i) => { l.rotation.x = -0.6 - i * 0.25; });
      for (const i of [0, 1]) set(i, sides[i] * 0.45, 0.9, -length * 0.5);
      this.cape.rotation.x += 0.7;
      grip = 50;
    } else if (p.kind === 'jet') {
      if (p.jet === 'drop') { // head first
        rig.rotation.set(Math.PI - 0.35, this.facing, 0);
        rig.position.y = 1.3;
      } else rig.rotation.x = 0.12;
      for (const i of [0, 1]) set(i, sides[i] * 0.16, p.jet === 'drop' ? body.tall + length * 0.9 : 0.35, p.jet === 'drop' ? 0.1 : -0.2);
      legs.forEach((l, i) => { l.rotation.x = 0.3 + sides[i] * Math.sin(time * 22) * 0.35; });
      grip = 50;
    } else if (p.kind === 'pound') { // a little hop, knees bent and fists ready
      trunk.rotation.x = 0.15;
      for (const i of [0, 1]) set(i, sides[i] * 0.42, body.tall * 0.8, 0.3);
      legs.forEach((l) => { l.rotation.x = -0.5; });
      grip = 40;
    } else if (p.kind === 'ghost') {
      rig.position.y = Math.sin(time * 3) * 0.12;
      trunk.rotation.x = 0.25;
      for (const i of [0, 1]) set(i, sides[i] * 0.22, 0.75 + Math.sin(time * 4 + i) * 0.08, 0.6);
      legs.forEach((l) => { l.rotation.x = 0.7; });
    }
    if (p.mog && p.kind === 'run' && p.speed < 1) { // one finger along the jaw, the other arm flexed
      trunk.rotation.x = -0.05;
      head.rotation.set(-0.1, 0.45 + Math.sin(time * 1.2) * 0.2, 0.1);
      set(1, 0.16, body.tall * 1.02, 0.34 * body.size);
      set(0, -(body.shoulders + 0.3), body.tall * 1.05, 0.05);
      grip = 14;
    } else if (p.mogged && (p.kind === 'run' || p.kind === 'dizzy')) { // hiding its face
      trunk.rotation.x = 0.38;
      head.rotation.set(0.35, Math.sin(time * 16) * 0.08, 0);
      for (const i of [0, 1]) set(i, sides[i] * 0.1, body.tall * 1.12, 0.36 * body.size);
      grip = 20;
    }
    if (p.big) big.forEach((b, i) => { big[i] = b * 1.3; });
    if (p.stretched) big.forEach((b, i) => { big[i] = b * 1.35; });
    return { big, grip };
  }
}

export interface Pose {
  x: number; y: number; z: number; facing: number; speed: number;
  kind: 'run' | 'slap' | 'dash' | 'stun' | 'dizzy' | 'slip' | 'swing' | 'kick' | 'jet' | 'pound' | 'ghost';
  progress: number;  // of a slap, from 0 to 1
  arm: number;       // which arm slaps
  reach: number;
  side: number;      // while swinging: 1 if the tree is on the left hand side of the model, -1 if on the other
  stretched: boolean; // extra long arms
  fast: boolean; jelly: boolean; big: boolean; mog: boolean; mogged: boolean; dazed: boolean; jet: 'up' | 'aim' | 'drop' | null; // powerups
}
