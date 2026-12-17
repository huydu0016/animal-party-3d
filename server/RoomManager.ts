import { WebSocket } from 'ws';
import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  BotDifficulty,
  ClientMessage,
  GameMode,
  GameSnapshot,
  HazardSnapshot,
  LobbyChatMessage,
  LobbyPlayer,
  LobbySettings,
  LobbyState,
  MapChoice,
  PlayerInput,
  RosterEntry,
  ServerMessage,
  SkinId,
  TeamId,
} from '../shared/types';
import {
  ACCESSORY_IDS,
  ANIMAL_IDS,
  BOT_DIFFICULTY_IDS,
  BOT_NAMES,
  BOT_PERSONALITY_IDS,
  GAME_MODE_IDS,
  loadoutPrimaryAccessory,
  LOBBY_STICKERS,
  MAP_IDS,
  normalizeLoadout,
  PHYSICS,
  PLAYER_COLORS,
  SKIN_IDS,
} from '../shared/constants';
import { GameSimulation } from '../shared/simulation/GameSimulation';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BROADCAST_INTERVAL = 1 / 40;

function r2(n: number): number {
  return Math.round(n * 100) / 100 || 0;
}

function compactHazard(h: HazardSnapshot): HazardSnapshot {
  if (h.map === 'submarine') {
    return { ...h, waterLevel: r2(h.waterLevel) };
  }
  if (h.map === 'iceberg') {
    return {
      ...h,
      tiles: h.tiles.map((t) => ({
        ...t,
        x: r2(t.x),
        z: r2(t.z),
        sinkY: r2(t.sinkY),
      })),
    };
  }
  if (h.map === 'train') {
    return {
      ...h,
      speed: r2(h.speed),
      swayX: r2(h.swayX),
      tunnelX: r2(h.tunnelX),
    };
  }
  if (h.map === 'volcano') {
    return {
      ...h,
      lavaLevel: r2(h.lavaLevel),
      geysers: h.geysers.map((g) => ({
        ...g,
        x: r2(g.x),
        z: r2(g.z),
        timer: r2(g.timer),
      })),
    };
  }
  if (h.map === 'stadium') {
    return {
      ...h,
      goalFlashTimer: r2(h.goalFlashTimer),
    };
  }
  if (h.map === 'hotpot') {
    return {
      ...h,
      time: r2(h.time),
      steamIntensity: r2(h.steamIntensity),
    };
  }
  if (h.map === 'pirate') {
    return {
      ...h,
      time: r2(h.time),
      waveRoll: r2(h.waveRoll),
      cannonCooldown: r2(h.cannonCooldown),
    };
  }
  if (h.map === 'blackhole') {
    return {
      ...h,
      time: r2(h.time),
      pullStrength: r2(h.pullStrength),
      timeToNext: r2(h.timeToNext),
    };
  }
  if (h.map === 'candy_factory') {
    return {
      ...h,
      time: r2(h.time),
      beltOffset: r2(h.beltOffset),
    };
  }
  if (h.map === 'ice_rink') {
    return {
      ...h,
      time: r2(h.time),
      goalFlashTimer: r2(h.goalFlashTimer),
    };
  }
  return {
    ...h,
    windX: r2(h.windX),
    windZ: r2(h.windZ),
    windStrength: r2(h.windStrength),
    planeTiltZ: r2(h.planeTiltZ),
  };
}

function compactSnapshot(s: GameSnapshot): GameSnapshot {
  const roundedProgress = s.koth
    ? Object.fromEntries(
        Object.entries(s.koth.progressByKey).map(([k, v]) => [k, r2(v)]),
      )
    : undefined;

  return {
    ...s,
    roundTimer: r2(s.roundTimer),
    phaseTimer: r2(s.phaseTimer),
    slowMoTimer: s.slowMoTimer !== undefined ? r2(s.slowMoTimer) : undefined,
    podiumBrawlTimer: s.podiumBrawlTimer !== undefined ? r2(s.podiumBrawlTimer) : undefined,
    fogRadius: s.fogRadius !== undefined && s.fogRadius !== null ? r2(s.fogRadius) : s.fogRadius,
    activeMutator: s.activeMutator
      ? {
          ...s.activeMutator,
          timeLeft: r2(s.activeMutator.timeLeft),
        }
      : s.activeMutator,
    fighters: s.fighters.map((f) => ({
      ...f,
      x: r2(f.x),
      y: r2(f.y),
      z: r2(f.z),
      vx: r2(f.vx),
      vy: r2(f.vy),
      vz: r2(f.vz),
      facing: r2(f.facing),
      tiltX: r2(f.tiltX),
      tiltZ: r2(f.tiltZ),
      spinY: r2(f.spinY),
      stamina: r2(f.stamina),
      hp: r2(f.hp),
      koTimer: r2(f.koTimer),
      actionTimer: r2(f.actionTimer),
      powerTimer: r2(f.powerTimer),
      emoteTimer: r2(f.emoteTimer),
      invulnTimer: r2(f.invulnTimer),
      frozenTimer: f.frozenTimer !== undefined ? r2(f.frozenTimer) : undefined,
      shockedTimer: f.shockedTimer !== undefined ? r2(f.shockedTimer) : undefined,
      struggleProgress: f.struggleProgress !== undefined ? r2(f.struggleProgress) : undefined,
      chargeRatio: f.chargeRatio !== undefined ? r2(f.chargeRatio) : undefined,
      guardHp: f.guardHp !== undefined ? r2(f.guardHp) : undefined,
      dodgeTimer: f.dodgeTimer !== undefined ? r2(f.dodgeTimer) : undefined,
      sizeScale: f.sizeScale !== undefined ? r2(f.sizeScale) : undefined,
      stumbleTimer: f.stumbleTimer !== undefined ? r2(f.stumbleTimer) : undefined,
      chillProgress: f.chillProgress !== undefined ? r2(f.chillProgress) : undefined,
    })),
    weapons: s.weapons.map((w) => ({
      ...w,
      x: r2(w.x),
      y: r2(w.y),
      z: r2(w.z),
      vx: r2(w.vx),
      vy: r2(w.vy),
      vz: r2(w.vz),
      rotY: r2(w.rotY),
      fuseTimer: r2(w.fuseTimer),
      maxFuse: r2(w.maxFuse),
      dropTargetY: r2(w.dropTargetY),
    })),
    projectiles: s.projectiles
      ? s.projectiles.map((p) => ({
          ...p,
          x: r2(p.x),
          y: r2(p.y),
          z: r2(p.z),
          vx: r2(p.vx),
          vy: r2(p.vy),
          vz: r2(p.vz),
          rotY: r2(p.rotY),
          fuseTimer: p.fuseTimer !== undefined ? r2(p.fuseTimer) : undefined,
        }))
      : undefined,
    candies: s.candies
      ? s.candies.map((cd) => ({
          ...cd,
          x: r2(cd.x),
          y: r2(cd.y),
          z: r2(cd.z),
          vx: r2(cd.vx),
          vy: r2(cd.vy),
          vz: r2(cd.vz),
          yaw: r2(cd.yaw),
        }))
      : undefined,
    mapVote: s.mapVote
      ? {
          ...s.mapVote,
          countdown: r2(s.mapVote.countdown),
        }
      : s.mapVote,
    crates: s.crates
      ? s.crates.map((c) => ({
          ...c,
          x: r2(c.x),
          y: r2(c.y),
          z: r2(c.z),
          vx: r2(c.vx),
          vy: r2(c.vy),
          vz: r2(c.vz),
          hp: r2(c.hp),
          yaw: r2(c.yaw),
        }))
      : undefined,
    mapProps: s.mapProps
      ? s.mapProps.map((mp) => ({
          ...mp,
          x: r2(mp.x),
          y: r2(mp.y),
          z: r2(mp.z),
          rotY: r2(mp.rotY),
          cooldown: r2(mp.cooldown),
          activeTimer: mp.activeTimer !== undefined ? r2(mp.activeTimer) : undefined,
        }))
      : undefined,
    ball: s.ball
      ? {
          ...s.ball,
          x: r2(s.ball.x),
          y: r2(s.ball.y),
          z: r2(s.ball.z),
          vx: r2(s.ball.vx),
          vy: r2(s.ball.vy),
          vz: r2(s.ball.vz),
          radius: r2(s.ball.radius),
          spinX: r2(s.ball.spinX),
          spinZ: r2(s.ball.spinZ),
        }
      : s.ball,
    koth:
      s.koth && roundedProgress
        ? {
            ...s.koth,
            x: r2(s.koth.x),
            y: r2(s.koth.y),
            z: r2(s.koth.z),
            radius: r2(s.koth.radius),
            progressByKey: roundedProgress,
          }
        : s.koth,
    hazard: compactHazard(s.hazard),
    events: s.events.map((e) => ({
      ...e,
      x: r2(e.x),
      y: r2(e.y),
      z: r2(e.z),
      intensity: e.intensity !== undefined ? r2(e.intensity) : undefined,
    })),
  };
}

interface RoomPlayer extends LobbyPlayer {
  ws: WebSocket;
  loadout: AccessoryLoadout;
  skin: SkinId;
  team: TeamId;
  p2pReady: boolean;
}

interface Room {
  code: string;
  hostId: string;
  phase: 'lobby' | 'playing';
  settings: LobbySettings;
  players: RoomPlayer[];
  simulation: GameSimulation | null;
  lastTickMs: number;
  broadcastAccum: number;
  voteRematchTimer: number;
}

interface ClientSession {
  playerId: string;
  roomCode: string | null;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private sessions = new Map<WebSocket, ClientSession>();
  private playerSeq = 0;
  private chatSeq = 0;
  private tickHandle: ReturnType<typeof setInterval>;
  private pingHandle: ReturnType<typeof setInterval>;

  constructor() {
    this.tickHandle = setInterval(() => this.tickAllRooms(), 1000 / 60);
    this.pingHandle = setInterval(() => {
      for (const ws of this.sessions.keys()) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.ping();
          } catch {
            // Ignore transient close during keepalive ping
          }
        }
      }
    }, 25000);
  }

  handleConnection(ws: WebSocket): void {
    const playerId = `p_${++this.playerSeq}`;
    this.sessions.set(ws, { playerId, roomCode: null });

    ws.on('message', (data) => {
      this.handleRawMessage(ws, data.toString());
    });

    ws.on('close', () => {
      this.handleDisconnect(ws);
    });

    ws.on('error', () => {
      this.handleDisconnect(ws);
    });
  }

  private handleRawMessage(ws: WebSocket, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(ws, { type: 'error', message: 'Dữ liệu gửi lên không hợp lệ!' });
      return;
    }

    if (!msg || typeof msg.type !== 'string') {
      this.send(ws, { type: 'error', message: 'Tin nhắn không hợp lệ!' });
      return;
    }

    this.handleMessage(ws, msg);
  }

  private handleMessage(ws: WebSocket, msg: ClientMessage): void {
    if (msg.type === 'ping') {
      this.send(ws, {
        type: 'pong',
        t: typeof msg.t === 'number' && Number.isFinite(msg.t) ? msg.t : 0,
      });
      return;
    }

    const session = this.sessions.get(ws);
    if (!session) return;

    switch (msg.type) {
      case 'create_room': {
        this.leaveCurrentRoom(ws, session);
        const code = this.generateRoomCode();
        const name = this.sanitizeName(msg.name);
        const animal = this.sanitizeAnimal(msg.animal);
        const accessory = this.sanitizeAccessory(msg.accessory);
        const loadout = normalizeLoadout(msg.loadout, accessory);
        const skin = this.sanitizeSkin(msg.skin);
        const hostPlayer: RoomPlayer = {
          id: session.playerId,
          name,
          animal,
          accessory: loadoutPrimaryAccessory(loadout),
          loadout,
          skin,
          team: 'red',
          color: PLAYER_COLORS[0],
          isHost: true,
          ready: true,
          p2pReady: false,
          ws,
        };

        const room: Room = {
          code,
          hostId: session.playerId,
          phase: 'lobby',
          settings: {
            map: 'random',
            botCount: 3,
            targetScore: PHYSICS.DEFAULT_TARGET_SCORE,
            botDifficulty: 'normal',
            gameMode: 'brawl',
          },
          players: [hostPlayer],
          simulation: null,
          lastTickMs: Date.now(),
          broadcastAccum: 0,
          voteRematchTimer: 0,
        };

        this.rooms.set(code, room);
        session.roomCode = code;
        const lobby = this.toLobbyState(room);
        this.send(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId: session.playerId,
          lobby,
        });
        break;
      }

      case 'join_room': {
        const code = (msg.roomCode || '').trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this.send(ws, { type: 'error', message: `Không tìm thấy phòng "${code}"!` });
          return;
        }
        if (room.phase !== 'lobby') {
          this.send(ws, { type: 'error', message: 'Phòng này đang trong trận đấu!' });
          return;
        }
        if (room.players.length >= PHYSICS.MAX_FIGHTERS) {
          this.send(ws, { type: 'error', message: 'Phòng đã đủ tối đa 6 người chơi!' });
          return;
        }

        if (session.roomCode && session.roomCode !== code) {
          this.leaveCurrentRoom(ws, session);
        }

        if (room.players.some((p) => p.id === session.playerId)) {
          const lobby = this.toLobbyState(room);
          this.send(ws, {
            type: 'room_joined',
            roomCode: code,
            playerId: session.playerId,
            lobby,
          });
          return;
        }

        const usedColors = new Set(room.players.map((p) => p.color));
        const color =
          PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
          PLAYER_COLORS[room.players.length % PLAYER_COLORS.length];

        const accessory = this.sanitizeAccessory(msg.accessory);
        const loadout = normalizeLoadout(msg.loadout, accessory);
        const skin = this.sanitizeSkin(msg.skin);
        const redCount = room.players.filter((p) => p.team === 'red').length;
        const blueCount = room.players.filter((p) => p.team === 'blue').length;

        const player: RoomPlayer = {
          id: session.playerId,
          name: this.sanitizeName(msg.name),
          animal: this.sanitizeAnimal(msg.animal),
          accessory: loadoutPrimaryAccessory(loadout),
          loadout,
          skin,
          team: redCount <= blueCount ? 'red' : 'blue',
          color,
          isHost: false,
          ready: false,
          p2pReady: false,
          ws,
        };

        room.players.push(player);
        room.settings.botCount = Math.min(
          room.settings.botCount,
          Math.max(0, PHYSICS.MAX_FIGHTERS - room.players.length),
        );
        session.roomCode = code;

        const lobby = this.toLobbyState(room);
        this.send(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId: session.playerId,
          lobby,
        });
        this.broadcastLobby(room);
        break;
      }

      case 'select_animal': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        player.animal = this.sanitizeAnimal(msg.animal);
        this.broadcastLobby(room);
        break;
      }

      case 'select_accessory': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        const accessory = this.sanitizeAccessory(msg.accessory);
        player.loadout = normalizeLoadout(undefined, accessory);
        player.accessory = loadoutPrimaryAccessory(player.loadout);
        this.broadcastLobby(room);
        break;
      }

      case 'select_loadout': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        player.loadout = normalizeLoadout(msg.loadout);
        player.accessory = loadoutPrimaryAccessory(player.loadout);
        this.broadcastLobby(room);
        break;
      }

      case 'select_skin': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        player.skin = this.sanitizeSkin(msg.skin);
        this.broadcastLobby(room);
        break;
      }

      case 'select_team': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        if (msg.team === 'red' || msg.team === 'blue') {
          player.team = msg.team;
          this.broadcastLobby(room);
        }
        break;
      }

      case 'lobby_chat': {
        const room = this.getRoomForSession(session);
        if (!room) return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        const sticker = LOBBY_STICKERS.find((s) => s.id === msg.stickerId);
        if (!sticker) return;
        const message: LobbyChatMessage = {
          id: `chat_${++this.chatSeq}`,
          senderId: player.id,
          senderName: player.name,
          emoji: sticker.emoji,
          text: sticker.text,
          ts: Date.now(),
        };
        this.broadcastToRoom(room, { type: 'lobby_chat', message });
        break;
      }

      case 'update_settings': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        if (room.hostId !== session.playerId) {
          this.send(ws, { type: 'error', message: 'Chỉ chủ phòng mới được chỉnh cài đặt!' });
          return;
        }
        if (msg.settings.map !== undefined) {
          room.settings.map = this.sanitizeMapChoice(msg.settings.map);
        }
        if (msg.settings.botCount !== undefined && Number.isFinite(msg.settings.botCount)) {
          const maxBots = Math.max(0, PHYSICS.MAX_FIGHTERS - room.players.length);
          room.settings.botCount = Math.max(0, Math.min(maxBots, Math.round(msg.settings.botCount)));
        }
        if (msg.settings.targetScore !== undefined && Number.isFinite(msg.settings.targetScore)) {
          room.settings.targetScore = Math.max(1, Math.min(10, Math.round(msg.settings.targetScore)));
        }
        if (msg.settings.botDifficulty !== undefined) {
          room.settings.botDifficulty = this.sanitizeBotDifficulty(msg.settings.botDifficulty);
        }
        if (msg.settings.gameMode !== undefined) {
          room.settings.gameMode = this.sanitizeGameMode(msg.settings.gameMode);
          if (room.settings.gameMode === 'soccer') {
            room.settings.map = 'stadium';
          } else if (room.settings.gameMode === 'candy_heist') {
            room.settings.map = 'candy_factory';
          } else if (room.settings.gameMode === 'hockey') {
            room.settings.map = 'ice_rink';
          }
        } else if (room.settings.gameMode === 'soccer') {
          room.settings.map = 'stadium';
        } else if (room.settings.gameMode === 'candy_heist') {
          room.settings.map = 'candy_factory';
        } else if (room.settings.gameMode === 'hockey') {
          room.settings.map = 'ice_rink';
        }
        this.broadcastLobby(room);
        break;
      }

      case 'toggle_ready': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        player.ready = !player.ready;
        this.broadcastLobby(room);
        break;
      }

      case 'start_game': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        if (room.hostId !== session.playerId) {
          this.send(ws, { type: 'error', message: 'Chỉ chủ phòng mới được bắt đầu trận!' });
          return;
        }
        const totalFighters = room.players.length + room.settings.botCount;
        if (totalFighters < 2) {
          this.send(ws, {
            type: 'error',
            message: 'Cần ít nhất 2 đấu sĩ (hãy thêm Bot hoặc mời bạn bè)!',
          });
          return;
        }

        const roster = this.buildRoster(room);
        if (room.simulation) {
          room.simulation.dispose();
          room.simulation = null;
        }

        const nonHostPlayers = room.players.filter((p) => p.id !== room.hostId);
        const canUseP2P =
          msg.mode === 'p2p' && nonHostPlayers.every((p) => p.p2pReady);

        if (canUseP2P) {
          room.phase = 'playing';
          this.broadcastLobby(room);
          this.broadcastToRoom(room, {
            type: 'p2p_start',
            roster,
            settings: { ...room.settings },
          });
          break;
        }

        room.simulation = new GameSimulation({
          map: room.settings.map,
          targetScore: room.settings.targetScore,
          roster,
          botDifficulty: room.settings.botDifficulty ?? 'normal',
          gameMode: room.settings.gameMode ?? 'brawl',
        });
        room.phase = 'playing';
        room.lastTickMs = Date.now();
        room.broadcastAccum = 0;
        room.voteRematchTimer = 0;

        this.broadcastLobby(room);
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(room.simulation.flushSnapshot()),
        });
        break;
      }

      case 'rtc_signal': {
        const room = this.getRoomForSession(session);
        if (!room) return;
        const target = room.players.find((p) => p.id === msg.targetId);
        if (!target || target.id === session.playerId) return;
        this.send(target.ws, {
          type: 'rtc_signal',
          fromId: session.playerId,
          signal: msg.signal,
        });
        break;
      }

      case 'rtc_ready': {
        const room = this.getRoomForSession(session);
        if (!room) return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        player.p2pReady = Boolean(msg.ready);
        this.broadcastLobby(room);
        break;
      }

      case 'p2p_match_ended': {
        const room = this.getRoomForSession(session);
        if (!room || room.hostId !== session.playerId) return;
        if (room.phase === 'playing' && !room.simulation) {
          room.phase = 'lobby';
          for (const p of room.players) {
            if (!p.isHost) p.ready = false;
          }
          this.broadcastLobby(room);
        }
        break;
      }

      case 'input': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'playing' || !room.simulation) return;
        room.simulation.setInput(session.playerId, msg.input as PlayerInput);
        break;
      }

      case 'play_again': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'playing' || !room.simulation) return;
        const phase = room.simulation.getPhase();
        if (room.hostId !== session.playerId && phase !== 'match_end') {
          return;
        }
        room.voteRematchTimer = 0;
        room.simulation.resetMatch();
        room.lastTickMs = Date.now();
        room.broadcastAccum = 0;
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(room.simulation.flushSnapshot()),
        });
        break;
      }

      case 'vote_map': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'playing' || !room.simulation) return;
        const votedMap = this.sanitizeMapChoice(msg.map);
        if (votedMap === 'random') return;
        room.simulation.castMapVote(session.playerId, votedMap);
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(room.simulation.flushSnapshot()),
        });
        break;
      }

      case 'leave_room': {
        this.leaveCurrentRoom(ws, session);
        break;
      }
    }
  }

  handleDisconnect(ws: WebSocket): void {
    const session = this.sessions.get(ws);
    if (!session) return;
    this.leaveCurrentRoom(ws, session);
    this.sessions.delete(ws);
  }

  private leaveCurrentRoom(_ws: WebSocket, session: ClientSession): void {
    if (!session.roomCode) return;
    const room = this.rooms.get(session.roomCode);
    session.roomCode = null;
    if (!room) return;

    const idx = room.players.findIndex((p) => p.id === session.playerId);
    if (idx !== -1) {
      room.players.splice(idx, 1);
    }

    if (room.players.length === 0) {
      if (room.simulation) {
        room.simulation.dispose();
        room.simulation = null;
      }
      this.rooms.delete(room.code);
      return;
    }

    if (room.hostId === session.playerId) {
      room.hostId = room.players[0].id;
      room.players[0].isHost = true;
      room.players[0].ready = true;
      for (const p of room.players) {
        p.p2pReady = false;
      }
      if (room.phase === 'playing' && !room.simulation) {
        room.phase = 'lobby';
        for (const p of room.players) {
          if (!p.isHost) p.ready = false;
        }
      }
    }

    this.broadcastLobby(room);
  }

  private tickAllRooms(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.phase !== 'playing' || !room.simulation) continue;

      const dt = Math.min(0.1, Math.max(0.001, (now - room.lastTickMs) / 1000));
      room.lastTickMs = now;

      const prevPhase = room.simulation.getPhase();
      room.simulation.step(dt);
      const currPhase = room.simulation.getPhase();

      room.broadcastAccum += dt;
      const hasEvents = room.simulation.hasPendingEvents();
      if (currPhase !== prevPhase || hasEvents || room.broadcastAccum >= BROADCAST_INTERVAL) {
        room.broadcastAccum =
          currPhase !== prevPhase || hasEvents ? 0 : room.broadcastAccum % BROADCAST_INTERVAL;
        const rawSnap = room.simulation.flushSnapshot();
        const winnerMap = rawSnap.mapVote?.winnerMap ?? null;
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(rawSnap),
        });
        if (currPhase === 'match_end' && winnerMap && room.voteRematchTimer === 0) {
          room.voteRematchTimer = 1.4;
        }
      }

      if (currPhase === 'match_end' && room.voteRematchTimer > 0) {
        const snapNow = room.simulation.getSnapshot();
        const winnerMap = snapNow.mapVote?.winnerMap ?? null;
        if (winnerMap) {
          room.voteRematchTimer = Math.max(0, room.voteRematchTimer - dt);
          if (room.voteRematchTimer <= 0) {
            room.voteRematchTimer = 0;
            room.settings.map = winnerMap;
            const curMode = room.settings.gameMode ?? 'brawl';
            let nextMode = curMode;
            if (curMode === 'soccer' && winnerMap !== 'stadium') nextMode = 'brawl';
            else if (curMode === 'candy_heist' && winnerMap !== 'candy_factory') nextMode = 'brawl';
            else if (curMode === 'hockey' && winnerMap !== 'ice_rink') nextMode = 'brawl';
            room.settings.gameMode = nextMode;
            room.simulation.resetMatch({
              map: winnerMap,
              gameMode: nextMode,
              roster: this.buildRoster(room),
            });
            room.lastTickMs = Date.now();
            room.broadcastAccum = 0;
            this.broadcastToRoom(room, {
              type: 'game_snapshot',
              snapshot: compactSnapshot(room.simulation.flushSnapshot()),
            });
          }
        }
      }
    }
  }

  private buildRoster(room: Room): RosterEntry[] {
    const gameMode = room.settings.gameMode ?? 'brawl';
    const isTeamMode =
      gameMode === 'teams' ||
      gameMode === 'soccer' ||
      gameMode === 'candy_heist' ||
      gameMode === 'hockey';
    const roster: RosterEntry[] = room.players.map((p, idx) => ({
      id: p.id,
      name: p.name,
      animal: p.animal,
      accessory: p.accessory ?? loadoutPrimaryAccessory(p.loadout),
      loadout: { ...p.loadout },
      skin: p.skin,
      team: isTeamMode ? (p.team ?? (idx % 2 === 0 ? 'red' : 'blue')) : p.team,
      isBot: false,
      color: p.color,
    }));

    const usedNames = new Set(roster.map((r) => r.name));
    const usedColors = new Set(roster.map((r) => r.color));
    const usedAnimals = new Set(roster.map((r) => r.animal));

    const maxBots = Math.min(
      room.settings.botCount,
      Math.max(0, PHYSICS.MAX_FIGHTERS - roster.length),
    );

    let redCount = roster.filter((r) => r.team === 'red').length;
    let blueCount = roster.filter((r) => r.team === 'blue').length;

    for (let i = 0; i < maxBots; i++) {
      const botName =
        BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${i + 1}`;
      usedNames.add(botName);

      const botColor =
        PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
        PLAYER_COLORS[(roster.length + i) % PLAYER_COLORS.length];
      usedColors.add(botColor);

      const botAnimal =
        ANIMAL_IDS.find((a) => !usedAnimals.has(a)) ??
        ANIMAL_IDS[(roster.length + i) % ANIMAL_IDS.length];
      usedAnimals.add(botAnimal);

      let botTeam: TeamId | undefined;
      if (isTeamMode) {
        if (redCount <= blueCount) {
          botTeam = 'red';
          redCount += 1;
        } else {
          botTeam = 'blue';
          blueCount += 1;
        }
      }

      roster.push({
        id: `bot_${i + 1}`,
        name: botName,
        animal: botAnimal,
        isBot: true,
        color: botColor,
        team: botTeam,
        personality: BOT_PERSONALITY_IDS[i % BOT_PERSONALITY_IDS.length],
      });
    }

    return roster;
  }

  private toLobbyState(room: Room): LobbyState {
    return {
      roomCode: room.code,
      hostId: room.hostId,
      phase: room.phase,
      settings: { ...room.settings },
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        animal: p.animal,
        accessory: p.accessory ?? 'none',
        loadout: { ...p.loadout },
        skin: p.skin,
        team: p.team,
        color: p.color,
        isHost: p.isHost,
        ready: p.ready,
        p2pReady: p.p2pReady,
      })),
      maxFighters: PHYSICS.MAX_FIGHTERS,
    };
  }

  private broadcastLobby(room: Room): void {
    this.broadcastToRoom(room, {
      type: 'lobby_state',
      lobby: this.toLobbyState(room),
    });
  }

  private broadcastToRoom(room: Room, message: ServerMessage): void {
    const payload = JSON.stringify(message);
    for (const player of room.players) {
      if (player.ws.readyState === WebSocket.OPEN) {
        player.ws.send(payload);
      }
    }
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  private getRoomForSession(session: ClientSession): Room | null {
    if (!session.roomCode) return null;
    return this.rooms.get(session.roomCode) ?? null;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  private sanitizeName(name: unknown): string {
    if (typeof name !== 'string') return 'Người Chơi';
    const trimmed = name.trim().slice(0, 16);
    return trimmed || 'Người Chơi';
  }

  private sanitizeAnimal(animal: unknown): AnimalId {
    if (typeof animal === 'string' && ANIMAL_IDS.includes(animal as AnimalId)) {
      return animal as AnimalId;
    }
    return 'corgi';
  }

  private sanitizeAccessory(accessory: unknown): AccessoryId {
    if (typeof accessory === 'string' && ACCESSORY_IDS.includes(accessory as AccessoryId)) {
      return accessory as AccessoryId;
    }
    return 'none';
  }

  private sanitizeMapChoice(choice: unknown): MapChoice {
    if (choice === 'random') return 'random';
    if (typeof choice === 'string' && MAP_IDS.includes(choice as (typeof MAP_IDS)[number])) {
      return choice as MapChoice;
    }
    return 'random';
  }

  private sanitizeBotDifficulty(difficulty: unknown): BotDifficulty {
    if (typeof difficulty === 'string' && BOT_DIFFICULTY_IDS.includes(difficulty as BotDifficulty)) {
      return difficulty as BotDifficulty;
    }
    return 'normal';
  }

  private sanitizeGameMode(mode: unknown): GameMode {
    if (typeof mode === 'string' && GAME_MODE_IDS.includes(mode as GameMode)) {
      return mode as GameMode;
    }
    return 'brawl';
  }

  private sanitizeSkin(skin: unknown): SkinId {
    if (typeof skin === 'string' && SKIN_IDS.includes(skin as SkinId)) {
      return skin as SkinId;
    }
    return 'classic';
  }

  dispose(): void {
    clearInterval(this.tickHandle);
    clearInterval(this.pingHandle);
    for (const room of this.rooms.values()) {
      if (room.simulation) {
        room.simulation.dispose();
        room.simulation = null;
      }
    }
    this.rooms.clear();
    this.sessions.clear();
  }
}
