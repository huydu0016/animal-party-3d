import type {
  AccessoryId,
  AccessoryLoadout,
  AccessoryMetadata,
  AnimalId,
  AnimalMetadata,
  BotDifficulty,
  BotDifficultyMetadata,
  BotPersonality,
  BotPersonalityMetadata,
  CalloutBubble,
  ChaosMutatorId,
  ChaosMutatorMetadata,
  EmoteType,
  GameMode,
  GameModeMetadata,
  LobbySticker,
  MapId,
  MapMetadata,
  PlayerInput,
  SkinId,
  SkinMetadata,
  SoloMode,
  SoloModeMetadata,
  SpectatorItemMetadata,
  WeaponMetadata,
  WeaponType,
} from './types';

export const ANIMAL_IDS: AnimalId[] = [
  'corgi',
  'cat',
  'duck',
  'panda',
  'bunny',
  'croc',
  'shiba',
  'fox',
  'penguin',
  'pig',
  'otter',
  'dino',
];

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
  shiba: {
    id: 'shiba',
    name: 'Shiba Láo',
    subtitle: 'Chó Nhật Tinh Nghịch',
    emoji: '🐕',
    primaryColor: '#e07b39',
    secondaryColor: '#fff6e5',
    accentColor: '#d62828',
    tagline: 'Mặt tỉnh bơ, đuôi cuộn tròn, né đòn cực gắt!',
  },
  fox: {
    id: 'fox',
    name: 'Cáo Cam',
    subtitle: 'Thợ Săn Rừng Thu',
    emoji: '🦊',
    primaryColor: '#eb6b2c',
    secondaryColor: '#fff8f0',
    accentColor: '#2c2732',
    tagline: 'Đuôi bông siêu bự, lướt nhanh như chớp!',
  },
  penguin: {
    id: 'penguin',
    name: 'Cánh Cụt',
    subtitle: 'Hoàng Đế Nam Cực',
    emoji: '🐧',
    primaryColor: '#2c3a57',
    secondaryColor: '#f8fbff',
    accentColor: '#ff9f1c',
    tagline: 'Trượt bụng trên băng, vỗ cánh cực lực!',
  },
  pig: {
    id: 'pig',
    name: 'Heo Hồng',
    subtitle: 'Bé Mũm Mĩm',
    emoji: '🐷',
    primaryColor: '#f9a8c4',
    secondaryColor: '#ffd6e5',
    accentColor: '#ff6b9d',
    tagline: 'Mũm mĩm nặng ký, húc đầu bay sạch đối thủ!',
  },
  otter: {
    id: 'otter',
    name: 'Rái Cá',
    subtitle: 'Võ Sĩ Dòng Sông',
    emoji: '🦦',
    primaryColor: '#9c6644',
    secondaryColor: '#f3e1cc',
    accentColor: '#4ea8de',
    tagline: 'Khéo léo ôm quăng, giữ vũ khí chắc như keo!',
  },
  dino: {
    id: 'dino',
    name: 'Khủng Long',
    subtitle: 'T-Rex Bé Bỏng',
    emoji: '🦖',
    primaryColor: '#4cc98a',
    secondaryColor: '#fff3b0',
    accentColor: '#ff7b54',
    tagline: 'Gai lưng mềm xốp, gầm vang cả sàn đấu!',
  },
};

export const ACCESSORY_IDS: AccessoryId[] = [
  'none',
  'goggles',
  'sunglasses',
  'beanie',
  'crown',
  'scarf',
  'cape',
  'angel_wings',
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
  crown: {
    id: 'crown',
    name: 'Vương Miện',
    emoji: '👑',
    description: 'Vương miện vàng ròng tỏa sáng của nhà vô địch!',
    unlockRule: 'Thắng 3 trận',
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
  angel_wings: {
    id: 'angel_wings',
    name: 'Cánh Thiên Thần',
    emoji: '🪽',
    description: 'Đôi cánh lông vũ trắng muốt bay bổng trên không!',
    unlockRule: 'Hạ đo ván 10 lần',
  },
};

export const SKIN_IDS: SkinId[] = ['classic', 'golden', 'sakura', 'obsidian'];

export const SKINS: Record<SkinId, SkinMetadata> = {
  classic: {
    id: 'classic',
    name: 'Nguyên Bản',
    emoji: '🧸',
    swatch: '#f4f1ea',
    secondarySwatch: '#d9d0c1',
    unlockRule: 'Mở khóa mặc định',
  },
  golden: {
    id: 'golden',
    name: 'Hoàng Kim',
    emoji: '✨',
    swatch: '#ffd23f',
    secondarySwatch: '#ff9f1c',
    unlockRule: 'Thắng 5 trận',
    minWins: 5,
  },
  sakura: {
    id: 'sakura',
    name: 'Hoa Anh Đào',
    emoji: '🌸',
    swatch: '#ffb7d5',
    secondarySwatch: '#ff70a6',
    unlockRule: 'Hạ đo ván 15 lần',
    minKos: 15,
  },
  obsidian: {
    id: 'obsidian',
    name: 'Hắc Ám',
    emoji: '🖤',
    swatch: '#2b2d42',
    secondarySwatch: '#8d99ae',
    unlockRule: 'Thắng 10 trận',
    minWins: 10,
  },
};

export const DEFAULT_LOADOUT: AccessoryLoadout = {
  head: 'none',
  eyes: 'none',
  back: 'none',
};

export function normalizeLoadout(
  loadout?: Partial<AccessoryLoadout> | null,
  fallbackAcc?: AccessoryId,
): AccessoryLoadout {
  const base: AccessoryLoadout = { ...DEFAULT_LOADOUT };
  if (fallbackAcc === 'beanie' || fallbackAcc === 'crown') base.head = fallbackAcc;
  else if (fallbackAcc === 'goggles' || fallbackAcc === 'sunglasses') base.eyes = fallbackAcc;
  else if (fallbackAcc === 'scarf' || fallbackAcc === 'cape' || fallbackAcc === 'angel_wings') {
    base.back = fallbackAcc;
  }

  if (!loadout) return base;
  return {
    head:
      loadout.head === 'beanie' || loadout.head === 'crown' || loadout.head === 'none'
        ? loadout.head
        : base.head,
    eyes:
      loadout.eyes === 'goggles' || loadout.eyes === 'sunglasses' || loadout.eyes === 'none'
        ? loadout.eyes
        : base.eyes,
    back:
      loadout.back === 'scarf' ||
      loadout.back === 'cape' ||
      loadout.back === 'angel_wings' ||
      loadout.back === 'none'
        ? loadout.back
        : base.back,
  };
}

export function loadoutPrimaryAccessory(loadout?: AccessoryLoadout): AccessoryId {
  if (!loadout) return 'none';
  if (loadout.head !== 'none') return loadout.head;
  if (loadout.eyes !== 'none') return loadout.eyes;
  if (loadout.back !== 'none') return loadout.back;
  return 'none';
}

export const MAP_IDS: MapId[] = [
  'submarine',
  'iceberg',
  'skywing',
  'train',
  'volcano',
  'stadium',
  'hotpot',
  'pirate',
  'blackhole',
  'candy_factory',
  'ice_rink',
];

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
      [-6.0, 1.2, -3.0],
      [0, 1.2, -3.3],
      [6.0, 1.2, -3.0],
      [-6.0, 1.2, 3.0],
      [0, 1.2, 3.3],
      [6.0, 1.2, 3.0],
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
      [-5.2, 1.2, 0],
      [5.2, 1.2, 0],
      [-2.6, 1.2, -4.5],
      [2.6, 1.2, -4.5],
      [-2.6, 1.2, 4.5],
      [2.6, 1.2, 4.5],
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
      [-5.6, 1.4, -2.0],
      [0, 1.4, -4.6],
      [4.4, 1.4, -2.0],
      [-5.6, 1.4, 2.0],
      [0, 1.4, 4.6],
      [4.4, 1.4, 2.0],
    ],
  },
  train: {
    id: 'train',
    name: 'Tàu Hỏa Tốc Hành',
    description: 'Đấu trên 3 toa tàu lao vun vút qua hẻm núi — coi chừng cổng hầm phía trước!',
    hazardLabel: 'Rung lắc & cổng hầm quét nóc',
    friction: 0.58,
    killY: -5.5,
    roundDuration: 90,
    spawnPoints: [
      [-7.0, 1.2, -1.8],
      [-2.2, 1.2, -2.0],
      [2.2, 1.2, -2.0],
      [-7.0, 1.2, 1.8],
      [2.2, 1.2, 2.0],
      [10.6, 1.2, 0],
    ],
  },
  volcano: {
    id: 'volcano',
    name: 'Đấu Trường Dung Nham',
    description: 'Ngôi đền cổ giữa miệng núi lửa với các mạch dung nham phun trào dữ dội!',
    hazardLabel: 'Dung nham dâng & mạch phun lửa',
    friction: 0.62,
    killY: -6.0,
    roundDuration: 90,
    spawnPoints: [
      [-5.4, 1.2, -2.4],
      [5.4, 1.2, -2.4],
      [0, 1.2, -5.8],
      [-5.4, 1.2, 2.4],
      [5.4, 1.2, 2.4],
      [0, 1.2, 5.8],
    ],
  },
  stadium: {
    id: 'stadium',
    name: 'Sân Cỏ Siêu Cúp',
    description: 'Đấu trường bóng đá khổng lồ với cầu môn rực sáng và trái bóng siêu nảy!',
    hazardLabel: 'Cầu môn rực lửa & Bóng khổng lồ',
    friction: 0.6,
    killY: -6.0,
    roundDuration: 90,
    spawnPoints: [
      [-6.0, 1.2, 0],
      [6.0, 1.2, 0],
      [-4.2, 1.2, -3.5],
      [4.2, 1.2, -3.5],
      [-4.2, 1.2, 3.5],
      [4.2, 1.2, 3.5],
    ],
  },
  hotpot: {
    id: 'hotpot',
    name: 'Đại Tiệc Nồi Lẩu',
    description: 'Đấu trên nồi lẩu uyên ương hai ngăn cay & xương với đảo đậu phụ, ngó sen và cầu đũa!',
    hazardLabel: 'Nước lẩu sôi sùng sục & cầu đũa',
    friction: 0.56,
    killY: -2.2,
    roundDuration: 90,
    spawnPoints: [
      [-4.6, 1.2, -2.2],
      [4.6, 1.2, -2.2],
      [-4.6, 1.2, 2.2],
      [4.6, 1.2, 2.2],
      [0, 1.2, -3.2],
      [0, 1.2, 3.2],
    ],
  },
  pirate: {
    id: 'pirate',
    name: 'Đại Chiến Hải Tặc',
    description: 'Đụng độ giữa hai chiến thuyền hải tặc với boong đuôi cao, cầu ván nối và đại bác!',
    hazardLabel: 'Sóng cuộn nghiêng tàu & đại bác',
    friction: 0.58,
    killY: -3.2,
    roundDuration: 90,
    spawnPoints: [
      [-6.0, 1.2, -2.4],
      [-6.0, 1.2, 2.4],
      [-4.6, 1.2, 0],
      [6.0, 1.2, -2.4],
      [6.0, 1.2, 2.4],
      [4.6, 1.2, 0],
    ],
  },
  blackhole: {
    id: 'blackhole',
    name: 'Phòng Thí Nghiệm Hố Đen',
    description: 'Đấu trường đĩa tròn khoa học viễn tưởng — bám trụ cột khi hố đen trung tâm hút xoáy!',
    hazardLabel: 'Lực hút hố đen định kỳ',
    friction: 0.58,
    killY: -5.5,
    roundDuration: 90,
    spawnPoints: [
      [-5.5, 1.2, 0],
      [5.5, 1.2, 0],
      [-2.75, 1.2, -4.76],
      [2.75, 1.2, -4.76],
      [-2.75, 1.2, 4.76],
      [2.75, 1.2, 4.76],
    ],
  },
  candy_factory: {
    id: 'candy_factory',
    name: 'Xưởng Kẹo Ngọt',
    description: 'Băng chuyền khổng lồ chạy ngược chiều — cùng đồng đội khiêng kẹo khổng lồ về kho!',
    hazardLabel: 'Băng chuyền đổi chiều liên tục',
    friction: 0.56,
    killY: -5.5,
    roundDuration: 90,
    spawnPoints: [
      [-6.0, 1.2, 0],
      [6.0, 1.2, 0],
      [-4.5, 1.2, -3.5],
      [4.5, 1.2, -3.5],
      [-4.5, 1.2, 3.5],
      [4.5, 1.2, 3.5],
    ],
  },
  ice_rink: {
    id: 'ice_rink',
    name: 'Sân Khúc Côn Cầu',
    description: 'Sân băng trơn láng tốc độ cao — tranh gậy & vả đĩa puck xuyên cầu môn đối thủ!',
    hazardLabel: 'Mặt băng siêu trơn & Đĩa puck tốc độ',
    friction: 0.08,
    killY: -5.5,
    roundDuration: 90,
    spawnPoints: [
      [-6.0, 1.2, 0],
      [6.0, 1.2, 0],
      [-4.2, 1.2, -3.5],
      [4.2, 1.2, -3.5],
      [-4.2, 1.2, 3.5],
      [4.2, 1.2, 3.5],
    ],
  },
};

export const WEAPON_TYPES: WeaponType[] = [
  'pan',
  'bat',
  'bomb',
  'mallet',
  'candy',
  'freeze',
  'taser',
  'plunger',
  'banana',
  'nunchucks',
  'shovel',
  'sticky_bomb',
  'leaf_blower',
];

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
  freeze: {
    type: 'freeze',
    name: 'Súng Băng',
    range: 9.5,
    damage: 10,
    knockback: 4,
    stunDuration: 0,
    uses: 3,
    cooldown: 0.75,
    fuseTime: 0,
  },
  taser: {
    type: 'taser',
    name: 'Gậy Chích Điện',
    range: 3.3,
    damage: 18,
    knockback: 6,
    stunDuration: 1.4,
    uses: 4,
    cooldown: 0.65,
    fuseTime: 0,
  },
  plunger: {
    type: 'plunger',
    name: 'Ống Hút Bồn Cầu',
    range: 10.5,
    damage: 8,
    knockback: -14,
    stunDuration: 0.4,
    uses: 4,
    cooldown: 0.6,
    fuseTime: 0,
  },
  banana: {
    type: 'banana',
    name: 'Vỏ Chuối Trượt',
    range: 0.85,
    damage: 6,
    knockback: 9,
    stunDuration: 1.6,
    uses: 3,
    cooldown: 0.45,
    fuseTime: 0,
  },
  nunchucks: {
    type: 'nunchucks',
    name: 'Côn Nhị Khúc',
    range: 2.35,
    damage: 34,
    knockback: 13.5,
    stunDuration: 1.5,
    uses: 6,
    cooldown: 0.34,
    fuseTime: 0,
  },
  shovel: {
    type: 'shovel',
    name: 'Xẻng Sắt',
    range: 2.55,
    damage: 24,
    knockback: 15.0,
    stunDuration: 1.4,
    uses: 6,
    cooldown: 0.5,
    fuseTime: 0,
  },
  sticky_bomb: {
    type: 'sticky_bomb',
    name: 'Mìn Dính',
    range: 2.0,
    damage: 38,
    knockback: 17.5,
    stunDuration: 1.1,
    uses: 1,
    cooldown: 0.4,
    fuseTime: 2.6,
  },
  leaf_blower: {
    type: 'leaf_blower',
    name: 'Súng Thổi Gió',
    range: 5.5,
    damage: 2,
    knockback: 9.0,
    stunDuration: 0.4,
    uses: 35,
    cooldown: 0.1,
    fuseTime: 0,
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

export const GAME_MODE_IDS: GameMode[] = [
  'brawl',
  'teams',
  'soccer',
  'koth',
  'party_cup',
  'candy_heist',
  'hockey',
];

export const GAME_MODES: Record<GameMode, GameModeMetadata> = {
  brawl: {
    id: 'brawl',
    name: 'Loạn Đấu',
    emoji: '👑',
    description: 'Mỗi thú một mình — sống sót cuối cùng giành vương miện!',
  },
  teams: {
    id: 'teams',
    name: 'Đấu Đội 3v3',
    emoji: '🚩',
    description: 'Chia phe Đỏ vs Xanh phối hợp hất văng đối thủ!',
  },
  soccer: {
    id: 'soccer',
    name: 'Bóng Đá Siêu Quậy',
    emoji: '⚽',
    description: 'Đấm, húc, đá bóng vào cầu môn đối phương để ghi bàn!',
  },
  koth: {
    id: 'koth',
    name: 'Chiếm Vương Đỉnh',
    emoji: '🏰',
    description: 'Giữ vòng ánh sáng trung tâm đủ 100% để chiến thắng!',
  },
  party_cup: {
    id: 'party_cup',
    name: 'Cúp Hỗn Chiến',
    emoji: '🏆',
    description: 'Đấu 3 hiệp luân phiên chế độ + hiệu ứng Hỗn Loạn bất ngờ!',
  },
  candy_heist: {
    id: 'candy_heist',
    name: 'Khiêng Kẹo Về Đội',
    emoji: '🍬',
    description: 'Tranh kẹo khổng lồ & bánh vàng trên băng chuyền về căn cứ đội!',
  },
  hockey: {
    id: 'hockey',
    name: 'Khúc Côn Cầu',
    emoji: '🏒',
    description: 'Trượt băng cực gắt, vả đĩa puck xuyên cầu môn đối phương!',
  },
};

export const SOLO_MODE_IDS: SoloMode[] = [
  'classic',
  'weapons',
  'duel',
  'teams',
  'soccer',
  'koth',
  'party_cup',
  'candy_heist',
  'hockey',
];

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
  teams: {
    id: 'teams',
    name: 'Đấu Đội',
    emoji: '🚩',
    description: 'Chia 2 đội Đỏ vs Xanh đại chiến cùng Bot AI!',
  },
  soccer: {
    id: 'soccer',
    name: 'Bóng Đá',
    emoji: '⚽',
    description: 'Tranh bóng khổng lồ trên sân cỏ Siêu Cúp!',
  },
  koth: {
    id: 'koth',
    name: 'Giữ Vòng',
    emoji: '🏰',
    description: 'Chiếm giữ vùng Vương Miện trung tâm tới 100%!',
  },
  party_cup: {
    id: 'party_cup',
    name: 'Cúp Hỗn Chiến',
    emoji: '🏆',
    description: 'Xoay vòng chế độ mỗi hiệp kèm biến cố Hỗn Loạn!',
  },
  candy_heist: {
    id: 'candy_heist',
    name: 'Khiêng Kẹo Về Đội',
    emoji: '🍬',
    description: 'Hợp sức khiêng kẹo dẻo & bánh vàng về sạp đội mình!',
  },
  hockey: {
    id: 'hockey',
    name: 'Khúc Côn Cầu',
    emoji: '🏒',
    description: 'Đẩy đĩa puck siêu trượt trên sân băng đối kháng!',
  },
};

export const SPECTATOR_ITEMS: SpectatorItemMetadata[] = [
  { id: 'tomato', emoji: '🍅', name: 'Cà Chua' },
  { id: 'fish', emoji: '🐟', name: 'Cá Trơn' },
  { id: 'banana', emoji: '🍌', name: 'Vỏ Chuối' },
  { id: 'mini_bomb', emoji: '💣', name: 'Bom Tí Hon' },
];

export const CALLOUT_BUBBLES: Record<EmoteType, CalloutBubble> = {
  wave: { emoji: '👋', text: '👋 Chào nha!' },
  dance: { emoji: '😂', text: '😂 Quá đã!' },
  angry: { emoji: '💢', text: '💢 Né ra!' },
  help: { emoji: '🆘', text: '🆘 Cứu tui!' },
};

export const CHAOS_MUTATOR_IDS: ChaosMutatorId[] = [
  'low_gravity',
  'giant',
  'turbo',
  'banana_rain',
  'bomb_rain',
];

export const CHAOS_MUTATORS: Record<ChaosMutatorId, ChaosMutatorMetadata> = {
  low_gravity: {
    id: 'low_gravity',
    name: 'Không Trọng Lực',
    icon: '🌙',
    description: 'Nhảy cao tít mù, lơ lửng như trên Mặt Trăng!',
    duration: 12,
  },
  giant: {
    id: 'giant',
    name: 'Thú Khổng Lồ',
    icon: '🦖',
    description: 'Tất cả to gấp rưỡi — một đấm bay nửa sàn!',
    duration: 12,
  },
  turbo: {
    id: 'turbo',
    name: 'Siêu Tốc Độ',
    icon: '⚡',
    description: 'Chạy nhanh gấp bội và hồi thể lực cực tốc!',
    duration: 12,
  },
  banana_rain: {
    id: 'banana_rain',
    name: 'Mưa Vỏ Chuối',
    icon: '🍌',
    description: 'Vỏ chuối rơi rợp trời — bước nhầm là trượt ngay!',
    duration: 12,
  },
  bomb_rain: {
    id: 'bomb_rain',
    name: 'Mưa Bom Hẹn Giờ',
    icon: '💣',
    description: 'Bom nổ rơi liên tục từ trên trời xuống đấu trường!',
    duration: 12,
  },
};

export const LOBBY_STICKERS: LobbySticker[] = [
  { id: 'hi', emoji: '👋', text: 'Xin chào mọi người!' },
  { id: 'fight', emoji: '🥊', text: 'Vào chiến thôi nào!' },
  { id: 'haha', emoji: '😂', text: 'Hahaha quá đỉnh!' },
  { id: 'ready', emoji: '⚡', text: 'Sẵn sàng quẩy rồi!' },
  { id: 'soccer', emoji: '⚽', text: 'Làm kèo bóng đá không?' },
  { id: 'gg', emoji: '👑', text: 'Quá hay luôn GG!' },
];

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
