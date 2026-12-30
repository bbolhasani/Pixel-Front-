import React, { useEffect, useState } from 'react';
import { Crosshair, LogOut, Map as MapIcon, Minus, Plus, Send, X } from 'lucide-react';
import {
  AIRCRAFT_LIST,
  AIRCRAFT_TYPES,
  AircraftType,
  BOMB_LIST,
  BOMBS,
  BombType,
  BUILDING_CONFIG,
  ChatMessage,
  DEFENSE_LIST,
  DEFENSES,
  DefenseType,
  DEPLOY_LIST,
  DEPLOY_MODES,
  DeployMode,
  FACTIONS,
  FactionId,
  GameSnapshot,
  HEROES,
  TECH_LIST,
  TechId,
  ToolMode,
  VICTORY_LAND_SHARE,
  WALL_COST,
  WEATHERS,
} from '../game/types';
import {
  PxAircraftIcon,
  PxAnchor,
  PxBolt,
  PxBomb,
  PxChat,
  PxChip,
  PxClock,
  PxCoin,
  PxDefenseIcon,
  PxFlag,
  PxHandshake,
  PxMax,
  PxMissile,
  PxPause,
  PxPin,
  PxPlane,
  PxReset,
  PxRotateScreen,
  PxShield,
  PxSound,
  PxTank,
  PxUsers,
  PxWall,
  PxWeather,
} from './PixelIcons';
import { HeroPortrait } from './HeroPortrait';

export interface HudIconUrls {
  city: string;
  factory: string;
  barracks: string;
  airport: string;
  defense: string;
  flak: string;
  sam: string;
  artilleryDef: string;
  radar: string;
  port: string;
  silo: string;
  wall: string;
  flag: string;
  heart: string;
  fuel: string;
  ammo: string;
  lock: string;
  cursor: string;
  sword: string;
  jet: string;
  helicopter: string;
  warship: string;
  trade: string;
  transport: string;
}

interface HudProps {
  snapshot: GameSnapshot;
  icons: HudIconUrls | null;
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  onMinimapSeek: (normX: number, normY: number) => void;
  onSetRatio: (r: number) => void;
  onSetSalvo: (count: 1 | 3 | 5) => void;
  onSetBombType: (bombType: BombType) => void;
  onSetDeployMode: (mode: DeployMode) => void;
  onSetDefenseType: (defenseType: DefenseType) => void;
  onSetAircraftType: (aircraftType: AircraftType) => void;
  onCycleSpeed: () => void;
  onUnlockTech: (id: TechId) => void;
  onSetTool: (tool: ToolMode) => void;
  onTriggerAbility: () => void;
  onToggleAlliance: (botId: FactionId) => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onFitMap: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onCenterHq: () => void;
  wallEraseMode: boolean;
  onToggleWallErase: () => void;
  garrisonRecallMode: boolean;
  onToggleGarrisonRecall: () => void;
  chatMessages: ChatMessage[];
  onSendChat: (text: string) => void;
  onLeaveMultiplayer: () => void;
  isLandscape: boolean;
  isRotated90: boolean;
  viewportWidth: number;
  viewportHeight: number;
  onToggleOrientation: () => void;
}

interface ToolItem {
  id: ToolMode;
  label: string;
  cost: number;
  hotkey: string;
  desc: string;
  img?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  group: 'action' | 'build' | 'tactic';
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const Hud: React.FC<HudProps> = ({
  snapshot,
  icons,
  minimapRef,
  onMinimapSeek,
  onSetRatio,
  onSetSalvo,
  onSetBombType,
  onSetDeployMode,
  onSetDefenseType,
  onSetAircraftType,
  onCycleSpeed,
  onUnlockTech,
  onSetTool,
  onTriggerAbility,
  onToggleAlliance,
  onToggleMute,
  onTogglePause,
  onRestart,
  onFitMap,
  onZoomIn,
  onZoomOut,
  onCenterHq,
  wallEraseMode,
  onToggleWallErase,
  garrisonRecallMode,
  onToggleGarrisonRecall,
  chatMessages,
  onSendChat,
  onLeaveMultiplayer,
  isLandscape,
  isRotated90,
  viewportWidth,
  viewportHeight,
  onToggleOrientation,
}) => {
  const [showStandings, setShowStandings] = useState(false);
  const [showTech, setShowTech] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showMobileMap, setShowMobileMap] = useState(false);
  const [mobileTab, setMobileTab] = useState<'combat' | 'build' | 'tactic'>('combat');
  const [chatDraft, setChatDraft] = useState('');

  const isMobile = viewportWidth < 640 || viewportHeight < 500;
  const isShortLandscape = viewportHeight < 480 && viewportWidth > viewportHeight;
  const isWideDesktop = viewportWidth >= 1280;

  useEffect(() => {
    const t = snapshot.activeTool;
    if (t === 'attack' || t === 'deploy' || t === 'garrison' || t === 'wall' || t === 'missile') {
      setMobileTab('combat');
    } else if (t === 'ally' || t === 'ping') {
      setMobileTab('tactic');
    } else {
      setMobileTab('build');
    }
  }, [snapshot.activeTool]);
  const {
    player,
    standings,
    attackRatio,
    activeTool,
    totalLandTiles,
    elapsed,
    muted,
    notifications,
    heroId,
    heroCooldown,
    missileCost,
    missileSalvo,
    garrisonTroops,
    speedMultiplier,
    unlockedTechs,
    comboCount,
    comboMult,
    comboTimer,
    comboMaxTimer,
    eventBanner,
    activeCrateCount,
    selectedBombType,
    selectedDeployMode,
    selectedDefenseType,
    selectedAircraftType,
    weather,
    activeEvent,
    isMultiplayer,
    localFactionId,
    roomCode,
  } = snapshot;

  const weatherDef = WEATHERS[weather];
  const QUICK_CALLOUTS = ['حمله!', 'دفاع!', 'کمک!', 'بمباران!', 'صلح؟', 'آفرین!'];

  const comboFill =
    comboMaxTimer > 0 ? Math.max(0, Math.min(100, (comboTimer / comboMaxTimer) * 100)) : 0;
  const totalShareUsed = standings.reduce((acc, s) => acc + s.share, 0);
  const neutralShare = Math.max(0, 100 - totalShareUsed);
  const hasAffordableTech = TECH_LIST.some(
    (tech) => !unlockedTechs.includes(tech.id) && player.gold >= tech.cost
  );

  const hero = HEROES[heroId];
  const selectedBomb = BOMBS[selectedBombType];
  const heroSpriteUrl = icons
    ? hero.spriteIcon === 'tank'
      ? icons.sword
      : hero.spriteIcon === 'city'
      ? icons.city
      : hero.spriteIcon === 'warship'
      ? icons.warship
      : icons.jet
    : null;

  const landShare = totalLandTiles > 0 ? Math.min(100, (player.tilesOwned / totalLandTiles) * 100) : 0;
  const troopFill = player.maxTroops > 0 ? Math.min(100, (player.troops / player.maxTroops) * 100) : 0;
  const goalPct = Math.round(VICTORY_LAND_SHARE * 100);

  const tools: ToolItem[] = [
    {
      id: 'attack',
      label: 'حمله',
      cost: 0,
      hotkey: 'Q',
      desc: 'تصرف قلمرو مجاور یا حمله دریایی',
      img: icons?.sword,
      icon: <PxTank className="w-5 h-5" color="#00a8f0" />,
      group: 'action',
    },
    {
      id: 'deploy',
      label: 'اعزام',
      cost: 0,
      hotkey: 'U',
      desc: 'اعزام نیرو با تانک، کشتی یا هواپیما به هر نقطه نقشه',
      img: icons?.jet,
      icon: <PxPlane className="w-5 h-5" color="#feae34" />,
      group: 'action',
    },
    {
      id: 'garrison',
      label: 'مرزبانی',
      cost: 0,
      hotkey: 'X',
      desc:
        garrisonTroops > 0
          ? `استقرار نیرو در مرز (${garrisonTroops} مستقر · کلیک راست: بازگشت)`
          : 'استقرار ارتش روی مرز برای ضدحمله خودکار',
      icon: <PxShield className="w-5 h-5" color="#7dd3fc" />,
      group: 'action',
    },
    {
      id: 'wall',
      label: 'دیوار',
      cost: WALL_COST,
      hotkey: 'L',
      desc: 'بلوک مرزی مقاوم (بکشید تا دیوار بسازید · کلیک راست: حذف)',
      img: icons?.wall,
      icon: <PxWall className="w-5 h-5" color="#94a3b8" />,
      group: 'action',
    },
    {
      id: 'city',
      label: 'شهر',
      cost: BUILDING_CONFIG.city.cost,
      hotkey: BUILDING_CONFIG.city.hotkey,
      desc: BUILDING_CONFIG.city.effect,
      img: icons?.city,
      group: 'build',
    },
    {
      id: 'factory',
      label: 'کارخانه',
      cost: BUILDING_CONFIG.factory.cost,
      hotkey: 'E',
      desc: BUILDING_CONFIG.factory.effect,
      img: icons?.factory,
      group: 'build',
    },
    {
      id: 'barracks',
      label: 'پادگان',
      cost: BUILDING_CONFIG.barracks.cost,
      hotkey: BUILDING_CONFIG.barracks.hotkey,
      desc: BUILDING_CONFIG.barracks.effect,
      img: icons?.barracks,
      group: 'build',
    },
    {
      id: 'airport',
      label: 'فرودگاه',
      cost: BUILDING_CONFIG.airport.cost,
      hotkey: BUILDING_CONFIG.airport.hotkey,
      desc: BUILDING_CONFIG.airport.effect,
      img: icons?.airport,
      group: 'build',
    },
    {
      id: 'defense',
      label: 'دفاعی',
      cost: BUILDING_CONFIG.defense.cost,
      hotkey: 'R',
      desc: BUILDING_CONFIG.defense.effect,
      img:
        selectedDefenseType === 'radar'
          ? icons?.radar
          : selectedDefenseType === 'artillery'
          ? icons?.artilleryDef
          : selectedDefenseType === 'flak'
          ? icons?.flak
          : icons?.sam ?? icons?.defense,
      group: 'build',
    },
    {
      id: 'port',
      label: 'اسکله',
      cost: BUILDING_CONFIG.port.cost,
      hotkey: 'T',
      desc: 'تجارت و حمله دریایی (کنار آب)',
      img: icons?.port,
      group: 'build',
    },
    {
      id: 'silo',
      label: 'سیلو',
      cost: BUILDING_CONFIG.silo.cost,
      hotkey: 'Y',
      desc: BUILDING_CONFIG.silo.effect,
      img: icons?.silo,
      group: 'build',
    },
    {
      id: 'missile',
      label: missileSalvo > 1 ? `موشک ×${missileSalvo}` : 'موشک',
      cost: missileCost * missileSalvo,
      hotkey: 'F',
      desc:
        player.silos > 0
          ? `شلیک همزمان ${missileSalvo} موشک (موجودی: ${Math.floor(player.gold / missileCost)} شلیک)`
          : 'نیاز به ساخت سیلو',
      icon: <PxMissile className="w-5 h-5" color="#feae34" />,
      disabled: player.silos <= 0 || player.gold < missileCost,
      group: 'tactic',
    },
    {
      id: 'ally',
      label: 'اتحاد',
      cost: 0,
      hotkey: 'G',
      desc: 'پیمان صلح موقت با کشور دیگر',
      icon: <PxHandshake className="w-5 h-5" />,
      group: 'tactic',
    },
    {
      id: 'ping',
      label: 'علامت',
      cost: 0,
      hotkey: 'Z',
      desc: 'ارسال علامت تاکتیکی روی نقشه (Alt+کلیک)',
      icon: <PxPin className="w-5 h-5" color="#f472b6" />,
      group: 'tactic',
    },
  ];

  const actionTools = tools.filter((t) => t.group === 'action');
  const buildTools = tools.filter((t) => t.group === 'build');
  const tacticTools = tools.filter((t) => t.group === 'tactic');
  const missileTool = tools.find((t) => t.id === 'missile');
  const mobileCombatTools = missileTool ? [...actionTools, missileTool] : actionTools;
  const activeToolInfo = tools.find((t) => t.id === activeTool);

  const renderToolBtn = (t: ToolItem, compactGrid = false) => {
    const isSelected = activeTool === t.id;
    const canAfford = t.cost === 0 || player.gold >= t.cost;
    const locked = Boolean(t.disabled);
    return (
      <button
        key={t.id}
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onSetTool(t.id);
        }}
        title={`${t.label} [${t.hotkey}] — ${t.desc}`}
        className={`tactical-btn relative flex flex-col items-center justify-center ${
          compactGrid
            ? 'w-full min-h-[48px] px-0.5 py-1'
            : 'min-w-[44px] xl:min-w-[50px] px-1 py-1 shrink-0'
        } cursor-pointer ${
          isSelected
            ? 'bg-[#008fd0] text-white px-active-ring -translate-y-0.5'
            : locked
            ? 'bg-[#15202b] text-slate-400 opacity-65'
            : canAfford
            ? 'bg-[#1b2f43] text-slate-100 hover:bg-[#24405a]'
            : 'bg-[#1b242f] text-slate-400'
        }`}
      >
        {!compactGrid && (
          <span className="px-keycap hidden sm:inline-block absolute top-0.5 right-0.5 px-1 py-[1px] text-[9px] font-bold">
            {t.hotkey}
          </span>
        )}
        <div className="w-5 h-5 sm:w-6 sm:h-6 flex items-center justify-center mt-0.5">
          {t.img ? (
            <img src={t.img} alt="" className="w-5 h-5 sm:w-6 sm:h-6 pixel-canvas object-contain" />
          ) : (
            t.icon
          )}
        </div>
        <span className="text-[10px] font-bold leading-tight whitespace-nowrap mt-0.5 truncate max-w-full">
          {t.label}
        </span>
        {t.cost > 0 ? (
          <span
            className={`font-num text-[9px] sm:text-[10px] font-bold leading-none mt-0.5 ${
              canAfford ? 'text-[#feae34]' : 'text-rose-300'
            }`}
          >
            {t.cost}
          </span>
        ) : (
          <span className="text-[9px] leading-none text-emerald-300 font-semibold mt-0.5">آزاد</span>
        )}
      </button>
    );
  };

  const dominanceBarElement = (
    <div
      className="px-meter-track relative w-full h-2 sm:h-2.5 flex"
      data-testid="dominance-bar"
      title={`توازن قدرت نقشه · خط پیروزی: ${goalPct}%`}
    >
      {standings
        .slice()
        .sort((a, b) => a.id - b.id)
        .map((st) => (
          <div
            key={st.id}
            className="h-full"
            style={{
              width: `${Math.max(0, st.share)}%`,
              backgroundColor: st.borderHex,
              transition: 'width 200ms linear',
            }}
          />
        ))}
      <div style={{ width: `${neutralShare}%`, backgroundColor: '#485869' }} />
      <div
        className="absolute top-0 bottom-0 w-[2px] bg-white z-10"
        style={{ right: `${goalPct}%` }}
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-1.5 sm:p-2.5">
      {/* TOP PERIMETER BAR */}
      {isMobile ? (
        <div className="flex flex-col gap-1">
          <div className="tactical-panel pointer-events-auto px-2 py-1 flex items-center justify-between gap-1.5">
            {/* Compact Mobile Resource Trio */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="flex flex-col leading-tight min-w-[54px]">
                <span className="text-[9px] text-slate-300 font-semibold whitespace-nowrap">
                  نیرو <span className="font-num text-[#63c74d]">+{Math.round(player.troopsPerSec)}</span>
                </span>
                <span
                  className="font-num text-[11px] font-bold text-white whitespace-nowrap"
                  data-testid="hud-troops"
                >
                  {Math.round(player.troops)}/{Math.round(player.maxTroops)}
                </span>
                <div className="px-meter-track w-full h-1.5 mt-0.5">
                  <div className="px-meter-fill bg-[#00a8f0]" style={{ width: `${troopFill}%` }} />
                </div>
              </div>

              <div className="w-0.5 h-6 bg-[#3f2631] shrink-0" />

              <div className="flex flex-col leading-tight shrink-0">
                <span className="text-[9px] text-slate-300 font-semibold whitespace-nowrap">طلا</span>
                <span
                  className="font-num text-[11px] font-bold text-[#feae34] whitespace-nowrap"
                  data-testid="hud-gold"
                >
                  {Math.round(player.gold)}
                </span>
              </div>

              <div className="w-0.5 h-6 bg-[#3f2631] shrink-0" />

              <div className="flex flex-col leading-tight shrink-0">
                <span className="text-[9px] text-slate-300 font-semibold whitespace-nowrap">قلمرو</span>
                <span
                  className="font-num text-[11px] font-bold text-sky-300 whitespace-nowrap"
                  data-testid="hud-territory"
                >
                  {landShare.toFixed(1)}%
                </span>
              </div>
            </div>

            {/* Compact Mobile Top Actions (40px touch height) */}
            <div className="flex items-center gap-1 shrink-0">
              {isMultiplayer ? (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="chat-toggle-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowChat((s) => !s);
                    setShowStandings(false);
                    setShowTech(false);
                  }}
                  aria-label="پیام‌های اتاق"
                  className={`tactical-btn w-[38px] min-[390px]:w-10 h-10 flex items-center justify-center cursor-pointer ${
                    showChat ? 'bg-[#008fd0] text-white px-active-ring' : 'bg-[#1b2f43] text-slate-100'
                  }`}
                >
                  <PxChat className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="speed-toggle-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleSpeed();
                  }}
                  aria-label="سرعت بازی"
                  className={`tactical-btn min-w-[38px] min-[390px]:w-10 h-10 px-1 flex items-center justify-center font-num text-[11px] font-bold cursor-pointer ${
                    speedMultiplier > 1
                      ? 'bg-[#feae34] text-[#26161d]'
                      : 'bg-[#1b2f43] text-slate-100'
                  }`}
                >
                  {speedMultiplier}×
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                data-testid="tech-menu-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowTech((s) => !s);
                  setShowStandings(false);
                  setShowChat(false);
                }}
                aria-label="فناوری نظامی"
                className={`tactical-btn relative w-[38px] min-[390px]:w-10 h-10 flex items-center justify-center cursor-pointer ${
                  showTech ? 'bg-[#008fd0] text-white px-active-ring' : 'bg-[#1b2f43] text-slate-100'
                }`}
              >
                <PxChip className="w-4 h-4" />
                {hasAffordableTech && !showTech && (
                  <span className="absolute -top-1 -left-1 w-2.5 h-2.5 bg-[#feae34] border border-[#1a1116]" />
                )}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowStandings((s) => !s);
                  setShowTech(false);
                  setShowChat(false);
                }}
                aria-label="نمایش جدول نیروها"
                className={`tactical-btn w-[38px] min-[390px]:w-10 h-10 flex items-center justify-center cursor-pointer ${
                  showStandings
                    ? 'bg-[#008fd0] text-white px-active-ring'
                    : 'bg-[#1b2f43] text-slate-100'
                }`}
              >
                <PxUsers className="w-4 h-4" />
              </button>

              {!isMultiplayer ? (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePause();
                  }}
                  aria-label="مکث بازی"
                  className="tactical-btn w-[38px] min-[390px]:w-10 h-10 flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer"
                >
                  <PxPause className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onLeaveMultiplayer();
                  }}
                  aria-label="خروج از اتاق"
                  className="tactical-btn w-[38px] min-[390px]:w-10 h-10 flex items-center justify-center bg-[#4a1c24] text-rose-200 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Slim Mobile Dominance Strip */}
          {dominanceBarElement}
        </div>
      ) : (
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
          {/* Right in RTL: Primary Resource Readouts */}
          <div className="tactical-panel pointer-events-auto px-2.5 sm:px-3 py-1.5 flex items-center gap-2.5 sm:gap-4 w-full sm:w-auto justify-between sm:justify-start">
            {/* Troops */}
            <div className="flex items-center gap-2">
              {icons?.heart ? (
                <img src={icons.heart} alt="" className="w-5 h-5 sm:w-6 sm:h-6 pixel-canvas shrink-0" />
              ) : (
                <PxShield className="w-5 h-5" color="#38bdf8" />
              )}
              <div className="flex flex-col leading-tight min-w-[66px] sm:min-w-[82px]">
                <span className="text-[9px] sm:text-[10px] text-slate-300 font-semibold whitespace-nowrap">
                  نیرو{' '}
                  <span className="font-num text-[#63c74d] text-[9px]">
                    +{Math.round(player.troopsPerSec)}/s
                  </span>
                </span>
                <span
                  className="font-num text-xs sm:text-sm font-bold text-white whitespace-nowrap"
                  data-testid="hud-troops"
                >
                  {Math.round(player.troops)}/{Math.round(player.maxTroops)}
                </span>
                <div className="px-meter-track w-full h-2 mt-0.5">
                  <div
                    className="px-meter-fill bg-[#00a8f0]"
                    style={{ width: `${troopFill}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="w-0.5 h-8 bg-[#3f2631]" />

            {/* Gold */}
            <div className="flex items-center gap-1.5">
              <PxCoin className="w-5 h-5 hidden sm:block" />
              <div className="flex flex-col leading-tight">
                <span className="text-[9px] sm:text-[10px] text-slate-300 font-semibold whitespace-nowrap">
                  طلا{' '}
                  <span className="font-num text-[#feae34] text-[9px]">
                    +{player.goldPerSec.toFixed(1)}/s
                  </span>
                </span>
                <span
                  className="font-num text-xs sm:text-sm font-bold text-[#feae34] whitespace-nowrap"
                  data-testid="hud-gold"
                >
                  {Math.round(player.gold)}
                </span>
              </div>
            </div>

            <div className="w-0.5 h-8 bg-[#3f2631]" />

            {/* Territory */}
            <div className="flex items-center gap-1.5">
              <PxFlag className="w-4 h-4 hidden sm:block" color="#00a8f0" />
              <div className="flex flex-col leading-tight">
                <span className="text-[9px] sm:text-[10px] text-slate-300 font-semibold whitespace-nowrap">
                  قلمرو <span className="hidden sm:inline text-slate-400">(هدف {goalPct}%)</span>
                </span>
                <span
                  className="font-num text-xs sm:text-sm font-bold text-sky-300 whitespace-nowrap"
                  data-testid="hud-territory"
                >
                  {landShare.toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="hidden sm:block w-0.5 h-8 bg-[#3f2631]" />

            {/* Elapsed Timer */}
            <div className="hidden sm:flex items-center gap-1.5">
              <PxClock className="w-4 h-4" />
              <div className="flex flex-col leading-tight">
                <span className="text-[10px] text-slate-300 font-semibold">زمان</span>
                <span className="font-num text-xs font-bold text-slate-100">
                  {formatClock(elapsed)}
                </span>
              </div>
            </div>
          </div>

          {/* Center Compact Live Standings Strip + Segmented Tug-of-War Dominance Bar (Desktop) */}
          <div className="hidden xl:flex flex-col items-center gap-1 flex-1 pointer-events-none">
            <div className="tactical-panel pointer-events-auto px-3 py-1.5 flex flex-col gap-1 min-w-[400px]">
              <div className="flex items-center justify-center gap-3">
                {standings.map((st) => (
                  <div
                    key={st.id}
                    className={`flex items-center gap-1.5 text-[11px] whitespace-nowrap ${
                      st.alive ? 'opacity-100' : 'opacity-40 line-through'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 border border-[#1a1116] shrink-0"
                      style={{
                        backgroundColor: st.borderHex,
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45)',
                      }}
                    />
                    <span className="font-bold text-white">
                      {st.id === localFactionId ? 'شما' : st.name}
                    </span>
                    <span className="font-num text-[10px] text-sky-200">{st.share.toFixed(0)}%</span>
                    {st.id !== localFactionId && st.alive && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onToggleAlliance(st.id);
                        }}
                        title={st.isAlly ? 'لغو اتحاد' : 'پیمان صلح ۴۵ ثانیه‌ای'}
                        className={`px-1.5 py-0.5 text-[9px] font-bold border border-[#1a1116] cursor-pointer whitespace-nowrap ${
                          st.isAlly
                            ? 'bg-[#63c74d] text-[#11240e]'
                            : 'bg-[#20364c] text-slate-200 hover:bg-[#2c4a66]'
                        }`}
                      >
                        {st.isAlly ? `${st.allySeconds}s` : 'صلح'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {dominanceBarElement}
            </div>
            {notifications.length > 0 && (
              <div
                className="px-3 py-0.5 text-[11px] font-bold stroke-text text-center border-2 border-[#3f2631]"
                style={{
                  backgroundColor: 'rgba(16, 28, 40, 0.94)',
                  color: notifications[0].color,
                  boxShadow: '0 2px 0 #0c131a',
                }}
              >
                {notifications[0].text}
              </div>
            )}
          </div>

          {/* Utility Buttons Cluster */}
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
            {/* Weather Readout */}
            <div
              data-testid="weather-badge"
              title={`${weatherDef.name}: ${weatherDef.desc}`}
              className="tactical-panel h-8 sm:h-9 px-2 flex items-center gap-1.5 text-[11px] font-bold shrink-0"
              style={{ color: weatherDef.accentHex }}
            >
              <PxWeather kind={weather} className="w-4 h-4" />
              <span className="hidden md:inline">{weatherDef.name}</span>
            </div>

            {isMultiplayer && roomCode && (
              <div
                data-testid="room-code-badge"
                className="tactical-panel h-8 sm:h-9 px-2 flex items-center gap-1.5 text-[11px] font-bold text-[#feae34] shrink-0"
              >
                <span className="hidden sm:inline text-slate-300">اتاق</span>
                <span className="font-num tracking-wider" dir="ltr">
                  {roomCode}
                </span>
              </div>
            )}

            {isMultiplayer && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="chat-toggle-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowChat((s) => !s);
                  setShowStandings(false);
                  setShowTech(false);
                }}
                title="پیام‌ها و اعلان تاکتیکی"
                className={`tactical-btn h-8 sm:h-9 px-2 flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer ${
                  showChat ? 'bg-[#008fd0] text-white px-active-ring' : 'bg-[#1b2f43] text-slate-100'
                }`}
              >
                <PxChat className="w-4 h-4" />
                <span className="hidden sm:inline">پیام</span>
              </button>
            )}

            {!isMultiplayer && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="speed-toggle-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleSpeed();
                }}
                title="سرعت بازی"
                className={`tactical-btn h-8 sm:h-9 px-2 flex items-center justify-center font-num text-[11px] font-bold cursor-pointer ${
                  speedMultiplier > 1
                    ? 'bg-[#feae34] text-[#26161d]'
                    : 'bg-[#1b2f43] text-slate-100'
                }`}
              >
                {speedMultiplier}×
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              data-testid="tech-menu-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                setShowTech((s) => !s);
                setShowStandings(false);
                setShowChat(false);
              }}
              aria-label="فناوری نظامی"
              title="ارتقاء فناوری نظامی"
              className={`tactical-btn relative h-8 sm:h-9 px-2 flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer ${
                showTech ? 'bg-[#008fd0] text-white px-active-ring' : 'bg-[#1b2f43] text-slate-100'
              }`}
            >
              <PxChip className="w-4 h-4" />
              <span className="hidden sm:inline">فناوری</span>
              {hasAffordableTech && !showTech && (
                <span
                  className="absolute -top-1 -left-1 w-2.5 h-2.5 bg-[#feae34] border border-[#1a1116]"
                  title="ارتقاء جدید قابل خرید است"
                />
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setShowStandings((s) => !s);
                setShowTech(false);
                setShowChat(false);
              }}
              aria-label="نمایش جدول نیروها"
              title="جدول کشورها و اتحاد"
              className={`tactical-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center cursor-pointer ${
                showStandings
                  ? 'bg-[#008fd0] text-white px-active-ring'
                  : 'bg-[#1b2f43] text-slate-100'
              }`}
            >
              <PxUsers className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onFitMap();
              }}
              aria-label="تنظیم نمای نقشه"
              title="نمای کامل نقشه"
              className="tactical-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer"
            >
              <PxMax className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="orientation-toggle-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleOrientation();
              }}
              aria-label={isLandscape ? 'تغییر به حالت عمودی' : 'تغییر به حالت افقی'}
              title={isLandscape ? 'حالت عمودی' : 'حالت افقی'}
              className="tactical-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#1b2f43] hover:bg-[#24405a] text-slate-100 cursor-pointer"
            >
              <PxRotateScreen className="w-4 h-4" landscape={isLandscape} />
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'روشن کردن صدا' : 'قطع صدا'}
              title="صدا [M]"
              className="tactical-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer"
            >
              <PxSound muted={muted} className="w-4 h-4" />
            </button>

            {!isMultiplayer && (
              <>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePause();
                  }}
                  aria-label="مکث بازی"
                  title="مکث [P]"
                  className="tactical-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer"
                >
                  <PxPause className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRestart();
                  }}
                  aria-label="شروع مجدد"
                  title="شروع مجدد"
                  className="tactical-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer"
                >
                  <PxReset className="w-4 h-4" />
                </button>
              </>
            )}

            {isMultiplayer && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onLeaveMultiplayer();
                }}
                aria-label="خروج از اتاق"
                title="خروج از بازی آنلاین"
                className="tactical-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-[#4a1c24] text-rose-200 hover:bg-[#622630] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile Live Notification Toast (detached so top bar stays compact & non-overlapping) */}
      {isMobile && notifications.length > 0 && (
        <div
          className="fixed top-[74px] left-1/2 -translate-x-1/2 max-w-[60vw] px-2.5 py-0.5 text-[10px] font-bold stroke-text text-center border border-[#3f2631] truncate pointer-events-none z-10"
          style={{
            backgroundColor: 'rgba(16, 28, 40, 0.92)',
            color: notifications[0].color,
          }}
        >
          {notifications[0].text}
        </div>
      )}

      {/* Mobile / Tablet Floating Camera, Minimap & Orientation Controls */}
      {!isWideDesktop && (
        <div
          className={`fixed top-[74px] left-1.5 z-20 gap-1 pointer-events-auto ${
            isShortLandscape ? 'grid grid-cols-2' : 'flex flex-col'
          }`}
        >
          <button
            type="button"
            tabIndex={-1}
            data-testid="mobile-minimap-toggle"
            onClick={(e) => {
              e.currentTarget.blur();
              setShowMobileMap((s) => !s);
            }}
            aria-label="نقشه کوچک"
            title="نمایش نقشه تاکتیکی"
            className={`tactical-btn ${isShortLandscape ? 'w-9 h-9' : 'w-10 h-10'} flex items-center justify-center cursor-pointer ${
              showMobileMap ? 'bg-[#008fd0] text-white px-active-ring' : 'bg-[#1b2f43] text-slate-100'
            }`}
          >
            <MapIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="mobile-zoom-in"
            onClick={(e) => {
              e.currentTarget.blur();
              onZoomIn();
            }}
            aria-label="بزرگنمایی"
            title="بزرگنمایی نقشه"
            className={`tactical-btn ${isShortLandscape ? 'w-9 h-9' : 'w-10 h-10'} flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer`}
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="mobile-zoom-out"
            onClick={(e) => {
              e.currentTarget.blur();
              onZoomOut();
            }}
            aria-label="کوچک‌نمایی"
            title="کوچک‌نمایی نقشه"
            className={`tactical-btn ${isShortLandscape ? 'w-9 h-9' : 'w-10 h-10'} flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer`}
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="mobile-center-hq"
            onClick={(e) => {
              e.currentTarget.blur();
              onCenterHq();
            }}
            aria-label="مرکز ستاد"
            title="رفتن به ستاد خودی"
            className={`tactical-btn ${isShortLandscape ? 'w-9 h-9' : 'w-10 h-10'} flex items-center justify-center bg-[#1b2f43] text-[#feae34] cursor-pointer`}
          >
            <Crosshair className="w-4 h-4" />
          </button>
          {isMobile && (
            <>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onFitMap();
                }}
                aria-label="تنظیم نمای نقشه"
                title="نمای کامل نقشه"
                className={`tactical-btn ${isShortLandscape ? 'w-9 h-9' : 'w-10 h-10'} flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer`}
              >
                <PxMax className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={muted ? 'روشن کردن صدا' : 'قطع صدا'}
                title="صدا"
                className={`tactical-btn ${isShortLandscape ? 'w-9 h-9' : 'w-10 h-10'} flex items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer`}
              >
                <PxSound muted={muted} className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="orientation-toggle-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleOrientation();
                }}
                aria-label={isLandscape ? 'تغییر به حالت عمودی' : 'تغییر به حالت افقی'}
                title={isLandscape ? 'حالت عمودی' : 'حالت افقی'}
                className={`tactical-btn ${isShortLandscape ? 'w-9 h-9' : 'w-10 h-10'} flex items-center justify-center bg-[#1b2f43] text-[#feae34] cursor-pointer`}
              >
                <PxRotateScreen className="w-4 h-4" landscape={isLandscape} />
              </button>
            </>
          )}
        </div>
      )}

      {/* Live Conquest Combo, Active World Event & Supply Drop Alerts */}
      {(comboCount >= 2 || activeCrateCount > 0 || activeEvent) && (
        <div className="fixed top-[74px] sm:top-16 right-1.5 sm:right-3 flex flex-col items-end gap-1 pointer-events-none z-20 max-w-[165px] sm:max-w-none">
          {activeEvent && (
            <div
              className="tactical-panel px-2 sm:px-2.5 py-1 sm:py-1.5 min-w-[136px] sm:min-w-[162px] flex flex-col gap-0.5 sm:gap-1"
              style={{ borderColor: activeEvent.color }}
              data-testid="world-event-badge"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-extrabold">
                <span className="flex items-center gap-1 truncate" style={{ color: activeEvent.color }}>
                  <PxBolt className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" color={activeEvent.color} />
                  {activeEvent.name}
                </span>
                <span className="font-num text-[9px] sm:text-[10px] text-white shrink-0">
                  {Math.ceil(activeEvent.remaining)}s
                </span>
              </div>
              <div className="hidden sm:block text-[9px] text-slate-200 leading-tight">{activeEvent.desc}</div>
              <div className="px-meter-track w-full h-1.5 sm:h-2">
                <div
                  className="px-meter-fill"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, (activeEvent.remaining / Math.max(1, activeEvent.duration)) * 100)
                    )}%`,
                    backgroundColor: activeEvent.color,
                    transition: 'width 150ms linear',
                  }}
                />
              </div>
            </div>
          )}
          {comboCount >= 2 && (
            <div
              className="tactical-panel px-2 sm:px-2.5 py-1 sm:py-1.5 min-w-[120px] sm:min-w-[138px] flex flex-col gap-0.5 sm:gap-1"
              data-testid="combo-badge"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] sm:text-xs font-extrabold">
                <span className="text-[#feae34]">زنجیره فتح</span>
                <span className="font-num text-[9px] sm:text-[10px] text-white">
                  ×{comboMult} ({comboCount})
                </span>
              </div>
              <div className="px-meter-track w-full h-1.5 sm:h-2">
                <div
                  className="px-meter-fill bg-[#feae34]"
                  style={{ width: `${comboFill}%`, transition: 'width 100ms linear' }}
                />
              </div>
            </div>
          )}
          {activeCrateCount > 0 && (
            <div
              className="tactical-panel px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-bold text-[#feae34]"
              style={{ borderColor: '#feae34' }}
              data-testid="crate-alert"
            >
              محموله امدادی ({activeCrateCount})
            </div>
          )}
        </div>
      )}

      {/* Dramatic Non-Blocking Pixel Event Banner */}
      {eventBanner && (
        <div
          className="tactical-panel pixel-rivets fixed top-24 left-1/2 -translate-x-1/2 pointer-events-none z-20 flex flex-col items-center text-center px-4 sm:px-6 py-1.5 sm:py-2 transition-opacity max-w-[90vw]"
          style={{
            borderColor: eventBanner.color,
            opacity: Math.min(1, eventBanner.life / 0.45),
          }}
          data-testid="event-banner"
        >
          <div
            className="text-base sm:text-xl font-extrabold stroke-text whitespace-nowrap"
            style={{ color: eventBanner.color }}
          >
            {eventBanner.title}
          </div>
          <div className="text-[11px] sm:text-xs font-semibold text-slate-100 truncate max-w-full">
            {eventBanner.subtitle}
          </div>
        </div>
      )}

      {/* Expandable Standings & Diplomacy Panel */}
      {showStandings && (
        <div className="fixed top-[74px] sm:top-16 left-2 right-2 sm:right-auto sm:left-3 sm:w-64 tactical-panel pixel-rivets pointer-events-auto p-3 flex flex-col gap-1.5 z-30 max-h-[55dvh] overflow-y-auto px-scroll">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-[#feae34] border-b-2 border-[#3f2631] pb-1">
            <span>قدرت‌ها و اتحاد</span>
            <div className="flex items-center gap-2">
              <span className="font-num text-[9px] text-slate-300">% · نیرو</span>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowStandings(false)}
                aria-label="بستن جدول"
                className="tactical-btn w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center bg-[#1b2f43] text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          </div>
          {standings.map((st) => (
            <div
              key={st.id}
              className={`flex items-center justify-between gap-1.5 text-xs py-1 ${
                st.alive ? 'opacity-100' : 'opacity-40 line-through'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-3 h-3 border border-[#1a1116] shrink-0"
                  style={{
                    backgroundColor: st.borderHex,
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45)',
                  }}
                />
                <span className="font-bold truncate text-[11px] text-white">{st.name}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-num text-[10px] text-sky-200">{st.share.toFixed(0)}%</span>
                <span className="font-num text-[10px] text-amber-200 min-w-[28px] text-left">
                  {st.troops}
                </span>
                {st.id !== localFactionId && st.alive && (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleAlliance(st.id);
                    }}
                    title={st.isAlly ? 'لغو اتحاد' : 'پیمان صلح ۴۵ ثانیه‌ای'}
                    className={`tactical-btn px-2.5 py-2 sm:px-2 sm:py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                      st.isAlly
                        ? 'bg-[#63c74d] text-[#11240e]'
                        : 'bg-[#20364c] text-slate-200 hover:bg-[#2c4a66]'
                    }`}
                  >
                    {st.isAlly ? `${st.allySeconds}s` : 'اتحاد'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Expandable Military Tech Upgrades Panel */}
      {showTech && (
        <div className="fixed top-[74px] sm:top-16 left-2 right-2 sm:right-auto sm:left-3 sm:w-76 tactical-panel pixel-rivets pointer-events-auto p-3 flex flex-col gap-2 z-30 max-h-[55dvh] overflow-y-auto px-scroll">
          <div className="flex items-center justify-between text-xs font-extrabold text-[#feae34] border-b-2 border-[#3f2631] pb-1">
            <span>فناوری‌های نظامی</span>
            <div className="flex items-center gap-2">
              <span className="font-num text-[10px] text-slate-300">{unlockedTechs.length}/3</span>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowTech(false)}
                aria-label="بستن فناوری"
                className="tactical-btn w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center bg-[#1b2f43] text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          </div>
          {TECH_LIST.map((tech) => {
            const owned = unlockedTechs.includes(tech.id);
            const canAfford = player.gold >= tech.cost;
            return (
              <button
                key={tech.id}
                type="button"
                tabIndex={-1}
                data-testid={`tech-${tech.id}`}
                disabled={owned}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onUnlockTech(tech.id);
                }}
                className={`tactical-btn p-2.5 text-right flex items-center justify-between gap-2 ${
                  owned
                    ? 'bg-[#1d3b26] border-[#63c74d] text-emerald-200 cursor-default'
                    : canAfford
                    ? 'bg-[#1b354e] hover:bg-[#244666] text-white cursor-pointer'
                    : 'bg-[#141f2b] text-slate-400 cursor-pointer'
                }`}
              >
                <div className="flex flex-col leading-tight">
                  <span
                    className="text-xs font-extrabold"
                    style={{ color: owned ? '#86efac' : tech.accentHex }}
                  >
                    {tech.name}
                  </span>
                  <span className="text-[10px] text-slate-300 mt-0.5">{tech.desc}</span>
                </div>
                <span
                  className={`font-num text-[10px] font-bold shrink-0 ${
                    owned ? 'text-emerald-300' : canAfford ? 'text-[#feae34]' : 'text-rose-300'
                  }`}
                >
                  {owned ? 'فعال' : `${tech.cost}`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Expandable Multiplayer Tactical Chat & Quick Callouts */}
      {isMultiplayer && showChat && (
        <div
          className="fixed top-[74px] sm:top-16 left-2 right-2 sm:right-auto sm:left-3 sm:w-76 tactical-panel pixel-rivets pointer-events-auto p-3 flex flex-col gap-2 z-30 max-h-[60dvh] overflow-y-auto px-scroll"
          data-testid="chat-drawer"
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-[#63c74d] border-b-2 border-[#3f2631] pb-1">
            <span>ارتباط تاکتیکی اتاق</span>
            <div className="flex items-center gap-2">
              <span className="font-num text-[10px] text-slate-300" dir="ltr">
                {roomCode}
              </span>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowChat(false)}
                aria-label="بستن پیام‌ها"
                className="tactical-btn w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center bg-[#1b2f43] text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          </div>
          <div className="pixel-inset max-h-40 overflow-y-auto px-scroll flex flex-col gap-1 text-[11px] p-2">
            {chatMessages.length === 0 ? (
              <div className="text-slate-400 text-center py-2 text-[10px]">
                هنوز پیامی ارسال نشده است
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div key={msg.id} className="leading-snug break-words">
                  {msg.isSystem ? (
                    <span className="text-amber-200 text-[10px] font-semibold">• {msg.text}</span>
                  ) : (
                    <>
                      <span
                        className="font-extrabold ml-1"
                        style={{ color: FACTIONS[msg.owner]?.borderHex || '#7dd3fc' }}
                      >
                        {msg.senderName}:
                      </span>
                      <span className="text-slate-100">{msg.text}</span>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {QUICK_CALLOUTS.map((label) => (
              <button
                key={label}
                type="button"
                tabIndex={-1}
                onClick={() => onSendChat(label)}
                className="tactical-btn px-1.5 py-1.5 bg-[#1b334a] hover:bg-[#274868] text-[10px] font-bold text-amber-200 cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = chatDraft.trim();
              if (!trimmed) return;
              onSendChat(trimmed);
              setChatDraft('');
            }}
          >
            <input
              type="text"
              maxLength={120}
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="پیام کوتاه..."
              className="pixel-inset flex-1 min-w-0 px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-[#00a8f0]"
            />
            <button
              type="submit"
              className="tactical-btn w-9 h-9 bg-[#008fd0] hover:bg-[#19abeb] flex items-center justify-center text-white cursor-pointer shrink-0"
              aria-label="ارسال پیام"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Single Interactive Pixel Radar Minimap (Always visible on wide desktop, toggleable on mobile/tablet) */}
      {(isWideDesktop || showMobileMap) && (
        <div
          className={
            isWideDesktop
              ? 'flex fixed bottom-[92px] min-[1420px]:bottom-2.5 left-2.5 z-20 flex-col pointer-events-auto'
              : `flex fixed top-[74px] ${isShortLandscape ? 'left-[84px]' : 'left-13'} z-20 flex-col pointer-events-auto`
          }
        >
          <div className="tactical-panel p-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between px-0.5 text-[9px] font-bold text-slate-300">
              <span>نقشه تاکتیکی</span>
              <span className="font-num text-[8px] text-[#feae34]">96×56</span>
            </div>
            <canvas
              ref={minimapRef}
              width={140}
              height={82}
              data-testid="tactical-minimap"
              onPointerDown={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const nx = isRotated90 ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
                const ny = isRotated90 ? (r.right - e.clientX) / r.width : (e.clientY - r.top) / r.height;
                onMinimapSeek(nx, ny);
              }}
              onPointerMove={(e) => {
                if (e.buttons !== 1) return;
                const r = e.currentTarget.getBoundingClientRect();
                const nx = isRotated90 ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
                const ny = isRotated90 ? (r.right - e.clientX) / r.width : (e.clientY - r.top) / r.height;
                onMinimapSeek(nx, ny);
              }}
              className="block border-2 border-[#3f2631] cursor-pointer pixel-canvas"
            />
          </div>
        </div>
      )}

      {/* UNIFIED BOTTOM COMMAND DOCK */}
      <div className="flex flex-col items-center gap-1 sm:gap-1.5">
        {activeTool === 'missile' ? (
          <div className="tactical-panel pointer-events-auto px-2 py-1.5 flex flex-nowrap sm:flex-wrap items-center justify-start sm:justify-center gap-1.5 sm:gap-2 text-xs max-w-[97vw] overflow-x-auto">
            <div className="flex items-center gap-1.5 shrink-0 sm:flex-wrap sm:justify-center">
              {BOMB_LIST.map((b) => {
                const discounted = Math.round(b.cost * hero.missileCostMult);
                const selected = selectedBombType === b.id;
                const affordable = player.gold >= discounted;
                return (
                  <button
                    key={b.id}
                    type="button"
                    tabIndex={-1}
                    data-testid={`bomb-${b.id}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetBombType(b.id);
                    }}
                    title={`${b.name} — ${b.shortDesc}`}
                    className={`tactical-btn px-2 py-1 flex items-center gap-1.5 leading-tight cursor-pointer shrink-0 min-h-[40px] ${
                      selected
                        ? 'bg-[#214566] text-white px-active-ring'
                        : affordable
                        ? 'bg-[#152536] text-slate-200 hover:bg-[#1e354d]'
                        : 'bg-[#131d27] text-slate-400 opacity-70'
                    }`}
                    style={{ borderColor: selected ? b.accentHex : '#1a1116' }}
                  >
                    <PxBomb type={b.id} className="w-4 h-4 shrink-0" />
                    <div className="flex flex-col items-start">
                      <span
                        className="text-[10px] sm:text-[11px] font-bold whitespace-nowrap"
                        style={{ color: selected ? b.accentHex : undefined }}
                      >
                        {b.name}
                      </span>
                      <span
                        className={`font-num text-[9px] font-bold ${
                          affordable ? 'text-[#feae34]' : 'text-rose-300'
                        }`}
                      >
                        {discounted}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="w-0.5 h-7 bg-[#3f2631] shrink-0" />
            <div className="flex items-center gap-1 shrink-0">
              {([1, 3, 5] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  tabIndex={-1}
                  data-testid={`salvo-${cnt}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSetSalvo(cnt);
                  }}
                  className={`tactical-btn min-w-[40px] min-h-[40px] px-2 py-1 font-num text-[11px] font-bold cursor-pointer ${
                    missileSalvo === cnt
                      ? 'bg-[#e43b44] text-white'
                      : 'bg-[#1b2f43] text-slate-200 hover:bg-[#2a455e]'
                  }`}
                >
                  {cnt}×
                </button>
              ))}
              <span className="text-[10px] text-slate-200 mr-1.5 hidden md:inline">
                {selectedBomb.shortDesc} ·{' '}
                <span className="font-num text-[#feae34]">{missileCost * missileSalvo}</span>
              </span>
            </div>
          </div>
        ) : activeTool === 'defense' ? (
          <div
            className="tactical-panel pointer-events-auto px-2 py-1.5 grid grid-cols-4 sm:flex sm:flex-wrap items-center justify-center gap-1 sm:gap-2 text-xs w-full sm:w-auto max-w-[97vw]"
            data-testid="defense-bar"
          >
            {DEFENSE_LIST.map((df) => {
              const selected = selectedDefenseType === df.id;
              const affordable = player.gold >= df.cost;
              return (
                <button
                  key={df.id}
                  type="button"
                  tabIndex={-1}
                  data-testid={`defense-${df.id}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSetDefenseType(df.id);
                  }}
                  title={`${df.name} — ${df.shortDesc}`}
                  className={`tactical-btn px-1.5 sm:px-2.5 py-1 min-h-[40px] flex items-center justify-center sm:justify-start gap-1 sm:gap-2 leading-tight cursor-pointer ${
                    selected
                      ? 'bg-[#214566] text-white px-active-ring'
                      : affordable
                      ? 'bg-[#152536] text-slate-200 hover:bg-[#1e354d]'
                      : 'bg-[#131d27] text-slate-400 opacity-70'
                  }`}
                  style={{ borderColor: selected ? df.accentHex : '#1a1116' }}
                >
                  {(() => {
                    const defImg =
                      df.id === 'radar'
                        ? icons?.radar
                        : df.id === 'sam'
                        ? icons?.sam
                        : df.id === 'artillery'
                        ? icons?.artilleryDef
                        : icons?.flak;
                    return defImg ? (
                      <img src={defImg} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                    ) : (
                      <PxDefenseIcon className="w-4 h-4 shrink-0" type={df.id} />
                    );
                  })()}
                  <div className="flex flex-col items-start min-w-0">
                    <span
                      className="text-[9px] sm:text-[11px] font-bold truncate max-w-full"
                      style={{ color: selected ? df.accentHex : undefined }}
                    >
                      {df.name}
                    </span>
                    <span
                      className={`font-num text-[9px] font-bold ${
                        affordable ? 'text-[#feae34]' : 'text-rose-300'
                      }`}
                    >
                      {df.cost}
                    </span>
                  </div>
                </button>
              );
            })}
            <span className="text-[10px] text-slate-200 hidden md:inline mr-1">
              {DEFENSES[selectedDefenseType].shortDesc}
            </span>
          </div>
        ) : activeTool === 'deploy' ? (
          isMobile ? (
            /* Single compact unified strip on mobile: Land | Ship | Air + 4 aircraft */
            <div
              className="tactical-panel pointer-events-auto px-2 py-1.5 flex items-center gap-1.5 text-xs max-w-[97vw] overflow-x-auto"
              data-testid="deploy-bar"
            >
              {DEPLOY_LIST.filter((d) => d.id !== 'air').map((d) => {
                const cost = d.id === 'ship' && player.ports > 0 ? 0 : d.cost;
                const selected = selectedDeployMode === d.id;
                const affordable = player.gold >= cost && player.troops >= 16;
                return (
                  <button
                    key={d.id}
                    type="button"
                    tabIndex={-1}
                    data-testid={`deploy-${d.id}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetDeployMode(d.id);
                    }}
                    className={`tactical-btn px-2 py-1 min-h-[40px] flex items-center gap-1.5 leading-tight cursor-pointer shrink-0 ${
                      selected
                        ? 'bg-[#214566] text-white px-active-ring'
                        : affordable
                        ? 'bg-[#152536] text-slate-200'
                        : 'bg-[#131d27] text-slate-400 opacity-70'
                    }`}
                    style={{ borderColor: selected ? d.accentHex : '#1a1116' }}
                  >
                    {d.id === 'ship' ? (
                      icons?.transport ? (
                        <img src={icons.transport} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                      ) : (
                        <PxAnchor className="w-4 h-4 shrink-0" color={d.accentHex} />
                      )
                    ) : icons?.sword ? (
                      <img src={icons.sword} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                    ) : (
                      <PxTank className="w-4 h-4 shrink-0" color={d.accentHex} />
                    )}
                    <div className="flex flex-col items-start">
                      <span className="text-[10px] font-bold whitespace-nowrap">{d.name}</span>
                      <span className={`font-num text-[9px] font-bold ${affordable ? 'text-[#feae34]' : 'text-rose-300'}`}>
                        {cost === 0 ? 'رایگان' : cost}
                      </span>
                    </div>
                  </button>
                );
              })}
              <div className="w-0.5 h-7 bg-[#3f2631] shrink-0" />
              {AIRCRAFT_LIST.map((ac) => {
                const selected = selectedDeployMode === 'air' && selectedAircraftType === ac.id;
                const noAirport = player.airports <= 0;
                const affordable = !noAirport && player.gold >= ac.cost && (!ac.usesTroops || player.troops >= 16);
                const acImg = ac.id === 'gunship' ? icons?.helicopter : icons?.jet;
                return (
                  <button
                    key={ac.id}
                    type="button"
                    tabIndex={-1}
                    data-testid={`aircraft-${ac.id}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetDeployMode('air');
                      onSetAircraftType(ac.id);
                    }}
                    className={`tactical-btn px-2 py-1 min-h-[40px] flex items-center gap-1.5 leading-tight cursor-pointer shrink-0 ${
                      selected
                        ? 'bg-[#214566] text-white px-active-ring'
                        : affordable
                        ? 'bg-[#152536] text-slate-200'
                        : 'bg-[#131d27] text-slate-400 opacity-70'
                    }`}
                    style={{ borderColor: selected ? ac.accentHex : '#1a1116' }}
                  >
                    {acImg ? (
                      <img src={acImg} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                    ) : (
                      <PxAircraftIcon className="w-4 h-4 shrink-0" type={ac.id} />
                    )}
                    <div className="flex flex-col items-start">
                      <span className="text-[10px] font-bold whitespace-nowrap" style={{ color: selected ? ac.accentHex : undefined }}>
                        {ac.name}
                      </span>
                      <span className={`font-num text-[9px] font-bold ${affordable ? 'text-[#feae34]' : 'text-rose-300'}`}>
                        {noAirport ? 'نیاز به فرودگاه' : `${ac.cost}${!ac.usesTroops ? ' · آزاد' : ''}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 max-w-[96vw]" data-testid="deploy-bar">
              {selectedDeployMode === 'air' && (
                <div
                  className="tactical-panel pointer-events-auto px-2 py-1 flex flex-wrap items-center justify-center gap-1.5 text-xs"
                  data-testid="aircraft-bar"
                >
                  {AIRCRAFT_LIST.map((ac) => {
                    const selected = selectedAircraftType === ac.id;
                    const noAirport = player.airports <= 0;
                    const affordable = !noAirport && player.gold >= ac.cost && (!ac.usesTroops || player.troops >= 16);
                    const acImg = ac.id === 'gunship' ? icons?.helicopter : icons?.jet;
                    return (
                      <button
                        key={ac.id}
                        type="button"
                        tabIndex={-1}
                        data-testid={`aircraft-${ac.id}`}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSetAircraftType(ac.id);
                        }}
                        title={noAirport ? 'ابتدا فرودگاه بسازید' : `${ac.name} — ${ac.shortDesc}`}
                        className={`tactical-btn px-2 py-1 flex items-center gap-1.5 leading-tight cursor-pointer ${
                          selected
                            ? 'bg-[#214566] text-white px-active-ring'
                            : affordable
                            ? 'bg-[#152536] text-slate-200 hover:bg-[#1e354d]'
                            : 'bg-[#131d27] text-slate-400 opacity-70'
                        }`}
                        style={{ borderColor: selected ? ac.accentHex : '#1a1116' }}
                      >
                        {acImg ? (
                          <img src={acImg} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                        ) : (
                          <PxAircraftIcon className="w-4 h-4" type={ac.id} />
                        )}
                        <div className="flex flex-col items-start">
                          <span
                            className="text-[10px] font-bold whitespace-nowrap"
                            style={{ color: selected ? ac.accentHex : undefined }}
                          >
                            {ac.name}
                          </span>
                          <span
                            className={`font-num text-[9px] font-bold ${
                              affordable ? 'text-[#feae34]' : 'text-rose-300'
                            }`}
                          >
                            {ac.cost}{!ac.usesTroops ? ' · آزاد' : ''}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                  {player.airports <= 0 && (
                    <span className="flex items-center gap-1 px-2 text-[10px] font-bold text-amber-300">
                      {icons?.lock && <img src={icons.lock} alt="" className="w-3.5 h-3.5 pixel-canvas" />}
                      نیاز به ساخت فرودگاه
                    </span>
                  )}
                </div>
              )}
              <div className="tactical-panel pointer-events-auto px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-2 text-xs">
                {DEPLOY_LIST.map((d) => {
                  const cost =
                    d.id === 'ship' && player.ports > 0
                      ? 0
                      : d.id === 'air'
                      ? AIRCRAFT_TYPES[selectedAircraftType].cost
                      : d.cost;
                  const needsTroops = d.id !== 'air' || AIRCRAFT_TYPES[selectedAircraftType].usesTroops;
                  const noAirport = d.id === 'air' && player.airports <= 0;
                  const selected = selectedDeployMode === d.id;
                  const affordable = !noAirport && player.gold >= cost && (!needsTroops || player.troops >= 16);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      tabIndex={-1}
                      data-testid={`deploy-${d.id}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSetDeployMode(d.id);
                      }}
                      title={noAirport ? 'ابتدا فرودگاه بسازید' : `${d.name} — ${d.shortDesc}`}
                      className={`tactical-btn px-2.5 py-1 flex items-center gap-2 leading-tight cursor-pointer ${
                        selected
                          ? 'bg-[#214566] text-white px-active-ring'
                          : affordable
                          ? 'bg-[#152536] text-slate-200 hover:bg-[#1e354d]'
                          : 'bg-[#131d27] text-slate-400 opacity-70'
                      }`}
                      style={{ borderColor: selected ? d.accentHex : '#1a1116' }}
                    >
                      {d.id === 'air' ? (
                        icons?.jet ? (
                          <img src={icons.jet} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                        ) : (
                          <PxPlane className="w-4 h-4" color={d.accentHex} />
                        )
                      ) : d.id === 'ship' ? (
                        icons?.transport ? (
                          <img src={icons.transport} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                        ) : (
                          <PxAnchor className="w-4 h-4" color={d.accentHex} />
                        )
                      ) : icons?.sword ? (
                        <img src={icons.sword} alt="" className="w-5 h-5 pixel-canvas object-contain shrink-0" />
                      ) : (
                        <PxTank className="w-4 h-4" color={d.accentHex} />
                      )}
                      <div className="flex flex-col items-start">
                        <span
                          className="text-[11px] font-bold"
                          style={{ color: selected ? d.accentHex : undefined }}
                        >
                          {d.name}
                        </span>
                        <span
                          className={`font-num text-[9px] font-bold ${
                            affordable ? 'text-[#feae34]' : 'text-rose-300'
                          }`}
                        >
                          {noAirport ? 'نیاز به فرودگاه' : cost === 0 ? 'رایگان' : `${cost}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
                <span className="text-[10px] text-slate-200 hidden md:inline mr-1">
                  {selectedDeployMode === 'air'
                    ? player.airports <= 0
                      ? 'برای بلند کردن هواپیما ابتدا یک فرودگاه [K] بسازید'
                      : AIRCRAFT_TYPES[selectedAircraftType].shortDesc
                    : DEPLOY_MODES[selectedDeployMode].shortDesc}
                </span>
              </div>
            </div>
          )
        ) : activeTool === 'wall' && isMobile ? (
          <div className="tactical-panel pointer-events-auto px-2 py-1 flex items-center gap-1.5 text-[11px]">
            <button
              type="button"
              tabIndex={-1}
              onClick={() => wallEraseMode && onToggleWallErase()}
              className={`tactical-btn min-h-[40px] px-3 py-1.5 font-bold cursor-pointer ${
                !wallEraseMode ? 'bg-[#008fd0] text-white px-active-ring' : 'bg-[#152536] text-slate-300'
              }`}
            >
              ساخت دیوار ({WALL_COST})
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => !wallEraseMode && onToggleWallErase()}
              className={`tactical-btn min-h-[40px] px-3 py-1.5 font-bold cursor-pointer ${
                wallEraseMode ? 'bg-[#e43b44] text-white px-active-ring' : 'bg-[#152536] text-slate-300'
              }`}
            >
              حذف دیوار
            </button>
          </div>
        ) : activeTool === 'garrison' && isMobile ? (
          <div className="tactical-panel pointer-events-auto px-2 py-1 flex items-center gap-1.5 text-[11px]">
            <button
              type="button"
              tabIndex={-1}
              onClick={() => garrisonRecallMode && onToggleGarrisonRecall()}
              className={`tactical-btn min-h-[40px] px-3 py-1.5 font-bold cursor-pointer ${
                !garrisonRecallMode ? 'bg-[#008fd0] text-white px-active-ring' : 'bg-[#152536] text-slate-300'
              }`}
            >
              استقرار نیرو
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => !garrisonRecallMode && onToggleGarrisonRecall()}
              className={`tactical-btn min-h-[40px] px-3 py-1.5 font-bold cursor-pointer ${
                garrisonRecallMode ? 'bg-[#feae34] text-[#26161d] px-active-ring' : 'bg-[#152536] text-slate-300'
              }`}
            >
              بازگشت نیرو ({garrisonTroops})
            </button>
          </div>
        ) : (
          !isMobile &&
          activeToolInfo && (
            <div
              className="px-3 py-0.5 text-[11px] font-semibold text-amber-200 pointer-events-none border-2 border-[#3f2631] stroke-text"
              style={{ backgroundColor: 'rgba(16, 28, 40, 0.92)' }}
            >
              {activeToolInfo.label}: {activeToolInfo.desc}
            </div>
          )
        )}

        {isMobile ? (
          /* MOBILE CATEGORIZED THUMB DOCK (Zero horizontal scroll, >=36x40px targets, compact height) */
          <div className="tactical-panel pointer-events-auto w-full px-1.5 py-1.5 flex flex-col gap-1.5">
            {/* Row 1: Hero Ability + Ratio Presets + 3 Category Tabs */}
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                tabIndex={-1}
                data-testid="hero-ability-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerAbility();
                }}
                className={`tactical-btn h-10 px-1.5 flex items-center gap-1 cursor-pointer shrink-0 ${
                  heroCooldown <= 0
                    ? 'bg-[#264b25] text-white px-ready-flash'
                    : 'bg-[#15202b] text-slate-300'
                }`}
                style={{ borderColor: heroCooldown <= 0 ? hero.accentHex : '#1a1116' }}
              >
                <HeroPortrait heroId={heroId} className="w-5 h-5 border border-[#3f2631] shrink-0" />
                <span
                  className={`text-[10px] font-bold leading-none whitespace-nowrap ${
                    heroCooldown <= 0 ? 'text-[#63c74d]' : 'font-num text-[#7dd3fc]'
                  }`}
                  data-testid="hero-ability-cd"
                >
                  {heroCooldown <= 0 ? 'قدرت' : `${Math.ceil(heroCooldown)}s`}
                </span>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="hud-ratio"
                  title="تغییر نسبت نیرو"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    const steps = [0.25, 0.5, 0.75, 0.95];
                    const next = steps.find((s) => s > attackRatio + 0.03) ?? steps[0];
                    onSetRatio(next);
                  }}
                  className={`tactical-btn min-w-[36px] h-10 px-1 font-num text-[10px] font-bold flex items-center justify-center cursor-pointer ${
                    attackRatio >= 0.9
                      ? 'bg-[#e43b44] text-white'
                      : 'bg-[#15202b] text-[#feae34]'
                  }`}
                >
                  {Math.round(attackRatio * 100)}%
                </button>
                {[0.25, 0.5, 0.75].map((r) => (
                  <button
                    key={r}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetRatio(r);
                    }}
                    className={`tactical-btn min-w-[36px] h-10 px-1 text-[10px] font-num font-bold cursor-pointer ${
                      Math.abs(attackRatio - r) < 0.04
                        ? 'bg-[#feae34] text-[#26161d]'
                        : 'bg-[#152536] text-slate-300'
                    }`}
                  >
                    {Math.round(r * 100)}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {(
                  [
                    { id: 'combat', label: 'رزم' },
                    { id: 'build', label: 'ساخت' },
                    { id: 'tactic', label: 'تاکتیک' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    tabIndex={-1}
                    data-testid={`mobile-tab-${tab.id}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setMobileTab(tab.id);
                    }}
                    className={`tactical-btn min-w-[38px] min-[390px]:min-w-[42px] h-10 px-1.5 text-[10px] font-extrabold cursor-pointer ${
                      mobileTab === tab.id
                        ? 'bg-[#008fd0] text-white px-active-ring'
                        : 'bg-[#152536] text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Row 2: Active Category Tools Grid (No Scrollbar) */}
            {mobileTab === 'combat' ? (
              <div className="grid grid-cols-5 gap-1">
                {mobileCombatTools.map((t) => renderToolBtn(t, true))}
              </div>
            ) : mobileTab === 'build' ? (
              <div className="grid grid-cols-4 gap-1">
                {buildTools.map((t) => renderToolBtn(t, true))}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {tacticTools.map((t) => renderToolBtn(t, true))}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowStandings(true);
                    setShowTech(false);
                    setShowChat(false);
                  }}
                  className="tactical-btn w-full min-h-[48px] px-1 py-1 flex flex-col items-center justify-center bg-[#1b2f43] text-slate-100 cursor-pointer"
                >
                  <PxUsers className="w-5 h-5" />
                  <span className="text-[10px] font-bold leading-tight mt-0.5">دیپلماسی</span>
                  <span className="text-[9px] text-sky-300 leading-none mt-0.5">اتحاد</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="tactical-panel pointer-events-auto px-2 py-1.5 flex flex-wrap lg:flex-nowrap items-center justify-center gap-1.5 xl:gap-2 max-w-[99vw]">
            {/* Attack Ratio Control */}
            <div className="flex items-center gap-1.5 pl-2 border-l-2 border-[#3f2631] shrink-0">
              <div className="flex flex-col items-center leading-tight min-w-[44px]">
                <span className="text-[9px] text-slate-300 font-semibold whitespace-nowrap">نسبت</span>
                <span
                  className="font-num text-xs font-bold text-[#feae34] leading-tight"
                  data-testid="hud-ratio"
                >
                  {Math.round(attackRatio * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="نسبت حمله"
                min={10}
                max={95}
                step={5}
                value={Math.round(attackRatio * 100)}
                onChange={(e) => onSetRatio(Number(e.target.value) / 100)}
                className="ratio-slider w-16 xl:w-20"
              />
              <div className="hidden xl:flex items-center gap-1">
                {[0.25, 0.5, 0.75].map((r) => (
                  <button
                    key={r}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetRatio(r);
                    }}
                    className={`tactical-btn px-1.5 py-1 text-[10px] font-num font-bold cursor-pointer ${
                      Math.abs(attackRatio - r) < 0.03
                        ? 'bg-[#feae34] text-[#26161d]'
                        : 'bg-[#1b2f43] text-slate-200 hover:bg-[#24405a]'
                    }`}
                  >
                    {Math.round(r * 100)}%
                  </button>
                ))}
              </div>
            </div>

            {/* Grouped Pixel Command Buttons (padded so active golden rings & drop shadows never clip) */}
            <div className="flex items-center gap-1 overflow-x-auto max-w-full py-1 px-1">
              {actionTools.map((t) => renderToolBtn(t, false))}
              <div className="w-0.5 h-10 bg-[#3f2631] mx-0.5 shrink-0" />
              {buildTools.map((t) => renderToolBtn(t, false))}
              <div className="w-0.5 h-10 bg-[#3f2631] mx-0.5 shrink-0" />
              {tacticTools.map((t) => renderToolBtn(t, false))}

              {/* Active Hero Ability Pedestal */}
              <div className="w-0.5 h-10 bg-[#3f2631] mx-0.5 shrink-0" />
              <button
                type="button"
                tabIndex={-1}
                data-testid="hero-ability-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerAbility();
                }}
                title={`${hero.abilityName} [V] — ${hero.abilityDesc}`}
                className={`tactical-btn relative flex flex-col items-center justify-center min-w-[62px] xl:min-w-[72px] px-1.5 py-1 cursor-pointer shrink-0 ${
                  heroCooldown <= 0
                    ? 'bg-[#264b25] hover:bg-[#31602f] text-white px-ready-flash'
                    : 'bg-[#15202b] text-slate-300 opacity-90'
                }`}
                style={{
                  borderColor: heroCooldown <= 0 ? hero.accentHex : '#1a1116',
                }}
              >
                <span className="px-keycap absolute top-0.5 right-0.5 px-1 py-[1px] text-[9px] font-bold">
                  V
                </span>
                <div className="w-6 h-6 flex items-center justify-center mt-0.5">
                  <HeroPortrait heroId={heroId} className="w-6 h-6 border border-[#3f2631]" />
                </div>
                <span className="text-[10px] font-bold leading-tight whitespace-nowrap mt-0.5">
                  {hero.abilityName}
                </span>
                <span
                  className={`text-[10px] font-bold leading-none mt-0.5 whitespace-nowrap ${
                    heroCooldown <= 0 ? 'text-[#63c74d]' : 'font-num text-[#7dd3fc]'
                  }`}
                  data-testid="hero-ability-cd"
                >
                  {heroCooldown <= 0 ? 'آماده' : `${Math.ceil(heroCooldown)}s`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
