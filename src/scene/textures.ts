// Loaded PBR textures (ambientCG paper + cardboard) and small procedural
// canvas textures drawn at boot (no network needed for those).
import * as THREE from 'three';

export interface PbrSet { color: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture }
export interface TextureBank {
  paper: PbrSet;
  cardboard: PbrSet;
  droneFace: THREE.CanvasTexture;
  gliderStripes: THREE.CanvasTexture;
  carpet: THREE.CanvasTexture;
  ceiling: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  cuttingMat: THREE.CanvasTexture;
  windowBlinds: THREE.CanvasTexture;
  warning: THREE.CanvasTexture;
  corkboard: THREE.CanvasTexture;
  whiteboard: THREE.CanvasTexture;
  softDot: THREE.CanvasTexture;
  flute: THREE.CanvasTexture;
  clock: THREE.CanvasTexture;
  drawers: THREE.CanvasTexture;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, seed = 1) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const v = r() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

function finish(c: HTMLCanvasElement, srgb = true, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function makeDroneFace(): THREE.CanvasTexture {
  // 2:1 atlas. Left half: plain folded sticky-note yellow. Right half: smiling face.
  const [c, g] = canvas(512, 256);
  for (const ox of [0, 256]) {
    g.fillStyle = '#f6e27a';
    g.fillRect(ox, 0, 256, 256);
    // origami creases
    g.strokeStyle = 'rgba(150,120,40,0.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(ox + 128, 0); g.lineTo(ox + 128, 256);
    g.moveTo(ox, 128); g.lineTo(ox + 256, 128);
    g.moveTo(ox, 0); g.lineTo(ox + 256, 256);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath(); g.moveTo(ox, 0); g.lineTo(ox + 128, 128); g.lineTo(ox + 256, 0); g.fill();
    g.strokeStyle = 'rgba(120,90,30,0.5)';
    g.lineWidth = 6;
    g.strokeRect(ox + 3, 3, 250, 250);
  }
  speckle(g, 512, 256, 2500, 0.08, 7);
  const fx = 256;
  g.strokeStyle = '#2a1d15';
  g.lineCap = 'round';
  g.lineWidth = 11;
  g.beginPath(); g.arc(fx + 82, 112, 22, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  g.beginPath(); g.arc(fx + 174, 112, 22, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  g.beginPath(); g.arc(fx + 128, 150, 32, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  g.fillStyle = 'rgba(240,120,120,0.55)';
  g.beginPath(); g.ellipse(fx + 62, 158, 20, 12, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(fx + 194, 158, 20, 12, 0, 0, Math.PI * 2); g.fill();
  return finish(c);
}

function makeStripes(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#f2c93a';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff2a3';
  for (let i = -256; i < 512; i += 64) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 22, 0); g.lineTo(i + 22 + 256, 256); g.lineTo(i + 256, 256);
    g.fill();
  }
  speckle(g, 256, 256, 1500, 0.1, 3);
  return finish(c, true, true);
}

function makeCarpet(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#34415a';
  g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 16000, 0.16, 11);
  g.strokeStyle = 'rgba(15,20,32,0.18)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 256, 256);
  return finish(c, true, true);
}

function makeCeiling(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#efe9de';
  g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 5000, 0.12, 5);
  g.strokeStyle = '#fff9ed';
  g.lineWidth = 3;
  g.strokeRect(4, 4, 248, 248);
  g.strokeStyle = '#a49c91';
  g.lineWidth = 6;
  g.strokeRect(0, 0, 256, 256);
  return finish(c, true, true);
}

function makeWood(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const r = rng(21);
  g.fillStyle = '#b07a46';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 560; i++) {
    const y = r() * 512;
    g.strokeStyle = `rgba(${90 + r() * 40},${50 + r() * 25},${20 + r() * 15},${0.055 + r() * 0.14})`;
    g.lineWidth = 0.45 + r() * 1.1;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 6 * r());
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    g.strokeStyle = 'rgba(60,30,10,0.35)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, i * 102.4); g.lineTo(512, i * 102.4);
    g.stroke();
  }
  return finish(c, true, true);
}

function makeCuttingMat(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 768);
  g.fillStyle = '#946c50';
  g.fillRect(0, 0, 1024, 768);
  speckle(g, 1024, 768, 9000, 0.1, 9);
  g.strokeStyle = 'rgba(255,248,230,0.35)';
  g.lineWidth = 1.2;
  for (let x = 32; x < 1024; x += 32) { g.beginPath(); g.moveTo(x, 28); g.lineTo(x, 740); g.stroke(); }
  for (let y = 28; y < 760; y += 32) { g.beginPath(); g.moveTo(32, y); g.lineTo(992, y); g.stroke(); }
  g.strokeStyle = 'rgba(255,248,230,0.75)';
  g.lineWidth = 2.5;
  for (let x = 32; x < 1024; x += 160) { g.beginPath(); g.moveTo(x, 28); g.lineTo(x, 740); g.stroke(); }
  for (let y = 28; y < 760; y += 160) { g.beginPath(); g.moveTo(32, y); g.lineTo(992, y); g.stroke(); }
  g.beginPath(); g.moveTo(32, 740); g.lineTo(740, 28); g.stroke();
  g.fillStyle = 'rgba(255,248,230,0.8)';
  g.font = 'bold 15px Arial';
  for (let i = 0; i < 30; i++) g.fillText(String(i + 1), 36 + i * 32, 22);
  return finish(c);
}

function makeBlinds(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#fff6dc');
  grd.addColorStop(1, '#f3dec4');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 256);
  // Distant silhouettes behind thin linen blinds.
  for (let i = 0; i < 6; i++) {
    const y = 154 + Math.sin(i * 14) * 35;
    g.fillStyle = 'rgba(95,105,138,0.17)';
    g.fillRect(i * 22, y, 21, 256 - y);
    g.fillStyle = 'rgba(255,249,235,0.4)';
    for (let row = y + 5; row < 256; row += 11) {
      for (let col = 3; col < 19; col += 6) g.fillRect(i * 22 + col, row, 3, 6);
    }
  }
  for (let y = 0; y < 150; y += 12) {
    g.fillStyle = 'rgba(190,160,110,0.55)';
    g.fillRect(0, y, 128, 4);
  }
  return finish(c, true, true);
}

function makeWarning(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#f2c230';
  g.strokeStyle = '#2b1d10';
  g.lineWidth = 8;
  g.lineJoin = 'round';
  g.beginPath(); g.moveTo(64, 10); g.lineTo(120, 112); g.lineTo(8, 112); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#c62a1f';
  g.fillRect(57, 40, 14, 40);
  g.fillRect(57, 88, 14, 14);
  return finish(c);
}

function makeCork(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#c49a64';
  g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 9000, 0.25, 13);
  const colors = ['#fff27a', '#ff9fb6', '#9fd8ff', '#b8f29a', '#fffaf0'];
  const r = rng(4);
  for (let i = 0; i < 12; i++) {
    g.save();
    g.translate(20 + r() * 200, 20 + r() * 200);
    g.rotate((r() - 0.5) * 0.5);
    g.fillStyle = colors[i % colors.length];
    g.fillRect(0, 0, 34 + r() * 20, 34 + r() * 20);
    g.fillStyle = 'rgba(60,60,80,0.5)';
    for (let l = 0; l < 3; l++) g.fillRect(5, 8 + l * 8, 22, 2);
    g.restore();
  }
  g.strokeStyle = '#7a5532';
  g.lineWidth = 14;
  g.strokeRect(0, 0, 256, 256);
  return finish(c);
}

function makeWhiteboard(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 256);
  g.fillStyle = '#f8f8f4';
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#2f6fc0';
  g.lineWidth = 5;
  g.beginPath(); g.moveTo(40, 200); g.lineTo(120, 150); g.lineTo(200, 170); g.lineTo(300, 80); g.lineTo(380, 60); g.stroke();
  g.strokeStyle = '#d23b2f';
  g.beginPath(); g.moveTo(360, 50); g.lineTo(380, 60); g.lineTo(366, 80); g.stroke();
  g.fillStyle = '#333';
  g.font = 'bold 30px Arial';
  g.fillText('Q4 PAPER TARGETS', 40, 50);
  g.font = '22px Arial';
  g.fillText('• fold faster', 300, 160);
  g.fillText('• no coffee near fans', 300, 195);
  g.strokeStyle = '#8b8b8b';
  g.lineWidth = 12;
  g.strokeRect(0, 0, 512, 256);
  return finish(c);
}

/** Corrugated cardboard edge: the wavy flute between two liners. u runs along the edge. */
function makeFlute(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 64);
  g.fillStyle = '#b98a52';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#6e4a24';
  g.fillRect(0, 12, 256, 40); // dark gaps between the flutes
  g.strokeStyle = '#c99a5e';
  g.lineWidth = 7;
  g.beginPath();
  for (let x = 0; x <= 256; x += 2) {
    const y = 32 + Math.sin((x / 256) * Math.PI * 2 * 8) * 15;
    if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  g.fillStyle = '#d3a76c';
  g.fillRect(0, 0, 256, 10);
  g.fillRect(0, 54, 256, 10);
  speckle(g, 256, 64, 900, 0.12, 31);
  return finish(c, true, true);
}

function makeClock(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#2b2b2b';
  g.beginPath(); g.arc(64, 64, 63, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fbfaf5';
  g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2b2b2b';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.lineWidth = i % 3 === 0 ? 5 : 3;
    g.beginPath(); g.moveTo(64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44); g.lineTo(64 + Math.sin(a) * 52, 64 - Math.cos(a) * 52); g.stroke();
  }
  g.lineCap = 'round';
  g.lineWidth = 6; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 24, 64 - 14); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 - 8, 64 - 40); g.stroke();
  g.strokeStyle = '#c62a1f'; g.lineWidth = 2; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 30, 64 + 30); g.stroke();
  return finish(c);
}

/** Grey steel drawer pedestal front: two drawers with handles. */
function makeDrawers(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 128);
  g.fillStyle = '#b9bcbd';
  g.fillRect(0, 0, 64, 128);
  g.strokeStyle = '#7d8183';
  g.lineWidth = 3;
  g.strokeRect(4, 4, 56, 38);
  g.strokeRect(4, 46, 56, 78);
  g.fillStyle = '#6a6e70';
  g.fillRect(22, 18, 20, 5);
  g.fillRect(22, 60, 20, 5);
  speckle(g, 64, 128, 300, 0.08, 41);
  return finish(c);
}

function makeSoftDot(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return finish(c, false);
}

async function loadSet(loader: THREE.TextureLoader, base: string): Promise<PbrSet> {
  const [color, normal, rough] = await Promise.all([
    loader.loadAsync(`${base}_color.jpg`),
    loader.loadAsync(`${base}_normal.jpg`),
    loader.loadAsync(`${base}_roughness.jpg`),
  ]);
  color.colorSpace = THREE.SRGBColorSpace;
  for (const t of [color, normal, rough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  return { color, normal, rough };
}

export async function loadTextures(onProgress: (f: number) => void): Promise<TextureBank> {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const tick = <T>(p: Promise<T>) => p.then((v) => { done++; onProgress(done / 2); return v; });
  const [paper, cardboard] = await Promise.all([
    tick(loadSet(loader, 'assets/textures/paper')),
    tick(loadSet(loader, 'assets/textures/cardboard')),
  ]);
  return {
    paper,
    cardboard,
    droneFace: makeDroneFace(),
    gliderStripes: makeStripes(),
    carpet: makeCarpet(),
    ceiling: makeCeiling(),
    wood: makeWood(),
    cuttingMat: makeCuttingMat(),
    windowBlinds: makeBlinds(),
    warning: makeWarning(),
    corkboard: makeCork(),
    whiteboard: makeWhiteboard(),
    softDot: makeSoftDot(),
    flute: makeFlute(),
    clock: makeClock(),
    drawers: makeDrawers(),
  };
}
