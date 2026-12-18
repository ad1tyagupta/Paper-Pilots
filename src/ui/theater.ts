import { lengths, type SceneKind } from '../flight/cinematics';
import { el, setShown } from './dom';

const films: [SceneKind, string][] = [
  ['wave', 'Wave victory'], ['triple', 'Triple kill'], ['finish', 'Final hit'],
  ['arrival', 'Carrier flyby'], ['crash', 'Boss destruction'],
];

export function theater(parent: HTMLElement, play: (kind: SceneKind) => void, exit: () => void) {
  const overlay = el('div','theater hidden');
  const panel = el('section','screenings');
  panel.innerHTML = '<small>✦ &nbsp; PAPER PILOTS &nbsp; ✦</small><h2>Screening room</h2>';
  const all = el('button','show-reel','▶ &nbsp; Play all');
  panel.append(all);
  const controls = el('div','reel-keys hidden');
  const back = el('button','','‹ &nbsp; All scenes');
  const again = el('button','','↻ &nbsp; Replay');
  controls.append(back,again);
  const buttons: HTMLButtonElement[] = [];
  let current = 0, playlist = false;
  function start(i: number, continuous: boolean) {
    current = i;
    playlist = continuous;
    setShown(overlay,false);
    setShown(controls,true);
    play(films[i][0]);
  }
  for (const [i,[key,name]] of films.entries()) {
    const b = el('button','feature','<span>0'+(i+1)+'</span>'+name+'<small>'+lengths[key]+'s &nbsp; ▶</small>');
    b.dataset.scene = key;
    b.onclick = () => start(i,false);
    panel.append(b);
    buttons.push(b);
  }
  const close = el('button','leave-reel','Back to hangar');
  close.onclick = () => {
    setShown(overlay,false);
    setShown(controls,false);
    exit();
  };
  panel.append(close);
  overlay.append(panel);
  parent.append(overlay,controls);
  function open() {
    if (!controls.classList.contains('hidden')) exit();
    setShown(overlay,true);
    setShown(controls,false);
    (buttons[current] ?? all).focus();
  }
  function next() {
    if (playlist && current + 1 < films.length) start(current + 1,true);
    else open();
  }
  back.onclick = open;
  again.onclick = () => start(current,playlist);
  all.onclick = () => start(0,true);
  window.addEventListener('keydown', e => {
    if (!controls.classList.contains('hidden')) {
      if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) {
          if (e.code === 'Escape') open();
          else if (e.code === 'KeyR') again.click();
          else next();
        }
      }
    } else if (!overlay.classList.contains('hidden') && e.code === 'Escape') close.click();
  });
  return {
    open,
    next,
    get playing() { return !controls.classList.contains('hidden'); },
    direct(key: string) {
      const index = films.findIndex(([kind]) => kind === key);
      if (index >= 0) start(index,false);
      else open();
    },
  };
}
