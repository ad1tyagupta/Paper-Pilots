// Player paper plane: arcade flight, wet-paper physics, boosts, ultimate dodge and
// forgiving wall bounces.
import * as THREE from 'three';
import { AMMO_LEVELS, PLANES, PLAYER, type PlaneId } from '../config';
import type { CollisionWorld } from '../game/collision';
import type { Effects } from '../scene/effects';
import { buildPlane, playerSkin, setWear, PLANE_COLORS, type PlaneModel } from '../scene/models/planes';
import type { MaterialBank } from '../scene/materials';
import type { Settings } from '../state/save';
import type { Input } from './input';

export interface PlayerEvents {
  wallHit(damage: number): void;
  dried(): void;
  boosted(kind: 'fan' | 'vent'): void;
}

const UP = new THREE.Vector3(0, 1, 0);

export class Player {
  model: PlaneModel;
  material: THREE.MeshPhysicalMaterial;
  id: PlaneId;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  fwd = new THREE.Vector3(0, 0, 1);
  right = new THREE.Vector3(-1, 0, 0);
  yaw = 0;
  pitch = 0;
  roll = 0;
  speed = 0;
  stickX = 0;
  stickY = 0;
  integrity = 100;
  maxIntegrity = 100;
  wet = false;
  wetTimer = 0;
  wetVisual = 0;
  boost = PLAYER.boostMax;
  boostMax: number = PLAYER.boostMax;
  boosting = false;
  impulse = 0; // fan launch
  impulseLift = 0;
  downdraft = 0;
  dodgeLeft = 0;
  dodgeDir = 1;
  onDamage: () => void = () => {};

  get lastStand() {
    return this.alive && this.integrity > 0 && this.integrity <= this.maxIntegrity * 0.2;
  }
  invuln = 0;
  alive = true;
  wallCooldown = 0;
  fireCooldown = 0;
  rapidFire = 0;
  overdrive = 0;
  damageScale = 1;
  speedScale = 1;
  boostRegen: number = PLAYER.boostRegen;
  ammoLevel = 0;
  dripAcc = 0;
  private baseColor = new THREE.Color();
  private wetColor = new THREE.Color();
  private n = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(id: PlaneId, mats: MaterialBank, material: THREE.MeshPhysicalMaterial, upgrades: { ammo: number; propulsion: number; armor: number }) {
    this.id = id;
    this.material = material;
    this.model = buildPlane(id, mats, material, false);
    this.model.mesh.geometry = playerSkin(id).sheet;
    this.model.body.scale.setScalar(1.45);
    this.baseColor.setHex(PLANE_COLORS[id]);
    this.wetColor.copy(this.baseColor).multiplyScalar(0.58).lerp(new THREE.Color(0x8a6a4a), 0.25);
    const stats = PLANES[id];
    const armor = upgrades.armor;
    this.maxIntegrity = stats.integrity + (armor >= 3 ? 20 : 0);
    this.integrity = this.maxIntegrity;
    this.damageScale = [1, 0.88, 0.76, 0.65][armor];
    this.speedScale = 1 + 0.08 * upgrades.propulsion;
    this.boostMax = PLAYER.boostMax + upgrades.propulsion * 20;
    this.boost = this.boostMax;
    this.boostRegen = PLAYER.boostRegen + upgrades.propulsion * 4;
    this.ammoLevel = upgrades.ammo;
    this.resetMaterial();
  }

  get stats() {
    return PLANES[this.id];
  }

  // All incoming hits use fixed points so reinforced hulls keep their extra health.
  get bulletDamage() { return this.stats.bulletDamage; }
  get wallDamage() { return Math.round(this.bulletDamage * 1.25); }
  get carrierDamage() { return Math.round(this.bulletDamage * 2.5); }

  get cruiseSpeed() {
    return this.stats.speed * this.speedScale;
  }

  get ammo() {
    return AMMO_LEVELS[this.ammoLevel];
  }

  resetMaterial() {
    this.material.color.copy(this.baseColor);
    this.material.emissive.setScalar(0);
    this.material.roughness = 0.9;
    this.material.userData.flex.value.set(0, 0);
    this.material.clearcoat = 0.01;
    this.wetVisual = 0;
  }

  spawn(pos: THREE.Vector3, yaw: number) {
    this.pos.copy(pos);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.speed = this.stats.speed;
    this.stickX = this.stickY = 0;
    this.integrity = this.maxIntegrity;
    setWear(this.id, 0);
    this.wet = false;
    this.wetTimer = 0;
    this.boost = this.boostMax;
    this.impulse = 0;
    this.invuln = PLAYER.invulnRespawn;
    this.alive = true;
    this.dodgeLeft = 0;
    this.model.root.visible = true;
    this.resetMaterial();
    this.updateBasis();
    this.syncModel();
  }

  // Start the final encounter looking through the doorway, retaining run stats.
  enterConferenceRoom() {
    this.pos.set(46, 8.4, 5);
    this.impulse = this.impulseLift = this.downdraft = this.dodgeLeft = 0;
    this.speed = this.stats.speed * (1 - this.wetPenalty);
    this.pitch = this.roll = this.stickX = this.stickY = 0;
    this.yaw = 0.22;
    this.updateBasis();
    this.syncModel();
  }

  makeWet(): boolean {
    if (this.invuln > 0 && !this.wet) return false;
    const fresh = !this.wet;
    this.wet = true;
    this.wetTimer = PLAYER.wetAutoDry;
    return fresh;
  }

  dry() {
    this.wet = false;
    this.wetTimer = 0;
  }

  launch(kind: 'fan' | 'vent', dir: THREE.Vector3) {
    this.impulse = kind === 'fan' ? 9.6 : 7.2;
    this.impulseLift = kind === 'fan' ? 3 : 0;
    // nudge heading toward the wind so the launch feels like a slingshot
    if (kind === 'fan') {
      const targetYaw = Math.atan2(dir.x, dir.z);
      let d = targetYaw - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * 0.18;
    }
  }

  get wetPenalty() {
    return this.wet ? PLAYER.wetSpeedCut * this.stats.wetPenaltyScale : 0;
  }

  takeDamage(amount: number, armored = true): number {
    if (this.invuln > 0 || !this.alive) return 0;
    const d = armored ? amount * this.damageScale : amount;
    this.onDamage();
    this.integrity = Math.max(0, this.integrity - d);
    setWear(this.id, 1 - this.integrity / this.maxIntegrity);
    return d;
  }

  heal(n: number) {
    this.integrity = Math.min(this.maxIntegrity, this.integrity + n);
    setWear(this.id, 1 - this.integrity / this.maxIntegrity);
  }

  private updateBasis() {
    const cp = Math.cos(this.pitch);
    this.fwd.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    this.right.crossVectors(this.fwd, UP).normalize();
  }

  syncModel() {
    this.model.root.position.copy(this.pos);
    this.euler.set(-this.pitch, this.yaw, 0, 'YXZ');
    this.model.root.quaternion.setFromEuler(this.euler);
    this.model.body.rotation.z = this.roll;
  }

  update(dt: number, input: Input, settings: Settings, world: CollisionWorld, fx: Effects, ev: PlayerEvents) {
    if (!this.alive) return;
    const st = this.stats;
    this.invuln = Math.max(0, this.invuln - dt);
    this.wallCooldown = Math.max(0, this.wallCooldown - dt);

    this.rapidFire = Math.max(0, this.rapidFire - dt);
    this.overdrive = Math.max(0, this.overdrive - dt);

    // ---- steering
    const sens = settings.sensitivity;
    if (input.locked) {
      const [dx, dy] = input.consumeMouse();
      this.stickX = THREE.MathUtils.clamp(this.stickX + dx * 0.0042 * sens, -1, 1);
      this.stickY = THREE.MathUtils.clamp(this.stickY + dy * 0.0042 * sens * (settings.invertY ? -1 : 1), -1, 1);
      const decay = Math.exp(-2.4 * dt);
      this.stickX *= decay;
      this.stickY *= decay;
    } else {
      input.consumeMouse();
      const dz = (v: number) => (Math.abs(v) < 0.08 ? 0 : (v - Math.sign(v) * 0.08) / 0.92);
      const tx = THREE.MathUtils.clamp(dz(input.mouseX) * 1.6 * sens, -1, 1);
      const ty = THREE.MathUtils.clamp(dz(input.mouseY) * 1.6 * sens * (settings.invertY ? -1 : 1), -1, 1);
      const k = 1 - Math.exp(-10 * dt);
      this.stickX += (tx - this.stickX) * k;
      this.stickY += (ty - this.stickY) * k;
    }
    let keyYaw = 0, keyPitch = 0;
    if (input.key('KeyA', 'ArrowLeft')) keyYaw -= 1;
    if (input.key('KeyD', 'ArrowRight')) keyYaw += 1;
    if (input.key('ArrowUp')) keyPitch -= 1;
    if (input.key('ArrowDown')) keyPitch += 1;
    const wetTurn = 1 - this.wetPenalty * 0.35;
    const turn = 1.95 * st.turn * wetTurn;
    const yawIn = THREE.MathUtils.clamp(this.stickX + keyYaw, -1.2, 1.2);
    const pitchIn = THREE.MathUtils.clamp(this.stickY + keyPitch, -1.2, 1.2);
    this.yaw -= yawIn * turn * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch - pitchIn * turn * 0.8 * dt, -1.15, 1.15);
    if (Math.abs(pitchIn) < 0.05) this.pitch *= Math.exp(-0.5 * dt);

    // Roll around the current heading. Never throw the pilot into a wall.
    const fraction = 1 - this.dodgeLeft / PLAYER.dodgeDuration;
    const rollSpin = this.dodgeLeft > 0 ? THREE.MathUtils.smootherstep(fraction, 0, 0.84) * Math.PI * 2 * this.dodgeDir : 0;
    const targetRoll = yawIn * 0.85 + (this.wet ? Math.sin(performance.now() * 0.008) * 0.12 : 0);
    this.roll += (targetRoll - this.roll) * (1 - Math.exp(-6 * dt));

    // ---- speed
    let target = this.cruiseSpeed;
    if (input.key('KeyW')) target *= 1.25;
    if (input.key('KeyS')) target *= 0.62;
    const wantBoost = input.boost || input.key('ShiftLeft', 'ShiftRight');
    this.boosting = false;
    if (this.overdrive > 0) {
      this.boosting = true;
      target *= 1.7;
    } else if (wantBoost && this.boost > 1) {
      this.boosting = true;
      this.boost = Math.max(0, this.boost - PLAYER.boostDrain * dt);
      target *= 1.65;
    } else {
      this.boost = Math.min(this.boostMax, this.boost + this.boostRegen * dt);
    }
    target *= 1 - this.wetPenalty;
    target += this.impulse;
    this.impulse = Math.max(0, this.impulse - 9 * dt);
    this.speed += (target - this.speed) * (1 - Math.exp(-(this.boosting || this.impulse > 0 ? 4 : 2.2) * dt));

    // ---- wet paper
    if (this.wet) {
      this.wetTimer -= dt;
      if (this.wetTimer <= 0) {
        this.dry();
        ev.dried();
      }
      this.dripAcc += dt * 26;
      while (this.dripAcc > 1) {
        this.dripAcc -= 1;
        this.tmp.copy(this.pos).addScaledVector(this.right, (Math.random() - 0.5) * 0.8).addScaledVector(this.fwd, -0.3);
        fx.emit('drip', this.tmp, 1);
      }
    }
    const wv = this.wet ? 1 : 0;
    this.wetVisual += (wv - this.wetVisual) * (1 - Math.exp(-5 * dt));
    this.material.color.copy(this.baseColor).lerp(this.wetColor, this.wetVisual);
    this.material.roughness = 0.9 - 0.62 * this.wetVisual;
    this.material.clearcoat = 0.01 + 0.95 * this.wetVisual;

    // ---- integrate
    this.updateBasis();
    const sink = this.wet ? (PLAYER.wetLiftCut * 3.2 * st.wetPenaltyScale) / st.lift : 0;
    const vy = -sink + this.impulseLift - this.downdraft;
    this.impulseLift = Math.max(0, this.impulseLift - 4 * dt);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    this.vel.y += vy;
    this.pos.addScaledVector(this.vel, dt);

    // ---- forgiving wall physics
    const pen = world.resolveSphere(this.pos, 0.45, this.n);
    if (pen > 0.001) {
      // steer away from the surface we grazed
      const into = this.fwd.dot(this.n);
      if (into < 0) {
        this.tmp.copy(this.fwd).addScaledVector(this.n, -into * 1.6).normalize();
        this.yaw = Math.atan2(this.tmp.x, this.tmp.z);
        this.pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(this.tmp.y, -1, 1)), -1.15, 1.15);
        if (this.n.y > 0.6) this.pitch = Math.max(this.pitch, 0.25);
        if (this.n.y < -0.6) this.pitch = Math.min(this.pitch, -0.2);
        this.pos.addScaledVector(this.n, 0.15);
        this.stickX *= 0.4;
        this.stickY *= 0.4;
      }
      if (this.wallCooldown <= 0 && -into > 0.15) {
        this.wallCooldown = 0.45;
        const dmg = this.wallDamage;
        this.speed *= 0.72;
        fx.emit('paper', this.pos, 6, this.n, 0.8);
        ev.wallHit(dmg);
      }
    }
    this.syncModel();
    this.model.body.rotation.z = this.roll + rollSpin;
    // The keel stays rigid as the tips flex under load. Wet wings sag.
    const stiffness = this.id === 'heavy' ? 0.42 : 1;
    const load = (this.speed / st.speed - 1) * 0.085 + Math.abs(this.roll) * 0.055;
    this.material.userData.flex.value.set(stiffness * (load - 0.16 * this.wetVisual), stiffness * this.roll * 0.08);
    // A soft pulse keeps the silhouette visible through launch and damage immunity.
    if (this.dodgeLeft > 0) this.material.emissive.setRGB(0.4, 0.19, 0.025);
    else this.material.emissive.setScalar(this.invuln > 0 ? 0.09 * (1 + Math.cos(this.invuln * 18)) : 0);
  }
}
