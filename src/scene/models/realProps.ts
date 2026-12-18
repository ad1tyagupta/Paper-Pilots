// Procedural, higher-detail replacements for the most visible low-poly kit props:
// the ceiling fan, the potted plant and the flat-screen monitor. Each returns a
// PropTemplate (bottom-centre pivot, world units) so the office instancing code
// treats them exactly like the loaded GLBs.
import * as THREE from 'three';
import { merge, normalize, placed } from '../geometry';
import type { PropName, PropTemplate } from '../props';
import type { TextureBank } from '../textures';

function lathe(profile: [number, number][], segments = 28) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

function template(name: PropName, parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[]): PropTemplate {
  const box = new THREE.Box3();
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  return { name, parts, size: box.getSize(new THREE.Vector3()) };
}

// ---------------------------------------------------------------------------- ceiling fan
function ceilingFan(tex: TextureBank): PropTemplate {
  const bronze = new THREE.MeshStandardMaterial({ color: 0x6f5f4c, metalness: 0.65, roughness: 0.38 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a36, map: tex.wood, roughness: 0.55 });
  const bowl = new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.35, emissive: 0xffe9c8, emissiveIntensity: 0.55 });
  const H = 2.3; // overall height, canopy at the top
  const metal: THREE.BufferGeometry[] = [
    // ceiling canopy, downrod, motor housing with a decorative band, switch housing
    placed(lathe([[0, 0], [0.3, 0], [0.42, 0.1], [0.46, 0.22], [0.2, 0.26], [0, 0.26]], 24), [0, H - 0.26, 0]),
    placed(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 10), [0, H - 0.66, 0]),
    placed(lathe([[0, 0], [0.62, 0], [0.8, 0.12], [0.82, 0.3], [0.7, 0.44], [0.3, 0.56], [0.12, 0.62], [0, 0.62]], 32), [0, 0.62, 0]),
    placed(new THREE.CylinderGeometry(0.84, 0.84, 0.06, 32), [0, 0.74, 0]),
    placed(lathe([[0, 0], [0.5, 0], [0.55, 0.12], [0.62, 0.2], [0, 0.2]], 24), [0, 0.42, 0]),
  ];
  const blades: THREE.BufferGeometry[] = [];
  // a blade: rounded tip, wider at the end, slightly pitched
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.26);
  shape.lineTo(2.6, -0.42);
  shape.quadraticCurveTo(3.25, -0.42, 3.25, 0);
  shape.quadraticCurveTo(3.25, 0.42, 2.6, 0.42);
  shape.lineTo(0, 0.26);
  shape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 6 });
  bladeGeo.rotateX(-Math.PI / 2);
  // planar UVs along the blade so the wood grain runs lengthwise
  const pos = bladeGeo.attributes.position as THREE.BufferAttribute;
  const uv = bladeGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) * 0.3, pos.getZ(i) * 0.9 + 0.5);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const b = bladeGeo.clone();
    b.rotateX(0.16); // pitch
    b.translate(0.95, 0.7, 0);
    b.rotateY(a);
    blades.push(b);
    // blade iron: a bent bracket from the motor to the blade
    const iron = placed(new THREE.BoxGeometry(0.9, 0.06, 0.22), [0.95, 0.72, 0], [0, 0, -0.12]);
    iron.rotateY(a);
    metal.push(iron);
  }
  const glass = placed(new THREE.SphereGeometry(0.46, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), [0, 0.42, 0]);
  return template('ceiling-fan', [
    { geometry: merge(metal), material: bronze },
    { geometry: merge(blades), material: wood },
    { geometry: merge([glass]), material: bowl },
  ]);
}

// ---------------------------------------------------------------------------- potted plant
function leaf(len: number, width: number, lean: number, droop: number, twist: number) {
  // a lance-shaped leaf as a strip that arches outward (local +x) and droops at the tip
  const S = 8;
  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= S; i++) {
    const t = i / S;
    const w = width * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - t * 0.25);
    const out = Math.sin(t * lean) * len * 0.75;
    const up = Math.sin(t * Math.PI * 0.5) * len - droop * t * t * len;
    const mid = 0.12 * w; // midrib fold so each half catches light differently
    for (const s of [-1, 0, 1]) verts.push(out, up + (s === 0 ? mid : 0), s * w * Math.cos(twist * t));
  }
  for (let i = 0; i < S; i++) {
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function pottedPlant(): PropTemplate {
  const pot = new THREE.MeshStandardMaterial({ color: 0xe9e3d8, roughness: 0.4 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 });
  const leaves = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  const potGeo = lathe([[0, 0], [0.5, 0], [0.56, 0.06], [0.7, 1.05], [0.78, 1.12], [0.78, 1.2], [0.7, 1.2], [0.66, 1.12]], 28);
  const soilGeo = placed(new THREE.CircleGeometry(0.67, 24).rotateX(-Math.PI / 2), [0, 1.08, 0]);
  const parts: THREE.BufferGeometry[] = [];
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const greens = [0x3f7a35, 0x4f8f3e, 0x5d9c48, 0x356b2e, 0x6aa852];
  for (let i = 0; i < 30; i++) {
    const inner = i < 10;
    const g = leaf(inner ? 1.7 + r() * 0.6 : 1.4 + r() * 0.9, 0.17 + r() * 0.08, inner ? 0.5 + r() * 0.4 : 1.1 + r() * 0.6, inner ? 0.15 : 0.35 + r() * 0.3, (r() - 0.5) * 0.8);
    g.rotateY((i * 2.39996) + r() * 0.3); // golden-angle spread
    g.translate((r() - 0.5) * 0.2, 1.05, (r() - 0.5) * 0.2);
    parts.push(normalize(g, greens[Math.floor(r() * greens.length)]));
  }
  return template('potted-plant', [
    { geometry: merge([potGeo]), material: pot },
    { geometry: merge([soilGeo]), material: soil },
    { geometry: merge(parts), material: leaves },
  ]);
}

// ---------------------------------------------------------------------------- monitor
function monitor(): PropTemplate {
  const plastic = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.45, metalness: 0.1 });
  const screen = new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.12, metalness: 0.4, emissive: 0x1b2a3a, emissiveIntensity: 0.6 });
  const W = 2.0, Hs = 1.2, y0 = 0.42;
  const body = merge([
    placed(new THREE.BoxGeometry(W, Hs, 0.07), [0, y0 + Hs / 2, 0]),
    placed(new THREE.BoxGeometry(W * 0.55, Hs * 0.6, 0.12), [0, y0 + Hs / 2, -0.08]), // back housing
    placed(new THREE.BoxGeometry(0.16, 0.62, 0.08), [0, 0.34, -0.12], [-0.12, 0, 0]), // neck
    placed(new THREE.CylinderGeometry(0.42, 0.46, 0.05, 28), [0, 0.025, -0.06], [0, 0, 0], [1.25, 1, 0.8]), // base
  ]);
  const glass = placed(new THREE.PlaneGeometry(W - 0.1, Hs - 0.1), [0, y0 + Hs / 2 + 0.02, 0.0355]);
  return template('computer-screen', [
    { geometry: body, material: plastic },
    { geometry: merge([glass]), material: screen },
  ]);
}

/** Swaps the procedural versions in over the loaded low-poly kit props. */
export function upgradeProps(props: Map<PropName, PropTemplate>, tex: TextureBank) {
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xf6efde, roughness: 0.38 });
  const cup = lathe([[0, 0], [0.28, 0], [0.34, 0.04], [0.37, 0.14], [0.38, 0.76],
    [0.36, 0.79], [0.33, 0.77], [0.32, 0.16], [0.27, 0.09], [0, 0.09]]);
  const handle = new THREE.TorusGeometry(0.21, 0.052, 8, 22).translate(0.48, 0.44, 0);
  props.set('mug', template('mug', [{ geometry: merge([cup, handle]), material: ceramic }]));
  props.set('ceiling-fan', ceilingFan(tex));
  props.set('potted-plant', pottedPlant());
  props.set('computer-screen', monitor());
}
