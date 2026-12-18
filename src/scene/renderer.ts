// Renderer, pixel budget, image-based lighting and the office's fixed light set.
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** Max drawn pixels (device pixels). Keeps Retina/4K screens from multiplying GPU cost. */
const PIXEL_BUDGET = 1600 * 900;

export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.93;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  resizeRenderer(renderer);
  return renderer;
}

export function resizeRenderer(renderer: THREE.WebGLRenderer, quality = 1) {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const dpr = window.devicePixelRatio || 1;
  const budgetRatio = Math.sqrt(PIXEL_BUDGET / (w * h));
  renderer.setPixelRatio(Math.min(dpr, 1.5, budgetRatio) * quality);
  renderer.setSize(w, h, true);
  return { w, h };
}

/**
 * Instant lightweight RoomEnvironment first, then the Poly Haven EXR swapped in
 * asynchronously. Environment only: never used as a background.
 */
export function setupEnvironment(renderer: THREE.WebGLRenderer, scenes: THREE.Scene[], intensity = 0.34) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  for (const s of scenes) {
    s.environment = room;
    s.environmentIntensity = intensity;
  }
  const load = new EXRLoader().loadAsync('assets/env/small_empty_room_2_1k.exr').then((tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose();
    for (const s of scenes) s.environment = env;
    room.dispose();
    pmrem.dispose();
  });
  load.catch(() => {
    /* offline or blocked: RoomEnvironment stays, nothing breaks */
  });
  return load;
}

export function addOfficeLights(scene: THREE.Scene) {
  const hemi = new THREE.HemisphereLight(0xfff8f1, 0x706563, 0.52);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffecd5, 3.72);
  sun.position.set(-88, 67, 39);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -88; c.right = 88; c.top = 62; c.bottom = -62; c.near = 10; c.far = 260;
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.85;
  // Cache the office shadow map before the moving actors enter the scene.
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  scene.add(sun, sun.target);
  // soft warm bounce from the ceiling panels
  const fill = new THREE.DirectionalLight(0xcbdfff, 0.36);
  fill.position.set(10, 40, -10);
  scene.add(fill);
  return { hemi, sun, fill };
}
