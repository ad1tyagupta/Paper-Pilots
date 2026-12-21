// Rival paper planes and sticky-note drones: pooled, steered, shooting.
//  - Red Classic Darts: fast strafing attack runs, then extend and come back.
//  - Yellow Striped Gliders: orbit to the player's flank and lob paper pellets.
//  - Sticky-Note Drones: hover at range, bob, spin their paperclip rotor, plink.
//  - Minions: drones that drop from the Carrier under sticky-note parachutes.
import * as THREE from 'three';
import { ENEMY_STATS, type EnemyKind } from '../config';
import type { Player } from '../flight/player';
import type { Weapons } from '../flight/weapons';
import type { CollisionWorld } from '../game/collision';
import type { Effects } from '../scene/effects';
import type { MaterialBank } from '../scene/materials';
import { buildDrone, type DroneModel } from '../scene/models/drone';
import { buildPlane, type PlaneModel } from '../scene/models/planes';

export interface Enemy {
  kind: EnemyKind;
  golden: boolean;
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fwd: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  hp: number;
  maxHp: number;
  radius: number;
  state: number;
  timer: number;
  fireTimer: number;
  burst: number;
  orbit: number;
  flash: number;
  root: THREE.Object3D;
  halo: THREE.Sprite;
  plane?: PlaneModel;
  drone?: DroneModel;
  seed: number;
}

const POOL: Record<EnemyKind, number> = { dart: 14, glider: 10, drone: 10, minion: 8 };
const UP = new THREE.Vector3(0, 1, 0);

export interface EnemyEvents {
  enemyFired(e: Enemy): void;
  rammed(e: Enemy): void;
}

// A soft coloured rim remains readable against both white tiles and dark desks.
function haloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [stop, opacity] of [[0, 0], [0.33, 0.18], [0.48, 0.6], [0.53, 1], [0.59, 0.55], [1, 0]]) {
    glow.addColorStop(stop, 'rgba(255,255,255,' + opacity + ')');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export class EnemyManager {
  all: Enemy[] = [];
  group = new THREE.Group();
  private d = new THREE.Vector3();
  private t = new THREE.Vector3();
  private n = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private ahead = new THREE.Vector3();

  private gold: THREE.MeshStandardMaterial;
  constructor(private mats: MaterialBank) {
    this.gold = mats.paperRed.clone();
    this.gold.color.setHex(0xffbc17);
    this.gold.emissive.setHex(0x9b5001);
    this.gold.roughness = 0.33;
    this.gold.metalness = 0.48;
    this.gold.onBeforeCompile = mats.paperRed.onBeforeCompile;
    const glow = haloTexture();
    for (const kind of Object.keys(POOL) as EnemyKind[]) {
      for (let i = 0; i < POOL[kind]; i++) {
        const st = ENEMY_STATS[kind];
        let root: THREE.Object3D;
        let plane: PlaneModel | undefined;
        let drone: DroneModel | undefined;
        if (kind === 'dart' || kind === 'glider') {
          plane = buildPlane(kind === 'dart' ? 'rivalDart' : 'rivalGlider', mats, undefined, true);
          plane.root.scale.setScalar(1.34);
          root = plane.root;
        } else {
          drone = buildDrone(mats, kind === 'minion' ? 0.8 : 1);
          root = drone.root;
        }
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glow, color: kind === 'dart' ? 0xff381c : 0xffa000,
          depthWrite: false, toneMapped: false, transparent: true,
        }));
        halo.visible = false;
        root.add(halo);
        root.visible = false;
        this.group.add(root);
        this.all.push({
          kind, golden: false, alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, 1),
          yaw: 0, pitch: 0, roll: 0, hp: st.hp, maxHp: st.hp, radius: st.radius, state: 0, timer: 0, fireTimer: 0, burst: 0,
          orbit: 0, flash: 0, root, plane, drone, halo, seed: Math.random() * 100,
        });
      }
    }
  }

  /** Shows every pooled model once so the renderer can compile all their shaders up front. */
  setAllVisibleForWarmup(v: boolean) {
    for (const e of this.all) {
      e.root.visible = v || e.alive;
      if (v) e.root.position.set(0, -50, 0);
    }
  }

  get aliveCount() {
    let n = 0;
    for (const e of this.all) if (e.alive) n++;
    return n;
  }

  clear() {
    for (const e of this.all) {
      e.alive = false;
      e.root.visible = false;
    }
  }

  spawn(kind: EnemyKind, pos: THREE.Vector3, hpScale = 1, golden = false): Enemy | null {
    const e = this.all.find((x) => x.kind === kind && !x.alive);
    if (!e) return null;
    const st = ENEMY_STATS[kind];
    e.alive = true;
    e.golden = golden && kind === 'dart';
    if (kind === 'dart') {
      e.plane!.mesh.material = e.golden ? this.gold : this.mats.paperRed;
      e.halo.material.color.setHex(e.golden ? 0xffca18 : 0xff381c);
    }
    e.halo.visible = false;
    e.pos.copy(pos);
    e.vel.set(0, 0, 0);
    e.hp = e.maxHp = st.hp * hpScale;
    e.state = 0;
    e.timer = 1 + Math.random() * 2;
    e.fireTimer = 1.5 + Math.random() * 2;
    e.burst = 0;
    e.orbit = Math.random() * Math.PI * 2;
    e.flash = 0;
    e.yaw = Math.atan2(-pos.x, -pos.z);
    e.pitch = 0;
    e.root.visible = true;
    if (e.drone) e.drone.chute.visible = kind === 'minion';
    if (kind === 'minion') e.state = 9; // parachuting
    this.sync(e);
    return e;
  }

  kill(e: Enemy) {
    e.alive = false;
    e.root.visible = false;
  }

  private steer(e: Enemy, dir: THREE.Vector3, rate: number, dt: number) {
    const ty = Math.atan2(dir.x, dir.z);
    const tp = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    let dy = ty - e.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const maxStep = rate * dt;
    const stepY = THREE.MathUtils.clamp(dy, -maxStep, maxStep);
    e.yaw += stepY;
    e.pitch += THREE.MathUtils.clamp(tp - e.pitch, -maxStep, maxStep);
    e.pitch = THREE.MathUtils.clamp(e.pitch, -0.9, 0.9);
    e.roll += (THREE.MathUtils.clamp(-stepY / Math.max(1e-4, dt) * 0.45, -1.1, 1.1) - e.roll) * (1 - Math.exp(-5 * dt));
    const cp = Math.cos(e.pitch);
    e.fwd.set(Math.sin(e.yaw) * cp, Math.sin(e.pitch), Math.cos(e.yaw) * cp);
  }

  private avoid(e: Enemy, world: CollisionWorld, dir: THREE.Vector3) {
    // look ahead; if a wall is coming, climb and turn
    this.ahead.copy(e.pos).addScaledVector(e.fwd, 7);
    const t = world.segment(e.pos, this.ahead, 0.6);
    if (t < 1) {
      dir.y += 0.9;
      this.n.crossVectors(e.fwd, UP);
      dir.addScaledVector(this.n, Math.sin(e.seed) > 0 ? 0.8 : -0.8);
      dir.normalize();
    }
    if (e.pos.y < 3) dir.y += 0.6;
    if (e.pos.y > 14.2) dir.y -= 0.6;
    dir.normalize();
  }

  private sync(e: Enemy) {
    e.root.position.copy(e.pos);
    if (e.plane) {
      this.e.set(-e.pitch, e.yaw, 0, 'YXZ');
      e.root.quaternion.setFromEuler(this.e);
      e.plane.body.rotation.z = e.roll;
    } else {
      e.root.rotation.set(0, e.yaw, 0);
    }
  }

  update(dt: number, time: number, player: Player, world: CollisionWorld, weapons: Weapons, fx: Effects, ev: EnemyEvents, difficulty: number) {
    const pp = player.pos;
    const rivalSpeed = player.cruiseSpeed * 0.8;
    for (const e of this.all) {
      if (!e.alive) continue;
      e.flash = Math.max(0, e.flash - dt);
      e.fireTimer -= dt;
      e.timer -= dt;
      const toP = this.t.subVectors(pp, e.pos);
      const dist = toP.length();

      if (e.kind === 'dart') {
        if (e.state === 0) {
          // attack run with lead
          this.d.copy(pp).addScaledVector(player.vel, Math.min(1.2, dist / 45)).sub(e.pos).normalize();
          this.avoid(e, world, this.d);
          this.steer(e, this.d, 1.9 + difficulty * 0.15, dt);
          const facing = e.fwd.dot(toP.normalize());
          if (facing > 0.95 && dist < 32 && e.fireTimer <= 0 && player.alive) {
            e.burst = 3;
            e.fireTimer = 1.7 - Math.min(0.6, difficulty * 0.12);
          }
          if (dist < 6.5) { e.state = 1; e.timer = 1.6 + Math.random(); e.orbit = Math.random() * Math.PI * 2; }
        } else {
          this.d.set(Math.cos(e.orbit), 0.25, Math.sin(e.orbit));
          this.avoid(e, world, this.d);
          this.steer(e, this.d, 1.6, dt);
          if (e.timer <= 0) e.state = 0;
        }
        if (e.burst > 0 && Math.floor(time * 12) !== Math.floor((time - dt) * 12)) {
          e.burst--;
          this.ahead.copy(e.pos).addScaledVector(e.fwd, 0.8);
          weapons.fire('enemy', this.ahead, e.fwd, 30, player.bulletDamage, 1.4);
          ev.enemyFired(e);
        }
        e.vel.copy(e.fwd).multiplyScalar(rivalSpeed);
      } else if (e.kind === 'glider') {
        e.orbit += dt * 0.45;
        this.d.set(Math.cos(e.orbit) * 13, 3.5 + Math.sin(e.orbit * 2) * 2, Math.sin(e.orbit) * 13).add(pp).sub(e.pos);
        const far = this.d.length();
        this.d.normalize();
        if (far < 3) this.d.copy(e.fwd);
        this.avoid(e, world, this.d);
        this.steer(e, this.d, 1.5, dt);
        if (e.fireTimer <= 0 && dist < 30 && player.alive) {
          e.fireTimer = 1.5 - Math.min(0.5, difficulty * 0.1);
          this.ahead.copy(pp).addScaledVector(player.vel, dist / 24).sub(e.pos).normalize();
          weapons.fire('enemy', e.pos, this.ahead, 24, player.bulletDamage, 1.8);
          ev.enemyFired(e);
        }
        e.vel.copy(e.fwd).multiplyScalar(rivalSpeed);
      } else {
        // drones + minions
        if (e.state === 9) {
          // parachute down from the Carrier
          e.vel.set(Math.sin(time + e.seed) * 0.8, -2.4, Math.cos(time * 0.7 + e.seed) * 0.8);
          if (e.timer <= -1.8 || e.pos.y < 6) {
            e.state = 0;
            e.drone!.chute.visible = false;
            fx.emit('confetti', e.pos, 8);
          }
          e.yaw = Math.atan2(toP.x, toP.z);
        } else {
          this.d.copy(e.pos).sub(pp);
          this.d.y = 0;
          if (this.d.lengthSq() < 0.01) this.d.set(1, 0, 0);
          this.d.normalize().multiplyScalar(e.kind === 'minion' ? 8 : 11);
          this.d.add(pp);
          this.d.y = THREE.MathUtils.clamp(pp.y + 2 + Math.sin(time * 1.3 + e.seed) * 1.5, 4, 17);
          this.d.sub(e.pos);
          const want = Math.min(ENEMY_STATS[e.kind].hoverSpeed, this.d.length() * 1.2);
          this.d.normalize().multiplyScalar(want);
          e.vel.lerp(this.d, 1 - Math.exp(-2 * dt));
          const ty = Math.atan2(toP.x, toP.z);
          let dy = ty - e.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          e.yaw += dy * Math.min(1, dt * 3);
          if (e.fireTimer <= 0 && dist < 26 && player.alive) {
            e.fireTimer = (e.kind === 'minion' ? 2.4 : 2.0) - Math.min(0.6, difficulty * 0.1);
            this.ahead.copy(toP).normalize();
            weapons.fire('enemy', e.pos, this.ahead, 17, player.bulletDamage, 2.2);
            ev.enemyFired(e);
          }
        }
        e.drone!.rotor.rotation.y += dt * 22;
        e.drone!.body.position.y = Math.sin(time * 3 + e.seed) * 0.12;
        e.drone!.body.rotation.z = Math.sin(time * 2 + e.seed) * 0.08;
      }

      e.pos.addScaledVector(e.vel, dt);
      world.resolveSphere(e.pos, e.radius * 0.8, this.n);

      // ram the player
      if (player.alive && e.pos.distanceToSquared(pp) < (e.radius + 0.6) ** 2) {
        ev.rammed(e);
        this.n.subVectors(e.pos, pp).normalize();
        e.pos.addScaledVector(this.n, 1.5);
      }
      if (e.golden && Math.random() < dt * 22) fx.emit('spark', e.pos, 1);
      e.halo.visible = e.golden || dist > 12;
      if (e.halo.visible) {
        e.halo.material.opacity = e.golden ? 0.68 : THREE.MathUtils.smoothstep(dist, 12, 28);
        e.halo.scale.setScalar(Math.max(3.8, dist * 0.069) / e.root.scale.x);
      }
      // damage flash: pulse scale
      const s = e.flash > 0 ? 1 + e.flash * 0.6 : 1;
      if (e.plane) e.plane.body.scale.setScalar(s);
      else e.drone!.body.scale.setScalar((e.kind === 'minion' ? 0.8 : 1) * s);
      this.sync(e);
    }
    // separation
    for (let i = 0; i < this.all.length; i++) {
      const a = this.all[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.all.length; j++) {
        const b = this.all[j];
        if (!b.alive) continue;
        this.d.subVectors(a.pos, b.pos);
        const l2 = this.d.lengthSq();
        if (l2 < 4 && l2 > 1e-6) {
          const l = Math.sqrt(l2);
          this.d.multiplyScalar(((2 - l) * 0.5) / l);
          a.pos.add(this.d);
          b.pos.sub(this.d);
        }
      }
    }
  }
}
