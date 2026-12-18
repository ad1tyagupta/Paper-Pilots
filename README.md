# Paper Pilots: Office Dogfight

A papercraft 3D dogfight for OpenGame Game Jam #1. Vite + Three.js (WebGL) + TypeScript; builds to static files with `index.html` at the root of `dist/`.

## Run

```bash
npm install
npm run offline  # optional, creates Paper-Pilots-Offline.html
npm run dev
npm run build    # type-check + production build into dist/
```

`./Paper Pilots/` is a read-only staging folder (source packs and the art-direction JPEGs). It is never copied into `public/` or `dist/`.

The ready-to-use assets are included. Vercel can build with `npm run build` and serve `dist`. Open `Paper-Pilots-Offline.html` to play without a server.

For a local test, open `http://localhost:5173/?fleet` after starting the development server. All eight signature skins are equipped and changes last only until reload.

## Controls

Mouse steers (click to lock the cursor) · Left-click/Space fire · Right-click/Shift rubber-band boost · E ultimate dodge after 12 seconds of damage-free combat · C chase view · Enter skip cinematic · W/S throttle · Q paperclip swarm · P/Esc pause.

## Code map

- `src/scene/` — renderer + lighting, textures, materials, office arena, hangar, effects, procedural models (`models/`)
- `src/flight/` — input, player flight model, chase camera, projectiles
- `src/enemies/` — rival planes and drones, the Cardboard Carrier boss, wave director
- `src/game/` — run orchestration, collision, hazards (coffee, fans, vents), pickups
- `src/ui/` — HUD and menus (pure CSS cardboard + masking tape)
- `src/audio/soundManager.ts` — optional ElevenLabs `.mp3` files in `public/assets/audio/`, procedural Web Audio fallback
- `src/state/save.ts` — localStorage meta-progression (`paper-pilots-save`)

## Optional audio

Drop any of `announcer_start.mp3`, `announcer_wet.mp3`, `announcer_dried.mp3`, `announcer_boss.mp3`, `announcer_victory.mp3`, `sfx_shoot.mp3`, `sfx_hit.mp3`, `sfx_fan.mp3`, `sfx_splash.mp3`, `bgm_office.mp3` into `public/assets/audio/` and rebuild. Missing files are never requested.

## OpenGame

```bash
opengame check . --build --json
opengame deploy . --json   # private preview; ask the creator first
```

Debug hooks are only attached with `?pptest` in the URL; `?fps` shows a frame counter.
