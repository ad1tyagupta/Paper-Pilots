// Wave director for both modes: 5-Wave Office Campaign and Endless Overtime.
import * as THREE from 'three';
import { CAMPAIGN_WAVES, endlessWave, type EnemyKind, type GameMode, type WaveSpec } from '../config';
import type { Boss } from './boss';
import type { EnemyManager } from './enemies';

export interface WaveEvents {
  waveStart(n: number, spec: WaveSpec): void;
  waveClear(n: number): void;
  bossIncoming(): void;
  victory(): void;
}

export class WaveDirector {
  mode: GameMode = 'campaign';
  wave = 0;
  state: 'intro' | 'fighting' | 'clear' | 'done' = 'intro';
  timer = 0;
  private queue: EnemyKind[] = [];
  private spawnTimer = 0;
  private unused: THREE.Vector3[] = [];
  private lastEntry?: THREE.Vector3;
  private bossPending = false;
  private goldWave = 0;
  private spec: WaveSpec = { dart: 0, glider: 0, drone: 0 };
  private tmp = new THREE.Vector3();

  get remainingToSpawn() {
    if (this.wave === 0) {
      const first = this.mode === 'campaign' ? CAMPAIGN_WAVES[0] : endlessWave(1);
      return first.dart + first.glider + first.drone;
    }
    return this.queue.length + Number(this.bossPending);
  }

  get totalWaves() {
    return this.mode === 'campaign' ? CAMPAIGN_WAVES.length : Infinity;
  }

  get difficulty() {
    return this.mode === 'campaign' ? Math.min(this.wave, 5) * 0.5 : 1 + this.wave * 0.35;
  }

  get hpScale() {
    return this.mode === 'campaign' ? 1 : 1 + Math.max(0, this.wave - 4) * 0.12;
  }

  reset(mode: GameMode, practice = false) {
    this.mode = mode;
    this.wave = practice ? CAMPAIGN_WAVES.length - 1 : 0;
    this.queue.length = 0;
    this.bossPending = false;
    this.state = 'clear';
    this.timer = practice ? 0 : 1.5;
  }

  private begin(ev: WaveEvents) {
    this.wave++;
    // One chance per five waves. Replace an existing dart to keep wave size intact.
    if (this.wave % 5 === 1) this.goldWave = Math.random() < 0.4 ? this.wave + 1 + Math.floor(Math.random() * 3) : 0;
    this.spec = this.mode === 'campaign' ? CAMPAIGN_WAVES[this.wave - 1] : endlessWave(this.wave);
    this.queue.length = 0;
    const add = (k: EnemyKind, n: number) => { for (let i = 0; i < n; i++) this.queue.push(k); };
    add('dart', this.spec.dart);
    add('glider', this.spec.glider);
    add('drone', this.spec.drone);
    // shuffle for variety
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    this.unused.length = 0;
    this.lastEntry = undefined;
    this.bossPending = !!this.spec.boss;
    this.state = 'intro';
    this.timer = 2.4;
    this.spawnTimer = 0;
    ev.waveStart(this.wave, this.spec);
  }

  update(dt: number, enemies: EnemyManager, boss: Boss, spawns: THREE.Vector3[], playerPos: THREE.Vector3, ev: WaveEvents) {
    if (this.state === 'done') return;
    this.timer -= dt;
    if (this.state === 'clear') {
      if (this.timer <= 0) this.begin(ev);
      return;
    }
    if (this.state === 'intro') {
      if (this.timer <= 0) {
        this.state = 'fighting';
        if (this.bossPending) {
          this.bossPending = false;
          boss.spawn(this.hpScale);
          ev.bossIncoming();
        }
      }
      return;
    }
    // Draw without replacement. Alternate distant entry points and leave reaction time.
    this.spawnTimer -= dt;
    if (this.queue.length && this.spawnTimer <= 0 && enemies.aliveCount < 14) {
      this.spawnTimer = 0.7;
      if (!this.unused.length) this.unused.push(...spawns);
      const safe = (s: THREE.Vector3) => s.distanceToSquared(playerPos) >= 22 ** 2;
      if (!this.unused.some(safe)) this.unused = spawns.slice();
      const candidates = this.unused.filter(safe);
      const far = candidates.filter(s => !this.lastEntry || s.distanceToSquared(this.lastEntry) >= 45 ** 2);
      const pool = far.length ? far : candidates;
      if (!pool.length) return;
      const entry = pool[Math.floor(Math.random() * pool.length)];
      this.unused.splice(this.unused.indexOf(entry), 1);
      this.lastEntry = entry;
      this.tmp.set(entry.x + Math.random() * 4 - 2, entry.y + Math.random() * 2 - 1, entry.z + Math.random() * 4 - 2);
      const kind = this.queue.pop()!;
      const golden = kind === 'dart' && this.wave === this.goldWave;
      enemies.spawn(kind, this.tmp, this.hpScale, golden);
      if (golden) this.goldWave = 0;
    }
    const bossActive = boss.alive;
    if (!this.queue.length && enemies.aliveCount === 0 && !bossActive) {
      ev.waveClear(this.wave);
      if (this.mode === 'campaign' && this.wave >= CAMPAIGN_WAVES.length) {
        this.state = 'done';
        ev.victory();
      } else {
        this.state = 'clear';
        this.timer = 3.2;
      }
    }
  }
}
