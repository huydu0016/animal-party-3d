import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  ClientMessage,
  CustomMapDefinition,
  GameEvent,
  GameSnapshot,
  LanInfo,
  LobbyChatMessage,
  LobbySettings,
  LobbyState,
  MapChoice,
  MapId,
  PlayerInput,
  PublicRoomInfo,
  RosterEntry,
  ServerMessage,
  SkinId,
  TeamId,
  TitleId,
  TrailId,
  TransportMode,
  WeaponType,
} from '../../shared/types';
import {
  createWireSnapshotDecoder,
  createWireSnapshotEncoder,
  type WireSnapshot,
  type WireSnapshotDecoder,
  type WireSnapshotEncoder,
} from '../../shared/snapshotCodec';
import type { IGameSession } from './LocalGameClient';
import { P2PManager } from './P2PManager';

export type { IGameSession };

export interface NetworkCallbacks {
  onOpen?: () => void;
  onRoomJoined?: (payload: { roomCode: string; playerId: string; lobby: LobbyState }) => void;
  onLobbyState?: (lobby: LobbyState) => void;
  onLobbyChat?: (message: LobbyChatMessage) => void;
  onP2PStart?: (payload: { roster: RosterEntry[]; settings: LobbySettings }) => void;
  onSnapshot?: (snapshot: GameSnapshot) => void;
  onPeerInput?: (peerId: string, input: PlayerInput) => void;
  onPeerPlayAgain?: (peerId: string) => void;
  onPeerVoteMap?: (peerId: string, map: MapId) => void;
  onPeerDojoSpawn?: (peerId: string, weapon: WeaponType) => void;
  onPeerPlazaInteract?: (peerId: string) => void;
  onHostBye?: () => void;
  onPing?: (pingMs: number) => void;
  onError?: (message: string) => void;
  onDisconnect?: (reason?: string) => void;
}

const WS_MOVE_THROTTLE_MS = 33;
const P2P_MOVE_THROTTLE_MS = 25;
const WS_HOLD_KEEPALIVE_MS = 500;
const P2P_HOLD_KEEPALIVE_MS = 120;
const WS_MOVE_MAX_BUFFER = 8192;
const PING_INTERVAL_MS = 2500;
const RTT_WINDOW_SIZE = 5;

export class NetworkClient implements IGameSession {
  private readonly callbacks: NetworkCallbacks;
  private readonly p2p: P2PManager;
  private ws: WebSocket | null = null;
  private readonly queue: ClientMessage[] = [];
  private disposed = false;
  private intentionalClose = false;
  private hasOpened = false;

  private transportMode: TransportMode = 'server';
  private localPlayerId: string | null = null;
  private currentLobby: LobbyState | null = null;

  private inputSeq = 0;
  private lastSentInput: PlayerInput | null = null;
  private lastSendTime = 0;
  private pendingMoveInput: PlayerInput | null = null;
  private pendingTimer: number | null = null;

  private pingTimer: number | null = null;
  private smoothedRttMs: number | null = null;
  private readonly rttSamples: number[] = [];

  private lastP2PTick = 0;
  private bufferedP2PEvents: GameEvent[] = [];
  private lastP2PSnapshot: GameSnapshot | null = null;
  private eventFlushTimer: number | null = null;
  private readonly wsSnapshotDecoder: WireSnapshotDecoder = createWireSnapshotDecoder();
  private readonly p2pSnapshotDecoder: WireSnapshotDecoder = createWireSnapshotDecoder();
  private readonly p2pSnapshotEncoder: WireSnapshotEncoder = createWireSnapshotEncoder({
    keyframeInterval: 45,
  });

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
    this.p2p = new P2PManager({
      onSignalSend: (targetId, signal) => {
        this.send({ type: 'rtc_signal', targetId, signal });
      },
      onReadyChange: (ready) => {
        this.send({ type: 'rtc_ready', ready });
      },
      onGuestChannelOpen: () => {
        this.p2pSnapshotEncoder.markFullSync();
      },
      onPeerInput: (peerId, input) => {
        this.callbacks.onPeerInput?.(peerId, input);
      },
      onPeerPlayAgain: (peerId) => {
        this.callbacks.onPeerPlayAgain?.(peerId);
      },
      onPeerVoteMap: (peerId, map) => {
        this.callbacks.onPeerVoteMap?.(peerId, map);
      },
      onPeerDojoSpawn: (peerId, weapon) => {
        this.callbacks.onPeerDojoSpawn?.(peerId, weapon);
      },
      onPeerPlazaInteract: (peerId) => {
        this.callbacks.onPeerPlazaInteract?.(peerId);
      },
      onSnapshot: (snap) => {
        this.handleIncomingP2PSnapshot(snap);
      },
      onEvents: (events) => {
        this.handleIncomingP2PEvents(events);
      },
      onHostBye: () => {
        this.callbacks.onHostBye?.();
      },
      onPing: (pingMs) => {
        if (this.transportMode === 'p2p-guest') {
          this.callbacks.onPing?.(pingMs);
        }
      },
    });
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

  static async fetchPublicRooms(): Promise<PublicRoomInfo[]> {
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = (await res.json()) as { rooms?: PublicRoomInfo[] };
      return Array.isArray(data.rooms) ? data.rooms : [];
    } catch {
      return [];
    }
  }

  fetchPublicRooms(): Promise<PublicRoomInfo[]> {
    return NetworkClient.fetchPublicRooms();
  }

  getTransportMode(): TransportMode {
    return this.transportMode;
  }

  getCachedP2PPingMs(): number | null {
    return this.p2p.getLastPingMs();
  }

  canStartP2P(lobby?: LobbyState | null): boolean {
    if (typeof RTCPeerConnection === 'undefined') return false;
    const target = lobby ?? this.currentLobby;
    if (!target) return false;
    const nonHostPlayers = target.players.filter((p) => p.id !== target.hostId);
    return nonHostPlayers.every((p) => Boolean(p.p2pReady));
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
      this.wsSnapshotDecoder.reset();
      this.stopPingLoop();
      this.p2p.closeAll();
      if (!this.disposed && !this.intentionalClose) {
        const fallback = this.hasOpened
          ? 'Mất kết nối tới máy chủ.'
          : 'Không thể kết nối tới máy chủ WebSocket.';
        this.callbacks.onDisconnect?.(ev.reason || fallback);
      }
    };
  }

  createRoom(
    name: string,
    animal: AnimalId,
    accessory?: AccessoryId,
    loadout?: AccessoryLoadout,
    skin?: SkinId,
    trail?: TrailId,
    title?: TitleId
  ): void {
    this.connect();
    this.send({ type: 'create_room', name, animal, accessory, loadout, skin, trail, title });
  }

  joinRoom(
    roomCode: string,
    name: string,
    animal: AnimalId,
    accessory?: AccessoryId,
    loadout?: AccessoryLoadout,
    skin?: SkinId,
    trail?: TrailId,
    title?: TitleId
  ): void {
    this.connect();
    this.send({
      type: 'join_room',
      roomCode: roomCode.trim().toUpperCase(),
      name,
      animal,
      accessory,
      loadout,
      skin,
      trail,
      title,
    });
  }

  selectAnimal(animal: AnimalId): void {
    this.send({ type: 'select_animal', animal });
  }

  selectAccessory(accessory: AccessoryId): void {
    this.send({ type: 'select_accessory', accessory });
  }

  selectLoadout(loadout: AccessoryLoadout): void {
    this.send({ type: 'select_loadout', loadout });
  }

  selectSkin(skin: SkinId): void {
    this.send({ type: 'select_skin', skin });
  }

  selectCosmetics(trail?: TrailId, title?: TitleId): void {
    this.send({ type: 'select_cosmetics', trail, title });
  }

  spawnDojoWeapon(weapon: WeaponType): void {
    if (this.transportMode === 'p2p-guest') {
      this.p2p.sendDojoSpawnToHost(weapon);
      return;
    }
    this.send({ type: 'dojo_spawn_weapon', weapon });
  }

  setCustomMap(customMap: CustomMapDefinition | null): void {
    this.send({ type: 'set_custom_map', customMap });
  }

  sendPlazaInteract(): void {
    if (this.transportMode === 'p2p-guest') {
      this.p2p.sendPlazaInteractToHost();
      return;
    }
    this.send({ type: 'plaza_interact' });
  }

  selectTeam(team: TeamId): void {
    this.send({ type: 'select_team', team });
  }

  sendLobbyChat(stickerId: string): void {
    this.send({ type: 'lobby_chat', stickerId });
  }

  updateSettings(settings: Partial<LobbySettings>): void {
    this.send({ type: 'update_settings', settings });
  }

  toggleReady(): void {
    this.send({ type: 'toggle_ready' });
  }

  startGame(mode?: 'p2p' | 'server'): void {
    const resolvedMode = mode ?? (this.canStartP2P() ? 'p2p' : 'server');
    this.send({ type: 'start_game', mode: resolvedMode });
  }

  broadcastP2PSnapshot(snap: GameSnapshot, forceFull = false): void {
    const wire = this.p2pSnapshotEncoder.encode(snap, forceFull);
    this.p2p.broadcastSnapshot(wire);
  }

  markP2PFullSync(): void {
    this.p2pSnapshotEncoder.markFullSync();
  }

  broadcastP2PEvents(events: GameEvent[]): void {
    this.p2p.broadcastEvents(events);
  }

  broadcastP2PHostBye(): void {
    this.p2p.broadcastHostBye();
  }

  notifyP2PMatchEnded(): void {
    this.send({ type: 'p2p_match_ended' });
  }

  sendInput(input: PlayerInput): void {
    if (this.disposed || this.transportMode === 'p2p-host') {
      return;
    }

    if (this.transportMode === 'p2p-guest') {
      if (!this.p2p.isGuestReady()) return;
    } else if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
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
      dodge: Boolean(input.dodge),
      guard: Boolean(input.guard),
      ult: Boolean(input.ult),
      emote: input.emote ?? null,
      spectatorItem: input.spectatorItem ?? 'tomato',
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
      prev.headbutt !== quantized.headbutt ||
      Boolean(prev.dodge) !== Boolean(quantized.dodge) ||
      Boolean(prev.guard) !== Boolean(quantized.guard) ||
      Boolean(prev.ult) !== Boolean(quantized.ult) ||
      (prev.spectatorItem ?? 'tomato') !== quantized.spectatorItem;

    const stoppedMoving =
      Boolean(prev) &&
      (prev!.moveX !== 0 || prev!.moveZ !== 0) &&
      quantized.moveX === 0 &&
      quantized.moveZ === 0;

    const moveChanged =
      !prev ||
      Math.abs(prev.moveX - quantized.moveX) > 0.01 ||
      Math.abs(prev.moveZ - quantized.moveZ) > 0.01;

    const isMovingOrSprinting =
      quantized.moveX !== 0 || quantized.moveZ !== 0 || quantized.sprint;
    const keepaliveMs =
      this.transportMode === 'p2p-guest' ? P2P_HOLD_KEEPALIVE_MS : WS_HOLD_KEEPALIVE_MS;
    const heartbeatDue =
      isMovingOrSprinting && performance.now() - this.lastSendTime >= keepaliveMs;

    if (!hasEmote && !buttonsChanged && !stoppedMoving && !moveChanged && !heartbeatDue) {
      input.seq = this.inputSeq;
      return;
    }

    const isUrgentEdge = hasEmote || buttonsChanged || stoppedMoving;
    // Backpressure guard: drop non-urgent intermediate move updates when WS send buffer is congested
    if (
      !isUrgentEdge &&
      this.transportMode !== 'p2p-guest' &&
      this.ws &&
      this.ws.bufferedAmount > WS_MOVE_MAX_BUFFER
    ) {
      input.seq = this.inputSeq;
      return;
    }

    this.inputSeq += 1;
    const seq = this.inputSeq;
    input.seq = seq;
    quantized.seq = seq;

    if (isUrgentEdge || heartbeatDue) {
      this.clearPendingInput();
      this.emitInput(quantized);
      return;
    }

    const throttleMs =
      this.transportMode === 'p2p-guest' ? P2P_MOVE_THROTTLE_MS : WS_MOVE_THROTTLE_MS;
    const now = performance.now();
    const elapsed = now - this.lastSendTime;
    if (elapsed >= throttleMs) {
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
          if (
            this.transportMode !== 'p2p-guest' &&
            this.ws &&
            this.ws.bufferedAmount > WS_MOVE_MAX_BUFFER
          ) {
            return;
          }
          this.emitInput(next);
        }
      }, throttleMs - elapsed);
    }
  }

  voteMap(map: MapId): void {
    if (this.transportMode === 'p2p-guest') {
      this.p2p.sendVoteMapToHost(map);
      return;
    }
    this.send({ type: 'vote_map', map });
  }

  requestPlayAgain(_nextMap?: MapChoice): void {
    if (this.transportMode === 'p2p-guest') {
      this.lastP2PTick = 0;
      this.bufferedP2PEvents = [];
      this.p2p.sendPlayAgainToHost();
      return;
    }
    this.send({ type: 'play_again' });
  }

  leave(): void {
    this.intentionalClose = true;
    this.clearPendingInput();
    this.clearP2PState();
    this.wsSnapshotDecoder.reset();
    this.stopPingLoop();
    this.p2p.closeAll();
    this.queue.length = 0;
    this.localPlayerId = null;
    this.currentLobby = null;
    this.lastSentInput = null;
    this.inputSeq = 0;
    this.transportMode = 'server';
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
    this.clearP2PState();
    this.wsSnapshotDecoder.reset();
    this.stopPingLoop();
    this.p2p.dispose();
    this.queue.length = 0;
    this.closeSocket();
  }

  private emitInput(input: PlayerInput): void {
    this.lastSendTime = performance.now();
    this.lastSentInput = { ...input, emote: null };
    if (this.transportMode === 'p2p-guest') {
      this.p2p.sendInputToHost(input);
    } else {
      this.send({ type: 'input', input });
    }
  }

  private handleIncomingP2PSnapshot(rawSnap: WireSnapshot | GameSnapshot): void {
    if (this.disposed || this.transportMode !== 'p2p-guest') return;
    const snap = this.p2pSnapshotDecoder.decode(rawSnap);

    const isResetToRound1 =
      snap.phase === 'playing' &&
      snap.round === 1 &&
      this.lastP2PSnapshot?.phase === 'match_end';
    if (isResetToRound1) {
      this.lastP2PTick = 0;
    }

    const tick = snap.tick ?? 0;
    if (tick > 0 && tick <= this.lastP2PTick) {
      return;
    }
    if (tick > 0) {
      this.lastP2PTick = tick;
    }

    if (this.eventFlushTimer !== null) {
      window.clearTimeout(this.eventFlushTimer);
      this.eventFlushTimer = null;
    }

    const mergedEvents =
      this.bufferedP2PEvents.length > 0
        ? [...this.bufferedP2PEvents, ...(snap.events ?? [])]
        : (snap.events ?? []);
    this.bufferedP2PEvents = [];

    const delivered: GameSnapshot =
      mergedEvents !== snap.events ? { ...snap, events: mergedEvents } : snap;
    this.lastP2PSnapshot = delivered;
    this.callbacks.onSnapshot?.(delivered);
  }

  private handleIncomingP2PEvents(events: GameEvent[]): void {
    if (this.disposed || this.transportMode !== 'p2p-guest' || events.length === 0) return;
    this.bufferedP2PEvents.push(...events);
    if (this.eventFlushTimer === null) {
      this.eventFlushTimer = window.setTimeout(() => {
        this.eventFlushTimer = null;
        if (
          !this.disposed &&
          this.transportMode === 'p2p-guest' &&
          this.bufferedP2PEvents.length > 0 &&
          this.lastP2PSnapshot
        ) {
          const evs = this.bufferedP2PEvents;
          this.bufferedP2PEvents = [];
          this.callbacks.onSnapshot?.({
            ...this.lastP2PSnapshot,
            events: evs,
          });
        }
      }, 45);
    }
  }

  private clearP2PState(): void {
    this.lastP2PTick = 0;
    this.bufferedP2PEvents = [];
    this.lastP2PSnapshot = null;
    this.p2pSnapshotDecoder.reset();
    this.p2pSnapshotEncoder.reset();
    if (this.eventFlushTimer !== null) {
      window.clearTimeout(this.eventFlushTimer);
      this.eventFlushTimer = null;
    }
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
    if (typeof document !== 'undefined' && document.hidden) return;
    this.send({ type: 'ping', t: performance.now() });
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.smoothedRttMs = null;
    this.rttSamples.length = 0;
  }

  private recordRttSample(sample: number): number {
    this.rttSamples.push(sample);
    if (this.rttSamples.length > RTT_WINDOW_SIZE) {
      this.rttSamples.shift();
    }
    const sorted = [...this.rttSamples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    this.smoothedRttMs =
      this.smoothedRttMs === null ? median : this.smoothedRttMs * 0.45 + median * 0.55;
    return Math.round(this.smoothedRttMs);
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
        this.localPlayerId = msg.playerId;
        this.currentLobby = msg.lobby;
        this.transportMode = 'server';
        this.wsSnapshotDecoder.reset();
        this.clearP2PState();
        this.callbacks.onRoomJoined?.({
          roomCode: msg.roomCode,
          playerId: msg.playerId,
          lobby: msg.lobby,
        });
        this.p2p.syncLobby(msg.lobby, msg.playerId);
        break;
      case 'lobby_state':
        this.currentLobby = msg.lobby;
        if (msg.lobby.phase === 'lobby') {
          this.transportMode = 'server';
          this.wsSnapshotDecoder.reset();
          this.clearP2PState();
        }
        this.callbacks.onLobbyState?.(msg.lobby);
        if (this.localPlayerId && msg.lobby.phase === 'lobby') {
          this.p2p.syncLobby(msg.lobby, this.localPlayerId);
        }
        break;
      case 'lobby_chat':
        this.callbacks.onLobbyChat?.(msg.message);
        break;
      case 'rtc_signal':
        void this.p2p.handleSignal(msg.fromId, msg.signal);
        break;
      case 'p2p_start':
        this.clearP2PState();
        this.inputSeq = 0;
        this.lastSentInput = null;
        this.clearPendingInput();
        this.transportMode =
          this.localPlayerId && this.localPlayerId === this.currentLobby?.hostId
            ? 'p2p-host'
            : 'p2p-guest';
        this.callbacks.onP2PStart?.({
          roster: msg.roster,
          settings: msg.settings,
        });
        if (this.transportMode === 'p2p-guest') {
          this.p2p.pingNow();
          const cached = this.p2p.getLastPingMs();
          if (cached !== null) {
            this.callbacks.onPing?.(cached);
          }
        }
        break;
      case 'game_snapshot':
        if (this.transportMode !== 'server') {
          this.transportMode = 'server';
        }
        this.callbacks.onSnapshot?.(
          this.wsSnapshotDecoder.decode(msg.snapshot as WireSnapshot | GameSnapshot)
        );
        break;
      case 'pong': {
        if (this.transportMode === 'p2p-host' || this.transportMode === 'p2p-guest') {
          break;
        }
        if (typeof document !== 'undefined' && document.hidden) {
          break;
        }
        const sample = Math.max(0, performance.now() - msg.t);
        if (sample > 4000 && this.rttSamples.length > 0) {
          break;
        }
        this.callbacks.onPing?.(this.recordRttSample(sample));
        break;
      }
      case 'error':
        this.callbacks.onError?.(msg.message);
        break;
    }
  }
}
