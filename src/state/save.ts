// Persistent meta-progression in localStorage under a fixed key.
import { TRACKS, type TrackId, SKINS, PLANE_ORDER, type SkinId, PLANES, SAVE_KEY, UPGRADES, type GameMode, type PlaneId } from '../config';

export interface Settings {
  invertY: boolean;
  sensitivity: number; // 0.3 .. 2
  volume: number; // 0 .. 1
  music: boolean;
}

export interface SaveData {
  version: 1;
  scrap: number;
  unlocked: PlaneId[];
  selected: PlaneId;
  track: TrackId;
  ownedTracks: TrackId[];
  ownedSkins: SkinId[];
  equipped: Record<PlaneId, SkinId>;
  upgrades: { ammo: number; propulsion: number; armor: number };
  best: { campaign: number; endless: number; endlessWave: number };
  victories: number;
  mode: GameMode;
  settings: Settings;
}

function defaults(): SaveData {
  return {
    version: 1,
    scrap: 0,
    unlocked: ['dart'],
    selected: 'dart',
    track: 'office',
    ownedTracks: ['office'],
    ownedSkins: ['plain','dart'],
    equipped: { dart: 'plain', glider: 'plain', stealth: 'plain', heavy: 'plain', swift:'plain', manta:'plain', comet:'plain', falcon:'plain' },
    upgrades: { ammo: 0, propulsion: 0, armor: 0 },
    best: { campaign: 0, endless: 0, endlessWave: 0 },
    victories: 0,
    mode: 'campaign',
    settings: { invertY: false, sensitivity: 1, volume: 0.8, music: true },
  };
}

function storage(): Storage | null {
  try {
    const s = window.localStorage;
    const k = '__pp_probe';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

class SaveStore {
  // A local test flight never reads or writes the normal save.
  readonly testFleet = new URLSearchParams(location.search).has('fleet') &&
    (location.protocol === 'file:' || ['localhost','127.0.0.1','[::1]'].includes(location.hostname));
  data: SaveData;
  private listeners: (() => void)[] = [];

  constructor() {
    this.data = defaults();
    if (this.testFleet) {
      if (new URLSearchParams(location.search).get('fleet') === 'shop') {
        this.data.scrap = 30000;
        return;
      }
      this.data.unlocked = [...PLANE_ORDER];
      for (const id of PLANE_ORDER) {
        if (!this.data.ownedSkins.includes(id)) this.data.ownedSkins.push(id);
        this.data.equipped[id] = id;
      }
      return;
    }
    const s = storage();
    if (!s) return;
    try {
      const raw = s.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        const d = defaults();
        this.data = {
          ...d,
          ...parsed,
          upgrades: { ...d.upgrades, ...(parsed.upgrades ?? {}) },
          best: { ...d.best, ...(parsed.best ?? {}) },
          settings: { ...d.settings, ...(parsed.settings ?? {}) },
          version: 1,
        };
        this.data.ownedTracks = TRACKS.filter(t => !t.cost || parsed.ownedTracks?.includes(t.id)).map(t => t.id);
        if (!this.data.ownedTracks.includes(this.data.track)) this.data.track = 'office';
        this.data.ownedSkins = SKINS.filter(s => 'exclusive' in s ? s.id === 'dart' || parsed.unlocked?.includes(s.id) : !s.cost || parsed.ownedSkins?.includes(s.id)).map(s => s.id);
        this.data.equipped = d.equipped;
        for (const id of PLANE_ORDER) {
          const skin = parsed.equipped?.[id];
          if (skin && this.data.ownedSkins.includes(skin) && (!(skin in PLANES) || skin === id)) this.data.equipped[id] = skin;
        }
        this.data.unlocked = (this.data.unlocked ?? ['dart']).filter((p) => p in PLANES);
        if (!this.data.unlocked.includes('dart')) this.data.unlocked.unshift('dart');
        if (!this.data.unlocked.includes(this.data.selected)) this.data.selected = 'dart';
      }
    } catch {
      this.data = defaults();
    }
  }

  onChange(fn: () => void) {
    this.listeners.push(fn);
  }

  write() {
    const s = this.testFleet ? null : storage();
    if (s) {
      try {
        s.setItem(SAVE_KEY, JSON.stringify(this.data));
      } catch {
        /* storage full or blocked: keep playing */
      }
    }
    for (const l of this.listeners) l();
  }

  addScrap(n: number) {
    if (n <= 0) return;
    this.data.scrap += Math.round(n);
    this.write();
  }

  selectTrack(id: TrackId) {
    const track = TRACKS.find(t => t.id === id);
    if (!track) return;
    if (!this.data.ownedTracks.includes(id)) {
      if (this.data.scrap < track.cost) return;
      this.data.scrap -= track.cost;
      this.data.ownedTracks.push(id);
    }
    this.data.track = id;
    this.write();
  }

  equipSkin(id: SkinId) {
    const skin = SKINS.find(s => s.id === id);
    if (!skin || ('exclusive' in skin && (skin.id !== this.data.selected || !this.data.unlocked.includes(skin.id)))) return;
    if (!this.data.ownedSkins.includes(id)) {
      if (this.data.scrap < skin.cost) return;
      this.data.scrap -= skin.cost;
      this.data.ownedSkins.push(id);
    }
    this.data.equipped[this.data.selected] = id;
    this.write();
  }

  buyPlane(id: PlaneId): boolean {
    const cost = PLANES[id].cost;
    if (this.data.unlocked.includes(id) || this.data.scrap < cost) return false;
    this.data.scrap -= cost;
    this.data.unlocked.push(id);
    this.data.ownedSkins.push(id);
    this.data.equipped[id] = id;
    this.data.selected = id;
    this.write();
    return true;
  }

  nextUpgradeCost(track: 'ammo' | 'propulsion' | 'armor'): number | null {
    const t = UPGRADES.find((u) => u.id === track)!;
    const lvl = this.data.upgrades[track];
    return lvl + 1 < t.levels.length ? t.levels[lvl + 1].cost : null;
  }

  buyUpgrade(track: 'ammo' | 'propulsion' | 'armor'): boolean {
    const cost = this.nextUpgradeCost(track);
    if (cost == null || this.data.scrap < cost) return false;
    this.data.scrap -= cost;
    this.data.upgrades[track] += 1;
    this.write();
    return true;
  }
}

export const save = new SaveStore();
