// Boot, screen flow (Hangar -> Flight -> Results) and the render loop.
import './ui/styles.css';
import * as THREE from 'three';
import { og } from '@opengamehq/sdk';
import { PLANE_ORDER, WORLD, type GameMode, type PlaneId } from './config';
import { sound } from './audio/soundManager';
import { Input } from './flight/input';
import { CollisionWorld } from './game/collision';
import { Game } from './game/game';
import { sheetPrint } from './scene/prints';
import { buildHangar } from './scene/hangar';
import { makeMaterials, playerPaperMaterial } from './scene/materials';
import { PLANE_COLORS } from './scene/models/planes';
import { buildOffice } from './scene/office';
import { buildOutside, makeSky } from './scene/outside';
import { loadProps } from './scene/props';
import { upgradeProps } from './scene/models/realProps';
import { addOfficeLights, createRenderer, resizeRenderer, setupEnvironment } from './scene/renderer';
import { loadTextures } from './scene/textures';
import { save } from './state/save';
import { Hud } from './ui/hud';
import { theater } from './ui/theater';
import { Menus } from './ui/menus';
import { el } from './ui/dom';

// Start the OpenGame handshake first; never block loading on it (it never rejects).
const started = og.init();

const params = new URLSearchParams(location.search);
const practice = params.has('boss');
const bootBar = document.getElementById('bootbar') as HTMLElement | null;
const bootMsg = document.getElementById('bootmsg') as HTMLElement | null;
function progress(f: number, msg: string) {
  if (bootBar) bootBar.style.width = `${Math.round(f * 100)}%`;
  const pct = document.getElementById('bootpct');
  if (pct) pct.textContent = Math.round(f * 100) + '%';
  if (bootMsg) bootMsg.textContent = msg;
}

type Screen = 'hangar' | 'flight' | 'results' | 'theater';

async function boot() {
  const app = document.getElementById('app')!;
  // The standalone download supplies the same local files as embedded URLs.
  const files = window.paperFiles;
  if (files) THREE.DefaultLoadingManager.setURLModifier(url => files[url] ?? url);
  const renderer = createRenderer(app);
  const input = new Input(renderer.domElement);

  progress(0.1, 'Cutting cardboard…');
  const tex = await loadTextures((f) => progress(0.1 + f * 0.3, 'Cutting cardboard…'));
  const mats = makeMaterials(tex);
  const props = await loadProps((f) => progress(0.4 + f * 0.4, 'Moving office furniture…'));
  upgradeProps(props, tex);
  progress(0.85, 'Folding planes…');

  const playerMats = {} as Record<PlaneId, THREE.MeshPhysicalMaterial>;
  for (const id of PLANE_ORDER) playerMats[id] = playerPaperMaterial(tex, PLANE_COLORS[id], id === 'dart');

  // ---- office scene
  const officeScene = new THREE.Scene();
  officeScene.background = makeSky();
  officeScene.fog = new THREE.Fog(0xbeb8ad, 37, 230);
  officeScene.add(buildOutside(WORLD.minX));
  addOfficeLights(officeScene);
  const world = new CollisionWorld();
  const office = buildOffice(mats, props, world);
  officeScene.add(office.group);

  // ---- hangar scene
  const hangar = buildHangar(mats, tex, props, playerMats);
  hangar.setPlane(save.data.selected);

  const envReady = setupEnvironment(renderer, [officeScene, hangar.scene]);

  // ---- UI
  const uiRoot = el('div', 'ui-root');
  document.body.append(uiRoot);
  const hud = new Hud(uiRoot);
  const game = new Game(officeScene, office, world, mats, tex, playerMats, hud, input);
  let screen: Screen = 'hangar';
  let pendingWarm = false;

  const pause = () => {
    if (screen !== 'flight' || game.paused || game.over || !game.running) return;
    game.paused = true;
    input.releaseAll();
    input.enabled = false;
    input.exitLock();
    menus.showPause(true);
    sound.setPaused(true);
  };
  const resume = () => {
    if (!game.paused) return;
    menus.showPause(false);
    game.paused = false;
    input.centerSteering();
    input.enabled = true;
    input.requestLock();
    sound.setPaused(false);
    sound.unlock();
  };
  const fly = (mode: GameMode) => {
    sound.unlock();
    sound.play('click');
    menus.showHangar(false);
    menus.showResults(null);
    menus.showPause(false);
    hud.setFps(params.has('fps') ? '' : null);
    input.centerSteering();
    const selected = save.data.selected;
    game.start(mode, selected, practice);
    input.enabled = true;
    input.requestLock();
    screen = 'flight';
  };
  const toHangar = () => {
    game.stop();
    game.paused = false;
    input.enabled = false;
    input.exitLock();
    sound.setPaused(false);
    menus.showPause(false);
    menus.showResults(null);
    menus.showHangar(true);
    hangar.setPlane(save.data.selected);
    screen = 'hangar';
    if (pendingWarm) {
      pendingWarm = false;
      game.warmup(renderer);
    }
  };
  const applySettings = () => {
    sound.setVolume(save.data.settings.volume);
    sound.setTrack(save.data.track);
    sound.setMusic(save.data.settings.music);
  };

  const reel = theater(uiRoot, kind => {
    sound.unlock();
    screen = 'theater';
    menus.showHangar(false);
    game.preview(kind);
    game.update(1/60);
    renderer.render(officeScene, game.chase.camera);
    // Don't count time spent preparing the first frame against a short preview.
    last = performance.now();
  }, toHangar);

  const menus = new Menus(uiRoot, {
    listen: track => { sound.setTrack(track); sound.setMusic(true); sound.startMusic(); },
    practice,
    fly,
    selectPlane: (id, skin) => {
      playerMats[id].userData.ink.value = sheetPrint(skin);
      hangar.setPlane(id);
    },
    resume,
    quit: toHangar,
    retry: () => fly(game.mode),
    settingsChanged: applySettings,
    click: () => { sound.unlock(); sound.play('click'); },
    audioCredit: () =>
      sound.usingElevenLabs
        ? 'Voice lines and sound effects generated with <b>ElevenLabs</b>; everything else is procedural Web Audio synthesis.'
        : 'Procedural Web Audio synthesis (no audio files). Optional ElevenLabs clips are used automatically when present.',
  });
  game.onEnd = (summary) => {
    input.enabled = false;
    input.exitLock();
    input.releaseAll();
    screen = 'results';
    hud.clearFx();
    menus.showResults(summary);
  };
  applySettings();

  // pointer lock lost mid-flight (Esc, alt-tab) pauses the run
  let hadLock = false;
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === renderer.domElement;
    if (!locked && hadLock && screen === 'flight' && !game.paused) pause();
    hadLock = locked;
  });
  window.addEventListener('blur', () => pause());
  renderer.domElement.addEventListener('mousedown', () => {
    if (screen === 'flight' && !game.paused && !input.locked) input.requestLock();
  });

  // first user gesture unlocks audio and starts the office groove
  const unlockOnce = () => {
    sound.unlock();
    if (save.data.settings.music) sound.startMusic();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce);
  window.addEventListener('keydown', unlockOnce);

  // OpenGame host: honour pause and mute
  og.onPause((p) => {
    if (screen === 'theater') game.paused = p;
    else if (p) pause();
    sound.setPaused(p || game.paused);
  });
  og.audio.onHostMute((m) => sound.setHostMuted(m));

  // ---- resize
  let quality = 1;
  let sampleTime = 0, sampleFrames = 0, slowWindows = 0, atThirty = 0;
  const onResize = () => {
    const { w, h } = resizeRenderer(renderer, quality);
    game.chase.camera.aspect = w / h;
    game.chase.camera.updateProjectionMatrix();
    hangar.resize(w, h);
    if (screen === 'results' || (screen === 'flight' && game.paused)) {
      office.cull(game.chase.camera);
      renderer.render(officeScene, game.chase.camera);
    }
    game.fx.setViewportHeight(renderer.domElement.height, game.chase.camera.fov);
  };
  window.addEventListener('resize', onResize);
  onResize();

  // ---- compile every shader before the first interactive frame
  progress(0.95, 'Warming up the copier…');
  renderer.render(officeScene, game.chase.camera);
  game.warmup(renderer);
  renderer.compile(hangar.scene, hangar.camera);
  void envReady.then(() => {
    // new environment map = new shader variants: rebuild them now, while in the menu
    if (screen === 'hangar') {
      game.warmup(renderer);
      renderer.compile(hangar.scene, hangar.camera);
    } else pendingWarm = true;
  });

  // ---- loop
  let last = performance.now();
  let t = 0;
  let firstFrame = true;
  let fpsAcc = 0, fpsFrames = 0, worst = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.05, raw);
    if (screen === 'flight') {
      if (!game.paused) {
        if (input.pausePressed) {
          input.pausePressed = false;
          pause();
        } else {
          game.update(game.shot ? raw : dt);
        }
        renderer.render(officeScene, game.chase.camera);
        // Reduce only 3D resolution after sustained slow frames, never the HUD.
        if (!game.paused && raw < 0.25 && quality > 0.7) {
          sampleTime += raw;
          sampleFrames++;
          if (Math.abs(raw - 1 / 30) < 0.003) atThirty++;
          if (sampleTime >= 2) {
            // A steady browser-imposed 30 Hz limit does not improve at lower resolution.
            const capped = atThirty > sampleFrames * 0.88;
            slowWindows = !capped && sampleFrames / sampleTime < 50 ? slowWindows + 1 : 0;
            if (slowWindows >= 2) {
              quality = Math.max(0.7, quality - 0.15);
              onResize();
              slowWindows = 0;
            }
            sampleTime = sampleFrames = atThirty = 0;
          }
        }
      } else if (input.pausePressed) input.pausePressed = false;
      fpsAcc += raw; fpsFrames++; worst = Math.max(worst, raw);
      if (fpsAcc > 0.5 && params.has('fps')) {
        const i = renderer.info.render;
        hud.setFps(`${Math.round(fpsFrames / fpsAcc)} fps · worst ${(worst * 1000).toFixed(1)}ms · ${i.calls} draws · ${(i.triangles / 1000).toFixed(0)}k tris`);
        fpsAcc = 0; fpsFrames = 0; worst = 0;
      }
    } else if (screen === 'theater') {
      if (reel.playing && !game.paused) {
        game.update(raw);
        if (game.shot) renderer.render(officeScene, game.chase.camera);
        else reel.next();
      }
    } else if (screen === 'hangar') {
      t += dt;
      hangar.update(dt, t);
      renderer.render(hangar.scene, hangar.camera);
    }
    if (firstFrame) {
      firstFrame = false;
      progress(1,'Cleared for takeoff');
      const bootEl = document.getElementById('boot');
      if (bootEl) {
        bootEl.style.opacity = '0';
        setTimeout(() => {
          bootEl.remove();
          const clip = params.get('cinema');
          if (clip && screen === 'hangar') reel.direct(clip);
        }, 400);
      }
      // the hangar is interactive from this frame on
      void started.then(() => og.ready());
    }
  });

  if (params.has('cinema') && !params.get('cinema')) reel.open();
  Object.assign(window, {
    render_game_to_text: () => JSON.stringify({
      screen, cutscene: game.shot, paused: game.paused, ...game.debug().state(),
      axes: 'Y up, X and Z across the office', direction: game.player?.fwd.toArray(),
      rivals: game.enemies.all.filter(e => e.alive).map(e => [e.kind,...e.pos.toArray()]),
    }),
  });
  if (params.has('pptest')) {
    Object.assign(window, { advanceTime(ms: number) {
      if (!game.running || game.paused) return;
      for (let i=0;i<Math.round(ms*.06);i++) {
        game.update(1/60);
        if (screen === 'theater' && !game.shot) { reel.next(); break; }
      }
      renderer.render(officeScene, game.chase.camera);
    } });
    (window as unknown as Record<string, unknown>).__pp = {
      game,
      debug: game.debug(),
      fly,
      toHangar,
      pause,
      resume,
      screen: () => screen,
      save,
      renderer,
      menus,
    };
  }
}

boot().catch((e) => {
  console.error(e);
  progress(1, 'Something got crumpled while loading. Please reload.');
});
