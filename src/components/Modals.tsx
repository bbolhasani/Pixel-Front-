import React from 'react';
import { GameSnapshot } from '../game/types';
import { PxCrown, PxPause, PxSkull, PxTrophy } from './PixelIcons';

interface ModalProps {
  snapshot: GameSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const StatusModals: React.FC<ModalProps> = ({
  snapshot,
  onResume,
  onRestart,
  onTitle,
}) => {
  const {
    phase,
    player,
    totalLandTiles,
    elapsed,
    bestShare,
    defeatedBots,
    bestCombo,
    cratesClaimed,
    careerLevel,
    careerRankTitle,
    careerXpPct,
    lastXpGain,
    lastMedals,
  } = snapshot;
  if (phase !== 'paused' && phase !== 'victory' && phase !== 'defeat') return null;

  const peakShare = totalLandTiles > 0 ? (player.peakTiles / totalLandTiles) * 100 : 0;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 pixel-scrim">
      <div className="tactical-panel pixel-rivets w-full max-w-md max-h-[92dvh] overflow-y-auto px-scroll p-4 sm:p-6 flex flex-col items-center text-center gap-3.5 sm:gap-4">
        {phase === 'paused' && (
          <>
            <div className="pixel-inset w-14 h-14 flex items-center justify-center">
              <PxPause className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-extrabold text-white stroke-text">بازی متوقف شد</h2>
            <div className="w-full grid grid-cols-2 gap-2.5 text-center">
              <div className="pixel-inset p-2.5">
                <div className="text-[11px] text-slate-300 font-semibold">زمان سپری‌شده</div>
                <div className="font-num text-base font-bold text-white mt-0.5">
                  {formatClock(elapsed)}
                </div>
              </div>
              <div className="pixel-inset p-2.5">
                <div className="text-[11px] text-slate-300 font-semibold">سهم فعلی</div>
                <div className="font-num text-base font-bold text-sky-300 mt-0.5">
                  {totalLandTiles > 0 ? ((player.tilesOwned / totalLandTiles) * 100).toFixed(1) : 0}%
                </div>
              </div>
            </div>
            <div className="w-full flex flex-col gap-2">
              <button
                type="button"
                onClick={onResume}
                className="tactical-btn w-full bg-[#63c74d] hover:bg-[#72d65c] text-[#11240e] font-extrabold py-2.5 cursor-pointer"
              >
                ادامه نبرد
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="tactical-btn w-full bg-[#009adc] hover:bg-[#19abeb] text-white font-bold py-2.5 cursor-pointer"
              >
                شروع مجدد
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="tactical-btn w-full bg-[#1b2f43] hover:bg-[#24405a] text-slate-200 font-bold py-2.5 cursor-pointer"
              >
                منوی اصلی
              </button>
            </div>
          </>
        )}

        {(phase === 'victory' || phase === 'defeat') && (
          <>
            <div className="pixel-inset w-16 h-16 flex items-center justify-center">
              {phase === 'victory' ? (
                <PxTrophy className="w-10 h-10" />
              ) : (
                <PxSkull className="w-10 h-10" />
              )}
            </div>
            <div>
              <h2
                className="text-3xl font-extrabold stroke-text-lg leading-tight"
                style={{ color: phase === 'victory' ? '#feae34' : '#e43b44' }}
              >
                {phase === 'victory' ? 'پیروزی در نبرد!' : 'شکست در نبرد'}
              </h2>
              <p className="text-xs text-slate-200 mt-1">
                {phase === 'victory'
                  ? 'قلمرو شما بر نقشه مسلط شد.'
                  : 'تمام سرزمین‌های شما تصرف شد.'}
              </p>
            </div>

            {/* Primary Stats */}
            <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="pixel-inset p-2">
                <div className="text-[10px] text-slate-300">زمان</div>
                <div className="font-num text-xs font-bold text-white mt-0.5">
                  {formatClock(elapsed)}
                </div>
              </div>
              <div className="pixel-inset p-2">
                <div className="text-[10px] text-slate-300">اوج قلمرو</div>
                <div className="font-num text-xs font-bold text-[#63c74d] mt-0.5">
                  {peakShare.toFixed(0)}%
                </div>
              </div>
              <div className="pixel-inset p-2">
                <div className="text-[10px] text-slate-300">بهترین زنجیره</div>
                <div className="font-num text-xs font-bold text-sky-300 mt-0.5">{bestCombo}</div>
              </div>
              <div className="pixel-inset p-2">
                <div className="text-[10px] text-slate-300">محموله</div>
                <div className="font-num text-xs font-bold text-[#feae34] mt-0.5">
                  {cratesClaimed}
                </div>
              </div>
            </div>

            {/* Segmented XP & Rank Progress */}
            <div className="pixel-inset w-full p-2.5 flex flex-col gap-1.5 text-right">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-100 flex items-center gap-1.5">
                  <PxCrown className="w-4 h-4" />
                  درجه <span className="font-num text-[#feae34]">{careerLevel}</span> ·{' '}
                  {careerRankTitle}
                </span>
                <span className="font-num text-[11px] text-[#63c74d]">+{lastXpGain} XP</span>
              </div>
              <div className="px-meter-track w-full h-2.5">
                <div
                  className="px-meter-fill bg-[#00a8f0]"
                  style={{ width: `${Math.max(4, Math.min(100, careerXpPct))}%` }}
                />
              </div>
              <div className="text-[10px] text-slate-300 flex items-center justify-between">
                <span>حریف حذف‌شده: {defeatedBots}/3</span>
                <span>رکورد تصرف: {Math.round(bestShare)}%</span>
              </div>
            </div>

            {/* Earned Medals */}
            {lastMedals.length > 0 && (
              <div className="w-full flex flex-col gap-1.5 text-right">
                <div className="text-[11px] font-bold text-slate-300">نشان‌های این نبرد</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {lastMedals.map((m) => (
                    <div
                      key={m.id}
                      className="pixel-inset p-2 flex flex-col items-center text-center"
                      style={{ borderColor: m.accentHex }}
                    >
                      <span className="text-xs font-extrabold" style={{ color: m.accentHex }}>
                        {m.name}
                      </span>
                      <span className="text-[10px] text-slate-300 mt-0.5 leading-tight">
                        {m.desc}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="w-full flex flex-col gap-2 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="tactical-btn w-full bg-[#63c74d] hover:bg-[#72d65c] text-[#11240e] font-extrabold py-2.5 cursor-pointer"
              >
                {phase === 'victory' ? 'نبرد دوباره' : 'تلاش دوباره'}
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="tactical-btn w-full bg-[#1b2f43] hover:bg-[#24405a] text-slate-200 font-bold py-2.5 cursor-pointer"
              >
                {phase === 'victory' ? 'انتخاب نقشه دیگر' : 'منوی اصلی'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
