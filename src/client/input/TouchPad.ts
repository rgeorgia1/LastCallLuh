import {
  INPUT_BLOCK,
  INPUT_DOWN,
  INPUT_HEAVY,
  INPUT_LEFT,
  INPUT_LIGHT,
  INPUT_RIGHT,
  INPUT_SPECIAL,
  INPUT_SUPER,
  INPUT_UP,
} from '../../shared/types';

/**
 * Multi-touch landscape virtual arcade pad:
 * - Left thumb 8-way analog-feeling stick (tracks its own Touch.identifier)
 * - Right thumb diamond cluster (LIGHT, HEAVY, SPECIAL, BLOCK) + pulsing SUPER! button
 * - Synchronously invokes audio unlock on touchstart/touchend for iOS Safari reliability
 */
export class TouchPad {
  public readonly element: HTMLDivElement;
  private readonly stickBase: HTMLDivElement;
  private readonly stickKnob: HTMLDivElement;
  private readonly superBtn: HTMLButtonElement;

  private stickTouchId: number | null = null;
  private stickMask = 0;
  private buttonMask = 0;
  private readonly activeButtonTouches = new Map<number, number>();
  private readonly onGesture: () => void;

  constructor(onGesture: () => void) {
    this.onGesture = onGesture;
    this.element = document.createElement('div');
    this.element.className = 'touch-pad is-hidden';

    // Left virtual stick
    const leftZone = document.createElement('div');
    leftZone.className = 'touch-left';
    this.stickBase = document.createElement('div');
    this.stickBase.className = 'stick-base';
    this.stickKnob = document.createElement('div');
    this.stickKnob.className = 'stick-knob';
    this.stickBase.appendChild(this.stickKnob);
    leftZone.appendChild(this.stickBase);

    // Right arcade buttons
    const rightZone = document.createElement('div');
    rightZone.className = 'touch-right';

    const makeBtn = (label: string, cls: string, bit: number): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `arc-btn ${cls}`;
      btn.textContent = label;
      btn.dataset['bit'] = String(bit);
      return btn;
    };

    this.superBtn = makeBtn('SUPER!', 'arc-super is-locked', INPUT_SUPER);
    const lightBtn = makeBtn('JAB', 'arc-light', INPUT_LIGHT);
    const heavyBtn = makeBtn('HEAVY', 'arc-heavy', INPUT_HEAVY);
    const specialBtn = makeBtn('SPEC', 'arc-special', INPUT_SPECIAL);
    const blockBtn = makeBtn('PARRY', 'arc-block', INPUT_BLOCK);

    rightZone.append(this.superBtn, lightBtn, heavyBtn, specialBtn, blockBtn);
    this.element.append(leftZone, rightZone);

    this.bindStickEvents(leftZone);
    for (const btn of [this.superBtn, lightBtn, heavyBtn, specialBtn, blockBtn]) {
      this.bindButtonEvents(btn);
    }
  }

  public setVisible(visible: boolean): void {
    this.element.classList.toggle('is-hidden', !visible);
    if (!visible) {
      this.stickTouchId = null;
      this.stickMask = 0;
      this.buttonMask = 0;
      this.activeButtonTouches.clear();
      this.stickKnob.style.transform = 'translate(0px, 0px)';
    }
  }

  public setSuperReady(ready: boolean): void {
    this.superBtn.classList.toggle('is-ready', ready);
    this.superBtn.classList.toggle('is-locked', !ready);
  }

  public getMask(): number {
    return this.stickMask | this.buttonMask;
  }

  private bindStickEvents(zone: HTMLElement): void {
    const updateStick = (clientX: number, clientY: number): void => {
      const rect = this.stickBase.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const maxR = rect.width * 0.42;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxR);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      this.stickKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

      let mask = 0;
      if (dist > 14) {
        if (dx < -16) mask |= INPUT_LEFT;
        else if (dx > 16) mask |= INPUT_RIGHT;
        if (dy < -24) mask |= INPUT_UP;
        else if (dy > 22) mask |= INPUT_DOWN;
      }
      this.stickMask = mask;
    };

    zone.addEventListener(
      'touchstart',
      (ev) => {
        ev.preventDefault();
        this.onGesture();
        if (this.stickTouchId !== null) return;
        const t = ev.changedTouches[0];
        if (!t) return;
        this.stickTouchId = t.identifier;
        updateStick(t.clientX, t.clientY);
      },
      { passive: false },
    );

    zone.addEventListener(
      'touchmove',
      (ev) => {
        ev.preventDefault();
        if (this.stickTouchId === null) return;
        for (let i = 0; i < ev.changedTouches.length; i++) {
          const t = ev.changedTouches[i]!;
          if (t.identifier === this.stickTouchId) {
            updateStick(t.clientX, t.clientY);
            break;
          }
        }
      },
      { passive: false },
    );

    const endStick = (ev: TouchEvent): void => {
      ev.preventDefault();
      this.onGesture();
      for (let i = 0; i < ev.changedTouches.length; i++) {
        const t = ev.changedTouches[i]!;
        if (t.identifier === this.stickTouchId) {
          this.stickTouchId = null;
          this.stickMask = 0;
          this.stickKnob.style.transform = 'translate(0px, 0px)';
          break;
        }
      }
    };
    zone.addEventListener('touchend', endStick, { passive: false });
    zone.addEventListener('touchcancel', endStick, { passive: false });
  }

  private bindButtonEvents(btn: HTMLButtonElement): void {
    const bit = Number(btn.dataset['bit'] ?? '0');

    const recomputeButtons = (): void => {
      let mask = 0;
      for (const b of this.activeButtonTouches.values()) mask |= b;
      this.buttonMask = mask;
    };

    btn.addEventListener(
      'touchstart',
      (ev) => {
        ev.preventDefault();
        this.onGesture();
        btn.classList.add('is-pressed');
        for (let i = 0; i < ev.changedTouches.length; i++) {
          const t = ev.changedTouches[i]!;
          this.activeButtonTouches.set(t.identifier, bit);
        }
        recomputeButtons();
      },
      { passive: false },
    );

    const release = (ev: TouchEvent): void => {
      ev.preventDefault();
      this.onGesture();
      btn.classList.remove('is-pressed');
      for (let i = 0; i < ev.changedTouches.length; i++) {
        const t = ev.changedTouches[i]!;
        this.activeButtonTouches.delete(t.identifier);
      }
      recomputeButtons();
    };
    btn.addEventListener('touchend', release, { passive: false });
    btn.addEventListener('touchcancel', release, { passive: false });

    // Also allow mouse clicks for desktop touch testing
    btn.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      this.onGesture();
      btn.classList.add('is-pressed');
      this.activeButtonTouches.set(-bit, bit);
      recomputeButtons();
    });
    window.addEventListener('mouseup', () => {
      if (this.activeButtonTouches.delete(-bit)) {
        btn.classList.remove('is-pressed');
        recomputeButtons();
      }
    });
  }
}
