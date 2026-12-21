// "THE CEO'S CARDBOARD CARRIER": corrugated cardboard bomber with paperclip
// propellers, four destructible rocket pods and warning sprites. +Z forward.
import * as THREE from 'three';
import { boxUV, merge, paperclipGeometry, placed } from '../geometry';
import type { MaterialBank } from '../materials';
import type { TextureBank } from '../textures';

export interface BossModel {
  root: THREE.Group;
  body: THREE.Group;
  props: THREE.Object3D[];
  wing: THREE.Group;
  pods: THREE.Mesh[];
  podOffsets: THREE.Vector3[];
  warnings: THREE.Sprite[];
  podMaterial: THREE.MeshStandardMaterial;
}

function tint(g: THREE.BufferGeometry, color: number) {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  n.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return n;
}

export function buildBoss(mats: MaterialBank, tex: TextureBank): BossModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Keep the starboard wing as a rigid assembly so it can tear away.
  const wing = new THREE.Group();
  body.add(wing);
  function splitWing(parts: THREE.BufferGeometry[], material: THREE.Material, shadow = false) {
    const attached: THREE.BufferGeometry[] = [], loose: THREE.BufferGeometry[] = [];
    for (const part of parts) {
      part.computeBoundingBox();
      const bounds = part.boundingBox!;
      (bounds.min.x + bounds.max.x > 3.6 && bounds.max.z > -2 ? loose : attached).push(part);
    }
    for (const [parent, pieces] of [[body, attached], [wing, loose]] as const) {
      const mesh = new THREE.Mesh(merge(pieces), material);
      mesh.castShadow = mesh.receiveShadow = shadow;
      parent.add(mesh);
    }
  }

  const d = 0.22;
  const hull: THREE.BufferGeometry[] = [
    placed(boxUV(2.4, 1.9, 8.6, d), [0, 0, -0.4]),
    placed(boxUV(1.8, 1.0, 2.4, d), [0, 1.25, 1.6]),
    placed(boxUV(1.5, 0.5, 3.6, d), [0, 1.2, -1.4]),
    // long straight high wing, slightly tapered with a little dihedral
    placed(boxUV(8.6, 0.3, 3.2, d), [-5.1, 0.75, 0.6], [0, 0, -0.04]),
    placed(boxUV(8.6, 0.3, 3.2, d), [5.1, 0.75, 0.6], [0, 0, 0.04]),
    placed(boxUV(2.6, 0.26, 2.3, d), [-10.4, 0.98, 0.25], [0, 0, -0.04]),
    placed(boxUV(2.6, 0.26, 2.3, d), [10.4, 0.98, 0.25], [0, 0, 0.04]),
    // wing patches for that taped-together look
    placed(boxUV(1.6, 0.12, 1.1, d), [-3.4, 0.96, 0.9]),
    placed(boxUV(1.4, 0.12, 1.0, d), [6.2, 1.02, 0.3]),
    // engine nacelles under the wing
    placed(boxUV(1.25, 1.1, 3.6, d), [-3.4, 0.2, 1.0]),
    placed(boxUV(1.25, 1.1, 3.6, d), [3.4, 0.2, 1.0]),
    // Stepped collars, cowlings and reinforcement panels around each engine.
    ...[-1, 1].flatMap(side => [
      placed(new THREE.CylinderGeometry(0.73, 0.76, 0.52, 10), [side * 3.4, 0.2, 2.69], [Math.PI / 2, 0, 0]),
      placed(boxUV(1.52, 0.09, 2.64, d), [side * 3.4, 0.91, 0.64], [0, 0, side * 0.04]),
      placed(boxUV(2.45, 0.07, 0.66, d), [side * 6.15, 0.98, -0.51], [0, 0, side * 0.04]),
      placed(boxUV(0.09, 0.52, 2.06, d), [side * 1.22, -0.31, 2.42]),
    ]),
    // twin fins and a flat stabiliser
    placed(boxUV(6.4, 0.22, 1.9, d), [0, 0.55, -4.4]),
    ...[-1, 1].map(side => placed(boxUV(0.23, 2.6, 2.2, d), [side * 1.56, 1.86, -4.3], [0, 0, -side * 0.1])),
    // under-fuselage keel box
    placed(boxUV(1.6, 0.6, 4.5, d), [0, -1.1, -0.2]),
  ];
  // pyramidal nose
  const nose = new THREE.CylinderGeometry(0.06, 1.7, 2.8, 4, 1);
  nose.rotateY(Math.PI / 4);
  nose.rotateX(Math.PI / 2);
  nose.scale(1.0, 0.82, 1);
  nose.translate(0, -0.12, 5.2);
  hull.push(nose);
  splitWing(hull, mats.cardboard, true);

  // ---- details: windows, red stripes, staples (vertex coloured, one draw)
  const det: THREE.BufferGeometry[] = [
    tint(placed(new THREE.BoxGeometry(1.84, 0.5, 0.06), [0, 1.35, 2.89], [-0.18, 0, 0]), 0x2a2f38),
    tint(placed(new THREE.BoxGeometry(0.06, 0.45, 1.6), [0.92, 1.35, 1.6]), 0x2a2f38),
    tint(placed(new THREE.BoxGeometry(0.06, 0.45, 1.6), [-0.92, 1.35, 1.6]), 0x2a2f38),

    tint(placed(new THREE.BoxGeometry(0.9, 0.06, 0.5), [-8.2, 1.04, 1.7]), 0xd23a2c),
    tint(placed(new THREE.BoxGeometry(0.9, 0.06, 0.5), [8.2, 1.04, 1.7]), 0xd23a2c),
  ];
  for (let i = 0; i < 14; i++) {
    const x = (2 + i % 7) * (i < 7 ? -1 : 1);
    const height = 0.915 + (Math.abs(x) - 5.1) * 0.04;
    det.push(tint(placed(new THREE.BoxGeometry(0.4, 0.04, 0.05), [x, height, -0.3 + (i % 3) * 0.6]), 0xc0c6cc));
  }
  for (let i = 0; i < 6; i++) det.push(tint(placed(new THREE.BoxGeometry(0.05, 0.04, 0.4), [1.21, 0.4 - i * 0.25, -2 + i * 0.6]), 0xc0c6cc));
  for (const side of [-1, 1]) {
    det.push(tint(placed(new THREE.BoxGeometry(0.05, 0.055, 3.15), [side * 0.62, 0.39, 5.15], [0.32, -side * 0.4, 0]), 0x845834));
  }
  const edges: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const bank = side * 0.04;
    // Crimson visor, layered armour and wing identification bands.
    det.push(
      tint(placed(new THREE.BoxGeometry(.77,.125,.07), [side*.43,1.34,2.99], [0,0,side*.21]),0xed2616),
      tint(placed(boxUV(1.08,.13,.53,d), [side*.49,1.68,2.78], [0,0,side*.14]),0x482921),
      tint(placed(new THREE.BoxGeometry(.11,.58,2.2), [side*1.23,-.27,2.45]),0x512b25),
      tint(placed(new THREE.BoxGeometry(.12,.14,2.2), [side*1.24,-.18,2.45]),0xc52217),
      tint(placed(new THREE.BoxGeometry(.19,.3,2.32), [side*11.72,1.92,.25],[0,0,-side*.16]),0x991e16)
    );
    for (let i=0; i<3; i++) {
      const x = 8.06 + i*.47;
      const y = .75 + (x-5.1)*.04;
      det.push(tint(placed(new THREE.BoxGeometry(.31,.35,3.26), [side*x,y,.6],[0,0,bank]), i===1 ? 0xffcf54 : 0x442723));
    }
    // Serrated cream paper teeth set into the dark cheek panels.
    for (let i=0; i<6; i++) {
      det.push(tint(placed(new THREE.ConeGeometry(.16,.33,4),
        [side*1.29,-.35,1.57+i*.35], [Math.PI,0,0]),0xffeacc));
    }
    for(let i=0;i<4;i++) {
      det.push(tint(placed(new THREE.BoxGeometry(.12,.07,1.25),
        [side*(3.07+i*.22),.95,.66]),0x362420));
    }
    // Lapped card cheek panels and metal fasteners on the folded nose.
    det.push(
      tint(placed(new THREE.BoxGeometry(0.08, 0.55, 1.85), [side * 0.79, -0.09, 4.82], [0, -side * 0.405, 0]), 0xbc8b59),
      tint(placed(new THREE.BoxGeometry(0.08, 0.52, 0.09), [side * 0.95, 1.35, 1.68]), 0xc09b70),
      tint(placed(new THREE.BoxGeometry(0.075, 0.095, 1.86), [side * 0.94, 1.09, 1.75]), 0xcaa477),
    );
    for (const z of [4.47, 4.68]) {
      det.push(tint(placed(new THREE.BoxGeometry(0.06, 0.32, 0.045),
        [side * (0.842 + (4.82 - z) * 0.429), -0.08, z], [0, -side * 0.405, 0]), 0xddd9ce));
    }
    // Faceted spinner in front of the crossed clips.
    det.push(tint(placed(new THREE.CylinderGeometry(0.08, 0.33, 0.27, 8),
      [side * 3.4, 0.2, 3.76], [Math.PI / 2, 0, 0]), 0xd8a56a));
    for (const [radius, depth, color] of [[0.61, 2.97, 0x51311f], [0.48, 3.01, 0xbd8350], [0.39, 3.06, 0x382d29]]) {
      det.push(tint(placed(new THREE.CylinderGeometry(radius, radius, 0.07, 12), [side * 3.4, 0.2, depth], [Math.PI / 2, 0, 0]), color));
    }
    for (let i = 0; i < 4; i++) {
      det.push(tint(placed(new THREE.BoxGeometry(0.065, 0.36, 0.08), [side * 1.21, 0.46, 1.9 + i * 0.23], [0.27, 0, 0]), 0x462f21));
    }
    for (const [span, x, y, z, thickness] of [[8.6, 5.1, 0.75, 2.204, 0.3], [2.6, 10.4, 0.98, 1.404, 0.26]]) {
      const edge = new THREE.PlaneGeometry(span, thickness);
      const uv = edge.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setX(j, uv.getX(j) * span / 1.8);
      edges.push(placed(edge, [side * x, y, z], [0, 0, bank]));
    }
    det.push(tint(placed(new THREE.BoxGeometry(0.25, 0.42, 1.24), [side * 1.64, 2.66, -4.55], [0, 0, -side * 0.1]), 0xbb3321));
    det.push(tint(placed(new THREE.BoxGeometry(0.16, 1.08, 2.3), [side * 11.64, 1.48, 0.25], [0, 0, -side * 0.16]), 0xb78653));
    for (const x of [4.9, 7.6, 10.7]) {
      const y = x > 10 ? 0.98 : 0.75 + (x - 5.1) * 0.04;
      det.push(tint(placed(new THREE.BoxGeometry(0.28, 0.325, x > 10 ? 2.32 : 3.22), [side * x, y, x > 10 ? 0.25 : 0.6], [0, 0, bank]), 0xe2bd89));
    }
  }
  for (const x of [-0.84, 0, 0.84]) {
    det.push(tint(placed(new THREE.BoxGeometry(0.085, 0.59, 0.11), [x, 1.35, 2.93], [-0.18, 0, 0]), 0xb9915c));
  }
  splitWing(edges, mats.cardEdge);
  splitWing(det, mats.vertexMatte);

  // ---- paperclip propellers
  const props: THREE.Object3D[] = [];
  const clip = merge([paperclipGeometry(2.6, 0.5, 0.05), paperclipGeometry(2.6, 0.5, 0.05).rotateY(Math.PI / 2)]);
  clip.rotateX(Math.PI / 2);
  for (const x of [-3.4, 3.4]) {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.9, 10).rotateX(Math.PI / 2), mats.cardboard);
    hub.position.set(x, 0.2, 3.1);
    const assembly = x > 0 ? wing : body;
    assembly.add(hub);
    const p = new THREE.Mesh(clip, mats.metal);
    p.position.set(x, 0.2, 3.6);
    assembly.add(p);
    props.push(p);
  }

  // ---- 4 rocket pods (each its own mesh so it can be destroyed)
  // Rolled paper tubes with contrasting lips, like the reference carrier.
  function launcher(count: number, radius: number, color: number) {
    const tubes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i + 0.5) * Math.PI * 2 / count;
      const x = Math.cos(a) * 0.305, y = Math.sin(a) * 0.305;
      tubes.push(
        tint(placed(new THREE.CylinderGeometry(radius, radius, 0.3, 12, 1, true), [x,y,1.19], [Math.PI / 2,0,0]), color),
        tint(placed(new THREE.RingGeometry(radius - 0.045, radius, 12), [x,y,1.34]), color),
        tint(placed(new THREE.CircleGeometry(radius - 0.044, 12), [x,y,1.315]), 0x281613),
      );
    }
    return merge([
    tint(new THREE.CylinderGeometry(0.55, 0.55, 2.1, 12).rotateX(Math.PI / 2), 0xb98b57),
    tint(placed(new THREE.CylinderGeometry(0.56, 0.56, 0.12, 12), [0, 0, 0.6], [Math.PI / 2, 0, 0]), 0x8a6235),
    ...tubes,
    tint(placed(new THREE.RingGeometry(0.485, 0.56, 12), [0,0,1.06]), 0xe4b879),
    tint(placed(new THREE.CircleGeometry(0.49, 16), [0, 0, 1.055]), 0x321d17),
    tint(placed(new THREE.BoxGeometry(0.12, 0.5, 0.6), [0, 0.5, 0]), 0x9b7445),
    ]);
  }
  const inner = launcher(4, 0.182, 0xffdfac);
  const outer = launcher(6, 0.142, 0xff5241);
  const podMaterial = mats.vertexMatte.clone();
  podMaterial.emissive = new THREE.Color(0xff2a10);
  podMaterial.emissiveIntensity = 0;
  const pods: THREE.Mesh[] = [];
  const podOffsets = [new THREE.Vector3(-6.2, 0.05, 0.7), new THREE.Vector3(-8.8, 0.15, 0.4), new THREE.Vector3(6.2, 0.05, 0.7), new THREE.Vector3(8.8, 0.15, 0.4)];
  for (const o of podOffsets) {
    const m = new THREE.Mesh(Math.abs(o.x) > 8 ? outer : inner, podMaterial);
    m.position.copy(o);
    m.castShadow = true;
    body.add(m);
    pods.push(m);
  }

  // ---- telegraph warning signs
  const warnMat = new THREE.SpriteMaterial({ map: tex.warning, depthTest: false, transparent: true });
  const warnings: THREE.Sprite[] = [];
  for (const x of [-6.5, 6.5]) {
    const s = new THREE.Sprite(warnMat);
    s.position.set(x, 3.0, 0.5);
    s.scale.setScalar(1.6);
    s.visible = false;
    s.renderOrder = 10;
    body.add(s);
    warnings.push(s);
  }
  return { root, body, wing, props, pods, podOffsets, warnings, podMaterial };
}
