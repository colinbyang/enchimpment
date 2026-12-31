import * as THREE from 'three';
import { facet, retro, type RetroMaterial } from './retro.ts';

// Shapes and materials are shared, because effects are created constantly.
const SHAPE = {
  box: facet(new THREE.BoxGeometry(1, 1, 1)),
  rock: facet(new THREE.DodecahedronGeometry(0.5)),
  ball: facet(new THREE.IcosahedronGeometry(0.5)),
  ring: facet(new THREE.TorusGeometry(0.5, 0.07, 4, 12).rotateX(Math.PI / 2)),
  tube: facet(new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, true).translate(0, 0.5, 0)),
  coin: facet(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 7)),
  arc: facet(new THREE.RingGeometry(0.5, 1, 14, 1, Math.PI / 2 - 2, 4).rotateX(Math.PI / 2)), // the path of a swing
};
const materials = new Map<string, RetroMaterial>();
function paint(color: string, opacity = 1, glow = true): RetroMaterial {
  const key = `${color} ${opacity} ${glow}`;
  if (!materials.has(key)) {
    const m = retro({ color, opacity, glow });
    m.side = THREE.DoubleSide;
    materials.set(key, m);
  }
  return materials.get(key)!;
}

const rand = (spread: number) => (Math.random() - 0.5) * spread;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

interface Live { object: THREE.Object3D; start: number; ms: number; step: (t: number) => void }

/** Short-lived 3D effects. Each is an object plus a function that poses it for a time from 0 to 1. */
export class Effects {
  readonly group = new THREE.Group();
  private live: Live[] = [];

  private run(object: THREE.Object3D, delay: number, ms: number, step: (t: number) => void) {
    object.visible = false;
    this.group.add(object);
    this.live.push({ object, start: performance.now() + delay, ms, step });
  }

  update(now: number) {
    this.live = this.live.filter((e) => {
      const t = (now - e.start) / e.ms;
      if (t < 0) return true;
      if (t >= 1) { this.group.remove(e.object); return false; }
      e.object.visible = true;
      e.step(t);
      return true;
    });
  }

  clear() { this.live = []; this.group.clear(); }

  // ---- Building blocks ---------------------------------------------------------

  private mesh(shape: keyof typeof SHAPE, material: RetroMaterial, parent?: THREE.Object3D) {
    const m = new THREE.Mesh(SHAPE[shape], material);
    parent?.add(m);
    return m;
  }

  /** Bits thrown up and pulled back down. */
  chunks(at: THREE.Vector3, color: string, count: number, force = 1, delay = 0, shape: 'box' | 'rock' | 'ball' | 'coin' = 'box') {
    for (let i = 0; i < count; i++) {
      const m = this.mesh(shape, paint(color, 1, shape !== 'rock'));
      const size = 0.07 + Math.random() * 0.13;
      const from = at.clone().add(new THREE.Vector3(rand(0.5), 0.1, rand(0.5)));
      const speed = new THREE.Vector3(rand(3.2), 2.4 + Math.random() * 2.6, rand(3.2)).multiplyScalar(force);
      const spin = rand(20);
      this.run(m, delay + Math.random() * 50, 700, (t) => {
        const s = t * 0.7;
        m.position.copy(from).addScaledVector(speed, s);
        m.position.y = Math.max(at.y + 0.04, m.position.y - 6 * s * s);
        m.rotation.set(spin * s, spin * s * 0.7, 0);
        m.scale.setScalar(size * (t > 0.7 ? (1 - t) / 0.3 : 1));
      });
    }
  }

  /** A flat ring racing outward along the ground. */
  shockwave(at: THREE.Vector3, color: string, size = 1.6, delay = 0) {
    const ring = this.mesh('ring', paint(color, 0.8));
    ring.position.copy(at).y += 0.08;
    this.run(ring, delay, 480, (t) => {
      const s = easeOut(t) * size;
      ring.scale.set(s, 1.6 * (1 - t) + 0.05, s);
    });
  }

  /** Puffs that swell, drift up and shrink away. */
  smoke(at: THREE.Vector3, color: string, count: number, delay = 0, spread = 0.7) {
    for (let i = 0; i < count; i++) {
      const m = this.mesh('ball', paint(color, 1, false));
      const from = at.clone().add(new THREE.Vector3(rand(spread), 0.12, rand(spread)));
      const drift = new THREE.Vector3(rand(0.8), 0.5 + Math.random() * 0.5, rand(0.8));
      const size = 0.25 + Math.random() * 0.25;
      this.run(m, delay + Math.random() * 120, 800, (t) => {
        m.position.copy(from).addScaledVector(drift, easeOut(t));
        m.scale.setScalar(size * Math.sin(Math.min(1, t * 0.85 + 0.15) * Math.PI));
      });
    }
  }

  /** Mushroom spores: fine golden grains that burst out, hang in the air and sift down, over a faint haze. */
  powder(at: THREE.Vector3, grains: number, spread: number) {
    for (let i = 0; i < grains; i++) {
      const haze = i % 6 === 0;
      const m = this.mesh('ball', paint(haze ? '#d9bd78' : '#f0d684', haze ? 0.22 : 0.95));
      const from = at.clone().add(new THREE.Vector3(rand(spread * 0.5), 0.15 + Math.random() * spread, rand(spread * 0.5)));
      const drift = new THREE.Vector3(rand(spread * 1.6), 0.25 + Math.random() * 0.4, rand(spread * 1.6));
      const size = haze ? 0.2 + Math.random() * 0.14 : 0.018 + Math.random() * 0.026;
      this.run(m, Math.random() * 80, 700 + Math.random() * 400, (t) => {
        m.position.copy(from).addScaledVector(drift, easeOut(t));
        m.position.y = Math.max(0.03, m.position.y - t * t * 0.8);
        m.scale.setScalar(size * (haze ? Math.sin(Math.min(1, t * 0.85 + 0.15) * Math.PI) : t > 0.8 ? (1 - t) * 5 : 1));
      });
    }
  }

  private column(at: THREE.Vector3, color: string, height: number, width: number, ms: number, delay = 0) {
    const m = this.mesh('tube', paint(color, 0.45));
    m.position.copy(at);
    this.run(m, delay, ms, (t) => {
      const w = width * (t < 0.2 ? t / 0.2 : (1 - t) / 0.8);
      m.scale.set(w, height, w);
      m.rotation.y = t * 5;
    });
  }

  // ---- What happens in a brawl ---------------------------------------------------

  /** A quick pale sweep showing how far a slap reaches. */
  swoosh(at: THREE.Vector3, facing: number, reach: number, color: string, ms: number) {
    const arc = this.mesh('arc', paint(color, 0.3));
    arc.position.copy(at).y += 0.45;
    arc.rotation.y = facing;
    this.run(arc, ms * 0.3, ms * 0.4, (t) => arc.scale.setScalar(reach * (0.9 + t * 0.1)));
  }

  /** Dust where a dash starts, and speed lines along its path. */
  dash(at: THREE.Vector3, angle: number, color: string) {
    this.smoke(at, '#f3e7cf', 4, 0, 0.4);
    const ahead = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const across = new THREE.Vector3(ahead.z, 0, -ahead.x);
    for (const side of [-1, 0, 1]) {
      const line = this.mesh('box', paint(side ? '#ffffff' : color, 0.6));
      line.rotation.y = angle;
      const from = at.clone().addScaledVector(across, side * 0.24);
      from.y += side ? 0.3 : 0.55;
      this.run(line, 30, 300, (t) => {
        const front = easeOut(Math.min(1, t * 1.6)) * 1.5;
        const back = easeOut(t) * 1.5;
        line.position.copy(from).addScaledVector(ahead, (front + back) / 2);
        line.scale.set(0.05, 0.05, Math.max(0.01, front - back + 0.1));
      });
    }
  }

  /** `power` runs from about 0.5 for a tap to 2 for a monster hit. */
  bonk(at: THREE.Vector3, power: number) {
    const middle = at.clone();
    middle.y += 0.5;
    this.shockwave(middle, '#ffffff', 1 + power);
    this.chunks(middle, '#ffe14a', Math.round(3 + power * 5), 0.6 + power * 0.4);
    this.smoke(at, '#f3e7cf', Math.round(1 + power * 2));
  }

  /** Someone turning into a ghost. */
  lost(at: THREE.Vector3, color: string) {
    this.column(at, '#ffffff', 5, 0.5, 500);
    this.shockwave(at, '#ffffff', 2.6);
    this.shockwave(at, color, 4, 110);
    this.chunks(at, color, 14, 1.8);
    this.chunks(at, '#ffffff', 10, 1.5);
  }

  /** Sparkles around someone casting. */
  cast(at: THREE.Vector3, color: string) {
    this.shockwave(at, color, 1.7);
    this.chunks(at, color, 9, 1);
    this.column(at, color, 1.7, 0.7, 380);
  }

  impact(at: THREE.Vector3) {
    this.shockwave(at, '#ffd05a', 2.6);
    this.shockwave(at, '#ff6a3a', 3.4, 90);
    for (const [color, count, force] of [['#8d8478', 16, 1.6], ['#6d655c', 12, 1.1]] as const) this.chunks(at, color, count, force, 0, 'rock');
    this.chunks(at, '#ffb03a', 8, 1.3);
    this.smoke(at, '#6a5a78', 8, 0, 1.4);
  }

  /** A jetpack landing. */
  /** Dust rolling outward as far as a ground pound reaches. */
  stomp(at: THREE.Vector3, radius: number) {
    this.shockwave(at, '#c9b8a4', radius * 2);
    this.smoke(at, '#c9b8a4', 8, 0, 0.6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.smoke(new THREE.Vector3(at.x + Math.sin(a) * radius * 0.75, at.y, at.z + Math.cos(a) * radius * 0.75), i % 2 ? '#c9b8a4' : '#a8957f', 2, 60, 0.4);
    }
  }

  crash(at: THREE.Vector3) {
    this.shockwave(at, '#ffffff', 4.4);
    this.shockwave(at, '#ffcf33', 5.4, 80);
    this.column(at, '#ffb03a', 4, 1.2, 420);
    this.chunks(at, '#6b5140', 20, 2, 0, 'rock');
    this.chunks(at, '#8a5a34', 10, 1.7);
    this.chunks(at, '#fff6e6', 8, 1.5);
    this.smoke(at, '#c9b8a4', 14, 0, 2.6);
  }

  /** A vine that whips out to someone and shrinks back with them. */
  vine(from: THREE.Vector3, to: THREE.Vector3) {
    const long = from.distanceTo(to);
    for (let i = 0; i < 9; i++) {
      const spot = (k: number) => from.clone().lerp(to, k / 9).setY(0.75 + Math.sin((k / 9) * Math.PI) * 0.35 + (k % 2) * 0.1);
      const [a, b] = [spot(i), spot(i + 1)];
      const piece = this.mesh('box', paint(i % 2 ? '#4f8a35' : '#7dc24a'));
      piece.lookAt(b.clone().sub(a));
      const middle = a.lerp(b, 0.5);
      this.run(piece, 0, 420, (t) => { const left = 1 - t * t; piece.position.copy(from).setY(0.75).lerp(middle, left); piece.scale.set(0.1, 0.1, (long / 9) * 1.1 * left + 0.01); });
    }
  }

  /** A jagged bolt between two points. */
  bolt(from: THREE.Vector3, to: THREE.Vector3) {
    let last = from.clone();
    for (let i = 1; i <= 6; i++) {
      const next = from.clone().lerp(to, i / 6);
      if (i < 6) next.add(new THREE.Vector3(rand(0.5), rand(0.5), rand(0.5)));
      const line = this.mesh('box', paint(i % 2 ? '#ffffff' : '#ffef5a'));
      line.position.copy(last).lerp(next, 0.5);
      line.lookAt(next);
      const long = last.distanceTo(next);
      this.run(line, 0, 260, (t) => { const w = 0.09 * (Math.sin(t * 40) > -0.3 ? 1 - t : 0.01); line.scale.set(w, w, long); });
      last = next;
    }
  }

  confetti(at: THREE.Vector3) {
    for (const color of ['#ff4d4d', '#3f8cff', '#ffcf33', '#c266ff', '#3fbf5a']) this.chunks(at, color, 7, 1.7, Math.random() * 300);
  }
}
