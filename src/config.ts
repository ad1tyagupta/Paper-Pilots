// Tunable game data. Gameplay systems read from here so balance can be
// adjusted without touching code paths.

export type PlaneId = 'dart' | 'glider' | 'stealth' | 'heavy' | 'swift' | 'manta' | 'comet' | 'falcon';
export type GameMode = 'campaign' | 'endless';
export type EnemyKind = 'dart' | 'glider' | 'drone' | 'minion';
export type PickupKind = 'staple' | 'homing' | 'tape' | 'overdrive' | 'repair';

export interface PlaneStats {
  id: PlaneId;
  name: string;
  blurb: string;
  cost: number;
  speed: number; // cruise speed, units/s
  turn: number; // yaw/pitch rate multiplier
  bulletDamage: number;
  integrity: number; // max fold integrity
  twinShot: boolean;
  wetPenaltyScale: number; // 1 = full 55% penalty
  lift: number;
}

export const PLANES: Record<PlaneId, PlaneStats> = {
  dart: { id: 'dart', name: 'Classic Dart', blurb: 'Balanced starter. Folded by every intern.', cost: 0, speed: 12, turn: 1.0, integrity: 100, bulletDamage: 20, twinShot: false, wetPenaltyScale: 1, lift: 1 },
  glider: { id: 'glider', name: 'Wide Glider', blurb: 'High lift, tight turns, shrugs off wet drag.', cost: 800, speed: 10.8, turn: 1.28, integrity: 95, bulletDamage: 21, twinShot: false, wetPenaltyScale: 0.7, lift: 1.35 },
  stealth: { id: 'stealth', name: 'Stealth Fold', blurb: 'Fast twin-shot origami. Thin armor.', cost: 1600, speed: 14.4, turn: 1.08, integrity: 70, bulletDamage: 24, twinShot: true, wetPenaltyScale: 1, lift: 0.95 },
  heavy: { id: 'heavy', name: 'Heavy Cardstock', blurb: 'Huge Fold Integrity, 40% coffee resistance.', cost: 2500, speed: 11, turn: 0.86, integrity: 165, bulletDamage: 10, twinShot: false, wetPenaltyScale: 0.6, lift: 1 },
  swift: { id:'swift', name:'Swift', blurb:'Forked tail. Sharpest turns in the fleet.', cost:1200, speed:12.6, turn:1.52, integrity:80, bulletDamage:23, twinShot:false, wetPenaltyScale:1, lift:1.19 },
  manta: { id:'manta', name:'Manta', blurb:'Wide wings. Resists 70% of wet drag.', cost:2100, speed:10.2, turn:1.13, integrity:125, bulletDamage:15, twinShot:false, wetPenaltyScale:.3, lift:1.55 },
  comet: { id:'comet', name:'Comet', blurb:'Fastest racer. Needs room to turn.', cost:2700, speed:17, turn:.91, integrity:85, bulletDamage:22, twinShot:false, wetPenaltyScale:1, lift:.92 },
  falcon: { id:'falcon', name:'Twin Falcon', blurb:'Armored twin shots. Slower turns.', cost:3400, speed:11.8, turn:.94, integrity:130, bulletDamage:15, twinShot:true, wetPenaltyScale:.88, lift:1.05 },
};
export const PLANE_ORDER: PlaneId[] = ['dart', 'glider', 'stealth', 'heavy', 'swift', 'manta', 'comet', 'falcon'];

export interface AmmoLevel { name: string; damage: number; rate: number; speed: number; color: number; pierce: boolean }
export const AMMO_LEVELS: AmmoLevel[] = [
  { name: 'Paper Pellets', damage: 1, rate: 7.5, speed: 48, color: 0xf4efe2, pierce: false },
  { name: 'Paper Bullets', damage: 1.45, rate: 9, speed: 56, color: 0xd6e6f2, pierce: false },
  { name: 'Cardstock Bullets', damage: 2.1, rate: 10, speed: 62, color: 0xe86a52, pierce: true },
];

export interface UpgradeTrack { id: 'ammo' | 'propulsion' | 'armor'; name: string; levels: { name: string; cost: number; desc: string }[] }
export const UPGRADES: UpgradeTrack[] = [
  {
    id: 'ammo', name: 'Ammo', levels: [
      { name: 'Paper Pellets', cost: 0, desc: 'Spitballs. Classic.' },
      { name: 'Paper Bullets', cost: 500, desc: 'Tightly rolled. +45% damage, faster fire' },
      { name: 'Cardstock Bullets', cost: 1200, desc: '+110% damage, pierce targets' },
    ],
  },
  {
    id: 'propulsion', name: 'Propulsion', levels: [
      { name: 'Stock Fold', cost: 0, desc: 'No rubber band yet' },
      { name: 'Rubber-Band Boost I', cost: 400, desc: '+8% speed, bigger boost tank' },
      { name: 'Rubber-Band Boost II', cost: 900, desc: '+16% speed, faster recharge' },
      { name: 'Rubber-Band Boost III', cost: 1800, desc: '+24% speed, max twang' },
    ],
  },
  {
    id: 'armor', name: 'Armor', levels: [
      { name: 'Copy Paper', cost: 0, desc: 'Standard 80gsm' },
      { name: 'Cardstock Fold I', cost: 450, desc: '-12% ram damage' },
      { name: 'Cardstock Fold II', cost: 1000, desc: '-24% ram damage' },
      { name: 'Cardstock Fold III', cost: 1800, desc: '-35% ram damage, +20 integrity' },
    ],
  },
];

export const ENEMY_STATS = {
  dart: { hp: 4, scrap: 10, score: 100, radius: 0.85 },
  glider: { hp: 6, scrap: 14, score: 150, radius: 0.95 },
  drone: { hp: 8, hoverSpeed: 4.8, scrap: 12, score: 125, radius: 0.85 },
  minion: { hp: 3, hoverSpeed: 5.6, scrap: 5, score: 60, radius: 0.7 },
};

export const BOSS = { bodyHp: 260, podHp: 34, scrap: 300, score: 5000 };

export interface WaveSpec { dart: number; glider: number; drone: number; boss?: boolean }
export const CAMPAIGN_WAVES: WaveSpec[] = [
  { dart: 4, glider: 0, drone: 0 },
  { dart: 3, glider: 0, drone: 3 },
  { dart: 3, glider: 3, drone: 2 },
  { dart: 5, glider: 3, drone: 4 },
  { dart: 0, glider: 0, drone: 0, boss: true },
];

export function endlessWave(n: number): WaveSpec {
  // n is 1-based. Every 5th wave brings the Carrier back.
  if (n % 5 === 0) return { dart: Math.min(2 + Math.floor(n / 5), 6), glider: Math.floor(n / 10), drone: 0, boss: true };
  const budget = 4 + n * 1.6;
  const dart = Math.round(budget * 0.45);
  const glider = n >= 3 ? Math.round(budget * 0.25) : 0;
  const drone = n >= 2 ? Math.max(1, Math.round(budget * 0.3)) : 0;
  return { dart: Math.min(dart, 12), glider: Math.min(glider, 8), drone: Math.min(drone, 8) };
}

export const WORLD = {
  minX: -70, maxX: 70, minZ: -50, maxZ: 50, floor: 0, ceiling: 16.5,
};

export const PLAYER = {
  lives: 3,
  boostMax: 100,
  boostDrain: 34,
  boostRegen: 16,
  wetSpeedCut: 0.55,
  wetLiftCut: 0.55,
  wetAutoDry: 22, // seconds until paper air-dries on its own
  dodgeCharge: 12,
  dodgeDuration: 2,
  invulnRespawn: 2.5,
};

export const TRACKS = [
  { id:'office', name:'Office Groove', cost:0, style:'Original · Pencil taps and marimba' },
  { id:'night', name:'Night Shift', cost:850, style:'Synthwave · Pulsing bass' },
  { id:'sky', name:'Sunday Skies', cost:1250, style:'Swing · Bright keys and brushes' },
] as const;
export type TrackId = typeof TRACKS[number]['id'];

export const SKINS = [
  { id: 'plain', name: 'Original', cost: 0, swatch: '#fff9ea' },
  { id: 'airmail', name: 'Air Mail', cost: 300, swatch: 'repeating-linear-gradient(125deg,#ba3431 0 5px,#fff6df 5px 9px,#204c85 9px 14px,#fff6df 14px 18px)' },
  { id: 'blueprint', name: 'Blueprint', cost: 500, swatch: 'repeating-linear-gradient(90deg,#9bceee 0 1px,transparent 1px 7px),repeating-linear-gradient(#9bceee 0 1px,#225c99 1px 7px)' },
  { id: 'sunset', name: 'Sunset', cost: 700, swatch: 'linear-gradient(#ffc449,#f55738 52%,#692661 53%,#311c56)' },
  { id: 'jade', name: 'Jade Waves', cost: 900, swatch: 'repeating-radial-gradient(circle at 50% 100%,#086354 0 4px,#ffe096 4px 5px)' },
  { id:'race', name:'Photo Finish', cost:400, swatch:'repeating-conic-gradient(#111 0 25%,ivory 0 50%) 0 0/12px 12px' },
  { id:'lemon', name:'Citrus Pop', cost:550, swatch:'radial-gradient(#ffad00 30%,ivory 32% 42%,#059778 44%)' },
  { id:'tiger', name:'Tiger Stripe', cost:650, swatch:'repeating-linear-gradient(65deg,#241617 0 4px,#ff8821 4px 13px)' },
  { id:'frost', name:'Polar Glass', cost:750, swatch:'linear-gradient(45deg,#0562aa,#d8ffff,#3ccaff)' },
  { id:'berry', name:'Cherry Check', cost:850, swatch:'repeating-conic-gradient(#b20b47 0 25%,#ffd0cd 0 50%) 0 0/15px 15px' },
  { id:'circuit', name:'Live Wire', cost:1000, swatch:'repeating-linear-gradient(120deg,#052239 0 6px,#11f3cd 6px 8px)' },
  { id:'koi', name:'Koi Pond', cost:1150, swatch:'radial-gradient(#e73824 30%,#ffebc7 32% 56%,#172339 57%)' },
  { id:'cosmos', name:'Stardust', cost:1300, swatch:'linear-gradient(140deg,#10204f,#ab55e0,#0b0831)' },
  { id:'viper', name:'Venom', cost:1450, swatch:'repeating-radial-gradient(#142719 0 4px,#b5f925 4px 6px)' },
  { id:'deco', name:'Midnight Gold', cost:1650, swatch:'repeating-linear-gradient(45deg,#141119 0 5px,#ffc354 5px 7px)' },
  { id:'dart', name:'Red Baron', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#ae172e 45%,#ffecd1 46% 55%,#ae172e 56%)' },
  { id:'glider', name:'Cirrus', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#3187ce 45%,#cbffff 46% 55%,#3187ce 56%)' },
  { id:'stealth', name:'Eclipse', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#100e25 45%,#ffc758 46% 55%,#100e25 56%)' },
  { id:'heavy', name:'Brass Guard', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#22433d 45%,#d49852 46% 55%,#22433d 56%)' },
  { id:'swift', name:'Sakura', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#80305e 45%,#ffd5db 46% 55%,#80305e 56%)' },
  { id:'manta', name:'Deep Tide', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#013669 45%,#2cffca 46% 55%,#013669 56%)' },
  { id:'comet', name:'Afterburn', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#940f25 45%,#ffb324 46% 55%,#940f25 56%)' },
  { id:'falcon', name:'Royal Crest', exclusive:true, cost:0, swatch:'linear-gradient(125deg,#29238c 45%,#ffe28d 46% 55%,#29238c 56%)' },
] as const;
export type SkinId = typeof SKINS[number]['id'];

export const SAVE_KEY = 'paper-pilots-save';
