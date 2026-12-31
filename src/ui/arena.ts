import * as THREE from 'three';
import { BODY, COCONUT, DASH, JET, METEOR, MOG, TREES, WALL, WORLD, fireRadius, nextTree, reachOf, type BrawlState, type Fighter } from '../engine/brawl.ts';
import { BUILDS } from '../engine/builds.ts';
import { POWER_LIST, SHOPS, canMake } from '../engine/shop.ts';
import { SPELLS } from '../engine/spells.ts';
import { RetroScreen, facet, retro, type RetroMaterial } from './retro.ts';
import { speckle, toTexture } from './textures.ts';
import { buildCoconut, buildItem } from './props.ts';
import { Effects } from './effects.ts';
import { SHADOW, Scenery } from './scenery.ts';
import { BIG, SMALL, MonkeyModel, TEAM, type Look, type Pose } from './monkey.ts';

/** Some people get motion sick: skip camera shakes and flashes if their system asks. */
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Takes something out of the world and frees its graphics memory, which JavaScript does not do for us. */
function discard(object: THREE.Object3D) {
  object.removeFromParent();
  object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
}

/** The camera looks down at this slope. A line drawn "up" the screen covers more ground than one drawn across. */
const VIEW = new THREE.Vector3(0, 0.66, 1).normalize();
export const TILT = VIEW.y;
/** Where monkeys pose for close-ups: an open spot near the viewer, with the forest behind it. */
const STAGE = new THREE.Vector3(4.6, 0, 8.3);
const LENS = 38;

export interface Insets { top: number; right: number; bottom: number; left: number }
interface Tag { root: HTMLElement; bar: HTMLElement }

/** The 3D world: forest, monkeys, spells and camera. It knows nothing about the rules. */
/** A big lumpy stone. */
const BOULDER = (() => {
  const shape = facet(new THREE.IcosahedronGeometry(1.15, 1));
  const spots = shape.getAttribute('position');
  for (let i = 0; i < spots.count; i++) { // the same lump at every corner that meets there, so nothing tears open
    const [x, y, z] = [spots.getX(i), spots.getY(i), spots.getZ(i)];
    const lump = 1 + Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - y * 2.9) * 0.14;
    spots.setXYZ(i, x * lump, y * lump, z * lump);
  }
  return shape;
})();

export class Arena {
  readonly screen: RetroScreen;
  private me = 0; // whose screen this is
  readonly fx = new Effects();
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(LENS, 1, 0.5, 90);
  private scenery: Scenery;
  private monkeys: MonkeyModel[] = [];
  private rings: THREE.Mesh[] = [];
  private shadows: THREE.Mesh[] = [];
  private shields: THREE.Mesh[] = [];
  private vines: THREE.Object3D[] = [];
  private auras: THREE.Mesh[] = [];       // rings around those who mog
  private tags: Tag[] = [];
  private sign: HTMLElement | null = null; // points at the nearest gnome hut
  private greeting = { text: '', until: 0 };
  private puffed: number[] = [];           // when each monkey last left a puff of banana behind
  private back = 1;                        // how much further back than usual the camera is
  private arrow: THREE.Mesh;
  private peels = new Map<object, THREE.Object3D>();
  private magic = new Map<number, THREE.Object3D>(); // everything conjured that is still around
  private stone = retro({ map: toTexture(speckle(['#8d8579', '#78716a', '#a0988a'], 16, 9)) });
  private light = new THREE.Color(1, 1, 1);
  private lightNow = new THREE.Color(1, 1, 1);
  private flashColor = new THREE.Color();
  private flashing = 0;
  private shake = 0;
  private closeUp = false;
  private wide = false;
  private watch: { x: number; z: number }[] = []; // who the trees should not hide
  private home = new THREE.Vector3(0, 10, 10);    // where the camera is heading
  private at = new THREE.Vector3(0, 10, 10);      // where it is
  private look = new THREE.Vector3();
  private lookNow = new THREE.Vector3();
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private pops: HTMLElement;

  constructor(canvas: HTMLCanvasElement, pops: HTMLElement) {
    this.pops = pops;
    this.screen = new RetroScreen(canvas);
    this.scenery = new Scenery(this.scene);
    this.arrow = this.add(new THREE.ConeGeometry(0.13, 0.24, 4), retro({ color: '#ffffff', glow: true }));
    this.arrow.rotation.x = Math.PI;
    (this.arrow.material as RetroMaterial).depthTest = false; // never hidden
    this.arrow.renderOrder = 10;
    this.arrow.visible = false;
    this.scene.add(this.fx.group);
    const resize = () => { this.screen.resize(innerWidth, innerHeight); this.frame(); };
    addEventListener('resize', resize);
    resize();
    let last = performance.now();
    const loop = (now: number) => {
      this.update(now, Math.min(0.05, (now - last) / 1000));
      last = now;
      this.screen.render(this.scene, this.camera, now / 1000);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(facet(geometry), material);
    this.scene.add(mesh);
    return mesh;
  }

  // ---- Setting up ----------------------------------------------------------------

  /** Names, if given, float above everyone with a health bar. `me` is the one to follow. */
  setMonkeys(looks: Look[], names: string[] = [], me = 0) {
    this.me = me;
    for (const m of this.monkeys) m.discard();
    for (const o of [...this.rings, ...this.shadows, ...this.shields, ...this.vines, ...this.auras, ...this.peels.values(), ...this.magic.values()]) discard(o);
    for (const t of this.tags) t.root.remove();
    this.sign?.remove();
    this.sign = null;
    this.peels.clear();
    this.magic.clear();
    this.fx.clear();
    this.monkeys = looks.map((look, id) => new MonkeyModel(look, TEAM[id]));
    this.rings = looks.map((_, id) => this.add(new THREE.TorusGeometry(0.46, id === me ? 0.05 : 0.03, 4, 14).rotateX(Math.PI / 2), retro({ color: TEAM[id], glow: true })));
    this.shadows = looks.map(() => this.add(new THREE.CircleGeometry(0.4, 12).rotateX(-Math.PI / 2).scale(1, 1, 2.1).translate(0, 0, 0.62).rotateY(Math.atan2(SHADOW.x, SHADOW.z)), retro({ color: '#120b0a', opacity: 0.5, glow: true })));
    this.vines = looks.map(() => { // around the feet of whoever an orangutan has caught
      const knot = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const loop = new THREE.Mesh(facet(new THREE.TorusGeometry(0.36 - i * 0.05, 0.05, 4, 9).rotateX(Math.PI / 2)), retro({ color: ['#4f8a35', '#7dc24a', '#3f7030'][i] }));
        loop.position.y = 0.1 + i * 0.13;
        loop.rotation.set(i * 0.25 - 0.2, i * 2, 0.2 - i * 0.2);
        knot.add(loop);
      }
      this.scene.add(knot);
      return knot;
    });
    this.shields = looks.map(() => this.add(new THREE.IcosahedronGeometry(0.78, 1), retro({ color: SPELLS.shield.color, opacity: 0.3, glow: true })));
    this.auras = looks.map(() => this.add(new THREE.TorusGeometry(MOG.radius, 0.05, 3, 48).rotateX(Math.PI / 2), retro({ color: '#ffe26a', opacity: 0.7, glow: true })));
    for (const s of [...this.shields, ...this.vines, ...this.auras]) s.visible = false;
    for (const m of this.monkeys) this.scene.add(m.root);
    this.tags = names.map((name, id) => {
      const root = document.createElement('div');
      root.className = 'tag';
      root.style.setProperty('--team', TEAM[id]);
      root.append(name, document.createElement('i'));
      this.pops.append(root);
      return { root, bar: root.querySelector('i')! };
    });
    if (names.length) {
      this.sign = document.createElement('div');
      this.sign.className = 'tag sign';
      this.sign.textContent = 'GNOME HUT';
      this.pops.append(this.sign);
    }
    this.puffed = looks.map(() => 0);
    this.arrow.visible = false;
    this.light.set(1, 1, 1);
    this.scenery.burn(WORLD + 1);
  }

  /** Puts one monkey alone in a clearing for a close look. A `wide` shot leaves room to dance. */
  present(id: number, wide = false) {
    this.wide = wide;
    this.monkeys.forEach((m, i) => {
      m.root.visible = i === id;
      if (i === id) m.place(STAGE);
      this.shields[i].visible = this.vines[i].visible = false;
    });
    this.arrow.visible = false;
    for (const t of this.tags) t.root.hidden = true;
    if (this.sign) this.sign.hidden = true;
    for (const o of [...this.magic.values(), ...this.peels.values()]) o.visible = false;
    this.scenery.burn(WORLD + 1);
    this.light.set(1.12, 1.06, 1);
    this.watch = [STAGE];
    this.scenery.stare([STAGE]);
    this.closeUp = true;
    this.frame();
  }
  /** The middle of the picture during a close-up, for confetti. */
  get stage() { return STAGE.clone(); }

  monkey(id: number) { return this.monkeys[id]; }

  /** Invisible to the player. You see yourself, and ghosts see everything. */
  unseen(state: BrawlState, id: number) { return state.fighters[id].veil > 0 && id !== this.me && !state.fighters[this.me]?.out; }

  /** A meteor has landed: the boulder sits in the ground for a moment and then sinks away. */
  boulder(x: number, z: number) {
    const m = new THREE.Mesh(BOULDER, this.stone);
    m.rotation.set(x, z, 0.4);
    this.landed.push({ m, x, z, at: performance.now() });
    this.scene.add(m);
  }
  private landed: { m: THREE.Mesh; x: number; z: number; at: number }[] = [];

  /** The player is drawing a wall, so show how far away it can go. */
  placing = false;
  /** The spot under a point of the screen, at about half the height of a wall, so the stones come up right behind the drawing. */
  ground(x: number, y: number): { x: number; z: number } {
    const way = new THREE.Vector3((x / this.screen.width) * 2 - 1, 1 - (y / this.screen.height) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const t = way.y < -1e-4 ? (0.6 - this.camera.position.y) / way.y : 1e3;
    return { x: this.camera.position.x + way.x * t, z: this.camera.position.z + way.z * t };
  }

  // ---- During a duel --------------------------------------------------------------

  /** Shows a moment between two steps of the duel, so movement is smooth on any screen. */
  show(old: BrawlState, state: BrawlState, part: number) {
    if (this.closeUp) this.light.set(1, 1, 1);
    this.closeUp = false;
    const time = performance.now() / 1000;
    state.fighters.forEach((f, id) => {
      const near = Math.hypot(old.fighters[id].x - f.x, old.fighters[id].z - f.z) < 1 && old.fighters[id].out === f.out;
      const before = near ? old.fighters[id] : f;
      const mix = (key: 'x' | 'y' | 'z') => before[key] + (f[key] - before[key]) * part;
      const [x, y, z] = [mix('x'), mix('y'), mix('z')];
      const model = this.monkeys[id];
      const gone = this.unseen(state, id); // nothing at all may give them away
      model.root.visible = !gone;
      if (!f.out) model.veil(f.veil > 0);
      const total = BUILDS[f.species].swing;
      const kind = poseOf(f);
      model.drive({
        x, y, z, facing: f.facing, speed: Math.hypot(f.vx, f.vz), kind, arm: f.arm,
        progress: f.act ? Math.min(1, (f.at + part) / total) : 0,
        reach: (kind === 'swing' ? f.swingFar - TREES[f.swing].r : reachOf(f)) / (f.burger > 0 ? BIG : f.mogged ? SMALL : 1), side: f.swingDir, stretched: f.stretch > 0,
        fast: f.fast > 0, jelly: f.jelly > 0, big: f.burger > 0, mog: f.mog > 0, mogged: f.mogged, dazed: (f.daze > 0 || f.stomped) && f.stun > 0, jet: f.jet,
      });
      if (!f.out) model.shine(f.safe > 0);
      if (!gone && time - this.puffed[id] > 0.06 && ((f.fast > 0 && Math.hypot(f.vx, f.vz) > 2) || f.frenzy > 0 || (f.jet && f.jet !== 'aim'))) {
        this.puffed[id] = time;
        const at = new THREE.Vector3(x, y, z);
        if (f.jet) this.fx.smoke(at, '#d8cfc6', 2, 0, 0.25);
        else if (f.fast > 0) this.fx.powder(at, 7, 0.3);
        else this.fx.chunks(at.setY(y + 0.5), SPELLS.comet.color, 1, 0.5); // sparks
      }
      const bubble = this.shields[id];
      bubble.visible = !gone && (f.shield > 40 || (f.shield > 0 && Math.sin(time * 40) > 0)); // flickers before it goes
      bubble.position.set(x, y + 0.55, z);
      bubble.rotation.y = time;
      const knot = this.vines[id];
      knot.visible = !gone && (f.tangled > 40 || (f.tangled > 0 && Math.sin(time * 40) > 0));
      knot.position.set(x, y, z);
      this.rings[id].visible = this.shadows[id].visible = !f.out && !f.jet && !gone;
      this.rings[id].position.set(x, 0.05, z);
      // The ring shrinks away on a dash and is back to full size when the next one is ready.
      const charge = 1 - f.rest / DASH.rest;
      this.rings[id].scale.setScalar(charge === 1 ? 1 : 0.35 + charge * 0.5);
      const aura = this.auras[id];
      aura.visible = !gone && f.mog > 0 && !f.jet && (f.mog > 60 || Math.sin(time * 40) > 0);
      aura.position.set(x, 0.07, z);
      aura.rotation.y = time * 0.7;
      aura.scale.setScalar(1 + Math.sin(time * 5) * 0.015);
      this.shadows[id].position.set(x + SHADOW.x * y, 0.035, z + SHADOW.z * y);
      if (id === this.me) {
        this.arrow.visible = true;
        this.arrow.position.set(x, (f.jet ? 0 : y) + 1.95 + Math.sin(time * 6) * 0.06, z);
        this.arrow.rotation.y = time * 2;
        (this.arrow.material as RetroMaterial).uniforms.color.value.set(TEAM[id]);
        // Follow the player, leaning toward whoever is closest.
        const foe = state.fighters.filter((o) => o.id !== id && !o.out && o.veil === 0).map((o) => ({ o, d: Math.hypot(o.x - x, o.z - z) })).sort((a, b) => a.d - b.d)[0];
        const lean = foe && foe.d < 9 && !f.jet ? 0.3 : 0;
        this.look.set(x + (foe ? foe.o.x - x : 0) * lean, 0.5, z + (foe ? foe.o.z - z : 0) * lean);
        this.home.copy(this.look).addScaledVector(VIEW, this.distance() * (this.back = f.jet && f.jet !== 'drop' ? 1.4 : 1));
        this.screen.setFog(this.distance() * this.back + 1);
      }
    });
    this.watch = state.fighters.filter((f) => (!f.out && !this.unseen(state, f.id)) || f.id === this.me);
    this.scenery.stare(state.fighters.filter((f) => !f.out && f.veil === 0));
    this.scenery.burn(fireRadius(state));
    this.showMagic(old, state, part, time);
    for (const [peel, model] of this.peels) {
      if (!state.peels.includes(peel as BrawlState['peels'][number])) { discard(model); this.peels.delete(peel); }
    }
    for (const p of state.peels) if (!this.peels.has(p)) this.peels.set(p, this.buildPeel(p.x, p.z, TEAM[p.owner]));
    this.tags.forEach(({ root, bar }, id) => {
      const f = state.fighters[id];
      const far = this.pin(root, f.x, (f.jet ? 0 : f.y) + 1.75, f.z);
      root.classList.toggle('far', far);
      root.hidden = f.out || id === this.me || this.unseen(state, id);
      bar.style.setProperty('--full', String(f.health / BUILDS[f.species].health));
    });
    this.showSign(state.fighters[this.me], state.over);
  }

  /** Makes the nearest shopkeeper say something. */
  greet(text: string) { this.greeting = { text, until: performance.now() + 1900 }; }

  /** Names the shop you are near. When you can afford something, it points to the closest one. */
  private showSign(me: Fighter, over: boolean) {
    if (!this.sign) return;
    const from = (s: { x: number; z: number }) => Math.hypot(s.x - me.x, s.z - me.z);
    const shop = SHOPS.reduce((a, b) => (from(a) <= from(b) ? a : b));
    const rich = POWER_LIST.some((p) => canMake(me.bag, p));
    const far = this.pin(this.sign, shop.x, 2.6, shop.z);
    this.sign.hidden = me.out || over || !!me.jet || (far && !rich);
    this.sign.classList.toggle('rich', rich);
    const talking = !far && performance.now() < this.greeting.until;
    this.sign.textContent = talking ? `"${this.greeting.text}"` : far ? 'HUT' : 'GNOME HUT';
    this.sign.classList.toggle('talking', talking);
  }

  /** Puts a label over a spot. If that is off the screen, it goes to the edge in that direction, and the answer is true. */
  private pin(root: HTMLElement, x: number, y: number, z: number): boolean {
    let p = this.project(new THREE.Vector3(x, y, z));
    const { insets: s, screen: { width, height } } = this;
    const far = p.behind || p.x < s.left + 20 || p.x > width - 20 || p.y < s.top || p.y > height - s.bottom;
    if (far) { // slide a marker along the edge of the picture, in their direction
      const [dx, dy] = [x - this.look.x, (z - this.look.z) * TILT];
      const [cx, cy] = [(s.left + width - s.right) / 2, (s.top + height - s.bottom) / 2];
      const k = Math.min(((width - s.left - s.right) / 2 - 18) / Math.abs(dx || 0.01), ((height - s.top - s.bottom) / 2 - 24) / Math.abs(dy || 0.01));
      p = { x: cx + dx * k, y: cy + dy * k, behind: false };
    }
    root.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    return far;
  }

  private showMagic(old: BrawlState, state: BrawlState, part: number, time: number) {
    const alive = new Set<number>();
    const get = (key: number, make: () => THREE.Object3D) => {
      alive.add(key);
      if (!this.magic.has(key)) { const o = make(); this.scene.add(o); this.magic.set(key, o); }
      return this.magic.get(key)!;
    };
    const ball = (parent: THREE.Object3D, r: number, color: string, opacity = 1) => {
      const m = new THREE.Mesh(facet(new THREE.IcosahedronGeometry(r, 1)), retro({ color, glow: true, opacity }));
      parent.add(m);
      return m;
    };
    for (const c of state.comets) {
      const o = get(c.key, () => {
        const g = new THREE.Group();
        ball(g, 0.22, '#fff3c4');
        for (let i = 1; i < 7; i++) ball(g, 0.23 - i * 0.026, i % 2 ? SPELLS.comet.color : '#ff5a2a', 0.75).position.z = -i * 0.19;
        const pool = new THREE.Mesh(facet(new THREE.CircleGeometry(0.9, 12).rotateX(-Math.PI / 2)), retro({ color: '#ff8a2a', glow: true, opacity: 0.25 }));
        pool.position.y = -0.55;
        g.add(pool);
        return g;
      });
      o.position.set(c.x + (c.vx * part) / 60, 0.6, c.z + (c.vz * part) / 60);
      o.rotation.y = Math.atan2(c.vx, c.vz);
      o.children.forEach((k, i) => { if (i < 7) k.rotation.set(time * 9 + i, time * 7, 0); });
    }
    for (const m of state.meteors) {
      const o = get(m.key, () => {
        const g = new THREE.Group();
        const mark = new THREE.Mesh(facet(new THREE.TorusGeometry(METEOR.radius, 0.05, 4, 20).rotateX(Math.PI / 2)), retro({ color: '#ff3a2a', glow: true }));
        mark.position.y = 0.06;
        const shade = new THREE.Mesh(facet(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)), retro({ color: '#ff3a2a', glow: true, opacity: 0.35 }));
        shade.position.y = 0.05;
        const rock = new THREE.Group();
        const stone = new THREE.Mesh(BOULDER, this.stone);
        rock.add(stone);
        for (let i = 0; i < 6; i++) ball(rock, 0.5 - i * 0.06, i % 2 ? '#ff8a3a' : '#ffd05a', 0.6).position.set(Math.sin(i * 2.4) * 0.45, 1 + i * 0.42, Math.cos(i * 2.4) * 0.45);
        const core = new THREE.Mesh(facet(new THREE.TorusGeometry(METEOR.core, 0.05, 4, 14).rotateX(Math.PI / 2)), retro({ color: '#ffd05a', glow: true }));
        core.position.y = 0.07;
        g.add(mark, shade, rock, core);
        return g;
      });
      const t = Math.min(1, 1 - (m.left - part) / METEOR.ticks);
      o.position.set(m.x, 0, m.z);
      o.children[1].scale.setScalar(Math.max(0.01, t * METEOR.radius)); // the circle fills as it comes
      o.children[2].position.set(0, 9 * (1 - t ** 1.4) + 0.6, -1.5 * (1 - t)); // out of the sky, faster and faster
      (o.children[2] as THREE.Group).children[0].rotation.set(time * 2.2, m.key, time * 1.3);
    }
    for (const c of state.coconuts) {
      const o = get(c.key, () => {
        const g = new THREE.Group();
        const mark = new THREE.Mesh(facet(new THREE.TorusGeometry(1, 0.045, 4, 18).rotateX(Math.PI / 2)), retro({ color: '#ffe9c0', glow: true }));
        mark.position.y = 0.05;
        const shade = new THREE.Mesh(facet(new THREE.CircleGeometry(0.2, 10).rotateX(-Math.PI / 2)), retro({ color: '#120b0a', glow: true, opacity: 0.6 }));
        shade.position.y = 0.045;
        g.add(mark, shade, buildCoconut());
        return g;
      });
      const t = Math.min(1, 1 - (c.left - part) / COCONUT.ticks);
      o.position.set(c.x, 0, c.z);
      o.children[0].scale.setScalar(COCONUT.radius * (1.25 - t * 0.25)); // a ring that closes in on the spot where it hurts
      o.children[1].scale.setScalar(Math.max(0.01, t));
      o.children[2].position.y = 0.19 + 9 * (1 - t * t); // speeds up as it falls
      o.children[2].rotation.set(time * 7, time * 3, 0);
    }
    const flying = state.fighters[this.me];
    if (this.placing && flying && !flying.out) {
      const o = get(-3e6, () => new THREE.Mesh(facet(new THREE.TorusGeometry(WALL.range, 0.05, 4, 32).rotateX(Math.PI / 2)), retro({ color: SPELLS.wall.color, glow: true })));
      const was = old.fighters[this.me];
      o.position.set(was.x + (flying.x - was.x) * part, 0.07, was.z + (flying.z - was.z) * part);
    }
    const next = flying && !flying.out ? nextTree(state, flying, flying.facing) : null;
    if (next) { // a ring around the tree you could dash to
      const t = TREES[next.tree];
      const o = get(-2e6, () => new THREE.Mesh(facet(new THREE.TorusGeometry(1, 0.08, 4, 18).rotateX(Math.PI / 2)), retro({ color: TEAM[this.me], glow: true })));
      o.position.set(t.x, 1.1, t.z);
      o.scale.set(t.r + 0.3, 1, t.r + 0.3);
    }
    for (const item of state.items) {
      const o = get(item.key, () => buildItem(item.kind));
      o.position.set(item.x, 0, item.z);
      o.children[0].position.y = 0.3 + Math.sin(time * 3 + item.key) * 0.06;
      o.children[0].rotation.y = time * 1.4 + item.key;
    }
    for (const f of state.fighters) if (f.jet === 'aim' || f.jet === 'drop') { // where a jetpack is about to land
      const o = get(-1e6 - f.id, () => {
        const g = new THREE.Group();
        const flat = (shape: THREE.BufferGeometry, opacity: number, y: number) => { const m = new THREE.Mesh(facet(shape), retro({ color: TEAM[f.id], glow: true, opacity, fog: false })); m.position.y = y; g.add(m); };
        flat(new THREE.TorusGeometry(JET.radius, 0.07, 4, 24).rotateX(Math.PI / 2), 1, 0.07);
        flat(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), 0.35, 0.05);
        for (const turn of [0, Math.PI / 2]) flat(new THREE.BoxGeometry(JET.radius * 2.5, 0.04, 0.07).rotateY(turn), 1, 0.07);
        return g;
      });
      const was = old.fighters[f.id];
      o.position.set(was.x + (f.x - was.x) * part, 0, was.z + (f.z - was.z) * part);
      o.rotation.y = time * 1.5;
      o.children[1].scale.setScalar(JET.radius * (f.jet === 'drop' ? Math.min(1, (f.jetAt + part) / JET.drop) : 0.25 + Math.sin(time * 8) * 0.05));
    }
    for (const w of state.walls) {
      const o = get(w.key, () => {
        const g = new THREE.Group();
        const slab = new THREE.Mesh(facet(new THREE.BoxGeometry(WALL.r * 2, 1.5, 0.4, 1, 2, 1)), this.stone);
        slab.position.y = 0.72;
        slab.rotation.set(0.05, 0, ((w.key % 10) - 2.5) * 0.05);
        const top = new THREE.Mesh(facet(new THREE.DodecahedronGeometry(0.33)), this.stone);
        top.position.y = 1.42;
        g.add(slab, top);
        g.rotation.y = w.angle;
        return g;
      });
      const rise = Math.min(1, (WALL.ticks - w.left + part) / WALL.rise, w.left / 20);
      const shudder = rise < 1 ? Math.sin(time * 70 + w.key) * 0.035 : 0; // it scrapes on the way up
      o.position.set(w.x + shudder, (rise - 1) * 1.8, w.z);
    }
    for (const [key, o] of this.magic) if (!alive.has(key)) { discard(o); this.magic.delete(key); }
  }

  private buildPeel(x: number, z: number, color: string) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const yellow = retro({ color: '#ffe03a' });
    for (let i = 0; i < 3; i++) {
      const flap = new THREE.Mesh(facet(new THREE.BoxGeometry(0.13, 0.05, 0.32)), yellow);
      flap.position.y = 0.07;
      flap.rotation.y = (i / 3) * Math.PI * 2 + 0.4;
      flap.translateZ(0.14);
      flap.rotateX(0.35);
      g.add(flap);
    }
    const mark = new THREE.Mesh(facet(new THREE.TorusGeometry(BODY, 0.03, 4, 10).rotateX(Math.PI / 2)), retro({ color, glow: true }));
    mark.position.y = 0.05;
    g.add(mark);
    this.scene.add(g);
    return g;
  }

  /** The light turns hot and orange. */
  burn() { this.light.set(1.18, 0.88, 0.7); this.shakeBy(0.12); }
  shakeBy(amount: number) { if (!CALM) this.shake = Math.max(this.shake, amount); }
  flash(color: string, amount: number) { if (!CALM) { this.flashColor.set(color); this.flashing = amount; } }

  /** Floating comic-book words and damage numbers. */
  pop(x: number, y: number, z: number, text: string, kind = '', color = '') {
    const p = this.project(new THREE.Vector3(x, y, z));
    if (p.behind || p.x < -30 || p.x > this.screen.width + 30 || p.y < -30 || p.y > this.screen.height + 30) return; // off screen
    const el = document.createElement('div');
    el.className = `pop ${kind}`;
    el.textContent = text;
    el.style.color = color;
    el.style.top = `${p.y}px`;
    el.style.setProperty('--tilt', `${(Math.random() - 0.5) * 24}deg`);
    this.pops.append(el);
    const half = Math.min(this.screen.width / 2, el.offsetWidth / 2 + 8); // keeps all of it on the screen
    el.style.left = `${Math.min(this.screen.width - half, Math.max(half, p.x + (Math.random() - 0.5) * 30))}px`;
    setTimeout(() => el.remove(), 900);
  }

  // ---- Camera ------------------------------------------------------------------------

  /** Keeps the action inside the part of the window that menus don't cover. */
  setInsets(insets: Insets) { this.insets = insets; this.frame(); }

  /** How far back to stand during a duel. Tall phone screens need more room to see sideways. */
  private distance() {
    const { top, right, bottom, left } = this.insets;
    const slope = Math.tan((LENS / 2) * (Math.PI / 180));
    const wide = Math.max(80, this.screen.width - left - right) / this.screen.height;
    const tall = Math.max(80, this.screen.height - top - bottom) / this.screen.height;
    return Math.min(19, Math.max(3.6 / (slope * tall), 3.5 / (slope * wide)));
  }

  /** Lines the picture up with the free part of the window, and finds the spot for close-ups. */
  private frame() {
    const { width, height } = this.screen;
    const { top, right, bottom, left } = this.insets;
    const cam = this.camera;
    cam.aspect = width / height;
    cam.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);
    cam.updateProjectionMatrix();
    if (!this.closeUp) { this.screen.setFog(this.distance() + 1); return; }
    const look = STAGE.clone().add(new THREE.Vector3(0, 0.72, 0));
    const dir = new THREE.Vector3(0, 0.16, 1).normalize();
    const free = Math.max(80, width - left - right) / Math.max(80, height - top - bottom);
    const half = this.wide ? Math.min(2.4, Math.max(1.25, free * 1.4)) : 0.95; // less on a tall phone, or the monkey would be tiny
    const must = [[-half, 0.6, 0], [half, 0.6, 0], [0, this.wide ? 2.05 : 1.95, 0], [0, -0.1, 0.3]].map(([x, y, z]) => new THREE.Vector3(x, y, z).add(STAGE));
    let distance = 3;
    for (; distance < 30; distance += 0.25) {
      cam.position.copy(look).addScaledVector(dir, distance);
      cam.lookAt(look);
      cam.updateMatrixWorld();
      const fits = must.every((m) => { const p = this.project(m.clone()); return p.x > left && p.x < width - right && p.y > top && p.y < height - bottom; });
      if (fits) break;
    }
    const meter = this.project(STAGE.clone().setX(STAGE.x + 1)).x - this.project(STAGE.clone()).x; // in pixels
    for (const m of this.monkeys) m.room = Math.max(0.3, (width - left - right) / 2 / meter - 0.62);
    this.screen.setFog(distance + 1);
    this.home.copy(cam.position);
    this.look.copy(look);
    cam.position.copy(this.at);
    cam.lookAt(this.lookNow);
    cam.updateMatrixWorld();
  }

  private project(at: THREE.Vector3) {
    const p = at.project(this.camera);
    return { x: ((p.x + 1) / 2) * this.screen.width, y: ((1 - p.y) / 2) * this.screen.height, behind: p.z > 1 };
  }

  // ---- Every frame -------------------------------------------------------------------

  private update(now: number, dt: number) {
    const time = now / 1000;
    for (const m of this.monkeys) m.update(now);
    this.landed = this.landed.filter((b) => {
      const t = (now - b.at) / 1000;
      b.m.position.set(b.x, 0.35 - Math.max(0, t - 0.45) * 3, b.z);
      if (t > 1) this.scene.remove(b.m);
      return t <= 1;
    });
    if (this.closeUp) this.rings.forEach((r, i) => {
      r.visible = this.shadows[i].visible = this.monkeys[i].root.visible;
      r.scale.setScalar(1);
      r.position.copy(this.monkeys[i].root.position).setY(0.05);
      this.shadows[i].position.copy(this.monkeys[i].root.position).setY(0.035);
    });
    this.scenery.update(time);
    this.fx.update(now);
    this.lightNow.lerp(this.light, Math.min(1, dt * 1.5));
    this.flashing = Math.max(0, this.flashing - dt * 3);
    this.screen.setTint(this.lightNow.clone().lerp(this.flashColor, this.flashing));
    this.shake = Math.max(0, this.shake - dt * 0.7);
    // Jump when the next shot is far away, as a film would cut, and glide otherwise.
    const glide = this.at.distanceTo(this.home) > 13 ? 1 : Math.min(1, dt * (this.closeUp ? 7 : 5));
    this.at.lerp(this.home, glide);
    this.lookNow.lerp(this.look, glide);
    this.camera.position.copy(this.at);
    this.camera.position.x += this.closeUp ? Math.sin(time * 0.6) * 0.4 : Math.sin(now * 0.09) * this.shake;
    this.camera.position.y += Math.cos(now * 0.11) * this.shake;
    this.camera.lookAt(this.lookNow);
    this.camera.updateMatrixWorld();
    this.scenery.fade(this.camera.position, this.watch, dt);
  }
}

function poseOf(f: Fighter): Pose['kind'] {
  if (f.out) return 'ghost';
  if (f.jet) return 'jet';
  if (f.pound > 0) return 'pound';
  if (f.stun > 0) return f.slipping ? 'slip' : Math.hypot(f.vx, f.vz) > 0.9 ? 'stun' : 'dizzy';
  if (f.swing >= 0) return 'swing';
  if (f.dash > 0) return f.flung ? 'kick' : 'dash';
  return f.act ?? 'run';
}
