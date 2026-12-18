// Floating office-supply pickups: Staple Rapid-Fire, Paperclip Homing Swarm,
// Masking Tape Patch and Rubber-Band Overdrive.
import * as THREE from 'three';
import type { PickupKind } from '../config';
import { merge, paperclipGeometry, placed } from '../scene/geometry';
import type { MaterialBank } from '../scene/materials';

function tint(g: THREE.BufferGeometry, color: number) {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  n.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return n;
}

export const PICKUP_KINDS: PickupKind[] = ['staple', 'homing', 'tape', 'overdrive'];
const MODEL_KINDS: PickupKind[] = [...PICKUP_KINDS, 'repair'];
export const PICKUP_LABEL: Record<PickupKind, string> = {
  repair: 'FULL REPAIR',
  staple: 'RAPID-FIRE',
  homing: 'PAPERCLIP HOMING SWARM',
  tape: 'MASKING TAPE PATCH',
  overdrive: 'RUBBER-BAND OVERDRIVE',
};

// Camera-facing halos stay readable when the supply itself turns edge-on.
const GLOW: Record<PickupKind, number> = {
  tape: 0x35f17b, repair: 0x35f17b, overdrive: 0x249cff,
  homing: 0xca64ff, staple: 0xff941d,
};

function pickupHalo() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const radial = ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [r,a] of [[0,0.05],[0.37,0.18],[0.52,0.53],[0.55,1],[0.59,1],[0.62,0.58],[0.8,0.16],[1,0]]) {
    radial.addColorStop(r, 'rgba(255,255,255,' + a + ')');
  }
  ctx.fillStyle = radial;
  ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

interface Pickup { halo: THREE.Sprite; kind: PickupKind; active: boolean; pos: THREE.Vector3; root: THREE.Group; models: Record<PickupKind, THREE.Object3D>; t: number; life: number }

export class Pickups {
  group = new THREE.Group();
  list: Pickup[] = [];

  constructor(mats: MaterialBank) {
    const geos: Record<PickupKind, [THREE.BufferGeometry, THREE.Material]> = {
      repair: [merge([
        tint(new THREE.BoxGeometry(1.45, 0.45, 0.45), 0x18cc68),
        tint(new THREE.BoxGeometry(0.46, 1.45, 0.46), 0x18cc68),
        tint(new THREE.BoxGeometry(0.44, 0.44, 1.45), 0x18cc68),
        tint(new THREE.TorusGeometry(0.87, 0.06, 6, 32), 0xffffff),
      ]), mats.vertexMatte],
      staple: [merge([
        tint(new THREE.BoxGeometry(0.9, 0.36, 0.5), 0xc8ced4),
        tint(placed(new THREE.BoxGeometry(0.94, 0.08, 0.2), [0, 0.2, 0]), 0x2f6fc0),
        tint(placed(new THREE.BoxGeometry(0.5, 0.2, 0.52), [0.1, 0, 0]), 0xd8392b),
      ]), mats.vertexMatte],
      homing: [paperclipGeometry(1.2, 0.36, 0.05).rotateX(Math.PI / 2), mats.metal],
      tape: [merge([
        tint(new THREE.TorusGeometry(0.42, 0.17, 8, 20), 0xe9d79c),
        tint(new THREE.CylinderGeometry(0.27, 0.27, 0.3, 16).rotateX(Math.PI / 2), 0xa87b4c),
      ]), mats.vertexMatte],
      overdrive: [merge([
        tint(new THREE.TorusGeometry(0.5, 0.06, 6, 24).scale(1.3, 0.7, 1), 0xe0562e),
        tint(new THREE.TorusGeometry(0.5, 0.06, 6, 24).scale(1.3, 0.7, 1).rotateY(0.6), 0xf08a3c),
      ]), mats.vertexMatte],
    };
    const glowMap = pickupHalo();
    for (let i = 0; i < 14; i++) {
      const root = new THREE.Group();
      const models = {} as Record<PickupKind, THREE.Object3D>;
      for (const k of MODEL_KINDS) {
        const m = new THREE.Mesh(geos[k][0], geos[k][1]);
        m.castShadow = true;
        m.visible = false;
        root.add(m);
        models[k] = m;
      }
      const h = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowMap, depthWrite: false, transparent: true, toneMapped: false,
      }));
      h.scale.setScalar(3.6);
      root.add(h);
      root.visible = false;
      this.group.add(root);
      this.list.push({ halo: h, kind: 'tape', active: false, pos: new THREE.Vector3(), root, models, t: 0, life: 0 });
    }
  }

  clear() {
    for (const p of this.list) { p.active = false; p.root.visible = false; }
  }

  warmup(v: boolean) {
    for (const p of this.list) {
      p.root.visible = v || p.active;
      if (v) { p.root.position.set(0, -40, 0); for (const k of MODEL_KINDS) p.models[k].visible = true; }
      else for (const k of MODEL_KINDS) p.models[k].visible = p.active && k === p.kind;
    }
  }

  spawn(kind: PickupKind, pos: THREE.Vector3, life = 22) {
    // Reserve the last four slots for guaranteed carrier drops.
    const p = this.list.find((x, i) => !x.active && (i >= 10) === (kind === 'repair'));
    if (!p) return;
    p.active = true;
    p.kind = kind;
    p.halo.material.color.setHex(GLOW[kind]);
    p.pos.copy(pos);
    p.t = Math.random() * 6;
    p.life = life;
    p.root.visible = true;
    for (const k of MODEL_KINDS) p.models[k].visible = k === kind;
    p.root.position.copy(pos);
  }

  /** Returns the kind collected this frame, if any. */
  update(dt: number, playerPos: THREE.Vector3, alive: boolean): PickupKind | null {
    let got: PickupKind | null = null;
    for (const p of this.list) {
      if (!p.active) continue;
      p.t += dt;
      p.life -= dt;
      p.root.position.set(p.pos.x, p.pos.y + Math.sin(p.t * 2.2) * 0.25, p.pos.z);
      p.root.rotation.y = p.t * 1.6;
      const distance = p.pos.distanceTo(playerPos);
      p.halo.scale.setScalar(Math.max(3.65, distance * 0.063) * (1 + 0.045*Math.sin(3*p.t)));
      p.root.visible = p.life > 3 || Math.floor(p.life * 6) % 2 === 0;
      if (p.life <= 0) { p.active = false; p.root.visible = false; continue; }
      if (alive && !got && p.root.position.distanceToSquared(playerPos) < (p.kind === 'repair' ? 9 : 2.2 * 2.2)) {
        got = p.kind;
        p.active = false;
        p.root.visible = false;
      }
    }
    return got;
  }
}
