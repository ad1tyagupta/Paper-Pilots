// Vintage toybox desk fan (cream + pastel blue). Built as two shared geometries
// so every fan in the office draws as two instanced meshes. Blows along +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { merge, placed } from '../geometry';

export const FAN_HEAD_Y = 2.15;
export const FAN_RADIUS = 1.05;

function tint(g: THREE.BufferGeometry, color: number) {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  n.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return n;
}

export function fanBodyGeometry(): THREE.BufferGeometry {
  const cream = 0xf3ecd9;
  const blue = 0x9cc3df;
  const parts: THREE.BufferGeometry[] = [];
  parts.push(tint(placed(new RoundedBoxGeometry(1.7, 0.32, 1.3, 2, 0.12), [0, 0.16, 0]), cream));
  parts.push(tint(placed(new RoundedBoxGeometry(1.66, 0.12, 1.26, 1, 0.055), [0, 0.04, 0]), blue));
  parts.push(tint(placed(new THREE.BoxGeometry(0.9, 0.06, 0.34), [0, 0.34, 0.38]), blue));
  for (let i = 0; i < 4; i++) parts.push(tint(placed(new THREE.BoxGeometry(0.16, 0.12, 0.16), [-0.3 + i * 0.2, 0.42, 0.38]), i === 3 ? blue : 0xfbf7ee));
  parts.push(tint(placed(new THREE.CylinderGeometry(0.17, 0.26, 1.5, 10), [0, 1.05, -0.1]), cream));
  parts.push(tint(placed(new THREE.SphereGeometry(0.42, 12, 8), [0, FAN_HEAD_Y, -0.38], [0, 0, 0], [1, 1, 1.15]), cream));
  // cage: front + back rings, inner ring, spokes, centre badge
  const ringF = new THREE.TorusGeometry(FAN_RADIUS, 0.045, 6, 40);
  parts.push(tint(placed(ringF, [0, FAN_HEAD_Y, 0.22]), cream));
  parts.push(tint(placed(new THREE.TorusGeometry(FAN_RADIUS, 0.04, 6, 40), [0, FAN_HEAD_Y, -0.12]), cream));
  parts.push(tint(placed(new THREE.TorusGeometry(0.62, 0.012, 5, 32), [0, FAN_HEAD_Y, 0.3]), cream));
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const spoke = new THREE.CylinderGeometry(0.013, 0.013, FAN_RADIUS, 4);
    spoke.translate(0, FAN_RADIUS / 2, 0);
    spoke.rotateX(-0.14);
    spoke.rotateZ(a);
    spoke.translate(0, FAN_HEAD_Y, 0.39);
    parts.push(tint(spoke, cream));
    const side = new THREE.CylinderGeometry(0.015, 0.015, 0.36, 3);
    side.rotateX(Math.PI / 2);
    side.translate(Math.cos(a + Math.PI / 2) * FAN_RADIUS, FAN_HEAD_Y + Math.sin(a + Math.PI / 2) * FAN_RADIUS, 0.05);
    parts.push(tint(side, cream));
  }
  parts.push(tint(placed(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16), [0, FAN_HEAD_Y, 0.39], [Math.PI / 2, 0, 0]), 0xfbf7ee));
  return merge(parts);
}

export function fanBladeGeometry(): THREE.BufferGeometry {
  // three soft rounded blades, centred at origin, spinning around Z
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.CircleGeometry(0.42, 14);
    b.scale(0.82, 1, 1);
    b.translate(0, 0.5, 0);
    b.rotateY(0.2);
    b.rotateZ((i / 3) * Math.PI * 2);
    parts.push(b);
  }
  parts.push(new THREE.CylinderGeometry(0.14, 0.14, 0.2, 10).rotateX(Math.PI / 2));
  return merge(parts);
}
