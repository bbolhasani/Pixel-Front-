export type GamePhase = 'title' | 'heroSelect' | 'playing' | 'paused' | 'victory' | 'defeat';

export type MapId = 'islands' | 'river' | 'continent' | 'desert' | 'arctic' | 'volcanic';

export type BiomeId = 'meadow' | 'highland' | 'wetland' | 'arid' | 'tundra' | 'volcanic';

export type MapLandmark = 'lighthouse' | 'ruin' | 'oilfield' | 'pass';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type HeroId = 'iron' | 'economist' | 'admiral' | 'striker';

export type TechId = 'armor' | 'artillery' | 'supersonic';

export interface TechDef {
  id: TechId;
  name: string;
  desc: string;
  cost: number;
  accentHex: string;
}

export const TECHS: Record<TechId, TechDef> = {
  armor: {
    id: 'armor',
    name: 'زره پیشرفته',
    desc: '+۲۵٪ دفاع مرز و استحکام پادگان‌ها',
    cost: 140,
    accentHex: '#38bdf8',
  },
  artillery: {
    id: 'artillery',
    name: 'توپخانه دوربرد',
    desc: '+۲۵٪ قدرت تهاجمی و سرعت پیشروی',
    cost: 155,
    accentHex: '#feae34',
  },
  supersonic: {
    id: 'supersonic',
    name: 'بمب‌افکن ابرصوت',
    desc: 'جت‌های سریع‌تر و +۱ شعاع انفجار بمب',
    cost: 185,
    accentHex: '#e43b44',
  },
};

export const TECH_LIST: TechDef[] = [TECHS.armor, TECHS.artillery, TECHS.supersonic];

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  abilityName: string;
  abilityDesc: string;
  abilityCooldown: number;
  passiveText: string;
  accentHex: string;
  spriteIcon: 'tank' | 'city' | 'warship' | 'jet';
  attackMult: number;      // attacker capture cost divisor (>1 stronger attack)
  defenseMult: number;     // defender resistance multiplier
  growthMult: number;      // troop regeneration multiplier
  goldMult: number;        // gold/sec multiplier
  navalSpeedMult: number;  // ship movement multiplier
  missileCostMult: number; // missile gold cost multiplier
}

export const HEROES: Record<HeroId, HeroDef> = {
  iron: {
    id: 'iron',
    name: 'سردار آهنین',
    title: 'فرمانده زرهی',
    abilityName: 'یورش زرهی',
    abilityDesc: 'حمله فوری و قوی به نزدیک‌ترین دشمن با موج تانک',
    abilityCooldown: 28,
    passiveText: '+۲۰٪ قدرت حمله · +۱۰٪ دفاع',
    accentHex: '#00a8f0',
    spriteIcon: 'tank',
    attackMult: 1.2,
    defenseMult: 1.1,
    growthMult: 1.0,
    goldMult: 1.0,
    navalSpeedMult: 1.0,
    missileCostMult: 1.0,
  },
  economist: {
    id: 'economist',
    name: 'بانوی سازندگی',
    title: 'وزیر اقتصاد',
    abilityName: 'بسیج عمومی',
    abilityDesc: 'دریافت فوری ۹۰ نیرو و ۳۰ طلای اضطراری',
    abilityCooldown: 30,
    passiveText: '+۲۵٪ رشد نیرو · +۳۰٪ درآمد طلا',
    accentHex: '#63c74d',
    spriteIcon: 'city',
    attackMult: 1.0,
    defenseMult: 1.0,
    growthMult: 1.25,
    goldMult: 1.3,
    navalSpeedMult: 1.0,
    missileCostMult: 1.0,
  },
  admiral: {
    id: 'admiral',
    name: 'دریادار موج',
    title: 'فرمانده ناوگان',
    abilityName: 'توفان دریایی',
    abilityDesc: 'اعزام ناو جنگی و بمباران مواضع ساحلی دشمن',
    abilityCooldown: 32,
    passiveText: '+۴۵٪ سرعت کشتی · +۲۵٪ دفاع مرز',
    accentHex: '#38bdf8',
    spriteIcon: 'warship',
    attackMult: 1.05,
    defenseMult: 1.25,
    growthMult: 1.0,
    goldMult: 1.1,
    navalSpeedMult: 1.45,
    missileCostMult: 1.0,
  },
  striker: {
    id: 'striker',
    name: 'شاهین آسمان',
    title: 'استراتژیست موشکی',
    abilityName: 'حمله هوایی',
    abilityDesc: 'بمباران دقیق مرکز دشمن با جت بدون مصرف طلا',
    abilityCooldown: 40,
    passiveText: 'موشک ۳۰٪ ارزان‌تر · +۱۲٪ قدرت حمله',
    accentHex: '#feae34',
    spriteIcon: 'jet',
    attackMult: 1.12,
    defenseMult: 1.0,
    growthMult: 1.05,
    goldMult: 1.0,
    navalSpeedMult: 1.0,
    missileCostMult: 0.7,
  },
};

export const HERO_LIST: HeroDef[] = [HEROES.iron, HEROES.economist, HEROES.admiral, HEROES.striker];

export type FactionId = 0 | 1 | 2 | 3 | 4;
// 0 = neutral (gray), 1 = player (blue), 2 = green bot, 3 = red bot, 4 = orange bot

export type TerrainType = 'water' | 'grass' | 'forest' | 'mountain';

export type BuildingType =
  | 'hq'
  | 'city'
  | 'factory'
  | 'barracks'
  | 'airport'
  | 'defense'
  | 'port'
  | 'silo';

export type ToolMode = 'attack' | 'deploy' | 'garrison' | 'wall' | 'city' | 'factory' | 'barracks' | 'airport' | 'defense' | 'port' | 'silo' | 'missile' | 'ally' | 'ping';

export type DeployMode = 'tank' | 'ship' | 'air';

export type DefenseType = 'flak' | 'sam' | 'artillery' | 'radar';

export interface DefenseDef {
  id: DefenseType;
  name: string;
  shortDesc: string;
  cost: number;
  accentHex: string;
  aaRadius: number;        // 0 = no AA interception
  aaChance: number;        // base interception chance per tick
  artilleryRadius: number; // 0 = no ground shelling
  artilleryDamage: number; // base ground damage per tick
  radarRadius: number;     // >0 boosts nearby friendly defenses & exposes stealth
  wallDamage: number;      // siege damage to nearby enemy walls per shell
}

export const DEFENSES: Record<DefenseType, DefenseDef> = {
  flak: {
    id: 'flak',
    name: 'ضدهوایی',
    shortDesc: 'آتش سریع · رهگیری هوایی + توپخانه نزدیک',
    cost: 65,
    accentHex: '#feae34',
    aaRadius: 8.5,
    aaChance: 0.48,
    artilleryRadius: 5.5,
    artilleryDamage: 13,
    radarRadius: 0,
    wallDamage: 0,
  },
  sam: {
    id: 'sam',
    name: 'موشک‌انداز سام',
    shortDesc: 'برد بلند هوایی · شکار قطعی جنگنده و بمب',
    cost: 110,
    accentHex: '#38bdf8',
    aaRadius: 13.0,
    aaChance: 0.72,
    artilleryRadius: 0,
    artilleryDamage: 0,
    radarRadius: 0,
    wallDamage: 0,
  },
  artillery: {
    id: 'artillery',
    name: 'هویتزر سنگین',
    shortDesc: 'برد بلند زمینی · کوبیدن موج، تانک و دیوار',
    cost: 95,
    accentHex: '#f97316',
    aaRadius: 0,
    aaChance: 0,
    artilleryRadius: 8.5,
    artilleryDamage: 26,
    radarRadius: 0,
    wallDamage: 14,
  },
  radar: {
    id: 'radar',
    name: 'ایستگاه رادار',
    shortDesc: 'تقویت همه پدافندهای اطراف + کشف پنهان‌کار',
    cost: 80,
    accentHex: '#63c74d',
    aaRadius: 0,
    aaChance: 0,
    artilleryRadius: 0,
    artilleryDamage: 0,
    radarRadius: 11.5,
    wallDamage: 0,
  },
};

export const DEFENSE_LIST: DefenseDef[] = [
  DEFENSES.flak,
  DEFENSES.sam,
  DEFENSES.artillery,
  DEFENSES.radar,
];

export type AircraftType = 'transport' | 'fighter' | 'gunship' | 'stealth';

export interface AircraftDef {
  id: AircraftType;
  name: string;
  shortDesc: string;
  cost: number;
  speed: number;
  accentHex: string;
  usesTroops: boolean;
  loiterSec: number; // >0 circles target area performing air missions
  evasion: number;   // 0..1 chance to evade AA hit (reduced by radar)
}

export const AIRCRAFT_TYPES: Record<AircraftType, AircraftDef> = {
  transport: {
    id: 'transport',
    name: 'ترابری',
    shortDesc: 'فرود چترباز در هر نقطه از خشکی',
    cost: 45,
    speed: 14.5,
    accentHex: '#feae34',
    usesTroops: true,
    loiterSec: 0,
    evasion: 0,
  },
  fighter: {
    id: 'fighter',
    name: 'جنگنده',
    shortDesc: 'رهگیری بمب‌افکن و هواپیماهای دشمن (بدون نیرو)',
    cost: 55,
    speed: 24.0,
    accentHex: '#38bdf8',
    usesTroops: false,
    loiterSec: 11,
    evasion: 0.22,
  },
  gunship: {
    id: 'gunship',
    name: 'بالگرد تهاجمی',
    shortDesc: 'پشتیبانی سنگین · مسلسل + موشک ضدساختمان و دیوار',
    cost: 70,
    speed: 10.5,
    accentHex: '#f97316',
    usesTroops: false,
    loiterSec: 18,
    evasion: 0.05,
  },
  stealth: {
    id: 'stealth',
    name: 'پنهان‌کار',
    shortDesc: 'عبور از رادار و پدافند · چترباز + بمب دقیق',
    cost: 85,
    speed: 19.5,
    accentHex: '#a78bfa',
    usesTroops: true,
    loiterSec: 0,
    evasion: 0.48,
  },
};

export const AIRCRAFT_LIST: AircraftDef[] = [
  AIRCRAFT_TYPES.transport,
  AIRCRAFT_TYPES.fighter,
  AIRCRAFT_TYPES.gunship,
  AIRCRAFT_TYPES.stealth,
];

export interface DeployModeDef {
  id: DeployMode;
  name: string;
  shortDesc: string;
  cost: number;
  accentHex: string;
  speed: number;
}

export const DEPLOY_MODES: Record<DeployMode, DeployModeDef> = {
  tank: {
    id: 'tank',
    name: 'تانک',
    shortDesc: 'اعزام زمینی به هر خشکی متصل',
    cost: 0,
    accentHex: '#63c74d',
    speed: 6.4,
  },
  ship: {
    id: 'ship',
    name: 'کشتی',
    shortDesc: 'اعزام دریایی (با اسکله رایگان)',
    cost: 20,
    accentHex: '#38bdf8',
    speed: 5.0,
  },
  air: {
    id: 'air',
    name: 'هواپیما',
    shortDesc: 'انتخاب بین ترابری، جنگنده، بالگرد و پنهان‌کار',
    cost: 45,
    accentHex: '#feae34',
    speed: 14.5,
  },
};

export const DEPLOY_LIST: DeployModeDef[] = [
  DEPLOY_MODES.tank,
  DEPLOY_MODES.ship,
  DEPLOY_MODES.air,
];

export type WeatherKind = 'clear' | 'rain' | 'fog' | 'dusk';

export interface WeatherDef {
  id: WeatherKind;
  name: string;
  desc: string;
  flakMult: number; // multiplier on AA flak interception chance
  accentHex: string;
}

export const WEATHERS: Record<WeatherKind, WeatherDef> = {
  clear: {
    id: 'clear',
    name: 'آفتابی',
    desc: 'دید کامل و آسمان صاف',
    flakMult: 1.0,
    accentHex: '#fde047',
  },
  rain: {
    id: 'rain',
    name: 'بارانی',
    desc: 'بارش شدید · دید متوسط',
    flakMult: 0.85,
    accentHex: '#38bdf8',
  },
  fog: {
    id: 'fog',
    name: 'مه‌آلود',
    desc: 'مه غلیظ · ضعف پدافند هوایی',
    flakMult: 0.55,
    accentHex: '#cbd5e1',
  },
  dusk: {
    id: 'dusk',
    name: 'شب‌هنگام',
    desc: 'نورپردازی پایگاه‌ها و حملات شبانه',
    flakMult: 0.9,
    accentHex: '#a78bfa',
  },
};

export const WEATHER_LIST: WeatherKind[] = ['clear', 'rain', 'fog', 'dusk'];

export type WorldEventKind = 'goldRush' | 'globalSurge' | 'supplyStorm' | 'radarJam';

export interface ActiveWorldEvent {
  kind: WorldEventKind;
  name: string;
  desc: string;
  color: string;
  remaining: number;
  duration: number;
}

export const WORLD_EVENTS: Record<WorldEventKind, { name: string; desc: string; color: string; duration: number }> = {
  goldRush: {
    name: 'طلای مضاعف',
    desc: '+۵۰٪ درآمد طلا برای همه کشورها',
    color: '#feae34',
    duration: 18,
  },
  globalSurge: {
    name: 'بسیج جهانی',
    desc: '+۳۵٪ سرعت رشد نیروها',
    color: '#63c74d',
    duration: 16,
  },
  supplyStorm: {
    name: 'باران محموله',
    desc: 'فرود همزمان ۲ محموله امدادی',
    color: '#38bdf8',
    duration: 6,
  },
  radarJam: {
    name: 'اختلال رادار',
    desc: 'قدرت پدافند هوایی نصف شد',
    color: '#e43b44',
    duration: 14,
  },
};

export interface MapPing {
  id: number;
  x: number;
  y: number;
  owner: FactionId;
  label: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface ChatMessage {
  id: string;
  senderName: string;
  owner: FactionId;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface RoomPlayerInfo {
  id: string;
  name: string;
  slot: FactionId;
  heroId: HeroId;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
}

export interface RoomLobbyState {
  code: string;
  mapId: MapId;
  difficulty: Difficulty;
  phase: 'lobby' | 'playing' | 'ended';
  players: RoomPlayerInfo[];
  seed: number;
  hostId: string;
  myId: string;
  mySlot: FactionId;
}

export type ClientAction =
  | { type: 'attack'; tx: number; ty: number; ratio: number }
  | { type: 'deploy'; tx: number; ty: number; ratio: number; mode: DeployMode; aircraftType?: AircraftType }
  | { type: 'garrison'; tx: number; ty: number; ratio: number }
  | { type: 'recallGarrison'; tx: number; ty: number }
  | { type: 'build'; tx: number; ty: number; building: BuildingType; defenseType?: DefenseType }
  | { type: 'wall'; tx: number; ty: number }
  | { type: 'removeWall'; tx: number; ty: number }
  | { type: 'missile'; tx: number; ty: number; count: number; bombType: BombType }
  | { type: 'ability' }
  | { type: 'tech'; techId: TechId }
  | { type: 'ally'; targetId: FactionId }
  | { type: 'ping'; tx: number; ty: number; label?: string }
  | { type: 'chat'; text: string };

export interface CompactTileDelta {
  idx: number;
  owner: FactionId;
  building: BuildingType | null;
  defenseType?: DefenseType;
  garrison: number;
  fire: number;
  emp: number;
  crater: number;
  wall?: number;
}

export interface GameSyncPayload {
  seq: number;
  elapsed: number;
  phase: 'playing' | 'ended';
  winnerSlot: FactionId | null;
  weather: WeatherKind;
  activeEvent: ActiveWorldEvent | null;
  factions: Record<FactionId, FactionState>;
  factionHeroes: Record<FactionId, HeroId>;
  factionNames: Record<FactionId, string>;
  supplyCrates: SupplyCrate[];
  pings: MapPing[];
  fullTiles?: CompactTileDelta[];
  changedTiles?: CompactTileDelta[];
  attacks?: Array<{
    id: number;
    attacker: FactionId;
    defender: FactionId;
    troops: number;
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
  }>;
  eventBanner?: EventBanner | null;
}

export type BotArchetype = 'expansionist' | 'aggressive' | 'fortress';

export interface FactionDef {
  id: FactionId;
  name: string;
  shortName: string;
  spriteBuildingRow: number; // row in sprite sheet (0..4)
  spriteUnitRow: number;     // row in sprite sheet (5..9)
  overlayRgba: string;
  borderHex: string;
  accentHex: string;
  textHex: string;
  archetype?: BotArchetype;
  archetypeLabel?: string;
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  0: {
    id: 0,
    name: 'بی‌طرف',
    shortName: 'بی‌طرف',
    spriteBuildingRow: 0,
    spriteUnitRow: 5,
    overlayRgba: 'rgba(139, 155, 180, 0.0)',
    borderHex: '#8b9bb4',
    accentHex: '#8b9bb4',
    textHex: '#cbd5e1',
  },
  1: {
    id: 1,
    name: 'شما (آبی)',
    shortName: 'آبی',
    spriteBuildingRow: 2,
    spriteUnitRow: 7,
    overlayRgba: 'rgba(0, 154, 220, 0.34)',
    borderHex: '#00a8f0',
    accentHex: '#009adc',
    textHex: '#7dd3fc',
  },
  2: {
    id: 2,
    name: 'زمرد',
    shortName: 'زمرد',
    spriteBuildingRow: 1,
    spriteUnitRow: 6,
    overlayRgba: 'rgba(0, 196, 148, 0.56)',
    borderHex: '#00f5b0',
    accentHex: '#00d99f',
    textHex: '#6ee7b7',
    archetype: 'expansionist',
    archetypeLabel: 'گسترش‌طلب',
  },
  3: {
    id: 3,
    name: 'آتشین',
    shortName: 'آتشین',
    spriteBuildingRow: 3,
    spriteUnitRow: 8,
    overlayRgba: 'rgba(228, 59, 68, 0.36)',
    borderHex: '#e43b44',
    accentHex: '#e43b44',
    textHex: '#fca5a5',
    archetype: 'aggressive',
    archetypeLabel: 'تهاجمی',
  },
  4: {
    id: 4,
    name: 'خورشید',
    shortName: 'خورشید',
    spriteBuildingRow: 4,
    spriteUnitRow: 9,
    overlayRgba: 'rgba(247, 118, 34, 0.36)',
    borderHex: '#feae34',
    accentHex: '#f77622',
    textHex: '#fdba74',
    archetype: 'fortress',
    archetypeLabel: 'دژساز',
  },
};

export const PLAYABLE_FACTIONS: FactionId[] = [1, 2, 3, 4];
export const BOT_FACTIONS: FactionId[] = [2, 3, 4];

export interface BuildingMeta {
  type: BuildingType;
  name: string;
  effect: string;
  cost: number;
  hotkey: string;
  spriteCol: number;
  requiresCoast?: boolean;
}

export const BUILDING_CONFIG: Record<BuildingType, BuildingMeta> = {
  hq: {
    type: 'hq',
    name: 'ستاد فرماندهی',
    effect: 'قلب قلمرو و رشد نیرو',
    cost: 0,
    hotkey: '',
    spriteCol: 9,
  },
  city: {
    type: 'city',
    name: 'شهر',
    effect: '+۳۰۰ سقف نیرو و رشد بیشتر',
    cost: 70,
    hotkey: 'C',
    spriteCol: 8,
  },
  factory: {
    type: 'factory',
    name: 'کارخانه',
    effect: '+۲.۸ طلا در ثانیه',
    cost: 85,
    hotkey: 'E',
    spriteCol: 11,
  },
  barracks: {
    type: 'barracks',
    name: 'پادگان',
    effect: '+۱۲٪ قدرت حمله و رشد نیرو (مبدا حملات)',
    cost: 80,
    hotkey: 'B',
    spriteCol: 10,
  },
  airport: {
    type: 'airport',
    name: 'فرودگاه',
    effect: 'پایگاه پرواز هواپیما و بالگرد',
    cost: 105,
    hotkey: 'K',
    spriteCol: 15,
  },
  defense: {
    type: 'defense',
    name: 'پست دفاعی',
    effect: 'توپخانه ضدواحد، پدافند هوایی و هاله دفاعی مرز',
    cost: 65,
    hotkey: 'R',
    spriteCol: 13,
  },
  port: {
    type: 'port',
    name: 'اسکله',
    effect: 'تجارت دریایی و ناو جنگی',
    cost: 100,
    hotkey: 'T',
    spriteCol: 15,
    requiresCoast: true,
  },
  silo: {
    type: 'silo',
    name: 'سیلو موشک',
    effect: 'آمادگی پرتاب موشک اتمی',
    cost: 150,
    hotkey: 'Y',
    spriteCol: 14,
  },
};

export type BombType = 'tactical' | 'cluster' | 'napalm' | 'emp' | 'nuclear';

export interface BombDef {
  id: BombType;
  name: string;
  shortDesc: string;
  cost: number;
  radius: number;
  accentHex: string;
  troopLossMult: number; // fraction of enemy faction troops surviving (lower = deadlier)
  craterSec: number;
  subCount: number; // >1 splits into mini-bombs on drop
}

export const BOMBS: Record<BombType, BombDef> = {
  tactical: {
    id: 'tactical',
    name: 'تاکتیکی',
    shortDesc: 'متعادل · تخریب ساختمان',
    cost: 120,
    radius: 2,
    accentHex: '#feae34',
    troopLossMult: 0.62,
    craterSec: 22,
    subCount: 1,
  },
  cluster: {
    id: 'cluster',
    name: 'خوشه‌ای',
    shortDesc: '۴ بمب پراکنده · ضدمرز',
    cost: 95,
    radius: 1,
    accentHex: '#f97316',
    troopLossMult: 0.72,
    craterSec: 12,
    subCount: 4,
  },
  napalm: {
    id: 'napalm',
    name: 'آتش‌زا',
    shortDesc: 'شعله ماندگار ۱۲ ثانیه',
    cost: 140,
    radius: 2,
    accentHex: '#ef4444',
    troopLossMult: 0.68,
    craterSec: 18,
    subCount: 1,
  },
  emp: {
    id: 'emp',
    name: 'پالس',
    shortDesc: 'از کار انداختن پدافند',
    cost: 110,
    radius: 3,
    accentHex: '#38bdf8',
    troopLossMult: 0.9,
    craterSec: 0,
    subCount: 1,
  },
  nuclear: {
    id: 'nuclear',
    name: 'اتمی',
    shortDesc: 'انفجار عظیم · ویرانگر',
    cost: 290,
    radius: 4,
    accentHex: '#fde047',
    troopLossMult: 0.35,
    craterSec: 36,
    subCount: 1,
  },
};

export const BOMB_LIST: BombDef[] = [
  BOMBS.tactical,
  BOMBS.cluster,
  BOMBS.napalm,
  BOMBS.emp,
  BOMBS.nuclear,
];

export const MISSILE_COST = 120;
export const MISSILE_BLAST_RADIUS = 2; // Chebyshev radius in tiles -> 5x5 impact zone

export const WALL_COST = 15;
export const WALL_REPAIR_COST = 8;
export const WALL_MAX_HP = 100;

export const MAP_WIDTH = 96;
export const MAP_HEIGHT = 56;
export const VICTORY_LAND_SHARE = 0.72; // 72% of all land tiles wins!

export interface MapOption {
  id: MapId;
  name: string;
  desc: string;
}

export const MAP_OPTIONS: MapOption[] = [
  { id: 'river', name: 'دره رودخانه', desc: 'پل‌ها، مزارع و دلتاهای آبی' },
  { id: 'islands', name: 'جزایر سه‌گانه', desc: 'فانوس دریایی، مرجان و نبرد ناوگان' },
  { id: 'continent', name: 'قاره بزرگ', desc: 'رشته‌کوه، گردنه‌ها و دریاچه مرکزی' },
  { id: 'desert', name: 'واحه کویری', desc: 'تپه‌های شنی، واحه نخل و میدان نفتی' },
  { id: 'arctic', name: 'تنگه یخبندان', desc: 'یخچال‌های قطبی و گذرگاه‌های یخی' },
  { id: 'volcanic', name: 'حلقه آتش', desc: 'دهانه آتشفشان، بازالت و جزیره دژ' },
];

export interface DifficultyOption {
  id: Difficulty;
  name: string;
  botGrowthMult: number;
  botGoldMult: number;
  botDecisionRate: number;
}

export const DIFFICULTY_OPTIONS: DifficultyOption[] = [
  { id: 'easy', name: 'آسان', botGrowthMult: 0.82, botGoldMult: 0.78, botDecisionRate: 0.82 },
  { id: 'normal', name: 'متوسط', botGrowthMult: 1.0, botGoldMult: 1.0, botDecisionRate: 1.08 },
  { id: 'hard', name: 'سخت', botGrowthMult: 1.18, botGoldMult: 1.22, botDecisionRate: 1.38 },
];

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  grassVariant: 0 | 1 | 2;
  owner: FactionId;
  building: BuildingType | null;
  road: boolean;
  bridge: boolean;
  craterTimer: number; // >0 shows scorched blast crater
  fireTimer: number;   // >0 burning napalm zone draining troops
  empTimer: number;    // >0 disabled AA defense & lowered defense bonus
  captureFlash: number; // >0 shows crisp highlight on capture
  defenseBonus: number; // computed from terrain/building
  defenseType?: DefenseType; // only meaningful when building === 'defense' (defaults to 'flak')
  garrisonTroops: number; // stationed border army ready to auto-counterattack!
  hasWall: boolean;       // player/bot-built fortified border wall block
  wallHp: number;         // 0..WALL_MAX_HP; blocks enemy passage until breached
  buildingHp?: number;    // 0..100 for non-HQ buildings damaged by gunship rockets
  decor: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; // 0=none, 1=flowers, 2=pebbles, 3=tuft/reeds, 4=crop/meadow/dune/snow, 5=ruin, 6=rock scree, 7=driftwood/shell, 8=sapling/cactus/ice
  biome: BiomeId;
  elevation: number; // 0..1 continuous relief height for contours & shading
  landmark?: MapLandmark;
}

export interface FactionState {
  id: FactionId;
  troops: number;
  maxTroops: number;
  gold: number;
  goldPerSec: number;
  troopsPerSec: number;
  tilesOwned: number;
  cities: number;
  factories: number;
  barracks: number;
  airports: number;
  defenses: number;
  ports: number;
  silos: number;
  alive: boolean;
  hqX: number;
  hqY: number;
  peakTiles: number;
  peakTroops: number;
  missilesLaunched: number;
  capturesCount: number;
  // Diplomacy: factionId -> remaining truce seconds
  allies: Partial<Record<FactionId, number>>;
  // Bot AI timers
  aiCooldown: number;
  aiBuildCooldown: number;
  aiMissileCooldown: number;
}

export interface ActiveAttack {
  id: number;
  attacker: FactionId;
  defender: FactionId;
  troops: number;
  initialTroops: number;
  frontier: number[]; // tile indices queued/active
  isNaval: boolean;
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  accum: number;
  tickInterval: number;
}

export type MapUnitKind =
  | 'soldier'
  | 'bazooka'
  | 'truck'
  | 'cargoTruck'
  | 'apc'
  | 'tank'
  | 'artillery'
  | 'flakVehicle'
  | 'jet'
  | 'helicopter'
  | 'transport'
  | 'warship'
  | 'trade';

export interface MapUnit {
  id: number;
  kind: MapUnitKind;
  owner: FactionId;
  x: number; // tile coords float
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number; // 0..1
  speed: number; // tiles per sec
  facingLeft: boolean;
  payloadTroops?: number;
  targetTileX?: number;
  targetTileY?: number;
  hp?: number;
  fireCooldown?: number;
  path?: Array<{ x: number; y: number }>;
  pathIndex?: number;
  deployMode?: DeployMode;
  aircraftType?: AircraftType;
  loiterTimer?: number;
  orbitAngle?: number;
  isParatrooper?: boolean;
  dropAltitude?: number;
  reinforceGarrison?: boolean;
  dustAccum?: number;
  gunshipSalvoCount?: number;
}

export interface MissileFlight {
  id: number;
  owner: FactionId;
  bombType: BombType;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  exitX: number;
  exitY: number;
  headingRad: number;
  progress: number; // 0..1.45 (jet reaches target at 0.72, drops bomb, flies off past target!)
  dropAt: number;   // 0.72
  bombDropped: boolean;
  bombDetonated: boolean;
  intercepted: boolean;
  bombFall: number; // 0..1 vertical drop animation from jet altitude to ground
  bombX: number;
  bombY: number;
  duration: number; // seconds to fly from start -> target
  smokeAccum: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FlakTracer {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  color: string;
  life: number;
  maxLife: number;
  kind?: 'flak' | 'artillery' | 'fighter' | 'sam';
}

export interface SamInterceptor {
  id: number;
  owner: FactionId;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  duration: number;
  color: string;
  smokeAccum: number;
}

export interface FallingWreck {
  id: number;
  owner: FactionId;
  aircraftKind: 'jet' | 'helicopter';
  x: number;
  y: number;
  vx: number;
  vy: number;
  altitude: number; // starts ~1.35 and hits ground at 0
  fallSpeed: number;
  rot: number;
  rotSpeed: number;
  smokeAccum: number;
  blastRadius: number;
  isBomber: boolean;
  damage: number;
  label: string;
}

export interface GroundWreck {
  id: number;
  owner: FactionId;
  aircraftKind: 'jet' | 'helicopter';
  x: number;
  y: number;
  rot: number;
  life: number;
  maxLife: number;
  smokeAccum: number;
  scale: number;
}

export interface PendingMissile {
  owner: FactionId;
  bombType: BombType;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  delay: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface HudNotification {
  id: number;
  text: string;
  color: string;
  life: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export type SupplyCrateKind = 'gold' | 'troops' | 'airstrike';

export interface SupplyCrate {
  id: number;
  x: number; // tile x
  y: number; // tile y
  kind: SupplyCrateKind;
  dropProgress: number; // 0..1 parachute descent
  ttl: number; // seconds left before despawn
  pulsePhase: number;
}

export interface EventBanner {
  id: number;
  title: string;
  subtitle: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  mapId: MapId;
  difficulty: Difficulty;
  elapsed: number;
  totalLandTiles: number;
  player: FactionState;
  standings: Array<{
    id: FactionId;
    name: string;
    archetypeLabel?: string;
    tiles: number;
    share: number;
    troops: number;
    gold: number;
    alive: boolean;
    borderHex: string;
    isAlly: boolean;
    allySeconds: number;
    missiles: number;
  }>;
  attackRatio: number;
  activeTool: ToolMode;
  muted: boolean;
  canLaunchMissile: boolean;
  notifications: HudNotification[];
  bestShare: number;
  defeatedBots: number;
  heroId: HeroId;
  heroCooldown: number;
  heroMaxCooldown: number;
  missileCost: number;
  missileSalvo: 1 | 3 | 5;
  selectedBombType: BombType;
  selectedDeployMode: DeployMode;
  selectedDefenseType: DefenseType;
  selectedAircraftType: AircraftType;
  garrisonCount: number;
  garrisonTroops: number;
  speedMultiplier: 1 | 2 | 3;
  unlockedTechs: TechId[];
  comboCount: number;
  comboMult: number;
  comboTimer: number;
  comboMaxTimer: number;
  bestCombo: number;
  cratesClaimed: number;
  activeCrateCount: number;
  eventBanner: EventBanner | null;
  careerLevel: number;
  careerRankTitle: string;
  careerXpPct: number;
  careerWins: number;
  careerWinStreak: number;
  careerBestWinTimeSec: number | null;
  lastXpGain: number;
  lastMedals: Array<{ id: string; name: string; desc: string; accentHex: string }>;
  nextCrateIn: number;
  weather: WeatherKind;
  activeEvent: ActiveWorldEvent | null;
  isMultiplayer: boolean;
  localFactionId: FactionId;
  roomCode: string | null;
  factionNames: Record<FactionId, string>;
  factionHeroes: Record<FactionId, HeroId>;
}
