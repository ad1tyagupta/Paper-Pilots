// Third-person chase camera: banks with the plane, widens its FOV with speed,
// shakes on hits and never pokes through cubicle walls.
import * as THREE from 'three';
import type { CollisionWorld } from '../game/collision';
import { PLAYER } from '../config';
import type { Player } from './player';

export class ChaseCamera {
  camera: THREE.PerspectiveCamera;
  private desired = new THREE.Vector3();
  private look = new THREE.Vector3();
  private smoothLook = new THREE.Vector3();
  private shake = 0;
  private baseFov = 56;
  private first = true;
  private view = 0;
  private tilt = 0;
  private swing = 0;

  cycleView() {
    this.view = (this.view + 1) % 3;
    return ['CLASSIC CHASE', 'CLOSE CHASE', 'WIDE CHASE'][this.view];
  }

  skim(side: number) {
    this.tilt = 0.095 * Math.sign(side || 1);
  }

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.08, 700);
  }

  kick(amount: number) {
    this.shake = Math.min(1, this.shake + amount);
  }

  snap() {
    this.first = true;
    this.tilt = this.shake = this.swing = 0;
  }

  update(dt: number, p: Player, world: CollisionWorld) {
    const fraction = 1 - p.dodgeLeft / PLAYER.dodgeDuration;
    const arc = Math.sin(Math.PI * fraction) ** 2;
    const back = (this.view === 1 ? 2.02 : this.view === 2 ? 3.9 : 2.62) * (1 - 0.64 * arc);
    this.desired.copy(p.pos).addScaledVector(p.fwd, -back);
    this.desired.addScaledVector(p.right, arc * 3.25 * p.dodgeDir);
    this.desired.y += (this.view === 1 ? 0.82 : this.view === 2 ? 1.4 : 1.02) - p.fwd.y * 0.28 - arc * 0.35;
    // keep the camera inside the room and outside walls
    const t = world.segment(p.pos, this.desired, 0.25);
    if (t < 1) this.desired.lerpVectors(p.pos, this.desired, Math.max(0.12, t - 0.06));
    this.look.copy(p.pos).addScaledVector(p.fwd, 7 - 6.78 * Math.sqrt(arc));
    this.look.y += 0.1;
    const cam = this.camera;
    if (this.first) {
      cam.position.copy(this.desired);
      this.smoothLook.copy(this.look);
      this.first = false;
    } else {
      const k = 1 - Math.exp(-(t < 1 ? 30 : 16) * dt);
      cam.position.lerp(this.desired, k);
      this.smoothLook.lerp(this.look, 1 - Math.exp(-20 * dt));
    }
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }
    // Recheck the smoothed camera path when rounding a partition.
    const clear = world.segment(p.pos, cam.position, 0.16);
    if (clear < 1) cam.position.lerp(p.pos, 1 - clear);
    cam.lookAt(this.smoothLook);
    this.swing += (this.tilt - this.swing) * (1 - Math.exp(-dt*24));
    this.tilt *= Math.exp(-dt*7);
    cam.rotateZ(-p.roll * 0.19 + this.swing + arc * 0.16 * p.dodgeDir);
    const speedFov = THREE.MathUtils.clamp((p.speed - 11.2) * 0.7, -2, 10);
    const fov = this.baseFov + (this.view === 2 ? 7 : 0) + speedFov + (p.boosting ? 10 : 0) - 8 * arc;
    if (Math.abs(fov - cam.fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (1 - Math.exp(-5 * dt));
      cam.updateProjectionMatrix();
    }
  }
}
