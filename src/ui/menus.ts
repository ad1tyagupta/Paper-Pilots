// Cutting-Mat Hangar overlay, pause, results, settings, controls and credits.
import { TRACKS, type TrackId, SKINS, type SkinId, PLANE_ORDER, PLANES, UPGRADES, type GameMode, type PlaneId } from '../config';
import { save } from '../state/save';
import { el, ICONS, planeSvg, setShown } from './dom';

export interface MenuCallbacks {
  practice: boolean;
  listen(track: TrackId): void;
  fly(mode: GameMode): void;
  selectPlane(id: PlaneId, skin: SkinId): void;
  resume(): void;
  quit(): void;
  retry(): void;
  settingsChanged(): void;
  click(): void;
  audioCredit(): string;
}

export interface RunSummary {
  victory: boolean;
  mode: GameMode;
  score: number;
  wave: number;
  kills: Record<string, number>;
  bossKills: number;
  scrapKills: number;
  scrapWaves: number;
  scrapBonus: number;
  accuracy: number;
  time: number;
  best: boolean;
}

const PLANE_FILL: Record<PlaneId, string> = { dart: '#fbf8f0', glider: '#e9f1f7', stealth: '#6a6d78', heavy: '#e6d6b4', swift:'#ffe1ef', manta:'#b6ebed', comet:'#ffd6a9', falcon:'#cec6fa' };

export class Menus {
  hangar: HTMLDivElement;
  private preview: PlaneId | null = null;
  private fleet = 0;
  private page = el('button','btn small fleet');
  private planesEl: HTMLDivElement;
  private prints = el('div', 'card interactive prints');
  private planeInfo: HTMLDivElement;
  private upgradesEl: HTMLDivElement;
  private scrapEl: HTMLDivElement;
  private modeBtns: HTMLButtonElement[] = [];
  private flyBtn: HTMLButtonElement;
  private pauseBg: HTMLDivElement;
  private resultsBg: HTMLDivElement;
  private resultsBody: HTMLDivElement;
  private modalBg: HTMLDivElement;
  private modalBody: HTMLDivElement;
  private clickToFly: HTMLDivElement;
  private cb: MenuCallbacks;

  constructor(parent: HTMLElement, cb: MenuCallbacks) {
    this.cb = cb;
    // ------------------------------------------------ hangar
    this.hangar = el('div', 'hangar');
    const title = el('div', 'title card', '<div class="tape tl"></div><div class="tape tr"></div><h1>Paper Pilots:</h1><h2>Office Dogfight</h2>');
    const left = el('div', 'left');
    const sel = el('div', 'card interactive', '<div class="tape tl"></div><div class="label">Hangar: select your plane</div>');
    this.planesEl = el('div', 'planes');
    this.planeInfo = el('div', 'plane-info');
    this.fleet = PLANE_ORDER.indexOf(save.data.selected) >= 4 ? 1 : 0;
    this.page.onclick = () => { cb.click(); this.preview = null; this.fleet = 1 - this.fleet; this.refresh(); };
    sel.append(this.page, this.planesEl, this.planeInfo);
    left.append(sel, this.prints);
    const right = el('div', 'right');
    this.upgradesEl = el('div', '');
    this.upgradesEl.style.display = 'contents';
    right.append(this.upgradesEl);

    const bottomLeft = el('div', 'bottom-left');
    this.scrapEl = el('div', 'label scrap', 'SCRAP POINTS: 0');
    const links = el('div', 'links');
    const mk = (t: string, fn: () => void) => {
      const b = el('button', 'btn small interactive', t);
      b.addEventListener('click', () => { cb.click(); fn(); });
      return b;
    };
    links.append(mk('Settings', () => this.openSettings()), mk('Controls', () => this.openControls()), mk('Credits', () => this.openCredits()), mk('♫ Music', () => this.openMusic()));
    bottomLeft.append(this.scrapEl, links);

    const bottomRight = el('div', 'bottom-right');
    const modes = el('div', 'modes');
    const mode = (m: GameMode, label: string) => {
      const b = el('button', 'btn interactive', label) as HTMLButtonElement;
      b.addEventListener('click', () => {
        cb.click();
        save.data.mode = m;
        save.write();
        this.refresh();
      });
      b.dataset.mode = m;
      this.modeBtns.push(b);
      return b;
    };
    if (cb.practice) modes.append(el('div', 'label', 'Wave 5 · Practice only'));
    else modes.append(mode('campaign', '5-Wave Campaign'), mode('endless', 'Endless Overtime'));
    this.flyBtn = el('button', 'btn go interactive', cb.practice ? 'Start Boss Fight ✈' : 'Fly / Start Game ✈') as HTMLButtonElement;
    this.flyBtn.addEventListener('click', () => cb.fly(cb.practice ? 'campaign' : save.data.mode));
    bottomRight.append(modes, this.flyBtn);
    this.hangar.append(title, left, right, bottomLeft, bottomRight);

    // ------------------------------------------------ pause
    this.pauseBg = el('div', 'modal-bg hidden');
    const pause = el('div', 'modal card');
    pause.innerHTML = '<div class="tape tl"></div><div class="tape tr"></div><h2>Paused</h2>';
    const pauseSettings = el('div', '');
    pauseSettings.dataset.slot = 'settings';
    const pa = el('div', 'actions');
    const resume = el('button', 'btn go', 'Resume');
    resume.addEventListener('click', () => cb.resume());
    const quit = el('button', 'btn red', 'Quit to Hangar');
    quit.addEventListener('click', () => { cb.click(); cb.quit(); });
    pa.append(resume, quit);
    pause.append(pauseSettings, pa);
    this.pauseBg.append(pause);

    // ------------------------------------------------ results
    this.resultsBg = el('div', 'modal-bg hidden');
    const res = el('div', 'modal card');
    this.resultsBody = el('div', '');
    const ra = el('div', 'actions');
    const again = el('button', 'btn go', 'Fly Again');
    again.addEventListener('click', () => cb.retry());
    const back = el('button', 'btn', 'Back to Hangar');
    back.addEventListener('click', () => { cb.click(); cb.quit(); });
    ra.append(again, back);
    res.append(this.resultsBody, ra);
    this.resultsBg.append(res);

    // ------------------------------------------------ generic modal
    this.modalBg = el('div', 'modal-bg hidden');
    const modal = el('div', 'modal card');
    this.modalBody = el('div', '');
    const close = el('button', 'btn', 'Close');
    const dismiss = () => { cb.settingsChanged(); setShown(this.modalBg, false); };
    close.addEventListener('click', () => { cb.click(); dismiss(); });
    const ca = el('div', 'actions');
    ca.append(close);
    modal.append(this.modalBody, ca);
    this.modalBg.append(modal);
    this.modalBg.addEventListener('click', (e) => { if (e.target === this.modalBg) dismiss(); });

    this.clickToFly = el('div', 'click-to-fly hidden', '<div class="label" style="font-size:1.6em">CLICK TO TAKE CONTROL</div>');

    parent.append(this.hangar, this.pauseBg, this.resultsBg, this.modalBg, this.clickToFly);
    save.onChange(() => this.refresh());
    this.refresh();
  }

  get modalOpen() {
    return !this.modalBg.classList.contains('hidden');
  }

  showHangar(on: boolean) {
    setShown(this.hangar, on);
    if (on) { this.preview = null; this.refresh(); }
  }

  showPause(on: boolean) {
    if (on) this.fillSettings(this.pauseBg.querySelector('[data-slot=settings]') as HTMLElement);
    setShown(this.pauseBg, on);
  }

  showClickToFly(on: boolean, onClick?: () => void) {
    setShown(this.clickToFly, on);
    this.clickToFly.onclick = on && onClick ? onClick : null;
  }

  showResults(s: RunSummary | null) {
    setShown(this.resultsBg, !!s);
    if (!s) return;
    const k = s.kills;
    const total = s.scrapKills + s.scrapWaves + s.scrapBonus;
    this.resultsBody.innerHTML = `
      <div class="tape tl"></div><div class="tape tr"></div>
      <h2>${s.victory ? (this.cb.practice ? 'Carrier defeated!' : 'Victory! Office Cleared') : s.mode === 'endless' ? 'Clocked Out' : 'Grounded!'}</h2>
      <div class="breakdown">
        <span>Mode</span><span>${this.cb.practice ? 'Boss Practice' : s.mode === 'campaign' ? '5-Wave Campaign' : 'Endless Overtime'}</span>
        <span>Waves reached</span><span>${s.wave}</span>
        <span>Red Darts downed</span><span>${k.dart ?? 0}</span>
        <span>Striped Gliders downed</span><span>${k.glider ?? 0}</span>
        <span>Sticky-Note Drones popped</span><span>${(k.drone ?? 0) + (k.minion ?? 0)}</span>
        <span>Cardboard Carriers scrapped</span><span>${s.bossKills}</span>
        <span>Accuracy</span><span>${Math.round(s.accuracy * 100)}%</span>
        <span>Flight time</span><span>${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}</span>
        <span>Scrap from takedowns</span><span>+${s.scrapKills}</span>
        <span>Scrap from waves</span><span>+${s.scrapWaves}</span>
        ${s.scrapBonus ? `<span>Victory bonus</span><span>+${s.scrapBonus}</span>` : ''}
        <span class="total">SCORE ${s.best ? '· NEW BEST!' : ''}</span><span class="total">${s.score.toLocaleString('en-US')}</span>
        <span class="total">SCRAP EARNED</span><span class="total">+${total}</span>
      </div>`;
  }

  private showPrint(id: SkinId) {
    const d = save.data;
    const selected = SKINS.find(s => s.id === id)!;
    const equipped = d.equipped[d.selected] === id;
    const owned = d.ownedSkins.includes(id);
    this.cb.selectPlane(d.selected, id);
    const header = el('div', 'print-row');
    header.append(el('strong', '', 'PLANE SKINS'), el('span', '', owned ? selected.name : selected.name + ' · Preview'));
    const choices = el('div', 'swatches');
    for (const skin of SKINS) {
      if ('exclusive' in skin && skin.id !== d.selected) continue;
      const b = el('button', 'swatch');
      if ('exclusive' in skin) { b.textContent = '★'; b.classList.add('signature'); }
      b.style.background = skin.swatch;
      b.title = 'exclusive' in skin ? skin.name + ' · Plane exclusive' : skin.name;
      b.setAttribute('aria-label', (d.ownedSkins.includes(skin.id) ? 'Equip ' : 'Preview ') + skin.name);
      b.setAttribute('aria-pressed', String(id === skin.id));
      b.onclick = () => {
        this.cb.click();
        if (d.ownedSkins.includes(skin.id)) save.equipSkin(skin.id);
        else this.showPrint(skin.id);
        this.prints.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
      };
      choices.append(b);
    }
    const actions = el('div', 'print-row');
    const short = selected.cost - d.scrap;
    const status = 'exclusive' in selected ? '★ Plane exclusive' : equipped ? 'Equipped' : !owned && short > 0 ? short + ' more scrap needed' : owned ? 'Preview' : 'Unlock for all planes';
    const action = el('button', 'btn small', equipped ? 'In use' : owned ? 'Equip' : 'Buy · ' + selected.cost + ' scrap');
    action.disabled = equipped || (!owned && short > 0);
    action.onclick = () => { this.cb.click(); save.equipSkin(id); };
    actions.append(el('span', '', status), action);
    this.prints.replaceChildren(header, choices, actions);
  }

  // ------------------------------------------------------------ hangar content
  refresh() {
    const d = save.data;
    this.scrapEl.textContent = save.testFleet ? `TEST · ${d.scrap.toLocaleString('en-US')} SCRAP · NOT SAVED` : `SCRAP POINTS: ${d.scrap.toLocaleString('en-US')}`;
    for (const b of this.modeBtns) b.classList.toggle('sel', b.dataset.mode === d.mode);

    const current = this.preview ?? d.selected;
    this.flyBtn.disabled = !!this.preview;
    this.planesEl.innerHTML = '';
    this.page.textContent = this.fleet ? '‹ Originals' : 'More planes ›';
    for (const id of PLANE_ORDER.slice(this.fleet*4,this.fleet*4+4)) {
      const p = PLANES[id];
      const owned = d.unlocked.includes(id);
      const b = el('button', `btn plane-card interactive ${current === id ? 'sel' : ''}`) as HTMLButtonElement;
      b.innerHTML = `${planeSvg(id, PLANE_FILL[id])}<span>${p.name}</span><span class="cost">${owned ? (d.selected === id ? 'SELECTED' : 'OWNED') : `🔒 ${p.cost} SCRAP`}</span>`;

      b.title = owned ? p.blurb : `${p.blurb} Includes ${SKINS.find(s => s.id === id)?.name} skin. Unlock for ${p.cost} scrap`;
      b.addEventListener('click', () => {
        this.cb.click();
        if (!owned) {
          this.preview = id;
          this.refresh();
        } else {
          this.preview = null;
          save.data.selected = id;
          save.write();
        }

      });
      this.planesEl.append(b);
    }
    const sp = PLANES[current];
    if (this.preview) {
      this.cb.selectPlane(current, current);
      const signature = SKINS.find(s => s.id === current)!;
      const buy = el('button', 'btn small buy-plane', `Buy · ${sp.cost} scrap`);
      buy.disabled = d.scrap < sp.cost;
      buy.onclick = () => {
        this.cb.click();
        if (save.buyPlane(current)) { this.preview = null; this.refresh(); }
      };
      const back = el('button', 'btn small', 'Back');
      back.onclick = () => { this.cb.click(); this.preview = null; this.refresh(); };
      const controls = el('div', 'print-row');
      const paint = el('button', 'btn small', 'Original');
      let signatureShown = true;
      paint.onclick = () => {
        this.cb.click();
        signatureShown = !signatureShown;
        this.cb.selectPlane(current, signatureShown ? current : 'plain');
        paint.textContent = signatureShown ? 'Original' : '★ ' + signature.name;
      };
      controls.append(back, paint, buy);
      this.prints.replaceChildren(el('strong', '', 'PREVIEW · ' + sp.name),
        el('p', '', 'Includes ★ ' + signature.name + (buy.disabled ? ` · ${sp.cost - d.scrap} more scrap needed` : '')), controls);
    } else this.showPrint(d.equipped[d.selected]);
    const pip = (v: number) => `<div class="pip"><i style="transform:scaleX(${Math.max(0.05, Math.min(1, v)).toFixed(2)})"></i></div>`;
    this.planeInfo.innerHTML = `<b>${sp.name.toUpperCase()}</b> · ${sp.blurb}
      <div class="stats">
        <span>Speed</span>${pip(sp.speed / 17)}
        <span>Agility</span>${pip(sp.turn / 1.52)}
        <span>Fold</span>${pip(sp.integrity / 165)}
        <span>Wet-proof</span>${pip(1.4 - sp.wetPenaltyScale)}
      </div>${sp.twinShot ? '<div style="margin-top:.3em"><b>TWIN SHOT</b></div>' : ''}`;

    this.planeInfo.append(el('div', 'hit-cost', 'Damage per hit · Bullet ' + sp.bulletDamage + ' · Wall ' + Math.round(sp.bulletDamage * 1.25)));
    this.upgradesEl.innerHTML = '';
    for (const t of UPGRADES) {
      const lvl = d.upgrades[t.id];
      const next = t.levels[lvl + 1];
      const card = el('div', 'card upg interactive');
      const levels = t.levels.slice(1).map((_, i) => `<span class="${i < lvl ? 'on' : ''}"></span>`).join('');
      card.innerHTML = `<div class="ico">${ICONS[t.id]}</div><div class="txt"><b>${t.name}: ${t.levels[lvl].name}</b><small>${next ? `Next: ${next.name} (${next.desc})` : 'MAXED OUT'}</small><div class="lv">${levels}</div></div>`;
      if (next) {
        const b = el('button', 'btn small', `${next.cost}`) as HTMLButtonElement;
        b.title = `Buy ${next.name}`;
        b.disabled = d.scrap < next.cost;
        b.addEventListener('click', () => {
          this.cb.click();
          save.buyUpgrade(t.id);
        });
        card.append(b);
      }
      this.upgradesEl.append(card);
    }
    const best = el('div', 'card flat interactive');
    best.style.fontWeight = '800';
    best.innerHTML = `<div class="label">Records</div><div style="margin-top:.5em">Campaign best: ${d.best.campaign.toLocaleString('en-US')}<br>Overtime best: ${d.best.endless.toLocaleString('en-US')} (wave ${d.best.endlessWave})<br>Victories: ${d.victories}</div>`;
    this.upgradesEl.append(best);
  }

  // ------------------------------------------------------------ modals
  private fillSettings(host: HTMLElement) {
    const s = save.data.settings;
    host.innerHTML = '';
    const row = (label: string, input: HTMLElement) => {
      const r = el('label', 'row');
      r.append(el('span', '', label), input);
      host.append(r);
    };
    const inv = el('input') as HTMLInputElement;
    inv.type = 'checkbox';
    inv.checked = s.invertY;
    inv.addEventListener('change', () => { s.invertY = inv.checked; save.write(); this.cb.settingsChanged(); });
    row('Invert Y (mouse)', inv);
    const sens = el('input') as HTMLInputElement;
    sens.type = 'range'; sens.min = '0.3'; sens.max = '2'; sens.step = '0.05'; sens.value = String(s.sensitivity);
    sens.addEventListener('input', () => { s.sensitivity = parseFloat(sens.value); save.write(); this.cb.settingsChanged(); });
    row('Mouse sensitivity', sens);
    const vol = el('input') as HTMLInputElement;
    vol.type = 'range'; vol.min = '0'; vol.max = '1'; vol.step = '0.05'; vol.value = String(s.volume);
    vol.addEventListener('input', () => { s.volume = parseFloat(vol.value); save.write(); this.cb.settingsChanged(); });
    row('Volume', vol);
    const mus = el('input') as HTMLInputElement;
    mus.type = 'checkbox';
    mus.checked = s.music;
    mus.addEventListener('change', () => { s.music = mus.checked; save.write(); this.cb.settingsChanged(); });
    row('Music', mus);
  }

  private openModal(html: string) {
    this.modalBody.innerHTML = html;
    setShown(this.modalBg, true);
  }

  private openMusic(preview?: TrackId) {
    const d = save.data;
    this.openModal(`<div class="tape tl"></div><h2>Flight soundtrack</h2><b>${d.scrap} scrap points</b>`);
    for (const t of TRACKS) {
      const owned = d.ownedTracks.includes(t.id);
      const current = d.track === t.id;
      const row = el('div', 'row track');
      const listen = el('button', 'btn small', preview === t.id ? 'Stop' : 'Listen');
      if (current && d.settings.music && (!preview || preview === t.id)) {
        listen.textContent = 'Playing';
        listen.disabled = true;
      }
      listen.onclick = () => {
        this.cb.click();
        if (preview === t.id) { this.cb.settingsChanged(); this.openMusic(); }
        else { this.cb.listen(t.id); this.openMusic(t.id); }
      };
      const use = el('button', 'btn small', current ? 'In use' : owned ? 'Use' : 'Buy · ' + t.cost);
      use.disabled = current || (!owned && d.scrap < t.cost);
      use.onclick = () => { this.cb.click(); save.selectTrack(t.id); this.cb.settingsChanged(); this.openMusic(); };
      row.append(el('div', '', t.name + '<br><small>' + t.style + '</small>'), listen, use);
      this.modalBody.append(row);
    }
    if (!d.settings.music) this.modalBody.append(el('p', '', 'Music is off in Settings. You can still preview tracks here.'));
  }

  openSettings() {
    this.openModal('<div class="tape tl"></div><h2>Settings</h2>');
    const host = el('div', '');
    this.modalBody.append(host);
    this.fillSettings(host);
  }

  openControls() {
    const plane = PLANES[save.data.selected];
    const hit = plane.bulletDamage;
    this.openModal(`<div class="tape tl"></div><div class="tape tr"></div><h2>Flight Manual</h2>
      <div class="keys">
        <kbd>Mouse</kbd><span>Steer pitch & yaw (click the game to lock the cursor)</span>
        <kbd>Left-Click / Space</kbd><span>Fire</span>
        <kbd>Right-Click / Shift</kbd><span>Rubber-Band Boost</span>
        <kbd>E</kbd><span>Ultimate dodge. Avoid damage for 12 seconds in combat to earn 2 seconds of safety from shots.</span>
        <kbd>C</kbd><span>Switch between classic, close and wide views</span>
        <kbd>Enter</kbd><span>Skip a cinematic</span>
        <kbd>W / S</kbd><span>Throttle up / down</span>
        <kbd>A / D · Arrows</kbd><span>Bank & alternate steering</span>
        <kbd>Q</kbd><span>Launch Paperclip Homing Swarm (when collected)</span>
        <kbd>P / Esc</kbd><span>Pause</span>
      </div>
      <p>At 20% health or less, Last Stand speeds up firing by 35%. Get 3, 5 or 8 kills without damage for double, triple or 5× points. Golden Darts give 75 extra scrap.</p>
      <p style="font-weight:700;margin-top:1em">Coffee splashes make your paper <b>WET</b>: slow and heavy. Fly through the streaming air of a desk fan or AC vent to dry off and get launched forward. Ceiling fans push you down. Your ${plane.name} loses ${hit} health per enemy shot, ${Math.round(hit * 1.25)} per wall hit and ${Math.round(hit * 2.5)} per carrier shot. Green restores health, blue boosts speed, orange speeds up firing and purple gives homing shots. Destroy a wing pod for a full repair.</p>`);
  }

  openCredits() {
    this.openModal(`<div class="tape tl"></div><div class="tape tr"></div><h2>Credits</h2>
      <div class="credits">
        <p><b>Paper Pilots: Office Dogfight</b> · made for OpenGame Game Jam #1. Paper planes, drones, fans and the Cardboard Carrier are procedural Three.js models.</p>
        <p><b>Kenney · Furniture Kit</b> (CC0) · kitchen counter, coffee machine, ceiling fan.</p>
        <p><b>Poly Pizza · Office Pack</b> · desk, office chair, monitor, file cabinet, bookshelf, plant, lamp, mug, air vent. Licensed by their authors via Poly Pizza (CC0 / CC-BY as listed there).</p>
        <p><b>ambientCG</b> (CC0) · Cardboard004 and Paper001 textures.</p>
        <p><b>Poly Haven</b> (CC0) · "small_empty_room_2" HDRI lighting.</p>
        <p><b>Audio</b> · ${'{audio}'}</p>
        <p>Built by Aditya Gupta using Claude Opus 5.5 and Astra 6.3.</p>
        <p>Built with Three.js, Vite and TypeScript.</p>
      </div>`.replace('{audio}', this.cb.audioCredit()));
  }

}
