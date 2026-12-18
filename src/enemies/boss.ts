// Wave 5 boss: THE CEO'S CARDBOARD CARRIER. Patrols the office,
// telegraphs rocket volleys and dart barrages with warning
// signs, and drops sticky-note parachute minions. Pods must go first.
import * as THREE from 'three';
import { BOSS } from '../config';
import type { Player } from '../flight/player';
import type { Weapons } from '../flight/weapons';
import type { Effects } from '../scene/effects';
import type { MaterialBank } from '../scene/materials';
import { buildBoss, type BossModel } from '../scene/models/boss';
import type { TextureBank } from '../scene/textures';
import type { EnemyManager } from './enemies';

export type BossHit = { part: 'pod'; index: number } | { part: 'body' };

export interface BossEvents {
  telegraph(kind: 'rockets' | 'barrage'): void;

  fired(): void;
}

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
  private readonly speed = 2.1 * 1.12;
  hp = BOSS.bodyHp;
  maxHp = BOSS.bodyHp;
  podHp = [0, 0, 0, 0];
  readonly targets = Array.from({ length: 4 }, () => ({
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), alive: false,
  }));
  podMax = BOSS.podHp;
  private route = new THREE.CatmullRomCurve3([
    [52,10.5,27], [52,10.8,2], [40,10.6,-28], [0,10,-32],
    [-48,10,-27], [-53,10.5,4], [-38,10,31], [0,10.6,30], [42,10.5,35],
  ].map(([x,y,z]) => new THREE.Vector3(x,y,z)), true);
  private routeLength = this.route.getLength();
  private a = 0;
  private attackTimer = 3;
  private telegraphT = 0;
  private pending: 'rockets' | 'barrage' | null = null;
  private volley = 0;
  private volleyTimer = 0;
  private attackIdx = 0;
  private flash = 0;
  private dying = false;
  private scaleHp = 1;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(mats: MaterialBank, tex: TextureBank) {
    this.model = buildBoss(mats, tex);
    this.model.root.visible = false;
  }

  get totalHp() {
    return this.hp + this.podHp.reduce((s, v) => s + Math.max(0, v), 0);
  }
  get totalMax() {
    return this.maxHp + this.podMax * 4;
  }
  get podsAlive() {
    return this.podHp.filter((h) => h > 0).length;
  }
  get isDying() {
    return this.dying;
  }

  spawn(hpScale = 1) {
    this.scaleHp = hpScale;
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
    this.a = 0;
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
    this.place(0);

  }

  hide() {
    this.alive = false;
    this.dying = false;
    this.model.root.visible = false;
  }

  private place(dt: number) {
    this.a = (this.a + dt * this.speed / this.routeLength) % 1;
    this.route.getPointAt(this.a, this.pos);
    this.route.getTangentAt(this.a, this.fwd);
    this.route.getTangentAt((this.a + 3 / this.routeLength) % 1, this.tmp);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    const bank = this.fwd.x * this.tmp.z - this.fwd.z * this.tmp.x;
    this.model.root.position.copy(this.pos);
    this.e.set(-Math.asin(this.fwd.y), Math.atan2(this.fwd.x, this.fwd.z), THREE.MathUtils.clamp(bank * 0.5, -0.12, 0.12), 'YXZ');
    this.model.root.quaternion.setFromEuler(this.e);
    this.model.root.updateMatrixWorld();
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
    if (hit.part === 'body' && this.podsAlive) return 'shield';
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
        if (!this.podsAlive) {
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
    this.hp -= amount;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dying = true;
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
    this.place(dt);

    this.flash = Math.max(0, this.flash - dt);
    if (!player.alive || player.integrity <= 0) {
      this.pending = null;
      this.volley = 0;
      this.attackTimer = 1.5;
      this.model.podMaterial.emissiveIntensity = 0;
      for (const w of this.model.warnings) w.visible = false;
      return;
    }

    if (!this.podsAlive) {
      this.attackTimer -= dt;
      if (this.attackTimer <= 0 && player.alive) {
        let escorts = 0;
        for (const e of enemies.all) if (e.alive && (e.kind === 'dart' || e.kind === 'glider')) escorts++;
        for (let i = escorts; i < 2; i++) {
          this.local(i ? 4 : -4, -1.8, -2, this.tmp);
          enemies.spawn(i ? 'dart' : 'glider', this.tmp, this.scaleHp);
        }
        this.attackTimer = 12;
      }
      this.model.body.scale.setScalar(1 + this.flash * 0.25);
      return;
    }
    const enraged = this.podsAlive <= 2;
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
        if (this.pending === 'rockets') { this.volley = 2; this.volleyTimer = 0; }
        else this.fireBarrage(player, weapons, enraged);
        ev.fired();
        this.pending = null;
        for (const w of this.model.warnings) w.visible = false;
        this.model.podMaterial.emissiveIntensity = 0;
      }
    } else {
      this.attackTimer -= dt;
      if (this.attackTimer <= 0 && player.alive) {
        const cycle: ('rockets' | 'barrage' | 'minions')[] = ['barrage', 'rockets', 'minions', 'barrage', 'rockets'];
        const next = cycle[this.attackIdx++ % cycle.length];
        if (next === 'minions') {
          let minions = 0;
          for (const e of enemies.all) if (e.alive && e.kind === 'minion') minions++;
          const drop = Math.min(2 + (enraged ? 1 : 0), 4 - minions);
          for (let i = 0; i < drop; i++) {
            this.local((i - 0.5) * 3, -1.5, -1, this.tmp);
            enemies.spawn('minion', this.tmp, this.scaleHp);
          }
          this.attackTimer = enraged ? 2.0 : 2.8;
        } else {
          this.pending = next;
          this.telegraphT = next === 'rockets' ? 1.1 : 1.25;
          ev.telegraph(next);
          this.attackTimer = (enraged ? 2.6 : 3.6) + this.telegraphT;
        }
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
          weapons.fire('rocket', this.tmp, this.dir, 22, player.carrierDamage, 4.5, 0xffffff, player, 0, 1.25);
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
        weapons.fire('rocket', this.tmp, this.dir, enraged ? 30 : 28, player.carrierDamage, 3.2);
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
