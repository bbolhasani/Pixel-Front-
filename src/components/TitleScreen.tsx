import React from 'react';
import { DIFFICULTY_OPTIONS, Difficulty, HeroId, MAP_OPTIONS, MapId } from '../game/types';
import { HeroPortrait } from './HeroPortrait';
import { PxCrown, PxMapThumb, PxRotateScreen, PxUsers } from './PixelIcons';

interface TitleScreenProps {
  mapId: MapId;
  difficulty: Difficulty;
  heroId: HeroId;
  heroName: string;
  onSelectMap: (map: MapId) => void;
  onSelectDifficulty: (diff: Difficulty) => void;
  onOpenHeroSelect: () => void;
  onOpenMultiplayer: () => void;
  onStart: () => void;
  bestShare: number;
  careerLevel: number;
  careerRankTitle: string;
  careerWins: number;
  careerWinStreak: number;
  isLandscape: boolean;
  onToggleOrientation: () => void;
}

const KEY_HINTS: Array<{ k: string; label: string }> = [
  { k: 'Q', label: 'حمله' },
  { k: 'U', label: 'اعزام' },
  { k: 'X', label: 'مرزبانی' },
  { k: 'H', label: 'ستاد' },
  { k: 'V', label: 'قدرت' },
  { k: 'P', label: 'مکث' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  mapId,
  difficulty,
  heroId,
  heroName,
  onSelectMap,
  onSelectDifficulty,
  onOpenHeroSelect,
  onOpenMultiplayer,
  onStart,
  bestShare,
  careerLevel,
  careerRankTitle,
  careerWins,
  careerWinStreak,
  isLandscape,
  onToggleOrientation,
}) => {
  return (
    <div className="fixed inset-0 z-20 overflow-y-auto px-scroll pixel-scrim">
      <div className="min-h-full w-full flex flex-col items-center justify-between gap-3 p-3 sm:p-6">
        {/* Top quiet unboxed career rank bar + screen orientation toggle */}
        <div className="w-full max-w-4xl flex items-center justify-between gap-2 px-1 text-xs text-slate-100 stroke-text shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <PxCrown className="w-4 h-4 shrink-0" />
            <span className="truncate">
              درجه <strong className="font-num text-[#feae34]">{careerLevel}</strong> · {careerRankTitle}
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-200">
              {careerWins > 0 && (
                <span>
                  پیروزی: <strong className="font-num text-[#63c74d]">{careerWins}</strong>
                </span>
              )}
              {careerWinStreak > 1 && (
                <span>
                  برد پیاپی: <strong className="font-num text-[#feae34]">{careerWinStreak}</strong>
                </span>
              )}
              {bestShare > 0 && (
                <span>
                  رکورد: <strong className="font-num text-sky-300">{Math.round(bestShare)}%</strong>
                </span>
              )}
            </div>
            <button
              type="button"
              data-testid="orientation-toggle-btn"
              onClick={onToggleOrientation}
              title={isLandscape ? 'تغییر به حالت عمودی' : 'تغییر به حالت افقی'}
              className="tactical-btn bg-[#152536] hover:bg-[#1e354d] text-slate-100 px-2.5 py-1.5 min-h-[36px] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <PxRotateScreen className="w-4 h-4 shrink-0" landscape={isLandscape} />
              <span>{isLandscape ? 'حالت عمودی' : 'حالت افقی'}</span>
            </button>
          </div>
        </div>

        {/* Center riveted pixel command console */}
        <div className="tactical-panel pixel-rivets pointer-events-auto w-full max-w-lg p-4 sm:p-6 flex flex-col items-center text-center gap-3 sm:gap-4 my-auto">
          {/* Crisp Pixel-Art Emblem Crest */}
          <div className="flex flex-col items-center gap-1.5 sm:gap-2">
            <svg
              viewBox="0 0 36 18"
              className="w-24 h-12 sm:w-32 sm:h-16 pixel-canvas"
              shapeRendering="crispEdges"
              aria-hidden="true"
            >
              {/* Left red pennant */}
              <rect x="0" y="5" width="7" height="6" fill="#3f2631" />
              <rect x="1" y="6" width="5" height="4" fill="#e43b44" />
              <rect x="1" y="6" width="4" height="1" fill="#ff8b8e" />
              <rect x="6" y="4" width="1" height="11" fill="#c0cbdc" />
              {/* Right green pennant */}
              <rect x="29" y="5" width="7" height="6" fill="#3f2631" />
              <rect x="30" y="6" width="5" height="4" fill="#63c74d" />
              <rect x="30" y="6" width="4" height="1" fill="#9fe68b" />
              <rect x="29" y="4" width="1" height="11" fill="#c0cbdc" />
              {/* Center stepped pixel shield */}
              <rect x="11" y="1" width="14" height="11" fill="#1a1116" />
              <rect x="12" y="12" width="12" height="3" fill="#1a1116" />
              <rect x="14" y="15" width="8" height="2" fill="#1a1116" />
              <rect x="16" y="17" width="4" height="1" fill="#1a1116" />
              <rect x="12" y="2" width="12" height="10" fill="#009adc" />
              <rect x="13" y="12" width="10" height="2" fill="#009adc" />
              <rect x="15" y="14" width="6" height="2" fill="#009adc" />
              <rect x="17" y="16" width="2" height="1" fill="#009adc" />
              {/* Inner shield highlight */}
              <rect x="12" y="2" width="12" height="2" fill="#5fd4ff" />
              <rect x="18" y="4" width="6" height="8" fill="#0a5e94" />
              {/* Golden pixel fortress cross */}
              <rect x="17" y="4" width="2" height="10" fill="#feae34" />
              <rect x="14" y="7" width="8" height="2" fill="#feae34" />
              <rect x="17" y="4" width="2" height="2" fill="#fff3b0" />
              {/* Castle battlements */}
              <rect x="12" y="0" width="2" height="2" fill="#feae34" />
              <rect x="17" y="0" width="2" height="2" fill="#feae34" />
              <rect x="22" y="0" width="2" height="2" fill="#feae34" />
            </svg>
            <h1
              dir="ltr"
              className="text-3xl sm:text-5xl font-extrabold tracking-wide text-white stroke-text-lg leading-none"
            >
              Pixel Front
            </h1>
            <p className="text-xs text-sky-200 font-semibold">
              تسخیر قلمرو · فرمانده فعال:{' '}
              <span className="font-extrabold text-[#feae34]">{heroName}</span>
            </p>
          </div>

        {/* Map Selector with Pixel Silhouette Previews */}
        <div className="w-full flex flex-col gap-1.5 text-right">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
            <span>انتخاب نقشه</span>
            <span className="text-[10px] text-sky-300/90">
              {MAP_OPTIONS.find((m) => m.id === mapId)?.desc}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {MAP_OPTIONS.map((m) => {
              const active = m.id === mapId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMap(m.id)}
                  className={`tactical-btn p-1.5 flex flex-col items-center gap-1 cursor-pointer ${
                    active
                      ? 'bg-[#1c5f8a] text-white px-active-ring'
                      : 'bg-[#152536] text-slate-200 hover:bg-[#1e354d]'
                  }`}
                >
                  <PxMapThumb id={m.id} />
                  <span className="text-[11px] font-bold whitespace-nowrap">{m.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Difficulty Selector with Pixel Pips */}
        <div className="w-full flex flex-col gap-1.5 text-right">
          <span className="text-[11px] font-bold text-slate-300">درجه سختی ربات‌ها</span>
          <div className="grid grid-cols-3 gap-2">
            {DIFFICULTY_OPTIONS.map((d, idx) => {
              const active = d.id === difficulty;
              const pips = idx + 1;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDifficulty(d.id)}
                  className={`tactical-btn px-2 py-2.5 flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer whitespace-nowrap min-h-[42px] ${
                    active
                      ? 'bg-[#feae34] text-[#26161d] px-active-ring'
                      : 'bg-[#152536] text-slate-200 hover:bg-[#1e354d]'
                  }`}
                >
                  <span>{d.name}</span>
                  <span className="flex items-center gap-0.5" aria-hidden="true">
                    {[1, 2, 3].map((p) => (
                      <span
                        key={p}
                        className="inline-block w-1.5 h-2.5 border border-[#1a1116]"
                        style={{
                          backgroundColor:
                            p <= pips
                              ? active
                                ? '#26161d'
                                : d.id === 'hard'
                                ? '#e43b44'
                                : d.id === 'normal'
                                ? '#feae34'
                                : '#63c74d'
                              : 'rgba(15, 25, 36, 0.5)',
                        }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Action Hierarchy */}
        <div className="w-full flex flex-col gap-2 pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="tactical-btn w-full bg-[#63c74d] hover:bg-[#72d65c] text-[#11240e] font-extrabold text-xl py-3 cursor-pointer whitespace-nowrap"
          >
            شروع نبرد
          </button>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenHeroSelect}
              className="tactical-btn w-full bg-[#009adc] hover:bg-[#1ab0f0] text-white font-bold text-xs min-h-[44px] py-2 px-3 cursor-pointer whitespace-nowrap flex items-center justify-center gap-2"
            >
              <HeroPortrait heroId={heroId} className="w-6 h-6 border border-[#1a1116] shrink-0" />
              <span>انتخاب فرمانده ({heroName})</span>
            </button>
            <button
              type="button"
              data-testid="multiplayer-btn"
              onClick={onOpenMultiplayer}
              className="tactical-btn w-full bg-[#feae34] hover:bg-[#ffc057] text-[#26161d] font-extrabold text-xs min-h-[44px] py-2 px-3 cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5"
            >
              <PxUsers className="w-4 h-4" />
              <span>بازی با دوست (آنلاین / شبکه)</span>
            </button>
          </div>
        </div>
      </div>

        {/* Adaptive Control Hints Strip */}
        <div className="flex sm:hidden items-center justify-center text-[11px] font-semibold text-sky-200 stroke-text pointer-events-none shrink-0 text-center">
          لمس نقشه: حمله و ساخت · کشیدن: جابه‌جایی · دو انگشت: زوم
        </div>
        <div className="hidden sm:flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-100 stroke-text pointer-events-none shrink-0">
          {KEY_HINTS.map((item) => (
            <span key={item.k} className="flex items-center gap-1 whitespace-nowrap">
              <kbd className="px-keycap px-1.5 py-0.5 text-[10px] font-bold">{item.k}</kbd>
              <span>{item.label}</span>
            </span>
          ))}
          <span className="text-sky-200/90">· چرخ ماوس: زوم · Shift+کلیک: یورش</span>
        </div>
      </div>
    </div>
  );
};
