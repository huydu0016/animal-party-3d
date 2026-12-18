import { WebSocket } from 'ws';
import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  BossId,
  BotDifficulty,
  ClientMessage,
  CustomMapDefinition,
  CustomMapPiece,
  CustomMapPieceKind,
  CustomMapTheme,
  CustomMatchRules,
  GameMode,
  GameSnapshot,
  HazardSnapshot,
  LobbyChatMessage,
  LobbyPlayer,
  LobbySettings,
  LobbyState,
  MapChoice,
  MapId,
  PlayerInput,
  PublicRoomInfo,
  RosterEntry,
  ServerMessage,
  SessionLeaderEntry,
  SkinId,
  TeamId,
  TitleId,
  TrailId,
  WeaponType,
} from '../shared/types';
import {
  ACCESSORY_IDS,
  ANIMAL_IDS,
  BOSS_IDS,
  BOSSES,
  BOT_NAMES,
  BOT_PERSONALITY_IDS,
  DEFAULT_CUSTOM_RULES,
  GAME_MODE_IDS,
  loadoutPrimaryAccessory,
  LOBBY_STICKERS,
  MAP_IDS,
  normalizeBotDifficulty,
  normalizeLoadout,
  PHYSICS,
  PLAYER_COLORS,
  SKIN_IDS,
  TITLE_IDS,
  TRAIL_IDS,
  WEAPON_TYPES,
} from '../shared/constants';
import { GameSimulation } from '../shared/simulation/GameSimulation';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BROADCAST_INTERVAL = 1 / 40;
const PLAZA_BROADCAST_INTERVAL = 1 / 25;
const MAX_ROOM_PLAYERS = 12;
const CUSTOM_MAP_THEMES: CustomMapTheme[] = ['ocean', 'lava', 'space', 'candy', 'ice'];
const CUSTOM_MAP_PIECE_KINDS: CustomMapPieceKind[] = [
  'island',
  'ice',
  'bridge',
  'wall',
  'jump_pad',
  'cannon',
  'anchor_pillar',
  'hazard_button',
  'spawn',
];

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
  if (h.map === 'gauntlet') {
    return {
      ...h,
      time: r2(h.time),
      sweeperAngle1: r2(h.sweeperAngle1),
      sweeperAngle2: r2(h.sweeperAngle2),
      hammerAngle1: r2(h.hammerAngle1),
      hammerAngle2: r2(h.hammerAngle2),
      beltOffset: r2(h.beltOffset),
    };
  }
  if (h.map === 'sky_tower') {
    return {
      ...h,
      time: r2(h.time),
    };
  }
  if (h.map === 'plaza') {
    return {
      ...h,
      time: r2(h.time),
      padVotes: h.padVotes.map((pv) => ({
        ...pv,
        x: r2(pv.x),
        z: r2(pv.z),
      })),
    };
  }
  if (h.map === 'custom') {
    return {
      ...h,
      time: r2(h.time),
    };
  }
  if (h.map === 'north_pole') {
    return {
      ...h,
      time: r2(h.time),
      beltOffset: r2(h.beltOffset),
      sleighX: r2(h.sleighX),
      sleighZ: r2(h.sleighZ),
      hearthRadius: r2(h.hearthRadius),
    };
  }
  if (h.map === 'studio') {
    return {
      ...h,
      time: r2(h.time),
      spotlightAngle: r2(h.spotlightAngle),
      flashPulse: r2(h.flashPulse),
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
      ultCharge: f.ultCharge !== undefined ? r2(f.ultCharge) : undefined,
      ultActiveTimer: f.ultActiveTimer !== undefined ? r2(f.ultActiveTimer) : undefined,
      downedTimer: f.downedTimer !== undefined ? r2(f.downedTimer) : undefined,
      reviveProgress: f.reviveProgress !== undefined ? r2(f.reviveProgress) : undefined,
      raceProgress: f.raceProgress !== undefined ? r2(f.raceProgress) : undefined,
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
    boss: s.boss
      ? {
          ...s.boss,
          x: r2(s.boss.x),
          y: r2(s.boss.y),
          z: r2(s.boss.z),
          facing: r2(s.boss.facing),
          hp: r2(s.boss.hp),
          maxHp: r2(s.boss.maxHp),
          actionTimer: r2(s.boss.actionTimer),
          stunnedTimer: r2(s.boss.stunnedTimer),
          telegraphs: s.boss.telegraphs.map((t) => ({
            ...t,
            x: r2(t.x),
            y: r2(t.y),
            z: r2(t.z),
            radius: r2(t.radius),
            angle: t.angle !== undefined ? r2(t.angle) : undefined,
            length: t.length !== undefined ? r2(t.length) : undefined,
            progress: r2(t.progress),
          })),
        }
      : s.boss,
    destructibleTiles: s.destructibleTiles
      ? s.destructibleTiles.map((dt) => ({
          ...dt,
          x: r2(dt.x),
          y: r2(dt.y),
          z: r2(dt.z),
          wx: r2(dt.wx),
          wz: r2(dt.wz),
          hp: r2(dt.hp),
          maxHp: r2(dt.maxHp),
        }))
      : undefined,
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
  trail: TrailId;
  title: TitleId;
  isSpectatorQueue: boolean;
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
  plazaSim: GameSimulation | null;
  plazaBroadcastAccum: number;
  plazaLastMapSync: string | null;
  lastTickMs: number;
  broadcastAccum: number;
  voteRematchTimer: number;
  voteRematchWinner: MapId | null;
  sessionLeaderboard: Map<string, SessionLeaderEntry>;
  matchAppliedStats: Map<string, { kos: number; selfBonks: number }>;
  matchOutcomeRecorded: boolean;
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
        const trail = this.sanitizeTrail(msg.trail);
        const title = this.sanitizeTitle(msg.title);
        const hostPlayer: RoomPlayer = {
          id: session.playerId,
          name,
          animal,
          accessory: loadoutPrimaryAccessory(loadout),
          loadout,
          skin,
          trail,
          title,
          isSpectatorQueue: false,
          team: 'red',
          color: PLAYER_COLORS[0],
          isHost: true,
          ready: true,
          p2pReady: false,
          ws,
        };

        const sessionLeaderboard = new Map<string, SessionLeaderEntry>();
        sessionLeaderboard.set(hostPlayer.id, {
          playerId: hostPlayer.id,
          name: hostPlayer.name,
          animal: hostPlayer.animal,
          wins: 0,
          kos: 0,
          selfBonks: 0,
          points: 0,
          winStreak: 0,
        });

        const room: Room = {
          code,
          hostId: session.playerId,
          phase: 'lobby',
          settings: {
            map: 'random',
            botCount: 3,
            targetScore: PHYSICS.DEFAULT_TARGET_SCORE,
            botDifficulty: 'medium',
            gameMode: 'brawl',
            customRules: { ...DEFAULT_CUSTOM_RULES },
            bossId: 'magma_rex',
          },
          players: [hostPlayer],
          simulation: null,
          plazaSim: null,
          plazaBroadcastAccum: 0,
          plazaLastMapSync: null,
          lastTickMs: Date.now(),
          broadcastAccum: 0,
          voteRematchTimer: 0,
          voteRematchWinner: null,
          sessionLeaderboard,
          matchAppliedStats: new Map(),
          matchOutcomeRecorded: false,
        };

        this.rooms.set(code, room);
        session.roomCode = code;
        this.ensurePlazaSim(room);
        const lobby = this.toLobbyState(room);
        this.send(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId: session.playerId,
          lobby,
        });
        if (room.plazaSim) {
          const snap = room.plazaSim.flushSnapshot();
          snap.isPlaza = true;
          this.send(ws, {
            type: 'game_snapshot',
            snapshot: compactSnapshot(snap),
          });
        }
        break;
      }

      case 'join_room': {
        const code = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
        if (!code) {
          this.send(ws, { type: 'error', message: 'Mã phòng không hợp lệ!' });
          return;
        }
        const room = this.rooms.get(code);
        if (!room) {
          this.send(ws, { type: 'error', message: `Không tìm thấy phòng "${code}"!` });
          return;
        }
        if (room.phase !== 'lobby') {
          this.send(ws, { type: 'error', message: 'Phòng này đang trong trận đấu!' });
          return;
        }
        if (room.players.length >= MAX_ROOM_PLAYERS) {
          this.send(ws, {
            type: 'error',
            message: `Phòng đã đủ tối đa ${MAX_ROOM_PLAYERS} người chơi!`,
          });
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
        const trail = this.sanitizeTrail(msg.trail);
        const title = this.sanitizeTitle(msg.title);
        const redCount = room.players.filter((p) => p.team === 'red').length;
        const blueCount = room.players.filter((p) => p.team === 'blue').length;

        const player: RoomPlayer = {
          id: session.playerId,
          name: this.sanitizeName(msg.name),
          animal: this.sanitizeAnimal(msg.animal),
          accessory: loadoutPrimaryAccessory(loadout),
          loadout,
          skin,
          trail,
          title,
          isSpectatorQueue: room.players.length >= PHYSICS.MAX_FIGHTERS,
          team: redCount <= blueCount ? 'red' : 'blue',
          color,
          isHost: false,
          ready: false,
          p2pReady: false,
          ws,
        };

        room.players.push(player);
        this.syncSpectatorQueueSeats(room);
        this.ensureLeaderboardEntry(room, player);
        const activeCount = room.players.filter((p) => !p.isSpectatorQueue).length;
        room.settings.botCount = Math.min(
          room.settings.botCount,
          Math.max(0, PHYSICS.MAX_FIGHTERS - activeCount),
        );
        session.roomCode = code;
        this.ensurePlazaSim(room);

        const lobby = this.toLobbyState(room);
        this.send(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId: session.playerId,
          lobby,
        });
        this.broadcastLobby(room);
        if (room.plazaSim) {
          const snap = room.plazaSim.flushSnapshot();
          snap.isPlaza = true;
          this.send(ws, {
            type: 'game_snapshot',
            snapshot: compactSnapshot(snap),
          });
        }
        break;
      }

      case 'select_animal': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        player.animal = this.sanitizeAnimal(msg.animal);
        const leaderEntry = room.sessionLeaderboard.get(player.id);
        if (leaderEntry) leaderEntry.animal = player.animal;
        this.syncPlazaIfLobby(room);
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
        this.syncPlazaIfLobby(room);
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
        this.syncPlazaIfLobby(room);
        this.broadcastLobby(room);
        break;
      }

      case 'select_skin': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        player.skin = this.sanitizeSkin(msg.skin);
        this.syncPlazaIfLobby(room);
        this.broadcastLobby(room);
        break;
      }

      case 'select_cosmetics': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.find((p) => p.id === session.playerId);
        if (!player) return;
        if (msg.trail !== undefined) {
          player.trail = this.sanitizeTrail(msg.trail);
        }
        if (msg.title !== undefined) {
          player.title = this.sanitizeTitle(msg.title);
        }
        this.syncPlazaIfLobby(room);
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
        if (!msg.settings || typeof msg.settings !== 'object') return;
        if (msg.settings.map !== undefined) {
          room.settings.map = this.sanitizeMapChoice(msg.settings.map);
        }
        if (msg.settings.botCount !== undefined && Number.isFinite(msg.settings.botCount)) {
          const activeHumans = room.players.filter((p) => !p.isSpectatorQueue).length;
          const maxBots = Math.max(0, PHYSICS.MAX_FIGHTERS - activeHumans);
          room.settings.botCount = Math.max(0, Math.min(maxBots, Math.round(msg.settings.botCount)));
        }
        if (msg.settings.customRules !== undefined) {
          room.settings.customRules = this.sanitizeCustomRules(
            msg.settings.customRules,
            room.settings.customRules,
          );
        }
        if (msg.settings.targetScore !== undefined && Number.isFinite(msg.settings.targetScore)) {
          room.settings.targetScore = Math.max(1, Math.min(10, Math.round(msg.settings.targetScore)));
        }
        if (msg.settings.botDifficulty !== undefined) {
          room.settings.botDifficulty = this.sanitizeBotDifficulty(msg.settings.botDifficulty);
        }
        if (msg.settings.bossId !== undefined) {
          room.settings.bossId = this.sanitizeBossId(msg.settings.bossId);
        }
        if (msg.settings.customMap !== undefined) {
          room.settings.customMap = msg.settings.customMap
            ? (this.sanitizeCustomMap(msg.settings.customMap) ?? room.settings.customMap)
            : undefined;
        }
        if (msg.settings.gameMode !== undefined) {
          room.settings.gameMode = this.sanitizeGameMode(msg.settings.gameMode);
        }
        if (room.settings.gameMode === 'soccer') {
          room.settings.map = 'stadium';
        } else if (room.settings.gameMode === 'candy_heist') {
          room.settings.map = 'candy_factory';
        } else if (room.settings.gameMode === 'hockey') {
          room.settings.map = 'ice_rink';
        } else if (room.settings.gameMode === 'boss_raid') {
          const bossId = this.sanitizeBossId(room.settings.bossId);
          room.settings.bossId = bossId;
          room.settings.map = BOSSES[bossId].arenaMap;
        } else if (room.settings.gameMode === 'obstacle_race') {
          room.settings.map = 'gauntlet';
        } else if (room.settings.gameMode === 'plaza') {
          room.settings.map = 'plaza';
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
        const activeHumans = room.players.filter((p) => !p.isSpectatorQueue);
        const gameMode = room.settings.gameMode ?? 'brawl';
        const isDojo = gameMode === 'dojo';
        const minFighters =
          isDojo || gameMode === 'boss_raid' || gameMode === 'plaza' ? 1 : 2;
        const totalFighters = activeHumans.length + (isDojo ? 2 : room.settings.botCount);
        if (totalFighters < minFighters) {
          this.send(ws, {
            type: 'error',
            message: 'Cần ít nhất 2 đấu sĩ (hãy thêm Bot hoặc mời bạn bè)!',
          });
          return;
        }

        const roster = this.buildRoster(room);
        this.disposePlazaSim(room);
        if (room.simulation) {
          room.simulation.dispose();
          room.simulation = null;
        }

        const nonHostPlayers = room.players.filter((p) => p.id !== room.hostId);
        const canUseP2P =
          msg.mode === 'p2p' &&
          activeHumans.length <= 6 &&
          nonHostPlayers.every((p) => p.p2pReady);

        if (canUseP2P) {
          room.phase = 'playing';
          this.broadcastLobby(room);
          this.broadcastToRoom(room, {
            type: 'p2p_start',
            roster,
            settings: {
              ...room.settings,
              customRules: room.settings.customRules
                ? { ...room.settings.customRules }
                : { ...DEFAULT_CUSTOM_RULES },
              customMap: room.settings.customMap
                ? {
                    ...room.settings.customMap,
                    pieces: room.settings.customMap.pieces.map((p) => ({ ...p })),
                  }
                : undefined,
            },
          });
          break;
        }

        room.matchAppliedStats.clear();
        room.matchOutcomeRecorded = false;
        room.simulation = new GameSimulation({
          map: room.settings.map,
          targetScore: room.settings.targetScore,
          roster,
          botDifficulty: normalizeBotDifficulty(room.settings.botDifficulty),
          gameMode,
          bossId: room.settings.bossId,
          customMap: room.settings.customMap,
          customRules: room.settings.customRules
            ? { ...room.settings.customRules }
            : { ...DEFAULT_CUSTOM_RULES },
        });
        this.applyStreakFlags(room);
        room.phase = 'playing';
        room.lastTickMs = Date.now();
        room.broadcastAccum = 0;
        room.voteRematchTimer = 0;
        room.voteRematchWinner = null;

        this.broadcastLobby(room);
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(this.enrichSnapshot(room, room.simulation.flushSnapshot())),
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
          this.rotateSpectatorQueue(room);
          this.ensurePlazaSim(room);
          this.broadcastLobby(room);
        }
        break;
      }

      case 'input': {
        const room = this.getRoomForSession(session);
        if (!room || !msg.input || typeof msg.input !== 'object') return;
        if (room.phase === 'playing' && room.simulation) {
          room.simulation.setInput(session.playerId, msg.input as PlayerInput);
        } else if (room.phase === 'lobby' && room.plazaSim) {
          room.plazaSim.setInput(session.playerId, msg.input as PlayerInput);
        }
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
        room.voteRematchWinner = null;
        room.matchAppliedStats.clear();
        room.matchOutcomeRecorded = false;
        this.rotateSpectatorQueue(room);
        const nextRoster = this.buildRoster(room);
        room.simulation.resetMatch({
          roster: nextRoster,
          bossId: room.settings.bossId,
          customMap: room.settings.customMap,
          customRules: room.settings.customRules
            ? { ...room.settings.customRules }
            : { ...DEFAULT_CUSTOM_RULES },
        });
        this.applyStreakFlags(room);
        room.lastTickMs = Date.now();
        room.broadcastAccum = 0;
        this.broadcastLobby(room);
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(this.enrichSnapshot(room, room.simulation.flushSnapshot())),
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
          snapshot: compactSnapshot(this.enrichSnapshot(room, room.simulation.flushSnapshot())),
        });
        break;
      }

      case 'dojo_spawn_weapon': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'playing' || !room.simulation) return;
        if ((room.settings.gameMode ?? 'brawl') !== 'dojo') return;
        const weapon = this.sanitizeWeaponType(msg.weapon);
        if (!weapon) return;
        room.simulation.spawnDojoWeapon(weapon, session.playerId);
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(this.enrichSnapshot(room, room.simulation.flushSnapshot())),
        });
        break;
      }

      case 'set_custom_map': {
        const room = this.getRoomForSession(session);
        if (!room || room.phase !== 'lobby') return;
        if (room.hostId !== session.playerId) {
          this.send(ws, { type: 'error', message: 'Chỉ chủ phòng mới được chọn map tự thiết kế!' });
          return;
        }
        if (msg.customMap === null) {
          room.settings.customMap = undefined;
          if (room.settings.map === 'custom') {
            room.settings.map = 'random';
          }
        } else {
          const sanitized = this.sanitizeCustomMap(msg.customMap);
          if (!sanitized) {
            this.send(ws, { type: 'error', message: 'Dữ liệu map tự thiết kế không hợp lệ!' });
            return;
          }
          room.settings.customMap = sanitized;
          room.settings.map = 'custom';
        }
        this.broadcastLobby(room);
        break;
      }

      case 'plaza_interact': {
        const room = this.getRoomForSession(session);
        if (!room) return;
        const sim = room.phase === 'lobby' ? room.plazaSim : room.simulation;
        if (!sim) return;
        if (sim.triggerPlazaInteract(session.playerId)) {
          const raw = sim.flushSnapshot();
          if (room.phase === 'lobby') {
            raw.isPlaza = true;
          }
          this.broadcastToRoom(room, {
            type: 'game_snapshot',
            snapshot: compactSnapshot(
              room.phase === 'playing' ? this.enrichSnapshot(room, raw) : raw,
            ),
          });
        }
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
      this.disposePlazaSim(room);
      if (room.simulation) {
        room.simulation.dispose();
        room.simulation = null;
      }
      this.rooms.delete(room.code);
      return;
    }

    if (room.hostId === session.playerId) {
      const nextHost = room.players.find((p) => !p.isSpectatorQueue) ?? room.players[0];
      room.hostId = nextHost.id;
      nextHost.isHost = true;
      nextHost.ready = true;
      nextHost.isSpectatorQueue = false;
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

    if (room.phase === 'lobby') {
      this.syncSpectatorQueueSeats(room);
      this.ensurePlazaSim(room);
    }
    this.broadcastLobby(room);
  }

  private tickAllRooms(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.phase === 'lobby' && room.plazaSim) {
        const dt = Math.min(0.1, Math.max(0.001, (now - room.lastTickMs) / 1000));
        room.lastTickMs = now;
        room.plazaSim.step(dt);
        room.plazaBroadcastAccum += dt;
        const hasEvents = room.plazaSim.hasPendingEvents();
        if (hasEvents || room.plazaBroadcastAccum >= PLAZA_BROADCAST_INTERVAL) {
          room.plazaBroadcastAccum = hasEvents
            ? 0
            : room.plazaBroadcastAccum % PLAZA_BROADCAST_INTERVAL;
          const rawPlaza = room.plazaSim.flushSnapshot();
          rawPlaza.isPlaza = true;
          this.syncPlazaVoteToRoomSettings(room, rawPlaza);
          this.broadcastToRoom(room, {
            type: 'game_snapshot',
            snapshot: compactSnapshot(rawPlaza),
          });
        }
        continue;
      }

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
        const rawSnap = this.enrichSnapshot(room, room.simulation.flushSnapshot());
        const winnerMap = rawSnap.mapVote?.winnerMap ?? null;
        this.broadcastToRoom(room, {
          type: 'game_snapshot',
          snapshot: compactSnapshot(rawSnap),
        });
        if (currPhase === 'match_end' && winnerMap && room.voteRematchTimer === 0) {
          room.voteRematchTimer = 1.4;
          room.voteRematchWinner = winnerMap;
        }
      }

      if (currPhase === 'match_end' && room.voteRematchTimer > 0) {
        const winnerMap = room.voteRematchWinner;
        if (winnerMap) {
          room.voteRematchTimer = Math.max(0, room.voteRematchTimer - dt);
          if (room.voteRematchTimer <= 0) {
            room.voteRematchTimer = 0;
            room.voteRematchWinner = null;
            room.matchAppliedStats.clear();
            room.matchOutcomeRecorded = false;
            this.rotateSpectatorQueue(room);
            room.settings.map = winnerMap;
            const curMode = room.settings.gameMode ?? 'brawl';
            let nextMode = curMode;
            if (curMode === 'soccer' && winnerMap !== 'stadium') nextMode = 'brawl';
            else if (curMode === 'candy_heist' && winnerMap !== 'candy_factory') nextMode = 'brawl';
            else if (curMode === 'hockey' && winnerMap !== 'ice_rink') nextMode = 'brawl';
            else if (curMode === 'obstacle_race' && winnerMap !== 'gauntlet') nextMode = 'brawl';
            else if (
              curMode === 'boss_raid' &&
              BOSSES[this.sanitizeBossId(room.settings.bossId)].arenaMap !== winnerMap
            ) {
              nextMode = 'brawl';
            }
            room.settings.gameMode = nextMode;
            room.simulation.resetMatch({
              map: winnerMap,
              gameMode: nextMode,
              bossId: room.settings.bossId,
              customMap: room.settings.customMap,
              roster: this.buildRoster(room),
              customRules: room.settings.customRules
                ? { ...room.settings.customRules }
                : { ...DEFAULT_CUSTOM_RULES },
            });
            this.applyStreakFlags(room);
            room.lastTickMs = Date.now();
            room.broadcastAccum = 0;
            this.broadcastLobby(room);
            this.broadcastToRoom(room, {
              type: 'game_snapshot',
              snapshot: compactSnapshot(this.enrichSnapshot(room, room.simulation.flushSnapshot())),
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
    const activePlayers = room.players.filter((p) => !p.isSpectatorQueue).slice(0, PHYSICS.MAX_FIGHTERS);
    const queuedPlayers = room.players.filter((p) => p.isSpectatorQueue);

    const roster: RosterEntry[] = activePlayers.map((p, idx) => ({
      id: p.id,
      name: p.name,
      animal: p.animal,
      accessory: p.accessory ?? loadoutPrimaryAccessory(p.loadout),
      loadout: { ...p.loadout },
      skin: p.skin,
      trail: p.trail,
      title: p.title,
      isSpectatorQueue: false,
      team: isTeamMode ? (p.team ?? (idx % 2 === 0 ? 'red' : 'blue')) : p.team,
      isBot: false,
      color: p.color,
    }));

    const usedNames = new Set(roster.map((r) => r.name));
    const usedColors = new Set(roster.map((r) => r.color));
    const usedAnimals = new Set(roster.map((r) => r.animal));

    const maxBots =
      gameMode === 'dojo'
        ? 0
        : Math.min(room.settings.botCount, Math.max(0, PHYSICS.MAX_FIGHTERS - roster.length));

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

    for (const q of queuedPlayers) {
      roster.push({
        id: q.id,
        name: q.name,
        animal: q.animal,
        accessory: q.accessory ?? loadoutPrimaryAccessory(q.loadout),
        loadout: { ...q.loadout },
        skin: q.skin,
        trail: q.trail,
        title: q.title,
        isSpectatorQueue: true,
        team: isTeamMode ? q.team : undefined,
        isBot: false,
        color: q.color,
      });
    }

    return roster;
  }

  private buildPlazaRoster(room: Room): RosterEntry[] {
    const activePlayers = room.players
      .filter((p) => !p.isSpectatorQueue)
      .slice(0, PHYSICS.MAX_FIGHTERS);
    return activePlayers.map((p) => ({
      id: p.id,
      name: p.name,
      animal: p.animal,
      accessory: p.accessory ?? loadoutPrimaryAccessory(p.loadout),
      loadout: { ...p.loadout },
      skin: p.skin,
      trail: p.trail,
      title: p.title,
      isSpectatorQueue: false,
      team: p.team,
      isBot: false,
      color: p.color,
    }));
  }

  private ensurePlazaSim(room: Room): void {
    if (room.phase !== 'lobby') {
      this.disposePlazaSim(room);
      return;
    }
    const roster = this.buildPlazaRoster(room);
    if (!room.plazaSim) {
      room.plazaSim = new GameSimulation({
        map: 'plaza',
        gameMode: 'plaza',
        targetScore: 3,
        roster,
        customRules: {
          ...DEFAULT_CUSTOM_RULES,
          enablePoisonFog: false,
          enableChaos: false,
          weaponRate: 'off',
        },
      });
      room.plazaBroadcastAccum = 0;
      room.plazaLastMapSync = null;
    } else {
      room.plazaSim.syncPlazaRoster(roster);
    }
  }

  private syncPlazaIfLobby(room: Room): void {
    if (room.phase === 'lobby' && room.plazaSim) {
      room.plazaSim.syncPlazaRoster(this.buildPlazaRoster(room));
    }
  }

  private disposePlazaSim(room: Room): void {
    if (room.plazaSim) {
      room.plazaSim.dispose();
      room.plazaSim = null;
    }
    room.plazaBroadcastAccum = 0;
    room.plazaLastMapSync = null;
  }

  private syncPlazaVoteToRoomSettings(room: Room, snap: GameSnapshot): void {
    if (snap.hazard.map !== 'plaza') return;
    const pads = snap.hazard.padVotes;
    if (!pads || pads.length === 0) return;
    const activePlayers = Math.max(
      1,
      room.players.filter((p) => !p.isSpectatorQueue).length,
    );
    let bestPad = pads[0];
    let tie = false;
    for (let i = 1; i < pads.length; i++) {
      if (pads[i].count > bestPad.count) {
        bestPad = pads[i];
        tie = false;
      } else if (pads[i].count === bestPad.count) {
        tie = true;
      }
    }
    const majority = Math.floor(activePlayers / 2) + 1;
    if (!tie && bestPad.count >= majority) {
      if (room.plazaLastMapSync !== bestPad.map) {
        room.plazaLastMapSync = bestPad.map;
        if (room.settings.map !== bestPad.map) {
          room.settings.map = bestPad.map;
          this.broadcastLobby(room);
        }
      }
    } else if (bestPad.count === 0) {
      room.plazaLastMapSync = null;
    }
  }

  private toLobbyState(room: Room): LobbyState {
    return {
      roomCode: room.code,
      hostId: room.hostId,
      phase: room.phase,
      settings: {
        ...room.settings,
        customRules: room.settings.customRules
          ? { ...room.settings.customRules }
          : { ...DEFAULT_CUSTOM_RULES },
        customMap: room.settings.customMap
          ? {
              ...room.settings.customMap,
              pieces: room.settings.customMap.pieces.map((p) => ({ ...p })),
            }
          : undefined,
      },
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        animal: p.animal,
        accessory: p.accessory ?? 'none',
        loadout: { ...p.loadout },
        skin: p.skin,
        trail: p.trail,
        title: p.title,
        isSpectatorQueue: p.isSpectatorQueue,
        team: p.team,
        color: p.color,
        isHost: p.isHost,
        ready: p.ready,
        p2pReady: p.p2pReady,
      })),
      maxFighters: PHYSICS.MAX_FIGHTERS,
      maxRoomPlayers: MAX_ROOM_PLAYERS,
      sessionLeaderboard: this.getSortedLeaderboard(room),
    };
  }

  getPublicRooms(): PublicRoomInfo[] {
    const out: PublicRoomInfo[] = [];
    for (const room of this.rooms.values()) {
      const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
      const spectatorCount = room.players.filter((p) => p.isSpectatorQueue).length;
      out.push({
        roomCode: room.code,
        hostName: host?.name ?? 'Host',
        map: room.settings.map,
        gameMode: room.settings.gameMode ?? 'brawl',
        playerCount: room.players.length,
        maxFighters: PHYSICS.MAX_FIGHTERS,
        spectatorCount,
        phase: room.phase,
      });
    }
    return out;
  }

  private syncSpectatorQueueSeats(room: Room): void {
    const hostIdx = room.players.findIndex((p) => p.id === room.hostId);
    if (hostIdx > 0) {
      const [host] = room.players.splice(hostIdx, 1);
      room.players.unshift(host);
    }
    room.players.forEach((p, idx) => {
      p.isSpectatorQueue = idx >= PHYSICS.MAX_FIGHTERS;
    });
  }

  private rotateSpectatorQueue(room: Room): void {
    if (room.players.length <= PHYSICS.MAX_FIGHTERS) {
      this.syncSpectatorQueueSeats(room);
      return;
    }
    const host = room.players.find((p) => p.id === room.hostId);
    const others = room.players.filter((p) => p.id !== room.hostId);
    const queueCount = room.players.length - PHYSICS.MAX_FIGHTERS;
    const activeNonHostCap = Math.max(1, PHYSICS.MAX_FIGHTERS - (host ? 1 : 0));
    const step = Math.min(others.length - 1, Math.min(activeNonHostCap, queueCount));
    if (step > 0) {
      const rotated = [...others.slice(step), ...others.slice(0, step)];
      room.players = host ? [host, ...rotated] : rotated;
    }
    this.syncSpectatorQueueSeats(room);
  }

  private ensureLeaderboardEntry(room: Room, p: RoomPlayer): SessionLeaderEntry {
    let entry = room.sessionLeaderboard.get(p.id);
    if (!entry) {
      entry = {
        playerId: p.id,
        name: p.name,
        animal: p.animal,
        wins: 0,
        kos: 0,
        selfBonks: 0,
        points: 0,
        winStreak: 0,
      };
      room.sessionLeaderboard.set(p.id, entry);
    } else {
      entry.name = p.name;
      entry.animal = p.animal;
    }
    return entry;
  }

  private getSortedLeaderboard(room: Room): SessionLeaderEntry[] {
    return Array.from(room.sessionLeaderboard.values())
      .map((e) => ({ ...e }))
      .sort((a, b) => b.points - a.points || b.wins - a.wins || b.kos - a.kos);
  }

  private applyStreakFlags(room: Room): void {
    if (!room.simulation) return;
    const hotIds: string[] = [];
    for (const entry of room.sessionLeaderboard.values()) {
      if (entry.winStreak >= 2) {
        hotIds.push(entry.playerId);
      }
    }
    room.simulation.setOnFireStreaks(hotIds);
  }

  private enrichSnapshot(room: Room, rawSnap: GameSnapshot): GameSnapshot {
    if (rawSnap.matchStats) {
      for (const [fid, mstats] of Object.entries(rawSnap.matchStats)) {
        const entry = room.sessionLeaderboard.get(fid);
        if (!entry) continue;
        const prev = room.matchAppliedStats.get(fid) ?? { kos: 0, selfBonks: 0 };
        const dKos = Math.max(0, mstats.kos - prev.kos);
        const dSelfBonks = Math.max(0, mstats.selfBonks - prev.selfBonks);
        if (dKos > 0 || dSelfBonks > 0) {
          entry.kos += dKos;
          entry.selfBonks += dSelfBonks;
          entry.points += dKos * 2;
          room.matchAppliedStats.set(fid, { kos: mstats.kos, selfBonks: mstats.selfBonks });
        }
      }
    }

    if (rawSnap.phase === 'match_end' && !room.matchOutcomeRecorded) {
      room.matchOutcomeRecorded = true;
      const winFighter = rawSnap.winnerId
        ? rawSnap.fighters.find((f) => f.id === rawSnap.winnerId)
        : undefined;
      const isTeamMode =
        rawSnap.gameMode === 'teams' ||
        rawSnap.gameMode === 'soccer' ||
        rawSnap.gameMode === 'candy_heist' ||
        rawSnap.gameMode === 'hockey';
      const winningTeam: TeamId | undefined = isTeamMode
        ? (winFighter?.team ??
          (rawSnap.winnerName === 'Đội Đỏ'
            ? 'red'
            : rawSnap.winnerName === 'Đội Xanh'
              ? 'blue'
              : undefined))
        : undefined;

      for (const f of rawSnap.fighters) {
        if (f.isBot) continue;
        const entry = room.sessionLeaderboard.get(f.id);
        if (!entry) continue;
        const won =
          rawSnap.gameMode === 'boss_raid'
            ? rawSnap.boss?.action === 'defeated'
            : winningTeam
              ? f.team === winningTeam
              : f.id === rawSnap.winnerId;
        if (won) {
          entry.wins += 1;
          entry.winStreak += 1;
          entry.points += 10;
        } else {
          entry.winStreak = 0;
        }
      }
      this.applyStreakFlags(room);
    }

    const hotSet = new Set<string>();
    for (const entry of room.sessionLeaderboard.values()) {
      if (entry.winStreak >= 2) hotSet.add(entry.playerId);
    }

    return {
      ...rawSnap,
      fighters: rawSnap.fighters.map((f) => ({
        ...f,
        onFireStreak: f.onFireStreak || hotSet.has(f.id),
      })),
      sessionLeaderboard: this.getSortedLeaderboard(room),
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
        try {
          player.ws.send(payload);
        } catch {
          // ignore mid-tick closed socket race
        }
      }
    }
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(message));
      } catch {
        // ignore closed socket race
      }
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
    const trimmed = name.replace(/[\x00-\x1f\x7f<>"'`]/g, '').trim().slice(0, 16);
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
    if (choice === 'plaza' || choice === 'custom') return choice;
    if (typeof choice === 'string' && MAP_IDS.includes(choice as (typeof MAP_IDS)[number])) {
      return choice as MapChoice;
    }
    return 'random';
  }

  private sanitizeBossId(bossId: unknown): BossId {
    if (typeof bossId === 'string' && BOSS_IDS.includes(bossId as BossId)) {
      return bossId as BossId;
    }
    return 'magma_rex';
  }

  private sanitizeCustomMap(raw: unknown): CustomMapDefinition | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' ? obj.id.replace(/[\x00-\x1f\x7f<>"'`]/g, '').trim().slice(0, 48) : '';
    const rawName = typeof obj.name === 'string' ? obj.name.replace(/[\x00-\x1f\x7f<>"'`]/g, '').trim().slice(0, 32) : '';
    const theme: CustomMapTheme =
      typeof obj.theme === 'string' && CUSTOM_MAP_THEMES.includes(obj.theme as CustomMapTheme)
        ? (obj.theme as CustomMapTheme)
        : 'ocean';
    if (!Array.isArray(obj.pieces)) return null;
    const pieces: CustomMapPiece[] = [];
    for (let i = 0; i < Math.min(80, obj.pieces.length); i++) {
      const p = obj.pieces[i];
      if (!p || typeof p !== 'object') continue;
      const pieceObj = p as Record<string, unknown>;
      if (
        typeof pieceObj.kind !== 'string' ||
        !CUSTOM_MAP_PIECE_KINDS.includes(pieceObj.kind as CustomMapPieceKind)
      ) {
        continue;
      }
      const x = Number(pieceObj.x);
      const y = Number(pieceObj.y);
      const z = Number(pieceObj.z);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const rotY = Number(pieceObj.rotY);
      const pid =
        typeof pieceObj.id === 'string' && pieceObj.id.trim()
          ? pieceObj.id.trim().slice(0, 40)
          : `piece_${i}`;
      pieces.push({
        id: pid,
        kind: pieceObj.kind as CustomMapPieceKind,
        x: Math.max(-60, Math.min(60, r2(x))),
        y: Math.max(-10, Math.min(40, r2(y))),
        z: Math.max(-60, Math.min(60, r2(z))),
        rotY: Number.isFinite(rotY) ? r2(rotY) : undefined,
      });
    }
    return {
      id: rawId || 'custom_map',
      name: rawName || 'Map Tự Tạo',
      theme,
      pieces,
    };
  }

  private sanitizeBotDifficulty(difficulty: unknown): BotDifficulty {
    return normalizeBotDifficulty(difficulty);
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

  private sanitizeTrail(trail: unknown): TrailId {
    if (typeof trail === 'string' && TRAIL_IDS.includes(trail as TrailId)) {
      return trail as TrailId;
    }
    return 'none';
  }

  private sanitizeTitle(title: unknown): TitleId {
    if (typeof title === 'string' && TITLE_IDS.includes(title as TitleId)) {
      return title as TitleId;
    }
    return 'none';
  }

  private sanitizeWeaponType(weapon: unknown): WeaponType | null {
    if (typeof weapon === 'string' && WEAPON_TYPES.includes(weapon as WeaponType)) {
      return weapon as WeaponType;
    }
    return null;
  }

  private sanitizeCustomRules(
    incoming: Partial<CustomMatchRules> | undefined,
    base?: CustomMatchRules,
  ): CustomMatchRules {
    const prev = base ?? DEFAULT_CUSTOM_RULES;
    return {
      oneHitKo: incoming?.oneHitKo !== undefined ? Boolean(incoming.oneHitKo) : prev.oneHitKo,
      knockbackMult:
        incoming?.knockbackMult === 1 || incoming?.knockbackMult === 2
          ? incoming.knockbackMult
          : prev.knockbackMult,
      gravityPreset:
        incoming?.gravityPreset === 'low' ||
        incoming?.gravityPreset === 'normal' ||
        incoming?.gravityPreset === 'heavy'
          ? incoming.gravityPreset
          : prev.gravityPreset,
      weaponRate:
        incoming?.weaponRate === 'off' ||
        incoming?.weaponRate === 'normal' ||
        incoming?.weaponRate === 'rain'
          ? incoming.weaponRate
          : prev.weaponRate,
      enablePoisonFog:
        incoming?.enablePoisonFog !== undefined
          ? Boolean(incoming.enablePoisonFog)
          : prev.enablePoisonFog,
      enableChaos:
        incoming?.enableChaos !== undefined ? Boolean(incoming.enableChaos) : prev.enableChaos,
      enableColdSwim:
        incoming?.enableColdSwim !== undefined
          ? Boolean(incoming.enableColdSwim)
          : prev.enableColdSwim,
      enableUltimates:
        incoming?.enableUltimates !== undefined
          ? Boolean(incoming.enableUltimates)
          : prev.enableUltimates,
    };
  }

  dispose(): void {
    clearInterval(this.tickHandle);
    clearInterval(this.pingHandle);
    for (const room of this.rooms.values()) {
      this.disposePlazaSim(room);
      if (room.simulation) {
        room.simulation.dispose();
        room.simulation = null;
      }
    }
    this.rooms.clear();
    this.sessions.clear();
  }
}
