// Wave 5 boss: THE CEO'S CARDBOARD CARRIER. Pursues the pilot,
// telegraphs rocket volleys and dart barrages with warning
// signs, and calls at most two escorts. Pods must go first.
import * as THREE from 'three';
import { BOSS } from '../config';
import type { Player } from '../flight/player';
import type { Weapons } from '../flight/weapons';
import type { Effects } from '../scene/effects';
import type { MaterialBank } from '../scene/materials';
import { buildBoss, type BossModel } from '../scene/models/boss';
import type { TextureBank } from '../scene/textures';
import type { EnemyManager } from './enemies';

export type BossHit = { part: 'pod'; index: number } | { part: 'body' | 'engine' };

export interface BossEvents {
  telegraph(kind: 'rockets' | 'barrage' | 'ram'): void;

  fired(): void;
}

const MISSILE_SPEED_SCALE = 2.5;

const BODY_SPHERES: [number, number, number, number][] = [
  [0, 0, 4.4, 1.5], [0, 0.2, 1.8, 1.7], [0, 0, -0.9, 1.6], [0, 0.3, -3.6, 1.5],
  [-3.4, 0.4, 1.0, 1.4], [3.4, 0.4, 1.0, 1.4], [-7.4, 0.8, 0.5, 1.1], [7.4, 0.8, 0.5, 1.1],
  [-10.4, 0.95, 0.3, 1.0], [10.4, 0.95, 0.3, 1.0], [0, 2.0, -4.3, 1.3],
];

export class Boss {
  model: BossModel;
  alive = false;
  pos = new THREE.Vector3();
  fwd = new THREE.Vector3(0, 0, 1);
  readonly vel = new THREE.Vector3();
  private readonly speed = 5.18;
  hp = BOSS.bodyHp;
  maxHp = BOSS.bodyHp;
  podHp = [0, 0, 0, 0];
  readonly targets = Array.from({ length: 4 }, () => ({
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), alive: false,
  }));
  podMax = BOSS.podHp;
  private bank = 0;
  private attackTimer = 3;
  private telegraphT = 0;
  private pending: 'rockets' | 'barrage' | null = null;
  private volley = 0;
  private volleyTimer = 0;
  private attackIdx = 0;
  private flash = 0;
  private dying = false;
  private scaleHp = 1;
  private escortsSent = 0;
  private escortDelay = 0;
  private ram: 'turn' | 'charge' | 'recover' = 'recover';
  private ramTimer = 0;
  private ramGoal = new THREE.Vector3();
  private engineLights = new THREE.Group();
  readonly engines = [-3.4, 3.4].map(x => ({
    x, pos: new THREE.Vector3(), vel: new THREE.Vector3(), alive: false,
  }));
  readonly exposedTargets = [this, ...this.engines];

  get warning() {
    if (this.ram === 'turn') return 'RAM INCOMING! BANK AWAY';
    if (this.ram === 'charge') return 'DODGE THE CARRIER!';
    if (this.pending === 'rockets') return 'MISSILE LOCK! TURN SHARPLY';
    if (this.pending) return 'BARRAGE! CHANGE ALTITUDE';
    return '';
  }
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(mats: MaterialBank, tex: TextureBank) {
    this.model = buildBoss(mats, tex);
    const ring = new THREE.TorusGeometry(0.92, 0.095, 6, 28);
    const amber = new THREE.MeshBasicMaterial({ color: 0xffb11c, toneMapped: false });
    for (const {x} of this.engines) {
      for (const z of [-0.82, 2.96]) {
        const light = new THREE.Mesh(ring, amber);
        light.position.set(x, 0.2, z);
        this.engineLights.add(light);
      }
    }
    this.model.root.add(this.engineLights);
    this.engineLights.visible = false;
    this.model.root.visible = false;
  }

  get totalHp() {
    return this.hp + this.podHp.reduce((s, v) => s + Math.max(0, v), 0);
  }
  get totalMax() {
    return this.maxHp + this.podMax * 4;
  }
  get podsAlive() {
    let count = 0;
    for (const hp of this.podHp) if (hp > 0) count++;
    return count;
  }
  get isDying() {
    return this.dying;
  }

  spawn(hpScale = 1) {
    this.scaleHp = hpScale;
    this.escortsSent = this.escortDelay = this.ramTimer = 0;
    this.ram = 'recover';
    this.engineLights.visible = false;
    this.volleyTimer = 0;
    this.alive = true;
    this.dying = false;
    this.maxHp = this.hp = BOSS.bodyHp * hpScale;
    this.podMax = BOSS.podHp * hpScale;
    this.podHp = [this.podMax, this.podMax, this.podMax, this.podMax];
    this.model.wing.position.set(0,0,0);
    this.model.wing.rotation.set(0,0,0);
    for (const [i, prop] of this.model.props.entries()) {
      prop.position.set(i ? 3.4 : -3.4, 0.2, 3.6);
      prop.rotation.set(0,0,0);
    }
    this.model.pods.forEach((p) => (p.visible = true));
    this.bank = 0;
    this.attackIdx = 0;
    this.flash = 0;
    this.model.body.scale.setScalar(1);
    this.model.podMaterial.emissiveIntensity = 0;
    for (const w of this.model.warnings) w.visible = false;
    this.attackTimer = 3.5;
    this.pending = null;
    this.volley = 0;
    this.model.root.visible = true;
    this.model.root.rotation.set(0, 0, 0);
    this.pos.set(52, 10.5, 27);
    this.fwd.set(0, 0, -1);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    this.syncPose(0, 0);

  }

  hide() {
    this.alive = false;
    this.dying = false;
    this.model.root.visible = false;
  }

  private pursue(dt: number, player: Player) {
    const speed = this.speed * (this.podsAlive <= 2 ? 1.2 : 1);
    // Lead a distant pilot, but let a close pass beat the carrier's turn.
    const lead = Math.min(1.6, this.pos.distanceTo(player.pos) / 32);
    const goal = this.tmp.copy(player.pos).addScaledVector(player.vel, lead);
    if (!player.alive) goal.set(0, 10, 0);
    // Leave enough room for the wings and a full turn near office walls.
    goal.x = THREE.MathUtils.clamp(goal.x, -48, 48);
    goal.z = THREE.MathUtils.clamp(goal.z, -28, 28);
    goal.y = THREE.MathUtils.clamp(goal.y + 1.2, 9, 11.7);
    this.dir.subVectors(goal, this.pos);
    const yaw = Math.atan2(this.fwd.x, this.fwd.z);
    const delta = Math.atan2(this.dir.x, this.dir.z) - yaw;
    const turn = THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -1.15, 1.15);
    const angle = yaw + turn * dt;
    const pitch = THREE.MathUtils.clamp(this.dir.y / 12, -0.13, 0.13);
    this.fwd.set(Math.sin(angle), pitch, Math.cos(angle)).normalize();
    this.vel.copy(this.fwd).multiplyScalar(speed);
    this.pos.addScaledVector(this.vel, dt);
    this.bank = THREE.MathUtils.damp(this.bank, -turn * 0.13, 4, dt);
    this.syncPose(this.bank * 2, dt);
  }

  private syncPose(bank: number, dt: number) {
    this.model.root.position.copy(this.pos);
    this.e.set(-Math.asin(this.fwd.y), Math.atan2(this.fwd.x, this.fwd.z), THREE.MathUtils.clamp(bank * 0.5, -0.12, 0.12), 'YXZ');
    this.model.root.quaternion.setFromEuler(this.e);
    this.model.root.updateMatrixWorld();
    for (const engine of this.engines) {
      engine.alive = this.engineLights.visible;
      this.local(engine.x, 0.2, 1, engine.pos);
      engine.vel.copy(this.vel);
    }
    for (let i = 0; i < 4; i++) {
      const target = this.targets[i];
      target.alive = this.podHp[i] > 0;
      if (!target.alive) continue;
      this.podWorld(i, this.tmp);
      if (dt) target.vel.subVectors(this.tmp, target.pos).divideScalar(dt);
      else target.vel.set(0, 0, 0);
      target.pos.copy(this.tmp);
    }
  }

  /** World position of a pod or body sphere centre. */
  private local(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).applyMatrix4(this.model.root.matrixWorld);
  }

  podWorld(i: number, out: THREE.Vector3) {
    const o = this.model.podOffsets[i];
    return this.local(o.x, o.y, o.z, out);
  }

  /** Segment test against pods first, then the hull. */
  hitTest(a: THREE.Vector3, b: THREE.Vector3, pad = 0.15): BossHit | null {
    if (!this.alive || this.dying) return null;
    for (let i = 0; i < 4; i++) {
      if (this.podHp[i] <= 0) continue;
      this.podWorld(i, this.tmp);
      if (segSphere(a, b, this.tmp, 0.95 + pad)) return { part: 'pod', index: i };
    }
    if (this.engineLights.visible) {
      for (const engine of this.engines) {
        for (const z of [-0.25, 1, 2.45]) {
          this.local(engine.x, 0.2, z, this.tmp);
          if (segSphere(a, b, this.tmp, 1.05 + pad)) return { part: 'engine' };
        }
      }
    }
    for (const s of BODY_SPHERES) {
      this.local(s[0], s[1], s[2], this.tmp);
      if (segSphere(a, b, this.tmp, s[3] + pad)) return { part: 'body' };
    }
    return null;
  }

  /** Returns true if the point is inside the hull (for ramming). */
  touches(p: THREE.Vector3, r: number): boolean {
    if (!this.alive || this.dying) return false;
    for (const s of BODY_SPHERES) {
      this.local(s[0], s[1], s[2], this.tmp);
      if (this.tmp.distanceToSquared(p) < (s[3] + r) * (s[3] + r)) return true;
    }
    return false;
  }

  damage(hit: BossHit, amount: number, fx: Effects, onDestroyed: (index: number) => void) {
    if (hit.part !== 'pod' && this.podsAlive) return 'shield';
    this.flash = 0.12;
    if (hit.part === 'pod') {
      if (!this.podHp[hit.index]) return 'shield';
      this.podHp[hit.index] -= amount;
      if (this.podHp[hit.index] <= 0) {
        this.podHp[hit.index] = 0;
        this.targets[hit.index].alive = false;
        this.model.pods[hit.index].visible = false;
        this.podWorld(hit.index, this.tmp);
        fx.explosion(this.tmp, true);
        fx.emit('paper', this.tmp, 30);
        if (this.podsAlive === 2) this.attackTimer = Math.min(this.attackTimer, 2);
        if (!this.podsAlive) {
          this.engineLights.visible = true;
          for (const engine of this.engines) engine.alive = true;
          this.ramTimer = 1.7;
          this.hp *= 0.5;
          this.pending = null;
          this.volley = 0;
          this.attackTimer = 0;
          this.model.podMaterial.emissiveIntensity = 0;
          for (const w of this.model.warnings) w.visible = false;
        }
        onDestroyed(hit.index);
      }
      return 'pod';
    }
    this.hp -= hit.part === 'engine' ? amount * 2 : amount;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dying = true;
      this.engineLights.visible = false;
      for (const engine of this.engines) engine.alive = false;
      return 'dead';
    }
    return 'body';
  }

  update(dt: number, player: Player, weapons: Weapons, enemies: EnemyManager, fx: Effects, ev: BossEvents): void {
    if (!this.alive) return;
    const props = this.model.props;
    props[0].rotation.z += dt * 18;
    props[1].rotation.z -= dt * 18;
    if (this.dying) return;
    if (this.podsAlive) this.pursue(dt, player);

    this.flash = Math.max(0, this.flash - dt);
    if (!player.alive || player.integrity <= 0) {
      this.pending = null;
      this.volley = 0;
      this.attackTimer = 1.5;
      this.ram = 'recover';
      this.ramTimer = 2;
      this.model.podMaterial.emissiveIntensity = 0;
      for (const w of this.model.warnings) w.visible = false;
      return;
    }

    if (!this.podsAlive) {
      this.finalPass(dt, player, ev);
      this.model.body.scale.setScalar(1 + this.flash * 0.25);
      return;
    }
    const enraged = this.podsAlive <= 2;
    // One dart after the first pod, another after the third. Never refill.
    this.escortDelay -= dt;
    const allowance = this.podsAlive === 1 ? 2 : this.podsAlive < 4 ? 1 : 0;
    if (this.escortsSent < allowance && this.escortDelay <= 0 && !enemies.aliveCount) {
      const side = this.podHp[0] || this.podHp[1] ? -1 : 1;
      this.local(side * 6, -1.7, -3, this.tmp);
      if (this.tmp.distanceToSquared(player.pos) > 14 ** 2 && enemies.spawn('dart', this.tmp, this.scaleHp)) {
        this.escortsSent++;
        this.escortDelay = 10;
      }
    }
    // telegraph / attack state machine
    if (this.pending) {
      this.telegraphT -= dt;
      const pulse = (Math.sin(performance.now() * 0.03) + 1) * 0.5;
      this.model.podMaterial.emissiveIntensity = this.pending === 'rockets' ? 0.4 + pulse * 1.4 : 0.2;
      for (const w of this.model.warnings) {
        const side = w.position.x < 0 ? 0 : 2;
        w.visible = this.podHp[side] > 0 || this.podHp[side+1] > 0;
        w.scale.setScalar(1.4 + pulse * 0.5);
      }
      if (this.telegraphT <= 0) {
        if (this.pending === 'rockets') { this.volley = enraged ? 2 : 1; this.volleyTimer = 0; }
        else this.fireBarrage(player, weapons, enraged);
        ev.fired();
        this.pending = null;
        for (const w of this.model.warnings) w.visible = false;
        this.model.podMaterial.emissiveIntensity = 0;
      }
    } else {
      this.attackTimer -= dt;
      if (this.attackTimer <= 0 && player.alive) {
        this.pending = this.attackIdx++ % 2 ? 'rockets' : 'barrage';
        this.telegraphT = this.pending === 'rockets' ? 1.6 : 1.25;
        ev.telegraph(this.pending);
        this.attackTimer = enraged ? 3.4 : 4.7;
      }
    }
    if (this.volley > 0) {
      this.volleyTimer -= dt;
      if (this.volleyTimer <= 0) {
        this.volley--;
        this.volleyTimer = 0.35;
        for (let i = 0; i < 4; i++) {
          if (this.podHp[i] <= 0) continue;
          this.podWorld(i, this.tmp);
          this.dir.copy(this.fwd).multiplyScalar(0.6);
          this.dir.y -= 0.1;
          this.tmp2.subVectors(player.pos, this.tmp).normalize();
          this.dir.add(this.tmp2).normalize();
          // Scale steering with speed to preserve the turning radius.
          weapons.fire('rocket', this.tmp, this.dir, 22 * MISSILE_SPEED_SCALE, player.carrierDamage, 4.5, 0xffffff, player, 0, 1.25 * MISSILE_SPEED_SCALE);
          fx.emit('flame', this.tmp, 4);
          fx.emit('smoke', this.tmp, 5);
          fx.emit('spark', this.tmp, 9, this.dir);
        }
      }
    }
    // hit flash on the hull
    const s = 1 + this.flash * 0.25;
    this.model.body.scale.set(s, s, s);
    return;
  }

  // Lock the flight line before the warning. No steering during a charge.
  private finalPass(dt: number, player: Player, ev: BossEvents) {
    this.ramTimer -= dt;
    if (this.ramTimer <= 0) {
      if (this.ram === 'recover') {
        this.ram = 'turn';
        this.ramTimer = 1.8;
        this.ramGoal.copy(player.pos);
        this.ramGoal.y = THREE.MathUtils.clamp(this.ramGoal.y, 7.5, 12);
        ev.telegraph('ram');
      } else if (this.ram === 'turn') {
        this.ram = 'charge';
        this.ramTimer = 1.65;
        ev.fired();
      } else {
        this.ram = 'recover';
        this.ramTimer = 3.8;
      }
    }
    if (this.ram === 'charge' && (
      (Math.abs(this.pos.x) >= 55.9 && this.pos.x * this.fwd.x > 0) ||
      (Math.abs(this.pos.z) >= 35.9 && this.pos.z * this.fwd.z > 0))) {
      this.ram = 'recover';
      this.ramTimer = 3.8;
    }
    if (this.ram !== 'charge') {
      const turning = this.ram === 'turn';
      const goal = turning ? this.ramGoal : this.tmp.set(0, 10, 0);
      this.dir.subVectors(goal, this.pos);
      const yaw = Math.atan2(this.fwd.x, this.fwd.z);
      const delta = Math.atan2(this.dir.x, this.dir.z) - yaw;
      const limit = dt * (turning ? 2.4 : 0.95);
      const angle = yaw + THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -limit, limit);
      const slope = this.dir.y / Math.max(8, Math.hypot(this.dir.x, this.dir.z));
      this.fwd.set(Math.sin(angle), THREE.MathUtils.clamp(slope, -0.17, 0.17), Math.cos(angle)).normalize();
    }
    const speed = this.ram === 'charge' ? 23 : this.ram === 'turn' ? 1 : 5;
    this.tmp2.copy(this.pos);
    this.pos.addScaledVector(this.fwd, speed * dt);
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -56, 56);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -36, 36);
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, 7.5, 12);
    this.vel.subVectors(this.pos, this.tmp2).divideScalar(dt || 1);
    this.syncPose(0, dt);
  }

  private fireBarrage(player: Player, weapons: Weapons, enraged: boolean) {
    for (let i = 0; i < 4; i++) {
      if (this.podHp[i] <= 0) continue;
      this.podWorld(i, this.tmp);
      this.tmp2.subVectors(player.pos, this.tmp).normalize();
      const yaw = Math.atan2(this.tmp2.x, this.tmp2.z);
      const pitch = Math.asin(this.tmp2.y);
      const spread = i % 2 ? 0.26 : 0.08;
      for (const offset of [-spread, spread]) {
        this.dir.set(Math.sin(yaw + offset) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw + offset) * Math.cos(pitch));
        weapons.fire('rocket', this.tmp, this.dir, (enraged ? 30 : 28) * MISSILE_SPEED_SCALE, player.carrierDamage, 3.2);
      }
    }
  }
}

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
export function segSphere(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, r: number): boolean {
  _ab.subVectors(b, a);
  _ap.subVectors(c, a);
  const len2 = _ab.lengthSq();
  let t = len2 > 0 ? _ap.dot(_ab) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + _ab.x * t - c.x, y = a.y + _ab.y * t - c.y, z = a.z + _ab.z * t - c.z;
  return x * x + y * y + z * z < r * r;
}
