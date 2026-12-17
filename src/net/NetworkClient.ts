import type {
  AccessoryId,
  AnimalId,
  ClientMessage,
  GameSnapshot,
  LanInfo,
  LobbySettings,
  LobbyState,
  PlayerInput,
  ServerMessage,
} from '../../shared/types';
import type { IGameSession } from './LocalGameClient';

export type { IGameSession };

export interface NetworkCallbacks {
  onOpen?: () => void;
  onRoomJoined?: (payload: { roomCode: string; playerId: string; lobby: LobbyState }) => void;
  onLobbyState?: (lobby: LobbyState) => void;
  onSnapshot?: (snapshot: GameSnapshot) => void;
  onPing?: (pingMs: number) => void;
  onError?: (message: string) => void;
  onDisconnect?: (reason?: string) => void;
}

const MOVE_THROTTLE_MS = 16;
const PING_INTERVAL_MS = 2500;

export class NetworkClient implements IGameSession {
  private readonly callbacks: NetworkCallbacks;
  private ws: WebSocket | null = null;
  private readonly queue: ClientMessage[] = [];
  private disposed = false;
  private intentionalClose = false;
  private hasOpened = false;

  private lastSentInput: PlayerInput | null = null;
  private lastSendTime = 0;
  private pendingMoveInput: PlayerInput | null = null;
  private pendingTimer: number | null = null;
  private pingTimer: number | null = null;
  private smoothedRttMs: number | null = null;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  static async fetchLanInfo(): Promise<LanInfo> {
    try {
      const res = await fetch('/api/lan-info');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as Partial<LanInfo>;
      return {
        ips: Array.isArray(data.ips) ? data.ips.filter((x) => typeof x === 'string') : [],
        port: typeof data.port === 'number' ? data.port : Number(location.port) || 3000,
        publicUrl:
          typeof data.publicUrl === 'string' && data.publicUrl.length > 0 ? data.publicUrl : null,
      };
    } catch {
      return {
        ips: [],
        port: Number(location.port) || 3000,
        publicUrl: null,
      };
    }
  }

  fetchLanInfo(): Promise<LanInfo> {
    return NetworkClient.fetchLanInfo();
  }

  connect(): void {
    if (this.disposed) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.intentionalClose = false;
    this.hasOpened = false;
    const protocol = location.protocol === 'https:' ? 'wss://' : 'ws://';
    const wsUrl = `${protocol}${location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.disposed || this.ws !== ws) return;
      this.hasOpened = true;
      this.flushQueue();
      this.startPingLoop();
      this.callbacks.onOpen?.();
    };

    ws.onmessage = (event) => {
      if (this.disposed || this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(event.data)) as ServerMessage;
        this.dispatchServerMessage(msg);
      } catch {
        this.callbacks.onError?.('Phản hồi từ máy chủ không hợp lệ.');
      }
    };

    ws.onerror = () => {
      if (this.disposed || this.ws !== ws || this.intentionalClose) return;
      if (this.hasOpened) {
        this.callbacks.onError?.('Lỗi kết nối WebSocket.');
      }
    };

    ws.onclose = (ev) => {
      if (this.ws === ws) {
        this.ws = null;
      }
      this.clearPendingInput();
      this.stopPingLoop();
      if (!this.disposed && !this.intentionalClose) {
        const fallback = this.hasOpened
          ? 'Mất kết nối tới máy chủ.'
          : 'Không thể kết nối tới máy chủ WebSocket.';
        this.callbacks.onDisconnect?.(ev.reason || fallback);
      }
    };
  }

  createRoom(name: string, animal: AnimalId, accessory?: AccessoryId): void {
    this.connect();
    this.send({ type: 'create_room', name, animal, accessory });
  }

  joinRoom(
    roomCode: string,
    name: string,
    animal: AnimalId,
    accessory?: AccessoryId
  ): void {
    this.connect();
    this.send({
      type: 'join_room',
      roomCode: roomCode.trim().toUpperCase(),
      name,
      animal,
      accessory,
    });
  }

  selectAnimal(animal: AnimalId): void {
    this.send({ type: 'select_animal', animal });
  }

  selectAccessory(accessory: AccessoryId): void {
    this.send({ type: 'select_accessory', accessory });
  }

  updateSettings(settings: Partial<LobbySettings>): void {
    this.send({ type: 'update_settings', settings });
  }

  toggleReady(): void {
    this.send({ type: 'toggle_ready' });
  }

  startGame(): void {
    this.send({ type: 'start_game' });
  }

  sendInput(input: PlayerInput): void {
    if (this.disposed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    const quantized: PlayerInput = {
      moveX: Math.round(input.moveX * 1000) / 1000,
      moveZ: Math.round(input.moveZ * 1000) / 1000,
      sprint: Boolean(input.sprint),
      jump: Boolean(input.jump),
      punch: Boolean(input.punch),
      grab: Boolean(input.grab),
      dropkick: Boolean(input.dropkick),
      headbutt: Boolean(input.headbutt),
      emote: input.emote ?? null,
      seq: input.seq,
    };

    const prev = this.lastSentInput;
    const hasEmote = quantized.emote !== null && quantized.emote !== undefined;
    const buttonsChanged =
      !prev ||
      prev.sprint !== quantized.sprint ||
      prev.jump !== quantized.jump ||
      prev.punch !== quantized.punch ||
      prev.grab !== quantized.grab ||
      prev.dropkick !== quantized.dropkick ||
      prev.headbutt !== quantized.headbutt;

    const stoppedMoving =
      Boolean(prev) &&
      (prev!.moveX !== 0 || prev!.moveZ !== 0) &&
      quantized.moveX === 0 &&
      quantized.moveZ === 0;

    const moveChanged =
      !prev ||
      Math.abs(prev.moveX - quantized.moveX) > 0.01 ||
      Math.abs(prev.moveZ - quantized.moveZ) > 0.01;

    if (hasEmote || buttonsChanged || stoppedMoving) {
      this.clearPendingInput();
      this.emitInput(quantized);
      return;
    }

    if (!moveChanged) {
      return;
    }

    const now = performance.now();
    const elapsed = now - this.lastSendTime;
    if (elapsed >= MOVE_THROTTLE_MS) {
      this.clearPendingInput();
      this.emitInput(quantized);
      return;
    }

    this.pendingMoveInput = quantized;
    if (this.pendingTimer === null) {
      this.pendingTimer = window.setTimeout(() => {
        this.pendingTimer = null;
        if (this.pendingMoveInput && !this.disposed) {
          const next = this.pendingMoveInput;
          this.pendingMoveInput = null;
          this.emitInput(next);
        }
      }, MOVE_THROTTLE_MS - elapsed);
    }
  }

  requestPlayAgain(): void {
    this.send({ type: 'play_again' });
  }

  leave(): void {
    this.intentionalClose = true;
    this.clearPendingInput();
    this.stopPingLoop();
    this.queue.length = 0;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: 'leave_room' } satisfies ClientMessage));
      } catch {
        // ignore close race
      }
    }
    this.closeSocket();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.intentionalClose = true;
    this.clearPendingInput();
    this.stopPingLoop();
    this.queue.length = 0;
    this.closeSocket();
  }

  private emitInput(input: PlayerInput): void {
    this.lastSendTime = performance.now();
    this.lastSentInput = { ...input, emote: null };
    this.send({ type: 'input', input });
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.sendPing();
    this.pingTimer = window.setInterval(() => {
      this.sendPing();
    }, PING_INTERVAL_MS);
  }

  private sendPing(): void {
    if (this.disposed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.send({ type: 'ping', t: performance.now() });
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.smoothedRttMs = null;
  }

  private clearPendingInput(): void {
    this.pendingMoveInput = null;
    if (this.pendingTimer !== null) {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
  }

  private send(msg: ClientMessage): void {
    if (this.disposed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      if (msg.type !== 'input') {
        this.queue.push(msg);
      }
    }
  }

  private flushQueue(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.ws.send(JSON.stringify(next));
    }
  }

  private closeSocket(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private dispatchServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'room_joined':
        this.callbacks.onRoomJoined?.({
          roomCode: msg.roomCode,
          playerId: msg.playerId,
          lobby: msg.lobby,
        });
        break;
      case 'lobby_state':
        this.callbacks.onLobbyState?.(msg.lobby);
        break;
      case 'game_snapshot':
        this.callbacks.onSnapshot?.(msg.snapshot);
        break;
      case 'pong': {
        const sample = Math.max(0, performance.now() - msg.t);
        this.smoothedRttMs =
          this.smoothedRttMs === null ? sample : this.smoothedRttMs * 0.7 + sample * 0.3;
        this.callbacks.onPing?.(Math.round(this.smoothedRttMs));
        break;
      }
      case 'error':
        this.callbacks.onError?.(msg.message);
        break;
    }
  }
}
