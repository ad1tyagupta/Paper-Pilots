// One run of Paper Pilots: owns the office scene and wires flight, enemies,
// boss, hazards, pickups, waves, HUD and sound together.
import * as THREE from 'three';
import { BOSS, ENEMY_STATS, PLAYER, type EnemyKind, type GameMode, type PickupKind, type PlaneId } from '../config';
import { sound } from '../audio/soundManager';
import { Boss, segSphere } from '../enemies/boss';
import { EnemyManager, type Enemy } from '../enemies/enemies';
import { WaveDirector } from '../enemies/waves';
import { Cinematics, lengths, type SceneKind } from '../flight/cinematics';
import { ChaseCamera } from '../flight/camera';
import type { Input } from '../flight/input';
import { Player } from '../flight/player';
import { Weapons, missileContact, type Shot, type Homable } from '../flight/weapons';
import { sheetPrint } from '../scene/prints';
import { Effects } from '../scene/effects';
import type { MaterialBank } from '../scene/materials';
import type { Office } from '../scene/office';
import type { TextureBank } from '../scene/textures';
import { save } from '../state/save';
import type { Hud } from '../ui/hud';
import type { RunSummary } from '../ui/menus';
import type { CollisionWorld } from './collision';
import { updateHazards } from './hazards';
import { PICKUP_KINDS, PICKUP_LABEL, Pickups } from './pickups';

export class Game {
  scene: THREE.Scene;
  chase: ChaseCamera;
  enemies: EnemyManager;
  boss: Boss;
  weapons: Weapons;
  fx: Effects;
  pickups: Pickups;
  waves = new WaveDirector();
  player: Player | null = null;
  running = false;
  paused = false;
  over = false;
  mode: GameMode = 'campaign';
  onEnd: (s: RunSummary) => void = () => {};

  private cinema: Cinematics;
  private combo = 0;
  private killTimes: number[] = [];
  private triplePending = false;
  private repairShot = false;
  private inReel = false;
  get shot() { return this.cinema.kind; }
  private cleanWave = true;
  private hullContactGrace = 0;
  private rocketGrace = 0;
  private charge = 0;
  private perfect = false;
  private missDelay = 0;
  private simTime = 0;
  private wing = new THREE.Vector3();

  get multiplier() { return this.combo >= 8 ? 5 : this.combo >= 5 ? 3 : this.combo >= 3 ? 2 : 1; }

  private office: Office;
  private world: CollisionWorld;
  private mats: MaterialBank;
  private playerMats: Record<PlaneId, THREE.MeshPhysicalMaterial>;
  private hud: Hud;
  private input: Input;
  private score = 0;
  private lives: number = PLAYER.lives;
  private kills: Record<string, number> = {};
  private bossKills = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private scrapKills = 0;
  private scrapWaves = 0;
  private scrapBanked = 0;
  private time = 0;
  private respawnTimer = 0;
  private endTimer = 0;
  private practice = false;
  private victory = false;
  private homingCharges = 0;
  private hintTimer = 0;
  private arrowTargets: { pos: THREE.Vector3; boss?: boolean }[] = [];
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  private dir = new THREE.Vector3();
  private previousPos = new THREE.Vector3();
  private locked: Homable | null = null;

  constructor(scene: THREE.Scene, office: Office, world: CollisionWorld, mats: MaterialBank, tex: TextureBank, playerMats: Record<PlaneId, THREE.MeshPhysicalMaterial>, hud: Hud, input: Input) {
    this.scene = scene;
    this.office = office;
    this.world = world;
    this.mats = mats;
    this.playerMats = playerMats;
    this.hud = hud;
    this.input = input;
    this.chase = new ChaseCamera(window.innerWidth / window.innerHeight);
    this.enemies = new EnemyManager(mats);
    this.boss = new Boss(mats, tex);

    this.weapons = new Weapons(mats);
    this.fx = new Effects();
    this.cinema = new Cinematics(world, this.fx);
    this.fx.setTunnels(office.tunnels);
    this.pickups = new Pickups(mats);
    scene.add(this.cinema.flare, this.cinema.flyby.root, this.enemies.group, this.boss.model.root, this.weapons.group, this.fx.points, this.fx.wind, this.fx.debris, this.pickups.group);
  }

  /** Make every pooled model visible for one compile pass, then hide them again. */
  warmup(renderer: THREE.WebGLRenderer) {
    this.enemies.setAllVisibleForWarmup(true);
    this.pickups.warmup(true);
    this.boss.model.root.visible = true;
    for (const w of this.boss.model.warnings) w.visible = true;
    const probe = new Player('dart', this.mats, this.playerMats.dart, { ammo: 0, propulsion: 0, armor: 0 });
    this.scene.add(probe.model.root);
    // park everything in front of a probe camera, inside the sun's shadow frustum
    const spot = new THREE.Vector3(0, 9, -4);
    for (const e of this.enemies.all) e.root.position.copy(spot);
    for (const pk of this.pickups.list) pk.root.position.copy(spot);
    this.boss.model.root.position.copy(spot);
    probe.model.root.position.copy(spot);
    this.fx.emit('steam', spot, 4);
    this.weapons.fire('player', spot, new THREE.Vector3(0, 0, 1), 1, 0, 0.5);
    this.weapons.fire('homing', spot, new THREE.Vector3(0, 0, 1), 1, 0, 0.5);
    this.weapons.fire('enemy', spot, new THREE.Vector3(0, 0, 1), 1, 0, 0.5);
    this.weapons.fire('rocket', spot, new THREE.Vector3(0, 0, 1), 1, 0, 0.5);
    this.weapons.update(0.001, this.world, this.fx, () => null);
    this.weapons.syncMeshes(0.001, this.fx);
    this.fx.update(0.001, 0);
    this.cinema.flare.visible = this.cinema.flyby.root.visible = true;
    this.cinema.flyby.frame(probe, this.chase.camera, 0);
    renderer.compile(this.scene, this.chase.camera);
    // Prime the first sunset draw, including its textures, before a timed shot.
    renderer.setScissor(0,0,2,2);
    renderer.setScissorTest(true);
    renderer.render(this.scene, this.chase.camera);
    renderer.setScissorTest(false);
    this.cinema.flare.visible = this.cinema.flyby.root.visible = false;
    this.chase.camera.fov = 56;
    this.chase.camera.updateProjectionMatrix();
    this.chase.camera.position.set(0, 11, 16);
    this.chase.camera.lookAt(spot);
    probe.model.root.position.copy(spot);
    renderer.render(this.scene, this.chase.camera);
    this.weapons.clear();
    this.fx.clear();
    this.scene.remove(probe.model.root);
    this.enemies.setAllVisibleForWarmup(false);
    this.pickups.warmup(false);
    this.boss.model.root.visible = false;
    for (const w of this.boss.model.warnings) w.visible = false;
  }

  start(mode: GameMode, planeId: PlaneId, practice = false) {
    this.rocketGrace = this.hullContactGrace = 0;
    this.practice = practice;
    this.inReel = this.triplePending = this.repairShot = false;
    this.killTimes.length = 0;
    this.mode = mode;
    this.locked = null;
    if (this.player) this.scene.remove(this.player.model.root);
    // A preview in the hangar must never override the saved selection.
    this.playerMats[planeId].userData.ink.value = sheetPrint(save.data.equipped[planeId]);
    this.player = new Player(planeId, this.mats, this.playerMats[planeId], save.data.upgrades);
    this.player.onDamage = () => {
      this.cleanWave = false;
      this.combo = 0;
      if (this.charge < PLAYER.dodgeCharge) this.charge = 0;
    };
    this.scene.add(this.player.model.root);
    const sp = this.office.playerSpawn;
    this.player.spawn(sp.pos, sp.yaw);
    this.enemies.clear();
    this.boss.hide();
    this.weapons.clear();
    this.fx.clear();
    this.pickups.clear();
    this.waves.reset(mode, practice);
    this.score = 0;
    this.lives = PLAYER.lives;
    this.kills = { dart: 0, glider: 0, drone: 0, minion: 0 };
    this.bossKills = 0;
    this.shotsFired = this.shotsHit = 0;
    this.scrapKills = this.scrapWaves = this.scrapBanked = 0;
    this.time = this.simTime = this.combo = this.charge = this.missDelay = 0;
    this.office.group.visible = true;
    this.cinema.reset();
    this.pickups.group.visible = true;
    this.hud.scene(null);
    this.cleanWave = true;
    this.respawnTimer = 0;
    this.endTimer = 0;
    this.victory = false;
    this.homingCharges = 0;
    this.running = true;
    this.paused = false;
    this.over = false;
    this.hintTimer = 4;
    this.chase.snap();
    for (const h of this.office.hazards) { h.timer = 1 + Math.random() * h.period; h.active = 0; }
    for (const k of [0, 3, 5]) this.pickups.spawn(PICKUP_KINDS[k % 4], this.office.pickupSpots[k], 60);
    this.hud.show(true);
    this.hud.setBoss(false);
    this.hud.clearFx();
    if (!practice) sound.announce('start');
    sound.startMusic();
  }

  // Reuse the live shots in a practice session, without progressing a wave or save.
  preview(kind: SceneKind) {
    if (!this.inReel || !this.player) this.start('campaign', save.data.selected, true);
    this.inReel = true;
    this.office.group.visible = true;
    this.cinema.reset();
    this.boss.hide();
    this.enemies.clear();
    this.fx.clear();
    this.pickups.clear();
    this.hud.clearFx();
    const p = this.player!;
    p.spawn(this.office.playerSpawn.pos, this.office.playerSpawn.yaw);
    this.chase.snap();
    this.chase.update(1/60, p, this.world);
    if (kind === 'finish') {
      const rival = this.enemies.spawn('dart', this.tmp.set(-40,8,-6))!;
      this.enemies.kill(rival);
      this.cut(kind, rival.pos, rival);
    } else if (kind === 'arrival' || kind === 'crash') {
      this.boss.spawn();
      if (kind === 'crash') {
        for (const pod of this.boss.model.pods) pod.visible = false;
      }
      this.cut(kind, this.boss.pos);
    } else {
      if (kind === 'wave') {
        p.invuln = 0;
        p.takeDamage(p.maxIntegrity*.78, false);
      }
      this.cut(kind, p.pos);
    }
  }

  stop() {
    this.inReel = this.running = false;
    this.bankScrap();
    if (this.player) {
      this.player.resetMaterial();
      this.scene.remove(this.player.model.root);
      this.player = null;
    }
    this.office.group.visible = true;
    this.cinema.reset();
    this.enemies.clear();
    this.boss.hide();
    this.weapons.clear();
    this.pickups.clear();
    this.fx.clear();
    this.hud.scene(null);
    this.hud.show(false);
  }

  private bankScrap() {
    if (this.practice) return;
    const earned = this.scrapKills + this.scrapWaves + (this.victory ? 250 : 0);
    const delta = earned - this.scrapBanked;
    if (delta > 0) {
      save.addScrap(delta);
      this.scrapBanked = earned;
    }
  }

  private cut(kind: SceneKind, at: THREE.Vector3, rival?: Enemy, repair = kind === 'wave') {
    this.repairShot = repair;
    this.triplePending = false;
    if (rival) rival.halo.visible = false;
    this.pickups.group.visible = false;
    const hero = kind === 'wave' || kind === 'triple';
    this.cinema.start(kind, at, this.boss, this.chase.camera, this.player!, rival?.root);
    this.hud.scene(kind, repair);
    this.player!.model.root.visible = hero;
    this.input.centerSteering();
    if (hero) {
      this.office.group.visible = false;
      return;
    }
    this.weapons.clear();
    this.weapons.syncMeshes(0, this.fx);
    if (kind === 'crash') this.enemies.clear();
  }

  private playScene(dt: number, p: Player, kind: SceneKind) {
    const skip = this.input.skipPressed;
    this.input.centerSteering();
    this.cinema.advance(dt, skip, this.boss, this.chase.camera, p);
    if (kind === 'crash') {
      this.office.group.visible = !this.cinema.flyby.root.visible;
      if (!this.office.group.visible) {
        this.hud.homecoming();
        return;
      }
    }
    if (kind === 'wave' || kind === 'triple') {
      if (this.cinema.kind) return;
      this.office.group.visible = true;
      if (this.repairShot) {
        if (p.integrity < p.maxIntegrity) p.heal(p.maxIntegrity);
        // Use the existing intermission instead of extending the wait for the next wave.
        if (!this.inReel) this.waves.timer = Math.max(.1, this.waves.timer - (skip ? 0 : lengths[kind]));
      }
    } else {
      const step = dt * (kind === 'finish' ? 0.27 : kind === 'crash' ? 0.75 : 1);
      this.simTime += step;
      this.fx.update(step, this.simTime);
      this.office.update(step, this.simTime, null, p.yaw);
      this.office.cull(this.chase.camera);
      if (this.cinema.kind) return;
    }
    if (kind === 'crash') {
      this.boss.hide();
      this.bossKills++;
      this.score += BOSS.score;
      this.scrapKills += BOSS.scrap;
      this.hud.setBoss(false);
      p.invuln = Math.max(p.invuln, 3);
    }
    this.pickups.group.visible = true;
    p.model.root.visible = p.alive;
    this.hud.scene(null);
    this.chase.snap();
    this.chase.update(dt, p, this.world);
    this.office.cull(this.chase.camera);
  }

  // The two-second dodge uses real time. Slow the world, never the display.
  update(real: number) {
    const p = this.player;
    if (!this.running || !p) return;
    const input = this.input;
    if (this.boss.isDying && !this.cinema.kind) this.cut('crash', this.boss.pos);
    if (this.cinema.kind) return this.playScene(real, p, this.cinema.kind);
    if (this.inReel) return;
    input.skipPressed = false;
    if (input.cameraPressed) this.hud.flashToast(this.chase.cycleView(), 0.85);
    input.cameraPressed = false;
    const fighting = this.waves.state === 'fighting' && !this.boss.isDying;
    if (input.dodgePressed && p.alive && this.charge >= PLAYER.dodgeCharge && fighting) {
      this.charge = 0;
      this.perfect = false;
      p.dodgeLeft = PLAYER.dodgeDuration;
      p.dodgeDir = p.roll < 0 ? -1 : 1;
      sound.play('dodge');
      this.fx.emit('dry', p.pos, 14);
    }
    input.dodgePressed = false;
    const dt = p.dodgeLeft > 0 ? real * (1 - 0.72 * Math.sin(Math.PI * p.dodgeLeft / PLAYER.dodgeDuration)) : real;
    this.time += real;
    this.simTime += dt;
    this.rocketGrace = Math.max(0, this.rocketGrace - dt);
    const t = this.simTime;
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    this.missDelay = Math.max(0, this.missDelay - dt);

    if (fighting && p.alive && !p.dodgeLeft && this.charge < PLAYER.dodgeCharge) {
      this.charge = Math.min(PLAYER.dodgeCharge, this.charge + dt);
      if (this.charge >= PLAYER.dodgeCharge - 1e-8) {
        this.charge = PLAYER.dodgeCharge;
        sound.play('glint', 0.6);
      }
    }

    // ---- player
    const settings = save.data.settings;
    this.previousPos.copy(p.pos);
    p.update(dt, input, settings, this.world, this.fx, {
      wallHit: (dmg) => {
        const d = p.takeDamage(dmg, false);
        if (d > 0) {
          this.hud.damage();
          this.chase.kick(0.35);
          sound.play('wall', 0.85);
          this.hud.flashToast('SCRAPE! FOLD DAMAGED', 0.8);
        }
      },
      dried: () => this.hud.flashToast('PAPER AIR-DRIED', 1.4),
      boosted: () => {},
    });
    this.locked = this.boss.alive && p.alive ? this.nearestTarget(p.pos, p.fwd, 0.968, 56) : null;
    if (p.alive && (input.fire || input.key('Space'))) this.tryFire(p);
    if (p.alive && input.swarmPressed && this.homingCharges > 0) this.fireSwarm(p);
    input.swarmPressed = false;
    if (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || input.boost) {
      if (p.boosting && Math.random() < dt * 2) sound.play('whoosh', 0.4);
    }

    // ---- hazards
    updateHazards(dt, this.office, p, this.fx, {
      splashed: () => {
        sound.play('splash');
        sound.announce('wet');
        this.chase.kick(0.2);
      },
      eruption: (_pos, near) => { if (near) sound.play('splash', 0.35); },
      windTunnel: (kind, dried) => {
        sound.play('fan');
        sound.play('boost', 0.5);
        this.chase.kick(0.15);
        if (dried) {
          sound.play('dried');
          sound.announce('dried');
          this.hud.flashToast('DRIED OFF! WIND BOOST!', 1.6);
        } else this.hud.flashToast(kind === 'fan' ? 'FAN BOOST!' : 'VENT BOOST!', 0.9);
      },
    });

    // ---- enemies, boss, waves
    const diff = this.waves.difficulty;
    this.enemies.update(dt, t, p, this.world, this.weapons, this.fx, {
      enemyFired: e => sound.play('enemyShot', 0.62 / (1 + e.pos.distanceToSquared(p.pos) * 0.0016)),
      rammed: (e) => {
        const d = p.takeDamage(p.maxIntegrity * 0.5, false);
        if (d > 0) { this.hud.damage(); this.chase.kick(0.5); sound.play('playerHit'); }
        this.damageEnemy(e, e.hp, p);
      },
    }, diff);
    this.boss.update(dt, p, this.weapons, this.enemies, this.fx, {
      telegraph: (k) => {
        sound.play('warning');
        this.hud.flashToast('⚠ ' + this.boss.warning, k === 'ram' ? 1.8 : 1.2);
      },
      fired: () => sound.play('whoosh', 0.7),
    });
    if (this.boss.alive && p.alive && this.boss.touches(p.pos, 0.5)) {
      // Count a scrape across several parts of the hull as one crash.
      const d = this.hullContactGrace > 0 || p.dodgeLeft > 0 ? 0 : p.takeDamage(p.maxIntegrity * 0.5, false);
      this.hullContactGrace = 0.4;
      if (d > 0) { this.hud.damage(); this.chase.kick(0.6); sound.play('playerHit'); }
      this.tmp.subVectors(p.pos, this.boss.pos).normalize();
      p.pos.addScaledVector(this.tmp, 2);
    } else {
      this.hullContactGrace = Math.max(0, this.hullContactGrace - dt);
    }
    if (this.cinema.kind) return this.playScene(real, p, this.cinema.kind);
    this.waves.update(dt, this.enemies, this.boss, this.office.enemySpawns, p.pos, {
      waveStart: (n) => {
        this.killTimes.length = 0;
        this.triplePending = false;
        this.cleanWave = true;
        const label = this.mode === 'campaign' ? `WAVE ${n} / 5` : `OVERTIME WAVE ${n}`;
        const sub = this.waves.mode === 'campaign' && n === 5 ? 'Destroy all four wing pods, then hit the hull!' : n === 1 ? 'Red Darts inbound!' : 'More rival paper incoming';
        this.hud.message(label, sub, 2.4);
        for (let i = 0; i < 2; i++) {
          const spot = this.office.pickupSpots[(n * 3 + i * 4) % this.office.pickupSpots.length];
          this.pickups.spawn(PICKUP_KINDS[(n + i) % 4], spot);
        }
      },
      waveClear: (n) => {
        this.weapons.clear();
        const celebrate = p.alive && p.integrity > 0 && n % 5 !== 0;
        if (p.alive && p.integrity > 0) {
          if (celebrate) this.cut(this.triplePending ? 'triple' : 'wave', p.pos, undefined, true);
          else p.heal(p.maxIntegrity);
          // Give the player time to turn away from walls during the repair banner.
          p.invuln = Math.max(p.invuln, 2.4);
        }
        if (this.cleanWave && p.alive && p.integrity > 0) {
          this.score += 500;
          this.hud.flashToast('FLAWLESS WAVE +500', 1.8);
        }
        this.scrapWaves += 25 * n;
        this.score += 250 * n;
        if (!celebrate) sound.play('waveClear');
        this.bankScrap();
        if (!(this.mode === 'campaign' && n >= 5)) this.hud.message('WAVE CLEAR!', `+${25 * n} scrap banked · Plane repaired`, 2.4);
      },
      bossIncoming: () => {
        sound.announce('boss');
        // Spread supplies along the carrier's route.
        for (const [i, spot] of [9, 5, 4, 1, 11, 6].entries()) {
          this.pickups.spawn(PICKUP_KINDS[i % 4], this.office.pickupSpots[spot], 90);
        }
        sound.play('warning');
        if (this.mode === 'campaign' && p.alive) {
          input.centerSteering();
          p.enterConferenceRoom();
          this.previousPos.copy(p.pos);
          this.hud.clearFx();
          this.chase.snap();
        }
        if (p.alive) this.cut('arrival', this.boss.pos);
      },
      victory: () => {
        this.victory = true;
        this.endTimer = 2.5;
        sound.announce('victory');
        this.hud.message('VICTORY!', 'The office is yours, pilot.', 3);
        this.fx.emit('confetti', p.pos, 80);
      },
    });

    if (this.cinema.kind) return this.playScene(real, p, this.cinema.kind);
    // ---- projectiles + hits
    this.weapons.update(dt, this.world, this.fx, (from) => this.nearestTarget(from, null));
    this.resolveHits(p, this.previousPos);
    this.weapons.syncMeshes(dt, this.fx);
    if (this.triplePending) {
      const cleared = !this.enemies.aliveCount && !this.boss.alive && !this.waves.remainingToSpawn;
      if (!p.alive || p.integrity <= 0) this.triplePending = false;
      else if (!cleared) this.cut('triple', p.pos);
      // If the third kill ends the wave, waveClear combines both celebrations.
    }

    if (this.cinema.kind) return this.playScene(real, p, this.cinema.kind);

    // ---- pickups
    const got = this.pickups.update(dt, p.pos, p.alive && p.integrity > 0);
    if (got) this.collect(got, p);

    // ---- death / respawn / end
    if (p.alive && p.integrity <= 0) this.playerDown(p);
    if (!p.alive && !this.over) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        if (this.lives > 0) {
          const b = this.boss;
          if (b.alive && !b.isDying) {
            input.centerSteering();
            // Approach from open air toward the moving carrier.
            const offset = this.tmp.set(-b.pos.x, 0, -b.pos.z);
            if (offset.lengthSq() < 1) offset.set(b.fwd.x, 0, b.fwd.z);
            const approach = offset.setLength(30).add(b.pos);
            p.spawn(approach, Math.atan2(b.pos.x - approach.x, b.pos.z - approach.z));
          } else {
            p.spawn(this.office.playerSpawn.pos, this.office.playerSpawn.yaw);
          }
          this.chase.snap();
          this.hud.message('NEW PLANE FOLDED', `${this.lives} ${this.lives === 1 ? 'life' : 'lives'} left`, 1.6);
        } else {
          this.over = true;
          this.endTimer = 1.2;
          this.hud.message(this.mode === 'endless' ? 'CLOCKED OUT!' : 'OUT OF PAPER!', 'All planes crumpled', 2);
        }
      }
    }
    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finish();
    }

    if (p.alive && (p.boosting || p.dodgeLeft > 0)) {
      for (let sign = -1; sign <= 1; sign += 2) {
        this.wing.set(sign * (p.id === 'glider' ? 1.15 : 0.84), 0.09, -0.74);
        this.wing.applyQuaternion(p.model.body.quaternion).applyQuaternion(p.model.root.quaternion).add(p.pos);
        this.fx.emit(p.dodgeLeft ? 'gold' : 'slip', this.wing, 1);
      }
    }
    p.dodgeLeft = Math.max(0, p.dodgeLeft - real);
    this.fx.update(dt, t);
    this.office.update(dt, t, p.alive ? p.pos : null, p.yaw);
    this.chase.update(dt, p, this.world);
    this.office.cull(this.chase.camera);

    // ---- HUD
    if (this.hintTimer > 0) { this.hintTimer -= dt; this.hud.showHint(this.hintTimer > 0); }
    this.hud.update(dt, {
      score: this.score,
      charge: this.charge,
      dodge: p.dodgeLeft,
      multiplier: this.multiplier,
      combo: this.combo,
      lastStand: p.lastStand,
      wave: Math.max(1, this.waves.wave),
      totalWaves: this.waves.totalWaves,
      lives: this.lives,
      integrity: p.integrity,
      maxIntegrity: p.maxIntegrity,
      boost: p.overdrive > 0 ? p.boostMax : p.boost,
      boostMax: p.boostMax,
      enemyCount: this.enemies.aliveCount + this.waves.remainingToSpawn + Number(this.boss.alive && !this.boss.isDying),
      wet: p.wet,
      boosting: p.boosting,
      rapidFire: p.rapidFire,
      overdrive: p.overdrive,
      homingReady: this.homingCharges,
    });
    if (this.boss.alive) this.hud.setBoss(true, this.boss.totalHp / this.boss.totalMax, this.boss.podsAlive, this.boss.warning);
    this.arrowTargets.length = 0;
    for (const e of this.enemies.all) if (e.alive) this.arrowTargets.push(e);
    if (this.boss.alive) this.arrowTargets.push({ pos: this.boss.pos, boss: true });
    const lock = this.locked;
    this.hud.bossLock(this.chase.camera, lock && lock.alive && this.isBossTarget(lock) && !this.boss.isDying && p.alive ? lock.pos : null);
    this.hud.arrowsFor(this.chase.camera, this.arrowTargets);
  }

  // ------------------------------------------------------------ combat
  private tryFire(p: Player) {
    if (p.fireCooldown > 0) return;
    const ammo = p.ammo;
    const rate = ammo.rate * (p.lastStand ? 1.35 : 1) * (p.rapidFire > 0 ? 2 : 1) * (p.stats.twinShot ? 0.8 : 1);
    p.fireCooldown = 1 / rate;
    // gentle aim assist toward the nearest target in a narrow cone
    this.dir.copy(p.fwd);
    const target = this.nearestTarget(p.pos, p.fwd, 0.968, 56);
    const guided = target && this.isBossTarget(target) ? target : null;
    if (target) {
      this.tmp.subVectors(target.pos, p.pos);
      if (target.vel) {
        // Account for the target closing in or moving away during the shot.
        const closing = ammo.speed + p.speed - this.tmp.dot(target.vel) / Math.max(0.01, this.tmp.length());
        this.tmp.addScaledVector(target.vel, this.tmp.length() / closing);
      }
      this.dir.copy(this.tmp).normalize();
    }
    const speed = ammo.speed + p.speed;
    const muzzle = this.tmp2.copy(p.pos).addScaledVector(p.fwd, 0.7);
    const fire = (off: number) => {
      this.tmp.copy(muzzle).addScaledVector(p.right, off);
      this.weapons.fire('player', this.tmp, this.dir, speed, ammo.damage, 1.3, ammo.color, guided, ammo.pierce ? 2 : 0, guided ? 9 : 0);
      this.shotsFired++;
    };
    if (p.stats.twinShot) { fire(0.28); fire(-0.28); } else fire(0);
    sound.play('shoot', 0.55);
  }

  private fireSwarm(p: Player) {
    this.homingCharges--;
    const picks: Homable[] = [];
    const cands: { t: Homable; d: number }[] = [];
    for (const e of this.enemies.all) {
      if (!e.alive) continue;
      this.tmp.subVectors(e.pos, p.pos);
      const d = this.tmp.length();
      const front = this.tmp.normalize().dot(p.fwd);
      cands.push({ t: e, d: d - front * 20 });
    }
    if (this.boss.alive && !this.boss.isDying) {
      if (!this.boss.podsAlive) cands.push({ t: this.boss, d: this.boss.pos.distanceTo(p.pos) - 10 });
      for (let i = 0; i < 4; i++) {
        if (this.boss.podHp[i] <= 0) continue;
        const pod = this.boss.targets[i];
        cands.push({ t: pod, d: pod.pos.distanceTo(p.pos) - 10 });
      }
    }
    cands.sort((a, b) => a.d - b.d);
    for (let i = 0; i < 3; i++) if (cands.length) picks.push(cands[i % cands.length].t);
    for (let i = 0; i < 3; i++) {
      this.dir.copy(p.fwd).addScaledVector(p.right, (i - 1) * 0.5);
      this.dir.y += 0.15;
      this.tmp.copy(p.pos).addScaledVector(p.right, (i - 1) * 0.6);
      this.weapons.fire('homing', this.tmp, this.dir, 30, 6, 3.6, 0xffffff, picks[i] ?? null, 0, 4);
    }
    sound.play('homing');
    this.hud.flashToast('PAPERCLIP SWARM: 3 TARGETS LOCKED', 1.2);
  }

  private isBossTarget(t: Homable) {
    return t === this.boss || this.boss.engines.some(engine => engine === t) || this.boss.targets.some(pod => pod === t);
  }

  /** Nearest live target (enemy or boss pod/hull) optionally inside a forward cone. */
  private nearestTarget(from: THREE.Vector3, fwd: THREE.Vector3 | null, minDot = -2, maxDist = 80): (Homable & { vel?: THREE.Vector3 }) | null {
    let best: (Homable & { vel?: THREE.Vector3 }) | null = null;
    let bestD = maxDist * maxDist;
    for (const e of this.enemies.all) {
      if (!e.alive) continue;
      const d2 = e.pos.distanceToSquared(from);
      if (d2 > bestD) continue;
      if (fwd) {
        this.tmp.subVectors(e.pos, from).normalize();
        if (this.tmp.dot(fwd) < minDot || this.world.segment(from, e.pos) < 1) continue;
      }
      bestD = d2;
      best = e;
    }
    const b = this.boss;
    if (!b.alive || b.isDying) return best;
    const centerDot = fwd ? this.tmp.subVectors(b.pos, from).normalize().dot(fwd) : 0;
    const centered = fwd && centerDot >= 0.95;
    // Aiming at the shielded fuselage should select a working launcher,
    // including when the wings extend outside the normal aim cone.
    let candidate: (Homable & { vel: THREE.Vector3 }) | null = null;
    let score = -Infinity;
    const targets = b.podsAlive ? b.targets : b.exposedTargets;
    for (const t of targets) {
      if (!t.alive) continue;
      const d2 = from.distanceToSquared(t.pos);
      if (d2 > maxDist * maxDist) continue;
      const dot = fwd ? this.tmp.subVectors(t.pos, from).normalize().dot(fwd) : 0;
      if (fwd && dot < (centered ? 0.52 : 0.948)) continue;
      const rank = fwd ? dot + (this.locked === t && b.podsAlive ? 0.03 : 0) : -d2;
      if (rank <= score || this.world.segment(from, t.pos, 0.05) < 1) continue;
      score = rank;
      candidate = t;
    }
    if (!candidate || !best) return candidate ?? best;
    if (!fwd) return candidate.pos.distanceToSquared(from) < bestD ? candidate : best;
    const enemyDot = this.tmp.subVectors(best.pos, from).normalize().dot(fwd);
    return Math.max(centerDot, score) >= enemyDot - 0.008 ? candidate : best;
  }

  private podDestroyed = (index: number) => {
    sound.play('podBoom');
    this.score += 400;
    const drop = this.boss.podWorld(index, this.tmp);
    drop.y = Math.max(8.6, drop.y - 1.6);
    this.pickups.spawn('repair', drop, 75);
    const left = this.boss.podsAlive;
    this.hud.flashToast(left === 0 ? 'GOLD ENGINES TAKE 2× DAMAGE!' :
      left === 2 ? 'RAGE MODE! FASTER ATTACKS' : 'POD DOWN! GREEN + FOR FULL REPAIR', 1.6);
  };

  private missileHitsPlane(rocket: Shot, p: Player, prev: THREE.Vector3) {
    if (missileContact(rocket, prev, p.pos, 0.49)) return true;
    // Follow the banked wing tips and the folded nose, not just the centre.
    const halfSpan = p.id === 'manta' ? 1.11 : p.id === 'glider' || p.id === 'falcon' || p.id === 'swift' ? 0.91 :
      p.id === 'stealth' || p.id === 'comet' ? 0.52 : 0.69;
    for (let i = -1; i <= 1; i++) {
      const offset = this.tmp.set(i * halfSpan, i ? 0.15 : 0, i ? -0.51 : p.id === 'glider' || p.id === 'manta' ? 0.42 : p.id === 'comet' ? 1.05 : 0.78);
      offset.applyQuaternion(p.model.body.quaternion).applyQuaternion(p.model.root.quaternion);
      this.tmp2.copy(offset).add(prev);
      offset.add(p.pos);
      if (missileContact(rocket, this.tmp2, offset, i ? 0.34 : 0.25)) return true;
    }
    return false;
  }

  private resolveHits(p: Player, prev = p.pos) {
    const pshots = [...this.weapons.shots.player, ...this.weapons.shots.homing];
    for (const s of pshots) {
      if (!s.active) continue;
      let consumed = false;
      for (const e of this.enemies.all) {
        if (!e.alive || s.lastHit === e) continue;
        if (segSphere(s.prev, s.pos, e.pos, e.radius + 0.52)) {
          this.shotsHit++;
          this.damageEnemy(e, s.damage, p);
          this.fx.emit('spark', s.pos, 4);
          if (s.pierce > 0) { s.pierce--; s.lastHit = e; } else { s.active = false; consumed = true; }
          break;
        }
      }
      if (consumed || !s.active) continue;
      const hit = this.boss.hitTest(s.prev, s.pos, 0.38);
      // A shot tracking an exposed wing pod can pass the hull's broad shield
      // bounds. It still has to reach the pod and cannot pass through scenery.
      const trackingPod = s.target?.alive && this.boss.targets.some(t => t === s.target);
      if (hit && !(hit.part === 'body' && trackingPod)) {
        this.shotsHit++;
        const r = this.boss.damage(hit, s.damage, this.fx, this.podDestroyed);
        if (r === 'shield') {
          this.fx.emit('spark', s.pos, 3);
          s.active = false;
          continue;
        }
        this.fx.emit(hit.part === 'body' ? 'paper' : 'spark', s.pos, hit.part === 'engine' ? 9 : 4);
        this.hud.hitMarker(r === 'dead');
        sound.play('hit', hit.part === 'pod' ? 0.7 : 0.45);
        this.score += hit.part === 'engine' ? 20 : hit.part === 'pod' ? 15 : 10;
        if (r === 'dead') {
          this.cut('crash', this.boss.pos);
          return;
        }
        s.active = false;
        continue;
      }
      // shoot down incoming rockets
      for (const r of this.weapons.shots.rocket) {
        if (!r.active) continue;
        if (missileContact(r, s.prev, s.pos, 0.19)) {
          r.active = false;
          s.active = false;
          this.fx.explosion(r.pos);
          this.score += 100;
          this.hud.flashToast('INTERCEPT +100', 0.65);
          sound.play('hit', 0.5);
          break;
        }
      }
    }
    // enemy fire vs player
    if (!p.alive || this.cinema.kind) return;
    if (this.triplePending && !this.enemies.aliveCount && !this.boss.alive && !this.waves.remainingToSpawn) {
      this.weapons.clear();
      return;
    }
    for (const list of [this.weapons.shots.enemy, this.weapons.shots.rocket]) {
      for (const s of list) {
        if (!s.active || s.pass === 'dodged') continue;
        if (s.kind === 'rocket' ? this.missileHitsPlane(s, p, prev) : segSphere(s.prev, s.pos, p.pos, 0.62)) {
          if (p.dodgeLeft > 0) {
            s.pass = 'dodged';
            s.target = null;
            this.fx.emit('dry', p.pos, 6);
            if (!this.perfect && p.dodgeLeft >= PLAYER.dodgeDuration - 0.3) {
              this.perfect = true;
              this.score += 150;
              this.hud.flashToast('PERFECT DODGE +150', 1);
              sound.play('glint');
            }
            continue;
          }
          s.active = false;
          // A tight cluster should not take a whole life in one frame.
          if (s.kind === 'rocket' && this.rocketGrace > 0) continue;
          const d = p.takeDamage(s.damage, false);
          if (d && s.kind === 'rocket') this.rocketGrace = 0.55;
          if (d > 0) {
            this.hud.damage();
            this.chase.kick(s.kind === 'rocket' ? 0.55 : 0.3);
            sound.play('playerHit', 0.8);
            if (s.kind === 'rocket') this.fx.explosion(s.pos);
            else this.fx.emit('paper', p.pos, 6);
          }
        } else if (s.pass === 'fresh' && !p.invuln && !p.dodgeLeft && p.integrity > 0) {
          // Only reward a close pass after the shot has gone by. Never pay twice.
          const before = this.tmp.subVectors(s.prev, prev);
          const after = this.tmp2.subVectors(s.pos, p.pos);
          const travel = this.dir.subVectors(after, before);
          if (before.dot(travel) < 0 && after.dot(travel) >= 0) {
            const closest = before.addScaledVector(travel, -before.dot(travel) / travel.lengthSq());
            if (closest.lengthSq() < (s.kind === 'rocket' ? 3.6 : 1.65)) {
              s.pass = 'near';
              if (this.missDelay > 0) continue;
              this.missDelay = 0.6;
              this.score += 50;
              this.chase.skim(closest.dot(p.right));
              this.hud.flashToast('NEAR MISS +50', 0.6);
              sound.play('whoosh', 0.68);
            }
          }
        }
      }
    }
  }

  private damageEnemy(e: Enemy, dmg: number, _p: Player) {
    if (!e.alive) return;
    e.hp -= dmg;
    e.flash = 0.15;
    if (e.hp <= 0) {
      this.killEnemy(e, true);
      this.hud.hitMarker(true);
    } else {
      this.hud.hitMarker(false);
      sound.play('hit', 0.45);
    }
  }

  private killEnemy(e: Enemy, reward: boolean) {
    this.enemies.kill(e);
    if (reward && this.player?.alive && this.player.integrity > 0 && !this.triplePending) {
      while (this.killTimes.length && this.time - this.killTimes[0] >= 5) this.killTimes.shift();
      this.killTimes.push(this.time);
      if (this.killTimes.length === 3) {
        this.killTimes.length = 0;
        this.triplePending = true;
      }
    }
    const finalHit = reward && !this.triplePending && this.waves.state === 'fighting' && !this.waves.remainingToSpawn &&
      !this.enemies.aliveCount && !this.boss.alive && this.player?.alive && this.player.integrity > 0;
    if (finalHit) this.cut('finish', e.pos, e);
    else {
      if (reward) this.fx.explosion(e.pos);
      this.fx.emit('paper', e.pos, 26);
      this.fx.emit(e.kind === 'dart' ? 'spark' : 'confetti', e.pos, 10);
      sound.play('crumple', 0.8);
    }
    if (!reward) return;
    const st = ENEMY_STATS[e.kind as EnemyKind];
    this.combo++;
    this.score += st.score * this.multiplier;
    this.scrapKills += st.scrap;
    this.kills[e.kind] = (this.kills[e.kind] ?? 0) + 1;
    if (e.golden) {
      this.scrapKills += 75;
      this.fx.emit('gold', e.pos, 45);
      this.hud.flashToast('GOLDEN DART +75 SCRAP', 1.6);
      sound.play('glint');
    }
    if (Math.random() < 0.16) {
      const k = PICKUP_KINDS[Math.floor(Math.random() * 4)];
      this.tmp.copy(e.pos);
      this.tmp.y = Math.max(3, this.tmp.y);
      if (!this.world.inside(this.tmp)) this.pickups.spawn(k, this.tmp, 14);
    }
  }

  private collect(k: PickupKind, p: Player) {
    if (k === 'tape' || k === 'repair') sound.play('repair');
    else if (k !== 'overdrive') sound.play('pickup');
    this.hud.flashToast(PICKUP_LABEL[k] + '!', 1.4);
    this.score += 50;
    switch (k) {
      case 'staple': p.rapidFire = 10; break;
      case 'homing': this.homingCharges = Math.min(3, this.homingCharges + 1); break;
      case 'repair': p.heal(p.maxIntegrity); this.fx.emit('tape', p.pos, 26); break;
      case 'tape': p.heal(45); this.fx.emit('tape', p.pos, 16); break;
      case 'overdrive': p.overdrive = 6; p.boost = p.boostMax; sound.play('boost'); break;
    }
  }

  private playerDown(p: Player) {
    this.killTimes.length = 0;
    this.triplePending = false;
    this.lives--;
    p.dodgeLeft = this.charge = this.combo = 0;
    if (this.boss.alive) {
      for (const rocket of this.weapons.shots.rocket) rocket.active = false;
    }
    p.alive = false;
    p.model.root.visible = false;
    this.fx.emit('paper', p.pos, 40);
    this.fx.emit('confetti', p.pos, 10);
    sound.play('crumple', 1.2);
    this.chase.kick(0.8);
    this.respawnTimer = 1.8;
    this.hud.message('CRUMPLED!', '', 1.4);
  }

  private finish() {
    this.running = false;
    this.bankScrap();
    const d = save.data;
    let best = false;
    if (this.practice) {
      this.scrapKills = this.scrapWaves = 0;
    } else if (this.mode === 'campaign') {
      if (this.score > d.best.campaign) { d.best.campaign = this.score; best = true; }
      if (this.victory) d.victories++;
    } else {
      if (this.score > d.best.endless) { d.best.endless = this.score; best = true; }
      d.best.endlessWave = Math.max(d.best.endlessWave, this.waves.wave);
    }
    if (!this.practice) save.write();
    this.onEnd({
      victory: this.victory,
      mode: this.mode,
      score: this.score,
      wave: this.waves.wave,
      kills: this.kills,
      bossKills: this.bossKills,
      scrapKills: this.scrapKills,
      scrapWaves: this.scrapWaves,
      scrapBonus: !this.practice && this.victory ? 250 : 0,
      accuracy: this.shotsFired ? this.shotsHit / this.shotsFired : 0,
      time: this.time,
      best,
    });
  }

  // ------------------------------------------------------------ test hooks (only wired with ?pptest)
  debug() {
    return {
      wet: () => this.player?.makeWet(),
      state: () => ({
        wet: this.player?.wet, speed: this.player?.speed, integrity: this.player?.integrity, pos: this.player?.pos.toArray(),
        carrier: this.boss.alive ? { pods: this.boss.podsAlive, warning: this.boss.warning,
          enginesExposed: !this.boss.podsAlive && !this.boss.isDying } : null,
        wave: this.waves.wave, waveState: this.waves.state, enemies: this.enemies.aliveCount, boss: this.boss.alive, score: this.score,
        scrapKills: this.scrapKills, shots: this.shotsFired, hits: this.shotsHit, lives: this.lives, over: this.over, running: this.running,
      }),
      teleportToFan: (i = 0) => {
        const t = this.office.tunnels.filter((x) => x.kind === 'fan')[i];
        if (!t || !this.player) return;
        this.player.pos.copy(t.origin).addScaledVector(t.dir, 3);
        this.player.yaw = Math.atan2(t.dir.x, t.dir.z);
        this.player.pitch = 0;
        t.cooldown = 0;
      },
      teleport: (x: number, y: number, z: number, yaw = 0) => { if (this.player) { this.player.pos.set(x, y, z); this.player.yaw = yaw; this.player.pitch = 0; } },
      killAll: () => { for (const e of this.enemies.all) if (e.alive) this.killEnemy(e, true); },
      skipToWave: (n: number) => { this.waves.wave = n - 1; this.waves.state = 'clear'; this.waves.timer = 0.1; for (const e of this.enemies.all) if (e.alive) this.killEnemy(e, false); },
      damageBoss: (n: number) => {
        if (!this.boss.alive) return;
        for (let i = 0; i < 4; i++) if (this.boss.podHp[i] > 0) this.boss.damage({ part: 'pod', index: i }, n, this.fx, this.podDestroyed);
        this.boss.damage({ part: 'body' }, n, this.fx, this.podDestroyed);
      },
      hurt: (n: number) => { if (this.player) { this.player.invuln = 0; this.player.takeDamage(n); } },
      aimAtNearest: () => {
        const p = this.player;
        const t = p && this.nearestTarget(p.pos, null);
        if (!p || !t) return false;
        this.tmp.subVectors(t.pos, p.pos).normalize();
        p.yaw = Math.atan2(this.tmp.x, this.tmp.z);
        p.pitch = Math.asin(this.tmp.y);
        return true;
      },
    };
  }
}
