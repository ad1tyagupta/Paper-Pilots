// Pooled projectiles drawn with instanced meshes: player staples/pellets/tacks,
// homing paperclips, enemy paper pellets and the Carrier's red-tipped darts.
import * as THREE from 'three';
import type { CollisionWorld } from '../game/collision';
import type { Effects } from '../scene/effects';
import { merge, paperclipGeometry, placed } from '../scene/geometry';
import type { MaterialBank } from '../scene/materials';

export type ShotKind = 'player' | 'homing' | 'enemy' | 'rocket';

export interface Homable { pos: THREE.Vector3; alive: boolean }

export interface Shot {
  active: boolean;
  kind: ShotKind;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
  pierce: number;
  target: Homable | null;
  lastHit: unknown;
  color: THREE.Color;
  turn: number;
  age: number;
  wallTime: number;
  pass: 'fresh' | 'near' | 'dodged';
}

// Measure separation in the missile's moving frame, from its tail to its tip.
// The collision radius is added to the target's own radius.
const axis = new THREE.Line3();
const sweep = new THREE.Ray();
const end = new THREE.Vector3(), nearest = new THREE.Vector3();
const tip = new THREE.Vector3();
const ROCKET_NOSE = 1.2;

export function missileContact(rocket: Shot, from: THREE.Vector3, to: THREE.Vector3, radius: number) {
  const limit = (radius + 0.16) ** 2;
  axis.start.copy(rocket.vel).setLength(-0.65);
  axis.end.copy(rocket.vel).setLength(ROCKET_NOSE - 0.16);
  sweep.origin.subVectors(from, rocket.prev);
  end.lerpVectors(from, to, rocket.wallTime).sub(rocket.pos);
  sweep.direction.subVectors(end, sweep.origin);
  const lengthSq = sweep.direction.lengthSq();
  if (lengthSq > 1e-10) {
    sweep.direction.normalize();
    const d2 = sweep.distanceSqToSegment(axis.start, axis.end, nearest);
    if (nearest.distanceToSquared(sweep.origin) <= lengthSq) return d2 <= limit;
  }
  return axis.closestPointToPoint(end, true, nearest).distanceToSquared(end) <= limit;
}

const CAP: Record<ShotKind, number> = { player: 220, homing: 24, enemy: 220, rocket: 48 };

function tint(g: THREE.BufferGeometry, color: number) {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  n.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return n;
}

/** Soft tracer streak: bright head at the top of the canvas fading to a clear tail. */
function tracerTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(32, 128);
  for (let y = 0; y < 128; y++) {
    const along = 1 - y / 127; // 1 at head
    const head = Math.min(1, (1 - along) * 14); // quick fade-in at the very tip
    for (let x = 0; x < 32; x++) {
      const across = (x - 15.5) / 15.5;
      const core = Math.exp(-across * across * 18);
      const halo = Math.exp(-across * across * 4) * 0.45;
      const a = Math.min(1, (core + halo) * Math.pow(along, 1.6) * head);
      const i = (y * 32 + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 200 + core * 55;
      img.data[i + 2] = 120 + core * 135;
      img.data[i + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const GLOW: Record<ShotKind, { len: number; width: number; color: number }> = {
  player: { len: 3.4, width: 1.25, color: 0xffda83 },
  homing: { len: 1.6, width: 0.8, color: 0xbfe6ff },
  enemy: { len: 1.8, width: 1.5, color: 0xff8a3c },
  rocket: { len: 3.6, width: 3.2, color: 0xff7426 },
};

export class Weapons {
  /** One additive draw for every shot's glowing tracer. */
  glow: THREE.InstancedMesh;
  private gs = new THREE.Vector3();
  private gc = new THREE.Color();
  shots: Record<ShotKind, Shot[]> = { player: [], homing: [], enemy: [], rocket: [] };
  meshes: Record<ShotKind, THREE.InstancedMesh>;
  group = new THREE.Group();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);
  private z = new THREE.Vector3(0, 0, 1);
  private d = new THREE.Vector3();
  private v = new THREE.Vector3();
  private spin = new THREE.Quaternion();

  constructor(mats: MaterialBank) {
    // a paper bullet: a tightly rolled paper tube with a folded, pointed tip
    const bullet = merge([
      new THREE.CylinderGeometry(0.095, 0.1, 0.42, 7).rotateX(Math.PI / 2),
      placed(new THREE.ConeGeometry(0.095, 0.24, 7), [0, 0, 0.33], [Math.PI / 2, 0, 0]),
      placed(new THREE.CylinderGeometry(0.06, 0.1, 0.05, 7), [0, 0, -0.235], [Math.PI / 2, 0, 0]),
    ]);
    bullet.scale(1.3, 1.3, 1.65); // read clearly at combat range
    const paperMap = (mats.paperWhite as THREE.MeshStandardMaterial).map;
    const playerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: paperMap, roughness: 0.85, flatShading: true, emissive: 0x3a362e });
    const clip = paperclipGeometry(0.55, 0.16, 0.03).rotateY(Math.PI / 2);
    const pellet = new THREE.IcosahedronGeometry(0.2, 0);
    const rocket = merge([
      tint(new THREE.CylinderGeometry(0.09, 0.09, 0.9, 6).rotateX(Math.PI / 2), 0xf3ead6),
      tint(placed(new THREE.ConeGeometry(0.11, 0.35, 6), [0, 0, 0.6], [Math.PI / 2, 0, 0]), 0xd8392b),
      tint(placed(new THREE.BoxGeometry(0.4, 0.02, 0.2), [0, 0, -0.38]), 0xd8392b),
      tint(placed(new THREE.BoxGeometry(0.02, 0.4, 0.2), [0, 0, -0.38]), 0xd8392b),
    ]);
    rocket.scale(1.75, 1.75, 1.55);
    const enemyMat = new THREE.MeshStandardMaterial({ color: 0xfff1b0, roughness: 0.8, emissive: 0x4a3510, flatShading: true });
    this.meshes = {
      player: new THREE.InstancedMesh(bullet, playerMat, CAP.player),
      homing: new THREE.InstancedMesh(clip, mats.metal, CAP.homing),
      enemy: new THREE.InstancedMesh(pellet, enemyMat, CAP.enemy),
      rocket: new THREE.InstancedMesh(rocket, mats.vertexMatte, CAP.rocket),
    };
    const plane = new THREE.PlaneGeometry(0.34, 1).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    const tracer = merge([plane, plane.clone().rotateZ(Math.PI / 2)]);
    const glowMat = new THREE.MeshBasicMaterial({ map: tracerTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.glow = new THREE.InstancedMesh(tracer, glowMat, CAP.player + CAP.homing + CAP.enemy + CAP.rocket);
    this.glow.count = 0;
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 2;
    this.glow.setColorAt(0, new THREE.Color(1, 1, 1));
    this.group.add(this.glow);
    for (const k of Object.keys(this.meshes) as ShotKind[]) {
      const im = this.meshes[k];
      im.count = 0;
      im.frustumCulled = false;
      im.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(im);
      for (let i = 0; i < CAP[k]; i++)
        this.shots[k].push({ active: false, kind: k, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, damage: 1, pierce: 0, target: null, lastHit: null, color: new THREE.Color(1, 1, 1), turn: 0, age: 0, pass: 'fresh', wallTime: 1 });
    }
  }

  private alloc(kind: ShotKind): Shot | null {
    const arr = this.shots[kind];
    for (let i = 0; i < arr.length; i++) if (!arr[i].active) return arr[i];
    return null;
  }

  fire(kind: ShotKind, pos: THREE.Vector3, dir: THREE.Vector3, speed: number, damage: number, life = 1.6, color = 0xffffff, target: Homable | null = null, pierce = 0, turn = 0) {
    const s = this.alloc(kind);
    if (!s) return null;
    s.active = true;
    s.pos.copy(pos);
    s.prev.copy(pos);
    s.vel.copy(dir).normalize().multiplyScalar(speed);
    s.life = life;
    s.damage = damage;
    s.pierce = pierce;
    s.target = target;
    s.lastHit = null;
    s.color.setHex(color);
    s.turn = turn;
    s.age = 0;
    s.pass = 'fresh';
    s.wallTime = 1;
    return s;
  }

  clear() {
    for (const k of Object.keys(this.shots) as ShotKind[]) for (const s of this.shots[k]) s.active = false;
  }

  update(dt: number, world: CollisionWorld, fx: Effects, homingFallback: (from: THREE.Vector3) => Homable | null) {
    for (const k of Object.keys(this.shots) as ShotKind[]) {
      for (const s of this.shots[k]) {
        if (!s.active) continue;
        s.life -= dt;
        s.age += dt;
        if (s.life <= 0) { s.active = false; continue; }
        // homing steer
        if (s.turn > 0) {
          if (k === 'homing' && (!s.target || !s.target.alive)) s.target = homingFallback(s.pos);
          if (s.target && s.target.alive) {
            const sp = s.vel.length();
            this.d.subVectors(s.target.pos, s.pos).normalize().multiplyScalar(sp);
            s.vel.lerp(this.d, Math.min(1, s.turn * dt)).setLength(sp);
          }
        }
        s.prev.copy(s.pos);
        s.pos.addScaledVector(s.vel, dt);
        if (k === 'rocket') {
          // Stop at the nose, but allow a nearer interception before the wall.
          tip.copy(s.vel).setLength(ROCKET_NOSE).add(s.pos);
          const t = world.segment(s.prev, tip, 0.13);
          if (t < 1) {
            const travel = s.prev.distanceTo(s.pos);
            s.wallTime = Math.max(0, t - (1 - t) * ROCKET_NOSE / Math.max(travel, 1e-6));
            s.pos.lerpVectors(s.prev, s.pos, s.wallTime);
          }
        } else {
          const t = world.segment(s.prev, s.pos, 0.05);
          if (t < 1) {
            s.pos.lerpVectors(s.prev, s.pos, t);
            fx.emit(k === 'enemy' ? 'paper' : 'spark', s.pos, 3);
            s.active = false;
          }
        }
      }
    }
  }

  // Draw survivors only, after player and projectile collisions are resolved.
  syncMeshes(dt: number, fx: Effects) {
    let gn = 0;
    for (const k of Object.keys(this.shots) as ShotKind[]) {
      const gl = GLOW[k];
      const im = this.meshes[k];
      let n = 0;
      for (const s of this.shots[k]) {
        if (!s.active) continue;
        if (s.wallTime < 1) {
          tip.copy(s.vel).setLength(ROCKET_NOSE).add(s.pos);
          fx.explosion(tip);
          s.active = false;
          continue;
        }
        if (k === 'rocket') {
          this.d.copy(s.vel).normalize().multiplyScalar(-0.76).add(s.pos);
          fx.emit('exhaust', this.d, 2);
          if (Math.random() < dt * 46) fx.emit('trail', this.d, 1);
        }
        this.v.copy(s.vel).normalize();
        this.q.setFromUnitVectors(this.z, this.v);
        if (k === 'homing') this.q.multiply(this.spin.setFromAxisAngle(this.z, s.life * 20));
        this.m.compose(s.pos, this.q, this.s);
        im.setMatrixAt(n, this.m);
        if (k === 'player') im.setColorAt(n, s.color);
        n++;
        // tracer grows out of the muzzle over the first few frames
        this.gs.set(gl.width, gl.width, Math.max(0.05, Math.min(gl.len, s.vel.length() * s.age)));
        this.m.compose(k === 'rocket' ? this.d : s.pos, this.q, this.gs);
        this.glow.setMatrixAt(gn, this.m);
        this.gc.setHex(gl.color);
        this.glow.setColorAt(gn, this.gc);
        gn++;
      }
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (k === 'player' && im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    this.glow.count = gn;
    this.glow.instanceMatrix.needsUpdate = true;
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
  }
}
