// Shared materials. One place to tune the papercraft look in a polish pass.
import { sheetPrint } from './prints';
import * as THREE from 'three';
import type { TextureBank } from './textures';

export interface MaterialBank {
  paperWhite: THREE.MeshStandardMaterial;
  paperRed: THREE.MeshStandardMaterial;
  paperStripes: THREE.MeshStandardMaterial;
  paperCharcoal: THREE.MeshStandardMaterial;
  paperCream: THREE.MeshStandardMaterial;
  paperVertex: THREE.MeshStandardMaterial; // vertex-coloured paper bits (fins, tails)
  droneBody: THREE.MeshStandardMaterial;
  cardboard: THREE.MeshStandardMaterial;
  cardboardDark: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  fanCream: THREE.MeshStandardMaterial;
  fanBlue: THREE.MeshStandardMaterial;
  coffee: THREE.MeshStandardMaterial;
  carpet: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  lightPanel: THREE.MeshBasicMaterial;
  windowGlow: THREE.MeshBasicMaterial; // hangar window
  windowFrame: THREE.MeshStandardMaterial;
  glass: THREE.MeshBasicMaterial;
  sticky: THREE.MeshStandardMaterial; // instance-coloured sticky notes
  stackPaper: THREE.MeshStandardMaterial;
  cork: THREE.MeshStandardMaterial;
  whiteboard: THREE.MeshStandardMaterial;
  crease: THREE.LineBasicMaterial;
  wood: THREE.MeshStandardMaterial;
  vertexMatte: THREE.MeshStandardMaterial;
  cardEdge: THREE.MeshStandardMaterial; // corrugated flute strips on cardboard edges
  clutter: THREE.MeshStandardMaterial; // instance-coloured desk clutter
  pedestal: THREE.MeshStandardMaterial;
  clock: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
}

export function paperMaterial(t: TextureBank, color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    map: t.paper.color,
    vertexColors: true,
    normalMap: t.paper.normal,
    normalScale: new THREE.Vector2(0.61, 0.61),
    roughnessMap: t.paper.rough,
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide,
    ...opts,
  });
}

/** Player planes get their own physical material so the wet sheen (clearcoat) can animate. */
export function playerPaperMaterial(t: TextureBank, color: number, dart: boolean): THREE.MeshPhysicalMaterial {
  const paper = new THREE.MeshPhysicalMaterial({
    color,
    map: t.paper.color,
    vertexColors: true,
    normalMap: t.paper.normal,
    normalScale: new THREE.Vector2(0.61, 0.61),
    roughnessMap: t.paper.rough,
    roughness: 0.9,
    metalness: 0,
    clearcoat: 0.01, // >0 so the clearcoat shader variant is compiled up front
    clearcoatRoughness: 0.2,
    side: THREE.DoubleSide,
  });
  // The clear coat already follows the wet timer. Use it to reveal irregular
  // soaked edges and small beads in the paper's own texture coordinates.
  if (dart) paper.defines = { ...paper.defines, DART_FOLD: 1 };
  const ink = { value: sheetPrint('plain') };
  paper.userData.ink = ink;
  const flex = { value: new THREE.Vector2() };
  paper.userData.flex = flex;
  paper.onBeforeCompile = shader => {
    shader.uniforms.sheetInk = ink;
    shader.uniforms.wingFlex = flex;
    shader.vertexShader = 'uniform vec2 wingFlex; attribute float wear; varying float vWear;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvWear = wear; transformed.y += position.x * position.x * (wingFlex.x + position.x * wingFlex.y);');
    shader.fragmentShader = 'uniform sampler2D sheetInk; varying float vWear;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec4 printInk = texture2D(sheetInk, (vMapUv-0.5)/2.2+0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, printInk.rgb * texture2D(map, vMapUv).rgb
        * (1.0 - 0.36 * max(0.0, clearcoat - 0.01)), printInk.a);
      // Fine fibres and a narrow glint on the wet side of each bead.
      float grain = fract(sin(dot(floor(vMapUv * 610.0), vec2(17.17, 41.3))) * 7943.2);
      if (vWear > 0.0) {
        float torn = vWear + (grain - 0.5) * 0.13;
        if (torn > 0.91) discard;
        diffuseColor.rgb *= 1.0 - 0.55 * smoothstep(0.04, 0.58, torn);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98,0.89,0.72), smoothstep(0.59,0.79,torn));
      }
      // Fade the fine grain before it starts to flicker at distance.
      float closeUp = 1.0 - smoothstep(0.003, 0.018, length(fwidth(vMapUv)));
      float fibre = texture2D(map, vMapUv * vec2(1.8, 4.3)).r;
      diffuseColor.rgb *= 1.0 + closeUp * (0.16 * (grain - 0.5) + 0.24 * (fibre - 0.85));
      float valley = abs(vMapUv.x - 0.5);
      diffuseColor.rgb *= 0.43 + 0.57 * smoothstep(0.0, 0.05, valley);
      #ifdef DART_FOLD
        vec2 wing = (vMapUv - 0.5) / 1.1;
        float lip = abs(wing.x) - (0.24 + 0.015 * (wing.y + 0.555) / 0.745);
        float edge = smoothstep(-0.003, 0.002, lip) * (1.0 - smoothstep(0.002, 0.028, lip));
        // Contact shadow under each flap, light along its folded rim.
        float flap = 1.0 - smoothstep(0.17, 0.19, wing.y);
        float ridge = 1.0 - smoothstep(0.001, 0.009, abs(lip + 0.006));
        diffuseColor.rgb *= 1.0 + (ridge * 0.22 - edge * 0.72) * flap;
        float diagonal = abs(wing.x) - (0.78 - wing.y) * 0.432;
        diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(-0.004, 0.002, diagonal)
          * (1.0 - smoothstep(0.002, 0.026, diagonal)) * (1.0 - flap);
      #endif
      if (clearcoat > 0.011) {
        vec2 sheet = vMapUv * 8.0;
        float noiseValue = sin(sheet.x + sin(sheet.y * 2.7)) + cos(sheet.y * 1.5 - sheet.x * 0.65);
        float boundary = noiseValue + 0.15 * sin(sheet.y * 8.0 + sheet.x * 5.0) + grain * 0.055;
        float stain = smoothstep(0.32, 0.46, boundary);
        float tide = stain * (1.0 - smoothstep(0.46, 0.61, boundary));
        vec2 cell = floor(sheet * 1.8);
        float seed = fract(sin(dot(cell, vec2(27.13, 51.74))) * 2481.2);
        vec2 drop = fract(sheet * 1.8) - vec2(0.25 + seed * 0.5, 0.55);
        float radius = length(drop * vec2(1.0, 0.83));
        float bead = (1.0 - smoothstep(0.15, 0.18, radius)) * step(0.68, seed);
        float wetness = clearcoat - 0.01;
        diffuseColor.rgb *= 1.0 - wetness * (vec3(0.32,0.42,0.53) * stain + 0.24 * tide);
        float rim = smoothstep(0.095, 0.145, radius);
        float glint = 1.0 - smoothstep(0.017, 0.064, length(drop - vec2(0.05, 0.085)));
        diffuseColor.rgb *= 1.0 - wetness * bead * (0.14 + 0.48 * rim);
        diffuseColor.rgb += wetness * bead * (glint + 0.34 * rim * step(drop.y, -0.06));
      }
    `);
  };
  return paper;
}

// Printed wing bands help identify each rival even when banking away.
function rivalPaper(t: TextureBank, glider: boolean) {
  const material = glider ? paperMaterial(t, 0xffffff, { map: t.gliderStripes })
    : paperMaterial(t, 0xe8372b);
  if (glider) material.defines = { ...material.defines, RIVAL_GLIDER: 1 };
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 fold = (vMapUv - 0.5) / 1.1;
      float span = abs(fold.x);
      #ifdef RIVAL_GLIDER
        float band = span + 0.24 * fold.y - 0.46;
        vec3 ink = vec3(0.105, 0.053, 0.029);
      #else
        float band = span + 0.26 * fold.y - 0.236;
        vec3 ink = vec3(1.0, 0.91, 0.71);
      #endif
      float feather = max(0.002, fwidth(band) * 0.55);
      float lines = min(abs(band) - 0.027, abs(band - 0.064) - 0.011);
      diffuseColor.rgb = mix(diffuseColor.rgb, ink, 1.0 - smoothstep(-feather,feather,lines));
      diffuseColor.rgb *= 0.62 + 0.38 * smoothstep(0.0,0.047,span);
    `);
  };
  return material;
}

export function makeMaterials(t: TextureBank): MaterialBank {
  const cardboard = new THREE.MeshStandardMaterial({
    color: 0xead8c0,
    map: t.cardboard.color,
    normalMap: t.cardboard.normal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: t.cardboard.rough,
    roughness: 0.9,
    metalness: 0,
  });
  // The scanned cardboard is quite orange; pull it toward the pale tan kraft of
  // office boxes while keeping the texture's detail.
  cardboard.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      float kraftL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      diffuseColor.rgb = mix(diffuseColor.rgb, kraftL * vec3(1.18, 0.98, 0.74), 0.62);
      float ridges = vMapUv.x * 52.0;
      diffuseColor.rgb *= 1.0 + 0.048 * sin(ridges) * (1.0 - smoothstep(1.0, 3.0, fwidth(ridges)));`,
    );
  };
  cardboard.customProgramCacheKey = () => 'kraft';
  return {
    paperWhite: paperMaterial(t, 0xfbf8f0),
    paperRed: rivalPaper(t, false),
    paperStripes: rivalPaper(t, true),
    paperCharcoal: paperMaterial(t, 0x4a4d57),
    paperCream: paperMaterial(t, 0xeadfc6),
    paperVertex: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, map: t.paper.color }),
    droneBody: new THREE.MeshStandardMaterial({ map: t.droneFace, roughness: 0.88, normalMap: t.paper.normal, normalScale: new THREE.Vector2(0.25, 0.25) }),
    cardboard,
    cardboardDark: cardboard.clone(),
    metal: new THREE.MeshStandardMaterial({ color: 0xc8cdd2, metalness: 0.85, roughness: 0.3 }),
    fanCream: new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.6 }),
    fanBlue: new THREE.MeshStandardMaterial({ color: 0x9cc3df, roughness: 0.55, side: THREE.DoubleSide }),
    coffee: new THREE.MeshStandardMaterial({ color: 0x612806, roughness: 0.06, metalness: 0.0 }),
    carpet: new THREE.MeshStandardMaterial({ map: t.carpet, roughness: 0.97 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xe4dac8, map: t.paper.color, roughness: 0.95 }),
    ceiling: new THREE.MeshStandardMaterial({ map: t.ceiling, roughness: 0.95, emissive: 0xb8ad9c, emissiveMap: t.ceiling, emissiveIntensity: 0.5 }),
    lightPanel: new THREE.MeshBasicMaterial({ color: 0xfffbf0, vertexColors: true, toneMapped: false }),
    windowGlow: new THREE.MeshBasicMaterial({ map: t.windowBlinds, color: 0xffffff }),
    windowFrame: new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.7 }),
    glass: new THREE.MeshBasicMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    sticky: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x161511 }),
    stackPaper: new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 0.92, map: t.paper.color }),
    cork: new THREE.MeshStandardMaterial({ map: t.corkboard, roughness: 0.95 }),
    whiteboard: new THREE.MeshStandardMaterial({ map: t.whiteboard, roughness: 0.35 }),
    crease: new THREE.LineBasicMaterial({ color: 0x685749, transparent: true, opacity: 0.55 }),
    wood: new THREE.MeshStandardMaterial({ map: t.wood, roughness: 0.75 }),
    vertexMatte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
    cardEdge: new THREE.MeshStandardMaterial({ map: t.flute, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    clutter: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }),
    pedestal: new THREE.MeshStandardMaterial({ map: t.drawers, roughness: 0.55, metalness: 0.15 }),
    clock: new THREE.MeshStandardMaterial({ map: t.clock, roughness: 0.4 }),
    contactShadow: new THREE.MeshBasicMaterial({ color: 0x000000, map: t.softDot, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}
