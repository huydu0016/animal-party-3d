import type {
  AccessoryId,
  AccessoryMetadata,
  AnimalId,
  AnimalMetadata,
  BotDifficulty,
  BotDifficultyMetadata,
  BotPersonality,
  BotPersonalityMetadata,
  MapId,
  MapMetadata,
  PlayerInput,
  SoloMode,
  SoloModeMetadata,
  WeaponMetadata,
  WeaponType,
} from './types';

export const ANIMAL_IDS: AnimalId[] = ['corgi', 'cat', 'duck', 'panda', 'bunny', 'croc'];

export const ANIMALS: Record<AnimalId, AnimalMetadata> = {
  corgi: {
    id: 'corgi',
    name: 'Corgi Mập',
    subtitle: 'Chó Hoàng Gia',
    emoji: '🐶',
    primaryColor: '#e89b44',
    secondaryColor: '#fff5e4',
    accentColor: '#ff6b6b',
    tagline: 'Mông tròn nảy bật, tung cú húc siêu lầy!',
  },
  cat: {
    id: 'cat',
    name: 'Mèo Tam Thể',
    subtitle: 'Quàng Thượng Ngái Ngủ',
    emoji: '🐱',
    primaryColor: '#f4a261',
    secondaryColor: '#fff8f0',
    accentColor: '#3d3448',
    tagline: 'Nhanh nhẹn né đòn, vả nhẹ là bay xa!',
  },
  duck: {
    id: 'duck',
    name: 'Vịt Quạc',
    subtitle: 'Thiếu Gia Hồ Bơi',
    emoji: '🦆',
    primaryColor: '#ffd13b',
    secondaryColor: '#fff4b8',
    accentColor: '#ff7b00',
    tagline: 'Quạc quạc ầm ĩ, lạch bạch nhưng cực gắt!',
  },
  panda: {
    id: 'panda',
    name: 'Gấu Trúc',
    subtitle: 'Cao Thủ Kungfu',
    emoji: '🐼',
    primaryColor: '#f5f7fa',
    secondaryColor: '#222630',
    accentColor: '#4cc98a',
    tagline: 'Béo tròn mềm mại, ôm quăng không trượt phát nào!',
  },
  bunny: {
    id: 'bunny',
    name: 'Thỏ Bông',
    subtitle: 'Siêu Quậy Tai Dài',
    emoji: '🐰',
    primaryColor: '#f8a5c2',
    secondaryColor: '#fff0f6',
    accentColor: '#ff477e',
    tagline: 'Bật nhảy như lò xo, tung dropkick từ trên cao!',
  },
  croc: {
    id: 'croc',
    name: 'Cá Sấu Nhỏ',
    subtitle: 'Sát Thủ Đầm Lầy',
    emoji: '🐊',
    primaryColor: '#4eb86b',
    secondaryColor: '#d9f7be',
    accentColor: '#f9c74f',
    tagline: 'Da dày lì đòn, cầm chảo gang cực chắc tay!',
  },
};

export const ACCESSORY_IDS: AccessoryId[] = [
  'none',
  'goggles',
  'sunglasses',
  'beanie',
  'scarf',
  'cape',
];

export const ACCESSORIES: Record<AccessoryId, AccessoryMetadata> = {
  none: {
    id: 'none',
    name: 'Mặc định',
    emoji: '✨',
    description: 'Thú bông nguyên bản mềm mịn, không phụ kiện!',
  },
  goggles: {
    id: 'goggles',
    name: 'Kính Phi Công',
    emoji: '🥽',
    description: 'Kính bay cổ điển cực ngầu cho chiến binh tầng mây!',
  },
  sunglasses: {
    id: 'sunglasses',
    name: 'Kính Râm',
    emoji: '🕶️',
    description: 'Đeo kính đen vào là ra dáng dân chơi thứ thiệt!',
  },
  beanie: {
    id: 'beanie',
    name: 'Mũ Len',
    emoji: '🧶',
    description: 'Mũ len quả bông ấm áp giữa mùa đông cực Bắc!',
  },
  scarf: {
    id: 'scarf',
    name: 'Khăn Choàng',
    emoji: '🧣',
    description: 'Khăn quàng cổ bay phấp phới mỗi khi tung chiêu!',
  },
  cape: {
    id: 'cape',
    name: 'Áo Choàng',
    emoji: '🦸',
    description: 'Áo choàng siêu anh hùng tung bay trên sàn đấu!',
  },
};

export const MAP_IDS: MapId[] = ['submarine', 'iceberg', 'skywing'];

export const MAPS: Record<MapId, MapMetadata> = {
  submarine: {
    id: 'submarine',
    name: 'Tàu Ngầm Sâu',
    description: 'Chiến đấu trên boong tàu ngầm giữa đại dương trước khi nước biển dâng ngập!',
    hazardLabel: 'Thủy triều dâng cao',
    friction: 0.6,
    killY: -5.5,
    roundDuration: 90,
    spawnPoints: [
      [-4.8, 1.2, -2.2],
      [0, 1.2, -2.6],
      [4.8, 1.2, -2.2],
      [-4.8, 1.2, 2.2],
      [0, 1.2, 2.6],
      [4.8, 1.2, 2.2],
    ],
  },
  iceberg: {
    id: 'iceberg',
    name: 'Băng Trôi Cực Bắc',
    description: 'Sàn băng trơn trượt nứt vỡ từng mảng theo thời gian — coi chừng lọt hố!',
    hazardLabel: 'Sàn băng trơn & nứt chìm',
    friction: 0.1,
    killY: -6.0,
    roundDuration: 90,
    spawnPoints: [
      [-4.2, 1.2, 0],
      [4.2, 1.2, 0],
      [-2.1, 1.2, -3.6],
      [2.1, 1.2, -3.6],
      [-2.1, 1.2, 3.6],
      [2.1, 1.2, 3.6],
    ],
  },
  skywing: {
    id: 'skywing',
    name: 'Cánh Chim Trên Mây',
    description: 'Đấu trên cánh phi cơ đang chao đảo giữa những cơn gió giật trên tầng mây!',
    hazardLabel: 'Gió giật & nghiêng cánh',
    friction: 0.55,
    killY: -8.0,
    roundDuration: 90,
    spawnPoints: [
      [-4.5, 1.4, -1.8],
      [0, 1.4, -2.8],
      [4.5, 1.4, -1.8],
      [-4.5, 1.4, 1.8],
      [0, 1.4, 2.8],
      [4.5, 1.4, 1.8],
    ],
  },
};

export const WEAPON_TYPES: WeaponType[] = ['pan', 'bat', 'bomb', 'mallet', 'candy'];

export const WEAPONS: Record<WeaponType, WeaponMetadata> = {
  pan: {
    type: 'pan',
    name: 'Chảo Gang',
    range: 1.9,
    damage: 34,
    knockback: 15,
    stunDuration: 0.7,
    uses: 5,
    cooldown: 0.55,
    fuseTime: 0,
  },
  bat: {
    type: 'bat',
    name: 'Gậy Bóng Chày',
    range: 2.1,
    damage: 26,
    knockback: 20,
    stunDuration: 0.55,
    uses: 6,
    cooldown: 0.5,
    fuseTime: 0,
  },
  bomb: {
    type: 'bomb',
    name: 'Bom Hẹn Giờ',
    range: 3.4,
    damage: 55,
    knockback: 26,
    stunDuration: 1.2,
    uses: 1,
    cooldown: 0.3,
    fuseTime: 4.0,
  },
  mallet: {
    type: 'mallet',
    name: 'Búa Khổng Lồ',
    range: 2.2,
    damage: 42,
    knockback: 22,
    stunDuration: 1.1,
    uses: 4,
    cooldown: 0.75,
    fuseTime: 0,
  },
  candy: {
    type: 'candy',
    name: 'Kẹo Siêu Lực',
    range: 0,
    damage: 0,
    knockback: 0,
    stunDuration: 0,
    uses: 1,
    cooldown: 0.2,
    fuseTime: 0,
    isConsumable: true,
  },
};

export const BOT_DIFFICULTY_IDS: BotDifficulty[] = ['chill', 'normal', 'chaos'];

export const BOT_DIFFICULTIES: Record<BotDifficulty, BotDifficultyMetadata> = {
  chill: {
    id: 'chill',
    name: 'Thư Giãn',
    emoji: '🌱',
    description: 'Bot chậm rãi, vui nhộn, cực hợp xả stress',
  },
  normal: {
    id: 'normal',
    name: 'Vui Nhộn',
    emoji: '⚡',
    description: 'Cân bằng, biết lượm đồ và ôm quăng',
  },
  chaos: {
    id: 'chaos',
    name: 'Siêu Quậy',
    emoji: '🔥',
    description: 'Phản xạ gắt, tranh vũ khí và tung cước liên tục',
  },
};

export const BOT_PERSONALITY_IDS: BotPersonality[] = [
  'brawler',
  'acrobat',
  'trickster',
  'grappler',
];

export const BOT_PERSONALITIES: Record<BotPersonality, BotPersonalityMetadata> = {
  brawler: {
    id: 'brawler',
    name: 'Hổ Báo',
    emoji: '🥊',
  },
  acrobat: {
    id: 'acrobat',
    name: 'Bay Nhảy',
    emoji: '🦘',
  },
  trickster: {
    id: 'trickster',
    name: 'Lượm Đồ',
    emoji: '🍳',
  },
  grappler: {
    id: 'grappler',
    name: 'Ôm Quăng',
    emoji: '🤼',
  },
};

export const SOLO_MODE_IDS: SoloMode[] = ['classic', 'weapons', 'duel'];

export const SOLO_MODES: Record<SoloMode, SoloModeMetadata> = {
  classic: {
    id: 'classic',
    name: 'Loạn Đấu',
    emoji: '👑',
    description: 'Sinh tồn cổ điển đấu 3–5 Bot AI',
  },
  weapons: {
    id: 'weapons',
    name: 'Mưa Vũ Khí',
    emoji: '🍳',
    description: 'Chảo, gậy, búa, bom rơi gấp đôi liên tục!',
  },
  duel: {
    id: 'duel',
    name: 'Đấu 1v1',
    emoji: '⚔️',
    description: 'So tài tay đôi trực diện với 1 Boss Bot',
  },
};

export const BOT_NAMES: string[] = [
  'Bánh Mì',
  'Trà Sữa',
  'Xúc Xích',
  'Mochi',
  'Cà Phê Sữa',
  'Phở Bò',
  'Bún Đậu',
  'Khoai Tây',
  'Kem Chuối',
  'Nem Rán',
  'Sầu Riêng',
  'Tôm Hùm',
];

export const PLAYER_COLORS: string[] = [
  '#ff595e',
  '#ffca3a',
  '#8ac926',
  '#1982c4',
  '#9b5de5',
  '#ff7b00',
];

export const PHYSICS = {
  FIXED_DT: 1 / 60,
  GRAVITY: -26,
  FIGHTER_RADIUS: 0.55,
  FIGHTER_MASS: 1.5,
  MAX_SPEED: 24,
  MOVE_ACCEL: 38,
  SPRINT_MULTIPLIER: 1.38,
  JUMP_VELOCITY: 10.6,
  COYOTE_TIME: 0.12,
  MAX_HP: 100,
  MAX_STAMINA: 100,
  KO_DURATION: 3.2,
  ROUND_END_DURATION: 3.8,
  DEFAULT_TARGET_SCORE: 3,
  MAX_FIGHTERS: 6,
} as const;

export const DEFAULT_INPUT: PlayerInput = {
  moveX: 0,
  moveZ: 0,
  sprint: false,
  jump: false,
  punch: false,
  grab: false,
  dropkick: false,
  headbutt: false,
  emote: null,
};
