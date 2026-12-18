// Procedural folded-paper planes. Local space: +Z forward, +Y up, wings along X.
import * as THREE from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import type { PlaneId } from '../../config';
import { facets, mirrorX } from '../geometry';
import type { MaterialBank } from '../materials';

type Tri = number[][];

function both(right: Tri[]): Tri[] {
  return [...right, ...mirrorX(right)];
}

// Turn the exposed edge back under the wing. The narrow end faces catch
// the light while the darker underside remains visible from behind.
function hem(a: number[], b: number[], thickness = 0.013): Tri[] {
  const under = ([x,y,z]: number[]) => [x, y - thickness, z];
  const tuck = ([x,y,z]: number[]) => [x*0.94, y - thickness*1.5, z+0.074];
  return [[a,b,under(a)], [b,under(b),under(a)],
    [under(a),under(b),tuck(b)], [under(a),tuck(b),tuck(a)]];
}

// The four silhouettes share a folded keel and a raised, overlapping nose.
const profiles = {
  swift:  { nose:.78, tail:-.31, fork:[.39,.1,-.81], tip:[.71,.22,-.43], elbow:[.42,.14,.12] },
  manta:  { nose:.55, tail:-.64, fork:[.45,.07,-.38], tip:[.95,.25,-.29], elbow:[.73,.12,.22] },
  comet:  { nose:.99, tail:-.61, fork:[.24,.06,-.63], tip:[.45,.16,-.72], elbow:[.32,.11,-.18] },
  falcon: { nose:.81, tail:-.62, fork:[.38,.08,-.56], tip:[.73,.04,-.49], elbow:[.69,.09,-.12] },
};
function signatureTris(kind: keyof typeof profiles) {
  const {nose,tail,fork,tip,elbow} = profiles[kind];
  const a = [0,0,nose], b = [0,0,tail], c = [.21,.1,-.15], k = [.02,-.19,tail+.07];
  const ridge = [.035,.16,tail+.06], flap = [.19,.115,-.16];
  const wing = [[a,b,c],[a,c,elbow],[b,fork,c],[c,fork,tip],[c,tip,elbow],
    [a,k,b],[k,a,[.01,-.085,nose*.46]],[a,ridge,flap],[ridge,b,flap],[a,b,ridge],
    ...hem(b,fork),...hem(fork,tip),...hem(tip,elbow),...hem(ridge,flap)];
  if (kind === 'falcon' || kind === 'comet') {
    const fin = [fork[0]+.055,kind==='falcon'?.42:.29,fork[2]-.03];
    const leading = [fin[0],fin[1]-.05,fin[2]+.16];
    wing.push([fork,fin,c],[fin,leading,c],...hem(fin,leading));
  } else {
    const curl = [tip[0]-.055,tip[1]+.13,tip[2]+.03];
    wing.push([tip,curl,elbow],...hem(curl,elbow));
  }
  return both(wing);
}

function dartTris(): Tri[] {
  // Classic schoolroom dart, as in the reference film: per side one big wing
  // panel angled up from the spine (clear dihedral), the folded nose flap lying
  // on top of it, and a deep keel hanging under the spine.
  const N = [0, 0, 0.78]; // nose
  const T = [0, 0, -0.56]; // spine, trailing edge
  const L = [0.62, 0.17, -0.5]; // wing tip
  const F = [0.24, 0.078, -0.555]; // where the nose flap meets the trailing edge
  const Fm = [0.255, 0.102, 0.19]; // flap's outer corner, lying on the wing
  const Kf = [0.012, -0.09, 0.42]; // keel bottom edge
  const K = [0.016, -0.245, -0.49];
  const Ks = T;
  const up = (p: number[], d = 0.012) => [p[0], p[1] + d, p[2]];
  return both([
    [N, T, F], // wing, inner part (under the flap)
    [N, F, L], // wing, outer part
    [up(N, 0.004), up(T, 0.046), up(Fm)], // nose flap, front half
    [up(Fm), up(T, 0.046), up(F)], // nose flap, rear half
    [up(T, 0.046), T, up(F)],
    [N, Kf, K], // keel front
    [N, K, Ks], // keel rear
    ...hem(F,L), ...hem(up(T,0.046),up(F)),
    [N, up(Fm), Fm], [up(Fm),up(F),F], [up(Fm),F,Fm],
    [K,[0,-0.222,-0.47],T],
    // The leading edge doubles back, leaving a slim raised strip.
    [N, L, [0.492,0.156,-0.398]],
    [N, [0.492,0.156,-0.398], [0.30,0.102,0.064]],
  ]);
}

function gliderTris(): Tri[] {
  const N = [0.07, 0.035, 0.46];
  const C = [0, 0.03, 0.47];
  const T = [0, 0.04, -0.44];
  const M = [0.3, 0.08, -0.44];
  const Tt = [0.72, 0.13, -0.42];
  const Tip = [0.8, 0.13, -0.18];
  const W = [0.79, 0.34, -0.38];
  const K = [0.01, -0.11, -0.34];
  const Kf = [0.01, -0.02, 0.25];
  return both([
    [C, N, T],
    [N, M, T],
    [N, Tt, M],
    [N, Tip, Tt],
    [Tip, W, Tt], // upturned winglet
    [C, Kf, K],
    [C, K, T],
    // Overlapping nose lock, folded diagonally across each wing.
    [C, [0,0.088,-0.415], [0.38,0.12,0.156]],
    [[0,0.088,-0.415], [0.29,0.105,-0.27], [0.38,0.12,0.156]],
    [Tip, [0.766,0.295,-0.35], [0.736,0.149,-0.401]],
    ...hem(T,M), ...hem(M,Tt),
  ]);
}

function stealthTris(): Tri[] {
  const N = [0, 0.03, 0.74];
  const T = [0, 0.05, -0.52];
  const notch = [0.17, 0.056, -0.32];
  const tip = [0.51, 0.086, -0.46];
  const trail = [0.32, 0.064, -0.59];
  const fin = [0.295, 0.31, -0.56];
  const shoulder = [0.16, 0.077, 0.23];
  const ridge = [0, 0.17, -0.16];
  const back = [0.13, 0.056, -0.37];
  return both([
    [N,T,notch], [N,notch,tip], [notch,trail,tip],
    [N,ridge,shoulder], [ridge,back,shoulder], [ridge,T,back],
    [notch,fin,trail], [notch,[0.276,0.276,-0.528], [0.31,0.076,-0.58]],
    [N,[0.01,-0.09,0.14],[0.01,-0.175,-0.42]],
    [N,[0.01,-0.175,-0.42],T],
    ...hem(notch,T), ...hem(trail,tip),
  ]);
}

function heavyTris(): Tri[] {
  // A dart folded from thick cardstock: top and bottom skins plus a visible edge.

  const th = 0.028;
  const N = [0, 0.02, 0.64];
  const L = [0.5, 0.11, -0.56];
  const M = [0.17, 0.085, -0.6];
  const T = [0, 0.03, -0.6];
  const d = (p: number[]) => [p[0], p[1] - th, p[2]];
  const right: Tri[] = [
    [N, T, M], [N, M, L],
    [d(N), d(M), d(T)],
    [d(N), d(L), d(M)],
    // leading edge thickness strip
    [N, L, d(L)],
    [N, d(L), d(N)],
    // trailing edge
    [L, M, d(M)],
    [L, d(M), d(L)],
    [M, T, d(T)],
    [M, d(T), d(M)],
    // Doubled leading edge and folded reinforcing collar.
    [N,[0.178,0.117,0.18],[0,0.165,-0.25]],
    [[0,0.165,-0.25],[0.178,0.117,0.18],[0.169,0.117,-0.49]],
    [[0,0.165,-0.25],[0.169,0.117,-0.49],[0,0.085,-0.59]],
    [[0,0.085,-0.59],[0.169,0.117,-0.49],M],
    [[0,0.085,-0.59],M,T],
    [L,[0.415,0.165,-0.53],[0.346,0.099,-0.2]],
    // chunky keel
    [[0.02, 0, 0.5], [0.02, -0.24, -0.45], [0.02, 0, -0.58]],
    [[0.02, 0, 0.5], [0.02, -0.12, 0.25], [0.02, -0.24, -0.45]],
  ];
  return both(right);
}

const cache = new Map<string, THREE.BufferGeometry>();
export function planeGeometry(kind: PlaneId | 'rivalDart' | 'rivalGlider'): THREE.BufferGeometry {
  let g = cache.get(kind);
  if (g) return g;
  const tris = kind in profiles ? signatureTris(kind as keyof typeof profiles) : kind === 'glider' || kind === 'rivalGlider' ? gliderTris() : kind === 'stealth' ? stealthTris() : kind === 'heavy' ? heavyTris() : dartTris();
  // Soft occlusion in the valley of the fold, with a brighter overlapping lip.
  // Each half has its own ordered set of highlights and occluded folds.
  const palette = kind === 'dart' || kind === 'rivalDart'
    ? [0xaba39b,0xffffff,0xfffdfa,0xdad5ce,0x796654,0xbdb7af,0xe5ded6,...Array(12).fill(0xbdb4aa),0xfbf8ed,0xeee9dd]
    : kind === 'glider' || kind === 'rivalGlider'
    ? [0xbab6ad,0xd5d1c9,0xffffff,0xf7f4ef,0xfffdf9,0xb6aa96,0xd8c9bb,0xffffff,0xded6cb,0xcfc4ba]
    : kind === 'stealth'
    ? [0x99979a,0xffffff,0xc2c0c0,0xfffefa,0xc4bfc5,0x959294,0xffffff,0xc8c2c2]
    : [0xcac2b6,0xffffff,0xaca9a6,0xd6cabd,0xb9ae9c,0xb9ae9c,0xafa696,0xafa696,0xb2a693,0xb2a693,0xfffef9,0xe5ded4,0xffffff,0xc5baa8,0xb5aa99,0xfffdfb];
  const shades = Array.from({length: tris.length / 2}, (_,i) => palette[i] ?? 0xbdb4aa);
  g = facets(tris, shades, 1.1);
  g.setAttribute('wear', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count),1));
  const colors = g.attributes.color;
  const positions = g.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const shade = Math.abs(positions.getX(i)) < 0.025 ? 0.69 : 1;
    colors.setXYZ(i, colors.getX(i) * shade, colors.getY(i) * shade, colors.getZ(i) * shade);
  }
  if (kind === 'heavy') g.scale(1.15, 1.15, 1.15);
  cache.set(kind, g);
  return g;
}

// Only the active plane needs fine triangles for curled tips and impact creases.
// Keep the original fold vertices so repairs always restore the exact paper shape.
const skins = new Map<PlaneId, { sheet: THREE.BufferGeometry; rest: THREE.BufferAttribute }>();

export function playerSkin(id: PlaneId) {
  let skin = skins.get(id);
  if (!skin) {
    const sheet = new TessellateModifier(0.045, 11).modify(planeGeometry(id));
    sheet.setAttribute('wear', new THREE.BufferAttribute(new Float32Array(sheet.attributes.position.count), 1));
    const vertices = sheet.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i);
      vertices.setY(i, vertices.getY(i) + 0.04 * x ** 4);
    }
    sheet.computeVertexNormals();
    skin = { sheet, rest: vertices.clone() };
    skins.set(id, skin);
  }
  return skin;
}

export function setWear(id: PlaneId, damage: number) {
  const { sheet, rest } = playerSkin(id);
  const vertices = sheet.getAttribute('position');
  const wear = sheet.getAttribute('wear');
  const profile = profiles[id as keyof typeof profiles];
  const width = profile ? profile.tip[0] : id === 'stealth' ? 0.47 : id === 'glider' ? 0.74 : 0.59;
  const rear = id === 'heavy' ? -0.68 : id === 'glider' ? -0.43 : -0.52;
  // Stagger dents across the two wings, starting with a small crushed corner.
  const dents = [[0.82, 0.055], [-0.67, 0.095], [0.45, 0.17], [-0.86, 0.035], [0.67, 0.21]];
  for (let i = 0; i < rest.count; i++) {
    const x = rest.getX(i), z = rest.getZ(i);
    let bend = 0, tear = 0, scuff = 0;
    for (let j = 0; j < dents.length && j < damage * dents.length; j++) {
      const dx = x - dents[j][0] * width;
      const edge = profile ? (Math.abs(x) < profile.fork[0]
        ? THREE.MathUtils.lerp(profile.tail, profile.fork[2], Math.abs(x)/profile.fork[0])
        : THREE.MathUtils.lerp(profile.fork[2],profile.tip[2],(Math.abs(x)-profile.fork[0])/(profile.tip[0]-profile.fork[0]))) : id === 'stealth' ? -0.59 + Math.abs(Math.abs(x) - 0.32) * 0.78 : rear;
      const dz = z - edge - dents[j][1];
      if (Math.abs(dx) > 0.15 || Math.abs(dz) > 0.15) continue;
      const strength = Math.min(1, damage * dents.length - j + 0.45);
      const falloff = 1 - THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0.025, 0.15);
      const ridges = Math.cos(4 * Math.atan2(dz, dx) + j) + 0.38 * Math.sin(65 * dx - 40 * dz);
      bend += strength * falloff * (ridges - 0.41) * 0.027;
      const crease = strength * falloff * (0.16 + 0.28 * Math.abs(ridges));
      scuff = Math.max(scuff, crease);
      // A tapered split opens from the trailing edge; leave a pale torn rim.
      const depth = Math.max(0, z - edge);
      const split = Math.abs(dx + 0.19 * depth + 0.008 * Math.sin(137 * z));
      const rip = Math.max(0, damage - 0.25) * (j === 2 ? 0.15 : 0.22) - depth * 0.67 - split * 2.5;
      if (rip > 0) {
        tear = Math.max(tear, rip * 0.45);
        bend += Math.sign(dx) * rip * 0.17;
        scuff = Math.max(scuff, Math.min(1.4, rip * 16));
      }
    }
    wear.setX(i,scuff);
    vertices.setXYZ(i, x, rest.getY(i) + bend, z + tear);
  }
  wear.needsUpdate = true;
  vertices.needsUpdate = true;
  sheet.computeVertexNormals();
}

const edgeCache = new Map<string, THREE.EdgesGeometry>();
function creaseGeometry(kind: string, g: THREE.BufferGeometry) {
  let e = edgeCache.get(kind);
  if (!e) {
    e = new THREE.EdgesGeometry(g, 12);
    edgeCache.set(kind, e);
  }
  return e;
}

export interface PlaneModel {
  root: THREE.Group; // positioned/oriented by flight code
  body: THREE.Group; // visual roll/wobble lives here
  mesh: THREE.Mesh;
}

export function buildPlane(kind: PlaneId | 'rivalDart' | 'rivalGlider', mats: MaterialBank, material?: THREE.Material, withCreases = true): PlaneModel {
  const g = planeGeometry(kind);
  const mat =
    material ??
    (kind === 'rivalDart' ? mats.paperRed : kind === 'rivalGlider' ? mats.paperStripes : kind === 'stealth' ? mats.paperCharcoal : kind === 'heavy' ? mats.paperCream : mats.paperWhite);
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = true;
  const body = new THREE.Group();
  body.add(mesh);
  if (withCreases) {
    const lines = new THREE.LineSegments(creaseGeometry(kind, g), mats.crease);
    lines.raycast = () => {};
    body.add(lines);
  }
  const root = new THREE.Group();
  root.add(body);
  return { root, body, mesh };
}

export const PLANE_COLORS: Record<PlaneId, number> = {
  dart: 0xfbf8f0,
  glider: 0xe9f1f7,
  stealth: 0x4a4d57,
  heavy: 0xe6d6b4, swift:0xffe1ef, manta:0xb6ebed, comet:0xffd6a9, falcon:0xcec6fa,
};
