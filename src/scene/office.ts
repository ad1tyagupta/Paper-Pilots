// The open-plan office arena: Cubicle Maze, Break Counter, Conference Room,
// desk fans, ceiling fans and overhead AC vents. Builds visuals, colliders and
// gameplay zones in one pass so they can never disagree.
import * as THREE from 'three';
import { WORLD } from '../config';
import type { CollisionWorld } from '../game/collision';
import { stationery } from './models/stationery';
import { boxUV, merge, normalize, placed } from './geometry';
import type { MaterialBank } from './materials';
import { fanBladeGeometry, fanBodyGeometry, FAN_HEAD_Y, FAN_RADIUS } from './models/fan';
import { instanceProp, propMatrix, type PropName, type PropTemplate } from './props';

export interface WindTunnel {
  kind: 'fan' | 'vent';
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  length: number;
  radius: number;
  cooldown: number;
}
export interface Downdraft { pos: THREE.Vector3; radius: number; top: number }
export interface CoffeeHazard {
  pos: THREE.Vector3; // puddle centre on the surface
  radius: number;
  height: number;
  period: number;
  timer: number; // counts down to the next eruption
  active: number; // seconds left of the current eruption
  warn: boolean;
}

export interface Office {
  group: THREE.Group;
  tunnels: WindTunnel[];
  downdrafts: Downdraft[];
  hazards: CoffeeHazard[];
  enemySpawns: THREE.Vector3[];
  pickupSpots: THREE.Vector3[];

  playerSpawn: { pos: THREE.Vector3; yaw: number };
  cull(camera: THREE.Camera): void;
  update(dt: number, t: number, plane: THREE.Vector3 | null, yaw: number): void;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// cubicles with a tipped coffee mug (none of these hold a fan)
const COFFEE_CUBES = [2, 6, 9, 15, 16, 21];
const H = 5.2; // cubicle partition height
const CUBE = 11; // cubicle footprint
// big open windows on the west wall (z centres), 15 x 13.5 units each
export const WINDOWS = [-40, -20, 0, 20, 40];
const WIN_W = 15;
const WIN_H = 13.5;
const WIN_Y = 8.9;

export function buildOffice(mats: MaterialBank, props: Map<PropName, PropTemplate>, col: CollisionWorld): Office {
  const R = rng(1337);
  const group = new THREE.Group();
  const W = WORLD;
  const width = W.maxX - W.minX;
  const depth = W.maxZ - W.minZ;

  // ---------------------------------------------------------------- shell
  // Project the plane's soft shadow onto real surfaces, including narrow partitions.
  const pilot = new THREE.Vector4(0, -100, 0, 0);
  const litSurface = (source: THREE.MeshStandardMaterial) => {
    const material = source.clone();
    material.customProgramCacheKey = () => 'sunlit-' + source.uuid;
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      shader.uniforms.pilot = { value: pilot };
      shader.vertexShader = 'varying vec3 roomPos;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nroomPos = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = 'varying vec3 roomPos; uniform vec4 pilot;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>', `
        float height = pilot.y - roomPos.y;
        if (height > 0.0 && height < 7.0) {
          vec2 delta = roomPos.xz - pilot.xz - vec2(0.42,-0.18)*height;
          vec2 forward = vec2(sin(pilot.w),cos(pilot.w));
          float along = dot(delta,forward);
          float across = abs(dot(delta,vec2(forward.y,-forward.x)));
          float edgeDist = max(across - (1.1-along)*0.48, -0.8-along);
          float blur = 0.09 + height*0.14;
          outgoingLight *= 1.0 - 0.48*(1.0-smoothstep(-blur,blur,edgeDist))*(1.0-smoothstep(0.0,7.0,height));
        }
        // Afternoon light through the west windows and the conference blinds.
        float west = roomPos.x + 70.0;
        float pane = abs(mod(roomPos.z + west*0.44 + 10.0,20.0)-10.0);
        float sunY = roomPos.y + west*0.31;
        float light = (1.0-smoothstep(5.9,8.0,pane))*smoothstep(2.1,2.9,sunY)*(1.0-smoothstep(14.2,16.2,sunY));
        float east = 70.0-roomPos.x;
        float blind = roomPos.y + east*0.28;
        float bay = abs(mod(roomPos.z + east*0.29,16.0)-8.0);
        float slats = 0.80 + 0.20*cos(blind*8.0)*(1.0-smoothstep(0.08,0.25,fwidth(blind)));
        light += slats*(1.0-smoothstep(5.4,6.1,bay))*smoothstep(6.1,6.8,blind)*(1.0-smoothstep(12.1,13.1,blind));
        outgoingLight *= vec3(0.76,0.80,0.84) + light * vec3(0.60,0.51,0.40);
        #include <opaque_fragment>`);
    };
    return material;
  };
  const carpet = litSurface(mats.carpet);
  carpet.map!.repeat.set(width / 6, depth / 6);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), carpet);
  floor.receiveShadow = true;
  group.add(floor);

  mats.ceiling.map!.repeat.set(width / 6, depth / 6);
  // Bake the pool of light around each ceiling fitting once at room creation.
  const tiles = new THREE.PlaneGeometry(width, depth, 70, 50).rotateX(Math.PI / 2);
  const tilePos = tiles.attributes.position;
  const bounce = new THREE.BufferAttribute(new Float32Array(tilePos.count * 3), 3);
  for (let i = 0; i < tilePos.count; i++) {
    const x = tilePos.getX(i), z = tilePos.getZ(i);
    const dx = x - (Math.round((x - 8) / 16) * 16 + 8);
    const dz = z - Math.round(z / 14) * 14;
    const light = 0.48 + 0.64 * Math.exp(-dx * dx / 22 - dz * dz / 11);
    const edge = Math.min(1, 0.38 + Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z)) / 7);
    bounce.setXYZ(i, light * edge, light * edge, light * edge);
  }
  tiles.setAttribute('color', bounce);
  mats.ceiling.vertexColors = true;
  mats.ceiling.emissiveIntensity = 0.34;
  const ceiling = new THREE.Mesh(tiles, mats.ceiling);
  ceiling.position.y = W.ceiling;
  group.add(ceiling);

  const wallGeo: THREE.BufferGeometry[] = [];
  const wallH = W.ceiling;
  wallGeo.push(placed(new THREE.PlaneGeometry(width, wallH), [0, wallH / 2, W.minZ], [0, 0, 0]));
  wallGeo.push(placed(new THREE.PlaneGeometry(width, wallH), [0, wallH / 2, W.maxZ], [0, Math.PI, 0]));
  // west wall: built around five big open windows (see WINDOWS below)
  const winBottom = WIN_Y - WIN_H / 2, winTop = WIN_Y + WIN_H / 2;
  wallGeo.push(placed(new THREE.PlaneGeometry(depth, winBottom), [W.minX, winBottom / 2, 0], [0, Math.PI / 2, 0]));
  wallGeo.push(placed(new THREE.PlaneGeometry(depth, wallH - winTop), [W.minX, (wallH + winTop) / 2, 0], [0, Math.PI / 2, 0]));
  {
    let z0 = W.minZ;
    for (const wz of [...WINDOWS, W.maxZ + WIN_W / 2]) {
      const z1 = Math.min(W.maxZ, wz - WIN_W / 2);
      if (z1 - z0 > 0.01) wallGeo.push(placed(new THREE.PlaneGeometry(z1 - z0, WIN_H), [W.minX, WIN_Y, (z0 + z1) / 2], [0, Math.PI / 2, 0]));
      z0 = wz + WIN_W / 2;
    }
  }
  wallGeo.push(placed(new THREE.PlaneGeometry(depth, wallH), [W.maxX, wallH / 2, 0], [0, -Math.PI / 2, 0]));
  // skirting
  wallGeo.push(placed(new THREE.BoxGeometry(width, 0.6, 0.2), [0, 0.3, W.minZ + 0.1]));
  wallGeo.push(placed(new THREE.BoxGeometry(width, 0.6, 0.2), [0, 0.3, W.maxZ - 0.1]));
  const lining = merge(wallGeo);
  const wallPos = lining.attributes.position;
  const wallColor = lining.attributes.color;
  for (let i = 0; i < wallPos.count; i++) {
    const v = 0.44 + 0.45 * wallPos.getY(i) / wallH;
    wallColor.setXYZ(i, v, v, v);
  }
  const paint = mats.wall.clone();
  paint.vertexColors = true;
  const walls = new THREE.Mesh(lining, paint);
  walls.receiveShadow = true;
  group.add(walls);

  // Recessed bays above the east cabinets break up the far wall.
  const bayFrames: THREE.BufferGeometry[] = [];
  const bayGlass: THREE.BufferGeometry[] = [];
  for (const z of [-40, -24, -8, 8, 24, 40]) {
    for (const side of [-1, 1]) {
      bayGlass.push(placed(new THREE.PlaneGeometry(5.84, 6.4), [W.maxX - 0.1, 9.6, z + side * 3], [0, -Math.PI / 2, 0]));
      bayFrames.push(placed(new THREE.BoxGeometry(0.47, 0.22, 12.42), [W.maxX - 0.24, 9.6 + side * 3.28, z]));
    }
    for (const offset of [-6, 0, 6]) {
      bayFrames.push(placed(new THREE.BoxGeometry(0.32, 6.54, 0.16), [W.maxX - 0.17, 9.6, z + offset]));
    }
  }
  group.add(new THREE.Mesh(merge(bayFrames), mats.windowFrame), new THREE.Mesh(merge(bayGlass), mats.windowGlow));

  // ceiling light panels
  const panels: THREE.Matrix4[] = [];
  for (let x = -56; x <= 56; x += 16) for (let z = -42; z <= 42; z += 14) panels.push(propMatrix(x, W.ceiling - 0.05, z));
  // A recessed diffuser and stepped rim share the existing panel draw.
  const panel = merge([
    normalize(new THREE.BoxGeometry(5.18, 0.085, 2.58), 0x746f66),
    normalize(new THREE.BoxGeometry(5.10, 0.07, 2.50).translate(0, -0.032, 0), 0xd3cabc),
    normalize(new THREE.BoxGeometry(4.93, 0.05, 2.32).translate(0, -0.052, 0), 0xfffefa),
  ]);
  const panelMesh = new THREE.InstancedMesh(panel, mats.lightPanel, panels.length);
  panels.forEach((m, i) => panelMesh.setMatrixAt(i, m));
  group.add(panelMesh);

  // open windows on the west wall: white frames, a sill, and two casement
  // sashes swung outward so nothing sits between the player and the view
  const frameGeo: THREE.BufferGeometry[] = [];
  const glassGeo: THREE.BufferGeometry[] = [];
  const FT = 0.45; // frame thickness
  const FD = 1.1; // frame depth (wall reveal)
  const fx = W.minX - FD / 2 + 0.05;
  for (const z of WINDOWS) {
    frameGeo.push(placed(new THREE.BoxGeometry(FD, FT, WIN_W + FT * 2), [fx, winTop + FT / 2, z]));
    frameGeo.push(placed(new THREE.BoxGeometry(FD + 0.8, FT, WIN_W + FT * 2 + 0.6), [fx + 0.4, winBottom - FT / 2, z])); // sill
    frameGeo.push(placed(new THREE.BoxGeometry(FD, WIN_H, FT), [fx, WIN_Y, z - WIN_W / 2 - FT / 2]));
    frameGeo.push(placed(new THREE.BoxGeometry(FD, WIN_H, FT), [fx, WIN_Y, z + WIN_W / 2 + FT / 2]));
    for (const side of [-1, 1]) {
      // sash hinged on the outer edge of the opening, swung ~70 degrees outward
      const hz = z + side * (WIN_W / 2);
      const sw = WIN_W / 2;
      const ang = side * 1.2;
      const sash = new THREE.Group();
      sash.position.set(W.minX - FD, WIN_Y, hz);
      sash.rotation.y = ang;
      sash.updateMatrixWorld();
      const local = (g: THREE.BufferGeometry, x: number, y: number, zz: number) => g.translate(x, y, zz).applyMatrix4(sash.matrixWorld);
      const zc = -side * sw / 2;
      frameGeo.push(local(new THREE.BoxGeometry(0.18, FT * 0.6, sw), 0, WIN_H / 2 - FT * 0.3, zc));
      frameGeo.push(local(new THREE.BoxGeometry(0.18, FT * 0.6, sw), 0, -WIN_H / 2 + FT * 0.3, zc));
      frameGeo.push(local(new THREE.BoxGeometry(0.18, WIN_H, FT * 0.6), 0, 0, -side * FT * 0.3));
      frameGeo.push(local(new THREE.BoxGeometry(0.18, WIN_H, FT * 0.6), 0, 0, -side * (sw - FT * 0.3)));
      frameGeo.push(local(new THREE.BoxGeometry(0.14, FT * 0.4, sw), 0, 0, zc));
      glassGeo.push(local(new THREE.PlaneGeometry(sw, WIN_H).rotateY(Math.PI / 2), 0, 0, zc));
    }
  }
  // venetian blinds pulled most of the way up, lit by the sun behind them
  const blindGeo: THREE.BufferGeometry[] = [];
  for (const z of WINDOWS) blindGeo.push(placed(new THREE.PlaneGeometry(WIN_W, WIN_H * 0.24), [W.minX - 0.25, winTop - WIN_H * 0.12, z], [0, Math.PI / 2, 0]));
  frameGeo.push(...WINDOWS.map((z) => placed(new THREE.BoxGeometry(0.5, 0.35, WIN_W), [W.minX - 0.25, winTop - WIN_H * 0.24 - 0.1, z])));
  group.add(new THREE.Mesh(merge(blindGeo), mats.windowGlow));
  const frames = new THREE.Mesh(merge(frameGeo), mats.windowFrame);
  frames.castShadow = true;
  group.add(frames);
  group.add(new THREE.Mesh(merge(glassGeo), mats.glass));

  // ---------------------------------------------------------------- collections
  const cardboard: THREE.BufferGeometry[] = [];
  const edges: THREE.BufferGeometry[] = [];
  const addCard = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, collide = true) => {
    cardboard.push(placed(boxUV(sx, sy, sz, 0.16), [cx, cy, cz]));
    if (collide) col.addCentered(cx, cy, cz, sx, sy, sz);
    // thin faces show the corrugated flute, like real cut cardboard
    const dims = [sx, sy, sz];
    for (let axis = 0; axis < 3; axis++) {
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      if (Math.min(dims[o1], dims[o2]) > 0.55) continue;
      const long = dims[o1] >= dims[o2] ? o1 : o2;
      const short = long === o1 ? o2 : o1;
      for (const sign of [-1, 1]) {
        const c = [cx, cy, cz];
        c[axis] += sign * dims[axis] / 2;
        edges.push(edgeQuad(c, axis, sign, long, dims[long], short, dims[short]));
      }
    }
  };
  const corkPanels: THREE.BufferGeometry[] = [];
  const stickyM: THREE.Matrix4[] = [];
  const stickyC: THREE.Color[] = [];
  const STICKY = [0xfff27a, 0xff9fb6, 0x9fd8ff, 0xb8f29a, 0xffc36b];
  const paperM: THREE.Matrix4[] = [];
  const pm = new Map<PropName, THREE.Matrix4[]>();
  const put = (n: PropName, m: THREE.Matrix4) => {
    if (!pm.has(n)) pm.set(n, []);
    pm.get(n)!.push(m);
  };
  const size = (n: PropName) => props.get(n)?.size ?? new THREE.Vector3(1, 1, 1);
  const propBox = (n: PropName, x: number, y: number, z: number, rotY: number, pad = 0) => {
    const s = size(n);
    const swap = Math.abs(Math.sin(rotY)) > 0.5;
    const sx = (swap ? s.z : s.x) + pad, sz = (swap ? s.x : s.z) + pad;
    col.addCentered(x, y + s.y / 2, z, sx, s.y, sz);
    if (y === 0) addShadow(x, z, sx + 1, sz + 1);
  };
  const fanSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  const hazards: CoffeeHazard[] = [];
  const mugM: THREE.Matrix4[] = [];
  const puddles: { x: number; y: number; z: number; r: number }[] = [];
  const addCoffee = (x: number, y: number, z: number, yaw: number) => {
    // tipped mug lying on its side, spilling towards +local Z
    mugM.push(propMatrix(x, y + 0.36, z, yaw, 1, Math.PI / 2, 0));
    const px = x + Math.sin(yaw) * 0.9, pz = z + Math.cos(yaw) * 0.9;
    puddles.push({ x: px, y: y + 0.02, z: pz, r: 0.72 + R() * 0.22 });
    hazards.push({ pos: new THREE.Vector3(px, y, pz), radius: 2.3, height: 6.5, period: 3.2 + R() * 2.2, timer: 1 + R() * 3, active: 0, warn: false });
  };

  // ---------------------------------------------------------------- cubicle maze
  const desk = size('desk');
  const deskW = Math.max(desk.x, desk.z), deskD = Math.min(desk.x, desk.z), deskH = desk.y;
  // desk clutter, all instanced with per-instance colours
  const clutter = new Map<string, { m: THREE.Matrix4[]; c: THREE.Color[] }>();
  const addClutter = (kind: string, m: THREE.Matrix4, color: number) => {
    if (!clutter.has(kind)) clutter.set(kind, { m: [], c: [] });
    const e = clutter.get(kind)!;
    e.m.push(m);
    e.c.push(new THREE.Color(color));
  };
  const pedestals: THREE.Matrix4[] = [];
  const shadows: THREE.Matrix4[] = [];
  const addShadow = (x: number, z: number, sx: number, sz: number, ry = 0, y = 0.03) => shadows.push(propMatrix(x, y, z, ry).multiply(new THREE.Matrix4().makeScale(sx, 1, sz)));
  const propsByKind: THREE.Matrix4[][] = [[], [], []];
  const decorate = (kind: number, x: number, y: number, z: number, angle: number, scale = 1) => {
    propsByKind[kind].push(propMatrix(x, y, z, angle, scale));
    const extent = (kind === 0 ? 2.25 : 1.5) * scale;
    addShadow(x, z, extent, extent, angle, y + 0.012);
  };
  const PENCILS = [0xf2c230, 0x3b6fb0, 0xd23a2c, 0x4a9445];
  /** Cardboard desk with a grey drawer pedestal; the sitter is on local +z, facing -z. */
  const addDesk = (x: number, z: number, r: number, floorLitter: boolean) => {
    const cos = Math.cos(r), sin = Math.sin(r);
    const swap = Math.abs(sin) > 0.5;
    const P = (lx: number, lz: number): [number, number] => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
    const part = (lx: number, ly: number, lz: number, w: number, h: number, d: number) => {
      const [px, pz] = P(lx, lz);
      addCard(px, ly, pz, swap ? d : w, h, swap ? w : d, false);
    };
    const w = deskW, d = deskD, h = deskH;
    part(0, h - 0.11, 0, w, 0.22, d); // top
    part(-w / 2 + 0.14, (h - 0.22) / 2, 0, 0.24, h - 0.22, d - 0.12); // side panel
    part(-0.4, h * 0.55, -d / 2 + 0.14, w - 1.6, h * 0.55, 0.14); // modesty panel
    col.addCentered(x, h / 2, z, swap ? d : w, h, swap ? w : d);
    const [ppx, ppz] = P(w / 2 - 0.75, 0.05);
    pedestals.push(propMatrix(ppx, (h - 0.24) / 2, ppz, r).multiply(new THREE.Matrix4().makeScale(1.3, h - 0.24, d - 0.3)));
    addShadow(x, z, swap ? d + 1 : w + 1, swap ? w + 1 : d + 1);
    // keyboard, mouse, pencil cup, tape, loose paper
    const top = h;
    // Tabbed folders, with the pages just visible inside the covers.
    const [folderX, folderZ] = P(-w / 2 + 1.23, d / 2 - 0.76);
    const angle = r + Math.sin(x + z) * 0.25;
    addClutter('folder', propMatrix(folderX, top + 0.06, folderZ, angle), 0xf7f1de);
    addClutter('cover', propMatrix(folderX, top + 0.12, folderZ, angle), STICKY[Math.abs(Math.floor(x + z)) % STICKY.length]);
    addShadow(folderX, folderZ, 2, 1.9, angle, top + 0.006);
    addShadow(x, z, 3.6, 1.95, r, h + 0.007);
    // Leave the flight lanes clear. These pens sit on the file covers.
    addClutter('pencil', propMatrix(folderX, top + 0.16, folderZ, angle + 0.88, 1.25, Math.PI / 2), 0x244f79);
    addShadow(folderX, folderZ, 0.25, 1.18, angle + 0.88, top + 0.134);
    let [qx, qz] = P(-0.5, d / 2 - 0.6);
    addClutter('keyboard', propMatrix(qx, top + 0.04, qz, r + (R() - 0.5) * 0.2), R() < 0.6 ? 0xe9e5dc : 0x3a3d42);
    [qx, qz] = P(0.75, d / 2 - 0.55);
    addClutter('mouse', propMatrix(qx, top + 0.04, qz, r + (R() - 0.5) * 0.5), 0xd9d6cf);
    [qx, qz] = P(w / 2 - 0.45, -d / 2 + 0.45);
    addClutter('cup', propMatrix(qx, top + 0.25, qz, R() * 6), R() < 0.5 ? 0xc9a46c : 0x5a6a7a);
    for (let k = 0; k < 3; k++) addClutter('pencil', propMatrix(qx + (R() - 0.5) * 0.15, top + 0.55, qz + (R() - 0.5) * 0.15, R() * 6, 1, (R() - 0.5) * 0.4, (R() - 0.5) * 0.4), PENCILS[Math.floor(R() * PENCILS.length)]);
    if (R() < 0.5) {
      [qx, qz] = P(w / 2 - 1.3, 0.1);
      addClutter('tape', propMatrix(qx, top + 0.15, qz, r + (R() - 0.5) * 0.6), 0x3b6fb0);
    }
    for (let k = 0; k < 2; k++) {
      [qx, qz] = P((R() - 0.5) * (w - 1.4), (R() - 0.5) * (d - 0.6));
      addClutter('sheet', propMatrix(qx, top + 0.012 + k * 0.004, qz, R() * 6), 0xfbfaf4);
    }
    [qx, qz] = P((R() - 0.5) * (w - 1), d / 2 - 0.3);
    addClutter('sheet', propMatrix(qx, top + 0.02, qz, R() * 6, 0.62), STICKY[Math.floor(R() * STICKY.length)]);
    if (floorLitter) {
      [qx, qz] = P(-w / 2 - 0.1, d / 2 + 0.9);
      addClutter('bin', propMatrix(qx, 0.55, qz, 0), 0x8d9396);
      addShadow(qx, qz, 1.4, 1.4);
      for (let k = 0; k < 2; k++) {
        [qx, qz] = P(-w / 2 + 0.6 + R() * 1.2, d / 2 + 0.6 + R() * 1.5);
        addClutter('ball', propMatrix(qx, 0.2, qz, R() * 6, 1, R() * 3, R() * 3), 0xf4f1e8);
      }
      for (let k = 0; k < 2; k++) {
        [qx, qz] = P((R() - 0.5) * 6, d / 2 + 1 + R() * 3.5);
        addClutter('sheet', propMatrix(qx, 0.04 + k * 0.01, qz, R() * 6, k ? 0.62 : 1), k ? STICKY[Math.floor(R() * STICKY.length)] : 0xf6f4ec);
      }
    }
  };
  const cubicles: { cx: number; cz: number; r: number }[] = [];
  const cols = [-56, -42, -28, -14];
  const rows = [-37, -22.5, -8, 8, 22.5, 37];
  rows.forEach((cz, ri) => cols.forEach((cx, ci) => cubicles.push({ cx, cz, r: ((ri + ci) % 2 === 0 ? 0 : Math.PI) + (ri === 0 ? Math.PI : 0) })));
  cubicles.forEach((c, i) => {
    const cos = Math.cos(c.r), sin = Math.sin(c.r);
    const L = (lx: number, lz: number): [number, number] => [c.cx + lx * cos + lz * sin, c.cz - lx * sin + lz * cos];
    const wall = (lx: number, lz: number, sx: number, sz: number) => {
      const [x, z] = L(lx, lz);
      const swap = Math.abs(sin) > 0.5;
      addCard(x, H / 2, z, swap ? sz : sx, H, swap ? sx : sz);
    };
    const half = CUBE / 2;
    for (const side of [-1, 1]) {
      const [px, pz] = L(side * half, -1.5);
      addShadow(px, pz, 2.8, 10, c.r);
    }
    const [bx, bz] = L(0, -half);
    addShadow(bx, bz, CUBE + 2, 3.2, c.r);
    wall(0, -half, CUBE, 0.35); // back
    wall(-half, -1.5, 0.35, 8); // left
    wall(half, -1.5, 0.35, 8); // right
    // cork pin-boards on the inside of the back and side walls, covered in notes
    {
      const [bx, bz] = L(0, -half + 0.19);
      corkPanels.push(placed(new THREE.PlaneGeometry(CUBE - 1.2, 2.6), [bx, 3.65, bz], [0, c.r, 0]));
      for (const sd of [-1, 1]) {
        const [px, pz] = L(sd * (half - 0.19), -2.2);
        corkPanels.push(placed(new THREE.PlaneGeometry(5.4, 2.6), [px, 3.65, pz], [0, c.r - sd * Math.PI / 2, 0]));
      }
    }
    const notes = 14 + Math.floor(R() * 9);
    for (let n = 0; n < notes; n++) {
      const face = R() < 0.55 ? 0 : R() < 0.5 ? 1 : 2;
      const yy = 2.65 + R() * 2.0;
      let lx: number, lz: number, ry: number;
      if (face === 0) { lx = -(CUBE - 2) / 2 + R() * (CUBE - 2); lz = -half + 0.21 + n * 0.0015; ry = 0; }
      else if (face === 1) { lx = -half + 0.21 + n * 0.0015; lz = -4.6 + R() * 4.8; ry = Math.PI / 2; }
      else { lx = half - 0.21 - n * 0.0015; lz = -4.6 + R() * 4.8; ry = -Math.PI / 2; }
      const [x, z] = L(lx, lz);
      const memo = R() < 0.2; // the odd white memo between the notes
      stickyM.push(propMatrix(x, yy, z, ry + c.r, memo ? 1.25 : 0.85, 0, (R() - 0.5) * 0.35));
      stickyC.push(new THREE.Color(memo ? 0xf7f5ee : STICKY[Math.floor(R() * STICKY.length)]));
    }
    // outside notes
    for (let n = 0; n < 2; n++) {
      const [x, z] = L(-4 + R() * 8, -half - 0.2);
      stickyM.push(propMatrix(x, 2.5 + R() * 2, z, c.r + Math.PI, 1, 0, (R() - 0.5) * 0.4));
      stickyC.push(new THREE.Color(STICKY[Math.floor(R() * STICKY.length)]));
    }
    // Curl a pair of notes over the otherwise blank aisle faces.
    for (const side of [-1, 1]) {
      const [nx, nz] = L(side * (half + 0.19), -3.4 + (i % 4) * 1.35);
      stickyM.push(propMatrix(nx, 4.08, nz, c.r + side * Math.PI / 2, 1.04, 0, side * 0.14));
      stickyC.push(new THREE.Color(STICKY[(i + side + 1) % STICKY.length]));
    }
    // desk against the back wall
    const [dx, dz] = L(0, -half + 0.25 + deskD / 2);
    addDesk(dx, dz, c.r, true);
    const [mx, mz] = L(-0.6, -half + 0.9);
    put('computer-screen', propMatrix(mx, deskH, mz, c.r));
    const [chx, chz] = L(-0.3, -half + deskD + 1.6);
    put('office-chair', propMatrix(chx, 0, chz, c.r + Math.PI + (R() - 0.5) * 0.8));
    const [sx, sz] = L(-2.1, -half + 1.15);
    paperM.push(propMatrix(sx, deskH + 0.15 + R() * 0.1, sz, c.r + R() * 0.3, 1));
    addShadow(chx, chz, 1.8, 1.8);
    if (i % 2 === 0) {
      const [lx2, lz2] = L(-deskW / 2 + 0.6, -half + 0.8);
      put('desk-lamp', propMatrix(lx2, deskH, lz2, c.r + 0.6));
    }
    if (i % 2 === 1) {
      const [px, pz] = L(-deskW / 2 + 0.72, -half + 1);
      decorate(i % 3, px, deskH, pz, c.r + 0.14);
    }
    if (COFFEE_CUBES.includes(i)) {
      const [cx2, cz2] = L(0.94, -half + 1.05);
      addCoffee(cx2, deskH, cz2, c.r + (R() - 0.5));
    }
    const opensToCentre = Math.cos(c.r) * -Math.sign(c.cz) > 0.5;
    if (opensToCentre) {
      // desk fan on the right of the desk, blowing out of the cubicle opening
      const [fx, fz] = L(deskW / 2 - 1.45, -half + 1.25);
      fanSpots.push({ x: fx, y: deskH, z: fz, yaw: c.r });
    }
  });

  // ---------------------------------------------------------------- break counter (NE)
  const bar = size('kitchen-bar');
  const barW = bar.x;
  const counterZ = W.minZ + bar.z / 2 + 0.1;
  const kx0 = 24, kx1 = 66;
  let kx = kx0;
  for (; kx + barW <= kx1; kx += barW) put('kitchen-bar', propMatrix(kx + barW / 2, 0, counterZ, 0));
  col.addCentered((kx0 + kx) / 2, bar.y / 2, counterZ, kx - kx0, bar.y, bar.z);
  // island counter
  const islandZ = -34;
  let ix = 30;
  for (; ix + barW <= 58; ix += barW) put('kitchen-bar', propMatrix(ix + barW / 2, 0, islandZ, Math.PI));
  col.addCentered((30 + ix) / 2, bar.y / 2, islandZ, ix - 30, bar.y, bar.z);
  for (const x of [28, 42, 58]) {
    put('coffee-machine', propMatrix(x, bar.y, counterZ - 0.1, 0));
    propBox('coffee-machine', x, bar.y, counterZ - 0.1, 0);
  }
  addCoffee(34, bar.y, counterZ + 0.2, 0.2);
  addCoffee(50, bar.y, counterZ + 0.2, -0.3);
  addCoffee(36, bar.y, islandZ, Math.PI - 0.3);
  addCoffee(51, bar.y, islandZ, Math.PI + 0.4);
  // upper cabinets as cardboard boxes on the wall
  addCard(45, 11, W.minZ + 0.9, 40, 3, 1.6);
  for (let i = 0; i < 8; i++) paperM.push(propMatrix(26 + i * 5.2, bar.y + 0.15, counterZ + 0.3, R()));
  // cardboard cafe tables with chairs, west of the kitchen
  for (const [x, z] of [[30, -22], [44, -22], [58, -22]] as [number, number][]) {
    addCard(x, 1.25, z, 4, 0.3, 4);
    addCard(x, 0.55, z, 0.8, 1.1, 0.8);
    put('office-chair', propMatrix(x - 3, 0, z, Math.PI / 2 + (R() - 0.5) * 0.4));
    put('office-chair', propMatrix(x + 3, 0, z, -Math.PI / 2 + (R() - 0.5) * 0.4));
    paperM.push(propMatrix(x, 1.5, z, R() * 3));
  }

  // ---------------------------------------------------------------- conference room (SE)
  const cr = { x0: 26, x1: W.maxX, z0: 14, z1: W.maxZ };
  const ch = 7.5;
  addCard((cr.x0 + 42) / 2, ch / 2, cr.z0, 42 - cr.x0 - 0.5, ch, 0.4); // north wall, west part
  addCard((52 + cr.x1) / 2, ch / 2, cr.z0, cr.x1 - 52, ch, 0.4); // north wall, east part (doorway 42-52)
  addCard(cr.x0, ch / 2, (cr.z0 + 27) / 2, 0.4, ch, 27 - cr.z0); // west wall north part
  addCard(cr.x0, ch / 2, (37 + cr.z1) / 2, 0.4, ch, cr.z1 - 37); // west wall south part (gap 27-37)
  // conference table (cardboard)
  const tx = 48, tz = 32, tH = 2.7;
  addCard(tx, tH - 0.15, tz, 26, 0.3, 8);
  addCard(tx - 9, (tH - 0.3) / 2, tz, 1.2, tH - 0.3, 4.5);
  addCard(tx + 9, (tH - 0.3) / 2, tz, 1.2, tH - 0.3, 4.5);
  for (let i = 0; i < 6; i++) {
    put('office-chair', propMatrix(tx - 10 + i * 4, 0, tz - 5.6, 0 + (R() - 0.5) * 0.3));
    put('office-chair', propMatrix(tx - 10 + i * 4, 0, tz + 5.6, Math.PI + (R() - 0.5) * 0.3));
  }
  for (let i = 0; i < 8; i++) paperM.push(propMatrix(tx - 11 + i * 3.2, tH + 0.12, tz + (R() - 0.5) * 3.6, R() * 3));
  addCoffee(tx - 4, tH, tz - 1.4, 0.8);
  addCoffee(tx + 6, tH, tz + 1.6, -2.2);
  // Place open laptops at alternating seats, leaving the spills visible.
  const laptop = merge([
    normalize(new THREE.BoxGeometry(2.2, 0.085, 1.48), 0xc4c2bd),
    normalize(new THREE.BoxGeometry(1.95, 0.02, 0.73).translate(0, 0.05, -0.17), 0x4e5154),
    normalize(new THREE.BoxGeometry(0.68, 0.012, 0.36).translate(0, 0.05, 0.45), 0x999693),
    normalize(placed(new THREE.BoxGeometry(2.2, 1.42, 0.08), [0, 0.72, -0.79], [-0.19, 0, 0]), 0xb8b9b9),
    normalize(placed(new THREE.BoxGeometry(2.06, 1.26, 0.015), [0, 0.73, -0.74], [-0.19, 0, 0]), 0x202329),
  ]);
  const laptops = new THREE.InstancedMesh(laptop, mats.vertexMatte, 6);
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    addShadow(tx - 10 + i * 4, tz + side * 2.85, 3.2, 2.1, 0, tH + 0.009);
    decorate(1, tx - 10 + i * 4 + side * 1.54, tH, tz + side * 2.94, i * 1.8);
    const fileX = tx - 10 + i * 4;
    addShadow(fileX, tz - side * 5.6, 3.6, 3.6);
    addShadow(fileX, tz + side * 5.6, 3.6, 3.6);
    if (i !== 1 && i !== 4) {
      const a = i * 0.11;
      addClutter('folder', propMatrix(fileX, tH + 0.06, tz - side * 2.88, a), 0xfffbee);
      addClutter('cover', propMatrix(fileX, tH + 0.12, tz - side * 2.88, a), STICKY[i % 5]);
    }
    // A marked-up agenda and pencil at each free place.
    const agendaX = fileX + side * 1.19;
    addClutter('sheet', propMatrix(agendaX, tH + 0.018, tz - side * 2.9, i * 0.08), 0xfffbec);
    addClutter('pencil', propMatrix(agendaX, tH + 0.055, tz - side * 2.9, 0.75 - i * 0.23, 1.3, Math.PI / 2), PENCILS[i % 4]);
    addShadow(agendaX, tz - side * 2.9, 1.4, 1.65, i * 0.08, tH + 0.01);
    laptops.setMatrixAt(i, propMatrix(tx - 10 + i * 4, tH + 0.045, tz + side * 2.85, side > 0 ? 0 : Math.PI));
  }
  laptops.castShadow = laptops.receiveShadow = true;
  group.add(laptops);
  decorate(0, tx - 11.8, tH, tz, Math.PI - 0.14);
  decorate(2, tx + 11.8, tH, tz, 0, 1.45);
  addShadow(tx, tz, 33, 13);
  // A framed projection board and two banks of shaded interior windows.
  const trim: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const center = tx + side * 14;
    trim.push(placed(new THREE.BoxGeometry(16.34, 0.17, 0.19), [tx, 6.5 + side * 3.32, W.maxZ - 0.18]));
    trim.push(placed(new THREE.BoxGeometry(0.16, 6.6, 0.2), [tx + side * 8, 6.5, W.maxZ - 0.18]));
    for (let i = -1; i <= 1; i++) {
      const x = center + i * 3.35;
      panes.push(placed(new THREE.PlaneGeometry(3.12, 7.8), [x, 7.35, W.maxZ - 0.1], [0, Math.PI, 0]));
      for (const edge of [-1, 1]) trim.push(placed(new THREE.BoxGeometry(0.12, 8, 0.24), [x + edge * 1.61, 7.35, W.maxZ - 0.21]));
    }
    for (const y of [3.35, 11.35]) trim.push(placed(new THREE.BoxGeometry(10.14, 0.2, 0.46), [center, y, W.maxZ - 0.24]));
    for (const x of [center - 3.4, center, center + 3.4]) {
      put('file-cabinet', propMatrix(x, 0, 48.4, Math.PI, 0.74));
      const cabinet = size('file-cabinet');
      col.addCentered(x, cabinet.y * 0.37, 48.4, cabinet.x * 0.74, cabinet.y * 0.74, cabinet.z * 0.74);
      if (x === center) paperM.push(propMatrix(x, cabinet.y * 0.74 + 0.15, 48.4, 0.21));
      else decorate(x < center ? 0 : 2, x, cabinet.y * 0.74, 48.4, Math.PI, 1.22);
    }
  }
  group.add(new THREE.Mesh(merge(trim), mats.wood), new THREE.Mesh(merge(panes), mats.windowGlow));
  // whiteboard + cork boards
  const wb = new THREE.Mesh(new THREE.PlaneGeometry(16, 6.5), mats.whiteboard);
  wb.position.set(tx, 6.5, W.maxZ - 0.08);
  wb.rotation.y = Math.PI;
  group.add(wb);
  const corkGeo: THREE.BufferGeometry[] = [];
  for (const [x, z, ry] of [[-44, W.minZ + 0.08, 0], [-20, W.minZ + 0.08, 0], [6, W.minZ + 0.08, 0], [-32, W.maxZ - 0.08, Math.PI], [0, W.maxZ - 0.08, Math.PI], [W.maxX - 0.08, -6, -Math.PI / 2]] as [number, number, number][])
    corkGeo.push(placed(new THREE.PlaneGeometry(7, 5), [x, 7.5, z], [0, ry, 0]));
  corkGeo.push(...corkPanels);
  const boards = new THREE.Mesh(merge(corkGeo), mats.cork);
  boards.receiveShadow = true;
  group.add(boards);

  // ---------------------------------------------------------------- east lounge (between kitchen and conference room)
  for (let i = 0; i < 5; i++) {
    const z = -14 + i * 4.3;
    put('file-cabinet', propMatrix(W.maxX - 1.2, 0, z, -Math.PI / 2));
    propBox('file-cabinet', W.maxX - 1.2, 0, z, -Math.PI / 2);
  }
  fanSpots.push({ x: W.maxX - 1.4, y: size('file-cabinet').y, z: -5.4, yaw: -Math.PI / 2 });
  // cardboard sofas facing a low coffee table
  for (const [x, z, ry] of [[46, -10, 0], [46, 4, Math.PI]] as [number, number, number][]) {
    const back = ry === 0 ? -1 : 1;
    addCard(x, 0.8, z, 10, 1.6, 3.2); // seat
    addCard(x, 2.1, z + back * 1.3, 10, 2.6, 0.7); // backrest
    addCard(x - 5.2, 1.4, z, 0.7, 2.8, 3.2); // arms
    addCard(x + 5.2, 1.4, z, 0.7, 2.8, 3.2);
  }
  addCard(46, 0.7, -3, 6, 1.4, 3);
  paperM.push(propMatrix(45, 1.55, -3, 0.4));
  for (const [x, z] of [[38, -3], [55, -3]] as [number, number][]) {
    put('potted-plant', propMatrix(x, 0, z, R() * 6));
    propBox('potted-plant', x, 0, z, 0, -0.6);
  }

  // ---------------------------------------------------------------- walls furniture
  for (let i = 0; i < 6; i++) {
    const x = -62 + i * 8.5;
    put('bookshelf', propMatrix(x, 0, W.minZ + 1.0, 0));
    propBox('bookshelf', x, 0, W.minZ + 1.0, 0);
  }
  for (const x of [-60, -48, -24, -10, 12]) {
    put('bookshelf', propMatrix(x, 0, W.maxZ - 1.0, Math.PI));
    propBox('bookshelf', x, 0, W.maxZ - 1.0, Math.PI);
  }
  // filing cabinet islands in the middle aisle, each with a fan on top
  const cabY = size('file-cabinet').y;
  for (const [x, z, yaw] of [[4, -30, Math.PI / 2], [4, -2, -Math.PI / 2 + 0.3], [4, 26, Math.PI / 2 - 0.3]] as [number, number, number][]) {
    put('file-cabinet', propMatrix(x, 0, z, 0));
    propBox('file-cabinet', x, 0, z, 0);
    fanSpots.push({ x, y: cabY, z, yaw });
  }
  // open-plan hot desks in the middle: two pairs of facing desks, no partitions
  for (const [hx, hz] of [[16, -22], [16, 20]] as [number, number][]) {
    for (const side of [-1, 1]) {
      for (const off of [-deskW / 2 - 0.1, deskW / 2 + 0.1]) {
        const x = hx + off, z = hz + side * (deskD / 2 + 0.05);
        const ry = side < 0 ? Math.PI : 0;
        addDesk(x, z, ry, false);
        put('computer-screen', propMatrix(x - 0.4, deskH, hz + side * 0.5, ry));
        put('office-chair', propMatrix(x, 0, z + side * (deskD / 2 + 1.3), ry + Math.PI + (R() - 0.5) * 0.6));
        paperM.push(propMatrix(x + 1.4, deskH + 0.15, z, R()));
      }
    }
  }
  // copy corner: stacked cardboard "printer" boxes with paper on top
  for (const [x, z] of [[14, -42], [14, 42]] as [number, number][]) {
    addCard(x, 1.6, z, 5, 3.2, 3.4);
    addCard(x, 3.6, z, 4.2, 0.8, 3);
    paperM.push(propMatrix(x, 4.15, z, R()));
  }
  for (const [x, z] of [[-68, -48], [-68, 48], [20, -47], [68, -47], [20, 47], [-2, -47], [-2, 47], [9, 12], [9, -16], [22, 0], [68, 10], [-4, -14], [-4, 14]]) {
    put('potted-plant', propMatrix(x, 0, z, R() * 6));
    propBox('potted-plant', x, 0, z, 0, -0.6);
  }
  // shipping boxes stacked in corners
  for (const [x, z, n] of [[-66, 44, 3], [66, -14 - 6, 2], [22, -44, 2], [-6, 44, 3], [24, 10, 2], [-66, -44, 2]] as [number, number, number][]) {
    for (let k = 0; k < n; k++) addCard(x + (k % 2) * 0.4, 1.3 + k * 2.6, z, 3.4 - k * 0.4, 2.6, 2.8 - k * 0.3);
  }

  // ---------------------------------------------------------------- desk fans (instanced)
  const fanBody = new THREE.InstancedMesh(fanBodyGeometry(), mats.vertexMatte, fanSpots.length);
  const fanBlades = new THREE.InstancedMesh(fanBladeGeometry(), mats.fanBlue, fanSpots.length);
  fanBody.castShadow = fanBody.receiveShadow = true;
  const fanMats: THREE.Matrix4[] = [];
  const tunnels: WindTunnel[] = [];
  fanSpots.forEach((f, i) => {
    const m = propMatrix(f.x, f.y, f.z, f.yaw);
    addShadow(f.x, f.z, 2.7, 2.1, f.yaw, f.y + 0.008);
    fanMats.push(m);
    fanBody.setMatrixAt(i, m);
    col.addCentered(f.x, f.y + 0.2, f.z, 1.6, 0.4, 1.6);
    const dir = new THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw));
    const origin = new THREE.Vector3(f.x, f.y + FAN_HEAD_Y, f.z).addScaledVector(dir, 0.4);
    tunnels.push({ kind: 'fan', origin, dir, length: 17, radius: FAN_RADIUS + 1.1, cooldown: 0 });
  });
  group.add(fanBody, fanBlades);

  // ---------------------------------------------------------------- AC vents (ceiling)
  const ventSpots: [number, number][] = [[-49, -15], [-21, -15], [-49, 15], [-21, 15], [-63, 0], [12, -14], [12, 14], [36, -26], [62, -6], [60, 42]];
  for (const [x, z] of ventSpots) {
    put('air-vent', propMatrix(x, W.ceiling - 0.05, z, 0, 1, 0, Math.PI / 2));
    tunnels.push({ kind: 'vent', origin: new THREE.Vector3(x, W.ceiling - 0.4, z), dir: new THREE.Vector3(0, -1, 0), length: 10.5, radius: 2.7, cooldown: 0 });
  }

  // Short, tapering ribbons show the direction of each drying tunnel.
  const ribbon = new THREE.RingGeometry(0.94, 1, 44, 1, 0, Math.PI * 1.85);
  const points = ribbon.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const u = (i % 45) / 44;
    const radius = i < 45 ? 1 - 0.09 * Math.sin(Math.PI * u) : 1;
    const angle = u * Math.PI * 1.85;
    points.setXYZ(i, radius * Math.cos(angle), radius * Math.sin(angle), u * 0.28);
  }
  const rings = new THREE.InstancedMesh(ribbon, new THREE.MeshBasicMaterial({
    color: 0xfffbeb, transparent: true, opacity: 0.48, depthWrite: false, side: THREE.DoubleSide,
  }), tunnels.length * 3);
  rings.frustumCulled = false;
  const ringFrames = tunnels.map(tunnel => new THREE.Matrix4()
    .makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tunnel.dir))
    .setPosition(tunnel.origin));
  const ringScale = new THREE.Vector3();
  group.add(rings);

  // ---------------------------------------------------------------- ceiling fans
  const cf = size('ceiling-fan');
  const cfY = W.ceiling - cf.y - 0.2;
  const ceilingFanSpots = [[-35, 0], [-4, -38], [-4, 38], [40, 32], [52, -14]].map(([x, z]) => new THREE.Vector3(x, cfY, z));
  const ceilingFanGroup = instanceProp(props.get('ceiling-fan'), ceilingFanSpots.map((p) => propMatrix(p.x, p.y, p.z)), false, false);
  group.add(ceilingFanGroup);
  const downdrafts: Downdraft[] = ceilingFanSpots.map((p) => ({ pos: p.clone(), radius: 4.4, top: p.y }));
  // collision for the fan hub so planes bounce off it
  for (const p of ceilingFanSpots) col.addCentered(p.x, p.y + cf.y / 2, p.z, 1.2, cf.y, 1.2);

  // ---------------------------------------------------------------- batch everything
  const cardMesh = new THREE.Mesh(merge(cardboard), litSurface(mats.cardboard));
  cardMesh.castShadow = true;
  cardMesh.receiveShadow = true;
  group.add(cardMesh);
  const edgeMesh = new THREE.Mesh(merge(edges), mats.cardEdge);
  edgeMesh.receiveShadow = true;
  group.add(edgeMesh);

  const pedSide = new THREE.MeshStandardMaterial({ color: 0xb9bcbd, roughness: 0.55, metalness: 0.15 });
  const pedMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), [pedSide, pedSide, pedSide, pedSide, mats.pedestal, pedSide], pedestals.length);
  pedestals.forEach((m, i) => pedMesh.setMatrixAt(i, m));
  pedMesh.castShadow = true;
  pedMesh.receiveShadow = true;
  group.add(pedMesh);

  const CLUTTER_GEO: Record<string, () => THREE.BufferGeometry> = {
    folder: () => new THREE.BoxGeometry(1.32, 0.11, 0.98),
    cover: () => merge([new THREE.BoxGeometry(1.37, 0.018, 1.02),
      new THREE.BoxGeometry(0.4, 0.018, 0.12).translate(-0.4, 0, -0.56)]),
    keyboard: () => {
      const keys = [new THREE.BoxGeometry(1.6, 0.06, 0.55)];
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 13; col++) {
          const key = new THREE.BoxGeometry(0.097, 0.036, 0.098);
          // The underside is buried inside the keyboard.
          const indices = Array.from(key.index!.array);
          indices.splice(18, 6);
          key.setIndex(indices);
          keys.push(key.translate((col - 6) * 0.118, 0.041, (row - 1.5) * 0.125));
        }
      }
      return merge(keys);
    },
    mouse: () => new THREE.SphereGeometry(0.12, 9, 6).scale(1, 0.72, 1.5),
    cup: () => new THREE.CylinderGeometry(0.22, 0.19, 0.5, 10),
    pencil: () => new THREE.BoxGeometry(0.045, 0.7, 0.045),
    tape: () => new THREE.BoxGeometry(0.62, 0.3, 0.26),
    sheet: () => new THREE.PlaneGeometry(0.85, 1.1).rotateX(-Math.PI / 2),
    bin: () => new THREE.CylinderGeometry(0.55, 0.45, 1.1, 12, 1, true),
    ball: () => new THREE.IcosahedronGeometry(0.22, 0),
  };
  for (const [kind, e] of clutter) {
    const geoFn = CLUTTER_GEO[kind];
    const mat = kind === 'sheet' || kind === 'bin' ? mats.sticky : mats.clutter;
    const im = new THREE.InstancedMesh(geoFn(), mat, e.m.length);
    e.m.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, e.c[i]); });
    im.castShadow = kind !== 'sheet';
    im.receiveShadow = true;
    group.add(im);
  }

  const deskProps: THREE.InstancedMesh[] = [];
  stationery().forEach((geo, kind) => {
    const transforms = propsByKind[kind];
    const decor = new THREE.InstancedMesh(geo, mats.vertexMatte, transforms.length);
    transforms.forEach((matrix, i) => decor.setMatrixAt(i, matrix));
    decor.castShadow = decor.receiveShadow = true;
    deskProps.push(decor);
    group.add(decor);
  });
  const shadowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mats.contactShadow, shadows.length);
  shadows.forEach((m, i) => shadowMesh.setMatrixAt(i, m));
  shadowMesh.renderOrder = 1;
  group.add(shadowMesh);

  // wall clocks
  const clockGeo: THREE.BufferGeometry[] = [];
  for (const [x, z, ry] of [[-32, W.minZ + 0.1, 0], [30, W.minZ + 0.1, 0], [-14, W.maxZ - 0.1, Math.PI], [W.maxX - 0.1, 22, -Math.PI / 2]] as [number, number, number][])
    clockGeo.push(placed(new THREE.CircleGeometry(1.2, 28), [x, 11.6, z], [0, ry, 0]));
  group.add(new THREE.Mesh(merge(clockGeo), mats.clock));

  const note = new THREE.PlaneGeometry(0.75, 0.75, 2, 4);
  const vertices = note.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const curl = (0.375 - vertices.getY(i)) / 0.75;
    vertices.setZ(i, curl ** 3 * (0.09 + vertices.getX(i) * 0.09));
  }
  note.computeVertexNormals();
  const noteMat = mats.sticky.clone();
  const ink = document.createElement('canvas');
  ink.width = ink.height = 128;
  const pen = ink.getContext('2d')!;
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, 128, 128);
  pen.strokeStyle = '#857568';
  pen.lineWidth = 2;
  for (let row = 0; row < 3; row++) {
    pen.beginPath();
    for (let x = 16; x < 104 - row * 12; x += 3) {
      pen.lineTo(x, 39 + row * 19 + 3 * Math.sin(x * 0.3) + 3 * Math.sin(x * 0.84 + row));
    }
    pen.stroke();
  }
  noteMat.map = new THREE.CanvasTexture(ink);
  noteMat.map.colorSpace = THREE.SRGBColorSpace;
  const sticky = new THREE.InstancedMesh(note, noteMat, stickyM.length);
  sticky.castShadow = sticky.receiveShadow = true;
  stickyM.forEach((m, i) => { sticky.setMatrixAt(i, m); sticky.setColorAt(i, stickyC[i]); });
  group.add(sticky);

  const pages = [];
  for (let i = 0; i < 10; i++) {
    const page = boxUV(1.1, 0.027, 1.4, 0.6);
    pages.push(placed(page, [Math.cos(i) * 0.03, i * 0.03 - 0.135, 0], [0, Math.sin(i * 4) * 0.07, 0]));
  }
  // Bake a letterhead and short lines of type onto the top page only.
  const agenda = document.createElement('canvas');
  agenda.width = 192; agenda.height = 256;
  const print = agenda.getContext('2d')!;
  print.fillStyle = '#fffef9';
  print.fillRect(0, 0, 192, 256);
  print.fillStyle = '#364660';
  print.fillRect(16, 18, 74, 8);
  print.fillStyle = '#ba6542';
  print.fillRect(147, 18, 28, 8);
  print.fillStyle = '#77716e';
  for (let line = 0; line < 21; line++) {
    if (line % 7 !== 6) print.fillRect(16, 41 + line * 9, line % 7 === 5 ? 88 : 161 - line * 13 % 20, 2);
  }
  const documentMat = mats.stackPaper.clone();
  documentMat.map = new THREE.CanvasTexture(agenda);
  documentMat.map.colorSpace = THREE.SRGBColorSpace;
  // Blank margins on the edges, full print on the upward face.
  for (const [i, page] of pages.entries()) {
    const {uv, normal, position} = page.attributes;
    for (let j = 0; j < uv.count; j++) {
      if (i === 9 && normal.getY(j) > 0.9) uv.setXY(j, 0.5 + position.getX(j) / 1.25, 0.5 - position.getZ(j) / 1.54);
      else uv.setXY(j, 0, 0);
    }
  }
  const stacks = new THREE.InstancedMesh(merge(pages), documentMat, paperM.length);
  paperM.forEach((m, i) => stacks.setMatrixAt(i, m));
  stacks.castShadow = stacks.receiveShadow = true;
  group.add(stacks);

  // Keep a full static shadow map, but only draw furniture in the chase camera.
  const batches: { visibleIds: Int32Array; parts: THREE.InstancedMesh[]; transforms: THREE.Matrix4[]; bounds: THREE.Sphere[] }[] = [];
  const track = (parts: THREE.InstancedMesh[], transforms: THREE.Matrix4[]) => {
    if (!parts.length) return;
    const bounds = new THREE.Sphere();
    for (const part of parts) {
      part.geometry.computeBoundingSphere();
      bounds.union(part.geometry.boundingSphere!);
      part.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      part.frustumCulled = false;
    }
    batches.push({ visibleIds: new Int32Array(transforms.length).fill(-1), parts, transforms, bounds: transforms.map(m => bounds.clone().applyMatrix4(m)) });
  };
  const frustum = new THREE.Frustum();
  const clip = new THREE.Matrix4();
  track([fanBody], fanMats);
  track([stacks], paperM);
  deskProps.forEach((mesh, i) => track([mesh], propsByKind[i]));
  for (const [name, list] of pm) {
    const propsGroup = instanceProp(props.get(name), list);
    group.add(propsGroup);
    if (list.length >= 6) track(propsGroup.children as THREE.InstancedMesh[], list);
  }
  group.add(instanceProp(props.get('mug'), mugM, true, true));

  // glossy coffee puddles: irregular discs, merged
  const pud: THREE.BufferGeometry[] = puddles.map((p) => {
    const g = new THREE.CircleGeometry(p.r, 36);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 1; i < pos.count; i++) {
      const k = 0.85 + R() * 0.23;
      pos.setXY(i, pos.getX(i) * k * 1.25, pos.getY(i) * k);
    }
    pos.setXY(pos.count - 1, pos.getX(1), pos.getY(1));
    // A raised centre catches window light along the thin coffee rim.
    pos.setZ(0, 0.027);
    g.computeVertexNormals();
    g.rotateX(-Math.PI / 2);
    g.rotateY(R() * 6);
    g.translate(p.x, p.y, p.z);
    return g;
  });
  for (const p of puddles) {
    for (let i = 0; i < 8; i++) {
      const angle = i * 2.4;
      const radius = p.r * (1.1 + (i % 3) * 0.14);
      const bead = new THREE.SphereGeometry(0.045 + i * 0.009, 9, 5).scale(1.2, 0.24, 1);
      pud.push(bead.translate(p.x + Math.cos(angle) * radius, p.y, p.z + Math.sin(angle) * radius));
    }
  }
  // Amber stain around the darker liquid, using the same merged surface.
  mats.coffee.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      float rim = smoothstep(0.35, 0.5, length(vUv - 0.5));
      diffuseColor.rgb *= mix(vec3(0.62,0.55,0.47), vec3(2.1,2.7,2.2), rim);
    `);
  };
  mats.coffee.defines = { USE_UV: 1 };
  const puddleMesh = new THREE.Mesh(merge(pud), mats.coffee);
  puddleMesh.receiveShadow = true;
  group.add(puddleMesh);

  // static objects never move: skip matrix work every frame
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });

  // ---------------------------------------------------------------- spawns
  const enemySpawns = [
    new THREE.Vector3(24, 7.5, -5), new THREE.Vector3(-32, 7, -4),
    new THREE.Vector3(-14, 8, 24), new THREE.Vector3(14, 8, -28),
    new THREE.Vector3(-64, 12, -44), new THREE.Vector3(64, 12, -44), new THREE.Vector3(64, 12.5, 44),
    new THREE.Vector3(-64, 12.5, 44), new THREE.Vector3(0, 13.5, -44), new THREE.Vector3(0, 13.5, 44),
    new THREE.Vector3(-66, 11, 0), new THREE.Vector3(66, 11.5, 4), new THREE.Vector3(-30, 13, -44), new THREE.Vector3(34, 13, 44),
  ];
  const pickupSpots = [
    new THREE.Vector3(-35, 7, 0), new THREE.Vector3(-21, 8, -30), new THREE.Vector3(-49, 8, 30),
    new THREE.Vector3(-7, 7, 16), new THREE.Vector3(14, 9, -36), new THREE.Vector3(40, 8, -14),
    new THREE.Vector3(36, 10, 40), new THREE.Vector3(-63, 9, -20), new THREE.Vector3(-21, 9, 44),
    new THREE.Vector3(60, 8, 8), new THREE.Vector3(16, 9, 30), new THREE.Vector3(-63, 10, 22),
  ];

  // ---------------------------------------------------------------- animation
  const tmpM = new THREE.Matrix4();
  const spin = new THREE.Matrix4();
  const headOffset = new THREE.Matrix4().makeTranslation(0, FAN_HEAD_Y, 0.06);
  const cfBase = ceilingFanSpots.map((p) => propMatrix(p.x, p.y, p.z));
  const cfMeshes = ceilingFanGroup.children as THREE.InstancedMesh[];
  for (const m of cfMeshes) m.matrixAutoUpdate = false;
  fanBlades.matrixAutoUpdate = false;
  fanBlades.frustumCulled = false;
  for (const m of cfMeshes) m.frustumCulled = false;

  return {
    group,
    tunnels,
    downdrafts,
    hazards,
    enemySpawns,
    pickupSpots,

    cull(camera) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const batch of batches) {
        let visible = 0, changed = false;
        for (let i = 0; i < batch.bounds.length; i++) {
          if (!frustum.intersectsSphere(batch.bounds[i])) continue;
          if (batch.visibleIds[visible] !== i) {
            batch.visibleIds[visible] = i;
            for (const part of batch.parts) part.setMatrixAt(visible, batch.transforms[i]);
            changed = true;
          }
          visible++;
        }
        for (const part of batch.parts) {
          part.count = visible;
          if (changed) part.instanceMatrix.needsUpdate = true;
        }
      }
    },
    playerSpawn: { pos: new THREE.Vector3(-48, 5.94, -5.6), yaw: Math.PI / 2 },
    update(_dt: number, t: number, plane: THREE.Vector3 | null, yaw: number) {
      if (plane) pilot.set(plane.x, plane.y, plane.z, yaw);
      else pilot.y = -100;
      for (let i = 0; i < fanMats.length; i++) {
        spin.makeRotationZ(t * 16 + i);
        tmpM.multiplyMatrices(fanMats[i], headOffset).multiply(spin);
        fanBlades.setMatrixAt(i, tmpM);
      }
      fanBlades.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < tunnels.length; i++) {
        const tunnel = tunnels[i];
        for (let j = 0; j < 3; j++) {
          const phase = (t * 0.47 + j / 3 + i * 0.27) % 1;
          const radius = tunnel.radius * (0.4 + phase * 0.28);
          spin.makeRotationZ(phase * 6 + i).setPosition(0, 0, phase * 5);
          tmpM.multiplyMatrices(ringFrames[i], spin);
          ringScale.set(radius, radius, radius);
          rings.setMatrixAt(i * 3 + j, tmpM.scale(ringScale));
        }
      }
      rings.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < cfBase.length; i++) {
        spin.makeRotationY(t * 3.2 + i);
        tmpM.multiplyMatrices(cfBase[i], spin);
        for (const m of cfMeshes) m.setMatrixAt(i, tmpM);
      }
      for (const m of cfMeshes) m.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Flat strip on one face of a box; u runs along the long side so flutes repeat at a fixed size. */
function edgeQuad(c: number[], axis: number, sign: number, long: number, longLen: number, short: number, shortLen: number): THREE.BufferGeometry {
  const a = [0, 0, 0], b = [0, 0, 0], n = [0, 0, 0];
  a[long] = longLen / 2;
  b[short] = shortLen / 2;
  n[axis] = sign;
  // keep the winding facing outward
  const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) b[short] = -b[short];
  const v = (sa: number, sb: number) => [c[0] + a[0] * sa + b[0] * sb, c[1] + a[1] * sa + b[1] * sb, c[2] + a[2] * sa + b[2] * sb];
  const p = [v(-1, -1), v(1, -1), v(-1, 1), v(1, 1)];
  const u = longLen / 1.1;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p[0], ...p[1], ...p[2], ...p[1], ...p[3], ...p[2]], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n, ...n, ...n], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, 0, 1, u, 0, u, 1, 0, 1], 2));
  return g;
}
