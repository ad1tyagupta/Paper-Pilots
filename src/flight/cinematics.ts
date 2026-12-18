import * as THREE from 'three';
import { Flyby } from './flyby';
import type { Player } from './player';
import { sound } from '../audio/soundManager';
import type { Boss } from '../enemies/boss';
import type { CollisionWorld } from '../game/collision';
import type { Effects } from '../scene/effects';

export const lengths = { arrival: 2.1, finish: 1.15, crash: 7.4, wave: 1.8, triple: 1.55 };
export type SceneKind = keyof typeof lengths;
const ease = THREE.MathUtils.smootherstep;

// One live camera and the same pooled paper, fire and sparks as regular flight.
// Simulation and player timers wait while this camera owns the shot.
export class Cinematics {
  readonly flyby = new Flyby();
  // A single camera-facing quad for the hot core, streak and expanding pressure ring.
  readonly flare = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    uniforms: { age: {value: 0}, gain: {value: 0} },
    vertexShader: `varying vec2 point;
      void main(){ point=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 point; uniform float age; uniform float gain;
      void main(){
        float r=length(point);
        float core=exp(-r*(10.+8.*age));
        float beam=exp(-abs(point.y)*170.)*max(0.,1.-abs(point.x));
        float ring=exp(-abs(r-.03-.88*age)*90.);
        float f=(core*2.3+beam*.73+ring*.34)*gain*(1.-smoothstep(0.,1.,age));
        gl_FragColor=vec4(vec3(1.,.57,.18)*f,1.);
      }`,
    depthWrite: false, depthTest: false, transparent: true, blending: THREE.AdditiveBlending,
  }));
  kind: SceneKind | null = null;
  private elapsed = 0;
  private angle = 0;
  private focus = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private point = new THREE.Vector3();
  private ground = 0;
  private base = new THREE.Quaternion();
  private turn = new THREE.Euler();
  private q = new THREE.Quaternion();
  private rival?: THREE.Object3D;
  private intact = new THREE.Vector3();

  constructor(private world: CollisionWorld, private fx: Effects) {
    this.flare.renderOrder = 20;
    this.flare.visible = false;
  }

  private glow(camera: THREE.Camera, pos: THREE.Vector3, age: number, size: number, strength: number) {
    this.flare.visible = age >= 0 && age < 1;
    if (!this.flare.visible) return;
    this.flare.position.copy(pos);
    this.flare.quaternion.copy(camera.quaternion);
    this.flare.scale.setScalar(size);
    this.flare.material.uniforms.age.value = age;
    this.flare.material.uniforms.gain.value = strength;
  }

  reset() {
    if (this.rival) {
      this.rival.scale.copy(this.intact);
      this.rival.visible = false;
      this.rival = undefined;
    }
    this.kind = null;
    this.flyby.root.visible = this.flare.visible = false;
  }

  start(kind: SceneKind, target: THREE.Vector3, boss: Boss, camera: THREE.Camera, player: Player, rival?: THREE.Object3D) {
    this.flare.visible = false;
    this.kind = kind;
    this.elapsed = 0;
    if (kind === 'wave' || kind === 'triple') {
      this.flyby.begin(player, kind === 'triple');
      return;
    }
    this.focus.copy(target);
    this.base.copy(boss.model.root.quaternion);
    this.rival = rival;
    if (rival) {
      this.intact.copy(rival.scale);
      rival.visible = true;
    }
    this.eye.copy(target).addScaledVector(boss.fwd, 4.5);
    this.point.copy(this.eye);
    this.point.y = 0;
    this.ground = Math.min(target.y - 1, target.y * (1 - this.world.segment(this.eye, this.point)) + 1.65);
    // Choose an open sightline, favouring the nose and avoiding partitions.
    const forward = kind === 'finish' ? this.point.subVectors(camera.position, target) : boss.fwd;
    const bearing = Math.atan2(forward.x, forward.z);
    let best = -Infinity;
    for (let i = -6; i <= 6; i++) {
      const angle = bearing + i * Math.PI / 6;
      const r = kind === 'finish' ? 6 : 21;
      this.eye.copy(target);
      this.eye.x += Math.sin(angle) * r;
      this.eye.z += Math.cos(angle) * r;
      this.eye.y += 1;
      const score = this.world.segment(target, this.eye, 0.22) - Math.abs(i) * 0.035;
      if (score > best) { best = score; this.angle = angle; }
    }
    if (kind === 'finish') {
      this.fx.emit('spark', target, 18);
      sound.play('glint', 0.65);
    } else if (kind === 'crash') sound.play('breakaway');
    else sound.play('whoosh');
  }

  advance(dt: number, skip: boolean, boss: Boss, camera: THREE.PerspectiveCamera, player: Player) {
    const kind = this.kind!;
    const previous = this.elapsed;
    const time = this.elapsed = skip ? lengths[kind] : Math.min(previous + dt, lengths[kind]);
    const u = time / lengths[kind];
    if (kind === 'crash' && time >= 5.05) {
      if (time < lengths.crash) {
        if (!this.flyby.root.visible) {
          player.model.root.visible = true;
          this.flyby.begin(player,false,true);
        }
        this.flyby.homecoming(player,camera,(time-5.05)/(lengths.crash-5.05));
        this.glow(camera,player.model.root.position,(time-5.05)/.48,12,1.4);
      } else {
        if (this.flyby.root.visible) this.flyby.end(player);
        this.flare.visible = false;
        this.kind = null;
      }
      return;
    }
    if (kind === 'wave' || kind === 'triple') {
      if (u < 1) {
        this.flyby.frame(player, camera, u);
        const burst = kind === 'triple' ? Math.min(2, Math.floor((u-.07)/.215)) : 1;
        const age = kind === 'wave' ? (u-.51)*3.6 : (u-.07-.215*burst)*5;
        this.point.copy(player.model.root.position);
        this.point.x += (burst-1)*1.35;
        this.point.z -= .86;
        this.glow(camera,this.point,burst < 0 ? -1 : age,4.4,kind === 'wave' ? .92 : .65);
      } else {
        this.flare.visible = false;
        this.flyby.end(player);
        this.kind = null;
      }
      return;
    }
    const model = boss.model;
    let radius: number, rise: number, yaw: number, roll: number;
    if (kind === 'finish') {
      if (this.rival) {
        const collapse = ease(time, 0.25, 0.46);
        this.rival.rotateZ(dt * (1.4 + collapse * 6));
        this.rival.scale.copy(this.intact).multiplyScalar(1 - 0.85 * collapse);
        if (time >= 0.46) {
          this.rival.visible = false;
          this.rival.scale.copy(this.intact);
          this.rival = undefined;
          this.fx.explosion(this.focus);
          this.fx.emit('paper', this.focus, 36);
          this.fx.emit('confetti', this.focus, 18);
          this.fx.emit('spark', this.focus, 25);
          sound.play('crumple');
        }
      }
      radius = 5.8 - 1.85 * Math.sin(u * 2.25);
      rise = 0.4 + u * 1.2;
      yaw = this.angle + u * 0.92 - 0.33;
      roll = (1 - u) * 0.115;
    } else if (kind === 'arrival') {
      for (let i = 0; i < 2; i++) model.props[i].rotation.z += dt * (i ? -16 : 16);
      radius = 8 + 12 * ease(u, 0, 1);
      rise = -1.75 + 4.2 * u;
      yaw = this.angle - 0.72 + 0.98 * u;
      roll = -0.105 * (1 - u);
    } else {
      const fall = ease(time, 1.35, 4.22);
      const breakOff = Math.max(0, time - 1.65);
      this.focus.copy(boss.pos).addScaledVector(boss.fwd, 4.5 * fall);
      this.focus.y = THREE.MathUtils.lerp(boss.pos.y, this.ground, fall * fall);
      model.root.position.copy(this.focus);
      this.turn.set(0.34 * fall, 0.21 * fall, 0.43 * fall + 0.04 * Math.sin(time * 6));
      model.root.quaternion.copy(this.base).multiply(this.q.setFromEuler(this.turn));
      model.wing.rotation.set(breakOff * 1.5, breakOff * 0.62, -breakOff * 0.65);
      model.wing.position.set(3.5 * breakOff, -1.3 * breakOff ** 2, -2 * breakOff);
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        const prop = model.props[i];
        const flying = Math.max(0, time - 1.12 - i * 0.5);
        prop.rotation.z += side * dt * 18;
        prop.rotation.y = flying * 3;
        prop.position.set(side * (3.4 + flying * 3), 0.2 + 3 * flying - 2.8 * flying ** 2, 3.6 + 4 * flying);
        if (time < 4.2 && !skip) {
          this.point.set(side * 3.4, 0.3, 2.9);
          (i ? model.wing : model.body).localToWorld(this.point);
          this.fx.emit('flame', this.point, 2);
          this.fx.emit('smoke', this.point, 1);
          if (Math.random() < dt * 12) this.fx.emit('ember', this.point, 5);
          const snap = 1.12 + i * 0.5;
          if (previous < snap && time >= snap) {
            this.fx.explosion(this.point, true);
            this.fx.emit('paper', this.point, 28);
            sound.play('podBoom');
          }
        }
      }
      if (previous < 4.2 && time >= 4.2) {
        model.root.visible = false;
        this.fx.explosion(this.focus, true);
        this.fx.emit('paper', this.focus, 105);
        for (let i = 0; i < 7; i++) {
          const angle = i * Math.PI * 2 / 7;
          this.point.set(4 * Math.cos(angle), 1.5 + 1.3 * Math.sin(angle * 3), 3 * Math.sin(angle)).add(this.focus);
          this.fx.emit('confetti', this.point, 27);
          this.fx.emit('ember', this.point, 12);
          this.fx.emit('flame', this.point, 6);
        }
        this.fx.emit('spark', this.focus, 65);
        sound.play('bigBoom');
        sound.play('glint');
      }
      // Cut on the propeller snap, then pull back hard from the impact.
      const shock = ease(time,4.2,5.05);
      if (time < 1.62) {
        radius = 17 - 7*ease(time,0,1.62);
        rise = -1.2 + 3*time/1.62;
        yaw = this.angle - .66 + time*.48;
        roll = -.14 + .14*time;
      } else {
        radius = 22 - 10*fall + 9*shock;
        rise = 3 + 3*fall + 3*shock;
        yaw = this.angle + .88 - .98*ease(time,1.62,4.5);
        roll = .17*(1-fall) - .09*fall + .14*shock;
      }
      const recoil = Math.max(0,time-4.2);
      if (recoil>0) roll += .045*Math.sin(recoil*61)*Math.exp(-recoil*5);
      if (previous<3.4 && time>=3.4) sound.play('whoosh',.64);
    }
    this.eye.set(Math.sin(yaw) * radius, rise, Math.cos(yaw) * radius).add(this.focus);
    if (kind === 'crash' && time > 2.4) {
      // Keep the camera above desk height as the plane drops below the partitions.
      this.eye.y = Math.max(this.eye.y, 10.5);
    }
    const clear = this.world.segment(this.focus, this.eye, 0.16);
    camera.position.lerpVectors(this.focus, this.eye, Math.max(0.08, clear * 0.98));
    camera.lookAt(this.focus);
    camera.rotateZ(roll);
    camera.fov = kind === 'crash' ? 54 - 12*ease(time,3.2,4.19) + 23*ease(time,4.2,4.82) :
      kind === 'finish' ? 48 : 53 + 5 * u;
    camera.updateProjectionMatrix();
    if (kind === 'finish') this.glow(camera,this.focus,(time-.46)/.56,6,.76);
    if (kind === 'crash') {
      if (time >= 4.2) this.glow(camera,this.focus,(time-4.2)/1.22,39,2.25);
      else {
        const side = time < 1.62 ? -1 : 1;
        this.point.set(side*3.4,.3,2.9);
        model.body.localToWorld(this.point);
        this.glow(camera,this.point,(time-(side<0 ? 1.12 : 1.62))/.5,10,.82);
      }
    }
    if (u >= 1) {
      this.kind = null;
      this.flare.visible = false;
    }
  }
}
