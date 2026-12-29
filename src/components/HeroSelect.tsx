import React from 'react';
import { HERO_LIST, HeroDef, HeroId } from '../game/types';
import { HudIconUrls } from './Hud';
import { HeroPortrait } from './HeroPortrait';
import { PxBolt } from './PixelIcons';

interface HeroSelectProps {
  selectedHero: HeroId;
  icons: HudIconUrls | null;
  onSelect: (id: HeroId) => void;
  onBack: () => void;
  onStart: () => void;
}

function getHeroBars(hero: HeroDef) {
  const clamp5 = (v: number) => Math.max(1, Math.min(5, Math.round(v)));
  return [
    { label: 'حمله', color: '#e43b44', val: clamp5((hero.attackMult - 0.9) * 14) },
    { label: 'دفاع', color: '#38bdf8', val: clamp5((hero.defenseMult - 0.9) * 13) },
    { label: 'رشد', color: '#63c74d', val: clamp5((hero.growthMult - 0.9) * 13) },
    { label: 'طلا', color: '#feae34', val: clamp5((hero.goldMult - 0.9) * 13) },
  ];
}

export const HeroSelect: React.FC<HeroSelectProps> = ({
  selectedHero,
  icons,
  onSelect,
  onBack,
  onStart,
}) => {
  const getHeroBadgeImg = (spriteIcon: 'tank' | 'city' | 'warship' | 'jet') => {
    if (!icons) return null;
    if (spriteIcon === 'tank') return icons.sword;
    if (spriteIcon === 'city') return icons.city;
    if (spriteIcon === 'warship') return icons.warship;
    return icons.jet;
  };

  const activeHero = HERO_LIST.find((h) => h.id === selectedHero) ?? HERO_LIST[0];

  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-center p-2 sm:p-5 pointer-events-none">
      <div className="fixed inset-0 -z-10 pointer-events-none pixel-scrim" />

      <div className="tactical-panel pixel-rivets pointer-events-auto w-full max-w-5xl p-3 sm:p-5 flex flex-col gap-3 max-h-[94dvh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#3f2631] pb-2 shrink-0">
          <div>
            <h2 className="text-lg sm:text-3xl font-extrabold text-white stroke-text leading-tight">
              انتخاب فرمانده
            </h2>
            <p className="hidden sm:flex text-xs text-sky-200/90 mt-1 items-center gap-1.5 flex-wrap">
              <span>قدرت ویژه هر فرمانده با کلید</span>
              <kbd className="px-keycap px-1.5 py-0.5 text-[10px] font-bold">V</kbd>
              <span>در میدان نبرد فعال می‌شود.</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="tactical-btn bg-[#152536] hover:bg-[#1e354d] text-slate-100 text-xs font-bold px-3 sm:px-4 py-2 min-h-[40px] cursor-pointer whitespace-nowrap shrink-0"
          >
            بازگشت
          </button>
        </div>

        {/* Hero Cards Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 flex-1 min-h-0 overflow-y-auto px-scroll py-1">
          {HERO_LIST.map((hero) => {
            const active = hero.id === selectedHero;
            const badgeUrl = getHeroBadgeImg(hero.spriteIcon);
            const bars = getHeroBars(hero);
            return (
              <button
                key={hero.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(hero.id)}
                data-hero-card={hero.id}
                className={`tactical-btn text-right p-2 sm:p-2.5 flex flex-col gap-1.5 sm:gap-2 cursor-pointer ${
                  active
                    ? 'bg-[#1c4266] text-white px-active-ring'
                    : 'bg-[#142333] text-slate-200 hover:bg-[#1b3045]'
                }`}
                style={{
                  borderColor: active ? hero.accentHex : '#1a1116',
                }}
              >
                {/* Framed 16-bit Commander Portrait */}
                <div
                  className="pixel-inset w-full h-24 sm:h-36 relative overflow-hidden"
                  style={{
                    borderColor: active ? hero.accentHex : '#3f2631',
                  }}
                >
                  <HeroPortrait
                    heroId={hero.id}
                    alt={hero.name}
                    className="w-full h-full"
                  />
                  {/* Subtle bottom scrim for crisp badge legibility */}
                  <div
                    className="absolute inset-x-0 bottom-0 h-8 pointer-events-none"
                    style={{
                      background: 'linear-gradient(to top, rgba(10, 18, 28, 0.85), transparent)',
                    }}
                  />
                  {active && (
                    <span
                      className="absolute top-1.5 right-1.5 text-[10px] font-extrabold px-1.5 py-0.5 border border-[#1a1116] shadow-[0_2px_0_#1a1116]"
                      style={{ backgroundColor: hero.accentHex, color: '#141e28' }}
                    >
                      فعال
                    </span>
                  )}
                  {badgeUrl && (
                    <div
                      className="absolute bottom-1 left-1 w-7 h-7 pixel-inset flex items-center justify-center bg-[#0f1b28]/90"
                      style={{ borderColor: hero.accentHex }}
                    >
                      <img src={badgeUrl} alt="" className="w-5 h-5 pixel-canvas object-contain" />
                    </div>
                  )}
                </div>

                {/* Identity */}
                <div>
                  <div className="text-base font-extrabold text-white stroke-text leading-tight">
                    {hero.name}
                  </div>
                  <div className="text-[11px] font-bold" style={{ color: hero.accentHex }}>
                    {hero.title}
                  </div>
                </div>

                {/* Visual 5-Block Pixel Stat Bars */}
                <div className="flex flex-col gap-1 border-t-2 border-[#3f2631] pt-1.5">
                  {bars.map((bar) => (
                    <div key={bar.label} className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-bold text-slate-300 w-8">{bar.label}</span>
                      <div className="flex-1 flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((pip) => (
                          <span
                            key={pip}
                            className="flex-1 h-2 border border-[#1a1116]"
                            style={{
                              backgroundColor: pip <= bar.val ? bar.color : '#0c151f',
                              boxShadow:
                                pip <= bar.val ? 'inset 0 1px 0 rgba(255,255,255,0.4)' : undefined,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Passive Summary */}
                <div className="text-[10px] text-sky-200/90 leading-snug">
                  {hero.passiveText}
                </div>

                {/* Active Ability Slot */}
                <div className="mt-auto pixel-inset p-2">
                  <div className="flex items-center justify-between text-[11px] font-extrabold text-[#feae34]">
                    <span className="flex items-center gap-1">
                      <PxBolt className="w-3.5 h-3.5" />
                      {hero.abilityName}
                    </span>
                    <span className="font-num text-[10px] text-[#7dd3fc]">
                      {hero.abilityCooldown}s
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-300 mt-1 leading-snug">
                    {hero.abilityDesc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Confirm Bar (Sticky Footer on Mobile) */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-3 pt-2 border-t-2 border-[#3f2631] shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-200 w-full sm:w-auto">
            <HeroPortrait
              heroId={activeHero.id}
              className="w-8 h-8 sm:w-9 sm:h-9 border-2 shrink-0"
            />
            <div className="truncate">
              <span>فرمانده: </span>
              <strong className="font-extrabold" style={{ color: activeHero.accentHex }}>
                {activeHero.name}
              </strong>{' '}
              <span className="text-slate-400">·</span>{' '}
              <span className="text-slate-300">{activeHero.abilityName}</span>
            </div>
          </div>
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="tactical-btn w-full sm:w-auto min-w-[200px] min-h-[44px] bg-[#63c74d] hover:bg-[#72d65c] text-[#11240e] font-extrabold text-base py-2.5 px-8 cursor-pointer whitespace-nowrap"
          >
            ورود به نبرد
          </button>
        </div>
      </div>
    </div>
  );
};
