import { SPECTATOR_ITEMS } from '../../shared/constants';
import type { EmoteType, PlayerInput, SpectatorItemType } from '../../shared/types';

export type ActionKey =
  | 'jump'
  | 'punch'
  | 'grab'
  | 'dropkick'
  | 'headbutt'
  | 'dodge'
  | 'guard';

const MIN_PULSE_MS = 34;

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private inMatch = false;
  private seq = 0;

  private readonly heldKeys = new Set<string>();
  private readonly mouseButtons = new Set<number>();

  private readonly pendingEdge: Record<ActionKey, boolean> = {
    jump: false,
    punch: false,
    grab: false,
    dropkick: false,
    headbutt: false,
    dodge: false,
    guard: false,
  };

  private readonly pulseUntil: Record<ActionKey, number> = {
    jump: 0,
    punch: 0,
    grab: 0,
    dropkick: 0,
    headbutt: 0,
    dodge: 0,
    guard: 0,
  };

  private pendingEmote: EmoteType | null = null;
  private spectatorMode = false;
  private spectatorItem: SpectatorItemType = 'tomato';
  private onSpectatorItemChange: ((item: SpectatorItemType) => void) | null = null;
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchSprint = false;
  private readonly touchActions: Record<ActionKey, boolean> = {
    jump: false,
    punch: false,
    grab: false,
    dropkick: false,
    headbutt: false,
    dodge: false,
    guard: false,
  };
  private prevGamepadActions: Record<ActionKey, boolean> = {
    jump: false,
    punch: false,
    grab: false,
    dropkick: false,
    headbutt: false,
    dodge: false,
    guard: false,
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isTextInputFocused(e.target)) {
      return;
    }

    if (this.inMatch && this.shouldPreventScroll(e.code)) {
      e.preventDefault();
    }

    if (!this.inMatch) {
      return;
    }

    const code = e.code;
    const isFreshPress = !this.heldKeys.has(code) && !e.repeat;
    this.heldKeys.add(code);

    if (isFreshPress) {
      if (code === 'Space') {
        this.latchAction('jump');
      } else if (code === 'KeyJ') {
        this.latchAction('punch');
      } else if (code === 'KeyK') {
        this.latchAction('grab');
      } else if (code === 'KeyL' || code === 'KeyQ') {
        this.latchAction('dropkick');
      } else if (code === 'KeyF' || code === 'KeyE') {
        this.latchAction('headbutt');
      } else if (code === 'KeyC' || code === 'ShiftRight') {
        this.latchAction('dodge');
      } else if (code === 'KeyR' || code === 'KeyG') {
        this.latchAction('guard');
      } else if (code === 'Digit1' || code === 'Numpad1') {
        this.handleDigitShortcut(0, 'wave');
      } else if (code === 'Digit2' || code === 'Numpad2') {
        this.handleDigitShortcut(1, 'dance');
      } else if (code === 'Digit3' || code === 'Numpad3') {
        this.handleDigitShortcut(2, 'angry');
      } else if (code === 'Digit4' || code === 'Numpad4') {
        this.handleDigitShortcut(3, 'help');
      }
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private readonly handleCanvasMouseDown = (e: MouseEvent): void => {
    if (!this.inMatch || e.target !== this.canvas) {
      return;
    }
    if (e.button === 0) {
      if (!this.mouseButtons.has(0)) {
        this.latchAction('punch');
      }
      this.mouseButtons.add(0);
    } else if (e.button === 2) {
      if (!this.mouseButtons.has(2)) {
        this.latchAction('grab');
      }
      this.mouseButtons.add(2);
    }
  };

  private readonly handleWindowMouseUp = (e: MouseEvent): void => {
    this.mouseButtons.delete(e.button);
  };

  private readonly handleCanvasContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly handleWindowBlur = (): void => {
    this.resetState();
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleWindowMouseUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.canvas.addEventListener('mousedown', this.handleCanvasMouseDown);
    this.canvas.addEventListener('contextmenu', this.handleCanvasContextMenu);
  }

  setInMatch(active: boolean): void {
    this.inMatch = active;
    if (!active) {
      this.spectatorMode = false;
      this.resetState();
    }
  }

  setSpectatorMode(active: boolean): void {
    this.spectatorMode = active;
  }

  setSpectatorItem(item: SpectatorItemType): void {
    this.spectatorItem = item;
  }

  getSpectatorItem(): SpectatorItemType {
    return this.spectatorItem;
  }

  setOnSpectatorItemChange(cb: ((item: SpectatorItemType) => void) | null): void {
    this.onSpectatorItemChange = cb;
  }

  triggerEmote(emote: EmoteType): void {
    if (!this.inMatch) return;
    this.pendingEmote = emote;
  }

  setTouchMove(x: number, z: number, sprint = false): void {
    if (!this.inMatch) {
      this.touchMoveX = 0;
      this.touchMoveZ = 0;
      this.touchSprint = false;
      return;
    }
    this.touchMoveX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
    this.touchMoveZ = Number.isFinite(z) ? Math.max(-1, Math.min(1, z)) : 0;
    this.touchSprint = Boolean(sprint);
  }

  setTouchAction(action: ActionKey, pressed: boolean): void {
    if (!this.inMatch) {
      this.touchActions[action] = false;
      return;
    }
    if (pressed && !this.touchActions[action]) {
      this.latchAction(action);
    }
    this.touchActions[action] = Boolean(pressed);
  }

  getInput(): PlayerInput {
    const now = performance.now();

    let moveX = 0;
    let moveZ = 0;

    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) moveX -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) moveX += 1;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) moveZ -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) moveZ += 1;

    let sprint = this.heldKeys.has('ShiftLeft');
    const gp = this.pollGamepad();

    moveX += gp.moveX + this.touchMoveX;
    moveZ += gp.moveZ + this.touchMoveZ;
    sprint = sprint || gp.sprint || this.touchSprint;

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    } else if (mag < 0.01) {
      moveX = 0;
      moveZ = 0;
    }

    const jump = this.consumeAction(
      'jump',
      this.heldKeys.has('Space') || gp.jump || this.touchActions.jump,
      now
    );
    const punch = this.consumeAction(
      'punch',
      this.heldKeys.has('KeyJ') || this.mouseButtons.has(0) || gp.punch || this.touchActions.punch,
      now
    );
    const grab = this.consumeAction(
      'grab',
      this.heldKeys.has('KeyK') || this.mouseButtons.has(2) || gp.grab || this.touchActions.grab,
      now
    );
    const dropkick = this.consumeAction(
      'dropkick',
      this.heldKeys.has('KeyL') ||
        this.heldKeys.has('KeyQ') ||
        gp.dropkick ||
        this.touchActions.dropkick,
      now
    );
    const headbutt = this.consumeAction(
      'headbutt',
      this.heldKeys.has('KeyF') ||
        this.heldKeys.has('KeyE') ||
        gp.headbutt ||
        this.touchActions.headbutt,
      now
    );
    const dodge = this.consumeAction(
      'dodge',
      this.heldKeys.has('KeyC') ||
        this.heldKeys.has('ShiftRight') ||
        gp.dodge ||
        this.touchActions.dodge,
      now
    );
    const guard = this.consumeAction(
      'guard',
      this.heldKeys.has('KeyR') ||
        this.heldKeys.has('KeyG') ||
        gp.guard ||
        this.touchActions.guard,
      now
    );

    const emote = this.pendingEmote;
    this.pendingEmote = null;

    this.seq += 1;

    return {
      moveX,
      moveZ,
      sprint,
      jump,
      punch,
      grab,
      dropkick,
      headbutt,
      dodge,
      guard,
      emote,
      spectatorItem: this.spectatorItem,
      seq: this.seq,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.canvas.removeEventListener('mousedown', this.handleCanvasMouseDown);
    this.canvas.removeEventListener('contextmenu', this.handleCanvasContextMenu);
    this.resetState();
  }

  private resetState(): void {
    this.heldKeys.clear();
    this.mouseButtons.clear();
    this.pendingEmote = null;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchSprint = false;
    (Object.keys(this.pendingEdge) as ActionKey[]).forEach((k) => {
      this.pendingEdge[k] = false;
      this.pulseUntil[k] = 0;
      this.prevGamepadActions[k] = false;
      this.touchActions[k] = false;
    });
  }

  private handleDigitShortcut(index: number, emote: EmoteType): void {
    if (this.spectatorMode) {
      const meta = SPECTATOR_ITEMS[index];
      if (meta) {
        this.spectatorItem = meta.id;
        this.onSpectatorItemChange?.(meta.id);
      }
      return;
    }
    this.pendingEmote = emote;
  }

  private latchAction(action: ActionKey): void {
    this.pendingEdge[action] = true;
    this.pulseUntil[action] = performance.now() + MIN_PULSE_MS;
  }

  private consumeAction(action: ActionKey, held: boolean, now: number): boolean {
    const active = held || this.pendingEdge[action] || now < this.pulseUntil[action];
    this.pendingEdge[action] = false;
    return active;
  }

  private isTextInputFocused(target: EventTarget | null): boolean {
    const el =
      (target instanceof HTMLElement ? target : null) ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  private shouldPreventScroll(code: string): boolean {
    return (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    );
  }

  private pollGamepad(): {
    moveX: number;
    moveZ: number;
    sprint: boolean;
    jump: boolean;
    punch: boolean;
    grab: boolean;
    dropkick: boolean;
    headbutt: boolean;
    dodge: boolean;
    guard: boolean;
  } {
    const empty = {
      moveX: 0,
      moveZ: 0,
      sprint: false,
      jump: false,
      punch: false,
      grab: false,
      dropkick: false,
      headbutt: false,
      dodge: false,
      guard: false,
    };

    if (!this.inMatch || typeof navigator.getGamepads !== 'function') {
      return empty;
    }

    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i += 1) {
      if (pads[i]?.connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) {
      return empty;
    }

    const deadzone = 0.18;
    const rawX = pad.axes[0] ?? 0;
    const rawZ = pad.axes[1] ?? 0;
    let moveX = Math.abs(rawX) > deadzone ? rawX : 0;
    let moveZ = Math.abs(rawZ) > deadzone ? rawZ : 0;

    if (pad.buttons[14]?.pressed) moveX -= 1;
    if (pad.buttons[15]?.pressed) moveX += 1;
    if (pad.buttons[12]?.pressed) moveZ -= 1;
    if (pad.buttons[13]?.pressed) moveZ += 1;

    const btn = (idx: number): boolean => Boolean(pad?.buttons[idx]?.pressed);

    const sprint = btn(4) || btn(6);
    const jump = btn(0);
    const headbutt = btn(1);
    const dropkick = btn(2);
    const punch = btn(3) || btn(7);
    const grab = btn(5);
    const dodge = btn(8) || btn(10);
    const guard = btn(9) || btn(11);

    const checkEdge = (action: ActionKey, pressed: boolean): void => {
      if (pressed && !this.prevGamepadActions[action]) {
        this.latchAction(action);
      }
      this.prevGamepadActions[action] = pressed;
    };

    checkEdge('jump', jump);
    checkEdge('headbutt', headbutt);
    checkEdge('dropkick', dropkick);
    checkEdge('punch', punch);
    checkEdge('grab', grab);
    checkEdge('dodge', dodge);
    checkEdge('guard', guard);

    return { moveX, moveZ, sprint, jump, punch, grab, dropkick, headbutt, dodge, guard };
  }
}
