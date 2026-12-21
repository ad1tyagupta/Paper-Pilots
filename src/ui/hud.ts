// In-flight HUD: masking-tape labels, Fold Integrity, boost, boss bar, banners,
// crosshair, hit markers and off-screen enemy arrows.
import { PLAYER } from '../config';
import type { SceneKind } from '../flight/cinematics';
import * as THREE from 'three';
import { el, ICONS, setShown, setText } from './dom';

export interface HudState {
  score: number;
  charge: number;
  dodge: number;
  multiplier: number;
  combo: number;
  lastStand: boolean;
  wave: number;
  totalWaves: number;
  lives: number;
  integrity: number;
  maxIntegrity: number;
  boost: number;
  boostMax: number;
  enemyCount: number;
  wet: boolean;
  boosting: boolean;
  rapidFire: number;
  overdrive: number;
  homingReady: number;
}

const HEART = '<svg aria-hidden="true" viewBox="0 0 32 30"><path fill="#dc413c" stroke="#532923" stroke-width="2" d="M16 28 4 16C-5 5 8-4 16 6 24-4 37 5 28 16Z"/><path d="M6 10Q6 6 10 6" fill="none" stroke="#ffbfb0" stroke-width="2" stroke-linecap="round"/></svg>';
const PLANE = '<svg aria-hidden="true" viewBox="0 0 32 32"><g stroke="#34383a" stroke-width="1.6" stroke-linejoin="round"><path fill="#adb1b3" d="M2 13 30 2 20 30 13 20 8 24 9 17Z"/><path fill="#65696c" d="M9 17 30 2 13 20 8 24Z"/></g></svg>';

export class Hud {
  root: HTMLDivElement;
  private score: HTMLElement;
  private dodge = el('div', 'label dodge');
  private chain = el('div', 'label chain hidden');
  private stand = el('div', 'label stand hidden', 'LAST STAND · +35% FIRE RATE');
  private slate = el('div', 'slate');
  private title = el('span');
  private credit = el('small');
  private wave: HTMLElement;
  private lives: HTMLElement;
  private lock = el('div', 'boss-lock hidden');
  private integ: HTMLElement;
  private boost: HTMLElement;
  private enemies: HTMLElement;
  private powerups: HTMLElement;
  private bossWrap: HTMLElement;
  private bossBar: HTMLElement;
  private bossPods: HTMLElement;
  private wetBanner: HTMLElement;
  private center: HTMLElement;
  private centerMain: HTMLElement;
  private centerSub: HTMLElement;
  private toast: HTMLElement;
  private hit: HTMLElement;
  private vDmg: HTMLElement;
  private vWet: HTMLElement;
  private vBoost: HTMLElement;
  private hint: HTMLElement;
  private fps: HTMLElement;
  private arrows: HTMLElement[] = [];
  private centerTimer = 0;
  private toastTimer = 0;
  private hitTimer = 0;
  private dmgTimer = 0;
  private last = { integ: -1, boost: -1, boss: -1 };
  private v = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud hidden');
    this.root.append(el('div', 'film'));
    const tl = el('div', 'tl');
    this.score = el('div', 'label big', 'SCORE: 0');
    this.wave = el('div', 'label', 'WAVE 1 / 5');
    tl.append(this.score, this.wave, this.chain);
    const tr = el('div', 'tr');
    this.lives = el('div', 'label counters hearts');
    tr.append(this.lives, this.dodge);

    const bl = el('div', 'bl');
    const m1 = el('div', 'meter');
    const icon = el('div', 'icon heart', ICONS.plane);
    const col = el('div', '');
    col.style.flex = '1';
    const lab = el('div', 'meter-label label', 'FOLD INTEGRITY');
    const bar = el('div', 'bar hp');
    this.integ = el('i');
    bar.append(this.integ);
    const lab2 = el('div', 'meter-label', 'RUBBER BAND');
    lab2.style.marginTop = '0.5em';
    lab2.style.fontSize = '0.8em';
    const bar2 = el('div', 'bar boost');
    bar2.style.height = '0.7em';
    this.boost = el('i');
    bar2.append(this.boost);
    col.append(lab, bar, lab2, bar2);
    m1.append(icon, col);
    bl.append(this.stand, m1);

    const br = el('div', 'br');
    this.powerups = el('div', 'powerups');
    this.enemies = el('div', 'label counters rivals');
    br.append(this.powerups, this.enemies);

    this.bossWrap = el('div', 'boss-wrap hidden');
    const bl2 = el('div', 'label', "BOSS: THE CEO'S CARDBOARD CARRIER");
    const bb = el('div', 'bar boss');
    bb.style.height = '1.3em';
    this.bossBar = el('i');
    bb.append(this.bossBar);
    this.bossPods = el('div', 'pods', '');
    this.bossWrap.append(bl2, bb, this.bossPods);

    this.wetBanner = el('div', 'banner warn hidden', '<div class="t1">WARNING: WET PAPER!</div><div class="t2">GET TO A FAN TO DRY OFF!</div>');
    this.center = el('div', 'center-msg hidden');
    this.centerMain = el('div', 'label');
    this.centerSub = el('div', 'sub');
    this.center.append(this.centerMain, this.centerSub);
    this.toast = el('div', 'toast label hidden');

    const cross = el('div', 'crosshair');
    this.hit = el('div', 'hitmark');
    this.vDmg = el('div', 'vignette dmg');
    this.vWet = el('div', 'vignette wet');
    this.vBoost = el('div', 'vignette boost');
    this.hint = el('div', 'hint label', 'Mouse to steer · Space to fire · Shift to boost · C for camera · P to pause');
    this.fps = el('div', 'fps hidden');

    this.root.append(this.vWet, this.vBoost, this.vDmg, tl, tr, bl, br, this.bossWrap, this.wetBanner, this.center, this.toast, cross, this.lock, this.hit, this.hint, this.fps);
    for (let i = 0; i < 12; i++) {
      const a = el('div', 'arrow hidden');
      this.arrows.push(a);
      this.root.append(a);
    }
    this.slate.append(this.title, this.credit, el('b', '', 'ENTER  /  SKIP'));
    this.root.append(this.slate);
    parent.append(this.root);
  }

  scene(kind: SceneKind | null, repair = false) {
    this.root.classList.toggle('cinema', !!kind);
    this.slate.dataset.kind = kind ?? '';
    setText(this.title, kind === 'arrival' ? "THE CEO’S CARDBOARD CARRIER" :
      kind === 'wave' ? 'WAVE CLEAR' : kind === 'triple' ? 'TRIPLE KILL' :
      kind === 'crash' ? 'OUT OF OFFICE' : 'FINAL HIT');
    setText(this.credit, kind === 'arrival' ? 'BREAK ALL FOUR LAUNCHERS' :
      kind === 'wave' ? 'FOLD INTEGRITY RESTORED' : kind === 'triple' ? (repair ? 'WAVE CLEAR · FULL REPAIR' : 'THREE IN FIVE SECONDS') :
      kind === 'crash' ? 'CARRIER DESTROYED' : 'PAPER PILOTS');
  }

  homecoming() {
    if (this.slate.dataset.kind === 'home') return;
    this.slate.dataset.kind = 'home';
    setText(this.title, 'SKIES CLEAR');
    setText(this.credit, 'PAPER PILOTS  /  VICTORY');
  }

  show(on: boolean) {
    setShown(this.root, on);
  }

  clearFx() {
    this.dmgTimer = 0;
    this.centerTimer = this.toastTimer = 0;
    setShown(this.center, false);
    setShown(this.toast, false);
    for (const v of [this.vDmg, this.vWet, this.vBoost]) v.style.opacity = '0';
  }

  showHint(on: boolean) {
    this.hint.style.opacity = on ? '1' : '0';
  }

  setFps(text: string | null) {
    setShown(this.fps, text != null);
    if (text) setText(this.fps, text);
  }

  message(main: string, sub = '', seconds = 2.2) {
    setText(this.centerMain, main);
    setText(this.centerSub, sub);
    setShown(this.center, true);
    this.centerTimer = seconds;
  }

  flashToast(text: string, seconds = 1.6) {
    setText(this.toast, text);
    setShown(this.toast, true);
    this.toastTimer = seconds;
  }

  hitMarker(kill: boolean) {
    this.hit.classList.add('on');
    this.hit.classList.toggle('kill', kill);
    this.hitTimer = kill ? 0.22 : 0.09;
  }

  damage() {
    this.dmgTimer = 0.3;
  }

  private counter(node: HTMLElement, count: number, label: string, icon: string) {
    if (node.childElementCount === count && node.hasAttribute('aria-label')) return;
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', label + ' ' + count);
    node.innerHTML = icon.repeat(count);
    setShown(node, count > 0);
  }

  setBoss(visible: boolean, frac = 1, pods = 0, warning = '') {
    setShown(this.bossWrap, visible);
    if (!visible) return;
    const f = Math.round(frac * 200) / 200;
    if (f !== this.last.boss) {
      this.bossBar.style.clipPath = `inset(0 ${((1 - f) * 100).toFixed(2)}% 0 0)`;
      this.last.boss = f;
    }
    setText(this.bossPods, warning || (pods > 2 ? `DESTROY WING PODS · ${pods} LEFT` :
      pods ? `RAGE MODE · ${pods} ${pods === 1 ? 'POD' : 'PODS'} LEFT` : 'GOLD ENGINES · 2× DAMAGE'));
  }

  update(dt: number, s: HudState) {
    setText(this.score, `SCORE: ${s.score.toLocaleString('en-US')}`);
    setText(this.wave, Number.isFinite(s.totalWaves) ? `WAVE ${s.wave} / ${s.totalWaves}` : `OVERTIME WAVE ${s.wave}`);
    const ready = s.charge >= PLAYER.dodgeCharge;
    this.dodge.classList.toggle('ready', ready || s.dodge > 0);
    this.root.classList.toggle('evade', s.dodge > 0);
    setText(this.dodge, s.dodge > 0 ? 'DODGING' : ready ? 'E · DODGE READY' : 'E · DODGE IN ' + Math.ceil(PLAYER.dodgeCharge - s.charge) + 's');
    setShown(this.stand, s.lastStand);
    setShown(this.chain, s.combo >= 2);
    if (s.combo >= 2) setText(this.chain, s.combo + ' IN A ROW' + (s.multiplier > 1 ? ' · ×' + s.multiplier : ''));
    this.counter(this.lives, s.lives, 'Lives', HEART);
    this.counter(this.enemies, s.enemyCount, 'Enemies remaining', PLANE);
    const fi = Math.round((s.integrity / s.maxIntegrity) * 100) / 100;
    if (fi !== this.last.integ) {
      this.integ.style.clipPath = `inset(0 ${(100 - fi * 100).toFixed(1)}% 0 0)`;
      this.integ.parentElement!.classList.toggle('low', fi < 0.3);
      this.last.integ = fi;
    }
    const fb = Math.round((s.boost / s.boostMax) * 50) / 50;
    if (fb !== this.last.boost) { this.boost.style.transform = `scaleX(${fb})`; this.last.boost = fb; }
    setShown(this.wetBanner, s.wet);
    this.vWet.style.opacity = s.wet ? '1' : '0';
    this.vBoost.style.opacity = s.boosting ? '1' : '0';
    let p = '';
    if (s.rapidFire > 0) p += `<div class="label">RAPID-FIRE ${s.rapidFire.toFixed(0)}s</div>`;
    if (s.overdrive > 0) p += `<div class="label">RUBBER-BAND OVERDRIVE ${s.overdrive.toFixed(0)}s</div>`;
    if (s.homingReady > 0) p += `<div class="label">PAPERCLIP SWARM ×${s.homingReady} · PRESS Q</div>`;
    if (this.powerups.innerHTML !== p) this.powerups.innerHTML = p;

    if (this.centerTimer > 0) { this.centerTimer -= dt; if (this.centerTimer <= 0) setShown(this.center, false); }
    if (this.toastTimer > 0) { this.toastTimer -= dt; if (this.toastTimer <= 0) setShown(this.toast, false); }
    if (this.hitTimer > 0) { this.hitTimer -= dt; if (this.hitTimer <= 0) this.hit.classList.remove('on'); }
    if (this.dmgTimer > 0) { this.dmgTimer -= dt; this.vDmg.style.opacity = this.dmgTimer > 0 ? '1' : '0'; }
  }

  bossLock(camera: THREE.Camera, pos: THREE.Vector3 | null) {
    if (pos) this.v.copy(pos).project(camera);
    const visible = !!pos && Math.abs(this.v.x) < 1 && Math.abs(this.v.y) < 1 && Math.abs(this.v.z) < 1;
    setShown(this.lock, visible);
    if (visible) {
      this.lock.style.left = (this.v.x + 1) * 50 + '%';
      this.lock.style.top = (1 - this.v.y) * 50 + '%';
    }
  }

  /** Edge arrows pointing at off-screen threats. */
  arrowsFor(camera: THREE.Camera, targets: { pos: THREE.Vector3; boss?: boolean }[]) {
    const w = window.innerWidth, h = window.innerHeight;
    let n = 0;
    for (const t of targets) {
      if (n >= this.arrows.length) break;
      this.v.copy(t.pos).project(camera);
      const behind = this.v.z > 1;
      let x = this.v.x, y = this.v.y;
      if (!behind && Math.abs(x) < 0.95 && Math.abs(y) < 0.92) continue;
      if (behind) { x = -x; y = -y; }
      const ang = Math.atan2(y, x);
      const m = Math.max(Math.abs(x), Math.abs(y)) || 1;
      x = (x / m) * 0.9;
      y = (y / m) * 0.86;
      const a = this.arrows[n++];
      setShown(a, true);
      a.classList.toggle('boss', !!t.boss);
      const px = ((x + 1) / 2) * w, py = ((1 - y) / 2) * h;
      a.style.transform = `translate(${px.toFixed(0)}px, ${py.toFixed(0)}px) rotate(${(Math.PI / 2 - ang).toFixed(2)}rad)`;
    }
    for (let i = n; i < this.arrows.length; i++) setShown(this.arrows[i], false);
  }
}
