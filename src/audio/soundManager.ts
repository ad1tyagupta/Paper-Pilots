// Sound: plays optional ElevenLabs .mp3 files from public/assets/audio/ when they
// exist (the build lists them, so missing files are never requested), and falls
// back to tactile procedural Web Audio for everything else. Never throws.
import type { TrackId } from '../config';
import manifest from 'virtual:audio-manifest';

export type Sfx =
  | 'shoot' | 'hit' | 'enemyShot' | 'crumple' | 'whoosh' | 'fan' | 'splash' | 'pickup' | 'boost'
  | 'warning' | 'podBoom' | 'waveClear' | 'dried' | 'playerHit' | 'click' | 'homing' | 'bigBoom' | 'repair' | 'wall' | 'dodge' | 'glint' | 'breakaway' | 'salute' | 'triple' | 'homecoming';
export type Announce = 'start' | 'wet' | 'dried' | 'boss' | 'victory';

const FILE_FOR_SFX: Partial<Record<Sfx, string>> = {
  shoot: 'sfx_shoot.mp3',
  hit: 'sfx_hit.mp3',
  fan: 'sfx_fan.mp3',
  splash: 'sfx_splash.mp3',
};
const FILE_FOR_ANNOUNCE: Record<Announce, string> = {
  start: 'announcer_start.mp3',
  wet: 'announcer_wet.mp3',
  dried: 'announcer_dried.mp3',
  boss: 'announcer_boss.mp3',
  victory: 'announcer_victory.mp3',
};

const MIN_GAP: Partial<Record<Sfx, number>> = { shoot: 0.045, hit: 0.03, enemyShot: 0.06, fan: 0.4, splash: 0.25, whoosh: 0.15 };

class SoundManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private buffers = new Map<string, AudioBuffer>();
  private last = new Map<string, number>();
  private volume = 0.8;
  private hostMuted = false;
  private paused = false;
  private track: TrackId = 'office';
  private musicOn = true;
  private musicWanted = false;
  private musicSrc: AudioBufferSourceNode | null = null;
  private seqTimer: number | null = null;
  private nextStep = 0;
  private step = 0;
  available = new Set<string>(manifest);

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.sfxBus = this.ctx.createGain();
        this.musicBus = this.ctx.createGain();
        this.sfxBus.connect(this.master);
        this.musicBus.connect(this.master);
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 5;
        comp.attack.value = 0.004;
        comp.release.value = 0.14;
        this.master.connect(comp).connect(this.ctx.destination);
        this.musicBus.gain.value = 0.32;
        this.applyGain();
        const len = this.ctx.sampleRate;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        void this.loadOptional();
      }
      if (this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
    }
  }

  private async loadOptional() {
    const ctx = this.ctx;
    if (!ctx) return;
    await Promise.all(
      [...this.available].map(async (f) => {
        try {
          const path = `assets/audio/${f}`;
          const res = await fetch(window.paperFiles?.[path] ?? path);
          if (!res.ok) return;
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(f, buf);
        } catch {
          /* missing or undecodable: procedural fallback covers it */
        }
      }),
    );
    if (this.musicWanted && this.buffers.has('bgm_office.mp3')) this.startMusic();
  }

  get usingElevenLabs() {
    return this.buffers.size > 0;
  }

  setVolume(v: number) {
    this.volume = v;
    this.applyGain();
  }
  setHostMuted(m: boolean) {
    this.hostMuted = m;
    this.applyGain();
  }
  setTrack(id: TrackId) {
    if (id === this.track) return;
    this.stopMusicInternal();
    this.track = id;
    if (this.musicWanted) this.startMusic();
  }
  setMusic(on: boolean) {
    this.musicOn = on;
    if (!on) this.stopMusicInternal();
    else if (this.musicWanted) this.startMusic();
  }
  setPaused(p: boolean) {
    this.paused = p;
    if (!this.ctx) return;
    if (p) void this.ctx.suspend().catch(() => {});
    else void this.ctx.resume().catch(() => {});
  }
  private applyGain() {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.hostMuted ? 0 : this.volume, this.ctx.currentTime, 0.03);
  }

  private gap(key: string, min: number) {
    const now = this.ctx!.currentTime;
    if (now - (this.last.get(key) ?? -1) < min) return false;
    this.last.set(key, now);
    return true;
  }

  private playBuffer(name: string, gain = 1, rate = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.buffers.get(name)!;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.sfxBus);
    src.start();
  }

  play(s: Sfx, gain = 1) {
    if (!this.ctx || this.paused) return;
    if (!this.gap(s, MIN_GAP[s] ?? 0.02)) return;
    const file = FILE_FOR_SFX[s];
    if (file && this.buffers.has(file)) {
      this.playBuffer(file, gain * 0.9, 0.94 + Math.random() * 0.12);
      return;
    }
    try {
      this.synth(s, gain);
    } catch {
      /* never let audio break the game */
    }
  }

  announce(a: Announce) {
    if (!this.ctx || this.paused) return;
    const f = FILE_FOR_ANNOUNCE[a];
    if (this.buffers.has(f)) {
      this.playBuffer(f, 1.1);
      return;
    }
    try {
      const t = this.ctx.currentTime;
      const notes: Record<Announce, number[]> = {
        start: [523, 659, 784],
        wet: [392, 311, 262],
        dried: [784, 988, 1175],
        boss: [196, 185, 175, 165],
        victory: [523, 659, 784, 1047, 1319],
      };
      notes[a].forEach((f2, i) => this.tone(f2, t + i * 0.11, 0.16, a === 'boss' ? 'sawtooth' : 'triangle', 0.18));
    } catch {
      /* ignore */
    }
  }

  // ------------------------------------------------------------ synthesis
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private tone(freq: number, t: number, dur: number, type: OscillatorType, peak: number, toFreq?: number, bus?: AudioNode) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.005, peak, dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseHit(t: number, dur: number, type: BiquadFilterType, f0: number, peak: number, f1?: number, q = 1, bus?: AudioNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.004, peak, dur);
    src.connect(f).connect(g).connect(bus ?? this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private synth(s: Sfx, gain: number) {
    const t = this.ctx!.currentTime;
    const v = gain;
    switch (s) {
      case 'shoot': {
        const pitch = 0.94 + Math.random() * 0.12;
        this.noiseHit(t, 0.043, 'bandpass', 3050 * pitch, 0.31 * v, 1450, 1.6);
        this.tone(960 * pitch, t, 0.052, 'triangle', 0.085 * v, 300);
        this.tone(205 * pitch, t + 0.004, 0.075, 'sine', 0.21 * v, 76);
        // The staple spring snaps back after the shot.
        this.noiseHit(t + 0.039, 0.03, 'bandpass', 1850 * pitch, 0.13 * v, 1100);
        break;
      }
      case 'homing':
        this.tone(1400, t, 0.12, 'triangle', 0.12 * v, 2400);
        this.noiseHit(t, 0.12, 'highpass', 3000, 0.08 * v);
        break;
      case 'enemyShot':
        this.tone(620, t, 0.07, 'triangle', 0.08 * v, 280);
        break;
      case 'hit':
        this.noiseHit(t, 0.06, 'bandpass', 2200, 0.22 * v, 900, 1.5);
        this.tone(320, t, 0.06, 'sine', 0.12 * v, 160);
        break;
      case 'wall':
        this.noiseHit(t, 0.19, 'bandpass', 1650, 0.45*v, 280);
        this.noiseHit(t+0.04, 0.14, 'highpass', 2150, 0.095*v, 900);
        this.tone(134, t, 0.15, 'sine', 0.32*v, 57);
        break;
      case 'playerHit':
        this.noiseHit(t + 0.018, 0.075, 'bandpass', 3150, 0.19*v, 1050);
        this.tone(160, t, 0.18, 'sine', 0.4 * v, 55);
        this.noiseHit(t, 0.12, 'lowpass', 1200, 0.3 * v, 300);
        break;
      case 'crumple': // paper crumple: a cluster of crackles
        for (let i = 0; i < 7; i++) this.noiseHit(t + i * 0.035 + Math.random() * 0.02, 0.05, 'bandpass', 1400 + Math.random() * 2400, 0.22 * v, undefined, 1.2);
        this.tone(140, t, 0.2, 'sine', 0.2 * v, 60);
        break;
      case 'homecoming':
        this.noiseHit(t,.78,'bandpass',2400,.16*v,300);
        [196,294,392,494,587,784].forEach((note,i)=>{
          const at=t+i*.157;
          this.tone(note,at,1.52,'triangle',.125*v);
          this.tone(note*2.005,at,1.1,'sine',.057*v);
          this.tone(note/2,at,1.48,'sine',.14*v);
        });
        this.tone(98,t+.79,1.46,'sine',.29*v,97);
        break;
      case 'bigBoom':
        this.noiseHit(t,1.05,'lowpass',1800,.38*v,90);
        for (let i = 0; i < 16; i++) this.noiseHit(t + i * 0.06, 0.12, 'bandpass', 600 + Math.random() * 2000, 0.3 * v, undefined, 0.8);
        this.tone(90, t, 0.9, 'sine', 0.5 * v, 35);
        break;
      case 'podBoom':
        this.noiseHit(t, 0.35, 'lowpass', 2200, 0.45 * v, 200);
        this.tone(110, t, 0.35, 'sine', 0.4 * v, 40);
        break;
      case 'whoosh': // paper whoosh
        this.noiseHit(t, 0.45, 'bandpass', 500, 0.28 * v, 2400, 1.4);
        break;
      case 'fan': // wind rush
        this.noiseHit(t, 0.9, 'lowpass', 350, 0.4 * v, 2200, 0.7);
        this.noiseHit(t + 0.05, 0.6, 'bandpass', 900, 0.15 * v, 3000, 2);
        break;
      case 'splash':
        this.noiseHit(t, 0.5, 'lowpass', 1600, 0.4 * v, 250);
        for (let i = 0; i < 5; i++) this.tone(300 + Math.random() * 500, t + 0.05 + i * 0.05, 0.06, 'sine', 0.12 * v, 900 + Math.random() * 600);
        break;
      case 'repair':
        [523, 659, 784, 1047].forEach((note, i) => this.tone(note, t + i*0.062, 0.24, 'sine', 0.15*v));
        this.noiseHit(t, 0.22, 'bandpass', 750, 0.11*v, 2300);
        break;
      case 'pickup':
        this.tone(880, t, 0.1, 'triangle', 0.2 * v);
        this.tone(1320, t + 0.08, 0.16, 'triangle', 0.2 * v);
        break;
      case 'boost': // rubber band twang
        this.tone(110, t, 0.35, 'triangle', 0.14 * v, 330);
        this.noiseHit(t, 0.52, 'bandpass', 380, 0.24*v, 1800, 0.65);
        this.tone(220, t, 0.3, 'sine', 0.15 * v, 520);
        break;
      case 'salute':
      case 'triple': {
        const triple = s === 'triple';
        this.noiseHit(t, 1.35, 'bandpass', 220, .15*v, 2700, .75);
        this.tone(74, t, 1.1, 'sine', .38*v, 41);
        const notes = triple ? [220, 330, 440] : [196, 294, 392, 494, 587];
        notes.forEach((note, i) => {
          const at = t + (triple ? .1+i*.327 : i*.206);
          this.tone(note, at, .73, 'triangle', .16*v);
          this.tone(note*1.5, at, .56, 'sine', .095*v);
          this.tone(note*2.01, at, .42, 'sine', .065*v);
          if (triple) {
            this.noiseHit(at,.23,'lowpass',1900,.22*v,120);
            this.tone(134,at,.38,'sine',.37*v,45);
          }
        });
        break;
      }
      case 'dodge':
        this.noiseHit(t, 1.25, 'bandpass', 3900, 0.19*v, 240, 1.1);
        this.tone(330, t, 0.85, 'sine', 0.13*v, 83);
        this.noiseHit(t + 1.14, 0.76, 'bandpass', 400, 0.2*v, 3600);
        break;
      case 'glint':
        [784, 1175, 1568, 2349].forEach((note, i) => this.tone(note, t + i*0.072, 0.39, 'sine', 0.115*v));
        break;
      case 'breakaway':
        this.noiseHit(t, 0.55, 'highpass', 1800, 0.3*v, 620);
        this.tone(180, t, 1.15, 'triangle', 0.3*v, 40);
        break;
      case 'warning':
        this.tone(660, t, 0.12, 'triangle', 0.09 * v);
        this.tone(440, t + 0.16, 0.12, 'triangle', 0.09 * v);
        this.tone(660, t + 0.32, 0.12, 'triangle', 0.09 * v);
        break;
      case 'waveClear':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.09, 0.2, 'triangle', 0.18 * v));
        break;
      case 'dried':
        [1760, 2349, 2637].forEach((f, i) => this.tone(f, t + i * 0.05, 0.12, 'sine', 0.1 * v));
        break;
      case 'click':
        this.noiseHit(t, 0.02, 'highpass', 3000, 0.2 * v);
        this.tone(900, t, 0.03, 'square', 0.04 * v, 600);
        break;
    }
  }

  // ------------------------------------------------------------ music
  startMusic() {
    this.musicWanted = true;
    if (!this.ctx || !this.musicOn) return;
    if (this.track === 'office' && this.buffers.has('bgm_office.mp3')) {
      if (this.seqTimer != null) this.stopMusicInternal();
      if (this.musicSrc) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.get('bgm_office.mp3')!;
      src.loop = true;
      src.connect(this.musicBus);
      src.start();
      this.musicSrc = src;
      return;
    }
    if (this.seqTimer != null) return;
    this.nextStep = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.seqTimer = window.setInterval(() => this.schedule(), 30);
  }

  stopMusic() {
    this.musicWanted = false;
    this.stopMusicInternal();
  }

  private stopMusicInternal() {
    if (this.seqTimer != null) {
      clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
    if (this.musicSrc) {
      try { this.musicSrc.stop(); } catch { /* already stopped */ }
      this.musicSrc = null;
    }
  }

  /** Upbeat light office percussion: pencil taps, desk thumps, marimba plucks. */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    const tempo = this.track === 'night' ? 132 : this.track === 'sky' ? 96 : 116;
    const spb = 60 / tempo / 4; // sixteenth notes
    const chords = [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.7]];
    const bass = [65.4, 55.0, 43.7, 49.0];
    while (this.nextStep < ctx.currentTime + 0.12) {
      const t = this.nextStep;
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16) % 4;
      const b = this.musicBus;
      if (this.track === 'night') {
        const root = [73.42, 58.27, 87.31, 65.41][bar];
        if (s % 4 === 0) this.tone(142,t,.19,'sine',.48,45,b);
        if (s % 4 === 2) this.noiseHit(t,.047,'highpass',6400,.12,undefined,1,b);
        if (!(s%2)) this.tone(root*(s%4 ? 2 : 1),t,.19,'triangle',.25,undefined,b);
        const step = [0,7,12,15,19,15,12,7][Math.floor(s/2)];
        if (s%2 && s!==7) this.tone(root*4*2**(step/12),t,.16,'triangle',.085,undefined,b);
        if (s===4 || s===12) this.noiseHit(t,.115,'bandpass',2100,.18,950,1,b);
      } else if (this.track === 'sky') {
        const swing = t + (s%4===2 ? .045 : 0);
        const chord = [[293.66,349.23,440,523.25],[246.94,293.66,349.23,493.88],
          [261.63,329.63,392,493.88],[277.18,329.63,392,440]][bar];
        if (!(s%4)) this.tone([73.42,98,65.41,55][bar]*(s===8?1.5:1),t,.33,'triangle',.25,undefined,b);
        if (s===4 || s===12) this.noiseHit(t,.18,'highpass',4600,.105,undefined,1,b);
        if (s===0 || s===6 || s===12) for (const note of chord) this.tone(note,swing,.32,'sine',.07,undefined,b);
        if (s===2 || s===6 || s===8 || s===14) {
          const f=chord[(bar+[0,1,3,2][Math.floor(s/4)])%4]*2;
          this.tone(f,swing,.26,'sine',.11,undefined,b);
          this.tone(f*2,swing,.045,'triangle',.035,undefined,b);
        }
      } else {
        if (s === 0 || s === 8 || (s === 10 && bar % 2 === 1)) this.tone(120, t, 0.16, 'sine', 0.55, 48, b);
        if (s === 4 || s === 12) this.noiseHit(t, 0.07, 'bandpass', 1800, 0.25, 900, 1.2, b);
        if (s % 2 === 0) this.noiseHit(t, 0.025, 'highpass', 7000, s % 4 === 2 ? 0.12 : 0.06, undefined, 1, b);
        if (s === 3 || s === 7 || s === 14) this.tone(820, t, 0.05, 'sine', 0.16, 700, b);
        if (s === 0 || s === 6 || s === 10) this.tone(bass[bar], t, 0.22, 'triangle', 0.3, undefined, b);
        if (s === 0 || s === 4 || s === 8 || s === 12) {
          const c = chords[bar];
          const n = c[(s / 4 + bar) % 3];
          this.tone(n * 2, t, 0.2, 'sine', 0.1, undefined, b);
          this.tone(n * 4, t, 0.08, 'sine', 0.03, undefined, b);
        }
      }
      this.nextStep += spb;
      this.step++;
    }
  }
}

export const sound = new SoundManager();
