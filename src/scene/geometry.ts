// Small geometry helpers for crisp, low-poly papercraft parts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Box whose UVs scale with its size so tiled textures keep a constant density. */
export function boxUV(w: number, h: number, d: number, density = 0.18): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    let su = d, sv = h;
    if (nx > 0.5) { su = d; sv = h; } else if (ny > 0.5) { su = w; sv = d; } else { su = w; sv = h; }
    uv.setXY(i, uv.getX(i) * su * density, uv.getY(i) * sv * density);
  }
  return g;
}

/** Ensures a geometry is non-indexed and carries position/normal/uv/color so it can merge. */
export function normalize(g: THREE.BufferGeometry, color?: THREE.ColorRepresentation): THREE.BufferGeometry {
  let geo = g.index ? g.toNonIndexed() : g;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  const c = new THREE.Color(color ?? 0xffffff);
  if (!geo.attributes.color || color !== undefined) {
    const arr = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  }
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
  geo.morphAttributes = {};
  return geo;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map((p) => normalize(p)), false);
  if (!g) throw new Error('merge failed');
  return g;
}

export function placed(g: THREE.BufferGeometry, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
  return g.applyMatrix4(m);
}

/**
 * Builds a faceted mesh from a list of triangles. Each triangle keeps its own flat
 * normal so folds read as crisp creases. UVs are planar (x,z) for paper grain.
 */
export function facets(tris: number[][][], colors?: THREE.ColorRepresentation[], uvScale = 0.9): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const c = new THREE.Color();
  tris.forEach((t, i) => {
    c.set(colors ? colors[i % colors.length] : 0xffffff);
    for (const v of t) {
      pos.push(v[0], v[1], v[2]);
      col.push(c.r, c.g, c.b);
      uv.push(v[0] * uvScale + 0.5, v[2] * uvScale + 0.5);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Mirrors triangles across the X=0 plane (keeps winding consistent). */
export function mirrorX(tris: number[][][]): number[][][] {
  return tris.map((t) => [[-t[0][0], t[0][1], t[0][2]], [-t[2][0], t[2][1], t[2][2]], [-t[1][0], t[1][1], t[1][2]]]);
}

/** A bent-wire paperclip lying in the XZ plane, centred, long axis along X. */
export function paperclipGeometry(length = 1, width = 0.28, tube = 0.025): THREE.BufferGeometry {
  const L = length / 2;
  const w = width / 2;
  const pts: THREE.Vector3[] = [];
  const arc = (cx: number, r: number, a0: number, a1: number, n = 8) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, 0, Math.sin(a) * r));
    }
  };
  // outer loop -> inner loop -> innermost, like a real Gem clip
  pts.push(new THREE.Vector3(-L * 0.35, 0, -w * 0.45));
  pts.push(new THREE.Vector3(L - w, 0, -w * 0.45 + 0.0));
  arc(L - w, w * 0.9, -Math.PI / 2, Math.PI / 2);
  pts.push(new THREE.Vector3(-L + w, 0, w * 0.9));
  arc(-L + w, w * 0.9, Math.PI / 2, Math.PI * 1.5);
  pts.push(new THREE.Vector3(L - w * 1.4, 0, -w * 0.9));
  arc(L - w * 1.4, w * 0.6, -Math.PI / 2, Math.PI / 2);
  pts.push(new THREE.Vector3(-L * 0.55, 0, w * 0.6 - 0.0));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
  return new THREE.TubeGeometry(curve, 64, tube, 5, false);
}
