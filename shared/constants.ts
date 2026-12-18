import type {
  AccessoryId,
  AccessoryLoadout,
  AccessoryMetadata,
  AchievementDef,
  AchievementId,
  AnimalId,
  AnimalMetadata,
  BotDifficulty,
  BotDifficultyMetadata,
  BotPersonality,
  BotPersonalityMetadata,
  BossId,
  BossMetadata,
  CalloutBubble,
  ChaosMutatorId,
  ChaosMutatorMetadata,
  CustomMatchRules,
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
  TitleId,
  TitleMetadata,
  TrailId,
  TrailMetadata,
  UltimateMetadata,
  WeaponMetadata,
  WeaponType,
} from './types';

export const ANIMAL_IDS: AnimalId[] = [
  'corgi',
  'croc',
  'otter',
  'dino',
  'golden',
  'husky',
];

export const DEFAULT_ANIMAL_ID: AnimalId = 'corgi';

export function isValidAnimalId(id: unknown): id is AnimalId {
  return typeof id === 'string' && ANIMAL_IDS.includes(id as AnimalId);
}

export function normalizeAnimalId(
  id: unknown,
  fallback: AnimalId = DEFAULT_ANIMAL_ID,
): AnimalId {
  return isValidAnimalId(id) ? id : fallback;
}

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
  golden: {
    id: 'golden',
    name: 'Chó Vàng Golden',
    subtitle: 'Chú chó vàng thân thiện & siêu lì đòn',
    emoji: '🐕',
    primaryColor: '#e6b35c',
    secondaryColor: '#fff3d6',
    accentColor: '#38bdf8',
    tagline: 'Lông vàng óng ả — lao húc không ngại va chạm!',
  },
  husky: {
    id: 'husky',
    name: 'Chó Husky Ngáo',
    subtitle: 'Chiến binh tuyết với tiếng hú bão băng',
    emoji: '🐺',
    primaryColor: '#64748b',
    secondaryColor: '#f8fafc',
    accentColor: '#38bdf8',
    tagline: 'Gương mặt biểu cảm tấu hài — hú vang đóng băng cả sàn!',
  },
};

export const ACCESSORY_IDS: AccessoryId[] = [
  'none',
  'santa_hat',
  'reindeer_antlers',
  'beanie',
  'crown',
  'goggles',
  'sunglasses',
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
  santa_hat: {
    id: 'santa_hat',
    name: 'Mũ Noel',
    emoji: '🎅',
    description: 'Mũ Ông Già Noel nhung đỏ ấm áp với cục bông tuyết trắng!',
  },
  reindeer_antlers: {
    id: 'reindeer_antlers',
    name: 'Sừng Tuần Lộc',
    emoji: '🦌',
    description: 'Cặp sừng tuần lộc Giáng Sinh gắn chuông vàng leng keng!',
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

export const TRAIL_IDS: TrailId[] = ['none', 'rainbow', 'flame', 'starlight', 'snow'];

export const TRAILS: Record<TrailId, TrailMetadata> = {
  none: {
    id: 'none',
    name: 'Mặc định',
    emoji: '✨',
    colors: ['#ffffff'],
    description: 'Không hiệu ứng vệt chạy.',
  },
  rainbow: {
    id: 'rainbow',
    name: 'Cầu Vồng',
    emoji: '🌈',
    colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#9b5de5'],
    description: 'Vệt sáng 7 sắc cầu vồng rực rỡ khi tăng tốc!',
  },
  flame: {
    id: 'flame',
    name: 'Lửa Rực',
    emoji: '🔥',
    colors: ['#ff4800', '#ff8800', '#ffd000'],
    description: 'Tia lửa bùng cháy phía sau từng bước chân!',
  },
  starlight: {
    id: 'starlight',
    name: 'Ánh Sao',
    emoji: '🌟',
    colors: ['#ffe66d', '#70d6ff', '#ffffff'],
    description: 'Bụi sao lấp lánh lung linh như dải ngân hà!',
  },
  snow: {
    id: 'snow',
    name: 'Tuyết Rơi',
    emoji: '❄️',
    colors: ['#caf0f8', '#90e0ef', '#ffffff'],
    description: 'Bông tuyết băng giá bay lả tả sau lưng!',
  },
};

export const TITLE_IDS: TitleId[] = [
  'none',
  'hotpot_god',
  'blackhole_king',
  'parry_master',
  'nunchuck_clown',
  'ice_storm',
  'candy_boss',
];

export const TITLES: Record<TitleId, TitleMetadata> = {
  none: {
    id: 'none',
    name: 'Không danh hiệu',
    badge: '',
    emoji: '🏷️',
    color: '#cbd5e1',
  },
  hotpot_god: {
    id: 'hotpot_god',
    name: 'Chiến Thần Nồi Lẩu',
    badge: '[Chiến Thần Nồi Lẩu]',
    emoji: '🍲',
    color: '#ff6b4a',
  },
  blackhole_king: {
    id: 'blackhole_king',
    name: 'Ông Hoàng Hố Đen',
    badge: '[Ông Hoàng Hố Đen]',
    emoji: '🕳️',
    color: '#a855f7',
  },
  parry_master: {
    id: 'parry_master',
    name: 'Thánh Phản Đòn',
    badge: '[Thánh Phản Đòn]',
    emoji: '🛡️',
    color: '#38bdf8',
  },
  nunchuck_clown: {
    id: 'nunchuck_clown',
    name: 'Vua Tự Hủy Côn',
    badge: '[Vua Tự Hủy Côn]',
    emoji: '🤪',
    color: '#facc15',
  },
  ice_storm: {
    id: 'ice_storm',
    name: 'Cơn Lốc Băng Giá',
    badge: '[Cơn Lốc Băng Giá]',
    emoji: '❄️',
    color: '#67e8f9',
  },
  candy_boss: {
    id: 'candy_boss',
    name: 'Trùm Kẹo Ngọt',
    badge: '[Trùm Kẹo Ngọt]',
    emoji: '🍬',
    color: '#f472b6',
  },
};

export const ACHIEVEMENT_IDS: AchievementId[] = [
  'first_win',
  'ko_10',
  'no_weapon_win',
  'shovel_3',
  'blackhole_3',
  'nunchuck_3',
  'parry_5',
  'candy_5',
  'streak_3',
  'play_10',
];

export const ACHIEVEMENTS: Record<AchievementId, AchievementDef> = {
  first_win: {
    id: 'first_win',
    name: 'Chiến Thắng Đầu Tay',
    emoji: '🏆',
    description: 'Giành hạng nhất một trận đấu bất kỳ.',
    rewardCoins: 25,
  },
  ko_10: {
    id: 'ko_10',
    name: 'Tay Đấm Thép',
    emoji: '💥',
    description: 'Hạ đo ván tổng cộng 10 đối thủ.',
    rewardCoins: 40,
  },
  no_weapon_win: {
    id: 'no_weapon_win',
    name: 'Quyền Cước Thuần Túy',
    emoji: '🥊',
    description: 'Thắng một trận đấu mà không nhặt vũ khí nào.',
    rewardCoins: 50,
  },
  shovel_3: {
    id: 'shovel_3',
    name: 'Thợ Xúc Chuyên Nghiệp',
    emoji: '🪏',
    description: 'Hất văng 3 đối thủ bằng Xẻng Sắt.',
    rewardCoins: 40,
  },
  blackhole_3: {
    id: 'blackhole_3',
    name: 'Kẻ Sống Sót Hố Đen',
    emoji: '🕳️',
    description: 'Sống sót qua 3 đợt hút của Hố Đen.',
    rewardCoins: 45,
  },
  nunchuck_3: {
    id: 'nunchuck_3',
    name: 'Nghệ Sĩ Tự Bonk',
    emoji: '🤪',
    description: 'Tự vả đầu bằng Côn Nhị Khúc 3 lần.',
    rewardCoins: 45,
  },
  parry_5: {
    id: 'parry_5',
    name: 'Bậc Thầy Phản Đòn',
    emoji: '🛡️',
    description: 'Thực hiện Phản Đòn Hoàn Hảo 5 lần.',
    rewardCoins: 50,
  },
  candy_5: {
    id: 'candy_5',
    name: 'Vua Vận Chuyển Kẹo',
    emoji: '🍬',
    description: 'Ghi 5 điểm khiêng kẹo trong Khiêng Kẹo Về Đội.',
    rewardCoins: 40,
  },
  streak_3: {
    id: 'streak_3',
    name: 'Chuỗi Thắng Hủy Diệt',
    emoji: '🔥',
    description: 'Đạt chuỗi thắng 3 trận liên tiếp.',
    rewardCoins: 60,
  },
  play_10: {
    id: 'play_10',
    name: 'Fan Cứng Đấu Trường',
    emoji: '🎮',
    description: 'Hoàn thành tổng cộng 10 trận đấu.',
    rewardCoins: 35,
  },
};

export const DEFAULT_CUSTOM_RULES: CustomMatchRules = {
  oneHitKo: false,
  knockbackMult: 1,
  gravityPreset: 'normal',
  weaponRate: 'normal',
  enablePoisonFog: true,
  enableChaos: true,
  enableColdSwim: true,
  enableUltimates: true,
};

export const BOSS_IDS: BossId[] = ['magma_rex', 'kraken', 'mecha_void'];

export const BOSSES: Record<BossId, BossMetadata> = {
  magma_rex: {
    id: 'magma_rex',
    name: 'Magma Rex Bạo Chúa',
    emoji: '🦖',
    arenaMap: 'volcano',
    maxHp: 1200,
    description: 'Khủng long dung nham khổng lồ với cú dậm vỡ đất & cầu lửa!',
    accentColor: '#ff5722',
  },
  kraken: {
    id: 'kraken',
    name: 'Kraken Biển Sâu',
    emoji: '🐙',
    arenaMap: 'pirate',
    maxHp: 1100,
    description: 'Quái thú xúc tu đại dương quét sạch hai chiến thuyền hải tặc!',
    accentColor: '#00b4d8',
  },
  mecha_void: {
    id: 'mecha_void',
    name: 'Mecha Hư Không',
    emoji: '🤖',
    arenaMap: 'blackhole',
    maxHp: 1300,
    description: 'Cỗ máy hố đen tối thượng bắn tia laser quét toàn sàn đấu!',
    accentColor: '#a855f7',
  },
};

export const ULTIMATES: Record<AnimalId, UltimateMetadata> = {
  corgi: {
    id: 'corgi',
    name: 'Cú Húc Hoàng Gia',
    emoji: '🐶',
    description: 'Lao ủi siêu tốc hất tung mọi đối thủ trên đường!',
    color: '#f59e0b',
    duration: 4.5,
  },
  croc: {
    id: 'croc',
    name: 'Vòng Xoáy Tử Thần',
    emoji: '🐊',
    description: 'Quay cuồng càn quét miễn khống chế cực gắt!',
    color: '#22c55e',
    duration: 4.5,
  },
  otter: {
    id: 'otter',
    name: 'Đại Thủy Triều',
    emoji: '🦦',
    description: 'Tạo vòng xoáy nước đẩy lùi & đánh rớt vũ khí đối thủ!',
    color: '#0ea5e9',
    duration: 4.5,
  },
  dino: {
    id: 'dino',
    name: 'Gầm Vang Kỷ Jura',
    emoji: '🦖',
    description: 'Gầm rung chuyển mặt đất làm choáng kẻ địch xung quanh!',
    color: '#34d399',
    duration: 4.0,
  },
  golden: {
    id: 'golden',
    name: 'Cú Húc Hoàng Kim',
    emoji: '🌟',
    description: 'Bọc hào quang hoàng kim lao húc càn quét sàn đấu!',
    color: '#ffd23f',
    duration: 2.4,
  },
  husky: {
    id: 'husky',
    name: 'Hú Bão Tuyết',
    emoji: '❄️',
    description: 'Hú vang gọi cơn bão tuyết đẩy văng & đóng băng đối thủ!',
    color: '#38bdf8',
    duration: 2.2,
  },
};

export const DEFAULT_LOADOUT: AccessoryLoadout = {
  head: 'none',
  eyes: 'none',
  back: 'none',
};

function isHeadAccessory(val: unknown): val is AccessoryLoadout['head'] {
  return (
    val === 'none' ||
    val === 'beanie' ||
    val === 'crown' ||
    val === 'santa_hat' ||
    val === 'reindeer_antlers'
  );
}

export function normalizeLoadout(
  loadout?: Partial<AccessoryLoadout> | null,
  fallbackAcc?: AccessoryId,
): AccessoryLoadout {
  const base: AccessoryLoadout = { ...DEFAULT_LOADOUT };
  if (fallbackAcc && fallbackAcc !== 'none' && isHeadAccessory(fallbackAcc)) {
    base.head = fallbackAcc;
  } else if (fallbackAcc === 'goggles' || fallbackAcc === 'sunglasses') {
    base.eyes = fallbackAcc;
  } else if (fallbackAcc === 'scarf' || fallbackAcc === 'cape' || fallbackAcc === 'angel_wings') {
    base.back = fallbackAcc;
  }

  if (!loadout) return base;
  return {
    head: isHeadAccessory(loadout.head) ? loadout.head : base.head,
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
  'gauntlet',
  'sky_tower',
  'north_pole',
  'studio',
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
      [-5.0, 1.2, -2.9],
      [5.0, 1.2, -2.9],
      [-5.0, 1.2, 2.9],
      [5.0, 1.2, 2.9],
      [-9.2, 1.2, -2.4],
      [9.2, 1.2, -2.4],
      [-9.2, 1.2, 2.4],
      [9.2, 1.2, 2.4],
      [-11.8, 1.2, 0],
      [11.8, 1.2, 0],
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
      [-3.2, 1.2, -2.4],
      [3.2, 1.2, -2.4],
      [-3.2, 1.2, 2.4],
      [3.2, 1.2, 2.4],
      [-9.8, 1.2, 0],
      [9.8, 1.2, 0],
      [-4.9, 1.2, -8.49],
      [4.9, 1.2, -8.49],
      [-4.9, 1.2, 8.49],
      [4.9, 1.2, 8.49],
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
      [-4.2, 1.4, 0],
      [4.2, 1.4, 0],
      [-1.6, 1.4, -8.6],
      [1.6, 1.4, -8.6],
      [0, 1.4, -5.0],
      [-1.6, 1.4, 8.6],
      [1.6, 1.4, 8.6],
      [0, 1.4, 5.0],
      [-8.6, 1.6, -2.6],
      [-8.6, 1.6, 2.6],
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
      [-6.4, 1.2, -1.8],
      [-6.4, 1.2, 1.8],
      [-7.4, 1.2, 0],
      [-2.8, 1.2, -1.9],
      [2.8, 1.2, -1.9],
      [-2.8, 1.2, 1.9],
      [2.8, 1.2, 1.9],
      [10.2, 1.2, -1.6],
      [10.2, 1.2, 1.6],
      [11.8, 1.2, 0],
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
      [-8.49, 1.2, -8.49],
      [8.49, 1.2, -8.49],
      [-8.49, 1.2, 8.49],
      [8.49, 1.2, 8.49],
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
      [-3.2, 1.2, 0],
      [3.2, 1.2, 0],
      [-5.2, 1.2, -4.0],
      [5.2, 1.2, -4.0],
      [-5.2, 1.2, 4.0],
      [5.2, 1.2, 4.0],
      [-8.8, 1.2, -2.6],
      [8.8, 1.2, -2.6],
      [-8.8, 1.2, 2.6],
      [8.8, 1.2, 2.6],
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
      [-6.7, 1.2, -4.4],
      [6.7, 1.2, 4.4],
      [-4.4, 1.2, -2.7],
      [4.4, 1.2, 2.7],
      [-5.6, 1.2, 3.6],
      [5.6, 1.2, -3.6],
      [0, 1.2, -3.6],
      [0, 1.2, 3.6],
      [-12.0, 1.2, -1.0],
      [12.0, 1.2, 1.0],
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
      [-5.4, 1.2, -1.6],
      [5.4, 1.2, -1.6],
      [-8.4, 1.2, -1.6],
      [8.4, 1.2, -1.6],
      [-5.6, 1.2, 2.2],
      [5.6, 1.2, 2.2],
      [-8.8, 1.2, 2.2],
      [8.8, 1.2, 2.2],
      [-5.2, 1.2, 5.6],
      [5.2, 1.2, 5.6],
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
      [-4.5, 1.2, 0],
      [4.5, 1.2, 0],
      [0, 1.2, -4.5],
      [0, 1.2, 4.5],
      [-8.4, 1.2, -2.4],
      [8.4, 1.2, -2.4],
      [-8.4, 1.2, 2.4],
      [8.4, 1.2, 2.4],
      [0, 1.2, -8.4],
      [0, 1.2, 8.4],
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
      [-4.2, 1.2, -4.2],
      [4.2, 1.2, -4.2],
      [-4.2, 1.2, 4.2],
      [4.2, 1.2, 4.2],
      [-8.4, 1.2, -4.2],
      [8.4, 1.2, -4.2],
      [-8.4, 1.2, 4.2],
      [8.4, 1.2, 4.2],
      [-6.4, 1.2, 0],
      [6.4, 1.2, 0],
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
      [-3.4, 1.2, 0],
      [3.4, 1.2, 0],
      [-5.4, 1.2, -4.2],
      [5.4, 1.2, -4.2],
      [-5.4, 1.2, 4.2],
      [5.4, 1.2, 4.2],
      [-9.2, 1.2, -3.0],
      [9.2, 1.2, -3.0],
      [-9.2, 1.2, 3.0],
      [9.2, 1.2, 3.0],
    ],
  },
  gauntlet: {
    id: 'gauntlet',
    name: 'Đường Đua Bão Tố',
    description: 'Chinh phục búa xoay, thanh quét & băng chuyền để cán đích đầu tiên!',
    hazardLabel: 'Thanh quét, búa xoay & băng chuyền',
    friction: 0.56,
    killY: -6.5,
    roundDuration: 105,
    spawnPoints: [
      [-3.4, 1.2, 30.5],
      [0, 1.2, 30.5],
      [3.4, 1.2, 30.5],
      [-1.7, 1.2, 32.0],
      [1.7, 1.2, 32.0],
      [-3.4, 1.2, 33.5],
      [0, 1.2, 33.5],
      [3.4, 1.2, 33.5],
      [-1.7, 1.2, 35.0],
      [1.7, 1.2, 35.0],
    ],
  },
  sky_tower: {
    id: 'sky_tower',
    name: 'Tháp Sụp Đổ 3 Tầng',
    description: '3 tầng sàn kính & gạch vỡ nát dưới chân — rơi xuống tầng cuối để sống sót!',
    hazardLabel: 'Sàn kính vỡ & gạch sụp 3 tầng',
    friction: 0.58,
    killY: -5.5,
    roundDuration: 105,
    spawnPoints: [
      [-4.2, 9.6, -4.2],
      [4.2, 9.6, -4.2],
      [-4.2, 9.6, 4.2],
      [4.2, 9.6, 4.2],
      [0, 9.6, -4.2],
      [0, 9.6, 4.2],
      [-4.2, 9.6, 0],
      [4.2, 9.6, 0],
      [-0.9, 9.6, -0.9],
      [0.9, 9.6, 0.9],
    ],
  },
  north_pole: {
    id: 'north_pole',
    name: 'Làng Bắc Cực & Xưởng Quà',
    description:
      'Đấu trường Giáng Sinh với Lò Sưởi giữ ấm chống bão tuyết, băng chuyền hộp quà và Xe Tuần Lộc thả quà từ trời!',
    hazardLabel: 'Bão tuyết lạnh cóng, băng chuyền quà & Xe Tuần Lộc',
    friction: 0.24,
    killY: -6.0,
    roundDuration: 95,
    spawnPoints: [
      [-2.6, 1.2, -4.2],
      [2.6, 1.2, -4.2],
      [-5.6, 1.2, -2.6],
      [5.6, 1.2, -2.6],
      [-4.0, 1.2, 0],
      [4.0, 1.2, 0],
      [-5.6, 1.2, 2.6],
      [5.6, 1.2, 2.6],
      [-2.6, 1.2, 4.2],
      [2.6, 1.2, 4.2],
    ],
  },
  studio: {
    id: 'studio',
    name: 'Phim Trường Studio',
    description:
      'Đấu trường phim trường ánh đèn sân khấu với các bục khối cao thấp & đèn flash trung tâm!',
    hazardLabel: 'Đèn sân khấu bùng nổ đẩy lùi vùng trung tâm',
    friction: 0.6,
    killY: -5.5,
    roundDuration: 90,
    spawnPoints: [
      [-3.4, 1.2, -1.6],
      [3.4, 1.2, -1.6],
      [-3.4, 1.2, 2.2],
      [3.4, 1.2, 2.2],
      [-6.8, 1.9, -3.8],
      [6.8, 1.9, -3.8],
      [-1.8, 2.3, -5.6],
      [-5.4, 1.6, 4.2],
      [5.4, 1.6, 4.2],
      [0, 1.2, 4.6],
    ],
  },
  plaza: {
    id: 'plaza',
    name: 'Quảng Trường Tiệc 3D',
    description: 'Công viên tương tác tự do — dạo chơi, quay Gacha & bước lên bục chọn bản đồ!',
    hazardLabel: 'Bục chọn bản đồ & Máy Gacha',
    friction: 0.6,
    killY: -5.0,
    roundDuration: 999,
    spawnPoints: [
      [-3.2, 1.2, -1.4],
      [3.2, 1.2, -1.4],
      [-3.2, 1.2, 1.8],
      [3.2, 1.2, 1.8],
      [-7.8, 1.2, -0.6],
      [7.8, 1.2, -0.6],
      [-4.8, 1.2, 5.2],
      [4.8, 1.2, 5.2],
      [-8.6, 1.2, 5.6],
      [8.6, 1.2, 5.6],
    ],
  },
  custom: {
    id: 'custom',
    name: 'Đấu Trường Tự Tạo',
    description: 'Bản đồ tùy biến do chính bạn tự ghép khối đảo, cầu, bệ nhảy & đại bác!',
    hazardLabel: 'Bản đồ tự thiết kế',
    friction: 0.58,
    killY: -6.0,
    roundDuration: 90,
    spawnPoints: [
      [-4.5, 1.2, -3.5],
      [4.5, 1.2, -3.5],
      [0, 1.2, -4.0],
      [-4.8, 1.2, 0],
      [-1.6, 1.2, 0],
      [1.6, 1.2, 0],
      [4.8, 1.2, 0],
      [-4.5, 1.2, 3.5],
      [0, 1.2, 4.0],
      [4.5, 1.2, 3.5],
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

export const BOT_DIFFICULTY_IDS: BotDifficulty[] = ['easy', 'medium', 'hard', 'insane'];

export const BOT_DIFFICULTIES: Record<BotDifficulty, BotDifficultyMetadata> = {
  easy: {
    id: 'easy',
    name: 'Dễ',
    emoji: '🌱',
    tagline: 'Bot hiền, đánh chậm & hay hụt — cực chill dễ thắng!',
  },
  medium: {
    id: 'medium',
    name: 'Vừa',
    emoji: '⚖️',
    tagline: 'Cân bằng, nhịp đấu vui nhộn vừa tay — mặc định!',
  },
  hard: {
    id: 'hard',
    name: 'Khó',
    emoji: '🔥',
    tagline: 'Bot thông minh, biết né & tranh vũ khí hấp dẫn!',
  },
  insane: {
    id: 'insane',
    name: 'Siêu Khó',
    emoji: '💀',
    tagline: 'Phản xạ cực nhanh, combo dồn dập — cho cao thủ!',
  },
};

export function normalizeBotDifficulty(diff: unknown): BotDifficulty {
  if (diff === 'easy' || diff === 'medium' || diff === 'hard' || diff === 'insane') {
    return diff;
  }
  if (diff === 'chill') return 'easy';
  if (diff === 'normal') return 'medium';
  if (diff === 'chaos') return 'insane';
  return 'medium';
}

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
  'dojo',
  'boss_raid',
  'obstacle_race',
  'plaza',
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
    name: 'Đấu Đội',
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
  dojo: {
    id: 'dojo',
    name: 'Phòng Tập Chiêu',
    emoji: '🥋',
    description: 'Thử mọi vũ khí, luyện Phản Đòn & Tụ Lực với bù nhìn tự hồi sinh!',
  },
  boss_raid: {
    id: 'boss_raid',
    name: 'Đánh Trùm Co-op',
    emoji: '🦖',
    description: 'Hợp lực cả đội hạ gục Siêu Trùm khổng lồ với 3 giai đoạn!',
  },
  obstacle_race: {
    id: 'obstacle_race',
    name: 'Đua Vượt Chướng Ngại',
    emoji: '🏃',
    description: 'Chạy nước rút qua búa xoay, thanh quét & băng chuyền tới đích!',
  },
  plaza: {
    id: 'plaza',
    name: 'Quảng Trường 3D',
    emoji: '🎡',
    description: 'Sảnh tự do đi dạo, quay Gacha & bước lên bục chọn đấu trường!',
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
  'dojo',
  'boss_raid',
  'obstacle_race',
  'plaza',
];

export const SOLO_MODES: Record<SoloMode, SoloModeMetadata> = {
  classic: {
    id: 'classic',
    name: 'Loạn Đấu',
    emoji: '👑',
    description: 'Sinh tồn cổ điển tối đa 10 thú bông (1–9 Bot AI)',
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
  dojo: {
    id: 'dojo',
    name: 'Phòng Tập Chiêu',
    emoji: '🥋',
    description: 'Tập luyện tự do cùng bù nhìn & triệu hồi mọi vũ khí!',
  },
  boss_raid: {
    id: 'boss_raid',
    name: 'Đánh Trùm Co-op',
    emoji: '🦖',
    description: 'Cùng đồng đội Bot đánh bại Siêu Trùm 3 giai đoạn!',
  },
  obstacle_race: {
    id: 'obstacle_race',
    name: 'Đua Vượt Chướng Ngại',
    emoji: '🏃',
    description: 'Vượt qua Đường Đua Bão Tố chạm vạch đích sớm nhất!',
  },
  plaza: {
    id: 'plaza',
    name: 'Quảng Trường 3D',
    emoji: '🎡',
    description: 'Dạo chơi Quảng Trường 3D, thử máy Gacha & chọn bản đồ!',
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
  'Bánh Gừng',
  'Ca Cao Nóng',
];

export const PLAYER_COLORS: string[] = [
  '#ff595e',
  '#ffca3a',
  '#8ac926',
  '#1982c4',
  '#9b5de5',
  '#ff7b00',
  '#06d6a0',
  '#ff4d94',
  '#38bdf8',
  '#f1f5f9',
];

export const PHYSICS = {
  FIXED_DT: 1 / 60,
  GRAVITY: -21.5,
  FIGHTER_RADIUS: 0.55,
  FIGHTER_MASS: 1.5,
  MAX_SPEED: 24,
  MOVE_ACCEL: 27,
  SPRINT_MULTIPLIER: 1.28,
  JUMP_VELOCITY: 9.4,
  COYOTE_TIME: 0.14,
  MAX_HP: 100,
  MAX_STAMINA: 100,
  KO_DURATION: 3.8,
  ROUND_END_DURATION: 3.8,
  DEFAULT_TARGET_SCORE: 3,
  MAX_FIGHTERS: 10,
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
