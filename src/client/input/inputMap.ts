import {
  INPUT_BLOCK,
  INPUT_DASH,
  INPUT_DOWN,
  INPUT_HEAVY,
  INPUT_LEFT,
  INPUT_LIGHT,
  INPUT_RIGHT,
  INPUT_SPECIAL,
  INPUT_SUPER,
  INPUT_THROW,
  INPUT_UP,
} from '../../shared/types';

export class KeyboardInput {
  private readonly pressed = new Set<string>();
  private readonly onAnyKey?: () => void;

  constructor(onAnyKey?: () => void) {
    this.onAnyKey = onAnyKey;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  private readonly handleKeyDown = (ev: KeyboardEvent): void => {
    // Allow normal typing inside room-code text inputs
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }
    this.onAnyKey?.();
    if (
      ev.code === 'Space' ||
      ev.code === 'ArrowUp' ||
      ev.code === 'ArrowDown' ||
      ev.code === 'ArrowLeft' ||
      ev.code === 'ArrowRight'
    ) {
      ev.preventDefault();
    }
    this.pressed.add(ev.code);
  };

  private readonly handleKeyUp = (ev: KeyboardEvent): void => {
    this.pressed.delete(ev.code);
  };

  private readonly handleBlur = (): void => {
    this.pressed.clear();
  };

  /**
   * Single-player / Online ergonomic layout (WASD OR Arrows + J/K/L/U/I/Space).
   */
  public getSinglePlayerMask(): number {
    let m = 0;
    if (this.pressed.has('KeyA') || this.pressed.has('ArrowLeft')) m |= INPUT_LEFT;
    if (this.pressed.has('KeyD') || this.pressed.has('ArrowRight')) m |= INPUT_RIGHT;
    if (this.pressed.has('KeyW') || this.pressed.has('ArrowUp')) m |= INPUT_UP;
    if (this.pressed.has('KeyS') || this.pressed.has('ArrowDown')) m |= INPUT_DOWN;
    if (this.pressed.has('KeyJ') || this.pressed.has('KeyZ') || this.pressed.has('KeyF')) {
      m |= INPUT_LIGHT;
    }
    if (this.pressed.has('KeyK') || this.pressed.has('KeyX') || this.pressed.has('KeyG')) {
      m |= INPUT_HEAVY;
    }
    if (this.pressed.has('KeyL') || this.pressed.has('KeyC') || this.pressed.has('KeyH')) {
      m |= INPUT_SPECIAL;
    }
    if (
      this.pressed.has('KeyU') ||
      this.pressed.has('Space') ||
      this.pressed.has('ShiftLeft') ||
      this.pressed.has('KeyT')
    ) {
      m |= INPUT_BLOCK;
    }
    if (this.pressed.has('KeyI') || this.pressed.has('KeyV') || this.pressed.has('KeyR')) {
      m |= INPUT_SUPER;
    }
    if (this.pressed.has('ShiftLeft') || this.pressed.has('ShiftRight')) {
      m |= INPUT_DASH;
    }
    if (this.pressed.has('KeyE')) {
      m |= INPUT_THROW;
    }
    return m;
  }

  /**
   * Local 2P shared-keyboard layout (zero key conflicts on standard laptops).
   */
  public getLocal2PMasks(): [number, number] {
    let p1 = 0;
    if (this.pressed.has('KeyA')) p1 |= INPUT_LEFT;
    if (this.pressed.has('KeyD')) p1 |= INPUT_RIGHT;
    if (this.pressed.has('KeyW')) p1 |= INPUT_UP;
    if (this.pressed.has('KeyS')) p1 |= INPUT_DOWN;
    if (this.pressed.has('KeyF')) p1 |= INPUT_LIGHT;
    if (this.pressed.has('KeyG')) p1 |= INPUT_HEAVY;
    if (this.pressed.has('KeyH')) p1 |= INPUT_SPECIAL;
    if (this.pressed.has('KeyT')) p1 |= INPUT_BLOCK;
    if (this.pressed.has('KeyR')) p1 |= INPUT_SUPER;
    if (this.pressed.has('KeyQ')) p1 |= INPUT_DASH;
    if (this.pressed.has('KeyE')) p1 |= INPUT_THROW;

    let p2 = 0;
    if (this.pressed.has('ArrowLeft')) p2 |= INPUT_LEFT;
    if (this.pressed.has('ArrowRight')) p2 |= INPUT_RIGHT;
    if (this.pressed.has('ArrowUp')) p2 |= INPUT_UP;
    if (this.pressed.has('ArrowDown')) p2 |= INPUT_DOWN;
    if (this.pressed.has('KeyJ') || this.pressed.has('Numpad1')) p2 |= INPUT_LIGHT;
    if (this.pressed.has('KeyK') || this.pressed.has('Numpad2')) p2 |= INPUT_HEAVY;
    if (this.pressed.has('KeyL') || this.pressed.has('Numpad3')) p2 |= INPUT_SPECIAL;
    if (this.pressed.has('KeyU') || this.pressed.has('Numpad0')) p2 |= INPUT_BLOCK;
    if (this.pressed.has('KeyI') || this.pressed.has('NumpadEnter')) p2 |= INPUT_SUPER;
    if (this.pressed.has('KeyO') || this.pressed.has('ShiftRight')) p2 |= INPUT_DASH;
    if (this.pressed.has('KeyP')) p2 |= INPUT_THROW;

    return [p1, p2];
  }
}
