// The view through the open west windows: a sky, a small park and a row of
// office towers. Cheap on purpose (8 draws, no shadows, no fog) because the
// player only ever sees it through the window openings.
import * as THREE from 'three';
import { merge } from './geometry';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Equirectangular sky gradient, used as the office scene background. */
export function makeSky(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#5f9fd6');
  grd.addColorStop(0.36, '#a9d0ec');
  grd.addColorStop(0.5, '#eef3ef');
  grd.addColorStop(0.53, '#c9d6b8');
  grd.addColorStop(1, '#8da874');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 256);
  // a few soft paper clouds
  const r = rng(7);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 14; i++) {
    const x = r() * 512, y = 40 + r() * 70, w = 30 + r() * 50;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(x + k * w * 0.3, y - Math.sin(k) * 6, w * 0.35, w * 0.16, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

function towerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 256);
  const r = rng(21);
  for (let y = 8; y < 256; y += 16) {
    for (let x = 6; x < 128; x += 15) {
      const lit = r();
      g.fillStyle = lit > 0.82 ? '#f7e7b0' : lit > 0.4 ? '#7f97ad' : '#5d7389';
      g.fillRect(x, y, 10, 10);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Everything west of the window wall at x = wallX. Ground sits below the office floor. */
export function buildOutside(wallX: number): THREE.Group {
  const group = new THREE.Group();
  const R = rng(99);
  const groundY = -14;
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) =>
    new THREE.MeshLambertMaterial({ color, fog: false, ...extra });

  // grass
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 700).rotateX(-Math.PI / 2), lambert(0x86b062));
  ground.position.set(wallX - 210, groundY, 0);
  group.add(ground);

  // footpaths, a pond and the street in one merged flat mesh
  const flat: THREE.BufferGeometry[] = [];
  const strip = (x: number, z: number, w: number, d: number, ry = 0) =>
    flat.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(ry).translate(x, groundY + 0.05, z));
  strip(wallX - 30, 0, 6, 600); // path along the building
  strip(wallX - 75, 0, 5, 600, 0.0);
  strip(wallX - 55, -60, 5, 120, 1.1);
  strip(wallX - 55, 70, 5, 120, -0.9);
  strip(wallX - 128, 0, 16, 700); // street
  const pathMat = lambert(0xe6dcc4);
  group.add(new THREE.Mesh(merge(flat), pathMat));
  const pond = new THREE.Mesh(new THREE.CircleGeometry(14, 24).rotateX(-Math.PI / 2), lambert(0x6fa9cf));
  pond.scale.set(1.6, 1, 1);
  pond.position.set(wallX - 52, groundY + 0.08, 18);
  group.add(pond);

  // trees: instanced trunks and faceted canopies
  const trees: THREE.Vector3[] = [];
  while (trees.length < 80) {
    const x = wallX - 12 - R() * 105;
    const z = (R() - 0.5) * 520;
    if (Math.abs(x - (wallX - 30)) < 5 || Math.abs(x - (wallX - 75)) < 5) continue;
    if (Math.hypot((x - (wallX - 52)) / 1.6, z - 18) < 17) continue;
    trees.push(new THREE.Vector3(x, groundY, z));
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 0.9, 1, 6).translate(0, 0.5, 0), lambert(0x7a5a3c), trees.length);
  const canopy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), lambert(0xffffff, { flatShading: true }), trees.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const col = new THREE.Color();
  const greens = [0x5f9a45, 0x6fae4e, 0x4f8a3e, 0x82b85a, 0x9ab65a];
  trees.forEach((t, i) => {
    const h = 5 + R() * 5;
    m.compose(t, q.identity(), s.set(1, h, 1));
    trunk.setMatrixAt(i, m);
    const r = 4 + R() * 3.5;
    p.set(t.x, t.y + h + r * 0.6, t.z);
    q.setFromEuler(new THREE.Euler(R(), R() * 6, R()));
    m.compose(p, q, s.set(r, r * (1.1 + R() * 0.4), r));
    canopy.setMatrixAt(i, m);
    canopy.setColorAt(i, col.setHex(greens[Math.floor(R() * greens.length)]));
  });
  group.add(trunk, canopy);

  // office towers across the street
  const towers: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const shades = [0xd9d2c3, 0xc4ccd4, 0xe6dfd0, 0xaeb9c4, 0xcfc4b0, 0x9fb0bf];
  for (let z = -330; z < 330; ) {
    const w = 26 + R() * 30;
    const d = 22 + R() * 26;
    const h = 40 + R() * 90;
    const x = wallX - 150 - d / 2 - R() * 20;
    towers.push(m.clone().compose(p.set(x, groundY + h / 2, z + w / 2), q.identity(), s.set(d, h, w)));
    tints.push(new THREE.Color(shades[Math.floor(R() * shades.length)]));
    // a second, taller row behind
    if (R() > 0.35) {
      const h2 = 70 + R() * 120;
      towers.push(m.clone().compose(p.set(x - 60 - R() * 40, groundY + h2 / 2, z + w * 0.3), q.identity(), s.set(30, h2, 28)));
      tints.push(new THREE.Color(shades[Math.floor(R() * shades.length)]).multiplyScalar(0.92));
    }
    z += w + 6 + R() * 14;
  }
  const tex = towerTexture();
  tex.repeat.set(1, 2);
  const towerMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lambert(0xffffff, { map: tex }), towers.length);
  towers.forEach((t, i) => { towerMesh.setMatrixAt(i, t); towerMesh.setColorAt(i, tints[i]); });
  group.add(towerMesh);

  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return group;
}
