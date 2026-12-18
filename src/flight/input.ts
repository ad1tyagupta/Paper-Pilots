// Keyboard + mouse input. Pointer-lock deltas when available, otherwise the
// cursor's offset from screen centre acts as a virtual stick.
export class Input {
  keys = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  mouseX = 0; // -1..1 from centre (unlocked fallback)
  mouseY = 0;
  fire = false;
  boost = false;
  locked = false;
  dodgePressed = false;
  swarmPressed = false;
  cameraPressed = false;
  skipPressed = false;
  pausePressed = false;
  private el: HTMLElement;
  enabled = false;

  constructor(el: HTMLElement) {
    this.el = el;
    const gameKeys = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'ShiftLeft', 'ShiftRight']);
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (gameKeys.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyQ') this.swarmPressed = true;
      if (e.code === 'KeyE') this.dodgePressed = true;
      if (e.code === 'KeyC') this.cameraPressed = true;
      if (e.code === 'Enter') this.skipPressed = true;
      if (e.code === 'KeyP' || e.code === 'Escape') this.pausePressed = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) this.fire = true;
      if (e.button === 2) this.boost = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2) this.boost = false;
    });
    window.addEventListener('contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) {
        // ignore the occasional huge spike some browsers emit on lock
        if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) {
          this.mouseDX += e.movementX;
          this.mouseDY += e.movementY;
        }
      } else {
        this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
        this.mouseY = (e.clientY / window.innerHeight) * 2 - 1;
      }
    });
    window.addEventListener('wheel', (e) => {
      if (this.enabled) e.preventDefault();
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.el;
      if (!this.locked) { this.mouseX = 0; this.mouseY = 0; }
    });
  }

  requestLock() {
    if (document.pointerLockElement === this.el) return;
    try {
      const p = this.el.requestPointerLock({ unadjustedMovement: true } as PointerLockOptions) as unknown as Promise<void> | undefined;
      p?.catch?.(() => {
        try {
          (this.el.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {});
        } catch { /* lock refused: cursor fallback steering still works */ }
      });
    } catch {
      /* lock unavailable: cursor fallback steering still works */
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  centerSteering() {
    this.mouseX = this.mouseY = 0;
    this.mouseDX = this.mouseDY = 0;
    this.swarmPressed = this.dodgePressed = this.cameraPressed = this.skipPressed = false;
  }

  releaseAll() {
    this.centerSteering();
    this.keys.clear();
    this.fire = false;
    this.boost = false;
  }

  key(...codes: string[]) {
    for (const c of codes) if (this.keys.has(c)) return true;
    return false;
  }

  consumeMouse(): [number, number] {
    const d: [number, number] = [this.mouseDX, this.mouseDY];
    this.mouseDX = 0;
    this.mouseDY = 0;
    return d;
  }
}
