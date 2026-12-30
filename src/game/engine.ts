import { sound } from './audio';
import { generateMap, inBounds, tileIndex } from './mapGen';
import {
  applyAircraftCrashToTiles,
  bordersFaction,
  canBuildOnTile,
  canBuildWallOnTile,
  computeAaInterceptChance,
  computeCaptureCost,
  computeDefenseAuraBonus,
  computeTileDefenseBonus,
  damageWall,
  evaluateMatchOutcome,
  findAdjacentWaterTile,
  findAnyCoastNearTarget,
  findBestAirLaunchTile,
  findBestLandLaunchTile,
  findLandPath,
  findLaunchCoastTile,
  findNearestBarracks,
  findNearestCoastNearTarget,
  findWaterPath,
  getDifficultyConfig,
  getMissileBlastTiles,
  hasActiveRadarNear,
  isCoastalTile,
  NEIGHBORS_4,
  recomputeFactionStats,
} from './rules';
import {
  ActiveAttack,
  ActiveWorldEvent,
  AIRCRAFT_TYPES,
  AircraftType,
  BOMBS,
  BombType,
  BOT_FACTIONS,
  BUILDING_CONFIG,
  BuildingType,
  CompactTileDelta,
  DEFENSES,
  DefenseType,
  DEPLOY_MODES,
  DeployMode,
  Difficulty,
  EventBanner,
  FactionId,
  FACTIONS,
  FactionState,
  FallingWreck,
  FloatingText,
  FlakTracer,
  GamePhase,
  GameSnapshot,
  GameSyncPayload,
  GroundWreck,
  HEROES,
  HeroId,
  HudNotification,
  MAP_HEIGHT,
  MAP_WIDTH,
  MapId,
  MapPing,
  MapUnit,
  MissileFlight,
  Particle,
  PendingMissile,
  PLAYABLE_FACTIONS,
  SamInterceptor,
  Shockwave,
  SupplyCrate,
  SupplyCrateKind,
  TechId,
  TECHS,
  Tile,
  ToolMode,
  WALL_COST,
  WALL_MAX_HP,
  WEATHER_LIST,
  WeatherKind,
  WEATHERS,
  WORLD_EVENTS,
  WorldEventKind,
} from './types';
import {
  CareerProfile,
  computeComboGoldBonus,
  computeComboMultiplier,
  computeMatchXp,
  EarnedMedal,
  evaluateMedals,
  getRankInfo,
  loadCareerProfile,
  saveCareerProfile,
} from './progression';

const PARTICLE_POOL_SIZE = 520;
const BEST_SHARE_STORAGE_KEY = 'openbattle_fa_best_share';
const COMBO_WINDOW_SEC = 5.5;
const CRATE_INTERVAL_SEC = 26;

export class GameEngine {
  public phase: GamePhase = 'title';
  public mapId: MapId = 'river';
  public difficulty: Difficulty = 'normal';
  public heroId: HeroId = 'iron';
  public heroCooldown = 0;
  public demoMode = true;

  public tiles: Tile[] = [];
  public totalLandTiles = 1;
  public factions: Record<FactionId, FactionState>;

  public attacks: ActiveAttack[] = [];
  public units: MapUnit[] = [];
  public missiles: MissileFlight[] = [];
  public pendingMissiles: PendingMissile[] = [];
  public shockwaves: Shockwave[] = [];
  public flakTracers: FlakTracer[] = [];
  public samInterceptors: SamInterceptor[] = [];
  public fallingWrecks: FallingWreck[] = [];
  public groundWrecks: GroundWreck[] = [];
  public floatingTexts: FloatingText[] = [];
  public notifications: HudNotification[] = [];
  public particles: Particle[] = [];
  private particleCursor = 0;

  public elapsed = 0;
  public hitstop = 0;
  public trauma = 0; // camera shake energy 0..1
  public flashAlpha = 0; // screen white impact flash

  public attackRatio = 0.35;
  public missileSalvo: 1 | 3 | 5 = 1;
  public selectedBombType: BombType = 'tactical';
  public selectedDeployMode: DeployMode = 'air';
  public selectedDefenseType: DefenseType = 'flak';
  public selectedAircraftType: AircraftType = 'transport';
  public speedMultiplier: 1 | 2 | 3 = 1;
  public unlockedTechs: Set<TechId> = new Set();
  public activeTool: ToolMode = 'attack';
  public hoverTile: { x: number; y: number } | null = null;
  public bestShare = 0;

  // Dynamic weather, world events, tactical map pings
  public weather: WeatherKind = 'clear';
  public weatherTimer = 38;
  public activeEvent: ActiveWorldEvent | null = null;
  private nextEventTimer = 32;
  public pings: MapPing[] = [];

  // Multiplayer & per-faction state
  public isMultiplayer = false;
  public serverControlled = false;
  public localFactionId: FactionId = 1;
  public roomCode: string | null = null;
  public humanSlots: Set<FactionId> = new Set([1]);
  public factionHeroes: Record<FactionId, HeroId> = { 0: 'iron', 1: 'iron', 2: 'iron', 3: 'iron', 4: 'iron' };
  public factionNames: Record<FactionId, string> = {
    0: FACTIONS[0].name,
    1: FACTIONS[1].name,
    2: FACTIONS[2].name,
    3: FACTIONS[3].name,
    4: FACTIONS[4].name,
  };
  public factionCooldowns: Record<FactionId, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  public factionTechs: Record<FactionId, Set<TechId>> = {
    0: new Set(),
    1: new Set(),
    2: new Set(),
    3: new Set(),
    4: new Set(),
  };
  private prevTileHash: string[] = [];

  // Conquest momentum, supply drops, banners, and career progression
  public supplyCrates: SupplyCrate[] = [];
  public eventBanner: EventBanner | null = null;
  public comboCount = 0;
  public comboTimer = 0;
  public bestCombo = 0;
  public cratesClaimed = 0;
  public eliminations = 0;
  public career: CareerProfile;
  public lastXpGain = 0;
  public lastMedals: EarnedMedal[] = [];
  private prevAliveState: Record<FactionId, boolean> = { 0: false, 1: true, 2: true, 3: true, 4: true };
  private nextCrateTimer = 16;
  private smokeAccum = 0;
  private bannerId = 1;

  private nextId = 1;
  private ecoAccum = 0;
  private flakAccum = 0;
  private turretArtilleryAccum = 0;
  private tradeSpawnAccum = 0;
  private seedCounter = 101;
  private notifId = 1;

  // Per-bot advanced tactical timers (all features!)
  private aiTechCd: Record<FactionId, number> = { 0: 0, 1: 12, 2: 14, 3: 16, 4: 18 };
  private aiGarrisonCd: Record<FactionId, number> = { 0: 0, 1: 8, 2: 7, 3: 8, 4: 6 };
  private aiDispatchCd: Record<FactionId, number> = { 0: 0, 1: 12, 2: 13, 3: 10, 4: 14 };
  private aiAbilityCd: Record<FactionId, number> = { 0: 0, 1: 8, 2: 9, 3: 10, 4: 11 };
  private aiCrateCd: Record<FactionId, number> = { 0: 0, 1: 5, 2: 4, 3: 5, 4: 6 };
  private aiDiploCd: Record<FactionId, number> = { 0: 0, 1: 20, 2: 26, 3: 30, 4: 24 };

  public onPhaseChange?: (phase: GamePhase) => void;

  constructor() {
    this.factions = this.createEmptyFactions();
    this.career = loadCareerProfile();
    this.initParticlePool();
    this.bestShare = Math.max(this.readBestShare(), this.career.bestShare);
    this.loadWorld(this.mapId, this.difficulty, true);
  }

  private readBestShare(): number {
    try {
      const raw = localStorage.getItem(BEST_SHARE_STORAGE_KEY);
      const val = raw ? parseFloat(raw) : 0;
      return Number.isFinite(val) ? Math.max(0, Math.min(100, val)) : 0;
    } catch {
      return 0;
    }
  }

  private saveBestShare(sharePct: number) {
    if (sharePct > this.bestShare) {
      this.bestShare = sharePct;
      try {
        localStorage.setItem(BEST_SHARE_STORAGE_KEY, String(Math.round(sharePct)));
      } catch {
        // ignore storage errors
      }
    }
  }

  private initParticlePool() {
    this.particles = [];
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 0.14,
        color: '#ffffff',
        life: 0,
        maxLife: 1,
        gravity: 0,
      });
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size = 0.16,
    maxLife = 0.5,
    gravity = 0
  ) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.color = color;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.gravity = gravity;
  }

  private createEmptyFactions(): Record<FactionId, FactionState> {
    const make = (id: FactionId): FactionState => ({
      id,
      troops: id === 0 ? 0 : 140,
      maxTroops: 450,
      gold: id === 0 ? 0 : 160,
      goldPerSec: 0,
      troopsPerSec: 0,
      tilesOwned: 0,
      cities: 0,
      factories: 0,
      barracks: 0,
      airports: 0,
      defenses: 0,
      ports: 0,
      silos: 0,
      alive: id !== 0,
      hqX: 0,
      hqY: 0,
      peakTiles: 0,
      peakTroops: 0,
      missilesLaunched: 0,
      capturesCount: 0,
      allies: {},
      aiCooldown: 1.0 + Math.random() * 1.4,
      aiBuildCooldown: 4.5 + Math.random() * 3.0,
      aiMissileCooldown: 18 + Math.random() * 10,
    });
    return { 0: make(0), 1: make(1), 2: make(2), 3: make(3), 4: make(4) };
  }

  public loadWorld(mapId: MapId, difficulty: Difficulty, demoMode: boolean, forcedSeed?: number) {
    this.mapId = mapId;
    this.difficulty = difficulty;
    this.demoMode = demoMode;
    this.seedCounter = forcedSeed !== undefined ? forcedSeed : this.seedCounter + 17;
    const gm = generateMap(mapId, this.seedCounter);
    this.tiles = gm.tiles;
    this.totalLandTiles = gm.totalLandTiles;
    this.factions = this.createEmptyFactions();

    for (const fid of PLAYABLE_FACTIONS) {
      const sp = gm.spawns[fid];
      this.factions[fid].hqX = sp.x;
      this.factions[fid].hqY = sp.y;
      const isHuman = this.humanSlots.has(fid) && !demoMode;
      if (isHuman) {
        this.factions[fid].troops = 180;
        this.factions[fid].gold = 120;
      } else {
        this.factions[fid].troops = 140;
        this.factions[fid].gold = 95;
      }
      // Give initial fair breathing room
      this.factions[fid].aiCooldown = demoMode ? 0.5 + Math.random() * 0.8 : 1.6 + Math.random() * 1.1;
      this.factions[fid].aiBuildCooldown = 4.2 + Math.random() * 3.0;
      this.factions[fid].aiMissileCooldown = 14 + Math.random() * 6;
    }

    this.attacks = [];
    this.units = [];
    this.missiles = [];
    this.pendingMissiles = [];
    this.shockwaves = [];
    this.flakTracers = [];
    this.samInterceptors = [];
    this.fallingWrecks = [];
    this.groundWrecks = [];
    this.supplyCrates = [];
    this.pings = [];
    this.eventBanner = null;
    this.activeEvent = null;
    this.weather = 'clear';
    this.weatherTimer = 38;
    this.nextEventTimer = demoMode ? 24 : 30;
    this.floatingTexts = [];
    this.notifications = [];
    for (const p of this.particles) p.active = false;
    this.elapsed = 0;
    this.hitstop = 0;
    this.trauma = 0;
    this.flashAlpha = 0;
    this.ecoAccum = 0;
    this.flakAccum = 0;
    this.turretArtilleryAccum = 0;
    this.tradeSpawnAccum = 0;
    this.smokeAccum = 0;
    this.heroCooldown = 0;
    this.factionCooldowns = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    this.aiTechCd = { 0: 0, 1: 12, 2: 14, 3: 16, 4: 18 };
    this.aiGarrisonCd = { 0: 0, 1: 8, 2: 7, 3: 8, 4: 6 };
    this.aiDispatchCd = { 0: 0, 1: 12, 2: 13, 3: 10, 4: 14 };
    this.aiAbilityCd = { 0: 0, 1: 8, 2: 9, 3: 10, 4: 11 };
    this.aiCrateCd = { 0: 0, 1: 5, 2: 4, 3: 5, 4: 6 };
    this.aiDiploCd = { 0: 0, 1: 20, 2: 26, 3: 30, 4: 24 };
    this.comboCount = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.cratesClaimed = 0;
    this.eliminations = 0;
    this.lastXpGain = 0;
    this.lastMedals = [];
    this.nextCrateTimer = demoMode ? 12 : 16;
    this.prevAliveState = { 0: false, 1: true, 2: true, 3: true, 4: true };
    this.speedMultiplier = 1;
    this.unlockedTechs.clear();
    for (const fid of PLAYABLE_FACTIONS) this.factionTechs[fid].clear();
    this.prevTileHash = [];
    this.activeTool = 'attack';
    recomputeFactionStats(this.tiles, this.factions, this.difficulty, this.heroId, this.factionHeroes);
  }

  public openHeroSelect() {
    this.setPhase('heroSelect');
  }

  public selectHero(heroId: HeroId) {
    this.heroId = heroId;
    this.factionHeroes[this.localFactionId] = heroId;
    recomputeFactionStats(this.tiles, this.factions, this.difficulty, this.heroId, this.factionHeroes);
  }

  public startGame(mapId?: MapId, difficulty?: Difficulty, heroId?: HeroId) {
    if (mapId) this.mapId = mapId;
    if (difficulty) this.difficulty = difficulty;
    if (heroId) this.heroId = heroId;
    this.isMultiplayer = false;
    this.roomCode = null;
    this.localFactionId = 1;
    this.humanSlots = new Set([1]);
    this.factionHeroes = { 0: 'iron', 1: this.heroId, 2: 'economist', 3: 'striker', 4: 'admiral' };
    this.factionNames = {
      0: FACTIONS[0].name,
      1: FACTIONS[1].name,
      2: FACTIONS[2].name,
      3: FACTIONS[3].name,
      4: FACTIONS[4].name,
    };
    this.loadWorld(this.mapId, this.difficulty, false);
    this.setPhase('playing');
    this.pushNotification(`فرمانده ${HEROES[this.heroId].name} وارد میدان شد!`, HEROES[this.heroId].accentHex);
  }

  public startMultiplayerMatch(opts: {
    roomCode: string;
    mapId: MapId;
    difficulty: Difficulty;
    seed: number;
    mySlot: FactionId;
    players: Array<{ slot: FactionId; name: string; heroId: HeroId }>;
    serverMode?: boolean;
  }) {
    this.isMultiplayer = true;
    this.serverControlled = Boolean(opts.serverMode);
    this.roomCode = opts.roomCode;
    this.localFactionId = opts.mySlot;
    this.humanSlots = new Set(opts.players.map((p) => p.slot));
    this.factionHeroes = { 0: 'iron', 1: 'iron', 2: 'economist', 3: 'striker', 4: 'admiral' };
    this.factionNames = {
      0: FACTIONS[0].name,
      1: FACTIONS[1].name,
      2: FACTIONS[2].name,
      3: FACTIONS[3].name,
      4: FACTIONS[4].name,
    };
    for (const p of opts.players) {
      this.factionHeroes[p.slot] = p.heroId;
      this.factionNames[p.slot] = p.name;
    }
    this.heroId = this.factionHeroes[this.localFactionId] ?? 'iron';
    this.loadWorld(opts.mapId, opts.difficulty, false, opts.seed);
    this.setPhase('playing');
    if (!opts.serverMode) {
      this.pushNotification(`نبرد آنلاین در اتاق ${opts.roomCode} آغاز شد!`, '#86efac');
    }
  }

  public restartGame() {
    this.startGame(this.mapId, this.difficulty, this.heroId);
  }

  public returnToTitle() {
    this.isMultiplayer = false;
    this.roomCode = null;
    this.localFactionId = 1;
    this.humanSlots = new Set([1]);
    this.factionHeroes[1] = this.heroId;
    this.loadWorld(this.mapId, this.difficulty, true);
    this.setPhase('title');
  }

  public togglePause() {
    if (this.isMultiplayer) return; // Real-time multiplayer stays live
    if (this.phase === 'playing') {
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  private setPhase(phase: GamePhase) {
    this.phase = phase;
    if (typeof document !== 'undefined') {
      document.body.dataset.state =
        phase === 'victory' || phase === 'defeat' ? 'gameover' : phase === 'heroSelect' ? 'title' : phase;
    }
    this.onPhaseChange?.(phase);
  }

  public getMissileCost(fid: FactionId, bombType?: BombType): number {
    const bt = bombType ?? (fid === this.localFactionId ? this.selectedBombType : 'tactical');
    const heroKey = this.factionHeroes[fid] ?? (fid === this.localFactionId ? this.heroId : 'iron');
    const h = HEROES[heroKey];
    return Math.round(BOMBS[bt].cost * (h ? h.missileCostMult : 1));
  }

  public setBombType(bombType: BombType) {
    this.selectedBombType = bombType;
  }

  public setDeployMode(mode: DeployMode) {
    this.selectedDeployMode = mode;
  }

  public setDefenseType(defenseType: DefenseType) {
    this.selectedDefenseType = defenseType;
  }

  public setAircraftType(aircraftType: AircraftType) {
    this.selectedAircraftType = aircraftType;
  }

  public getDeployCost(fid: FactionId, mode: DeployMode, aircraftType?: AircraftType): number {
    if (mode === 'ship' && this.factions[fid].ports > 0) return 0;
    if (mode === 'air') {
      const ac = aircraftType ?? (fid === this.localFactionId ? this.selectedAircraftType : 'transport');
      return AIRCRAFT_TYPES[ac].cost;
    }
    return DEPLOY_MODES[mode].cost;
  }

  public addPing(fid: FactionId, tx: number, ty: number, label = '') {
    if (!inBounds(tx, ty)) return;
    const color = FACTIONS[fid].borderHex;
    const sender = this.factionNames[fid] || FACTIONS[fid].shortName;
    this.pings.push({
      id: this.nextId++,
      x: tx + 0.5,
      y: ty + 0.5,
      owner: fid,
      label: label || sender,
      color,
      life: 4.5,
      maxLife: 4.5,
    });
    if (this.pings.length > 10) this.pings.shift();
    if (!this.serverControlled && !this.demoMode) {
      sound.playPing();
      if (fid !== this.localFactionId) {
        this.pushNotification(`علامت تاکتیکی از ${sender}`, color);
      }
    }
  }

  public triggerWorldEvent(forcedKind?: WorldEventKind) {
    const kinds: WorldEventKind[] = ['goldRush', 'globalSurge', 'supplyStorm', 'radarJam'];
    const kind = forcedKind ?? kinds[Math.floor(Math.random() * kinds.length)];
    const def = WORLD_EVENTS[kind];
    this.activeEvent = {
      kind,
      name: def.name,
      desc: def.desc,
      color: def.color,
      remaining: def.duration,
      duration: def.duration,
    };
    if (kind === 'supplyStorm') {
      this.spawnSupplyCrate();
      this.spawnSupplyCrate();
    }
    if (!this.demoMode && !this.serverControlled) {
      sound.playWorldEvent();
      this.pushBanner(def.name, def.desc, def.color, 3.0);
      this.pushNotification(`رویداد جهانی: ${def.name} — ${def.desc}`, def.color);
    }
  }

  public cycleWeather(forced?: WeatherKind) {
    if (forced) {
      this.weather = forced;
    } else {
      const idx = WEATHER_LIST.indexOf(this.weather);
      this.weather = WEATHER_LIST[(idx + 1) % WEATHER_LIST.length];
    }
    this.weatherTimer = 38;
    const wDef = WEATHERS[this.weather];
    if (!this.demoMode && !this.serverControlled) {
      this.pushNotification(`آب‌وهوا تغییر کرد: ${wDef.name} (${wDef.desc})`, wDef.accentHex);
    }
  }

  /**
   * Triggers the commander's active special ability for a faction if off cooldown.
   */
  public triggerHeroAbility(): boolean {
    return this.triggerHeroAbilityFor(this.localFactionId);
  }

  public triggerHeroAbilityFor(fid: FactionId): boolean {
    if (this.phase !== 'playing') return false;
    const player = this.factions[fid];
    const heroKey = this.factionHeroes[fid] ?? (fid === this.localFactionId ? this.heroId : 'iron');
    const hero = HEROES[heroKey];
    const cd = fid === this.localFactionId && !this.serverControlled ? this.heroCooldown : (this.factionCooldowns[fid] ?? 0);
    if (!player.alive || cd > 0) return false;
    if (!this.serverControlled) sound.unlock();

    this.factionCooldowns[fid] = hero.abilityCooldown;
    if (fid === this.localFactionId) this.heroCooldown = hero.abilityCooldown;

    if (heroKey === 'economist') {
      player.troops = Math.min(player.maxTroops, player.troops + 90);
      player.gold += 30;
      if (!this.serverControlled) {
        sound.playBuild();
        this.addFloatingText(player.hqX + 0.5, player.hqY, '+90 نیرو · +30 طلا', '#63c74d');
        if (fid === this.localFactionId) {
          this.pushNotification('بسیج عمومی اجرا شد! +۹۰ نیرو و +۳۰ طلا دریافت کردید.', '#86efac');
        }
      }
      for (let i = 0; i < 16; i++) {
        const a = (Math.PI * 2 * i) / 16;
        this.spawnParticle(player.hqX + 0.5, player.hqY + 0.5, Math.cos(a) * 2.5, Math.sin(a) * 2.5, '#feae34', 0.18, 0.55);
      }
      return true;
    }

    if (heroKey === 'iron') {
      let bestTile: Tile | null = null;
      let bestDist = Infinity;
      for (const t of this.tiles) {
        if (t.terrain === 'water' || t.owner === fid) continue;
        if (t.owner !== 0 && player.allies[t.owner] && player.allies[t.owner]! > 0) continue;
        if (!bordersFaction(this.tiles, t.x, t.y, fid)) continue;
        const d = Math.hypot(t.x - player.hqX, t.y - player.hqY) + (t.owner !== 0 ? 0 : 12);
        if (d < bestDist) {
          bestDist = d;
          bestTile = t;
        }
      }
      if (bestTile) {
        player.troops = Math.min(player.maxTroops, player.troops + 75);
        this.launchAttack(fid, bestTile.x, bestTile.y, 0.45);
        if (!this.serverControlled) {
          sound.playAttack();
          if (fid === this.localFactionId) this.pushNotification('یورش زرهی فعال شد! تانک‌ها به پیش!', '#7dd3fc');
          this.trauma = Math.min(1, this.trauma + 0.25);
        }
        return true;
      }
      this.factionCooldowns[fid] = 0;
      if (fid === this.localFactionId) {
        this.heroCooldown = 0;
        if (!this.serverControlled) this.pushNotification('هدفی در مرز برای یورش زرهی یافت نشد.', '#fde68a');
      }
      return false;
    }

    if (heroKey === 'admiral') {
      const coast = findLaunchCoastTile(this.tiles, fid, Math.floor(Math.random() * MAP_WIDTH), Math.floor(Math.random() * MAP_HEIGHT));
      const enemyCoast = this.findCoastalTarget(fid);
      if (coast && enemyCoast) {
        const wStart = findAdjacentWaterTile(this.tiles, coast.x, coast.y);
        const wGoal = findAdjacentWaterTile(this.tiles, enemyCoast.x, enemyCoast.y);
        const wPath = wStart && wGoal ? findWaterPath(this.tiles, wStart.x, wStart.y, wGoal.x, wGoal.y) : null;
        if (wPath) {
          this.units.push({
            id: this.nextId++,
            kind: 'warship',
            owner: fid,
            x: wPath[0].x,
            y: wPath[0].y,
            startX: wPath[0].x,
            startY: wPath[0].y,
            targetX: wPath[wPath.length - 1].x,
            targetY: wPath[wPath.length - 1].y,
            progress: 0,
            speed: 3.4 * hero.navalSpeedMult,
            facingLeft: wPath[wPath.length - 1].x < wPath[0].x,
            path: wPath,
            pathIndex: 0,
            fireCooldown: 0.4,
          });
        }
      }
      const rival = PLAYABLE_FACTIONS.find(
        (id) => id !== fid && this.factions[id].alive && !(player.allies[id] && player.allies[id]! > 0)
      );
      if (rival) {
        this.factions[rival].troops = Math.max(8, this.factions[rival].troops - 55);
        if (!this.serverControlled) {
          this.addFloatingText(this.factions[rival].hqX + 0.5, this.factions[rival].hqY, '-55 بمباران', '#38bdf8');
          this.trauma = Math.min(1, this.trauma + 0.35);
        }
      }
      if (!this.serverControlled) {
        sound.playExplosion();
        if (fid === this.localFactionId) this.pushNotification('توفان دریایی شلیک شد! ناوگان وارد آب‌ها شد.', '#7dd3fc');
      }
      return true;
    }

    // 'striker': Free 2-missile tactical airstrike at strongest enemy HQ!
    let strongest: FactionId | null = null;
    let bestTiles = -1;
    for (const id of PLAYABLE_FACTIONS) {
      if (id === fid || !this.factions[id].alive) continue;
      if (player.allies[id] && player.allies[id]! > 0) continue;
      if (this.factions[id].tilesOwned > bestTiles) {
        bestTiles = this.factions[id].tilesOwned;
        strongest = id;
      }
    }
    if (!strongest) {
      this.factionCooldowns[fid] = 0;
      if (fid === this.localFactionId) this.heroCooldown = 0;
      return false;
    }
    const target = this.factions[strongest];
    this.pendingMissiles.push(
      { owner: fid, bombType: 'tactical', startX: player.hqX, startY: player.hqY, targetX: target.hqX, targetY: target.hqY, delay: 0 },
      { owner: fid, bombType: 'tactical', startX: player.hqX, startY: player.hqY, targetX: Math.min(MAP_WIDTH - 1, Math.max(0, target.hqX + 2)), targetY: Math.min(MAP_HEIGHT - 1, Math.max(0, target.hqY + 1)), delay: 0.22 }
    );
    if (!this.serverControlled) {
      sound.playMissileLaunch();
      if (fid === this.localFactionId) {
        this.pushNotification(`حمله هوایی دوگانه شاهین آسمان به سوی ${this.factionNames[strongest]}!`, '#feae34');
      }
    }
    return true;
  }

  public setAttackRatio(ratio: number) {
    this.attackRatio = Math.max(0.1, Math.min(1.0, Math.round(ratio * 100) / 100));
  }

  public setMissileSalvo(count: 1 | 3 | 5) {
    this.missileSalvo = count;
  }

  public cycleSpeed(): 1 | 2 | 3 {
    this.speedMultiplier = this.speedMultiplier === 1 ? 2 : this.speedMultiplier === 2 ? 3 : 1;
    return this.speedMultiplier;
  }

  public unlockTech(id: TechId, fid: FactionId = this.localFactionId): boolean {
    const techSet = this.factionTechs[fid];
    if (techSet.has(id) || (fid === this.localFactionId && this.unlockedTechs.has(id))) return false;
    const def = TECHS[id];
    const p = this.factions[fid];
    if (!p.alive || p.gold < def.cost) {
      if (fid === this.localFactionId && !this.serverControlled) {
        this.pushNotification(`برای فناوری «${def.name}» به ${def.cost} طلا نیاز دارید.`, '#fca5a5');
        sound.playError();
      }
      return false;
    }
    p.gold -= def.cost;
    techSet.add(id);
    if (fid === this.localFactionId) this.unlockedTechs.add(id);
    if (!this.serverControlled) {
      sound.playTechUnlock();
      this.addFloatingText(p.hqX + 0.5, p.hqY - 0.3, `★ ${def.name}`, def.accentHex);
      if (fid === this.localFactionId) {
        this.pushNotification(`فناوری «${def.name}» فعال شد!`, def.accentHex);
        this.pushBanner(def.name, 'فناوری جدید فعال شد', def.accentHex, 2.0);
      }
    }
    this.shockwaves.push({
      x: p.hqX + 0.5,
      y: p.hqY + 0.5,
      radius: 0.5,
      maxRadius: 6,
      color: def.accentHex,
      life: 0.7,
      maxLife: 0.7,
    });
    return true;
  }

  public setTool(tool: ToolMode) {
    this.activeTool = tool;
  }

  public pushNotification(text: string, color = '#f8fafc') {
    if (this.demoMode) return;
    this.notifications.unshift({ id: this.notifId++, text, color, life: 4.5 });
    if (this.notifications.length > 3) this.notifications.length = 3;
  }

  public pushBanner(title: string, subtitle: string, color: string, duration = 2.4) {
    if (this.demoMode) return;
    this.eventBanner = {
      id: this.bannerId++,
      title,
      subtitle,
      color,
      life: duration,
      maxLife: duration,
    };
  }

  private addFloatingText(x: number, y: number, text: string, color: string) {
    if (this.demoMode) return;
    this.floatingTexts.push({ x, y, text, color, life: 1.1, maxLife: 1.1 });
  }

  /**
   * Player click handler on world tile (tx, ty).
   */
  public handleTileClick(tx: number, ty: number) {
    if (this.phase !== 'playing') return;
    if (!inBounds(tx, ty)) return;
    sound.unlock();

    const me = this.localFactionId;
    const tile = this.tiles[tileIndex(tx, ty)];
    const player = this.factions[me];
    if (!player.alive) return;

    if (this.activeTool === 'ping') {
      this.addPing(me, tx, ty);
      this.activeTool = 'attack';
      return;
    }

    if (this.activeTool === 'attack') {
      if (tile.owner === me) return;
      if (tile.terrain === 'water') return;
      if (player.allies[tile.owner] && player.allies[tile.owner]! > 0) {
        delete player.allies[tile.owner];
        delete this.factions[tile.owner].allies[me];
        this.pushNotification(`اتحاد با ${this.factionNames[tile.owner]} شکسته شد!`, '#fca5a5');
      }
      const launched = this.launchAttack(me, tx, ty, this.attackRatio);
      if (launched) sound.playAttack();
      else sound.playError();
      return;
    }

    if (this.activeTool === 'deploy') {
      const ok = this.dispatchTroops(
        me,
        tx,
        ty,
        this.attackRatio,
        this.selectedDeployMode,
        this.selectedDeployMode === 'air' ? this.selectedAircraftType : undefined
      );
      if (ok) sound.playDeploy(this.selectedDeployMode);
      else sound.playError();
      return;
    }

    if (this.activeTool === 'garrison') {
      const ok = this.deployGarrison(me, tx, ty, this.attackRatio);
      if (ok) sound.playBuild();
      else sound.playError();
      return;
    }

    if (this.activeTool === 'missile') {
      const ok = this.launchMissile(me, tx, ty, this.missileSalvo);
      if (ok) {
        sound.playMissileLaunch();
        this.activeTool = 'attack';
      } else {
        sound.playError();
      }
      return;
    }

    if (this.activeTool === 'ally') {
      if (tile.owner !== 0 && tile.owner !== me) {
        this.toggleAllianceFor(me, tile.owner);
      } else {
        this.pushNotification('روی قلمرو یکی از حریف‌ها کلیک کنید تا اتحاد ببندید.', '#fde68a');
      }
      return;
    }

    if (this.activeTool === 'wall') {
      const ok = this.buildWall(me, tx, ty);
      if (!ok) sound.playError();
      return;
    }

    // Building placement tool
    const bType = this.activeTool as BuildingType;
    const defType = bType === 'defense' ? this.selectedDefenseType : undefined;
    const check = canBuildOnTile(this.tiles, player, tx, ty, bType, defType);
    if (!check.ok) {
      if (check.reason) this.pushNotification(check.reason, '#fca5a5');
      sound.playError();
      return;
    }
    this.buildStructure(me, tx, ty, bType, defType);
    sound.playBuild();
  }

  public buildWall(fid: FactionId, tx: number, ty: number): boolean {
    if (this.phase !== 'playing' && !this.demoMode) return false;
    const f = this.factions[fid];
    if (!f.alive) return false;
    const check = canBuildWallOnTile(this.tiles, f, tx, ty);
    if (!check.ok) {
      if (fid === this.localFactionId && !this.serverControlled && !this.demoMode && check.reason) {
        this.pushNotification(check.reason, '#fca5a5');
      }
      return false;
    }
    const tile = this.tiles[tileIndex(tx, ty)];
    const cost = check.cost ?? WALL_COST;
    f.gold -= cost;
    tile.hasWall = true;
    tile.wallHp = WALL_MAX_HP;
    tile.captureFlash = 0.65;
    tile.defenseBonus = computeTileDefenseBonus(tile);
    for (let i = 0; i < 6; i++) {
      this.spawnParticle(
        tx + 0.2 + Math.random() * 0.6,
        ty + 0.2 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.6,
        -0.5 - Math.random() * 0.8,
        i % 2 === 0 ? '#cbd5e1' : FACTIONS[fid].borderHex,
        0.13,
        0.32
      );
    }
    if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
      sound.playBuild();
      this.addFloatingText(tx + 0.5, ty, check.isRepair ? 'تعمیر دیوار' : 'دیوار', '#cbd5e1');
    }
    return true;
  }

  public removeWall(fid: FactionId, tx: number, ty: number): boolean {
    if (!inBounds(tx, ty)) return false;
    const tile = this.tiles[tileIndex(tx, ty)];
    if (tile.owner !== fid || !tile.hasWall) return false;
    const refund = tile.wallHp >= 50 ? Math.floor(WALL_COST * 0.5) : 0;
    tile.hasWall = false;
    tile.wallHp = 0;
    tile.defenseBonus = computeTileDefenseBonus(tile);
    if (refund > 0) this.factions[fid].gold += refund;
    if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
      sound.playBuild();
      this.addFloatingText(tx + 0.5, ty, refund > 0 ? `+${refund} طلا` : 'حذف دیوار', '#fde68a');
    }
    return true;
  }

  public toggleAllianceFor(fid: FactionId, targetId: FactionId) {
    if (targetId === 0 || targetId === fid || !this.factions[targetId].alive) return;
    const f = this.factions[fid];
    const other = this.factions[targetId];
    if (f.allies[targetId] && f.allies[targetId]! > 0) {
      delete f.allies[targetId];
      delete other.allies[fid];
      if (!this.serverControlled && (fid === this.localFactionId || targetId === this.localFactionId)) {
        this.pushNotification(`پیمان صلح پایان یافت.`, '#fde68a');
      }
      return;
    }
    const duration = 45;
    f.allies[targetId] = duration;
    other.allies[fid] = duration;
    if (!this.serverControlled && (fid === this.localFactionId || targetId === this.localFactionId)) {
      sound.playAlly();
      const otherName = this.factionNames[fid === this.localFactionId ? targetId : fid];
      this.pushNotification(`اتحاد ۴۵ ثانیه‌ای با ${otherName} بسته شد!`, '#86efac');
      this.addFloatingText(other.hqX + 0.5, other.hqY, 'اتحاد', '#86efac');
    }
    if (fid === this.localFactionId && this.activeTool === 'ally') this.activeTool = 'attack';
  }

  /**
   * Stations a border army on an owned land tile; when an enemy attacks nearby (<= 4.5 tiles),
   * this garrison automatically intercepts and counterattacks into the opponent's territory!
   */
  public deployGarrison(fid: FactionId, tx: number, ty: number, ratio: number): boolean {
    if (!inBounds(tx, ty)) return false;
    const tile = this.tiles[tileIndex(tx, ty)];
    const f = this.factions[fid];
    if (!f.alive || tile.owner !== fid || tile.terrain === 'water') {
      if (fid === 1) this.pushNotification('ارتش مرزی را روی خاک خودتان مستقر کنید.', '#fde68a');
      return false;
    }
    const deploy = Math.max(18, Math.floor(f.troops * Math.max(0.1, Math.min(0.85, ratio))));
    if (f.troops < 20 || deploy > f.troops) {
      if (fid === 1) this.pushNotification('نیروی کافی برای استقرار در مرز ندارید.', '#fca5a5');
      return false;
    }

    f.troops -= deploy;
    tile.garrisonTroops += deploy;
    tile.defenseBonus = computeTileDefenseBonus(tile);
    tile.captureFlash = 0.85;

    // Visual march from nearest barracks (or HQ) to the border post
    const origin = findNearestBarracks(this.tiles, fid, tx, ty);
    const sx = origin ? origin.x : f.hqX;
    const sy = origin ? origin.y : f.hqY;
    this.units.push({
      id: this.nextId++,
      kind: deploy >= 90 ? 'tank' : 'bazooka',
      owner: fid,
      x: sx + 0.5,
      y: sy + 0.5,
      startX: sx + 0.5,
      startY: sy + 0.5,
      targetX: tx + 0.5,
      targetY: ty + 0.5,
      progress: 0,
      speed: 5.5,
      facingLeft: tx < sx,
    });

    if (fid === 1) {
      this.addFloatingText(tx + 0.5, ty, `🛡 +${deploy} مرزبانی`, '#7dd3fc');
      this.pushNotification(`ارتش مرزی (${Math.round(tile.garrisonTroops)} نیرو) مستقر شد و آماده ضدحمله است.`, '#7dd3fc');
    }
    return true;
  }

  public recallGarrison(tx: number, ty: number): boolean {
    if (!inBounds(tx, ty)) return false;
    const tile = this.tiles[tileIndex(tx, ty)];
    if (tile.owner !== 1 || tile.garrisonTroops <= 0) return false;
    const returned = Math.round(tile.garrisonTroops);
    const p = this.factions[1];
    p.troops = Math.min(p.maxTroops, p.troops + tile.garrisonTroops);
    tile.garrisonTroops = 0;
    tile.defenseBonus = computeTileDefenseBonus(tile);
    this.addFloatingText(tx + 0.5, ty, `+${returned} بازگشت`, '#86efac');
    this.pushNotification(`${returned} نیروی مرزی به ستاد بازگردانده شد.`, '#86efac');
    return true;
  }

  private triggerNearbyGarrisons(defender: FactionId, attacker: FactionId, hitX: number, hitY: number) {
    if (defender === 0 || attacker === 0 || attacker === defender) return;
    if (!this.factions[defender].alive || !this.factions[attacker].alive) return;

    for (const gt of this.tiles) {
      if (gt.owner !== defender || gt.garrisonTroops < 10) continue;
      // Never empty the garrison directly on the attacked tile itself — let it hold the line!
      if (gt.x === hitX && gt.y === hitY) continue;
      if (Math.hypot(gt.x - hitX, gt.y - hitY) > 5.0) continue;

      // Find nearest enemy tile bordering defender to counterattack into!
      let counterTarget: Tile | null = null;
      let bestDist = Infinity;
      for (const et of this.tiles) {
        if (et.owner !== attacker || et.terrain === 'water') continue;
        if (!bordersFaction(this.tiles, et.x, et.y, defender)) continue;
        const d = Math.hypot(et.x - gt.x, et.y - gt.y);
        if (d < bestDist) {
          bestDist = d;
          counterTarget = et;
        }
      }
      if (!counterTarget) continue;

      const send = Math.floor(gt.garrisonTroops);
      gt.garrisonTroops = 0;
      gt.defenseBonus = computeTileDefenseBonus(gt);

      const origin = findNearestBarracks(this.tiles, defender, gt.x, gt.y);
      const sx = origin ? origin.x : gt.x;
      const sy = origin ? origin.y : gt.y;

      this.attacks.push({
        id: this.nextId++,
        attacker: defender,
        defender: attacker,
        troops: send,
        initialTroops: send,
        frontier: [tileIndex(counterTarget.x, counterTarget.y)],
        isNaval: false,
        originX: sx + 0.5,
        originY: sy + 0.5,
        targetX: counterTarget.x,
        targetY: counterTarget.y,
        accum: 0.12,
        tickInterval: 0.08,
      });
      this.units.push({
        id: this.nextId++,
        kind: send >= 75 ? 'tank' : 'artillery',
        owner: defender,
        x: sx + 0.5,
        y: sy + 0.5,
        startX: sx + 0.5,
        startY: sy + 0.5,
        targetX: counterTarget.x + 0.5,
        targetY: counterTarget.y + 0.5,
        progress: 0,
        speed: 5.2,
        facingLeft: counterTarget.x < sx,
      });

      if (defender === 1 && !this.demoMode) {
        this.pushNotification(`ارتش مرزی (${send} نیرو) ضدحمله علیه ${FACTIONS[attacker].name} را آغاز کرد!`, '#feae34');
        this.addFloatingText(gt.x + 0.5, gt.y, 'ضدحمله!', '#feae34');
        sound.playAttack();
      }
    }
  }

  public toggleAlliance(botId: FactionId) {
    if (botId < 2 || !this.factions[botId].alive) return;
    const player = this.factions[1];
    const bot = this.factions[botId];
    if (player.allies[botId] && player.allies[botId]! > 0) {
      delete player.allies[botId];
      delete bot.allies[1];
      this.pushNotification(`پیمان صلح با ${FACTIONS[botId].name} پایان یافت.`, '#fde68a');
      return;
    }
    // Check max 1 alliance at a time unless strong
    const duration = 45;
    player.allies[botId] = duration;
    bot.allies[1] = duration;
    sound.playAlly();
    this.pushNotification(`اتحاد ۴۵ ثانیه‌ای با ${FACTIONS[botId].name} بسته شد!`, '#86efac');
    this.addFloatingText(bot.hqX + 0.5, bot.hqY, 'اتحاد', '#86efac');
    if (this.activeTool === 'ally') this.activeTool = 'attack';
  }

  public buildStructure(
    fid: FactionId,
    tx: number,
    ty: number,
    type: BuildingType,
    defenseType: DefenseType = 'flak'
  ): boolean {
    const f = this.factions[fid];
    const resolvedDef: DefenseType = defenseType ?? 'flak';
    const check = canBuildOnTile(this.tiles, f, tx, ty, type, resolvedDef);
    if (!check.ok) return false;
    const tile = this.tiles[tileIndex(tx, ty)];
    const cost = type === 'defense' ? DEFENSES[resolvedDef].cost : BUILDING_CONFIG[type].cost;
    f.gold -= cost;
    tile.building = type;
    tile.defenseType = type === 'defense' ? resolvedDef : undefined;
    tile.defenseBonus = computeTileDefenseBonus(tile);
    tile.captureFlash = 1.0;

    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10;
      this.spawnParticle(
        tx + 0.5,
        ty + 0.5,
        Math.cos(ang) * (1.0 + Math.random()),
        Math.sin(ang) * (1.0 + Math.random()),
        type === 'defense' ? DEFENSES[resolvedDef].accentHex : FACTIONS[fid].borderHex,
        0.16,
        0.45
      );
    }
    if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
      const label = type === 'defense' ? DEFENSES[resolvedDef].name : BUILDING_CONFIG[type].name;
      this.addFloatingText(tx + 0.5, ty, label, type === 'defense' ? DEFENSES[resolvedDef].accentHex : '#fde68a');
    }
    recomputeFactionStats(this.tiles, this.factions, this.difficulty, this.heroId, this.factionHeroes);
    return true;
  }

  private fireMissileInternal(
    fid: FactionId,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    bombType: BombType = 'tactical'
  ) {
    const f = this.factions[fid];
    f.missilesLaunched++;

    const startX = sx + 0.5;
    const startY = sy + 0.5;
    const targetX = tx + 0.5;
    const targetY = ty + 0.5;
    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.max(4, Math.hypot(dx, dy));
    const headingRad = Math.atan2(dy, dx);
    const nx = dx / dist;
    const ny = dy / dist;

    // Bomber jet continues cleanly past the target along its flight vector
    const exitDist = 22;
    const exitX = targetX + nx * exitDist;
    const exitY = targetY + ny * exitDist;

    // Supersonic tech speeds up fighter bombers by 28% for ANY faction that unlocked it!
    const hasSupersonic =
      this.factionTechs[fid].has('supersonic') ||
      (fid === this.localFactionId && this.unlockedTechs.has('supersonic'));
    const speedFactor =
      (hasSupersonic ? 0.72 : 1.0) *
      (bombType === 'nuclear' ? 1.25 : bombType === 'cluster' ? 0.9 : 1.0);
    // Jet flies at realistic readable speed and drops the bomb EXACTLY as it flies over target (progress === dropAt)!
    const duration = Math.max(1.25, Math.min(3.8, dist * 0.055)) * speedFactor;

    this.missiles.push({
      id: this.nextId++,
      owner: fid,
      bombType,
      startX,
      startY,
      targetX,
      targetY,
      exitX,
      exitY,
      headingRad,
      progress: 0,
      dropAt: 0.72,
      bombDropped: false,
      bombDetonated: false,
      intercepted: false,
      bombFall: 0,
      bombX: targetX,
      bombY: targetY,
      duration,
      smokeAccum: 0,
    });
  }

  public launchMissile(
    fid: FactionId,
    tx: number,
    ty: number,
    requestedCount = 1,
    bombType?: BombType
  ): boolean {
    const f = this.factions[fid];
    const bt: BombType = bombType ?? (fid === this.localFactionId ? this.selectedBombType : 'tactical');
    const def = BOMBS[bt];
    const mCost = this.getMissileCost(fid, bt);
    if (!f.alive || f.silos <= 0 || f.gold < mCost) {
      if (fid === this.localFactionId) {
        if (f.silos <= 0) this.pushNotification('ابتدا یک سیلو موشک بسازید!', '#fca5a5');
        else if (f.gold < mCost) this.pushNotification(`برای بمب «${def.name}» به ${mCost} طلا نیاز دارید.`, '#fca5a5');
      }
      return false;
    }
    if (!inBounds(tx, ty)) return false;

    const affordable = Math.max(1, Math.floor(f.gold / mCost));
    const count = Math.min(requestedCount, affordable);

    const silos = this.tiles.filter((t) => t.owner === fid && t.building === 'silo');
    if (silos.length === 0) return false;
    silos.sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty));

    // Spread cluster offsets for dramatic multi-missile barrage!
    const offsets: Array<[number, number]> = [
      [0, 0],
      [-3, -2],
      [3, 2],
      [-2, 3],
      [3, -2],
    ];

    f.gold -= mCost * count;
    for (let i = 0; i < count; i++) {
      const silo = silos[i % silos.length];
      const [ox, oy] = offsets[i % offsets.length];
      const gx = Math.min(MAP_WIDTH - 1, Math.max(0, tx + ox));
      const gy = Math.min(MAP_HEIGHT - 1, Math.max(0, ty + oy));
      this.pendingMissiles.push({
        owner: fid,
        bombType: bt,
        startX: silo.x,
        startY: silo.y,
        targetX: gx,
        targetY: gy,
        delay: i * 0.22,
      });
    }

    if (fid === this.localFactionId && !this.demoMode) {
      if (bt === 'nuclear') {
        this.pushBanner('بمب‌افکن اتمی به پرواز درآمد!', 'هشدار انفجار فوق‌سنگین', '#fde047', 2.4);
      }
      this.pushNotification(
        count > 1 ? `شلیک همزمان ${count} بمب ${def.name} آغاز شد!` : `بمب ${def.name} شلیک شد!`,
        def.accentHex
      );
    } else if (!this.demoMode) {
      const targetOwner = this.tiles[tileIndex(tx, ty)]?.owner ?? 0;
      const targetLabel =
        targetOwner === this.localFactionId
          ? 'به سمت قلمرو شما'
          : targetOwner !== 0 && targetOwner !== fid
          ? `به سمت ${this.factionNames[targetOwner] || FACTIONS[targetOwner].name}`
          : '';
      this.pushNotification(
        `هشدار! ${FACTIONS[fid].name} ${count > 1 ? `${count} بمب` : 'بمب'} ${def.name} ${targetLabel} شلیک کرد!`,
        targetOwner === this.localFactionId ? '#fca5a5' : '#fde68a'
      );
    }
    return true;
  }

  public launchAttack(attacker: FactionId, targetX: number, targetY: number, ratio: number): boolean {
    if (!inBounds(targetX, targetY)) return false;
    const f = this.factions[attacker];
    if (!f.alive || f.troops < 10) return false;
    const targetTile = this.tiles[tileIndex(targetX, targetY)];
    if (targetTile.terrain === 'water' || targetTile.owner === attacker) return false;
    if (f.allies[targetTile.owner] && f.allies[targetTile.owner]! > 0) return false;

    const sendTroops = Math.max(8, Math.floor(f.troops * Math.max(0.08, Math.min(0.95, ratio))));
    if (sendTroops > f.troops) return false;

    const defender = targetTile.owner;
    const isBorder = bordersFaction(this.tiles, targetX, targetY, attacker);

    // Find friendly frontier tiles bordering defender (land assault)
    const frontier: number[] = [];
    if (isBorder) {
      frontier.push(tileIndex(targetX, targetY));
    } else {
      // Collect any tiles of defender bordering attacker
      for (const t of this.tiles) {
        if (t.owner === defender && t.terrain !== 'water' && bordersFaction(this.tiles, t.x, t.y, attacker)) {
          frontier.push(tileIndex(t.x, t.y));
        }
      }
    }

    if (frontier.length > 0) {
      f.troops -= sendTroops;
      // Prioritize tiles nearest click target
      frontier.sort((ia, ib) => {
        const a = this.tiles[ia];
        const b = this.tiles[ib];
        return Math.hypot(a.x - targetX, a.y - targetY) - Math.hypot(b.x - targetX, b.y - targetY);
      });
      // Spawn marching assault column from the nearest BARRACKS (or frontline if no barracks)!
      const frontTile = this.tiles[frontier[0]];
      const barracks = findNearestBarracks(this.tiles, attacker, frontTile.x, frontTile.y);
      const src = barracks ?? this.findNeighborOwned(frontTile.x, frontTile.y, attacker);

      this.attacks.push({
        id: this.nextId++,
        attacker,
        defender,
        troops: sendTroops,
        initialTroops: sendTroops,
        frontier: frontier.slice(0, 32),
        isNaval: false,
        originX: (src ? src.x : frontTile.x) + 0.5,
        originY: (src ? src.y : frontTile.y) + 0.5,
        targetX,
        targetY,
        accum: 0,
        tickInterval:
          (defender === 0 ? 0.08 : 0.105) * (attacker === 1 && this.unlockedTechs.has('artillery') ? 0.78 : 1.0),
      });
      if (src) {
        const kind =
          sendTroops >= 130
            ? 'tank'
            : sendTroops >= 85
            ? 'artillery'
            : sendTroops >= 55
            ? 'apc'
            : sendTroops >= 32
            ? 'bazooka'
            : 'soldier';
        this.units.push({
          id: this.nextId++,
          kind,
          owner: attacker,
          x: src.x + 0.5,
          y: src.y + 0.5,
          startX: src.x + 0.5,
          startY: src.y + 0.5,
          targetX: frontTile.x + 0.5,
          targetY: frontTile.y + 0.5,
          progress: 0,
          speed: barracks ? 4.8 : 3.4,
          facingLeft: frontTile.x < src.x,
        });
      }
      // Check if defender has stationed border garrisons ready to auto-counterattack!
      this.triggerNearbyGarrisons(defender, attacker, frontTile.x, frontTile.y);
      return true;
    }

    // No land border -> launch naval transport landing strictly over a connected WATER path!
    // Automatically snap interior island clicks to the nearest reachable coastal tile of that island.
    const shoreTarget = findNearestCoastNearTarget(this.tiles, targetX, targetY, attacker, 14);
    const landTargetX = shoreTarget ? shoreTarget.x : targetX;
    const landTargetY = shoreTarget ? shoreTarget.y : targetY;

    const launchCoast = findLaunchCoastTile(this.tiles, attacker, landTargetX, landTargetY);
    if (!launchCoast) {
      if (attacker === 1) {
        this.pushNotification('برای حمله دریایی به یک اسکله یا خط ساحلی نیاز دارید.', '#fde68a');
      }
      return false;
    }

    const startWater = findAdjacentWaterTile(this.tiles, launchCoast.x, launchCoast.y);
    const goalWater = findAdjacentWaterTile(this.tiles, landTargetX, landTargetY);
    const waterPath =
      startWater && goalWater
        ? findWaterPath(this.tiles, startWater.x, startWater.y, goalWater.x, goalWater.y)
        : null;

    if (!waterPath || waterPath.length === 0) {
      if (attacker === 1) {
        this.pushNotification('مسیر دریایی بین این دو نقطه وجود ندارد!', '#fde68a');
      }
      return false;
    }

    f.troops -= sendTroops;
    const baseSpeed = launchCoast.building === 'port' ? 5.2 : 3.6;
    const speed = attacker === 1 ? baseSpeed * HEROES[this.heroId].navalSpeedMult : baseSpeed;
    this.units.push({
      id: this.nextId++,
      kind: 'transport',
      owner: attacker,
      x: waterPath[0].x,
      y: waterPath[0].y,
      startX: waterPath[0].x,
      startY: waterPath[0].y,
      targetX: waterPath[waterPath.length - 1].x,
      targetY: waterPath[waterPath.length - 1].y,
      progress: 0,
      speed,
      facingLeft: waterPath[waterPath.length - 1].x < waterPath[0].x,
      path: waterPath,
      pathIndex: 0,
      payloadTroops: sendTroops,
      targetTileX: landTargetX,
      targetTileY: landTargetY,
    });
    if (attacker === this.localFactionId) {
      this.pushNotification('ناوگان آبی‌خاکی از مسیر دریایی اعزام شد!', '#7dd3fc');
    }
    return true;
  }

  /**
   * Dispatches troops directly to ANY reachable tile on the map by Tank (land path),
   * Ship (strict water path to any coast), or Airplane (airdrop paratroopers anywhere on land).
   */
  public dispatchTroops(
    fid: FactionId,
    targetX: number,
    targetY: number,
    ratio: number,
    mode: DeployMode,
    aircraftType?: AircraftType
  ): boolean {
    const f = this.factions[fid];
    if (!f.alive || !inBounds(targetX, targetY)) return false;

    const rawTarget = this.tiles[tileIndex(targetX, targetY)];
    const acType: AircraftType =
      mode === 'air'
        ? (aircraftType ?? (fid === this.localFactionId ? this.selectedAircraftType : 'transport'))
        : 'transport';
    const acDef = AIRCRAFT_TYPES[acType];
    const needsTroops = mode !== 'air' || acDef.usesTroops;

    if (needsTroops) {
      const minTroops = 16;
      if (f.troops < minTroops) {
        if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
          this.pushNotification('برای اعزام نیرو حداقل ۱۶ سرباز لازم است.', '#fca5a5');
        }
        return false;
      }
    }

    const goldCost = this.getDeployCost(fid, mode, acType);
    if (f.gold < goldCost) {
      if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
        const label = mode === 'air' ? acDef.name : DEPLOY_MODES[mode].name;
        this.pushNotification(`برای اعزام با ${label} به ${goldCost} طلا نیاز دارید.`, '#fca5a5');
      }
      return false;
    }

    const safeRatio = Math.max(0.1, Math.min(0.95, ratio));
    const sendTroops = needsTroops
      ? Math.max(12, Math.min(Math.floor(f.troops - 4), Math.floor(f.troops * safeRatio)))
      : 0;
    if (needsTroops && sendTroops < 10) return false;

    // Break truce if intentionally dispatching onto an ally's territory
    const checkBreakAlly = (owner: FactionId) => {
      if (owner !== 0 && owner !== fid && f.allies[owner] && f.allies[owner]! > 0) {
        delete f.allies[owner];
        delete this.factions[owner].allies[fid];
        if (fid === this.localFactionId || owner === this.localFactionId) {
          this.pushNotification(`اتحاد با ${this.factionNames[owner]} شکسته شد!`, '#fca5a5');
        }
      }
    };

    if (mode === 'tank') {
      if (rawTarget.terrain === 'water') {
        if (fid === this.localFactionId) {
          this.pushNotification('تانک فقط روی خشکی حرکت می‌کند! از کشتی یا هواپیما استفاده کنید.', '#fde68a');
        }
        return false;
      }
      const launch = findBestLandLaunchTile(this.tiles, fid, targetX, targetY);
      if (!launch) return false;
      const landPath = findLandPath(this.tiles, launch.x, launch.y, targetX, targetY);
      if (!landPath || landPath.length === 0) {
        if (fid === this.localFactionId) {
          this.pushNotification('مسیر زمینی ندارد! از هواپیما یا کشتی استفاده کنید.', '#fde68a');
        }
        return false;
      }
      checkBreakAlly(rawTarget.owner);
      f.troops -= sendTroops;
      f.gold -= goldCost;
      this.units.push({
        id: this.nextId++,
        kind: 'tank',
        owner: fid,
        x: landPath[0].x,
        y: landPath[0].y,
        startX: landPath[0].x,
        startY: landPath[0].y,
        targetX: landPath[landPath.length - 1].x,
        targetY: landPath[landPath.length - 1].y,
        progress: 0,
        speed: DEPLOY_MODES.tank.speed,
        facingLeft: targetX < launch.x,
        path: landPath,
        pathIndex: 0,
        payloadTroops: sendTroops,
        targetTileX: targetX,
        targetTileY: targetY,
        deployMode: 'tank',
        reinforceGarrison: rawTarget.owner === fid,
        dustAccum: 0,
      });
      if (fid === this.localFactionId) {
        this.pushNotification(`ستون تانک با ${sendTroops} نیرو اعزام شد!`, '#63c74d');
      }
      return true;
    }

    if (mode === 'ship') {
      const shore = findAnyCoastNearTarget(this.tiles, targetX, targetY, 14);
      if (!shore) {
        if (fid === this.localFactionId) {
          this.pushNotification('نزدیک این نقطه ساحل قابل پیاده‌سازی وجود ندارد! از هواپیما استفاده کنید.', '#fde68a');
        }
        return false;
      }
      const launchCoast = findLaunchCoastTile(this.tiles, fid, shore.x, shore.y);
      if (!launchCoast) {
        if (fid === this.localFactionId) {
          this.pushNotification('برای اعزام دریایی به یک اسکله یا خط ساحلی نیاز دارید.', '#fde68a');
        }
        return false;
      }
      const startWater = findAdjacentWaterTile(this.tiles, launchCoast.x, launchCoast.y);
      const goalWater = findAdjacentWaterTile(this.tiles, shore.x, shore.y);
      const waterPath =
        startWater && goalWater
          ? findWaterPath(this.tiles, startWater.x, startWater.y, goalWater.x, goalWater.y)
          : null;
      if (!waterPath || waterPath.length === 0) {
        if (fid === this.localFactionId) {
          this.pushNotification('مسیر دریایی بین این دو نقطه وجود ندارد!', '#fde68a');
        }
        return false;
      }
      checkBreakAlly(shore.owner);
      f.troops -= sendTroops;
      f.gold -= goldCost;
      const hero = HEROES[this.factionHeroes[fid] ?? 'iron'];
      const baseSpeed = launchCoast.building === 'port' ? 5.6 : 4.2;
      this.units.push({
        id: this.nextId++,
        kind: 'transport',
        owner: fid,
        x: waterPath[0].x,
        y: waterPath[0].y,
        startX: waterPath[0].x,
        startY: waterPath[0].y,
        targetX: waterPath[waterPath.length - 1].x,
        targetY: waterPath[waterPath.length - 1].y,
        progress: 0,
        speed: baseSpeed * hero.navalSpeedMult,
        facingLeft: shore.x < launchCoast.x,
        path: waterPath,
        pathIndex: 0,
        payloadTroops: sendTroops,
        targetTileX: shore.x,
        targetTileY: shore.y,
        deployMode: 'ship',
        reinforceGarrison: shore.owner === fid,
      });
      if (fid === this.localFactionId) {
        this.pushNotification(`کشتی ترابری با ${sendTroops} نیرو به ساحل اعزام شد!`, '#7dd3fc');
      }
      return true;
    }

    // mode === 'air' -> 4 distinct aircraft: transport, fighter, gunship, stealth!
    if (rawTarget.terrain === 'water' && acDef.usesTroops) {
      if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
        this.pushNotification('چتربازان فقط روی خشکی فرود می‌آیند!', '#fde68a');
      }
      return false;
    }
    const launch = findBestAirLaunchTile(this.tiles, fid, targetX, targetY);
    if (!launch) {
      if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
        this.pushNotification('برای بلند کردن هواپیما ابتدا فرودگاه بسازید!', '#fca5a5');
      }
      return false;
    }
    if (acDef.usesTroops) {
      checkBreakAlly(rawTarget.owner);
      f.troops -= sendTroops;
    }
    f.gold -= goldCost;
    const hasSupersonic =
      this.factionTechs[fid].has('supersonic') ||
      (fid === this.localFactionId && this.unlockedTechs.has('supersonic'));
    const speedMult = hasSupersonic ? 1.25 : 1.0;
    this.units.push({
      id: this.nextId++,
      kind: acType === 'gunship' ? 'helicopter' : 'jet',
      aircraftType: acType,
      owner: fid,
      x: launch.x + 0.5,
      y: launch.y + 0.5,
      startX: launch.x + 0.5,
      startY: launch.y + 0.5,
      targetX: targetX + 0.5,
      targetY: targetY + 0.5,
      progress: 0,
      speed: acDef.speed * speedMult,
      facingLeft: targetX < launch.x,
      payloadTroops: acDef.usesTroops ? sendTroops : undefined,
      targetTileX: targetX,
      targetTileY: targetY,
      deployMode: 'air',
      loiterTimer: acDef.loiterSec > 0 ? acDef.loiterSec : undefined,
      orbitAngle: acDef.loiterSec > 0 ? Math.atan2(launch.y - targetY, launch.x - targetX) : undefined,
      fireCooldown: acDef.loiterSec > 0 ? 0.25 : undefined,
      reinforceGarrison: acDef.usesTroops ? rawTarget.owner === fid : false,
      dustAccum: 0,
      hp: acType === 'gunship' ? 85 : acType === 'fighter' ? 60 : acType === 'stealth' ? 50 : 45,
    });
    if (fid === this.localFactionId && !this.serverControlled && !this.demoMode) {
      const msg =
        acType === 'fighter'
          ? 'جنگنده رهگیر به منطقه گشت اعزام شد!'
          : acType === 'gunship'
          ? 'بالگرد تهاجمی برای پشتیبانی هوایی پرواز کرد!'
          : acType === 'stealth'
          ? `بمب‌افکن پنهان‌کار با ${sendTroops} چترباز و بمب دقیق اعزام شد!`
          : `هواپیمای ترابری با ${sendTroops} چترباز پرواز کرد!`;
      this.pushNotification(msg, acDef.accentHex);
    }
    return true;
  }

  private resolveDeploymentLanding(
    owner: FactionId,
    tx: number,
    ty: number,
    troops: number,
    mode: DeployMode
  ) {
    if (!inBounds(tx, ty) || !this.factions[owner].alive) return;
    const tIdx = tileIndex(tx, ty);
    const tile = this.tiles[tIdx];
    if (tile.terrain === 'water') return;

    // Claim any supply crate right under the landing zone!
    const crate = this.supplyCrates.find((c) => Math.hypot(c.x - tx, c.y - ty) <= 1.5);
    if (crate) {
      this.claimSupplyCrate(crate.id, owner);
    }

    const burstColor = DEPLOY_MODES[mode].accentHex;
    this.shockwaves.push({
      x: tx + 0.5,
      y: ty + 0.5,
      radius: 0.2,
      maxRadius: 2.1,
      color: burstColor,
      life: 0.45,
      maxLife: 0.45,
    });
    for (let p = 0; p < 12; p++) {
      this.spawnParticle(
        tx + 0.5,
        ty + 0.5,
        (Math.random() - 0.5) * 2.8,
        (Math.random() - 0.5) * 2.8,
        p % 2 === 0 ? burstColor : '#ffffff',
        0.16,
        0.42
      );
    }

    if (tile.owner === owner) {
      // Friendly landing: reinforce frontline garrison & return remainder to active pool
      const toGarrison = Math.round(troops * 0.65);
      const toPool = troops - toGarrison;
      tile.garrisonTroops += toGarrison;
      this.factions[owner].troops = Math.min(this.factions[owner].maxTroops, this.factions[owner].troops + toPool);
      tile.defenseBonus = computeTileDefenseBonus(tile);
      if (owner === this.localFactionId) {
        this.addFloatingText(tx + 0.5, ty + 0.1, `+${troops} پشتیبانی`, burstColor);
      }
      return;
    }

    // Tanks & coastal ships deal heavy siege damage directly against enemy border walls!
    if (tile.hasWall && tile.wallHp > 0 && tile.owner !== owner && mode !== 'air') {
      const wallDmg = mode === 'tank' ? 75 + Math.round(troops * 0.8) : 45 + Math.round(troops * 0.4);
      const broke = damageWall(tile, wallDmg);
      if (!this.demoMode) {
        this.addFloatingText(tx + 0.5, ty - 0.15, broke ? 'دیوار فروریخت!' : `تخریب دیوار -${Math.round(wallDmg)}`, '#feae34');
        if (!this.serverControlled) sound.playExplosion();
        this.trauma = Math.min(1, this.trauma + (broke ? 0.35 : 0.18));
      }
      for (let p = 0; p < (broke ? 16 : 9); p++) {
        this.spawnParticle(
          tx + 0.5,
          ty + 0.5,
          (Math.random() - 0.5) * 3.8,
          (Math.random() - 0.5) * 3.8 - 0.6,
          p % 2 === 0 ? '#94a3b8' : '#feae34',
          0.18,
          0.48
        );
      }
      if (!broke) {
        return;
      }
      troops = Math.max(8, Math.round(troops * 0.78));
    }

    // Enemy or neutral landing: establish immediate foothold capture wave (isNaval allows non-adjacent beachhead!)
    this.attacks.push({
      id: this.nextId++,
      attacker: owner,
      defender: tile.owner,
      troops,
      initialTroops: troops,
      frontier: [tIdx],
      isNaval: true,
      originX: tx + 0.5,
      originY: ty + 0.5,
      targetX: tx,
      targetY: ty,
      accum: mode === 'tank' ? 0.08 : 0.095,
      tickInterval: mode === 'tank' ? 0.08 : 0.095,
    });
    if (tile.owner !== 0) {
      this.triggerNearbyGarrisons(tile.owner, owner, tx, ty);
    }
    if (owner === this.localFactionId) {
      this.addFloatingText(
        tx + 0.5,
        ty + 0.1,
        mode === 'air' ? 'فرود چترباز!' : mode === 'tank' ? 'حمله زرهی!' : 'پیاده‌سازی!',
        burstColor
      );
    }
  }

  private findNeighborOwned(x: number, y: number, fid: FactionId): Tile | null {
    for (const [dx, dy] of NEIGHBORS_4) {
      const nx = x + dx;
      const ny = y + dy;
      if (inBounds(nx, ny) && this.tiles[tileIndex(nx, ny)].owner === fid) {
        return this.tiles[tileIndex(nx, ny)];
      }
    }
    return null;
  }

  /**
   * Main fixed/clamped step function called from requestAnimationFrame.
   */
  public step(rawDt: number) {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    // Camera shake & screen flash decay in real time even during hitstop
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.8);
    this.updateParticles(dt);

    if (this.phase === 'paused' || this.phase === 'victory' || this.phase === 'defeat') {
      return;
    }

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      return;
    }

    // Apply player game speed multiplier (1x / 2x / 3x) cleanly to simulation time
    const simDt = dt * (this.phase === 'playing' && !this.isMultiplayer ? this.speedMultiplier : 1);
    this.elapsed += simDt;
    if (this.heroCooldown > 0) {
      this.heroCooldown = Math.max(0, this.heroCooldown - simDt);
    }
    for (const fid of PLAYABLE_FACTIONS) {
      if (this.factionCooldowns[fid] > 0) {
        this.factionCooldowns[fid] = Math.max(0, this.factionCooldowns[fid] - simDt);
      }
    }

    // Dynamic weather cycling (in server or solo mode)
    if (!this.isMultiplayer || this.serverControlled) {
      this.weatherTimer -= simDt;
      if (this.weatherTimer <= 0) {
        this.cycleWeather();
      }
      // Random world events (Gold Rush, Global Surge, Supply Storm, Radar Jam)
      if (!this.demoMode && this.phase === 'playing') {
        this.nextEventTimer -= simDt;
        if (this.nextEventTimer <= 0) {
          this.nextEventTimer = 36 + Math.random() * 14;
          this.triggerWorldEvent();
        }
      }
    }

    // Active world event countdown
    if (this.activeEvent) {
      this.activeEvent.remaining -= simDt;
      if (this.activeEvent.remaining <= 0) {
        this.activeEvent = null;
      }
    }

    // Decay tactical map pings
    for (let i = this.pings.length - 1; i >= 0; i--) {
      this.pings[i].life -= dt;
      if (this.pings[i].life <= 0) this.pings.splice(i, 1);
    }

    // Conquest combo timer decay
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
      }
    }

    // Event banner decay
    if (this.eventBanner) {
      this.eventBanner.life -= dt;
      if (this.eventBanner.life <= 0) this.eventBanner = null;
    }

    // Update expanding shockwaves & AA flak tracers in real visual time
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
      } else {
        sw.radius = sw.maxRadius * (1 - sw.life / sw.maxLife);
      }
    }
    for (let i = this.flakTracers.length - 1; i >= 0; i--) {
      const ft = this.flakTracers[i];
      ft.life -= dt;
      if (ft.life <= 0) this.flakTracers.splice(i, 1);
    }

    // Ambient industrial smoke from active factories (uses zero-GC pool!)
    this.smokeAccum += dt;
    if (this.smokeAccum >= 0.45) {
      this.smokeAccum = 0;
      for (const t of this.tiles) {
        if (t.building === 'factory' && t.owner !== 0 && Math.random() < 0.4) {
          this.spawnParticle(
            t.x + 0.55,
            t.y + 0.15,
            0.18 + Math.random() * 0.15,
            -0.6 - Math.random() * 0.35,
            'rgba(226, 232, 240, 0.7)',
            0.18,
            1.1
          );
        } else if (t.building === 'silo' && t.owner === 1 && Math.random() < 0.25) {
          this.spawnParticle(
            t.x + 0.5,
            t.y + 0.2,
            (Math.random() - 0.5) * 0.2,
            -0.35,
            '#feae34',
            0.11,
            0.65
          );
        }
      }
    }

    // Supply crate drops & updates
    this.updateSupplyCrates(simDt);

    // Decay tile flash, craters, napalm fire, and EMP stun timers
    for (const t of this.tiles) {
      if (t.captureFlash > 0) t.captureFlash = Math.max(0, t.captureFlash - simDt * 3.5);
      if (t.craterTimer > 0) t.craterTimer = Math.max(0, t.craterTimer - simDt);
      if (t.fireTimer > 0) {
        t.fireTimer = Math.max(0, t.fireTimer - simDt);
        // Fire drains garrison troops & slowly scorches occupier
        if (t.garrisonTroops > 0) {
          t.garrisonTroops = Math.max(0, t.garrisonTroops - simDt * 5.5);
        }
        if (Math.random() < simDt * 1.4) {
          this.spawnParticle(
            t.x + 0.2 + Math.random() * 0.6,
            t.y + 0.2 + Math.random() * 0.6,
            (Math.random() - 0.5) * 0.4,
            -0.75 - Math.random() * 0.5,
            Math.random() < 0.5 ? '#ef4444' : '#feae34',
            0.16,
            0.42
          );
        }
      }
      if (t.empTimer > 0) t.empTimer = Math.max(0, t.empTimer - simDt);
    }

    // Decay alliance truce timers
    for (const fid of PLAYABLE_FACTIONS) {
      const f = this.factions[fid];
      for (const key of Object.keys(f.allies)) {
        const oid = Number(key) as FactionId;
        const left = (f.allies[oid] ?? 0) - simDt;
        if (left <= 0) {
          delete f.allies[oid];
          if (fid === 1 && !this.demoMode) {
            this.pushNotification(`پیمان اتحاد با ${FACTIONS[oid].name} به پایان رسید.`, '#fde68a');
          }
        } else {
          f.allies[oid] = left;
        }
      }
    }

    // Economy tick every 0.25s for crisp numbers & low CPU
    this.ecoAccum += simDt;
    if (this.ecoAccum >= 0.25) {
      const stepSec = this.ecoAccum;
      this.ecoAccum = 0;
      const goldMult = this.activeEvent?.kind === 'goldRush' ? 1.5 : 1.0;
      const growthMult = this.activeEvent?.kind === 'globalSurge' ? 1.35 : 1.0;
      recomputeFactionStats(this.tiles, this.factions, this.difficulty, this.heroId, this.factionHeroes, goldMult, growthMult);

      // Check for newly eliminated rival factions (epic fanfare + spoils!)
      if (!this.demoMode && this.phase === 'playing') {
        for (const bid of BOT_FACTIONS) {
          if (this.prevAliveState[bid] && !this.factions[bid].alive) {
            this.prevAliveState[bid] = false;
            this.eliminations++;
            const spoils = 120;
            this.factions[1].gold += spoils;
            this.trauma = Math.min(1, this.trauma + 0.72);
            this.hitstop = 0.06;
            this.flashAlpha = 0.3;
            this.shockwaves.push({
              x: this.factions[bid].hqX + 0.5,
              y: this.factions[bid].hqY + 0.5,
              radius: 0.4,
              maxRadius: 9,
              color: FACTIONS[bid].borderHex,
              life: 0.9,
              maxLife: 0.9,
            });
            sound.playElimination();
            this.pushBanner(
              `سقوط ${FACTIONS[bid].name}!`,
              `+${spoils} طلا غنیمت جنگی`,
              FACTIONS[bid].borderHex,
              3.0
            );
            this.pushNotification(`${FACTIONS[bid].name} حذف شد! +${spoils} طلا غنیمت گرفتید.`, '#feae34');
          }
        }
      }

      for (const fid of PLAYABLE_FACTIONS) {
        const f = this.factions[fid];
        if (!f.alive) continue;
        f.troops = Math.min(f.maxTroops, f.troops + f.troopsPerSec * stepSec);
        f.gold += f.goldPerSec * stepSec;
        if (f.troops > f.peakTroops) f.peakTroops = f.troops;
      }

      if (!this.demoMode && this.totalLandTiles > 0) {
        const share = (this.factions[1].tilesOwned / this.totalLandTiles) * 100;
        this.saveBestShare(share);
      }
    }

    // Trade & patrol ships spawning from ports
    this.tradeSpawnAccum += simDt;
    if (this.tradeSpawnAccum >= 5.5) {
      this.tradeSpawnAccum = 0;
      this.spawnPortShips();
    }

    // Resolve active ground/beachhead attacks
    this.updateAttacks(simDt);

    // Move animated sprites (soldiers, tanks, boats, warships)
    this.updateUnits(simDt);

    // Drain staggered multi-missile salvo queue
    for (let i = this.pendingMissiles.length - 1; i >= 0; i--) {
      const pm = this.pendingMissiles[i];
      pm.delay -= simDt;
      if (pm.delay <= 0) {
        if (this.factions[pm.owner].alive) {
          this.fireMissileInternal(pm.owner, pm.startX, pm.startY, pm.targetX, pm.targetY, pm.bombType);
        }
        this.pendingMissiles.splice(i, 1);
      }
    }

    // Synchronized bomber jets + falling bombs + AA flak turret interception + crashing wreckage!
    this.updateMissiles(simDt);
    this.updateAirDefense(simDt);
    this.updateWrecksAndSams(simDt);

    // AI Bot Decisions
    this.updateBots(simDt);

    // Decay floating text & notifications
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y -= dt * 0.9;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
    for (let i = this.notifications.length - 1; i >= 0; i--) {
      this.notifications[i].life -= dt;
      if (this.notifications[i].life <= 0) this.notifications.splice(i, 1);
    }

    // Check Victory / Defeat (only in real game, demo auto-resets if dominated!)
    if (this.demoMode) {
      const aliveCount = PLAYABLE_FACTIONS.filter((id) => this.factions[id].alive).length;
      const leaderShare = Math.max(...PLAYABLE_FACTIONS.map((id) => this.factions[id].tilesOwned)) / Math.max(1, this.totalLandTiles);
      if (aliveCount <= 1 || leaderShare >= 0.72 || this.elapsed > 140) {
        this.loadWorld(this.mapId, this.difficulty, true);
      }
    } else if (this.phase === 'playing') {
      const outcome = evaluateMatchOutcome(this.factions, this.totalLandTiles);
      if (outcome === 'victory') {
        this.finalizeMatch(true);
        sound.playVictory();
        this.setPhase('victory');
      } else if (outcome === 'defeat') {
        this.finalizeMatch(false);
        sound.playDefeat();
        this.setPhase('defeat');
      }
    }
  }

  public spawnSupplyCrate(forcedTile?: Tile): SupplyCrate | null {
    let target = forcedTile ?? null;
    if (!target) {
      // Pick an open neutral or contested land tile away from map edges
      const candidates = this.tiles.filter(
        (t) =>
          t.terrain === 'grass' &&
          t.building === null &&
          t.x >= 10 &&
          t.x <= MAP_WIDTH - 11 &&
          t.y >= 8 &&
          t.y <= MAP_HEIGHT - 9 &&
          !this.supplyCrates.some((c) => Math.hypot(c.x - t.x, c.y - t.y) < 12)
      );
      const neutralFirst = candidates.filter((t) => t.owner === 0);
      const pool = neutralFirst.length > 0 ? neutralFirst : candidates;
      if (pool.length === 0) return null;
      target = pool[Math.floor(Math.random() * pool.length)];
    }

    const roll = Math.random();
    const kind: SupplyCrateKind = roll < 0.42 ? 'gold' : roll < 0.78 ? 'troops' : 'airstrike';
    const crate: SupplyCrate = {
      id: this.nextId++,
      x: target.x,
      y: target.y,
      kind,
      dropProgress: 0,
      ttl: 55,
      pulsePhase: 0,
    };
    this.supplyCrates.push(crate);

    if (!this.demoMode) {
      sound.playCrateSpawn();
      const label = kind === 'gold' ? 'طلای فراوان' : kind === 'troops' ? 'نیروی کمکی' : 'بمباران رایگان';
      this.pushBanner('محموله امدادی فرود آمد!', `${label} · سریع‌تر تصرف کنید`, '#feae34', 2.4);
      this.pushNotification(`محموله امدادی (${label}) در نقشه فرود آمد!`, '#feae34');
    }
    return crate;
  }

  public claimSupplyCrate(crateId: number, fid: FactionId): boolean {
    const idx = this.supplyCrates.findIndex((c) => c.id === crateId);
    if (idx === -1) return false;
    const crate = this.supplyCrates[idx];
    this.supplyCrates.splice(idx, 1);
    const f = this.factions[fid];
    if (!f.alive) return false;

    if (crate.kind === 'gold') {
      const reward = 70;
      f.gold += reward;
      if (fid === 1) this.addFloatingText(crate.x + 0.5, crate.y, `+${reward} طلا!`, '#feae34');
    } else if (crate.kind === 'troops') {
      const reward = 100;
      f.troops = Math.min(f.maxTroops, f.troops + reward);
      if (fid === 1) this.addFloatingText(crate.x + 0.5, crate.y, `+${reward} نیرو!`, '#63c74d');
    } else {
      // Free tactical airstrike on strongest non-allied enemy!
      let strongest: FactionId | null = null;
      let maxTiles = -1;
      for (const oid of PLAYABLE_FACTIONS) {
        if (oid === fid || !this.factions[oid].alive) continue;
        if (f.allies[oid] && f.allies[oid]! > 0) continue;
        if (this.factions[oid].tilesOwned > maxTiles) {
          maxTiles = this.factions[oid].tilesOwned;
          strongest = oid;
        }
      }
      if (strongest) {
        this.pendingMissiles.push({
          owner: fid,
          bombType: 'tactical',
          startX: crate.x,
          startY: crate.y,
          targetX: this.factions[strongest].hqX,
          targetY: this.factions[strongest].hqY,
          delay: 0,
        });
        if (fid === 1) {
          this.addFloatingText(crate.x + 0.5, crate.y, 'بمباران رایگان!', '#e43b44');
          sound.playMissileLaunch();
        }
      } else {
        f.gold += 60;
      }
    }

    this.shockwaves.push({
      x: crate.x + 0.5,
      y: crate.y + 0.5,
      radius: 0.2,
      maxRadius: 4.5,
      color: '#feae34',
      life: 0.55,
      maxLife: 0.55,
    });
    for (let k = 0; k < 14; k++) {
      const a = (Math.PI * 2 * k) / 14;
      this.spawnParticle(crate.x + 0.5, crate.y + 0.5, Math.cos(a) * 2.8, Math.sin(a) * 2.8, '#feae34', 0.16, 0.5);
    }

    if (fid === 1 && !this.demoMode) {
      this.cratesClaimed++;
      sound.playCrateClaim();
      this.pushNotification('محموله امدادی توسط شما تصاحب شد!', '#86efac');
    }
    return true;
  }

  private updateSupplyCrates(dt: number) {
    this.nextCrateTimer -= dt;
    if (this.nextCrateTimer <= 0 && this.supplyCrates.length < 2) {
      this.nextCrateTimer = CRATE_INTERVAL_SEC;
      this.spawnSupplyCrate();
    }

    for (let i = this.supplyCrates.length - 1; i >= 0; i--) {
      const c = this.supplyCrates[i];
      c.pulsePhase += dt * 4.5;
      if (c.dropProgress < 1) {
        c.dropProgress = Math.min(1, c.dropProgress + dt * 0.55);
      } else {
        c.ttl -= dt;
        if (c.ttl <= 0) {
          this.supplyCrates.splice(i, 1);
          continue;
        }
      }
    }
  }

  private finalizeMatch(won: boolean) {
    const peakSharePct = this.totalLandTiles > 0 ? (this.factions[1].peakTiles / this.totalLandTiles) * 100 : 0;
    const summaryInput = {
      won,
      elapsedSec: this.elapsed,
      captures: this.factions[1].capturesCount,
      cratesClaimed: this.cratesClaimed,
      eliminations: this.eliminations,
      missilesLaunched: this.factions[1].missilesLaunched,
      peakSharePct,
      bestCombo: this.bestCombo,
      difficulty: this.difficulty,
    };

    const xpGain = computeMatchXp(summaryInput);
    const medals = evaluateMedals(summaryInput);
    this.lastXpGain = xpGain;
    this.lastMedals = medals;

    this.career.matches++;
    this.career.xp += xpGain;
    this.career.totalCrates += this.cratesClaimed;
    this.career.totalEliminations += this.eliminations;
    if (peakSharePct > this.career.bestShare) {
      this.career.bestShare = Math.round(peakSharePct);
      this.bestShare = Math.max(this.bestShare, this.career.bestShare);
    }
    if (won) {
      this.career.wins++;
      this.career.winStreak++;
      if (this.career.winStreak > this.career.bestStreak) {
        this.career.bestStreak = this.career.winStreak;
      }
      if (this.career.bestWinTimeSec === null || this.elapsed < this.career.bestWinTimeSec) {
        this.career.bestWinTimeSec = Math.round(this.elapsed);
      }
    } else {
      this.career.winStreak = 0;
    }
    saveCareerProfile(this.career);
  }

  private spawnPortShips() {
    const allPorts: Tile[] = this.tiles.filter((t) => t.building === 'port' && t.owner !== 0);
    if (allPorts.length === 0) return;

    for (const fid of PLAYABLE_FACTIONS) {
      const f = this.factions[fid];
      if (!f.alive || f.ports <= 0) continue;
      const myPorts = allPorts.filter((p) => p.owner === fid);
      const srcPort = myPorts[Math.floor(Math.random() * myPorts.length)];
      if (!srcPort) continue;

      const activeShips = this.units.filter(
        (u) => u.owner === fid && (u.kind === 'trade' || u.kind === 'warship')
      ).length;
      if (activeShips >= Math.min(4, f.ports + 1)) continue;

      const startWater = findAdjacentWaterTile(this.tiles, srcPort.x, srcPort.y);
      if (!startWater) continue;

      // Pick a reachable water-connected target port or enemy coast
      const candidates = allPorts.filter((p) => p.owner !== fid);
      const coastalFallback = this.findCoastalTarget(fid);
      const targets = coastalFallback ? [...candidates, coastalFallback] : candidates;

      let chosenPath: Array<{ x: number; y: number }> | null = null;
      for (const cand of targets) {
        const gw = findAdjacentWaterTile(this.tiles, cand.x, cand.y);
        if (!gw) continue;
        const p = findWaterPath(this.tiles, startWater.x, startWater.y, gw.x, gw.y);
        if (p && p.length >= 2) {
          chosenPath = p;
          break;
        }
      }
      if (!chosenPath) continue; // Strictly never launch a ship over dry land!

      const isWarship =
        Math.random() < 0.35 &&
        this.units.filter((u) => u.owner === fid && u.kind === 'warship').length < 2;
      const baseSpeed = isWarship ? 2.1 : 2.6;
      const speed = fid === 1 ? baseSpeed * HEROES[this.heroId].navalSpeedMult : baseSpeed;

      this.units.push({
        id: this.nextId++,
        kind: isWarship ? 'warship' : 'trade',
        owner: fid,
        x: chosenPath[0].x,
        y: chosenPath[0].y,
        startX: chosenPath[0].x,
        startY: chosenPath[0].y,
        targetX: chosenPath[chosenPath.length - 1].x,
        targetY: chosenPath[chosenPath.length - 1].y,
        progress: 0,
        speed,
        facingLeft: chosenPath[chosenPath.length - 1].x < chosenPath[0].x,
        path: chosenPath,
        pathIndex: 0,
        fireCooldown: 1.5,
      });
    }
  }

  private findCoastalTarget(excludeOwner: FactionId): Tile | null {
    const candidates = this.tiles.filter(
      (t) => t.terrain !== 'water' && t.owner !== 0 && t.owner !== excludeOwner && isCoastalTile(this.tiles, t.x, t.y)
    );
    if (candidates.length === 0) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private updateAttacks(dt: number) {
    for (let i = this.attacks.length - 1; i >= 0; i--) {
      const atk = this.attacks[i];
      if (!this.factions[atk.attacker].alive || atk.troops <= 1 || atk.frontier.length === 0) {
        // Return surviving troops to attacker
        if (this.factions[atk.attacker].alive && atk.troops > 0) {
          this.factions[atk.attacker].troops = Math.min(
            this.factions[atk.attacker].maxTroops,
            this.factions[atk.attacker].troops + atk.troops
          );
        }
        this.attacks.splice(i, 1);
        continue;
      }

      atk.accum += dt;
      while (atk.accum >= atk.tickInterval && atk.troops > 1 && atk.frontier.length > 0) {
        atk.accum -= atk.tickInterval;

        // Capture 1-3 tiles per tick depending on wave size for snappy OpenFront flow
        const burst = atk.troops > 180 ? 3 : atk.troops > 70 ? 2 : 1;
        for (let b = 0; b < burst && atk.frontier.length > 0 && atk.troops > 1; b++) {
          const nextIdx = atk.frontier.shift()!;
          const tile = this.tiles[nextIdx];
          if (tile.terrain === 'water' || tile.owner === atk.attacker) continue;

          // Verify we're still adjacent or this is a beachhead wave
          const wasNaval = atk.isNaval;
          if (!wasNaval && !bordersFaction(this.tiles, tile.x, tile.y, atk.attacker)) {
            continue;
          }
          atk.isNaval = false; // subsequent expansions must spread adjacently

          const defOwner = tile.owner;
          // Skip allied defender cleanly if truce started mid-attack
          if (defOwner !== 0 && this.factions[atk.attacker].allies[defOwner] && this.factions[atk.attacker].allies[defOwner]! > 0) {
            continue;
          }
          const defState = defOwner !== 0 ? this.factions[defOwner] : null;
          const atkArtillery =
            this.factionTechs[atk.attacker].has('artillery') ||
            (atk.attacker === this.localFactionId && this.unlockedTechs.has('artillery'));
          const defArmor =
            defOwner !== 0 &&
            (this.factionTechs[defOwner].has('armor') ||
              (defOwner === this.localFactionId && this.unlockedTechs.has('armor')));
          const auraBonus = defOwner !== 0 ? computeDefenseAuraBonus(this.tiles, tile.x, tile.y, defOwner) : 0;
          const baseTileCost = computeCaptureCost(
            tile,
            atk.attacker,
            defState,
            this.factionHeroes[atk.attacker === 1 ? 1 : defOwner] ?? this.heroId,
            this.factions[atk.attacker].barracks,
            atkArtillery,
            defArmor
          );
          const cost = auraBonus > 0 ? baseTileCost * (1 + auraBonus * 0.55) : baseTileCost;

          // If target tile had stationed garrison troops, clash directly with them first!
          if (tile.garrisonTroops > 0) {
            const clash = Math.min(atk.troops, tile.garrisonTroops * 1.15);
            atk.troops -= clash;
            tile.garrisonTroops = Math.max(0, tile.garrisonTroops - clash * 0.9);
            tile.defenseBonus = computeTileDefenseBonus(tile);
            if (atk.troops <= 1) {
              break;
            }
          }

          // Fortified border wall blocks normal capture until breached by sustained troops, tanks, or missiles!
          if (tile.hasWall && tile.wallHp > 0 && defOwner !== atk.attacker) {
            const wallPower = Math.min(atk.troops, 44) * (atkArtillery ? 0.65 : 0.45) * (tile.empTimer > 0 ? 1.5 : 1.0);
            const siegeCost = Math.min(atk.troops, Math.max(14, wallPower * (defArmor ? 1.55 : 1.25)));
            atk.troops -= siegeCost;
            if (defState && defState.alive) {
              defState.troops = Math.max(0, defState.troops - wallPower * 0.25);
            }
            const broke = damageWall(tile, wallPower);
            for (let p = 0; p < (broke ? 14 : 6); p++) {
              this.spawnParticle(
                tile.x + 0.5,
                tile.y + 0.5,
                (Math.random() - 0.5) * (broke ? 3.8 : 2.2),
                (Math.random() - 0.5) * (broke ? 3.8 : 2.2) - 0.4,
                p % 2 === 0 ? '#cbd5e1' : '#f97316',
                broke ? 0.19 : 0.14,
                0.42
              );
            }
            if (!broke) {
              if (atk.troops > 1) {
                // Keep besieging the wall on the next tick until it breaks or wave exhausts
                atk.isNaval = wasNaval;
                atk.frontier.unshift(nextIdx);
              }
              if ((atk.attacker === this.localFactionId || defOwner === this.localFactionId) && !this.demoMode && Math.random() < 0.35) {
                this.addFloatingText(tile.x + 0.5, tile.y - 0.1, 'مقاومت دیوار!', '#cbd5e1');
              }
              break;
            }
            if (!this.demoMode) {
              this.addFloatingText(tile.x + 0.5, tile.y - 0.15, 'دیوار فروریخت!', '#feae34');
              this.shockwaves.push({
                x: tile.x + 0.5,
                y: tile.y + 0.5,
                radius: 0.2,
                maxRadius: 2.0,
                color: '#cbd5e1',
                life: 0.4,
                maxLife: 0.4,
              });
              if (defOwner === this.localFactionId) {
                this.pushNotification('یکی از دیوارهای مرزی شما فروریخت!', '#fca5a5');
                this.trauma = Math.min(1, this.trauma + 0.3);
              }
            }
          }

          if (atk.troops < cost) {
            if (defState && defState.alive) {
              defState.troops = Math.max(0, defState.troops - atk.troops * 0.45);
            }
            if (atk.attacker === this.localFactionId && !this.demoMode) {
              this.addFloatingText(tile.x + 0.5, tile.y, 'دفاع قوی!', '#fca5a5');
            }
            for (let p = 0; p < 5; p++) {
              this.spawnParticle(
                tile.x + 0.5,
                tile.y + 0.5,
                (Math.random() - 0.5) * 2.4,
                (Math.random() - 0.5) * 2.4,
                '#fca5a5',
                0.15,
                0.35
              );
            }
            atk.troops = 0;
            break;
          }

          atk.troops -= cost;
          if (defState && defState.alive) {
            defState.troops = Math.max(0, defState.troops - cost * 0.65);
          }

          // Capture tile!
          const wasBuilding = tile.building;
          tile.owner = atk.attacker;
          tile.garrisonTroops = 0;
          tile.hasWall = false;
          tile.wallHp = 0;
          tile.defenseBonus = computeTileDefenseBonus(tile);
          tile.captureFlash = 1.0;
          this.factions[atk.attacker].capturesCount++;

          // Claim any landed supply crate on this tile!
          const crateOnTile = this.supplyCrates.find((c) => c.dropProgress >= 0.9 && c.x === tile.x && c.y === tile.y);
          if (crateOnTile) {
            this.claimSupplyCrate(crateOnTile.id, atk.attacker);
          }

          // Conquest Combo momentum for player captures!
          let goldMult = 1.0;
          if (atk.attacker === this.localFactionId && !this.demoMode) {
            const prevMult = computeComboMultiplier(this.comboCount);
            this.comboCount++;
            this.comboTimer = COMBO_WINDOW_SEC;
            if (this.comboCount > this.bestCombo) this.bestCombo = this.comboCount;
            const nextMult = computeComboMultiplier(this.comboCount);
            goldMult = computeComboGoldBonus(nextMult);
            if (nextMult > prevMult && nextMult >= 2) {
              sound.playComboPing(nextMult);
              this.addFloatingText(tile.x + 0.5, tile.y - 0.35, `زنجیره ×${nextMult}!`, '#feae34');
              if (nextMult >= 3) {
                this.pushBanner(`زنجیره فتح ×${nextMult}!`, `+${Math.round((goldMult - 1) * 100)}٪ طلای غنیمت`, '#feae34', 1.8);
              }
            }
          }

          // Trigger border garrison counterattack if enemy breached near a friendly garrison
          if (defOwner !== 0) {
            this.triggerNearbyGarrisons(defOwner, atk.attacker, tile.x, tile.y);
          }

          // Capture gold bounty (boosted by conquest combo!)
          if (wasBuilding === 'city' || wasBuilding === 'factory' || wasBuilding === 'barracks' || wasBuilding === 'airport' || wasBuilding === 'port' || wasBuilding === 'hq') {
            const baseBounty = wasBuilding === 'hq' ? 45 : 18;
            const bounty = Math.round(baseBounty * goldMult);
            this.factions[atk.attacker].gold += bounty;
            if (atk.attacker === this.localFactionId) {
              this.addFloatingText(tile.x + 0.5, tile.y, `+${bounty} طلا`, '#feae34');
              if (wasBuilding === 'hq') {
                this.hitstop = 0.04;
                this.trauma = Math.min(1, this.trauma + 0.55);
                this.shockwaves.push({
                  x: tile.x + 0.5,
                  y: tile.y + 0.5,
                  radius: 0.3,
                  maxRadius: 5.5,
                  color: FACTIONS[atk.attacker].borderHex,
                  life: 0.65,
                  maxLife: 0.65,
                });
                sound.playElimination();
              }
            }
            // HQ lost? Demote it to a city so map looks authentic & reassign HQ
            if (wasBuilding === 'hq' && defState) {
              tile.building = 'city';
              tile.defenseBonus = computeTileDefenseBonus(tile);
              const fallback = this.tiles.find((t) => t.owner === defOwner && t.terrain !== 'water');
              if (fallback) {
                fallback.building = 'hq';
                defState.hqX = fallback.x;
                defState.hqY = fallback.y;
                fallback.defenseBonus = computeTileDefenseBonus(fallback);
              }
            }
          }

          if (atk.attacker === this.localFactionId && !this.demoMode && Math.random() < 0.32) {
            sound.playCapture();
          }

          // Crisp dust/faction/clash particles
          const clash = defOwner !== 0;
          for (let p = 0; p < (clash ? 5 : 3); p++) {
            this.spawnParticle(
              tile.x + 0.2 + Math.random() * 0.6,
              tile.y + 0.2 + Math.random() * 0.6,
              (Math.random() - 0.5) * (clash ? 2.8 : 1.8),
              (Math.random() - 0.5) * (clash ? 2.8 : 1.8) - 0.4,
              clash && p === 0 ? '#fef08a' : FACTIONS[atk.attacker].borderHex,
              clash && p === 0 ? 0.16 : 0.13,
              0.38
            );
          }

          // Visual unit advance every few captured tiles
          if (Math.random() < 0.18 && this.units.length < 85) {
            const uKind =
              atk.troops > 140 ? 'tank' : atk.troops > 60 ? 'bazooka' : 'soldier';
            this.units.push({
              id: this.nextId++,
              kind: uKind,
              owner: atk.attacker,
              x: tile.x + 0.5,
              y: tile.y + 0.5,
              startX: tile.x + 0.5,
              startY: tile.y + 0.5,
              targetX: tile.x + 0.5 + (Math.random() - 0.5) * 1.2,
              targetY: tile.y + 0.5 + (Math.random() - 0.5) * 1.2,
              progress: 0,
              speed: 2.2,
              facingLeft: Math.random() < 0.5,
            });
          }

          // Push neighboring target tiles of matching defender (avoiding allies!)
          for (const [dx, dy] of NEIGHBORS_4) {
            const nx = tile.x + dx;
            const ny = tile.y + dy;
            if (!inBounds(nx, ny)) continue;
            const nIdx = tileIndex(nx, ny);
            const nt = this.tiles[nIdx];
            if (nt.terrain === 'water' || nt.owner === atk.attacker) continue;
            if (nt.owner !== 0 && this.factions[atk.attacker].allies[nt.owner]) continue;
            if (atk.defender === 0 && nt.owner !== 0) continue;
            if (atk.defender !== 0 && nt.owner !== atk.defender) continue;
            if (!atk.frontier.includes(nIdx) && atk.frontier.length < 56) {
              atk.frontier.push(nIdx);
            }
          }
        }
      }
    }
  }

  private updateUnits(dt: number) {
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      let arrived = false;

      if (u.isParatrooper) {
        u.dropAltitude = (u.dropAltitude ?? 1) - dt * 1.1;
        if (u.dropAltitude <= 0) {
          if (u.payloadTroops && u.targetTileX !== undefined && u.targetTileY !== undefined) {
            this.resolveDeploymentLanding(u.owner, u.targetTileX, u.targetTileY, u.payloadTroops, 'air');
          }
          this.units.splice(i, 1);
        }
        continue;
      }

      // Loitering patrol aircraft: Fighter (AA interceptor) & Gunship (ground/wall striker)
      if (
        (u.kind === 'jet' || u.kind === 'helicopter') &&
        (u.aircraftType === 'fighter' || u.aircraftType === 'gunship') &&
        u.deployMode === 'air' &&
        u.loiterTimer !== undefined &&
        u.progress >= 1 &&
        u.targetTileX !== undefined &&
        u.targetTileY !== undefined
      ) {
        u.loiterTimer -= dt;
        const cx = u.targetTileX + 0.5;
        const cy = u.targetTileY + 0.5;
        const orbitR = u.aircraftType === 'fighter' ? 2.6 : 1.8;
        const angSpd = u.aircraftType === 'fighter' ? 2.3 : 1.45;
        const prevX = u.x;
        u.orbitAngle = (u.orbitAngle ?? 0) + angSpd * dt;
        u.x = cx + Math.cos(u.orbitAngle) * orbitR;
        u.y = cy + Math.sin(u.orbitAngle) * orbitR;
        if (Math.abs(u.x - prevX) > 0.005) u.facingLeft = u.x < prevX;

        u.dustAccum = (u.dustAccum ?? 0) + dt;
        if (u.dustAccum >= 0.06) {
          u.dustAccum = 0;
          this.spawnParticle(
            u.x,
            u.y,
            0,
            0,
            u.aircraftType === 'fighter' ? 'rgba(125, 211, 252, 0.58)' : 'rgba(251, 146, 60, 0.45)',
            0.12,
            0.34
          );
        }

        u.fireCooldown = (u.fireCooldown ?? 0.3) - dt;
        if (u.fireCooldown <= 0) {
          const allies = this.factions[u.owner].allies;
          if (u.aircraftType === 'fighter') {
            u.fireCooldown = 0.72;
            let shot = false;
            // Priority 1: Intercept incoming enemy bomber jets / missiles!
            for (const m of this.missiles) {
              if (m.owner === u.owner || m.bombDetonated || m.intercepted) continue;
              if (allies[m.owner] && allies[m.owner]! > 0) continue;
              const mPos = this.getJetWorldPos(m);
              if (Math.hypot(mPos.x - u.x, mPos.y - u.y) <= 6.8 && Math.hypot(mPos.x - cx, mPos.y - cy) <= 7.5) {
                this.flakTracers.push({
                  startX: u.x,
                  startY: u.y,
                  endX: mPos.x,
                  endY: mPos.y,
                  color: '#38bdf8',
                  life: 0.24,
                  maxLife: 0.24,
                  kind: 'fighter',
                });
                m.intercepted = true;
                m.bombDetonated = true;
                this.spawnFallingWreck(
                  m.owner,
                  'jet',
                  mPos.x,
                  mPos.y,
                  Math.cos(m.headingRad) * 4.2,
                  Math.sin(m.headingRad) * 4.2,
                  true,
                  BOMBS[m.bombType].name
                );
                this.shockwaves.push({
                  x: mPos.x,
                  y: mPos.y,
                  radius: 0.2,
                  maxRadius: 2.9,
                  color: '#38bdf8',
                  life: 0.42,
                  maxLife: 0.42,
                });
                if (!this.demoMode) {
                  this.addFloatingText(mPos.x, mPos.y - 0.35, 'شکار توسط جنگنده!', '#38bdf8');
                  if (!this.serverControlled) sound.playFlakShot();
                }
                shot = true;
                break;
              }
            }
            // Priority 2: Shoot down enemy aircraft & paratroopers!
            if (!shot) {
              for (let ei = this.units.length - 1; ei >= 0; ei--) {
                const e = this.units[ei];
                if (e === u || e.owner === u.owner || e.owner === 0) continue;
                if (allies[e.owner] && allies[e.owner]! > 0) continue;
                if (e.kind !== 'jet' && e.kind !== 'helicopter' && !e.isParatrooper) continue;
                if (Math.hypot(e.x - u.x, e.y - u.y) > 7.2) continue;
                this.flakTracers.push({
                  startX: u.x,
                  startY: u.y,
                  endX: e.x,
                  endY: e.y,
                  color: '#7dd3fc',
                  life: 0.22,
                  maxLife: 0.22,
                  kind: 'fighter',
                });
                for (let sp = 0; sp < 4; sp++) {
                  this.spawnParticle(
                    e.x,
                    e.y,
                    (Math.random() - 0.5) * 3.0,
                    (Math.random() - 0.5) * 3.0,
                    sp % 2 === 0 ? '#fde047' : '#38bdf8',
                    0.2,
                    0.35
                  );
                }
                if (e.kind === 'jet' || e.kind === 'helicopter') {
                  const dx = e.targetX - e.x;
                  const dy = e.targetY - e.y;
                  const mag = Math.max(0.1, Math.hypot(dx, dy));
                  this.spawnFallingWreck(
                    e.owner,
                    e.kind,
                    e.x,
                    e.y,
                    (dx / mag) * 3.2,
                    (dy / mag) * 3.2,
                    false,
                    AIRCRAFT_TYPES[e.aircraftType ?? 'transport'].name
                  );
                }
                this.units.splice(ei, 1);
                if (ei < i) i--;
                if (!this.demoMode) {
                  this.addFloatingText(e.x, e.y - 0.35, 'سرنگون شد!', '#38bdf8');
                  if (!this.serverControlled) sound.playFlakShot();
                }
                break;
              }
            }
          } else {
            // Gunship: fierce close-air-support! Twin autocannon bursts + Hellfire rockets
            // that shred attack waves, ground units, border walls, enemy buildings, and garrisons!
            u.fireCooldown = 0.5;
            u.gunshipSalvoCount = (u.gunshipSalvoCount ?? 0) + 1;
            const fireRocket = (tx: number, ty: number, color = '#f97316') => {
              this.samInterceptors.push({
                id: this.nextId++,
                owner: u.owner,
                startX: u.x,
                startY: u.y,
                targetX: tx,
                targetY: ty,
                progress: 0,
                duration: 0.22,
                color,
                smokeAccum: 0,
              });
              if (!this.demoMode && !this.serverControlled && u.owner === this.localFactionId) {
                sound.playSamLaunch();
              }
            };
            const burstImpact = (tx: number, ty: number, count: number, color = '#f97316') => {
              for (let k = 0; k < count; k++) {
                this.spawnParticle(
                  tx,
                  ty,
                  (Math.random() - 0.5) * 3.0,
                  (Math.random() - 0.5) * 3.0 - 0.4,
                  k % 2 === 0 ? color : k % 3 === 0 ? '#fef08a' : '#334155',
                  0.18 + Math.random() * 0.1,
                  0.36 + Math.random() * 0.18
                );
              }
            };
            const gunshipRadius = 7.8;
            const useRocketNow = u.gunshipSalvoCount % 2 === 1;
            let shot = false;

            // Priority 1: Shred active enemy attack waves marching near patrol zone
            for (const atk of this.attacks) {
              if (atk.attacker === u.owner || atk.troops <= 1) continue;
              if (allies[atk.attacker] && allies[atk.attacker]! > 0) continue;
              const tx = atk.targetX + 0.5;
              const ty = atk.targetY + 0.5;
              if (Math.hypot(tx - cx, ty - cy) > gunshipRadius) continue;

              const dmg = useRocketNow ? 28 : 18;
              atk.troops = Math.max(0, atk.troops - dmg);
              this.flakTracers.push({
                startX: u.x,
                startY: u.y,
                endX: tx,
                endY: ty,
                color: '#fbbf24',
                life: 0.24,
                maxLife: 0.24,
                kind: 'fighter',
              });
              if (useRocketNow) fireRocket(tx, ty);
              else if (!this.demoMode && !this.serverControlled && u.owner === this.localFactionId) sound.playFlakShot();
              burstImpact(tx, ty, useRocketNow ? 8 : 5);
              if (!this.demoMode) this.addFloatingText(tx, ty - 0.35, `-${dmg} بالگرد`, '#fb923c');
              shot = true;
              break;
            }

            // Priority 2: Hunt enemy ground units / tanks / APCs / transports
            if (!shot) {
              for (let ei = this.units.length - 1; ei >= 0; ei--) {
                const e = this.units[ei];
                if (e === u || e.owner === u.owner || e.owner === 0) continue;
                if (e.kind === 'jet' || e.kind === 'helicopter' || e.kind === 'trade') continue;
                if (allies[e.owner] && allies[e.owner]! > 0) continue;
                if (Math.hypot(e.x - cx, e.y - cy) > gunshipRadius) continue;

                this.flakTracers.push({
                  startX: u.x,
                  startY: u.y,
                  endX: e.x,
                  endY: e.y,
                  color: '#fbbf24',
                  life: 0.24,
                  maxLife: 0.24,
                  kind: 'fighter',
                });
                fireRocket(e.x, e.y);
                burstImpact(e.x, e.y, 7);

                let killed = false;
                if (typeof e.payloadTroops === 'number') {
                  e.payloadTroops -= 28;
                  if (e.payloadTroops <= 6) killed = true;
                } else {
                  e.hp = (e.hp ?? 30) - 36;
                  if (e.hp <= 0) killed = true;
                }
                if (killed) {
                  this.shockwaves.push({
                    x: e.x,
                    y: e.y,
                    radius: 0.15,
                    maxRadius: 2.0,
                    color: '#f97316',
                    life: 0.36,
                    maxLife: 0.36,
                  });
                  this.trauma = Math.min(1, this.trauma + 0.18);
                  this.units.splice(ei, 1);
                  if (ei < i) i--;
                }
                shot = true;
                break;
              }
            }

            // Priority 3: Demolish enemy border walls with twin Hellfire rockets!
            if (!shot) {
              for (const t of this.tiles) {
                if (!t.hasWall || t.wallHp <= 0 || t.owner === 0 || t.owner === u.owner) continue;
                if (allies[t.owner] && allies[t.owner]! > 0) continue;
                const tx = t.x + 0.5;
                const ty = t.y + 0.5;
                if (Math.hypot(tx - cx, ty - cy) > gunshipRadius) continue;

                const broke = damageWall(t, 42);
                t.craterTimer = Math.max(t.craterTimer, 10);
                this.flakTracers.push({
                  startX: u.x,
                  startY: u.y,
                  endX: tx,
                  endY: ty,
                  color: '#fb923c',
                  life: 0.24,
                  maxLife: 0.24,
                  kind: 'fighter',
                });
                fireRocket(tx, ty, '#ef4444');
                burstImpact(tx, ty, 8, '#f97316');
                if (broke) {
                  this.shockwaves.push({
                    x: tx,
                    y: ty,
                    radius: 0.2,
                    maxRadius: 2.4,
                    color: '#f97316',
                    life: 0.4,
                    maxLife: 0.4,
                  });
                  this.trauma = Math.min(1, this.trauma + 0.32);
                  if (!this.demoMode && !this.serverControlled) sound.playExplosion();
                }
                if (!this.demoMode) {
                  this.addFloatingText(tx, ty - 0.25, broke ? 'دیوار با موشک بالگرد فروریخت!' : '-42 دیوار', '#fb923c');
                }
                shot = true;
                break;
              }
            }

            // Priority 4: Rocket & destroy enemy non-HQ buildings / houses (city, factory, barracks, airport, defense, port, silo)!
            if (!shot) {
              let bestBld: Tile | null = null;
              let bestDist = Infinity;
              for (const t of this.tiles) {
                if (!t.building || t.building === 'hq' || t.owner === 0 || t.owner === u.owner) continue;
                if (allies[t.owner] && allies[t.owner]! > 0) continue;
                const d = Math.hypot(t.x + 0.5 - cx, t.y + 0.5 - cy);
                if (d <= gunshipRadius && d < bestDist) {
                  bestDist = d;
                  bestBld = t;
                }
              }
              if (bestBld) {
                const tx = bestBld.x + 0.5;
                const ty = bestBld.y + 0.5;
                const nextHp = (bestBld.buildingHp ?? 100) - 50;
                fireRocket(tx, ty, '#ef4444');
                this.flakTracers.push({
                  startX: u.x,
                  startY: u.y,
                  endX: tx,
                  endY: ty,
                  color: '#fde047',
                  life: 0.22,
                  maxLife: 0.22,
                  kind: 'fighter',
                });
                bestBld.craterTimer = Math.max(bestBld.craterTimer, 14);
                bestBld.fireTimer = Math.max(bestBld.fireTimer, 4.5);
                burstImpact(tx, ty, 10, '#f97316');

                if (nextHp <= 0) {
                  const bName = BUILDING_CONFIG[bestBld.building!].name;
                  bestBld.building = null;
                  bestBld.defenseType = undefined;
                  bestBld.buildingHp = undefined;
                  bestBld.empTimer = 0;
                  this.shockwaves.push({
                    x: tx,
                    y: ty,
                    radius: 0.2,
                    maxRadius: 2.8,
                    color: '#f97316',
                    life: 0.48,
                    maxLife: 0.48,
                  });
                  this.trauma = Math.min(1, this.trauma + 0.42);
                  if (!this.demoMode && !this.serverControlled) sound.playExplosion();
                  if (!this.demoMode) {
                    this.addFloatingText(tx, ty - 0.35, `${bName} نابود شد!`, '#fca5a5');
                    this.pushNotification(`بالگرد تهاجمی ${FACTIONS[u.owner].name} یک ${bName} را نابود کرد!`, '#fb923c');
                  }
                  recomputeFactionStats(this.tiles, this.factions, this.difficulty, this.heroId, this.factionHeroes);
                } else {
                  bestBld.buildingHp = nextHp;
                  if (!this.demoMode) {
                    this.addFloatingText(tx, ty - 0.3, '-50 ساختمان', '#fb923c');
                  }
                }
                shot = true;
              }
            }

            // Priority 5: Fallback suppression — strafe nearest enemy garrison / territory so the gunship NEVER idles!
            if (!shot) {
              let bestTile: Tile | null = null;
              let bestDist = Infinity;
              for (const t of this.tiles) {
                if (t.owner === 0 || t.owner === u.owner || t.terrain === 'water') continue;
                if (allies[t.owner] && allies[t.owner]! > 0) continue;
                const d = Math.hypot(t.x + 0.5 - cx, t.y + 0.5 - cy);
                if (d <= gunshipRadius && d < bestDist) {
                  bestDist = d;
                  bestTile = t;
                }
              }
              if (bestTile) {
                const tx = bestTile.x + 0.5;
                const ty = bestTile.y + 0.5;
                this.flakTracers.push({
                  startX: u.x,
                  startY: u.y,
                  endX: tx,
                  endY: ty,
                  color: '#fbbf24',
                  life: 0.22,
                  maxLife: 0.22,
                  kind: 'fighter',
                });
                if (useRocketNow) fireRocket(tx, ty);
                else if (!this.demoMode && !this.serverControlled && u.owner === this.localFactionId) sound.playFlakShot();
                burstImpact(tx, ty, 6);
                bestTile.craterTimer = Math.max(bestTile.craterTimer, 8);
                if (bestTile.garrisonTroops > 0) {
                  bestTile.garrisonTroops = Math.max(0, bestTile.garrisonTroops - 16);
                }
                this.factions[bestTile.owner].troops = Math.max(0, this.factions[bestTile.owner].troops - 10);
                if (!this.demoMode) {
                  this.addFloatingText(tx, ty - 0.25, '-10 رگبار بالگرد', '#fde047');
                }
              }
            }
          }
        }

        if (u.loiterTimer <= 0) {
          const ex = u.x - (u.startX - cx);
          const ey = u.y - (u.startY - cy);
          const len = Math.max(0.5, Math.hypot(ex - u.x, ey - u.y));
          u.startX = u.x;
          u.startY = u.y;
          u.targetX = u.x + ((ex - u.x) / len) * 28;
          u.targetY = u.y + ((ey - u.y) / len) * 28;
          u.progress = 0;
          u.deployMode = undefined;
          u.loiterTimer = undefined;
        }
        continue;
      }

      if (u.path && u.path.length > 0) {
        // Strict tile-by-tile waypoint navigation (ships stay on water, tanks stay on land!)
        const idx = u.pathIndex ?? 0;
        const nextWp = u.path[Math.min(idx + 1, u.path.length - 1)];
        const dx = nextWp.x - u.x;
        const dy = nextWp.y - u.y;
        const dist = Math.hypot(dx, dy);
        const stepDist = u.speed * dt;
        if (Math.abs(dx) > 0.01) u.facingLeft = dx < 0;

        if (dist <= stepDist || dist < 0.02) {
          u.x = nextWp.x;
          u.y = nextWp.y;
          if (idx + 1 >= u.path.length - 1) {
            arrived = true;
          } else {
            u.pathIndex = idx + 1;
          }
        } else {
          u.x += (dx / dist) * stepDist;
          u.y += (dy / dist) * stepDist;
        }
      } else {
        const dx = u.targetX - u.startX;
        const dy = u.targetY - u.startY;
        const dist = Math.max(0.25, Math.hypot(dx, dy));
        u.progress += (u.speed / dist) * dt;
        u.x = u.startX + dx * Math.min(1, u.progress);
        u.y = u.startY + dy * Math.min(1, u.progress);
        arrived = u.progress >= 1;
      }

      // Live travel trails & wall-breaching ram for dispatched tanks
      if (u.deployMode === 'tank') {
        const tx = Math.floor(u.x);
        const ty = Math.floor(u.y);
        if (inBounds(tx, ty)) {
          const curTile = this.tiles[tileIndex(tx, ty)];
          if (
            curTile.hasWall &&
            curTile.wallHp > 0 &&
            curTile.owner !== 0 &&
            curTile.owner !== u.owner &&
            !(this.factions[u.owner].allies[curTile.owner] && this.factions[u.owner].allies[curTile.owner]! > 0)
          ) {
            const payload = u.payloadTroops ?? 20;
            const tankDmg = 70 + Math.min(60, Math.round(payload * 0.8));
            const broke = damageWall(curTile, tankDmg);
            this.shockwaves.push({
              x: tx + 0.5,
              y: ty + 0.5,
              radius: 0.2,
              maxRadius: 2.2,
              color: '#feae34',
              life: 0.45,
              maxLife: 0.45,
            });
            for (let p = 0; p < (broke ? 16 : 9); p++) {
              this.spawnParticle(
                tx + 0.5,
                ty + 0.5,
                (Math.random() - 0.5) * 4.0,
                (Math.random() - 0.5) * 4.0 - 0.5,
                p % 2 === 0 ? '#cbd5e1' : '#f97316',
                0.18,
                0.48
              );
            }
            if (!this.demoMode) {
              this.addFloatingText(tx + 0.5, ty - 0.15, broke ? 'دیوار با تانک شکسته شد!' : 'ضربه تانک به دیوار!', '#feae34');
              if (!this.serverControlled) sound.playExplosion();
            }
            u.payloadTroops = Math.max(6, Math.round(payload * 0.8));
            if (!broke) {
              this.units.splice(i, 1);
              continue;
            }
          }
        }
        u.dustAccum = (u.dustAccum ?? 0) + dt;
        if (u.dustAccum >= 0.08) {
          u.dustAccum = 0;
          this.spawnParticle(u.x, u.y + 0.15, (Math.random() - 0.5) * 0.4, -0.25, '#cbd5e1', 0.12, 0.35);
        }
      } else if (u.kind === 'jet' || u.kind === 'helicopter') {
        u.dustAccum = (u.dustAccum ?? 0) + dt;
        if (u.dustAccum >= (u.kind === 'helicopter' ? 0.08 : 0.05)) {
          u.dustAccum = 0;
          this.spawnParticle(
            u.x,
            u.y,
            0,
            0,
            u.kind === 'helicopter' ? 'rgba(203, 213, 225, 0.4)' : 'rgba(241, 245, 249, 0.72)',
            u.kind === 'helicopter' ? 0.1 : 0.13,
            u.kind === 'helicopter' ? 0.25 : 0.38
          );
        }
      }

      // Warship coastal bombardment within 3.5 tiles (without leaving water!)
      if (u.kind === 'warship') {
        u.fireCooldown = (u.fireCooldown ?? 1.5) - dt;
        if (u.fireCooldown <= 0) {
          u.fireCooldown = 1.6;
          const cx = Math.floor(u.x);
          const cy = Math.floor(u.y);
          let fired = false;
          for (let dy = -3; dy <= 3 && !fired; dy++) {
            for (let dx = -3; dx <= 3 && !fired; dx++) {
              const tx = cx + dx;
              const ty = cy + dy;
              if (!inBounds(tx, ty)) continue;
              const t = this.tiles[tileIndex(tx, ty)];
              if (t.terrain !== 'water' && t.owner !== 0 && t.owner !== u.owner && !this.factions[u.owner].allies[t.owner]) {
                this.factions[t.owner].troops = Math.max(0, this.factions[t.owner].troops - 12);
                this.spawnParticle(tx + 0.5, ty + 0.5, 0, -0.6, '#feae34', 0.25, 0.35);
                this.spawnParticle(u.x, u.y, (tx - u.x) * 0.6, (ty - u.y) * 0.6, '#ffffff', 0.14, 0.2);
                fired = true;
              }
            }
          }
        }
      }

      if (arrived) {
        // Fighter & Gunship enter loiter patrol orbit upon reaching target tile!
        if (
          (u.kind === 'jet' || u.kind === 'helicopter') &&
          (u.aircraftType === 'fighter' || u.aircraftType === 'gunship') &&
          u.deployMode === 'air' &&
          u.loiterTimer &&
          u.loiterTimer > 0
        ) {
          u.progress = 1;
          continue;
        }

        if (
          u.deployMode === 'air' &&
          u.payloadTroops &&
          u.targetTileX !== undefined &&
          u.targetTileY !== undefined
        ) {
          // Stealth bomber also drops a precision bunker-busting mini-bomb on arrival!
          if (u.aircraftType === 'stealth') {
            const stTile = this.tiles[tileIndex(u.targetTileX, u.targetTileY)];
            if (stTile && stTile.owner !== u.owner) {
              if (stTile.hasWall && stTile.wallHp > 0) {
                damageWall(stTile, 80);
              }
              stTile.garrisonTroops = Math.max(0, stTile.garrisonTroops * 0.5);
              stTile.captureFlash = 1.0;
              stTile.defenseBonus = computeTileDefenseBonus(stTile);
              this.shockwaves.push({
                x: u.targetTileX + 0.5,
                y: u.targetTileY + 0.5,
                radius: 0.25,
                maxRadius: 3.4,
                color: '#a78bfa',
                life: 0.55,
                maxLife: 0.55,
              });
              for (let p = 0; p < 18; p++) {
                const a = (Math.PI * 2 * p) / 18;
                this.spawnParticle(
                  u.targetTileX + 0.5,
                  u.targetTileY + 0.5,
                  Math.cos(a) * (1.6 + Math.random() * 2.5),
                  Math.sin(a) * (1.6 + Math.random() * 2.5),
                  p % 2 === 0 ? '#a78bfa' : '#f8fafc',
                  0.2,
                  0.48
                );
              }
              if (!this.demoMode) {
                this.addFloatingText(u.targetTileX + 0.5, u.targetTileY - 0.25, 'ضربه پنهان‌کار!', '#a78bfa');
                if (!this.serverControlled) sound.playExplosion();
                this.trauma = Math.min(1, this.trauma + 0.3);
              }
            }
          }

          // Drop animated paratroopers right over target and let plane glide off-screen!
          const count = 3;
          for (let k = 0; k < count; k++) {
            const ox = k === 0 ? 0 : (k === 1 ? -0.45 : 0.45);
            const oy = k === 0 ? 0 : (k === 1 ? 0.25 : -0.2);
            this.units.push({
              id: this.nextId++,
              kind: 'soldier',
              owner: u.owner,
              x: u.targetTileX + 0.5 + ox,
              y: u.targetTileY + 0.5 + oy,
              startX: u.targetTileX + 0.5 + ox,
              startY: u.targetTileY + 0.5 + oy,
              targetX: u.targetTileX + 0.5 + ox,
              targetY: u.targetTileY + 0.5 + oy,
              progress: 0,
              speed: 0,
              facingLeft: u.facingLeft,
              isParatrooper: true,
              dropAltitude: 1.0 + k * 0.12,
              payloadTroops: k === 0 ? u.payloadTroops : undefined,
              targetTileX: u.targetTileX,
              targetTileY: u.targetTileY,
            });
          }
          const dx = u.targetX - u.startX;
          const dy = u.targetY - u.startY;
          const len = Math.max(0.5, Math.hypot(dx, dy));
          u.startX = u.x;
          u.startY = u.y;
          u.targetX = u.x + (dx / len) * 26;
          u.targetY = u.y + (dy / len) * 26;
          u.progress = 0;
          u.deployMode = undefined;
          u.payloadTroops = undefined;
          continue;
        }
        if (
          (u.deployMode === 'tank' || u.deployMode === 'ship') &&
          u.payloadTroops &&
          u.targetTileX !== undefined &&
          u.targetTileY !== undefined
        ) {
          this.resolveDeploymentLanding(u.owner, u.targetTileX, u.targetTileY, u.payloadTroops, u.deployMode);
        } else if (u.kind === 'transport' && u.payloadTroops && u.targetTileX !== undefined && u.targetTileY !== undefined) {
          this.resolveDeploymentLanding(u.owner, u.targetTileX, u.targetTileY, u.payloadTroops, 'ship');
        } else if (u.kind === 'trade' && this.factions[u.owner].alive) {
          const reward = 10;
          this.factions[u.owner].gold += reward;
          if (u.owner === this.localFactionId) {
            this.addFloatingText(u.x, u.y - 0.3, `+${reward} تجارت`, '#feae34');
          }
        }
        this.units.splice(i, 1);
      }
    }
  }

  private updateMissiles(dt: number) {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.progress += (dt / m.duration) * m.dropAt;
      m.smokeAccum += dt;

      // Interpolate jet smoothly from start -> target (at progress == dropAt) -> exit!
      const pos = this.getJetWorldPos(m);

      // Wingtip contrail smoke & afterburner spark behind the jet
      if (m.smokeAccum >= 0.032) {
        m.smokeAccum = 0;
        const bx = pos.x - Math.cos(m.headingRad) * 0.7;
        const by = pos.y - Math.sin(m.headingRad) * 0.7;
        this.spawnParticle(bx, by, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, '#e2e8f0', 0.22, 0.55);
        this.spawnParticle(bx, by, -Math.cos(m.headingRad) * 1.2, -Math.sin(m.headingRad) * 1.2, '#feae34', 0.14, 0.18);
      }

      // Drop bomb PRECISELY when the jet crosses over the target!
      if (!m.bombDropped && m.progress >= m.dropAt) {
        m.bombDropped = true;
        m.bombX = m.targetX;
        m.bombY = m.targetY;
        m.bombFall = 0;
      }

      // Animate falling bomb from jet altitude straight to ground (0.28s)
      if (m.bombDropped && !m.bombDetonated && !m.intercepted) {
        m.bombFall += dt / 0.28;
        if (m.bombFall >= 1) {
          m.bombDetonated = true;
          this.detonateMissile(m);
        }
      }

      // Clear jet cleanly once it exits past the target
      if (m.progress >= 1.38) {
        if (!m.bombDetonated && !m.intercepted) {
          this.detonateMissile(m);
        }
        this.missiles.splice(i, 1);
      }
    }
  }

  public getJetWorldPos(m: MissileFlight): { x: number; y: number } {
    if (m.progress <= m.dropAt) {
      const u = Math.max(0, m.progress / m.dropAt);
      return {
        x: m.startX + (m.targetX - m.startX) * u,
        y: m.startY + (m.targetY - m.startY) * u,
      };
    }
    const v = Math.min(1, (m.progress - m.dropAt) / (1.4 - m.dropAt));
    return {
      x: m.targetX + (m.exitX - m.targetX) * v,
      y: m.targetY + (m.exitY - m.targetY) * v,
    };
  }

  public spawnFallingWreck(
    owner: FactionId,
    aircraftKind: 'jet' | 'helicopter',
    x: number,
    y: number,
    vx: number,
    vy: number,
    isBomber: boolean,
    label: string
  ) {
    // Cap active falling/ground wrecks for silky 60fps performance
    if (this.fallingWrecks.length >= 24) this.fallingWrecks.shift();

    // Mid-air breakup fireball burst + dark debris puff
    for (let k = 0; k < 10; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.8;
      const col = k < 4 ? '#fef08a' : k < 7 ? '#f97316' : '#334155';
      this.spawnParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, col, 0.2 + Math.random() * 0.14, 0.48 + Math.random() * 0.22);
    }

    this.fallingWrecks.push({
      id: this.nextId++,
      owner,
      aircraftKind,
      x,
      y,
      vx: vx + (Math.random() - 0.5) * 1.6,
      vy: vy + (Math.random() - 0.5) * 1.6,
      altitude: aircraftKind === 'helicopter' ? 1.05 : 1.38,
      fallSpeed: aircraftKind === 'helicopter' ? 1.05 : 1.18,
      rot: Math.atan2(vy, vx),
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (aircraftKind === 'helicopter' ? 9.5 : 5.2),
      smokeAccum: 0,
      blastRadius: isBomber ? 2.6 : aircraftKind === 'helicopter' ? 1.85 : 2.15,
      isBomber,
      damage: isBomber ? 46 : aircraftKind === 'helicopter' ? 28 : 34,
      label,
    });
  }

  private detonateFallingWreck(w: FallingWreck) {
    const report = applyAircraftCrashToTiles(
      this.tiles,
      this.factions,
      w.x,
      w.y,
      w.blastRadius,
      w.isBomber,
      w.damage
    );

    if (report.hitWater) {
      // Dramatic water splash plume if it plunges into sea/river!
      this.shockwaves.push({
        x: w.x,
        y: w.y,
        radius: 0.2,
        maxRadius: 2.2,
        color: '#bae6fd',
        life: 0.45,
        maxLife: 0.45,
      });
      for (let k = 0; k < 14; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.0 + Math.random() * 2.5;
        this.spawnParticle(w.x, w.y, Math.cos(ang) * spd, Math.sin(ang) * spd - 0.8, k % 2 === 0 ? '#e0f2fe' : '#38bdf8', 0.24, 0.55);
      }
      return;
    }

    // Damage enemy/nearby ground units inside crash wreckage radius
    for (let ui = this.units.length - 1; ui >= 0; ui--) {
      const u = this.units[ui];
      if (u.kind === 'jet' || u.kind === 'helicopter' || u.kind === 'trade') continue;
      const d = Math.hypot(u.x - w.x, u.y - w.y);
      if (d > w.blastRadius) continue;
      if (typeof u.payloadTroops === 'number') {
        u.payloadTroops -= w.damage * 0.9;
        if (u.payloadTroops <= 6) this.units.splice(ui, 1);
      } else {
        u.hp = (u.hp ?? 30) - w.damage * 1.6;
        if (u.hp <= 0) this.units.splice(ui, 1);
      }
    }

    // Damage active attack waves marching through the crash zone
    for (const atk of this.attacks) {
      if (atk.troops <= 1) continue;
      if (Math.hypot(atk.targetX + 0.5 - w.x, atk.targetY + 0.5 - w.y) <= w.blastRadius + 0.4) {
        atk.troops = Math.max(0, atk.troops - Math.round(w.damage * 0.8));
      }
    }

    // Leave persistent smoldering wreckage on the scorched tile!
    if (this.groundWrecks.length >= 28) this.groundWrecks.shift();
    this.groundWrecks.push({
      id: this.nextId++,
      owner: w.owner,
      aircraftKind: w.aircraftKind,
      x: w.x,
      y: w.y,
      rot: w.rot,
      life: w.isBomber ? 18 : 14,
      maxLife: w.isBomber ? 18 : 14,
      smokeAccum: 0,
      scale: w.isBomber ? 1.25 : 1.0,
    });

    // Multi-ring shockwave + fireball + flying debris shards + screen shake
    this.shockwaves.push({
      x: w.x,
      y: w.y,
      radius: 0.25,
      maxRadius: w.blastRadius * 1.45,
      color: '#f97316',
      life: 0.55,
      maxLife: 0.55,
    });
    this.shockwaves.push({
      x: w.x,
      y: w.y,
      radius: 0.15,
      maxRadius: w.blastRadius * 0.95,
      color: '#fef08a',
      life: 0.35,
      maxLife: 0.35,
    });
    for (let k = 0; k < 24; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * (w.isBomber ? 4.8 : 3.6);
      const col =
        k < 6 ? '#fef08a' : k < 13 ? '#f97316' : k < 19 ? '#ef4444' : '#1e293b';
      this.spawnParticle(
        w.x,
        w.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 0.6,
        col,
        0.18 + Math.random() * 0.18,
        0.55 + Math.random() * 0.45
      );
    }

    this.trauma = Math.min(1, this.trauma + (w.isBomber ? 0.62 : 0.42));
    this.flashAlpha = Math.max(this.flashAlpha, w.isBomber ? 0.26 : 0.14);
    if (!this.demoMode && !this.serverControlled) sound.playPlaneCrash();

    if (!this.demoMode) {
      if (report.destroyedBuildings > 0) {
        this.addFloatingText(w.x, w.y - 0.55, 'لاشه ساختمان را نابود کرد!', '#fb923c');
        this.pushNotification(`لاشه ${w.label} روی یک ساختمان سقوط کرد و آن را نابود کرد!`, '#fb923c');
      } else if (report.breachedWalls > 0) {
        this.addFloatingText(w.x, w.y - 0.5, 'لاشه دیوار را فرو ریخت!', '#fde047');
      } else {
        this.addFloatingText(w.x, w.y - 0.45, 'سقوط لاشه!', '#fca5a5');
      }
    }
    if (report.destroyedBuildings > 0) {
      recomputeFactionStats(this.tiles, this.factions, this.difficulty, this.heroId, this.factionHeroes);
    }
  }

  private updateWrecksAndSams(dt: number) {
    // Update curving SAM homing interceptor rockets
    for (let i = this.samInterceptors.length - 1; i >= 0; i--) {
      const s = this.samInterceptors[i];
      s.progress += dt / s.duration;
      s.smokeAccum += dt;
      const u = Math.min(1, s.progress);
      const sx = s.startX + (s.targetX - s.startX) * u;
      const sy = s.startY + (s.targetY - s.startY) * u - Math.sin(u * Math.PI) * 1.15;
      if (s.smokeAccum >= 0.025) {
        s.smokeAccum = 0;
        this.spawnParticle(sx, sy, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, '#e2e8f0', 0.16, 0.42);
        this.spawnParticle(sx, sy, 0, 0, s.color, 0.11, 0.16);
      }
      if (s.progress >= 1) {
        this.samInterceptors.splice(i, 1);
      }
    }

    // Update spiraling flaming falling wrecks until ground impact
    for (let i = this.fallingWrecks.length - 1; i >= 0; i--) {
      const w = this.fallingWrecks[i];
      w.x = Math.max(0.5, Math.min(MAP_WIDTH - 0.5, w.x + w.vx * dt));
      w.y = Math.max(0.5, Math.min(MAP_HEIGHT - 0.5, w.y + w.vy * dt));
      w.vx *= Math.max(0, 1 - dt * 0.55);
      w.vy *= Math.max(0, 1 - dt * 0.55);
      w.rot += w.rotSpeed * dt;
      w.altitude -= w.fallSpeed * dt;

      w.smokeAccum += dt;
      if (w.smokeAccum >= 0.03) {
        w.smokeAccum = 0;
        const py = w.y - w.altitude * 0.9;
        // Thick black smoke + blazing orange flame tail following the falling fuselage!
        this.spawnParticle(w.x, py, (Math.random() - 0.5) * 0.6, -0.5, '#1e293b', 0.26, 0.72);
        this.spawnParticle(w.x, py, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, Math.random() < 0.5 ? '#f97316' : '#fde047', 0.18, 0.28);
      }

      if (w.altitude <= 0) {
        this.detonateFallingWreck(w);
        this.fallingWrecks.splice(i, 1);
      }
    }

    // Update persistent smoldering ground wreckage plumes
    for (let i = this.groundWrecks.length - 1; i >= 0; i--) {
      const g = this.groundWrecks[i];
      g.life -= dt;
      g.smokeAccum += dt;
      if (g.smokeAccum >= 0.18) {
        g.smokeAccum = 0;
        this.spawnParticle(
          g.x + (Math.random() - 0.5) * 0.35,
          g.y + (Math.random() - 0.5) * 0.35,
          0.18 + Math.random() * 0.2,
          -0.65 - Math.random() * 0.35,
          Math.random() < 0.72 ? 'rgba(30, 41, 59, 0.78)' : '#f97316',
          0.22 + Math.random() * 0.08,
          0.95
        );
      }
      if (g.life <= 0) {
        this.groundWrecks.splice(i, 1);
      }
    }
  }

  private updateAirDefense(dt: number) {
    const weatherMult = WEATHERS[this.weather].flakMult * (this.activeEvent?.kind === 'radarJam' ? 0.55 : 1.0);

    // 1. Rapid, Lethal Anti-Air Interception (Flak & long-range SAM, boosted by friendly Radar stations!)
    if (this.missiles.length > 0 || this.units.some((u) => u.kind === 'jet' || u.kind === 'helicopter')) {
      this.flakAccum += dt;
      if (this.flakAccum >= 0.34) {
        this.flakAccum = 0;

        for (const t of this.tiles) {
          if (t.building !== 'defense' || t.owner === 0 || t.empTimer > 0) continue;
          const dDef = DEFENSES[t.defenseType ?? 'flak'];
          if (dDef.aaRadius <= 0) continue;

          const fid = t.owner;
          const allies = this.factions[fid].allies;
          const radarBoost = hasActiveRadarNear(this.tiles, t.x, t.y, fid);
          const effRadius = dDef.aaRadius + (radarBoost ? 2.5 : 0);
          let firedAA = false;

          // Priority A: Intercept nearest incoming bomber jet / bomb payload
          let bestMissile: { m: MissileFlight; pos: { x: number; y: number }; dist: number } | null = null;
          for (const m of this.missiles) {
            if (m.owner === fid || m.bombDetonated || m.intercepted) continue;
            if (allies[m.owner] && allies[m.owner]! > 0) continue;
            const pos = this.getJetWorldPos(m);
            const dist = Math.hypot(pos.x - (t.x + 0.5), pos.y - (t.y + 0.5));
            if (dist <= effRadius && (!bestMissile || dist < bestMissile.dist)) {
              bestMissile = { m, pos, dist };
            }
          }

          if (bestMissile) {
            const { m, pos } = bestMissile;
            const isSam = dDef.id === 'sam';
            const hitChance = computeAaInterceptChance(dDef.aaChance, radarBoost, weatherMult, 0, true);

            this.flakTracers.push({
              startX: t.x + 0.5,
              startY: t.y + 0.5,
              endX: pos.x,
              endY: pos.y,
              color: isSam ? '#38bdf8' : fid === 1 ? '#fef08a' : '#fde047',
              life: isSam ? 0.34 : 0.28,
              maxLife: isSam ? 0.34 : 0.28,
              kind: isSam ? 'sam' : 'flak',
            });
            if (isSam) {
              this.samInterceptors.push({
                id: this.nextId++,
                owner: fid,
                startX: t.x + 0.5,
                startY: t.y + 0.5,
                targetX: pos.x,
                targetY: pos.y,
                progress: 0,
                duration: 0.24,
                color: '#38bdf8',
                smokeAccum: 0,
              });
              if (!this.demoMode && !this.serverControlled) sound.playSamLaunch();
            } else {
              if (!this.demoMode && !this.serverControlled) sound.playFlakShot();
            }

            // Airburst flak cloud + fiery spark around target bomber
            for (let k = 0; k < 4; k++) {
              this.spawnParticle(
                pos.x + (Math.random() - 0.5) * 0.7,
                pos.y + (Math.random() - 0.5) * 0.7,
                (Math.random() - 0.5) * 1.4,
                (Math.random() - 0.5) * 1.4,
                k < 2 ? '#334155' : dDef.accentHex,
                0.22,
                0.35
              );
            }

            if (Math.random() < hitChance) {
              m.intercepted = true;
              m.bombDetonated = true;
              this.spawnFallingWreck(
                m.owner,
                'jet',
                pos.x,
                pos.y,
                Math.cos(m.headingRad) * 4.5,
                Math.sin(m.headingRad) * 4.5,
                true,
                BOMBS[m.bombType].name
              );
              this.shockwaves.push({
                x: pos.x,
                y: pos.y,
                radius: 0.2,
                maxRadius: 3.2,
                color: isSam ? '#38bdf8' : '#fde047',
                life: 0.48,
                maxLife: 0.48,
              });
              if (!this.demoMode) {
                this.addFloatingText(pos.x, pos.y - 0.4, isSam ? 'رهگیری سام!' : 'بمب‌افکن سقوط کرد!', '#7dd3fc');
                this.pushNotification(`پدافند ${dDef.name} ${FACTIONS[fid].name} یک بمب‌افکن را سرنگون کرد!`, '#7dd3fc');
              }
            }
            firedAA = true;
          }

          if (firedAA) continue;

          // Priority B: Shoot down nearest enemy aircraft (transport, fighter, gunship, stealth)!
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let ui = this.units.length - 1; ui >= 0; ui--) {
            const u = this.units[ui];
            if ((u.kind !== 'jet' && u.kind !== 'helicopter') || u.owner === fid || u.owner === 0) continue;
            if (allies[u.owner] && allies[u.owner]! > 0) continue;
            const dist = Math.hypot(u.x - (t.x + 0.5), u.y - (t.y + 0.5));
            if (dist <= effRadius && dist < bestDist) {
              bestDist = dist;
              bestIdx = ui;
            }
          }

          if (bestIdx !== -1) {
            const u = this.units[bestIdx];
            const acType = u.aircraftType ?? 'transport';
            const acDef = AIRCRAFT_TYPES[acType];
            const isSam = dDef.id === 'sam';
            const stealthExposed = acType === 'stealth' && hasActiveRadarNear(this.tiles, u.x, u.y, fid);
            const hitChance = computeAaInterceptChance(
              dDef.aaChance,
              radarBoost,
              weatherMult,
              acDef.evasion,
              stealthExposed
            );

            this.flakTracers.push({
              startX: t.x + 0.5,
              startY: t.y + 0.5,
              endX: u.x,
              endY: u.y,
              color: isSam ? '#38bdf8' : '#fde047',
              life: isSam ? 0.34 : 0.28,
              maxLife: isSam ? 0.34 : 0.28,
              kind: isSam ? 'sam' : 'flak',
            });
            if (isSam) {
              this.samInterceptors.push({
                id: this.nextId++,
                owner: fid,
                startX: t.x + 0.5,
                startY: t.y + 0.5,
                targetX: u.x,
                targetY: u.y,
                progress: 0,
                duration: 0.24,
                color: '#38bdf8',
                smokeAccum: 0,
              });
              if (!this.demoMode && !this.serverControlled && fid === this.localFactionId) sound.playSamLaunch();
            } else {
              if (!this.demoMode && !this.serverControlled && fid === this.localFactionId) sound.playFlakShot();
            }

            // Flak smoke burst cloud right next to the aircraft
            for (let k = 0; k < 4; k++) {
              this.spawnParticle(
                u.x + (Math.random() - 0.5) * 0.65,
                u.y + (Math.random() - 0.5) * 0.65,
                (Math.random() - 0.5) * 1.4,
                (Math.random() - 0.5) * 1.4,
                k < 2 ? '#475569' : dDef.accentHex,
                0.22,
                0.35
              );
            }

            if (Math.random() < hitChance) {
              const dx = u.targetX - u.x;
              const dy = u.targetY - u.y;
              const mag = Math.max(0.1, Math.hypot(dx, dy));
              const flySpeed = u.kind === 'helicopter' ? 2.2 : 4.1;
              this.spawnFallingWreck(
                u.owner,
                u.kind === 'helicopter' ? 'helicopter' : 'jet',
                u.x,
                u.y,
                (dx / mag) * flySpeed,
                (dy / mag) * flySpeed,
                false,
                acDef.name
              );
              this.shockwaves.push({
                x: u.x,
                y: u.y,
                radius: 0.2,
                maxRadius: 2.6,
                color: dDef.accentHex,
                life: 0.42,
                maxLife: 0.42,
              });
              if (!this.demoMode) {
                this.addFloatingText(u.x, u.y - 0.45, `${acDef.name} سرنگون شد!`, '#fca5a5');
              }
              this.units.splice(bestIdx, 1);
            } else if (acType === 'stealth' && !this.demoMode && Math.random() < 0.45) {
              this.addFloatingText(u.x, u.y - 0.3, 'گریز از رادار', '#a78bfa');
            }
          }
        }
      }
    }

    // 2. Active Perimeter Artillery (Flak short-range & Heavy Artillery long-range + wall shelling!)
    this.turretArtilleryAccum += dt;
    if (this.turretArtilleryAccum < 0.85) return;
    this.turretArtilleryAccum = 0;

    for (const t of this.tiles) {
      if (t.building !== 'defense' || t.owner === 0 || t.empTimer > 0) continue;
      const dDef = DEFENSES[t.defenseType ?? 'flak'];
      if (dDef.artilleryRadius <= 0) continue;

      const fid = t.owner;
      const allies = this.factions[fid].allies;
      const techMult = this.factionTechs[fid].has('artillery') ? 1.33 : 1.0;
      const dmg = Math.round(dDef.artilleryDamage * techMult);
      let fired = false;

      // Priority A: Shell approaching enemy units / transports / tanks / paratroopers
      for (let ui = this.units.length - 1; ui >= 0; ui--) {
        const u = this.units[ui];
        if (u.owner === fid || u.owner === 0) continue;
        if (u.kind === 'trade' || u.kind === 'jet' || u.kind === 'helicopter') continue;
        if (allies[u.owner] && allies[u.owner]! > 0) continue;
        const dist = Math.hypot(u.x - (t.x + 0.5), u.y - (t.y + 0.5));
        if (dist > dDef.artilleryRadius) continue;

        this.flakTracers.push({
          startX: t.x + 0.5,
          startY: t.y + 0.5,
          endX: u.x,
          endY: u.y,
          color: dDef.id === 'artillery' ? '#f97316' : fid === 1 ? '#feae34' : '#fb923c',
          life: 0.3,
          maxLife: 0.3,
          kind: dDef.id === 'artillery' ? 'artillery' : 'flak',
        });
        if (!this.demoMode && !this.serverControlled && fid === this.localFactionId) {
          sound.playFlakShot();
        }
        for (let k = 0; k < 6; k++) {
          this.spawnParticle(u.x, u.y, (Math.random() - 0.5) * 2.6, (Math.random() - 0.5) * 2.6, k % 2 === 0 ? dDef.accentHex : '#475569', 0.18, 0.34);
        }

        if (typeof u.payloadTroops === 'number') {
          u.payloadTroops -= dmg;
          this.addFloatingText(u.x, u.y - 0.35, `-${dmg}`, dDef.accentHex);
          if (u.payloadTroops <= 6) {
            this.shockwaves.push({
              x: u.x,
              y: u.y,
              radius: 0.15,
              maxRadius: 1.9,
              color: dDef.accentHex,
              life: 0.34,
              maxLife: 0.34,
            });
            this.addFloatingText(u.x, u.y - 0.55, 'نابود شد!', '#fca5a5');
            this.units.splice(ui, 1);
          }
        } else {
          u.hp = (u.hp ?? 30) - dmg * 1.4;
          if (u.hp <= 0) {
            this.shockwaves.push({
              x: u.x,
              y: u.y,
              radius: 0.15,
              maxRadius: 1.7,
              color: dDef.accentHex,
              life: 0.32,
              maxLife: 0.32,
            });
            this.units.splice(ui, 1);
          }
        }
        fired = true;
        break;
      }

      if (fired) continue;

      // Priority B: Shell active enemy attack waves marching within radius!
      for (const atk of this.attacks) {
        if (atk.attacker === fid || atk.troops <= 1) continue;
        if (allies[atk.attacker] && allies[atk.attacker]! > 0) continue;
        const dist = Math.hypot(atk.targetX + 0.5 - (t.x + 0.5), atk.targetY + 0.5 - (t.y + 0.5));
        if (dist > dDef.artilleryRadius) continue;

        atk.troops = Math.max(0, atk.troops - dmg);
        this.flakTracers.push({
          startX: t.x + 0.5,
          startY: t.y + 0.5,
          endX: atk.targetX + 0.5,
          endY: atk.targetY + 0.5,
          color: dDef.id === 'artillery' ? '#f97316' : fid === 1 ? '#feae34' : '#fb923c',
          life: 0.3,
          maxLife: 0.3,
          kind: dDef.id === 'artillery' ? 'artillery' : 'flak',
        });
        this.addFloatingText(atk.targetX + 0.5, atk.targetY - 0.25, `-${dmg} توپخانه`, dDef.accentHex);
        for (let k = 0; k < 5; k++) {
          this.spawnParticle(
            atk.targetX + 0.5,
            atk.targetY + 0.5,
            (Math.random() - 0.5) * 2.4,
            (Math.random() - 0.5) * 2.4,
            k % 2 === 0 ? dDef.accentHex : '#334155',
            0.22,
            0.38
          );
        }
        fired = true;
        break;
      }

      if (fired || dDef.wallDamage <= 0) continue;

      // Priority C: Heavy Artillery shells enemy border walls within range!
      for (const wt of this.tiles) {
        if (!wt.hasWall || wt.wallHp <= 0 || wt.owner === 0 || wt.owner === fid) continue;
        if (allies[wt.owner] && allies[wt.owner]! > 0) continue;
        if (Math.hypot(wt.x + 0.5 - (t.x + 0.5), wt.y + 0.5 - (t.y + 0.5)) > dDef.artilleryRadius) continue;

        const broke = damageWall(wt, dDef.wallDamage);
        this.flakTracers.push({
          startX: t.x + 0.5,
          startY: t.y + 0.5,
          endX: wt.x + 0.5,
          endY: wt.y + 0.5,
          color: '#f97316',
          life: 0.32,
          maxLife: 0.32,
          kind: 'artillery',
        });
        for (let k = 0; k < 5; k++) {
          this.spawnParticle(wt.x + 0.5, wt.y + 0.5, (Math.random() - 0.5) * 2.8, -0.7, k % 2 === 0 ? '#f97316' : '#94a3b8', 0.22, 0.38);
        }
        if (broke) {
          this.trauma = Math.min(1, this.trauma + 0.28);
          this.shockwaves.push({
            x: wt.x + 0.5,
            y: wt.y + 0.5,
            radius: 0.15,
            maxRadius: 2.0,
            color: '#f97316',
            life: 0.36,
            maxLife: 0.36,
          });
        }
        if (!this.demoMode) {
          this.addFloatingText(wt.x + 0.5, wt.y - 0.15, broke ? 'دیوار با هویتزر فروریخت!' : `-${dDef.wallDamage} دیوار`, '#fb923c');
        }
        break;
      }
    }
  }

  private detonateMissile(m: MissileFlight) {
    const def = BOMBS[m.bombType];
    const tx = Math.floor(m.targetX);
    const ty = Math.floor(m.targetY);
    const hasSupersonic =
      this.factionTechs[m.owner].has('supersonic') ||
      (m.owner === this.localFactionId && this.unlockedTechs.has('supersonic'));
    const techBonus = hasSupersonic ? 1 : 0;
    const blastRadius = def.radius + (m.bombType === 'cluster' ? 0 : techBonus);

    // Cluster bomb splits into 4 staggered sub-munition impacts around the target!
    const centers: Array<[number, number]> =
      m.bombType === 'cluster'
        ? [
            [tx, ty],
            [Math.max(0, tx - 2), Math.max(0, ty - 1)],
            [Math.min(MAP_WIDTH - 1, tx + 2), Math.min(MAP_HEIGHT - 1, ty + 1)],
            [tx, Math.min(MAP_HEIGHT - 1, ty + 2)],
          ]
        : [[tx, ty]];

    const affectedOwners = new Set<FactionId>();
    const impactedSet = new Set<number>();
    for (const [cx, cy] of centers) {
      for (const idx of getMissileBlastTiles(cx, cy, blastRadius)) {
        impactedSet.add(idx);
      }
    }

    for (const idx of impactedSet) {
      const tile = this.tiles[idx];
      if (tile.terrain === 'water') continue;
      if (tile.owner !== 0 && tile.owner !== m.owner) {
        affectedOwners.add(tile.owner);
      }

      if (m.bombType === 'emp') {
        // EMP leaves land & buildings intact, silences AA turrets and weakens walls!
        if (tile.owner !== m.owner) {
          tile.empTimer = 15;
          tile.garrisonTroops = Math.max(0, tile.garrisonTroops * 0.45);
          if (tile.hasWall && tile.wallHp > 0) damageWall(tile, 20);
          tile.captureFlash = 0.85;
        }
        continue;
      }

      if (def.craterSec > 0) tile.craterTimer = Math.max(tile.craterTimer, def.craterSec);
      tile.captureFlash = 1.0;
      if (m.bombType === 'napalm') {
        tile.fireTimer = 12;
      }

      // Missiles smash or heavily damage border wall blocks!
      if (tile.hasWall && tile.wallHp > 0) {
        const wallBlastDmg =
          m.bombType === 'nuclear' ? 999 : m.bombType === 'cluster' ? 110 : m.bombType === 'tactical' ? 105 : 65;
        damageWall(tile, wallBlastDmg);
      }

      // Cluster shreds garrisons & light structures but spares fortified HQs/silos
      if (tile.building && tile.building !== 'hq') {
        if (m.bombType !== 'cluster' || tile.building === 'defense' || tile.building === 'barracks') {
          tile.building = null;
          tile.defenseType = undefined;
        }
      }
      tile.garrisonTroops = 0;

      if (tile.owner !== 0 && tile.owner !== m.owner) {
        const prevOwner = tile.owner;
        if (tile.building === 'hq') {
          if (m.bombType !== 'cluster') {
            const alt = this.tiles.find((t) => t.owner === prevOwner && t.terrain !== 'water' && t !== tile);
            if (alt) {
              tile.building = null;
              tile.owner = 0;
              alt.building = 'hq';
              this.factions[prevOwner].hqX = alt.x;
              this.factions[prevOwner].hqY = alt.y;
              alt.defenseBonus = computeTileDefenseBonus(alt);
            }
          }
        } else {
          tile.owner = 0;
        }
      }
      tile.defenseBonus = computeTileDefenseBonus(tile);
    }

    for (const fid of affectedOwners) {
      const f = this.factions[fid];
      if (f.alive) {
        f.troops = Math.max(8, f.troops * def.troopLossMult);
      }
    }

    // Weight-scaled impact juice tailored to each bomb type!
    const isNuke = m.bombType === 'nuclear';
    const isEmp = m.bombType === 'emp';
    this.hitstop = isNuke ? 0.095 : isEmp ? 0.035 : 0.055;
    this.trauma = Math.min(1, this.trauma + (isNuke ? 1.0 : isEmp ? 0.4 : 0.78));
    this.flashAlpha = isNuke ? 0.92 : isEmp ? 0.28 : 0.48;

    for (const [cx, cy] of centers) {
      const fx = cx + 0.5;
      const fy = cy + 0.5;
      this.shockwaves.push(
        {
          x: fx,
          y: fy,
          radius: 0.3,
          maxRadius: blastRadius * (isNuke ? 2.8 : 2.3),
          color: isEmp ? '#38bdf8' : '#ffffff',
          life: isNuke ? 0.95 : 0.52,
          maxLife: isNuke ? 0.95 : 0.52,
        },
        {
          x: fx,
          y: fy,
          radius: 0.1,
          maxRadius: blastRadius * (isNuke ? 2.2 : 1.85),
          color: def.accentHex,
          life: isNuke ? 1.2 : 0.7,
          maxLife: isNuke ? 1.2 : 0.7,
        }
      );
      if (isNuke) {
        this.shockwaves.push({
          x: fx,
          y: fy,
          radius: 0.05,
          maxRadius: blastRadius * 1.5,
          color: '#f97316',
          life: 1.4,
          maxLife: 1.4,
        });
      }
    }

    if (!this.demoMode) {
      if (isEmp) sound.playTechUnlock();
      else sound.playExplosion();
    }

    const particleCount = isNuke ? 64 : m.bombType === 'cluster' ? 42 : 34;
    for (let k = 0; k < particleCount; k++) {
      const c = centers[k % centers.length];
      const ang = Math.random() * Math.PI * 2;
      const spd = (isNuke ? 2.2 : 1.2) + Math.random() * (isNuke ? 8.2 : 5.4);
      const col = isEmp
        ? k % 2 === 0 ? '#7dd3fc' : '#38bdf8'
        : isNuke
        ? k % 3 === 0 ? '#ffffff' : k % 2 === 0 ? '#fde047' : '#f97316'
        : k % 3 === 0 ? '#ffffff' : k % 2 === 0 ? def.accentHex : '#e43b44';
      this.spawnParticle(
        c[0] + 0.5,
        c[1] + 0.5,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        col,
        (isNuke ? 0.34 : 0.22) + Math.random() * 0.22,
        (isNuke ? 1.0 : 0.62) + Math.random() * 0.4
      );
    }

    const label =
      m.bombType === 'nuclear'
        ? 'انفجار اتمی!'
        : m.bombType === 'emp'
        ? 'پدافند خاموش شد!'
        : m.bombType === 'napalm'
        ? 'آتش‌سوزی!'
        : m.bombType === 'cluster'
        ? 'باران خوشه‌ای!'
        : 'انفجار!';
    this.addFloatingText(m.targetX, m.targetY - 0.5, label, def.accentHex);
    recomputeFactionStats(this.tiles, this.factions, this.difficulty, this.heroId, this.factionHeroes);
  }

  private updateParticles(dt: number) {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }
  }

  private updateBots(dt: number) {
    const diffCfg = getDifficultyConfig(this.difficulty);
    const ids = this.demoMode
      ? PLAYABLE_FACTIONS
      : PLAYABLE_FACTIONS.filter((id) => !this.humanSlots.has(id));

    for (const fid of ids) {
      const bot = this.factions[fid];
      if (!bot.alive) continue;

      const archetype = FACTIONS[fid].archetype ?? 'expansionist';
      const decisionDt = dt * diffCfg.botDecisionRate;

      // Always count down missile cooldown (never freeze waiting for gold!)
      if (this.elapsed > 14) {
        bot.aiMissileCooldown -= decisionDt;
      }
      const minBombCost = this.getMissileCost(fid, 'cluster');
      // Reserve gold when a silo is ready and a missile strike is due soon so builds/techs don't starve missiles!
      const savingForMissile =
        bot.silos > 0 &&
        this.elapsed > 16 &&
        bot.aiMissileCooldown <= 9 &&
        bot.gold < minBombCost;

      // 1. Commander Active Ability (uses iron/economist/admiral/striker special powers!)
      this.aiAbilityCd[fid] -= decisionDt;
      if (this.aiAbilityCd[fid] <= 0 && this.elapsed > 8 && this.factionCooldowns[fid] <= 0) {
        this.aiAbilityCd[fid] = archetype === 'aggressive' ? 9 : 12;
        this.botTryAbility(fid);
      }

      // 2. Military Tech Upgrades (armor, artillery, supersonic)
      this.aiTechCd[fid] -= decisionDt;
      if (this.aiTechCd[fid] <= 0 && this.elapsed > 18 && !savingForMissile) {
        this.aiTechCd[fid] = archetype === 'fortress' ? 10 : 13;
        this.botTryTech(fid, archetype);
      }

      // 3. Build ALL 6 structure types + Border Walls (prioritizing silo rebuild when silos === 0)
      bot.aiBuildCooldown -= decisionDt;
      if (bot.aiBuildCooldown <= 0) {
        bot.aiBuildCooldown = archetype === 'fortress' ? 4.2 : 5.4;
        if (!savingForMissile || bot.silos === 0) {
          this.botTryBuild(fid, archetype);
        }
      }

      // 4. Frontline Border Garrisons
      this.aiGarrisonCd[fid] -= decisionDt;
      if (this.aiGarrisonCd[fid] <= 0 && this.elapsed > 12) {
        this.aiGarrisonCd[fid] = archetype === 'fortress' ? 6.5 : 10.0;
        this.botTryGarrison(fid);
      }

      // 5. Hunt nearby Supply Crates
      this.aiCrateCd[fid] -= decisionDt;
      if (this.aiCrateCd[fid] <= 0 && this.supplyCrates.length > 0) {
        this.aiCrateCd[fid] = 4.0;
        this.botTryCrate(fid, savingForMissile);
      }

      // 6. All 5 Bomb Types + Multi-Missile Salvos from Silos
      if (bot.silos > 0 && this.elapsed > 16 && bot.aiMissileCooldown <= 0) {
        const launched = this.botTryMissile(fid);
        if (launched) {
          bot.aiMissileCooldown =
            archetype === 'aggressive'
              ? 12 + Math.random() * 4
              : archetype === 'fortress'
              ? 14 + Math.random() * 4
              : 15 + Math.random() * 5;
        } else {
          // Retry promptly once gold arrives instead of stalling a full cycle
          bot.aiMissileCooldown = 3.0;
        }
      }

      // 7. Special Troop Dispatch (air paratroopers, ship coastal landings, tank convoys!)
      this.aiDispatchCd[fid] -= decisionDt;
      if (this.aiDispatchCd[fid] <= 0 && this.elapsed > 14) {
        this.aiDispatchCd[fid] = archetype === 'aggressive' ? 11 : 15;
        this.botTryDispatch(fid, archetype, savingForMissile);
      }

      // 8. Temporary Bot-to-Bot Diplomacy against dominant leader
      this.aiDiploCd[fid] -= decisionDt;
      if (this.aiDiploCd[fid] <= 0 && this.elapsed > 35) {
        this.aiDiploCd[fid] = 28;
        this.botTryDiplomacy(fid);
      }

      // 9. Core Expansion / Attack / Counter-Attack
      bot.aiCooldown -= decisionDt;
      if (bot.aiCooldown <= 0) {
        bot.aiCooldown =
          archetype === 'aggressive'
            ? 1.15 + Math.random() * 0.85
            : archetype === 'expansionist'
            ? 1.35 + Math.random() * 0.95
            : 1.85 + Math.random() * 1.0;
        this.botTryAttack(fid, archetype);
      }
    }
  }

  private botTryAbility(fid: FactionId) {
    const bot = this.factions[fid];
    if (!bot.alive || this.factionCooldowns[fid] > 0) return;
    const ok = this.triggerHeroAbilityFor(fid);
    if (ok && !this.demoMode && fid !== this.localFactionId) {
      const h = HEROES[this.factionHeroes[fid] ?? 'iron'];
      this.pushNotification(`${FACTIONS[fid].name} قدرت «${h.abilityName}» را فعال کرد!`, h.accentHex);
    }
  }

  private botTryTech(fid: FactionId, archetype: 'expansionist' | 'aggressive' | 'fortress') {
    const bot = this.factions[fid];
    const order: TechId[] =
      archetype === 'fortress'
        ? ['armor', 'supersonic', 'artillery']
        : archetype === 'aggressive'
        ? ['artillery', 'armor', 'supersonic']
        : ['artillery', 'supersonic', 'armor'];
    for (const techId of order) {
      if (this.factionTechs[fid].has(techId)) continue;
      if (bot.gold >= TECHS[techId].cost + 15) {
        if (this.unlockTech(techId, fid) && !this.demoMode) {
          this.pushNotification(`${FACTIONS[fid].name} فناوری «${TECHS[techId].name}» را فعال کرد!`, TECHS[techId].accentHex);
        }
        return;
      }
    }
  }

  private botTryGarrison(fid: FactionId) {
    const bot = this.factions[fid];
    if (bot.troops < Math.max(85, bot.maxTroops * 0.42)) return;

    const borderTiles = this.tiles.filter(
      (t) =>
        t.owner === fid &&
        t.terrain !== 'water' &&
        t.garrisonTroops < 25 &&
        NEIGHBORS_4.some(([dx, dy]) => {
          const nx = t.x + dx;
          const ny = t.y + dy;
          if (!inBounds(nx, ny)) return false;
          const nt = this.tiles[tileIndex(nx, ny)];
          return nt.owner !== 0 && nt.owner !== fid && nt.terrain !== 'water';
        })
    );
    if (borderTiles.length === 0) return;

    borderTiles.sort((a, b) => (b.building === 'defense' ? 1 : 0) - (a.building === 'defense' ? 1 : 0));
    const chosen = borderTiles[0];
    this.deployGarrison(fid, chosen.x, chosen.y, 0.2);
  }

  private botTryCrate(fid: FactionId, savingForMissile = false) {
    const bot = this.factions[fid];
    if (bot.troops < 26) return;
    const ready = this.supplyCrates.filter((c) => c.dropProgress >= 0.85);
    if (ready.length === 0) return;
    ready.sort((a, b) => Math.hypot(a.x - bot.hqX, a.y - bot.hqY) - Math.hypot(b.x - bot.hqX, b.y - bot.hqY));
    const crate = ready[0];
    const dist = Math.hypot(crate.x - bot.hqX, crate.y - bot.hqY);
    if (dist > 34) return;
    const tile = this.tiles[tileIndex(crate.x, crate.y)];
    if (!tile || tile.owner === fid) return;

    if (bordersFaction(this.tiles, crate.x, crate.y, fid)) {
      this.launchAttack(fid, crate.x, crate.y, 0.3);
    } else if (!savingForMissile && this.factions[fid].airports > 0 && bot.gold >= this.getDeployCost(fid, 'air') + 10) {
      this.dispatchTroops(fid, crate.x, crate.y, 0.24, 'air');
    } else if (dist < 22) {
      this.dispatchTroops(fid, crate.x, crate.y, 0.26, 'tank');
    }
  }

  private botTryDispatch(
    fid: FactionId,
    archetype: 'expansionist' | 'aggressive' | 'fortress',
    savingForMissile = false
  ) {
    const bot = this.factions[fid];
    if (bot.troops < Math.max(55, bot.maxTroops * 0.3)) return;

    // Choose target: enemy border walls (to smash them with tanks!), buildings, weak flanks, or neutral hubs
    const interesting = this.tiles.filter(
      (t) =>
        t.terrain !== 'water' &&
        t.owner !== fid &&
        !(bot.allies[t.owner] && bot.allies[t.owner]! > 0) &&
        (t.hasWall || (!bordersFaction(this.tiles, t.x, t.y, fid) && (t.building !== null || t.owner !== 0)))
    );
    if (interesting.length === 0) return;
    interesting.sort((a, b) => {
      const sa =
        (a.hasWall ? 26 : 0) +
        (a.building ? 20 : 0) +
        (a.owner === 0 ? 12 : 0) -
        Math.hypot(a.x - bot.hqX, a.y - bot.hqY) * 0.25;
      const sb =
        (b.hasWall ? 26 : 0) +
        (b.building ? 20 : 0) +
        (b.owner === 0 ? 12 : 0) -
        Math.hypot(b.x - bot.hqX, b.y - bot.hqY) * 0.25;
      return sb - sa;
    });
    const target = interesting[Math.min(interesting.length - 1, Math.floor(Math.random() * 4))];

    // Smash nearby enemy walls directly with free tank columns!
    if (target.hasWall && target.wallHp > 0) {
      if (this.dispatchTroops(fid, target.x, target.y, 0.28, 'tank')) {
        return;
      }
    }

    // Smart aircraft selection: Fighter vs incoming missiles/jets, Gunship vs walls/attacks, Stealth vs defended bases!
    const airCost = this.getDeployCost(fid, 'air', 'transport');
    const shipCost = this.getDeployCost(fid, 'ship');

    const incomingThreat = this.missiles.find(
      (m) => m.owner !== fid && !m.bombDetonated && !m.intercepted && !(bot.allies[m.owner] && bot.allies[m.owner]! > 0)
    );
    if (incomingThreat && !savingForMissile && bot.gold >= AIRCRAFT_TYPES.fighter.cost + 8) {
      if (this.dispatchTroops(fid, Math.floor(incomingThreat.targetX), Math.floor(incomingThreat.targetY), 0.2, 'air', 'fighter')) {
        return;
      }
    }
    if ((target.hasWall || this.attacks.some((a) => a.attacker !== fid && a.defender === fid)) && !savingForMissile && bot.gold >= AIRCRAFT_TYPES.gunship.cost + 12 && Math.random() < 0.45) {
      if (this.dispatchTroops(fid, target.x, target.y, 0.2, 'air', 'gunship')) {
        return;
      }
    }
    if (!savingForMissile && bot.gold >= AIRCRAFT_TYPES.stealth.cost + 15 && target.owner !== 0 && this.factions[target.owner].defenses > 0 && Math.random() < 0.35) {
      if (this.dispatchTroops(fid, target.x, target.y, 0.28, 'air', 'stealth')) {
        if (!this.demoMode && target.owner === 1) {
          this.pushNotification(`هشدار! بمب‌افکن پنهان‌کار ${FACTIONS[fid].name} به سمت قلمرو شما پرواز کرد!`, '#a78bfa');
        }
        return;
      }
    }
    if (!savingForMissile && bot.gold >= airCost + 10 && (archetype === 'aggressive' || Math.random() < 0.5)) {
      if (this.dispatchTroops(fid, target.x, target.y, 0.28, 'air', 'transport')) {
        if (!this.demoMode && target.owner === 1) {
          this.pushNotification(`هشدار! چتربازان ${FACTIONS[fid].name} به سمت قلمرو شما اعزام شدند!`, '#feae34');
          this.addPing(fid, target.x, target.y, 'چترباز!');
        }
        return;
      }
    }
    if ((!savingForMissile || shipCost === 0) && bot.gold >= shipCost + 5 && isCoastalTile(this.tiles, target.x, target.y)) {
      if (this.dispatchTroops(fid, target.x, target.y, 0.3, 'ship')) {
        return;
      }
    }
    this.dispatchTroops(fid, target.x, target.y, 0.26, 'tank');
  }

  private botTryDiplomacy(fid: FactionId) {
    const bot = this.factions[fid];
    if (!bot.alive) return;
    // Find dominant leader (>35% land)
    let leader: FactionId | null = null;
    for (const id of PLAYABLE_FACTIONS) {
      if (!this.factions[id].alive) continue;
      if (this.factions[id].tilesOwned / Math.max(1, this.totalLandTiles) > 0.35) {
        leader = id;
        break;
      }
    }
    if (!leader || leader === fid) return;
    // Form temporary truce with another non-leader bot against the dominant force
    const peer = BOT_FACTIONS.find(
      (id) =>
        id !== fid &&
        id !== leader &&
        this.factions[id].alive &&
        !(bot.allies[id] && bot.allies[id]! > 0)
    );
    if (peer && Math.random() < 0.45) {
      bot.allies[peer] = 32;
      this.factions[peer].allies[fid] = 32;
      if (!this.demoMode) {
        this.pushNotification(`${FACTIONS[fid].name} و ${FACTIONS[peer].name} پیمان صلح بستند!`, '#fde68a');
      }
    }
  }

  private botTryBuildWall(fid: FactionId, archetype: 'expansionist' | 'aggressive' | 'fortress'): boolean {
    const bot = this.factions[fid];
    if (bot.gold < WALL_COST) return false;
    const cap = archetype === 'fortress' ? 10 : 5;
    let myWalls = 0;
    let damaged: Tile | null = null;
    const candidates: Tile[] = [];

    for (const t of this.tiles) {
      if (t.owner !== fid || t.terrain === 'water') continue;
      if (t.hasWall) {
        myWalls++;
        if (t.wallHp < WALL_MAX_HP && !damaged) damaged = t;
        continue;
      }
      if (t.building !== null) continue;
      const facesEnemy = NEIGHBORS_4.some(([dx, dy]) => {
        const nx = t.x + dx;
        const ny = t.y + dy;
        if (!inBounds(nx, ny)) return false;
        const nt = this.tiles[tileIndex(nx, ny)];
        return nt.terrain !== 'water' && nt.owner !== 0 && nt.owner !== fid && !(bot.allies[nt.owner] && bot.allies[nt.owner]! > 0);
      });
      if (facesEnemy) candidates.push(t);
    }

    if (damaged) {
      return this.buildWall(fid, damaged.x, damaged.y);
    }
    if (myWalls >= cap || candidates.length === 0) return false;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    return this.buildWall(fid, pick.x, pick.y);
  }

  private botTryBuild(fid: FactionId, archetype: 'expansionist' | 'aggressive' | 'fortress') {
    const bot = this.factions[fid];
    if (bot.gold < WALL_COST) return;

    const myTiles = this.tiles.filter((t) => t.owner === fid && t.building === null && !t.hasWall && t.terrain !== 'water');
    if (myTiles.length === 0) return;

    const needSilo = bot.silos === 0 && this.elapsed > 18 && bot.tilesOwned >= 18;
    const maxSilos = archetype === 'aggressive' ? 3 : 2;
    let priority: BuildingType[] = ['city', 'factory', 'defense', 'barracks', 'airport', 'port', 'silo'];
    if (archetype === 'fortress') priority = ['defense', 'factory', 'barracks', 'city', 'airport', 'silo', 'port'];
    else if (archetype === 'aggressive') priority = ['barracks', 'defense', 'airport', 'city', 'factory', 'silo', 'port'];
    if (needSilo) {
      priority = ['silo', ...priority.filter((p) => p !== 'silo')];
    }

    // Occasionally reinforce threatened borders with concrete wall blocks
    if (!needSilo && (archetype === 'fortress' ? Math.random() < 0.45 : Math.random() < 0.22)) {
      if (this.botTryBuildWall(fid, archetype)) return;
    }

    // If saving specifically to rebuild a destroyed silo, hold gold until silo is affordable!
    if (needSilo && bot.gold < BUILDING_CONFIG.silo.cost) return;

    for (const bt of priority) {
      if (bt === 'defense' && bot.defenses >= 6) continue;
      if (bt === 'barracks' && bot.barracks >= 3) continue;
      if (bt === 'airport' && bot.airports >= 2) continue;
      if (bt === 'silo' && bot.silos >= maxSilos) continue;
      if (bt === 'port' && bot.ports >= 3) continue;
      if (bot.gold < BUILDING_CONFIG[bt].cost) continue;

      let chosenDef: DefenseType = 'flak';
      if (bt === 'defense') {
        const myRadars = this.tiles.filter((t) => t.owner === fid && t.building === 'defense' && t.defenseType === 'radar').length;
        const mySams = this.tiles.filter((t) => t.owner === fid && t.building === 'defense' && t.defenseType === 'sam').length;
        const myArts = this.tiles.filter((t) => t.owner === fid && t.building === 'defense' && t.defenseType === 'artillery').length;
        if (myRadars === 0 && bot.defenses >= 1 && bot.gold >= DEFENSES.radar.cost) chosenDef = 'radar';
        else if (mySams < 2 && bot.gold >= DEFENSES.sam.cost && Math.random() < 0.55) chosenDef = 'sam';
        else if (myArts < 2 && bot.gold >= DEFENSES.artillery.cost && Math.random() < 0.55) chosenDef = 'artillery';
        else chosenDef = 'flak';
      }

      const candidates = myTiles.filter((t) => canBuildOnTile(this.tiles, bot, t.x, t.y, bt, chosenDef).ok);
      if (candidates.length === 0) continue;

      let chosen = candidates[Math.floor(Math.random() * candidates.length)];
      if (bt === 'defense') {
        const threatBorder = candidates.find((t) =>
          NEIGHBORS_4.some(([dx, dy]) => {
            const nx = t.x + dx;
            const ny = t.y + dy;
            if (!inBounds(nx, ny)) return false;
            const nt = this.tiles[tileIndex(nx, ny)];
            return nt.owner !== 0 && nt.owner !== fid && nt.terrain !== 'water';
          })
        );
        if (threatBorder && chosenDef !== 'radar') chosen = threatBorder;
      }

      this.buildStructure(fid, chosen.x, chosen.y, bt, chosenDef);
      return;
    }
  }

  private botTryMissile(fid: FactionId): boolean {
    const bot = this.factions[fid];
    if (bot.silos <= 0) return false;

    const candidates: Array<{ id: FactionId; score: number }> = [];
    for (const other of PLAYABLE_FACTIONS) {
      if (other === fid || !this.factions[other].alive) continue;
      if (bot.allies[other] && bot.allies[other]! > 0) continue;
      const sc =
        this.factions[other].tilesOwned * 2 +
        this.factions[other].troops * 0.25 +
        (other === 1 ? 6 : 0) +
        Math.random() * 14;
      candidates.push({ id: other, score: sc });
    }
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score);
    const targetFid = candidates[0].id;
    const t = this.factions[targetFid];

    const nukeCost = this.getMissileCost(fid, 'nuclear');
    const napalmCost = this.getMissileCost(fid, 'napalm');
    const empCost = this.getMissileCost(fid, 'emp');
    const clusterCost = this.getMissileCost(fid, 'cluster');
    const tacticalCost = this.getMissileCost(fid, 'tactical');

    if (bot.gold < Math.min(clusterCost, empCost, tacticalCost, napalmCost, nukeCost)) {
      return false;
    }

    const enemyWall = this.tiles.find((tile) => tile.owner === targetFid && tile.hasWall && tile.wallHp > 0);

    // Pick smart bomb type across ALL 5 varieties without stingy gold buffers!
    let bombType: BombType = 'tactical';
    if (bot.gold >= nukeCost && t.tilesOwned > 70 && Math.random() < 0.55) {
      bombType = 'nuclear';
    } else if (t.defenses >= 1 && bot.gold >= empCost && Math.random() < 0.42) {
      bombType = 'emp';
    } else if (enemyWall && bot.gold >= clusterCost && Math.random() < 0.5) {
      bombType = 'cluster';
    } else if (bot.gold >= napalmCost && Math.random() < 0.42) {
      bombType = 'napalm';
    } else if (bot.gold >= tacticalCost && Math.random() < 0.55) {
      bombType = 'tactical';
    } else if (bot.gold >= clusterCost) {
      bombType = 'cluster';
    } else if (bot.gold >= empCost) {
      bombType = 'emp';
    }

    const chosenCost = this.getMissileCost(fid, bombType);
    if (bot.gold < chosenCost) return false;

    let salvo = 1;
    if (bombType !== 'nuclear' && this.difficulty === 'hard' && bot.gold >= chosenCost * 3) {
      salvo = 3;
    } else if (bombType !== 'nuclear' && bot.gold >= chosenCost * 2 && Math.random() < 0.45) {
      salvo = 2;
    }

    // Target defenses with EMP, border walls/frontlines with cluster/napalm/tactical, or HQ/core with nuclear!
    let tx = t.hqX;
    let ty = t.hqY;
    if (bombType === 'emp') {
      const defTile = this.tiles.find((tile) => tile.owner === targetFid && tile.building === 'defense' && tile.empTimer <= 0);
      if (defTile) {
        tx = defTile.x;
        ty = defTile.y;
      }
    } else if (enemyWall && (bombType === 'cluster' || bombType === 'tactical')) {
      tx = enemyWall.x;
      ty = enemyWall.y;
    } else if (bombType === 'cluster' || bombType === 'napalm') {
      const frontTile = this.tiles.find(
        (tile) => tile.owner === targetFid && tile.terrain !== 'water' && bordersFaction(this.tiles, tile.x, tile.y, fid)
      );
      if (frontTile) {
        tx = frontTile.x;
        ty = frontTile.y;
      }
    }

    return this.launchMissile(fid, tx, ty, salvo, bombType);
  }

  private botTryAttack(fid: FactionId, archetype: 'expansionist' | 'aggressive' | 'fortress') {
    const bot = this.factions[fid];
    const minRatioToExpand = archetype === 'fortress' ? 0.28 : 0.19;
    if (bot.troops < Math.max(26, bot.maxTroops * minRatioToExpand)) return;

    const neutralAdj: Tile[] = [];
    const enemyAdj: Tile[] = [];

    for (const t of this.tiles) {
      if (t.terrain === 'water' || t.owner === fid) continue;
      if (!bordersFaction(this.tiles, t.x, t.y, fid)) continue;
      if (t.owner === 0) {
        neutralAdj.push(t);
      } else if (!(bot.allies[t.owner] && bot.allies[t.owner]! > 0)) {
        enemyAdj.push(t);
      }
    }

    // 1. Aggressive / opportunistic attack against weakened bordering enemy or player!
    if (enemyAdj.length > 0) {
      enemyAdj.sort((a, b) => {
        const da = this.factions[a.owner];
        const db = this.factions[b.owner];
        const sa = da.troops - (a.building ? 25 : 0) - (a.owner === 1 && !this.demoMode ? 12 : 0);
        const sb = db.troops - (b.building ? 25 : 0) - (b.owner === 1 && !this.demoMode ? 12 : 0);
        return sa - sb;
      });
      const target = enemyAdj[0];
      const def = this.factions[target.owner];
      const shouldAttackEnemy =
        archetype === 'aggressive'
          ? bot.troops > def.troops * 0.68
          : neutralAdj.length === 0
          ? bot.troops > def.troops * 0.85
          : bot.troops > def.troops * 1.15;

      if (shouldAttackEnemy) {
        const ratio = archetype === 'aggressive' ? 0.44 : 0.35;
        if (this.launchAttack(fid, target.x, target.y, ratio)) {
          if (target.owner === 1 && !this.demoMode) {
            this.pushNotification(`${FACTIONS[fid].name} به مرز شما حمله کرد!`, '#fca5a5');
            if (Math.random() < 0.3) this.addPing(fid, target.x, target.y, 'حمله!');
          }
          return;
        }
      }
    }

    // 2. Smart neutral expansion preferring neutral cities/factories and open plains
    if (neutralAdj.length > 0) {
      neutralAdj.sort((a, b) => {
        const sa = (a.building ? -8 : 0) + (a.terrain === 'mountain' ? 7 : a.terrain === 'forest' ? 2 : 0);
        const sb = (b.building ? -8 : 0) + (b.terrain === 'mountain' ? 7 : b.terrain === 'forest' ? 2 : 0);
        return sa - sb;
      });
      const target = neutralAdj[0];
      const ratio = archetype === 'expansionist' ? 0.42 : 0.32;
      this.launchAttack(fid, target.x, target.y, ratio);
      return;
    }

    // 3. Coordinated naval landing strictly through valid water routes
    if (bot.ports > 0 || Math.random() < 0.45) {
      const coastalTargets = this.tiles.filter(
        (t) =>
          t.terrain !== 'water' &&
          t.owner !== fid &&
          !(bot.allies[t.owner] && bot.allies[t.owner]! > 0) &&
          isCoastalTile(this.tiles, t.x, t.y)
      );
      if (coastalTargets.length > 0) {
        const neutrals = coastalTargets.filter((t) => t.owner === 0);
        const pool = neutrals.length > 0 ? neutrals : coastalTargets;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        this.launchAttack(fid, pick.x, pick.y, 0.38);
      }
    }
  }

  public buildSyncPayload(seq: number, full = false): GameSyncPayload {
    const changedTiles: CompactTileDelta[] = [];
    const total = this.tiles.length;
    const hashMatches = !full && this.prevTileHash.length === total;

    for (let i = 0; i < total; i++) {
      const t = this.tiles[i];
      const h = `${t.owner}|${t.building ?? ''}|${t.defenseType ?? ''}|${Math.round(t.garrisonTroops)}|${t.fireTimer > 0.1 ? 1 : 0}|${t.empTimer > 0.1 ? 1 : 0}|${t.craterTimer > 0.1 ? 1 : 0}|${Math.round(t.wallHp)}`;
      if (!hashMatches || this.prevTileHash[i] !== h) {
        this.prevTileHash[i] = h;
        changedTiles.push({
          idx: i,
          owner: t.owner,
          building: t.building,
          defenseType: t.defenseType,
          garrison: Math.round(t.garrisonTroops),
          fire: Math.round(t.fireTimer),
          emp: Math.round(t.empTimer),
          crater: Math.round(t.craterTimer),
          wall: Math.round(t.wallHp),
        });
      }
    }

    const aliveHumans = Array.from(this.humanSlots).filter((id) => this.factions[id].alive);
    const aliveAll = PLAYABLE_FACTIONS.filter((id) => this.factions[id].alive);
    let winnerSlot: FactionId | null = null;
    for (const id of aliveAll) {
      if (this.totalLandTiles > 0 && this.factions[id].tilesOwned / this.totalLandTiles >= 0.72) {
        winnerSlot = id;
        break;
      }
    }
    if (!winnerSlot && aliveAll.length <= 1) winnerSlot = aliveAll[0] ?? null;
    const ended = winnerSlot !== null || (this.isMultiplayer && aliveHumans.length === 0);

    return {
      seq,
      elapsed: this.elapsed,
      phase: ended ? 'ended' : 'playing',
      winnerSlot,
      weather: this.weather,
      activeEvent: this.activeEvent ? { ...this.activeEvent } : null,
      factions: {
        0: { ...this.factions[0], allies: { ...this.factions[0].allies } },
        1: { ...this.factions[1], allies: { ...this.factions[1].allies } },
        2: { ...this.factions[2], allies: { ...this.factions[2].allies } },
        3: { ...this.factions[3], allies: { ...this.factions[3].allies } },
        4: { ...this.factions[4], allies: { ...this.factions[4].allies } },
      },
      factionHeroes: { ...this.factionHeroes },
      factionNames: { ...this.factionNames },
      supplyCrates: this.supplyCrates.map((c) => ({ ...c })),
      pings: this.pings.map((p) => ({ ...p })),
      ...(full ? { fullTiles: changedTiles } : { changedTiles }),
      attacks: this.attacks.slice(0, 12).map((a) => ({
        id: a.id,
        attacker: a.attacker,
        defender: a.defender,
        troops: a.troops,
        originX: a.originX,
        originY: a.originY,
        targetX: a.targetX,
        targetY: a.targetY,
      })),
      eventBanner: this.eventBanner ? { ...this.eventBanner } : null,
    };
  }

  public applySyncPayload(sync: GameSyncPayload) {
    this.elapsed = sync.elapsed;
    if (sync.weather !== this.weather) {
      this.weather = sync.weather;
      const wd = WEATHERS[sync.weather];
      this.pushNotification(`آب‌وهوا: ${wd.name}`, wd.accentHex);
    }
    this.activeEvent = sync.activeEvent ? { ...sync.activeEvent } : null;
    this.factionHeroes = { ...sync.factionHeroes };
    this.factionNames = { ...sync.factionNames };
    for (const fid of PLAYABLE_FACTIONS) {
      const sf = sync.factions[fid];
      if (!sf) continue;
      this.factions[fid] = { ...sf, allies: { ...sf.allies } };
    }
    const list = sync.fullTiles ?? sync.changedTiles ?? [];
    for (const d of list) {
      const t = this.tiles[d.idx];
      if (!t) continue;
      if (t.owner !== d.owner) t.captureFlash = 0.85;
      t.owner = d.owner;
      t.building = d.building;
      t.defenseType = d.defenseType;
      t.garrisonTroops = d.garrison;
      t.fireTimer = d.fire;
      t.empTimer = d.emp;
      t.craterTimer = d.crater;
      if (d.wall !== undefined) {
        t.wallHp = d.wall;
        t.hasWall = d.wall > 0;
      }
      t.defenseBonus = computeTileDefenseBonus(t);
    }
    this.supplyCrates = sync.supplyCrates.map((c) => ({ ...c }));
    // Keep any newly arrived pings from server
    for (const p of sync.pings) {
      if (!this.pings.some((x) => Math.abs(x.x - p.x) < 0.1 && Math.abs(x.y - p.y) < 0.1)) {
        this.pings.push({ ...p });
      }
    }
    if (sync.phase === 'ended' && this.phase === 'playing') {
      const won = sync.winnerSlot === this.localFactionId;
      this.finalizeMatch(won);
      if (won) sound.playVictory();
      else sound.playDefeat();
      this.setPhase(won ? 'victory' : 'defeat');
    }
  }

  public getSnapshot(): GameSnapshot {
    const me = this.localFactionId;
    const standings = PLAYABLE_FACTIONS.map((fid) => {
      const f = this.factions[fid];
      const share = this.totalLandTiles > 0 ? (f.tilesOwned / this.totalLandTiles) * 100 : 0;
      return {
        id: fid,
        name: this.factionNames[fid] || FACTIONS[fid].name,
        archetypeLabel: this.humanSlots.has(fid) ? 'بازیکن' : FACTIONS[fid].archetypeLabel,
        tiles: f.tilesOwned,
        share,
        troops: Math.round(f.troops),
        gold: Math.round(f.gold),
        alive: f.alive,
        borderHex: FACTIONS[fid].borderHex,
        isAlly: Boolean(this.factions[me].allies[fid] && this.factions[me].allies[fid]! > 0),
        allySeconds: Math.ceil(this.factions[me].allies[fid] ?? 0),
        missiles: f.missilesLaunched,
      };
    }).sort((a, b) => b.tiles - a.tiles);

    const defeatedBots = PLAYABLE_FACTIONS.filter((id) => id !== me && !this.factions[id].alive).length;
    const mCost = this.getMissileCost(me);

    let garrisonCount = 0;
    let garrisonTroops = 0;
    for (const t of this.tiles) {
      if (t.owner === me && t.garrisonTroops > 0) {
        garrisonCount++;
        garrisonTroops += t.garrisonTroops;
      }
    }

    const rank = getRankInfo(this.career.xp);
    const activeHero = this.factionHeroes[me] ?? this.heroId;

    return {
      phase: this.phase,
      mapId: this.mapId,
      difficulty: this.difficulty,
      heroId: activeHero,
      heroCooldown: this.heroCooldown,
      heroMaxCooldown: HEROES[activeHero].abilityCooldown,
      elapsed: this.elapsed,
      totalLandTiles: this.totalLandTiles,
      player: { ...this.factions[me] },
      standings,
      attackRatio: this.attackRatio,
      activeTool: this.activeTool,
      muted: sound.muted,
      canLaunchMissile: this.factions[me].silos > 0 && this.factions[me].gold >= mCost,
      missileCost: mCost,
      missileSalvo: this.missileSalvo,
      selectedBombType: this.selectedBombType,
      selectedDeployMode: this.selectedDeployMode,
      selectedDefenseType: this.selectedDefenseType,
      selectedAircraftType: this.selectedAircraftType,
      garrisonCount,
      garrisonTroops: Math.round(garrisonTroops),
      speedMultiplier: this.speedMultiplier,
      unlockedTechs: Array.from(this.unlockedTechs),
      notifications: this.notifications.map((n) => ({ ...n })),
      bestShare: this.bestShare,
      defeatedBots,
      comboCount: this.comboCount,
      comboMult: computeComboMultiplier(this.comboCount),
      comboTimer: this.comboTimer,
      comboMaxTimer: COMBO_WINDOW_SEC,
      bestCombo: this.bestCombo,
      cratesClaimed: this.cratesClaimed,
      activeCrateCount: this.supplyCrates.length,
      eventBanner: this.eventBanner ? { ...this.eventBanner } : null,
      careerLevel: rank.level,
      careerRankTitle: rank.title,
      careerXpPct: rank.progressPct,
      careerWins: this.career.wins,
      careerWinStreak: this.career.winStreak,
      careerBestWinTimeSec: this.career.bestWinTimeSec,
      lastXpGain: this.lastXpGain,
      lastMedals: this.lastMedals,
      nextCrateIn: Math.max(0, Math.ceil(this.nextCrateTimer)),
      weather: this.weather,
      activeEvent: this.activeEvent ? { ...this.activeEvent } : null,
      isMultiplayer: this.isMultiplayer,
      localFactionId: me,
      roomCode: this.roomCode,
      factionNames: { ...this.factionNames },
      factionHeroes: { ...this.factionHeroes },
    };
  }
}
