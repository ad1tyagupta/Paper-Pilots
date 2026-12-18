// Pooled effects: one Points draw for every particle (paper scraps, coffee,
// steam, drips, sparkles) and one instanced draw for all wind-tunnel air streaks.
import * as THREE from 'three';
import type { WindTunnel } from './office';

export type Burst = 'gold' | 'slip' | 'trail' | 'flame' | 'ember' | 'exhaust' | 'paper' | 'coffee' | 'steam' | 'drip' | 'dry' | 'confetti' | 'spark' | 'smoke' | 'bubble' | 'tape';

const MAX = 2400;

interface Preset { colors: number[]; size: [number, number]; life: [number, number]; speed: [number, number]; gravity: number; drag: number; grow: number; alpha: number }
const PRESETS: Record<Burst, Preset> = {
  gold: { colors: [0xfff6b0, 0xffbf2f, 0xfffcec], size: [0.065, 0.13], life: [0.32, 0.58], speed: [0.12, 0.62], gravity: -0.32, drag: 1, grow: -0.75, alpha: 0.95 },
  slip: { colors: [0xfff9df, 0xffffff], size: [0.078, 0.13], life: [0.09, 0.19], speed: [0.05, 0.25], gravity: 0.2, drag: 1, grow: -0.7, alpha: 0.5 },
  flame: { colors: [0xff691a, 0xffb12b, 0xffed98], size: [1.25, 2.5], life: [0.18, 0.45], speed: [1, 6], gravity: 3, drag: 3, grow: 0.65, alpha: 1 },
  ember: { colors: [0xff8730, 0xffde75], size: [0.18, 0.33], life: [0.32, 0.75], speed: [6, 16], gravity: -8, drag: 2, grow: -0.65, alpha: 1 },
  trail: { colors: [0xe5d9c9, 0xfff7e7, 0xd3c9bd], size: [0.48, 0.85], life: [0.38, 0.66], speed: [0.2, 0.65], gravity: 0.65, drag: 1.1, grow: 1.3, alpha: 0.69 },
  exhaust: { colors: [0xff9c30, 0xffe1a2], size: [0.58, 0.91], life: [0.07, 0.16], speed: [0.1, 0.6], gravity: 0, drag: 1, grow: -0.65, alpha: 1 },
  paper: { colors: [0xfbf8f0, 0xece3cf, 0xd9cdb5], size: [0.24, 0.52], life: [0.7, 1.4], speed: [3, 9], gravity: -5, drag: 1.6, grow: 0, alpha: 1 },
  coffee: { colors: [0x4a240f, 0x6b3517, 0x2e170a], size: [0.14, 0.3], life: [0.6, 1.1], speed: [4, 9], gravity: -16, drag: 0.6, grow: 0, alpha: 1 },
  steam: { colors: [0xffffff, 0xf3ece0], size: [0.6, 1.1], life: [1.0, 1.8], speed: [0.6, 1.8], gravity: 2.2, drag: 1.2, grow: 1.4, alpha: 0.45 },
  drip: { colors: [0xc9deea, 0xe2eef2, 0x966542], size: [0.09, 0.16], life: [0.5, 0.9], speed: [0.2, 1], gravity: -14, drag: 0.4, grow: 0, alpha: 0.9 },
  dry: { colors: [0xffffff, 0xfff1a8, 0xd6f0ff], size: [0.16, 0.32], life: [0.4, 0.9], speed: [4, 10], gravity: 0, drag: 2.5, grow: 0, alpha: 1 },
  confetti: { colors: [0xfff27a, 0xff9fb6, 0x9fd8ff, 0xb8f29a, 0xffffff], size: [0.18, 0.3], life: [1.0, 1.8], speed: [4, 12], gravity: -6, drag: 1.4, grow: 0, alpha: 1 },
  spark: { colors: [0xfff3c4, 0xffd36b, 0xffffff], size: [0.18, 0.34], life: [0.15, 0.35], speed: [3, 8], gravity: 0, drag: 3, grow: 0, alpha: 1 },
  smoke: { colors: [0x8d7b66, 0x6f604f, 0xb8a58a], size: [0.7, 1.2], life: [0.8, 1.5], speed: [1, 3], gravity: 1.2, drag: 1.5, grow: 1.6, alpha: 0.6 },
  bubble: { colors: [0x5a2e14, 0x7a4a2a], size: [0.1, 0.2], life: [0.25, 0.5], speed: [0.5, 2], gravity: 2, drag: 1, grow: 0, alpha: 0.9 },
  tape: { colors: [0xf1e2b0, 0xe6d396], size: [0.2, 0.32], life: [0.5, 0.9], speed: [2, 5], gravity: -2, drag: 2, grow: 0, alpha: 1 },
};

// Wind: thin, soft streaks that slide down each fan / vent air stream. All the
// motion happens in the vertex shader, so the CPU writes nothing per frame.
const STREAKS_PER_TUNNEL = 12;
const windVert = /* glsl */ `
attribute vec3 aOrigin;
attribute vec3 aDir;
attribute vec3 aOffset;
attribute vec4 aParams; // tunnel length, streak length, phase, speed
uniform float time;
varying vec2 vUv;
varying float vFade;
void main() {
  float ph = fract(time * aParams.w + aParams.z);
  float along = ph * aParams.x;
  // streaks spread out a little as the air travels
  float twist = ph * 4.0 + position.y * 0.45;
  vec3 spiral = aOffset * cos(twist) + cross(aDir, aOffset) * sin(twist);
  vec3 centre = aOrigin + aDir * along + spiral * (0.6 + 0.5 * ph);
  vec3 p = centre + aDir * (position.y - 0.5) * aParams.y;
  vec3 toCam = normalize(cameraPosition - centre);
  vec3 side = normalize(cross(aDir, toCam) + vec3(1e-5));
  p += side * position.x * 0.16;
  vUv = vec2(position.x * 2.0, position.y);
  vFade = sin(ph * 3.14159);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFade *= smoothstep(1.0, 4.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const windFrag = /* glsl */ `
uniform vec3 color;
uniform float opacity;
varying vec2 vUv;
varying float vFade;
void main() {
  float across = pow(1.0 - vUv.x * vUv.x, 1.5);
  float tail = smoothstep(0.0, 0.7, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
  gl_FragColor = vec4(color, opacity * across * tail * vFade);
  #include <colorspace_fragment>
}`;

const vert = /* glsl */ `
attribute float shape;
attribute float size;
attribute float alpha;
attribute vec3 color;
varying vec3 vColor;
varying float vAlpha;
varying float vShape;
uniform float scale;
void main() {
  vShape = shape;
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = -mv.z;
  vAlpha = alpha * smoothstep(0.6, 3.0, dist);
  gl_PointSize = min(size * scale / max(0.1, dist), 90.0);
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vShape;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = vAlpha;
  vec3 tint = vColor;
  if (vShape == 1.0) {
    // Torn flakes tumble as their opacity falls.
    float angle = vAlpha * 5.0 + vColor.b * 21.0;
    vec2 q = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * c;
    if (abs(q.x) > 0.38 || abs(q.y) > 0.24 + q.x * 0.14) discard;
    tint *= q.x + q.y > 0.0 ? 1.0 : 0.64;
  } else if (vShape == 4.0) {
    float core = 1.0 - smoothstep(0.04, 0.33, d);
    tint += vec3(0.8, 0.28, 0.08) * core;
    tint = mix(tint * vec3(1.0, 0.55, 0.28), vec3(1.0, 0.95, 0.74), core * vAlpha);
    tint += vec3(1.0,0.72,0.4) * core * core;
    a *= 1.0 - smoothstep(0.11, 0.5, d);
  } else if (vShape == 5.0) {
    // Overlapping wisps within one particle, no extra smoke sprites.
    float cloud = min(d, min(length(c + vec2(0.16,0.07)), length(c - vec2(0.12,0.14))) + 0.09);
    tint *= 1.0 - c.y * 0.75;
    a *= 1.0 - smoothstep(0.06, 0.39, cloud);
  } else if (vShape == 2.0) {
    c.x *= 1.28 - c.y * 0.7;
    if (length(c) > 0.46) discard;
    tint += 0.85 * (1.0 - smoothstep(0.025, 0.14, length(c + vec2(0.13, 0.18))));
    tint *= 1.0 - smoothstep(0.36, 0.48, length(c)) * 0.6;
  } else {
    if (d > 0.5) discard;
    a *= 1.0 - smoothstep(0.04, 0.5, d);
    if (vShape == 3.0) tint *= 2.8;
  }
  gl_FragColor = vec4(tint, a);
  #include <colorspace_fragment>
}`;

// Drifting scraps live in a 44 x 44 box that wraps around the camera, so a fixed
// handful always surrounds the player; height is absolute so they stay in the room.
const debrisVert = /* glsl */ `
uniform float time;
attribute vec4 aSeed;
attribute vec3 aColor;
varying vec3 vColor;
varying float vFade;
mat3 rotAxis(vec3 a, float r) {
  float c = cos(r), s = sin(r), t = 1.0 - c;
  return mat3(t*a.x*a.x + c, t*a.x*a.y + s*a.z, t*a.x*a.z - s*a.y,
              t*a.x*a.y - s*a.z, t*a.y*a.y + c, t*a.y*a.z + s*a.x,
              t*a.x*a.z + s*a.y, t*a.y*a.z - s*a.x, t*a.z*a.z + c);
}
void main() {
  const float BOX = 44.0;
  vec3 drift = vec3(sin(time * 0.21 + aSeed.w * 9.0) * 1.5 + time * 0.35, 0.0, cos(time * 0.17 + aSeed.x * 7.0) * 1.5 + time * 0.2);
  vec2 hz = aSeed.xz * BOX + drift.xz;
  hz = cameraPosition.xz + (fract((hz - cameraPosition.xz) / BOX) - 0.5) * BOX;
  float y = 1.2 + mod(aSeed.y * 14.0 - time * (0.25 + aSeed.w * 0.35), 14.0);
  vec3 centre = vec3(hz.x, y + sin(time * 1.3 + aSeed.x * 20.0) * 0.3, hz.y);
  vec3 axis = normalize(vec3(aSeed.y - 0.5, 0.6, aSeed.z - 0.5));
  mat3 R = rotAxis(axis, time * (1.0 + aSeed.w * 2.0) + aSeed.x * 6.28);
  float d = distance(centre, cameraPosition);
  // far scraps shrink away (no dither shimmer); only near ones dissolve
  float sz = (aSeed.w < 0.35 ? 0.3 : 0.42) * (1.0 - smoothstep(15.0, 21.0, d));
  vec3 p = centre + R * vec3(position.x * sz, position.y * sz * (aSeed.w > 0.8 ? 1.3 : 1.0), 0.0);
  vFade = smoothstep(1.2, 3.0, d);
  vec3 n = R * vec3(0.0, 0.0, 1.0);
  vColor = aColor * (0.72 + 0.28 * abs(n.y));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const debrisFrag = /* glsl */ `
varying vec3 vColor;
varying float vFade;
void main() {
  if (vFade < 0.02) discard;
  if (vFade < 0.99) {
  // screen-door fade keeps it opaque (no sorting) while scraps near the camera vanish
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  if (n > vFade) discard;
  }
  gl_FragColor = vec4(vColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Effects {
  points: THREE.Points;
  wind: THREE.Mesh;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private shape = new Float32Array(MAX);
  private siz = new Float32Array(MAX);
  private alp = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private baseSize = new Float32Array(MAX);
  private baseAlpha = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private count = 0;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private windMat: THREE.ShaderMaterial;
  private windGeo: THREE.InstancedBufferGeometry;
  private tmpC = new THREE.Color();
  /** Loose paper scraps and sticky notes drifting through the air around the camera. */
  debris: THREE.Mesh;
  private debrisMat: THREE.ShaderMaterial;

  constructor() {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('shape', new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alp, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { scale: { value: 600 } },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.windGeo = new THREE.InstancedBufferGeometry();
    this.windGeo.index = quad.index;
    this.windGeo.setAttribute('position', quad.attributes.position);
    this.windGeo.instanceCount = 0;
    this.windMat = new THREE.ShaderMaterial({
      vertexShader: windVert,
      fragmentShader: windFrag,
      uniforms: { time: { value: 0 }, color: { value: new THREE.Color(0xe8f6ff) }, opacity: { value: 0.5 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.wind = new THREE.Mesh(this.windGeo, this.windMat);
    this.wind.frustumCulled = false;
    this.wind.renderOrder = 4;

    const N = 136;
    const dGeo = new THREE.InstancedBufferGeometry();
    const dq = new THREE.PlaneGeometry(1, 1);
    dGeo.index = dq.index;
    dGeo.setAttribute('position', dq.attributes.position);
    const seed = new Float32Array(N * 4), dcol = new Float32Array(N * 3);
    const PAL = [0xfff27a, 0xff9fb6, 0x9fd8ff, 0xb8f29a, 0xffc36b, 0xf6f3ea, 0xf6f3ea, 0xf6f3ea];
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      seed.set([rnd(), rnd(), rnd(), rnd()], i * 4);
      this.tmpC.setHex(PAL[Math.floor(rnd() * PAL.length)]);
      dcol.set([this.tmpC.r, this.tmpC.g, this.tmpC.b], i * 3);
    }
    dGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    dGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(dcol, 3));
    dGeo.instanceCount = N;
    this.debrisMat = new THREE.ShaderMaterial({
      vertexShader: debrisVert,
      fragmentShader: debrisFrag,
      uniforms: { time: { value: 0 } },
      side: THREE.DoubleSide,
    });
    this.debris = new THREE.Mesh(dGeo, this.debrisMat);
    this.debris.frustumCulled = false;
  }

  setViewportHeight(h: number, fovDeg: number) {
    this.mat.uniforms.scale.value = h / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  setTunnels(tunnels: WindTunnel[]) {
    const n = tunnels.length * STREAKS_PER_TUNNEL;
    const origin = new Float32Array(n * 3), dir = new Float32Array(n * 3), off = new Float32Array(n * 3), params = new Float32Array(n * 4);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3(1, 0, 0);
    let k = 0;
    tunnels.forEach((t, ti) => {
      a.crossVectors(t.dir, Math.abs(t.dir.y) > 0.9 ? x : up).normalize();
      b.crossVectors(t.dir, a).normalize();
      for (let i = 0; i < STREAKS_PER_TUNNEL; i++, k++) {
        const ang = (i / STREAKS_PER_TUNNEL) * Math.PI * 2 + ti;
        const r = t.radius * (0.15 + 0.6 * ((i * 0.618) % 1));
        origin.set([t.origin.x, t.origin.y, t.origin.z], k * 3);
        dir.set([t.dir.x, t.dir.y, t.dir.z], k * 3);
        off.set([(a.x * Math.cos(ang) + b.x * Math.sin(ang)) * r, (a.y * Math.cos(ang) + b.y * Math.sin(ang)) * r, (a.z * Math.cos(ang) + b.z * Math.sin(ang)) * r], k * 3);
        const speed = (t.kind === 'fan' ? 0.85 : 0.55) * (0.85 + 0.3 * ((i * 0.37) % 1));
        params.set([t.length, t.kind === 'fan' ? 4.2 : 3.0, (i * 0.381 + ti * 0.17) % 1, speed], k * 4);
      }
    });
    this.windGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origin, 3));
    this.windGeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(dir, 3));
    this.windGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
    this.windGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
    this.windGeo.instanceCount = n;
  }

  clear() {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }

  explosion(at: THREE.Vector3, large = false) {
    this.emit('smoke', at, large ? 22 : 7);
    this.emit('flame', at, large ? 20 : 5);
    this.emit('ember', at, large ? 36 : 12);
  }

  emit(kind: Burst, at: THREE.Vector3, n: number, dir?: THREE.Vector3, spread = 1) {
    const p = PRESETS[kind];
    for (let k = 0; k < n; k++) {
      if (this.count >= MAX) return;
      const i = this.count++;
      const i3 = i * 3;
      this.pos[i3] = at.x + (Math.random() - 0.5) * 0.3;
      this.pos[i3 + 1] = at.y + (Math.random() - 0.5) * 0.3;
      this.pos[i3 + 2] = at.z + (Math.random() - 0.5) * 0.3;
      // random direction, biased along dir
      let x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1;
      const l = Math.hypot(x, y, z) || 1;
      x /= l; y /= l; z /= l;
      if (dir) { x = dir.x + x * spread; y = dir.y + y * spread; z = dir.z + z * spread; const l2 = Math.hypot(x, y, z) || 1; x /= l2; y /= l2; z /= l2; }
      const sp = p.speed[0] + Math.random() * (p.speed[1] - p.speed[0]);
      this.vel[i3] = x * sp; this.vel[i3 + 1] = y * sp; this.vel[i3 + 2] = z * sp;
      this.tmpC.setHex(p.colors[(Math.random() * p.colors.length) | 0]);
      this.col[i3] = this.tmpC.r; this.col[i3 + 1] = this.tmpC.g; this.col[i3 + 2] = this.tmpC.b;
      this.shape[i] = kind === 'paper' || kind === 'confetti' ? 1
        : kind === 'coffee' || kind === 'drip' ? 2 : kind === 'spark' || kind === 'ember' ? 3
        : kind === 'flame' || kind === 'exhaust' ? 4 : kind === 'smoke' || kind === 'trail' ? 5 : 0;
      this.baseSize[i] = p.size[0] + Math.random() * (p.size[1] - p.size[0]);
      this.siz[i] = this.baseSize[i];
      this.baseAlpha[i] = p.alpha;
      this.alp[i] = p.alpha;
      this.maxLife[i] = this.life[i] = p.life[0] + Math.random() * (p.life[1] - p.life[0]);
      this.grav[i] = p.gravity;
      this.drag[i] = p.drag;
      this.grow[i] = p.grow;
    }
  }

  private kill(i: number) {
    const last = --this.count;
    if (i === last) return;
    const a = i * 3, b = last * 3;
    for (let k = 0; k < 3; k++) { this.pos[a + k] = this.pos[b + k]; this.vel[a + k] = this.vel[b + k]; this.col[a + k] = this.col[b + k]; }
    this.shape[i] = this.shape[last];
    this.siz[i] = this.siz[last]; this.alp[i] = this.alp[last]; this.life[i] = this.life[last]; this.maxLife[i] = this.maxLife[last];
    this.baseSize[i] = this.baseSize[last]; this.baseAlpha[i] = this.baseAlpha[last]; this.grav[i] = this.grav[last]; this.drag[i] = this.drag[last]; this.grow[i] = this.grow[last];
  }

  update(dt: number, t: number) {
    for (let i = this.count - 1; i >= 0; i--) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); continue; }
      const i3 = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr + this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.05) { this.pos[i3 + 1] = 0.05; this.vel[i3 + 1] = 0; }
      const f = this.life[i] / this.maxLife[i];
      this.alp[i] = this.baseAlpha[i] * Math.min(1, f * 3);
      this.siz[i] = this.baseSize[i] * (1 + this.grow[i] * (1 - f));
    }
    this.geo.setDrawRange(0, this.count);
    if (this.count > 0) {
      for (const k of ['position', 'color', 'size', 'alpha', 'shape']) {
        const a = this.geo.attributes[k] as THREE.BufferAttribute;
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.count * a.itemSize);
        a.needsUpdate = true;
      }
    }

    this.windMat.uniforms.time.value = t;
    this.debrisMat.uniforms.time.value = t;
  }
}
