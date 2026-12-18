export type AnimalId =
  | 'corgi'
  | 'croc'
  | 'otter'
  | 'dino'
  | 'golden'
  | 'husky';

export type MapId =
  | 'submarine'
  | 'iceberg'
  | 'skywing'
  | 'train'
  | 'volcano'
  | 'stadium'
  | 'hotpot'
  | 'pirate'
  | 'blackhole'
  | 'candy_factory'
  | 'ice_rink'
  | 'gauntlet'
  | 'sky_tower'
  | 'north_pole'
  | 'studio'
  | 'plaza'
  | 'custom';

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
  | 'banana'
  | 'nunchucks'
  | 'shovel'
  | 'sticky_bomb'
  | 'leaf_blower';

export type CombatMoveVariant = 0 | 1 | 2;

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
  | 'dodge'
  | 'charge'
  | 'guard'
  | 'parry'
  | 'swim'
  | 'climb'
  | 'dragging'
  | 'exhausted'
  | 'anchored'
  | 'ultimate'
  | 'reviving'
  | 'downed'
  | 'ko'
  | 'eliminated'
  | 'celebrate';

export type BossId = 'magma_rex' | 'kraken' | 'mecha_void';

export type CustomMapTheme = 'ocean' | 'lava' | 'space' | 'candy' | 'ice';

export type CustomMapPieceKind =
  | 'island'
  | 'ice'
  | 'bridge'
  | 'wall'
  | 'jump_pad'
  | 'cannon'
  | 'anchor_pillar'
  | 'hazard_button'
  | 'spawn';

export type SpectatorItemType = 'tomato' | 'fish' | 'banana' | 'mini_bomb';

export type EmoteType = 'wave' | 'dance' | 'angry' | 'help';

export type AccessoryId =
  | 'none'
  | 'goggles'
  | 'sunglasses'
  | 'beanie'
  | 'scarf'
  | 'cape'
  | 'crown'
  | 'angel_wings'
  | 'santa_hat'
  | 'reindeer_antlers';

export type SkinId = 'classic' | 'golden' | 'sakura' | 'obsidian';

export type TrailId = 'none' | 'rainbow' | 'flame' | 'starlight' | 'snow';

export type TitleId =
  | 'none'
  | 'hotpot_god'
  | 'blackhole_king'
  | 'parry_master'
  | 'nunchuck_clown'
  | 'ice_storm'
  | 'candy_boss';

export type AchievementId =
  | 'first_win'
  | 'ko_10'
  | 'no_weapon_win'
  | 'shovel_3'
  | 'blackhole_3'
  | 'nunchuck_3'
  | 'parry_5'
  | 'candy_5'
  | 'streak_3'
  | 'play_10';

export type ChaosMutatorId =
  | 'low_gravity'
  | 'giant'
  | 'turbo'
  | 'banana_rain'
  | 'bomb_rain';

export interface AccessoryLoadout {
  head: 'none' | 'beanie' | 'crown' | 'santa_hat' | 'reindeer_antlers';
  eyes: 'none' | 'goggles' | 'sunglasses';
  back: 'none' | 'scarf' | 'cape' | 'angel_wings';
}

export type TeamId = 'red' | 'blue';

export type GameMode =
  | 'brawl'
  | 'teams'
  | 'soccer'
  | 'koth'
  | 'party_cup'
  | 'candy_heist'
  | 'hockey'
  | 'dojo'
  | 'boss_raid'
  | 'obstacle_race'
  | 'plaza';

export type BotDifficulty = 'easy' | 'medium' | 'hard' | 'insane';

export type BotPersonality = 'brawler' | 'acrobat' | 'trickster' | 'grappler';

export type SoloMode =
  | 'classic'
  | 'weapons'
  | 'duel'
  | 'teams'
  | 'soccer'
  | 'koth'
  | 'party_cup'
  | 'candy_heist'
  | 'hockey'
  | 'dojo'
  | 'boss_raid'
  | 'obstacle_race'
  | 'plaza';

export type GraphicsQuality = 'high' | 'smooth' | 'ultra';

export type MenuStageTheme = 'christmas' | 'studio';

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
  unlockRule?: string;
}

export interface SkinMetadata {
  id: SkinId;
  name: string;
  emoji: string;
  swatch: string;
  secondarySwatch: string;
  unlockRule: string;
  minWins?: number;
  minKos?: number;
}

export interface TrailMetadata {
  id: TrailId;
  name: string;
  emoji: string;
  colors: string[];
  description: string;
}

export interface TitleMetadata {
  id: TitleId;
  name: string;
  badge: string;
  emoji: string;
  color: string;
}

export interface AchievementDef {
  id: string;
  name: string;
  emoji: string;
  description: string;
  rewardCoins: number;
}

export interface CustomMatchRules {
  oneHitKo: boolean;
  knockbackMult: 1 | 2;
  gravityPreset: 'low' | 'normal' | 'heavy';
  weaponRate: 'off' | 'normal' | 'rain';
  enablePoisonFog: boolean;
  enableChaos: boolean;
  enableColdSwim: boolean;
  enableUltimates: boolean;
}

export interface BossMetadata {
  id: BossId;
  name: string;
  emoji: string;
  arenaMap: MapId;
  maxHp: number;
  description: string;
  accentColor: string;
}

export interface UltimateMetadata {
  id: AnimalId;
  name: string;
  emoji: string;
  description: string;
  color: string;
  duration: number;
}

export interface BossTelegraphSnapshot {
  id: string;
  kind: 'circle' | 'laser' | 'line';
  x: number;
  y: number;
  z: number;
  radius: number;
  angle?: number;
  length?: number;
  progress: number;
  danger: boolean;
}

export interface BossSnapshot {
  id: BossId;
  name: string;
  x: number;
  y: number;
  z: number;
  facing: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  action: 'idle' | 'telegraph' | 'slam' | 'laser' | 'roar' | 'stunned' | 'defeated';
  actionTimer: number;
  stunnedTimer: number;
  telegraphs: BossTelegraphSnapshot[];
}

export interface DestructibleTileSnapshot {
  id: string;
  floor: number;
  x: number;
  y: number;
  z: number;
  wx: number;
  wz: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  glass?: boolean;
}

export interface CustomMapPiece {
  id: string;
  kind: CustomMapPieceKind;
  x: number;
  y: number;
  z: number;
  rotY?: number;
}

export interface CustomMapDefinition {
  id: string;
  name: string;
  theme: CustomMapTheme;
  pieces: CustomMapPiece[];
}

export interface PublicRoomInfo {
  roomCode: string;
  hostName: string;
  map: MapChoice;
  gameMode: GameMode;
  playerCount: number;
  maxFighters: number;
  spectatorCount: number;
  phase: 'lobby' | 'playing';
}

export interface SessionLeaderEntry {
  playerId: string;
  name: string;
  animal: AnimalId;
  wins: number;
  kos: number;
  selfBonks: number;
  points: number;
  winStreak: number;
}

export interface MatchPlayerStats {
  kos: number;
  falls: number;
  parries: number;
  selfBonks: number;
  shovelElims: number;
  blackholeSurvived: number;
  candyScored: number;
  usedWeapon: boolean;
  cratesBroken?: number;
  bossDefeated?: boolean;
  maxCombo?: number;
  freezes?: number;
  ultsUsed?: number;
}

export interface ChaosMutatorMetadata {
  id: ChaosMutatorId;
  name: string;
  icon: string;
  description: string;
  duration: number;
}

export interface CalloutBubble {
  emoji: string;
  text: string;
}

export interface BotDifficultyMetadata {
  id: BotDifficulty;
  name: string;
  emoji: string;
  tagline: string;
  description?: string;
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

export interface SpectatorItemMetadata {
  id: SpectatorItemType;
  emoji: string;
  name: string;
}

export type ControlPresetId = 'brawler' | 'office';

export type CameraZoomPreset = 'close' | 'medium' | 'wide';

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump: boolean;
  punch: boolean;
  grab: boolean;
  dropkick: boolean;
  headbutt: boolean;
  dodge?: boolean;
  guard?: boolean;
  ult?: boolean;
  emote?: EmoteType | null;
  spectatorItem?: SpectatorItemType;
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
  skin?: SkinId;
  trail?: TrailId;
  title?: TitleId;
  isSpectatorQueue?: boolean;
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
  customRules?: CustomMatchRules;
  localCoop?: boolean;
  bossId?: BossId;
  customMap?: CustomMapDefinition | null;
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
  moveVariant?: CombatMoveVariant;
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
  skin?: SkinId;
  trail?: TrailId;
  title?: TitleId;
  onFireStreak?: boolean;
  isDummy?: boolean;
  team?: TeamId;
  personality?: BotPersonality;
  lastInputSeq?: number;
  frozenTimer?: number;
  shockedTimer?: number;
  struggleProgress?: number;
  ledgeGrabbing?: boolean;
  chargeRatio?: number;
  guarding?: boolean;
  guardHp?: number;
  dodgeTimer?: number;
  comboCount?: number;
  sizeScale?: number;
  speechText?: string;
  stumbleTimer?: number;
  exhausted?: boolean;
  swimming?: boolean;
  chillProgress?: number;
  grabPart?: 'head' | 'body' | 'foot' | null;
  climbing?: boolean;
  anchoredPropId?: string | null;
  ultCharge?: number;
  ultActiveTimer?: number;
  downedTimer?: number;
  reviveProgress?: number;
  raceProgress?: number;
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
    }
  | {
      map: 'hotpot';
      mapId?: 'hotpot';
      time: number;
      boilSide: 'left' | 'right' | 'both' | null;
      steamIntensity: number;
      warning: string | null;
    }
  | {
      map: 'pirate';
      mapId?: 'pirate';
      time: number;
      waveRoll: number;
      cannonCooldown: number;
      warning: string | null;
    }
  | {
      map: 'blackhole';
      time: number;
      phase: 'calm' | 'warning' | 'sucking';
      pullStrength: number;
      timeToNext: number;
      warning: string | null;
    }
  | {
      map: 'candy_factory';
      time: number;
      beltOffset: number;
      beltDir: number;
      warning: string | null;
    }
  | {
      map: 'ice_rink';
      time: number;
      lastGoalTeam: TeamId | null;
      goalFlashTimer: number;
      warning: string | null;
    }
  | {
      map: 'gauntlet';
      time: number;
      sweeperAngle1: number;
      sweeperAngle2: number;
      hammerAngle1: number;
      hammerAngle2: number;
      beltOffset: number;
      warning: string | null;
    }
  | {
      map: 'sky_tower';
      time: number;
      remainingFloor3: number;
      remainingFloor2: number;
      remainingFloor1: number;
      warning: string | null;
    }
  | {
      map: 'north_pole';
      time: number;
      beltOffset: number;
      beltDir: number;
      sleighActive: boolean;
      sleighX: number;
      sleighZ: number;
      hearthRadius: number;
      blizzardActive: boolean;
      warning: string | null;
    }
  | {
      map: 'studio';
      time: number;
      spotlightAngle: number;
      phase: 'calm' | 'warning' | 'flash';
      flashPulse: number;
      warning: string | null;
    }
  | {
      map: 'plaza';
      time: number;
      padVotes: Array<{ map: MapId; count: number; x: number; z: number }>;
      gachaTriggeredBy?: string | null;
      warning: string | null;
    }
  | {
      map: 'custom';
      time: number;
      theme: CustomMapTheme;
      name: string;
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
  | 'spectatorThrow'
  | 'dodge'
  | 'parry'
  | 'clash'
  | 'chargeHit'
  | 'crateBreak'
  | 'cannon'
  | 'jumpPad'
  | 'chaosEvent'
  | 'photoSnap'
  | 'selfBonk'
  | 'disarm'
  | 'gust'
  | 'scream'
  | 'fogCough'
  | 'candyScore'
  | 'blackholePull'
  | 'exhausted'
  | 'swimSplash'
  | 'mapVoteWin'
  | 'ultimate'
  | 'bossHit'
  | 'bossPhase'
  | 'bossDefeat'
  | 'revive'
  | 'tileBreak'
  | 'glassBreak'
  | 'raceCheckpoint'
  | 'raceFinish'
  | 'plazaGacha'
  | 'sleighDrop'
  | 'hearthWarm';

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
  moveVariant?: CombatMoveVariant;
  text?: string;
  intensity?: number;
}

export interface ProjectileSnapshot {
  id: string;
  kind:
    | 'freeze_bolt'
    | 'plunger_dart'
    | 'banana_trap'
    | 'tomato'
    | 'cannonball'
    | 'sticky_bomb'
    | 'slippery_fish'
    | 'mini_bomb'
    | 'boss_orb'
    | 'egg_bomb';
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  armed?: boolean;
  attachedToId?: string;
  fuseTimer?: number;
}

export interface CrateSnapshot {
  id: string;
  kind: 'wooden' | 'mystery';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  maxHp: number;
  yaw: number;
  grabbedBy?: string;
}

export interface MapPropSnapshot {
  id: string;
  kind: 'jump_pad' | 'hazard_button' | 'cannon' | 'anchor_pillar';
  x: number;
  y: number;
  z: number;
  rotY: number;
  cooldown: number;
  activeTimer?: number;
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
  kind?: 'soccer' | 'puck';
}

export interface CandySnapshot {
  id: string;
  kind: 'gummy' | 'golden_cake';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  points: number;
  carrierIds: string[];
}

export interface MapVoteSnapshot {
  options: MapId[];
  votesByPlayerId: Record<string, MapId>;
  countdown: number;
  winnerMap: MapId | null;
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
  activeMutator?: { id: ChaosMutatorId; timeLeft: number; duration: number } | null;
  crates?: CrateSnapshot[];
  mapProps?: MapPropSnapshot[];
  cupRoundMode?: GameMode;
  podiumBrawlTimer?: number;
  photoSnapped?: boolean;
  fogRadius?: number | null;
  candies?: CandySnapshot[];
  mapVote?: MapVoteSnapshot | null;
  sessionLeaderboard?: SessionLeaderEntry[];
  matchStats?: Record<string, MatchPlayerStats>;
  customRules?: CustomMatchRules;
  isReplay?: boolean;
  replaySpeed?: number;
  replayFocusId?: string | null;
  boss?: BossSnapshot | null;
  destructibleTiles?: DestructibleTileSnapshot[];
  customMap?: CustomMapDefinition | null;
  isPlaza?: boolean;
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
  skin?: SkinId;
  trail?: TrailId;
  title?: TitleId;
  isSpectatorQueue?: boolean;
  team?: TeamId;
  p2pReady?: boolean;
}

export interface LobbySettings {
  map: MapChoice;
  botCount: number;
  targetScore: number;
  botDifficulty?: BotDifficulty;
  gameMode?: GameMode;
  customRules?: CustomMatchRules;
  bossId?: BossId;
  customMap?: CustomMapDefinition | null;
}

export interface LobbyState {
  roomCode: string;
  hostId: string;
  phase: 'lobby' | 'playing';
  settings: LobbySettings;
  players: LobbyPlayer[];
  maxFighters: number;
  sessionLeaderboard?: SessionLeaderEntry[];
  maxRoomPlayers?: number;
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
      skin?: SkinId;
      trail?: TrailId;
      title?: TitleId;
    }
  | {
      type: 'join_room';
      roomCode: string;
      name: string;
      animal: AnimalId;
      accessory?: AccessoryId;
      loadout?: AccessoryLoadout;
      skin?: SkinId;
      trail?: TrailId;
      title?: TitleId;
    }
  | { type: 'select_animal'; animal: AnimalId }
  | { type: 'select_accessory'; accessory: AccessoryId }
  | { type: 'select_loadout'; loadout: AccessoryLoadout }
  | { type: 'select_skin'; skin: SkinId }
  | { type: 'select_cosmetics'; trail?: TrailId; title?: TitleId }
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
  | { type: 'p2p_match_ended' }
  | { type: 'vote_map'; map: MapId }
  | { type: 'dojo_spawn_weapon'; weapon: WeaponType }
  | { type: 'set_custom_map'; customMap: CustomMapDefinition | null }
  | { type: 'plaza_interact' };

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
