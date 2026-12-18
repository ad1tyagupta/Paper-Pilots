// The Cutting-Mat Hangar: a warm craft desk with a cutting mat and a live,
// slowly rotating showcase of the selected paper plane.
import * as THREE from 'three';
import { PLANE_ORDER, type PlaneId } from '../config';
import { merge, paperclipGeometry, placed } from './geometry';
import type { MaterialBank } from './materials';
import { buildPlane, type PlaneModel } from './models/planes';
import { instanceProp, propMatrix, type PropName, type PropTemplate } from './props';
import type { TextureBank } from './textures';

export interface Hangar {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  setPlane(id: PlaneId): void;
  update(dt: number, t: number): void;
  resize(w: number, h: number): void;
}

function tint(g: THREE.BufferGeometry, color: number) {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  n.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return n;
}

export function buildHangar(mats: MaterialBank, tex: TextureBank, props: Map<PropName, PropTemplate>, playerMats: Record<PlaneId, THREE.Material>): Hangar {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd8c3a0);
  scene.fog = new THREE.Fog(0xd8c3a0, 14, 40);

  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x7a5f44, 0.7);
  const sun = new THREE.DirectionalLight(0xffecd5, 3.3);
  sun.position.set(-8, 8, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6; sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6; sun.shadow.camera.bottom = -6;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 25;
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(hemi, sun);

  // wooden craft desk
  // One continuous sun patch across the cutting mat and wooden desktop.
  function windowLight(material: THREE.MeshStandardMaterial) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 desktop;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\ndesktop = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = 'varying vec2 desktop;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>', `
          float pane = desktop.x - desktop.y * 0.69 + 1.2;
          float sun = (1.0 - smoothstep(3.5,4.2,abs(pane))) * smoothstep(0.01,0.35,abs(pane));
          outgoingLight *= vec3(0.63,0.66,0.72) + vec3(0.84,0.74,0.57) * sun;
          #include <opaque_fragment>`);
    };
  }
  const woodMat = mats.wood.clone();
  windowLight(woodMat);
  tex.wood.repeat.set(2, 2);
  const desk = new THREE.Mesh(new THREE.BoxGeometry(24, 0.6, 14), woodMat);
  desk.position.y = -0.3;
  desk.receiveShadow = true;
  scene.add(desk);

  // back wall with corkboard & sunny window
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), mats.wall);
  wall.position.set(0, 6, -6.5);
  scene.add(wall);
  const cork = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.4), mats.cork);
  cork.position.set(3.6, 4.2, -6.45);
  scene.add(cork);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(6, 4.2), mats.windowGlow);
  win.position.set(-5, 3.95, -6.45);
  scene.add(win);
  const frame = merge([
    new THREE.BoxGeometry(6.4, 0.18, 0.58).translate(-5, 1.8, -6.23),
    ...[-8, -5, -2].map(x => new THREE.BoxGeometry(0.11, 4.2, 0.16).translate(x, 3.95, -6.35)),
  ]);
  scene.add(new THREE.Mesh(frame, mats.windowFrame));

  // cutting mat
  const matMat = new THREE.MeshStandardMaterial({ map: tex.cuttingMat, roughness: 0.82 });
  windowLight(matMat);
  const cut = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.06, 6.3), matMat);
  cut.position.set(0, 0.03, 0.2);
  cut.rotation.y = 0.15;
  cut.receiveShadow = true;
  scene.add(cut);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.8).rotateX(-Math.PI / 2), mats.contactShadow);
  shade.position.set(0.18, 0.072, 0.26);
  scene.add(shade);

  // desk clutter: pencils, ruler, paperclips, sticky notes, stapler
  const clutter: THREE.BufferGeometry[] = [];
  const pencilColors = [0xd8392b, 0x2f6fc0, 0xf2c230, 0x3fa34d, 0x8a4fc0];
  pencilColors.forEach((c, i) => {
    const body = new THREE.CylinderGeometry(0.07, 0.07, 1.8, 6).rotateZ(Math.PI / 2);
    const tip = new THREE.ConeGeometry(0.07, 0.25, 6).rotateZ(-Math.PI / 2).translate(1.02, 0, 0);
    const p = merge([tint(body, c), tint(tip, 0xe8c79b)]);
    p.rotateY(-0.5 + i * 0.12);
    p.translate(5.4 + i * 0.12, 0.08, -2.6 + i * 0.25);
    clutter.push(p);
  });
  clutter.push(tint(placed(new THREE.BoxGeometry(0.6, 0.04, 4.5), [-5.4, 0.03, 0.6], [0, 0.25, 0]), 0xe9d48f));
  for (const [x, z, c] of [[-5.2, -2.2, 0xfff27a], [-4.6, -2.6, 0xff9fb6], [5.6, 1.8, 0x9fd8ff]] as [number, number, number][])
    clutter.push(tint(placed(new THREE.BoxGeometry(1.1, 0.03, 1.1), [x, 0.02, z], [0, x * 0.3, 0]), c));
  // stapler
  clutter.push(tint(placed(new THREE.BoxGeometry(0.6, 0.35, 2.0), [4.6, 0.18, 2.9], [0, -0.4, 0]), 0x2f6fc0));
  clutter.push(tint(placed(new THREE.BoxGeometry(0.55, 0.12, 1.8), [4.6, 0.42, 2.85], [0.08, -0.4, 0]), 0x355c8f));
  // Marker pens and a cup of pencils at the rear edge of the mat.
  clutter.push(tint(placed(new THREE.CylinderGeometry(0.57, 0.46, 1.55, 24), [-3.62, 0.78, -4.1]), 0xba8955));
  pencilColors.forEach((color, i) => {
    const pen = merge([
      tint(new THREE.CylinderGeometry(0.095, 0.095, 2.15, 10), 0xf4eee0),
      tint(new THREE.CylinderGeometry(0.11, 0.11, 0.68, 10).translate(0, 1.39, 0), color),
      tint(new THREE.BoxGeometry(0.04, 0.46, 0.05).translate(0, 1.32, 0.13), color),
    ]);
    if (i > 1) {
      clutter.push(placed(pen.clone(), [3.15, 0.18, -3.35 + i * 0.49], [0, -0.45, Math.PI / 2]));
    }
    pen.rotateZ((i - 2) * 0.13);
    pen.translate(-3.62 + (2 - i) * 0.14, 1.21, -4.1 + Math.sin(i * 3.8) * 0.23);
    clutter.push(pen);
  });
  for (let i = 0; i < 2; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 2), mats.cardboard);
    box.position.set(3.8 - i * 0.3, 0.6 + i * 1.2, -4.9);
    box.rotation.y = -0.18 + i * 0.28;
    box.castShadow = box.receiveShadow = true;
    scene.add(box);
  }
  // Tape and lid seams keep the stacked parcels readable behind the menu.
  for (let i = 0; i < 2; i++) {
    const angle = -0.18 + i * 0.28;
    const x = 3.8 - i * 0.3;
    const y = 0.6 + i * 1.2;
    clutter.push(tint(placed(new THREE.BoxGeometry(0.45, 1.21, 2.015), [x, y, -4.9], [0, angle, 0]), 0xe0b783));
    clutter.push(tint(placed(new THREE.BoxGeometry(3.23, 0.05, 2.03), [x, y + 0.38, -4.9], [0, angle, 0]), 0x98683a));
  }
  // A pair of scissors tucked into the marker cup.
  for (const side of [-1, 1]) {
    const grip = new THREE.TorusGeometry(0.185, 0.05, 8, 24).scale(1, 1.45, 1);
    clutter.push(tint(placed(grip, [-3.75 + side * 0.23, 3.34, -3.76], [0, 0, -side * 0.22]), 0x383739));
    const blade = new THREE.BoxGeometry(0.105, 1.85, 0.045);
    clutter.push(tint(placed(blade, [-3.75, 2.23, -3.76 + side * 0.03], [0, 0, -side * 0.23]), 0xabaeb2));
  }
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.446, 32), mats.coffee);
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.set(-4.6, 0.94, 2.8);
  scene.add(coffee);
  const clutterMesh = new THREE.Mesh(merge(clutter), mats.vertexMatte);
  clutterMesh.castShadow = true;
  scene.add(clutterMesh);
  const clips = merge([
    placed(paperclipGeometry(0.7, 0.2, 0.02), [-2.6, 0.08, 2.6], [0, 0.4, 0]),
    placed(paperclipGeometry(0.7, 0.2, 0.02), [2.8, 0.08, 2.9], [0, -0.9, 0]),
    placed(paperclipGeometry(0.7, 0.2, 0.02), [-4.8, 0.08, -1.2], [0, 2.1, 0]),
  ]);
  scene.add(new THREE.Mesh(clips, mats.metal));

  scene.add(instanceProp(props.get('mug'), [propMatrix(-4.6, 0, 2.8, 0.6, 1.4)]));
  scene.add(instanceProp(props.get('desk-lamp'), [propMatrix(6.2, 0, -3.2, -2.3, 2.2)]));
  scene.add(instanceProp(props.get('potted-plant'), [propMatrix(-8.5, 0, -3.5, 0, 1.0)]));

  // Low cardboard cradle
  const stand = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.18, 6), mats.cardboard);
  base.position.y = 0.15;
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.41, 0.22), mats.cardboard);
  post.position.y = 0.42;
  base.castShadow = post.castShadow = true;
  stand.add(base, post);
  stand.position.set(0, 0.04, 0.2);
  scene.add(stand);

  // every plane built once (also prewarms their shaders); only the selected one shows
  const showcase = new THREE.Group();
  showcase.position.set(0, 1.02, 0.2);
  scene.add(showcase);
  const models = new Map<PlaneId, PlaneModel>();
  for (const id of PLANE_ORDER) {
    const m = buildPlane(id, mats, playerMats[id]);
    m.root.scale.setScalar(id === 'manta' ? 2.48 : id === 'comet' ? 2.85 : 3.1);
    m.root.visible = id === 'dart';
    showcase.add(m.root);
    models.set(id, m);
  }
  let current: PlaneId = 'dart';

  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 100);
  camera.position.set(0, 6.5, 10.1);
  camera.lookAt(0, 1.59, 0);

  return {
    scene,
    camera,
    setPlane(id) {
      if (id === current) return;
      models.get(current)!.root.visible = false;
      models.get(id)!.root.visible = true;
      current = id;
    },
    update(_dt, t) {
      showcase.rotation.y = t * 0.24 - 0.82;
      const m = models.get(current)!;
      m.body.rotation.z = Math.sin(t * 1.3) * 0.12;
      m.body.position.y = Math.sin(t * 1.7) * 0.06;
      camera.position.x = Math.sin(t * 0.15) * 0.8;
      camera.lookAt(0, 1.59, 0);
    },
    resize(w, h) {
      camera.aspect = w / h;
      // keep the plane framed on narrow windows
      camera.fov = w / h < 1.4 ? 46 : 36;
      camera.updateProjectionMatrix();
    },
  };
}
