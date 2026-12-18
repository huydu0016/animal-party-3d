import { SPECTATOR_ITEMS } from '../../shared/constants';
import type { ControlPresetId, EmoteType, PlayerInput, SpectatorItemType } from '../../shared/types';
import { DEFAULT_KEYBINDS, type KeybindConfig } from '../utils/progression';

export type ActionKey =
  | 'jump'
  | 'punch'
  | 'grab'
  | 'dropkick'
  | 'headbutt'
  | 'dodge'
  | 'guard'
  | 'ult';

const MIN_PULSE_MS = 34;

const SEC_GRAB_PARTY: readonly string[] = ['KeyE'];
const SEC_GRAB_OFFICE: readonly string[] = ['KeyK'];
const SEC_DROPKICK: readonly string[] = ['KeyQ'];
const SEC_HEADBUTT: readonly string[] = ['KeyF'];
const SEC_GUARD: readonly string[] = ['KeyG'];
const SEC_DODGE_SOLO: readonly string[] = ['KeyC', 'ControlLeft', 'ShiftRight'];
const SEC_DODGE_COOP: readonly string[] = ['KeyC', 'ControlLeft'];
const SEC_ULT: readonly string[] = ['KeyX', 'KeyU'];
const SEC_EMPTY: readonly string[] = [];

const EMPTY_GAMEPAD_STATE = Object.freeze({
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
  ult: false,
});

function makeActionFlags(): Record<ActionKey, boolean> {
  return {
    jump: false,
    punch: false,
    grab: false,
    dropkick: false,
    headbutt: false,
    dodge: false,
    guard: false,
    ult: false,
  };
}

function makeActionPulses(): Record<ActionKey, number> {
  return {
    jump: 0,
    punch: 0,
    grab: 0,
    dropkick: 0,
    headbutt: 0,
    dodge: 0,
    guard: 0,
    ult: 0,
  };
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private inMatch = false;
  private localCoop = false;
  private controlPreset: ControlPresetId = 'party_animals';
  private keybinds: KeybindConfig = { ...DEFAULT_KEYBINDS };
  private boundKeySet = new Set<string>(Object.values(DEFAULT_KEYBINDS));
  private seq = 0;
  private seqP2 = 0;

  private readonly heldKeys = new Set<string>();
  private readonly mouseButtons = new Set<number>();

  private readonly pendingEdge: Record<ActionKey, boolean> = makeActionFlags();
  private readonly pulseUntil: Record<ActionKey, number> = makeActionPulses();
  private readonly pendingEdgeP2: Record<ActionKey, boolean> = makeActionFlags();
  private readonly pulseUntilP2: Record<ActionKey, number> = makeActionPulses();

  private pendingEmote: EmoteType | null = null;
  private spectatorMode = false;
  private spectatorItem: SpectatorItemType = 'tomato';
  private onSpectatorItemChange: ((item: SpectatorItemType) => void) | null = null;
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchSprint = false;
  private readonly touchActions: Record<ActionKey, boolean> = makeActionFlags();
  private prevGamepadActions: Record<ActionKey, boolean> = makeActionFlags();
  private prevGamepad2Actions: Record<ActionKey, boolean> = makeActionFlags();
  private onGamepadChange: ((connected: boolean, padName: string) => void) | null = null;
  private onPhotoToggle: (() => void) | null = null;
  private readonly lastRumbleAtBySlot = new Map<number, number>();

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
      const p1Act = this.matchP1PressedAction(code);
      if (p1Act) {
        this.latchAction(p1Act);
      }

      if (code === 'KeyP' && !p1Act && !this.boundKeySet.has(code)) {
        this.onPhotoToggle?.();
      }

      if (this.localCoop) {
        const p2Act = this.matchP2PressedAction(code);
        if (p2Act) {
          this.latchP2Action(p2Act);
        }
      }

      const allowNumpadShortcuts = !this.localCoop;
      const isBoundToP1 = Boolean(p1Act) || this.boundKeySet.has(code);
      if (!isBoundToP1) {
        if (code === 'Digit1' || (allowNumpadShortcuts && code === 'Numpad1')) {
          this.handleDigitShortcut(0, 'wave');
        } else if (code === 'Digit2' || (allowNumpadShortcuts && code === 'Numpad2')) {
          this.handleDigitShortcut(1, 'dance');
        } else if (code === 'Digit3' || (allowNumpadShortcuts && code === 'Numpad3')) {
          this.handleDigitShortcut(2, 'angry');
        } else if (code === 'Digit4' || (allowNumpadShortcuts && code === 'Numpad4')) {
          this.handleDigitShortcut(3, 'help');
        }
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
    if (e.button === 1) {
      e.preventDefault();
    }
    const sprintHeld = this.isSprintHeldForMouse(e.shiftKey);
    const action = this.resolveMouseAction(e.button, sprintHeld);
    if (action && !this.mouseButtons.has(e.button)) {
      this.latchAction(action);
    }
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      this.mouseButtons.add(e.button);
    }
  };

  private readonly handleCanvasAuxClick = (e: MouseEvent): void => {
    if (e.button === 1 && e.target === this.canvas) {
      e.preventDefault();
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

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.resetState();
    }
  };

  private readonly handleGamepadConnected = (e: GamepadEvent): void => {
    this.onGamepadChange?.(true, e.gamepad?.id ?? 'Gamepad');
  };

  private readonly handleGamepadDisconnected = (e: GamepadEvent): void => {
    this.resetGamepadSlotState(0);
    this.resetGamepadSlotState(1);
    this.lastRumbleAtBySlot.clear();
    this.onGamepadChange?.(false, e.gamepad?.id ?? 'Gamepad');
  };

  private resetGamepadSlotState(playerSlot: number): void {
    const prevMap = playerSlot === 1 ? this.prevGamepad2Actions : this.prevGamepadActions;
    const edgeMap = playerSlot === 1 ? this.pendingEdgeP2 : this.pendingEdge;
    const pulseMap = playerSlot === 1 ? this.pulseUntilP2 : this.pulseUntil;
    (Object.keys(prevMap) as ActionKey[]).forEach((k) => {
      if (prevMap[k]) {
        prevMap[k] = false;
        edgeMap[k] = false;
        pulseMap[k] = 0;
      }
    });
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleWindowMouseUp);
    window.addEventListener('blur', this.handleWindowBlur);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    this.canvas.addEventListener('mousedown', this.handleCanvasMouseDown);
    this.canvas.addEventListener('auxclick', this.handleCanvasAuxClick);
    this.canvas.addEventListener('contextmenu', this.handleCanvasContextMenu);
  }

  setInMatch(active: boolean): void {
    this.inMatch = active;
    if (!active) {
      this.spectatorMode = false;
      this.resetState();
    }
  }

  setControlPreset(preset: ControlPresetId): void {
    this.controlPreset = preset === 'office' ? 'office' : 'party_animals';
    this.resetState();
  }

  getControlPreset(): ControlPresetId {
    return this.controlPreset;
  }

  setKeybinds(cfg: KeybindConfig): void {
    this.keybinds = { ...cfg };
    this.boundKeySet = new Set<string>(Object.values(this.keybinds));
    this.resetState();
  }

  public clearHeldState(): void {
    this.resetState();
  }

  setLocalCoop(enabled: boolean): void {
    this.localCoop = enabled;
    this.resetState();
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

  public setOnGamepadChange(cb: ((connected: boolean, padName: string) => void) | null): void {
    this.onGamepadChange = cb;
  }

  public setOnPhotoToggle(cb: (() => void) | null): void {
    this.onPhotoToggle = cb;
  }

  public rumbleGamepad(
    strongMagnitude: number,
    weakMagnitude: number,
    durationMs: number,
    playerSlot = 0
  ): void {
    const now = performance.now();
    const prev = this.lastRumbleAtBySlot.get(playerSlot) ?? 0;
    if (now - prev < 45) return;

    const pad = this.getConnectedGamepad(playerSlot);
    if (!pad) return;

    const actuator = (
      pad as Gamepad & {
        vibrationActuator?: {
          playEffect?: (type: string, params: Record<string, number>) => Promise<unknown>;
        };
      }
    ).vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;

    this.lastRumbleAtBySlot.set(playerSlot, now);
    const strong = Number.isFinite(strongMagnitude) ? Math.max(0, Math.min(1, strongMagnitude)) : 0;
    const weak = Number.isFinite(weakMagnitude) ? Math.max(0, Math.min(1, weakMagnitude)) : 0;
    const duration = Number.isFinite(durationMs)
      ? Math.max(20, Math.min(2000, Math.round(durationMs)))
      : 80;
    try {
      void actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration,
          weakMagnitude: weak,
          strongMagnitude: strong,
        })
        ?.catch(() => {
          // Ignore unsupported haptic rejection
        });
    } catch {
      // Ignore browser/driver haptic errors
    }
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

    if (
      this.heldKeys.has(this.keybinds.moveLeft) ||
      (!this.localCoop && !this.boundKeySet.has('ArrowLeft') && this.heldKeys.has('ArrowLeft'))
    ) {
      moveX -= 1;
    }
    if (
      this.heldKeys.has(this.keybinds.moveRight) ||
      (!this.localCoop && !this.boundKeySet.has('ArrowRight') && this.heldKeys.has('ArrowRight'))
    ) {
      moveX += 1;
    }
    if (
      this.heldKeys.has(this.keybinds.moveUp) ||
      (!this.localCoop && !this.boundKeySet.has('ArrowUp') && this.heldKeys.has('ArrowUp'))
    ) {
      moveZ -= 1;
    }
    if (
      this.heldKeys.has(this.keybinds.moveDown) ||
      (!this.localCoop && !this.boundKeySet.has('ArrowDown') && this.heldKeys.has('ArrowDown'))
    ) {
      moveZ += 1;
    }

    let sprint = this.heldKeys.has(this.keybinds.sprint);
    const gp = this.pollGamepad(0);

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

    const mousePunch = this.mouseButtons.has(0);
    const mouseGrab = this.controlPreset === 'office' && this.mouseButtons.has(2);
    const mouseDropkick =
      this.controlPreset === 'party_animals'
        ? this.mouseButtons.has(2)
        : this.mouseButtons.has(1);
    const mouseHeadbutt =
      this.controlPreset === 'party_animals' && this.mouseButtons.has(1) && !sprint;
    const mouseDodge =
      this.controlPreset === 'party_animals' && this.mouseButtons.has(1) && sprint;

    const jump = this.consumeAction(
      'jump',
      this.isP1ActionHeld('jump') || gp.jump || this.touchActions.jump,
      now
    );
    const punch = this.consumeAction(
      'punch',
      this.isP1ActionHeld('punch') || mousePunch || gp.punch || this.touchActions.punch,
      now
    );
    const grab = this.consumeAction(
      'grab',
      this.isP1ActionHeld('grab') || mouseGrab || gp.grab || this.touchActions.grab,
      now
    );
    const dropkick = this.consumeAction(
      'dropkick',
      this.isP1ActionHeld('dropkick') || mouseDropkick || gp.dropkick || this.touchActions.dropkick,
      now
    );
    const headbutt = this.consumeAction(
      'headbutt',
      this.isP1ActionHeld('headbutt') || mouseHeadbutt || gp.headbutt || this.touchActions.headbutt,
      now
    );
    const dodge = this.consumeAction(
      'dodge',
      this.isP1ActionHeld('dodge') || mouseDodge || gp.dodge || this.touchActions.dodge,
      now
    );
    const guard = this.consumeAction(
      'guard',
      this.isP1ActionHeld('guard') || gp.guard || this.touchActions.guard,
      now
    );
    const ult = this.consumeAction(
      'ult',
      this.isP1ActionHeld('ult') || gp.ult || this.touchActions.ult,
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
      ult,
      emote,
      spectatorItem: this.spectatorItem,
      seq: this.seq,
    };
  }

  getP2Input(): PlayerInput {
    const now = performance.now();
    if (!this.inMatch || !this.localCoop) {
      return {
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
        ult: false,
        emote: null,
        seq: this.seqP2,
      };
    }

    let moveX = 0;
    let moveZ = 0;
    if (this.heldKeys.has('ArrowLeft')) moveX -= 1;
    if (this.heldKeys.has('ArrowRight')) moveX += 1;
    if (this.heldKeys.has('ArrowUp')) moveZ -= 1;
    if (this.heldKeys.has('ArrowDown')) moveZ += 1;

    const gp2 = this.pollGamepad(1);
    moveX += gp2.moveX;
    moveZ += gp2.moveZ;

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    } else if (mag < 0.01) {
      moveX = 0;
      moveZ = 0;
    }

    const sprint = this.heldKeys.has('ShiftRight') || gp2.sprint;
    const jump = this.consumeP2Action(
      'jump',
      this.heldKeys.has('Numpad0') || this.heldKeys.has('Enter') || gp2.jump,
      now
    );
    const punch = this.consumeP2Action(
      'punch',
      this.heldKeys.has('Numpad1') || this.heldKeys.has('Slash') || gp2.punch,
      now
    );
    const grab = this.consumeP2Action(
      'grab',
      this.heldKeys.has('Numpad2') || this.heldKeys.has('Period') || gp2.grab,
      now
    );
    const dropkick = this.consumeP2Action(
      'dropkick',
      this.heldKeys.has('Numpad3') || this.heldKeys.has('Comma') || gp2.dropkick,
      now
    );
    const headbutt = this.consumeP2Action(
      'headbutt',
      this.heldKeys.has('Numpad4') || this.heldKeys.has('Semicolon') || gp2.headbutt,
      now
    );
    const dodge = this.consumeP2Action(
      'dodge',
      this.heldKeys.has('Numpad5') || this.heldKeys.has('Quote') || gp2.dodge,
      now
    );
    const guard = this.consumeP2Action(
      'guard',
      this.heldKeys.has('Numpad6') || this.heldKeys.has('BracketRight') || gp2.guard,
      now
    );
    const ult = this.consumeP2Action(
      'ult',
      this.heldKeys.has('Numpad7') || this.heldKeys.has('Backslash') || gp2.ult,
      now
    );

    this.seqP2 += 1;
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
      ult,
      emote: null,
      seq: this.seqP2,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    this.canvas.removeEventListener('mousedown', this.handleCanvasMouseDown);
    this.canvas.removeEventListener('auxclick', this.handleCanvasAuxClick);
    this.canvas.removeEventListener('contextmenu', this.handleCanvasContextMenu);
    this.onGamepadChange = null;
    this.onPhotoToggle = null;
    this.onSpectatorItemChange = null;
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
      this.pendingEdgeP2[k] = false;
      this.pulseUntilP2[k] = 0;
      this.prevGamepadActions[k] = false;
      this.prevGamepad2Actions[k] = false;
      this.touchActions[k] = false;
    });
  }

  private isSprintHeldForMouse(shiftKey = false): boolean {
    return (
      this.heldKeys.has(this.keybinds.sprint) ||
      this.touchSprint ||
      (shiftKey && (this.keybinds.sprint === 'ShiftLeft' || this.keybinds.sprint === 'ShiftRight'))
    );
  }

  private resolveMouseAction(button: number, sprintHeld: boolean): ActionKey | null {
    if (this.controlPreset === 'party_animals') {
      if (button === 0) return 'punch';
      if (button === 2) return 'dropkick';
      if (button === 1) return sprintHeld ? 'dodge' : 'headbutt';
      return null;
    }
    if (button === 0) return 'punch';
    if (button === 2) return 'grab';
    if (button === 1) return 'dropkick';
    return null;
  }

  private getSecondaryP1Codes(action: ActionKey): readonly string[] {
    switch (action) {
      case 'grab':
        return this.controlPreset === 'party_animals' ? SEC_GRAB_PARTY : SEC_GRAB_OFFICE;
      case 'dropkick':
        return SEC_DROPKICK;
      case 'headbutt':
        return SEC_HEADBUTT;
      case 'guard':
        return SEC_GUARD;
      case 'dodge':
        return this.localCoop ? SEC_DODGE_COOP : SEC_DODGE_SOLO;
      case 'ult':
        return SEC_ULT;
      default:
        return SEC_EMPTY;
    }
  }

  private isSecondaryP1Alias(code: string, action: ActionKey): boolean {
    if (this.boundKeySet.has(code)) return false;
    return this.getSecondaryP1Codes(action).includes(code);
  }

  private isSprintRollComboHeld(): boolean {
    return (
      this.controlPreset === 'party_animals' &&
      this.heldKeys.has(this.keybinds.sprint) &&
      this.heldKeys.has(this.keybinds.headbutt)
    );
  }

  private isP1ActionHeld(action: ActionKey): boolean {
    if (action === 'dodge' && this.isSprintRollComboHeld()) {
      return true;
    }
    if (action !== 'ult' && this.heldKeys.has(this.keybinds[action])) {
      // In Party Animals preset, Shift + Headbutt (KeyL) performs Commando Roll instead of Headbutt
      if (!(action === 'headbutt' && this.isSprintRollComboHeld())) {
        return true;
      }
    }
    for (const code of this.getSecondaryP1Codes(action)) {
      if (!this.boundKeySet.has(code) && this.heldKeys.has(code)) {
        return true;
      }
    }
    return false;
  }

  private matchP1PressedAction(code: string): ActionKey | null {
    if (
      this.controlPreset === 'party_animals' &&
      code === this.keybinds.headbutt &&
      this.heldKeys.has(this.keybinds.sprint)
    ) {
      return 'dodge';
    }
    if (this.isSecondaryP1Alias(code, 'ult')) {
      return 'ult';
    }
    const actions: Array<Exclude<ActionKey, 'ult'>> = [
      'jump',
      'punch',
      'grab',
      'dropkick',
      'headbutt',
      'dodge',
      'guard',
    ];
    for (const act of actions) {
      if (code === this.keybinds[act] || this.isSecondaryP1Alias(code, act)) {
        return act;
      }
    }
    return null;
  }

  private matchP2PressedAction(code: string): ActionKey | null {
    if (code === 'Numpad0' || code === 'Enter') return 'jump';
    if (code === 'Numpad1' || code === 'Slash') return 'punch';
    if (code === 'Numpad2' || code === 'Period') return 'grab';
    if (code === 'Numpad3' || code === 'Comma') return 'dropkick';
    if (code === 'Numpad4' || code === 'Semicolon') return 'headbutt';
    if (code === 'Numpad5' || code === 'Quote') return 'dodge';
    if (code === 'Numpad6' || code === 'BracketRight') return 'guard';
    if (code === 'Numpad7' || code === 'Backslash') return 'ult';
    return null;
  }

  private latchP2Action(action: ActionKey): void {
    this.pendingEdgeP2[action] = true;
    this.pulseUntilP2[action] = performance.now() + MIN_PULSE_MS;
  }

  private consumeP2Action(action: ActionKey, held: boolean, now: number): boolean {
    const active = held || this.pendingEdgeP2[action] || now < this.pulseUntilP2[action];
    this.pendingEdgeP2[action] = false;
    return active;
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
      code === this.keybinds.jump ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      (this.localCoop && (code === 'Slash' || code === 'Quote'))
    );
  }

  private getConnectedGamepad(playerSlot = 0): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    let pads: (Gamepad | null)[];
    try {
      pads = navigator.getGamepads();
    } catch {
      return null;
    }
    let found = 0;
    for (let i = 0; i < pads.length; i += 1) {
      const p = pads[i];
      if (p?.connected) {
        if (found === playerSlot) {
          return p;
        }
        found += 1;
      }
    }
    return null;
  }

  private pollGamepad(playerSlot = 0): {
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
    ult: boolean;
  } {
    if (!this.inMatch) {
      return EMPTY_GAMEPAD_STATE;
    }

    const pad = this.getConnectedGamepad(playerSlot);
    if (!pad) {
      this.resetGamepadSlotState(playerSlot);
      return EMPTY_GAMEPAD_STATE;
    }

    const deadzone = 0.16;
    const rawX = pad.axes[0] ?? 0;
    const rawZ = pad.axes[1] ?? 0;
    const rawMag = Math.hypot(rawX, rawZ);
    let moveX = 0;
    let moveZ = 0;
    if (rawMag > deadzone) {
      const scaled = Math.min(1, (rawMag - deadzone) / (1 - deadzone));
      moveX = (rawX / rawMag) * scaled;
      moveZ = (rawZ / rawMag) * scaled;
    }

    if (pad.buttons[14]?.pressed) moveX -= 1;
    if (pad.buttons[15]?.pressed) moveX += 1;
    if (pad.buttons[12]?.pressed) moveZ -= 1;
    if (pad.buttons[13]?.pressed) moveZ += 1;

    const btn = (idx: number): boolean => Boolean(pad?.buttons[idx]?.pressed);

    const sprint = btn(4) || btn(6);
    const jump = btn(0);
    const headbutt = btn(1);
    const dropkick = btn(2);
    const ult = btn(3);
    const punch = btn(7);
    const grab = btn(5);
    const dodge = btn(8) || btn(10);
    const guard = btn(9) || btn(11);

    const prevMap = playerSlot === 1 ? this.prevGamepad2Actions : this.prevGamepadActions;
    const checkEdge = (action: ActionKey, pressed: boolean): void => {
      if (pressed && !prevMap[action]) {
        if (playerSlot === 1) {
          this.latchP2Action(action);
        } else {
          this.latchAction(action);
        }
      }
      prevMap[action] = pressed;
    };

    checkEdge('jump', jump);
    checkEdge('headbutt', headbutt);
    checkEdge('dropkick', dropkick);
    checkEdge('punch', punch);
    checkEdge('grab', grab);
    checkEdge('dodge', dodge);
    checkEdge('guard', guard);
    checkEdge('ult', ult);

    return { moveX, moveZ, sprint, jump, punch, grab, dropkick, headbutt, dodge, guard, ult };
  }
}
