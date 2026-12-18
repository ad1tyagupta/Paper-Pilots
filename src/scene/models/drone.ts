// Sticky-Note Cube Drone: yellow folded cube with a hand-drawn face, pastel blue
// side fins, a little origami tail and a spinning paperclip rotor.
import * as THREE from 'three';
import { facets, merge, mirrorX, paperclipGeometry, placed } from '../geometry';
import type { MaterialBank } from '../materials';

let bodyGeo: THREE.BufferGeometry | null = null;
let finGeo: THREE.BufferGeometry | null = null;
let rotorGeo: THREE.BufferGeometry | null = null;
let chuteGeo: THREE.BufferGeometry | null = null;

function makeBody() {
  const g = new THREE.BoxGeometry(0.9, 0.9, 0.9);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // face order: +x, -x, +y, -y, +z, -z (4 verts each). +z gets the face half of the atlas.
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      const u = uv.getX(i);
      uv.setX(i, f === 4 ? 0.5 + u * 0.5 : u * 0.5);
    }
  }
  return g;
}

function makeFins() {
  const blue = 0x9fcbe8;
  const yellow = 0xf6e07a;
  const fin = [
    [[0.45, 0.02, 0.22], [0.45, 0.02, -0.25], [0.9, 0.08, -0.12]],
    [[0.45, 0.02, 0.22], [0.9, 0.08, -0.12], [0.78, 0.0, 0.08]],
    [[0.45, -0.02, -0.25], [0.9, 0.08, -0.12], [0.62, -0.12, -0.2]],
  ];
  const tail = [
    [[0, 0.44, -0.2], [0, 0.44, -0.46], [0, 0.78, -0.56]],
    [[0, 0.44, -0.46], [0.18, 0.46, -0.6], [0, 0.6, -0.5]],
    [[0, 0.44, -0.46], [-0.18, 0.46, -0.6], [0, 0.6, -0.5]],
  ];
  const fins = facets([...fin, ...mirrorX(fin)], [blue], 1);
  const tailG = facets(tail, [yellow], 1);
  const hub = placed(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), [0, 0.48, 0]);
  const hub2 = placed(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 12), [0, 0.68, 0]);
  const shaft = placed(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), [0, 0.6, 0]);
  return merge([
    fins,
    facets([
      [[-0.45, 0.45, 0.45], [0.45, 0.45, 0.45], [0, 0.49, -0.12]],
      [[0.45, 0.45, 0.45], [0.45, 0.45, -0.45], [0.49, 0, 0]],
      [[-0.45, 0.45, 0.45], [-0.45, 0.45, -0.45], [-0.49, 0, 0]],
    ], [0xffed99, 0xe8c854, 0xffdf72]),
    tailG,
    normalizeColor(hub, 0xa87b4c),
    normalizeColor(hub2, 0xa87b4c),
    normalizeColor(shaft, 0x9aa1a8),
  ]);
}

function normalizeColor(g: THREE.BufferGeometry, color: number) {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  n.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return n;
}

function makeRotor() {
  const a = paperclipGeometry(1.05, 0.26, 0.023).translate(0.48, 0, 0);
  const b = paperclipGeometry(1.05, 0.26, 0.023).translate(0.48, 0, 0).rotateY(Math.PI);
  b.translate(0, 0.025, 0);
  return merge([a, b]);
}

function makeChute() {
  // Sticky-note parachute: a yellow folded square canopy + strings as thin quads.
  const pink = 0xf7c83a;
  const s = 0.9;
  const h = 1.5;
  const top = [0, h + 0.35, 0];
  const corners = [[s, h, s], [s, h, -s], [-s, h, -s], [-s, h, s]];
  const tris: number[][][] = [];
  for (let i = 0; i < 4; i++) tris.push([top, corners[i], corners[(i + 1) % 4]]);
  const canopy = facets(tris, [pink, 0xffdc6a], 0.6);
  const strings: THREE.BufferGeometry[] = corners.map((c) => {
    const len = Math.hypot(c[0], c[1] - 0.45, c[2]);
    const cyl = new THREE.CylinderGeometry(0.01, 0.01, len, 3);
    cyl.translate(0, len / 2, 0);
    const dir = new THREE.Vector3(c[0], c[1] - 0.45, c[2]).normalize();
    cyl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    cyl.translate(0, 0.45, 0);
    return normalizeColor(cyl, 0xeeeeee);
  });
  return merge([canopy, ...strings]);
}

export interface DroneModel {
  root: THREE.Group;
  body: THREE.Group;
  rotor: THREE.Mesh;
  chute: THREE.Mesh;
}

export function buildDrone(mats: MaterialBank, scale = 1): DroneModel {
  bodyGeo ??= makeBody();
  finGeo ??= makeFins();
  rotorGeo ??= makeRotor();
  chuteGeo ??= makeChute();
  const root = new THREE.Group();
  const body = new THREE.Group();
  const cube = new THREE.Mesh(bodyGeo, mats.droneBody);
  cube.castShadow = true;
  const fins = new THREE.Mesh(finGeo, mats.paperVertex);
  fins.castShadow = true;
  const rotor = new THREE.Mesh(rotorGeo, mats.metal);
  rotor.position.y = 0.74;
  const chute = new THREE.Mesh(chuteGeo, mats.paperVertex);
  chute.visible = false;
  body.add(cube, fins, rotor, chute);
  body.scale.setScalar(scale);
  root.add(body);
  return { root, body, rotor, chute };
}
