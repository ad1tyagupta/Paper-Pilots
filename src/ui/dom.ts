// Tiny DOM helpers + SVG icons for the cardboard UI.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/** Writes textContent only when it changes (no layout churn every frame). */
export function setText(e: HTMLElement, s: string) {
  if (e.textContent !== s) e.textContent = s;
}
export function setShown(e: HTMLElement, on: boolean) {
  const hidden = e.classList.contains('hidden');
  if (on === hidden) e.classList.toggle('hidden', !on);
}

const PLANE_PATHS: Record<string, string> = {
  dart: 'M3 14 27 4 61 29 21 23 18 29 15 19Z M15 19 61 29 26 12 3 14 M21 23 61 29',
  glider: 'M4 19 4 9 10 16 28 9 31 2 36 7 58 23 52 29 10 24Z M10 16 52 29 M28 9 58 23 M4 19 10 24',
  stealth: 'M3 18 16 13 15 3 27 11 32 9 35 2 40 11 61 30 29 23 20 27 17 21Z M16 13 61 30 27 11 M29 23 61 30',
  swift: 'M2 10 18 15 26 4 59 27 25 21 7 28 13 18Z M18 15 59 27 13 18',
  manta: 'M1 15 21 5 32 3 60 24 48 28 15 26 9 21 4 22Z M1 15 60 24 21 5 M15 26 60 24',
  comet: 'M2 12 19 12 20 3 25 13 63 29 10 19 5 25Z M2 12 63 29 25 13',
  falcon: 'M2 15 8 6 13 14 26 9 28 1 35 11 59 28 25 25 13 27Z M8 6 17 19 59 28 26 9 M13 27 17 19',
  heavy: 'M4 16 27 4 59 23 59 29 18 26 4 21Z M4 16 18 21 59 23 29 14 10 14 M18 21 18 26',
};
export function planeSvg(kind: string, fill = '#fbf8f0') {
  return `<svg viewBox="0 0 64 44"><path fill="#be905e" stroke="#422d1c" d="M14 37 30 31 46 36 29 42Z M23 36 28 16 33 17 35 37Z"/><path d="${PLANE_PATHS[kind] ?? PLANE_PATHS.dart}" fill="${fill}" stroke="#2a1f17" stroke-width="2" stroke-linejoin="round"/></svg>`;
}

export const ICONS = {
  heart: `<svg viewBox="0 0 64 64"><path fill="#fff6e0" d="M1 3 63 1 62 50 51 63 2 61Z"/><path fill="#cfb999" d="M51 63 49 49 62 50Z"/><path d="M32 52 C14 40 10 30 12 22 C14 14 26 12 32 22 C38 12 50 14 52 22 C54 30 50 40 32 52 Z" fill="#e04a3a" stroke="#2a1f17" stroke-width="3" stroke-linejoin="round"/></svg>`,
  plane: `<svg viewBox="0 0 64 64"><path fill="#fff6e0" d="M1 3 63 1 62 50 51 63 2 61Z"/><path fill="#cfb999" d="M51 63 49 49 62 50Z"/><path d="M8 38 L56 12 L36 54 L30 40 Z M30 40 L56 12" fill="#fffaf0" stroke="#2a1f17" stroke-width="3" stroke-linejoin="round"/></svg>`,
  ammo: `<svg viewBox="0 0 64 64"><path fill="#fff6e0" d="M1 3 63 1 62 50 51 63 2 61Z"/><path fill="#cfb999" d="M51 63 49 49 62 50Z"/><path d="M9 43 21 40 33 20 54 9 47 30 26 44 22 56 18 47Z M33 20 47 30 M21 40 26 44 M18 47 39 25" fill="#c8ced4" stroke="#2a1f17" stroke-width="3"/><path d="M44 20 L52 12" stroke="#c9362a" stroke-width="5"/></svg>`,
  propulsion: `<svg viewBox="0 0 64 64"><path fill="#fff6e0" d="M1 3 63 1 62 50 51 63 2 61Z"/><path fill="#cfb999" d="M51 63 49 49 62 50Z"/><path fill="none" stroke="#ba6d33" stroke-width="5" d="M32 32C54 30 59 15 50 11S33 15 32 32C11 32 5 48 14 53S30 47 32 32Z"/><path stroke="#44362a" stroke-width="3" d="M22 28 35 41M25 24 39 38M29 21 43 35"/></svg>`,
  armor: `<svg viewBox="0 0 64 64"><path fill="#fff6e0" d="M1 3 63 1 62 50 51 63 2 61Z"/><path fill="#cfb999" d="M51 63 49 49 62 50Z"/><path d="M32 8 L52 16 L50 38 Q44 52 32 58 Q20 52 14 38 L12 16 Z" fill="#d9d4c8" stroke="#2a1f17" stroke-width="3"/><path d="M32 8 L32 58" stroke="#2a1f17" stroke-width="2"/></svg>`,
};
