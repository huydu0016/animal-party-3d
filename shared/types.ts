export type AnimalId =
  | 'corgi'
  | 'cat'
  | 'duck'
  | 'panda'
  | 'bunny'
  | 'croc'
  | 'shiba'
  | 'fox'
  | 'penguin'
  | 'pig'
  | 'otter'
  | 'dino';

export type MapId = 'submarine' | 'iceberg' | 'skywing' | 'train' | 'volcano' | 'stadium';

export type MapChoice = MapId | 'random';

export type WeaponType =
  | 'pan'
  | 'bat'
  | 'bomb'
  | 'mallet'
  | 'candy'
  | 'freeze'
  | 'taser'
  | 'plunger'
  | 'banana';

export type FighterAction =
  | 'idle'
  | 'run'
  | 'jump'
  | 'punch'
  | 'dropkick'
  | 'headbutt'
  | 'grabbing'
  | 'carrying'
  | 'ledge_grab'
  | 'ko'
  | 'eliminated'
  | 'celebrate';

export type EmoteType = 'wave' | 'dance' | 'angry';

export type AccessoryId = 'none' | 'goggles' | 'sunglasses' | 'beanie' | 'scarf' | 'cape';

export interface AccessoryLoadout {
  head: 'none' | 'beanie';
  eyes: 'none' | 'goggles' | 'sunglasses';
  back: 'none' | 'scarf' | 'cape';
}

export type TeamId = 'red' | 'blue';

export type GameMode = 'brawl' | 'teams' | 'soccer' | 'koth';

export type BotDifficulty = 'chill' | 'normal' | 'chaos';

export type BotPersonality = 'brawler' | 'acrobat' | 'trickster' | 'grappler';

export type SoloMode = 'classic' | 'weapons' | 'duel' | 'teams' | 'soccer' | 'koth';

export type GraphicsQuality = 'high' | 'smooth';

export type TransportMode = 'solo' | 'p2p-host' | 'p2p-guest' | 'server';

export type RtcSignalPayload =
  | { kind: 'offer' | 'answer'; sdp: string }
  | {
      kind: 'ice';
      candidate: {
        candidate?: string;
        sdpMid?: string | null;
        sdpMLineIndex?: number | null;
        usernameFragment?: string | null;
      };
    };

export interface AccessoryMetadata {
  id: AccessoryId;
  name: string;
  emoji: string;
  description: string;
}

export interface BotDifficultyMetadata {
  id: BotDifficulty;
  name: string;
  emoji: string;
  description: string;
}

export interface BotPersonalityMetadata {
  id: BotPersonality;
  name: string;
  emoji: string;
}

export interface SoloModeMetadata {
  id: SoloMode;
  name: string;
  emoji: string;
  description: string;
}

export interface GameModeMetadata {
  id: GameMode;
  name: string;
  emoji: string;
  description: string;
}

export interface LobbySticker {
  id: string;
  emoji: string;
  text: string;
}

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump: boolean;
  punch: boolean;
  grab: boolean;
  dropkick: boolean;
  headbutt: boolean;
  emote?: EmoteType | null;
  seq?: number;
}

export interface RosterEntry {
  id: string;
  name: string;
  animal: AnimalId;
  isBot: boolean;
  color: string;
  accessory?: AccessoryId;
  loadout?: AccessoryLoadout;
  team?: TeamId;
  personality?: BotPersonality;
  lastInputSeq?: number;
}

export interface MatchConfig {
  map: MapChoice;
  targetScore: number;
  roster: RosterEntry[];
  botDifficulty?: BotDifficulty;
  soloMode?: SoloMode;
  gameMode?: GameMode;
}

export interface FighterSnapshot {
  id: string;
  name: string;
  animal: AnimalId;
  isBot: boolean;
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  tiltX: number;
  tiltZ: number;
  spinY: number;
  grounded: boolean;
  stamina: number;
  maxStamina: number;
  hp: number;
  maxHp: number;
  koTimer: number;
  maxKoTimer: number;
  action: FighterAction;
  actionTimer: number;
  punchHand: 'left' | 'right';
  grabTargetId: string | null;
  grabbedById: string | null;
  weaponId: string | null;
  weaponType: WeaponType | null;
  powerTimer: number;
  alive: boolean;
  score: number;
  emote: EmoteType | null;
  emoteTimer: number;
  invulnTimer: number;
  accessory?: AccessoryId;
  loadout?: AccessoryLoadout;
  team?: TeamId;
  personality?: BotPersonality;
  lastInputSeq?: number;
  frozenTimer?: number;
  shockedTimer?: number;
  struggleProgress?: number;
  ledgeGrabbing?: boolean;
}

export interface WeaponSnapshot {
  id: string;
  type: WeaponType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  holderId: string | null;
  fuseTimer: number;
  maxFuse: number;
  dropping: boolean;
  dropTargetY: number;
}

export interface IceTileState {
  id: number;
  x: number;
  z: number;
  state: 'solid' | 'shaking' | 'sinking' | 'gone';
  sinkY: number;
}

export type HazardSnapshot =
  | { map: 'submarine'; waterLevel: number; rising: boolean; warning: string | null }
  | { map: 'iceberg'; tiles: IceTileState[]; warning: string | null }
  | {
      map: 'skywing';
      windX: number;
      windZ: number;
      windStrength: number;
      planeTiltZ: number;
      warning: string | null;
    }
  | {
      map: 'train';
      speed: number;
      swayX: number;
      tunnelX: number;
      tunnelActive: boolean;
      warning: string | null;
    }
  | {
      map: 'volcano';
      lavaLevel: number;
      geysers: Array<{
        id: number;
        x: number;
        z: number;
        state: 'idle' | 'warning' | 'erupting';
        timer: number;
      }>;
      warning: string | null;
    }
  | {
      map: 'stadium';
      lastGoalTeam: TeamId | null;
      goalFlashTimer: number;
      warning: string | null;
    };

export type GameEventType =
  | 'hit'
  | 'ko'
  | 'wake'
  | 'grab'
  | 'throw'
  | 'dropkick'
  | 'headbutt'
  | 'pickup'
  | 'weaponDrop'
  | 'explosion'
  | 'splash'
  | 'fallout'
  | 'powerup'
  | 'roundStart'
  | 'roundEnd'
  | 'matchEnd'
  | 'emote'
  | 'freeze'
  | 'shock'
  | 'plunger'
  | 'slip'
  | 'goal'
  | 'ledge'
  | 'spectatorThrow';

export interface GameEvent {
  id: string;
  type: GameEventType;
  x: number;
  y: number;
  z: number;
  actorId?: string;
  targetId?: string;
  weaponType?: WeaponType;
  animal?: AnimalId;
  text?: string;
  intensity?: number;
}

export interface ProjectileSnapshot {
  id: string;
  kind: 'freeze_bolt' | 'plunger_dart' | 'banana_trap' | 'tomato';
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  armed?: boolean;
}

export interface BallSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  spinX: number;
  spinZ: number;
  lastTouchId: string | null;
}

export interface KothZoneSnapshot {
  x: number;
  y: number;
  z: number;
  radius: number;
  ownerId: string | null;
  ownerTeam: TeamId | null;
  contested: boolean;
  progressByKey: Record<string, number>;
}

export interface MatchAward {
  fighterId: string;
  name: string;
  emoji: string;
  title: string;
  detail: string;
}

export interface LobbyChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  emoji: string;
  text: string;
  ts: number;
}

export interface GameSnapshot {
  phase: 'playing' | 'round_end' | 'match_end';
  map: MapId;
  round: number;
  targetScore: number;
  roundTimer: number;
  phaseTimer: number;
  winnerId: string | null;
  winnerName: string | null;
  fighters: FighterSnapshot[];
  weapons: WeaponSnapshot[];
  hazard: HazardSnapshot;
  events: GameEvent[];
  tick?: number;
  gameMode?: GameMode;
  teamScores?: { red: number; blue: number };
  projectiles?: ProjectileSnapshot[];
  ball?: BallSnapshot | null;
  koth?: KothZoneSnapshot | null;
  slowMoTimer?: number;
  awards?: MatchAward[];
}

export interface LobbyPlayer {
  id: string;
  name: string;
  animal: AnimalId;
  color: string;
  isHost: boolean;
  ready: boolean;
  accessory?: AccessoryId;
  loadout?: AccessoryLoadout;
  team?: TeamId;
  p2pReady?: boolean;
}

export interface LobbySettings {
  map: MapChoice;
  botCount: number;
  targetScore: number;
  botDifficulty?: BotDifficulty;
  gameMode?: GameMode;
}

export interface LobbyState {
  roomCode: string;
  hostId: string;
  phase: 'lobby' | 'playing';
  settings: LobbySettings;
  players: LobbyPlayer[];
  maxFighters: number;
}

export interface LanInfo {
  ips: string[];
  port: number;
  publicUrl?: string | null;
}

export type ClientMessage =
  | {
      type: 'create_room';
      name: string;
      animal: AnimalId;
      accessory?: AccessoryId;
      loadout?: AccessoryLoadout;
    }
  | {
      type: 'join_room';
      roomCode: string;
      name: string;
      animal: AnimalId;
      accessory?: AccessoryId;
      loadout?: AccessoryLoadout;
    }
  | { type: 'select_animal'; animal: AnimalId }
  | { type: 'select_accessory'; accessory: AccessoryId }
  | { type: 'select_loadout'; loadout: AccessoryLoadout }
  | { type: 'select_team'; team: TeamId }
  | { type: 'lobby_chat'; stickerId: string }
  | { type: 'update_settings'; settings: Partial<LobbySettings> }
  | { type: 'toggle_ready' }
  | { type: 'start_game'; mode?: 'p2p' | 'server' }
  | { type: 'input'; input: PlayerInput }
  | { type: 'play_again' }
  | { type: 'leave_room' }
  | { type: 'ping'; t: number }
  | { type: 'rtc_signal'; targetId: string; signal: RtcSignalPayload }
  | { type: 'rtc_ready'; ready: boolean }
  | { type: 'p2p_match_ended' };

export type ServerMessage =
  | { type: 'room_joined'; roomCode: string; playerId: string; lobby: LobbyState }
  | { type: 'lobby_state'; lobby: LobbyState }
  | { type: 'lobby_chat'; message: LobbyChatMessage }
  | { type: 'game_snapshot'; snapshot: GameSnapshot }
  | { type: 'pong'; t: number }
  | { type: 'rtc_signal'; fromId: string; signal: RtcSignalPayload }
  | { type: 'p2p_start'; roster: RosterEntry[]; settings: LobbySettings }
  | { type: 'error'; message: string };

export interface AnimalMetadata {
  id: AnimalId;
  name: string;
  subtitle: string;
  emoji: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  tagline: string;
}

export interface MapMetadata {
  id: MapId;
  name: string;
  description: string;
  hazardLabel: string;
  friction: number;
  killY: number;
  roundDuration: number;
  spawnPoints: Array<[number, number, number]>;
}

export interface WeaponMetadata {
  type: WeaponType;
  name: string;
  range: number;
  damage: number;
  knockback: number;
  stunDuration: number;
  uses: number;
  cooldown: number;
  fuseTime: number;
  isConsumable?: boolean;
}
