// Loads the hand-picked office GLBs, normalises their scale and pivot, harmonises
// materials into the matte papercraft palette, and instances repeated props.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type PropName =
  | 'desk' | 'office-chair' | 'computer-screen' | 'file-cabinet' | 'bookshelf' | 'potted-plant'
  | 'desk-lamp' | 'mug' | 'air-vent' | 'kitchen-bar' | 'coffee-machine' | 'ceiling-fan';

/** Normalisation target: the size of the given axis in world units (1 unit ≈ 30 cm). */
const TARGETS: Record<PropName, { axis: 'y' | 'max'; size: number }> = {
  desk: { axis: 'y', size: 2.5 },
  'office-chair': { axis: 'y', size: 3.3 },
  'computer-screen': { axis: 'y', size: 1.5 },
  'file-cabinet': { axis: 'y', size: 4.4 },
  bookshelf: { axis: 'y', size: 6.2 },
  'potted-plant': { axis: 'y', size: 3.6 },
  'desk-lamp': { axis: 'y', size: 2.0 },
  mug: { axis: 'y', size: 0.75 },
  'air-vent': { axis: 'max', size: 3.4 },
  'kitchen-bar': { axis: 'y', size: 3.0 },
  'coffee-machine': { axis: 'y', size: 1.5 },
  'ceiling-fan': { axis: 'max', size: 9 },
};

export interface PropPart { geometry: THREE.BufferGeometry; material: THREE.Material }
export interface PropTemplate { name: PropName; parts: PropPart[]; size: THREE.Vector3 }

const WARM = new THREE.Color(0xffe6c4);
const matCache = new Map<string, THREE.MeshStandardMaterial>();

function harmonize(src: THREE.Material): THREE.MeshStandardMaterial {
  const s = src as THREE.MeshStandardMaterial;
  const key = `${s.color?.getHexString() ?? 'fff'}|${s.map?.uuid ?? ''}|${s.metalness ?? 0}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  const color = (s.color ?? new THREE.Color(1, 1, 1)).clone();
  // lift near-black office-pack colours so the toybox palette stays warm and readable
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  if (hsl.l < 0.16) color.setHSL(hsl.h, Math.min(hsl.s, 0.45), 0.16 + hsl.l * 0.5);
  color.lerp(WARM, 0.1);
  const metallic = (s.metalness ?? 0) > 0.5;
  const m = new THREE.MeshStandardMaterial({
    color,
    map: s.map ?? null,
    roughness: metallic ? 0.55 : 0.86 + Math.random() * 0.06,
    metalness: metallic ? 0.3 : 0,
    transparent: false,
    side: THREE.FrontSide,
  });
  if (m.map) {
    m.map.colorSpace = THREE.SRGBColorSpace;
    m.map.anisotropy = 4;
  }
  matCache.set(key, m);
  return m;
}

function toTemplate(name: PropName, root: THREE.Object3D): PropTemplate {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const t = TARGETS[name];
  const ref = t.axis === 'y' ? size.y : Math.max(size.x, size.y, size.z);
  const scale = ref > 0 ? t.size / ref : 1;
  const center = box.getCenter(new THREE.Vector3());
  // pivot: bottom centre
  const pivot = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  const parts: PropPart[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(pivot, mesh.matrixWorld));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.length > 1 && geo.groups.length) {
      for (const g of geo.groups) {
        const sub = geo.clone();
        sub.clearGroups();
        if (sub.index) {
          const idx = Array.from(sub.index.array).slice(g.start, g.start + g.count);
          sub.setIndex(idx);
        }
        parts.push({ geometry: sub, material: harmonize(mats[g.materialIndex ?? 0]) });
      }
    } else {
      parts.push({ geometry: geo, material: harmonize(mats[0]) });
    }
  });
  return { name, parts, size: size.multiplyScalar(scale) };
}

export async function loadProps(onProgress: (f: number) => void): Promise<Map<PropName, PropTemplate>> {
  const loader = new GLTFLoader();
  // these three are built procedurally in models/realProps.ts
  const SKIP: PropName[] = ['ceiling-fan', 'potted-plant', 'computer-screen'];
  const names = (Object.keys(TARGETS) as PropName[]).filter((n) => !SKIP.includes(n));
  const out = new Map<PropName, PropTemplate>();
  let done = 0;
  await Promise.all(
    names.map(async (n) => {
      try {
        const gltf = await loader.loadAsync(`assets/models/${n}.glb`);
        out.set(n, toTemplate(n, gltf.scene));
      } catch (e) {
        console.warn('prop failed to load', n, e);
      }
      done++;
      onProgress(done / names.length);
    }),
  );
  return out;
}

/** One InstancedMesh per part; returns the group holding them. */
export function instanceProp(t: PropTemplate | undefined, matrices: THREE.Matrix4[], cast = true, receive = true): THREE.Group {
  const g = new THREE.Group();
  if (!t || matrices.length === 0) return g;
  for (const p of t.parts) {
    const im = new THREE.InstancedMesh(p.geometry, p.material, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = cast;
    im.receiveShadow = receive;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    g.add(im);
  }
  return g;
}

export function propMatrix(x: number, y: number, z: number, rotY = 0, scale = 1, rotX = 0, rotZ = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ')),
    new THREE.Vector3(scale, scale, scale),
  );
}
