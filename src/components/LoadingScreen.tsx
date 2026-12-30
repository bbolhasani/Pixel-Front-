import React, { useEffect, useState } from 'react';

interface LoadingScreenProps {
  progress: number;
  statusText: string;
  done: boolean;
}

const BATTLE_TIPS = [
  'ایستگاه رادار برد و دقت پدافندهای اطراف را به‌شدت بالا می‌برد و هواپیماهای پنهان‌کار را لو می‌دهد.',
  'برای بلند کردن هواپیماها و بالگردها ابتدا یک فرودگاه (کلید K) بسازید.',
  'موشک‌انداز سام با موشک‌های رهگیر دوددار، بمب‌افکن‌ها و جنگنده‌های دشمن را ساقط می‌کند.',
  'سقوط لاشه هواپیمای دشمن روی زمین، دیوارها و ساختمان‌های اطراف را تخریب می‌کند.',
  'دیوارهای مرزی جلوی پیشروی پیاده‌نظام دشمن را می‌گیرند تا با تانک یا موشک شکسته شوند.',
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  progress,
  statusText,
  done,
}) => {
  const [hidden, setHidden] = useState(false);
  const [tipIndex] = useState(() => Math.floor(Math.random() * BATTLE_TIPS.length));

  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setHidden(true), 340);
    return () => window.clearTimeout(t);
  }, [done]);

  if (hidden) return null;

  const clamped = Math.max(4, Math.min(100, Math.round(progress)));
  const totalSegs = 20;
  const filledSegs = Math.round((clamped / 100) * totalSegs);

  return (
    <div
      dir="rtl"
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden px-5 transition-opacity duration-300 ${
        done ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #153957 0%, #0b1f31 58%, #06111c 100%)',
      }}
    >
      {/* Subtle blueprint grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(rgba(56,189,248,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.1) 1px, transparent 1px)',
          backgroundSize: '30px 30px',
        }}
      />

      {/* Tactical corner brackets */}
      <div className="pointer-events-none absolute top-4 left-4 h-7 w-7 border-t-2 border-l-2 border-sky-400/70" />
      <div className="pointer-events-none absolute top-4 right-4 h-7 w-7 border-t-2 border-r-2 border-sky-400/70" />
      <div className="pointer-events-none absolute bottom-4 left-4 h-7 w-7 border-b-2 border-l-2 border-sky-400/70" />
      <div className="pointer-events-none absolute bottom-4 right-4 h-7 w-7 border-b-2 border-r-2 border-sky-400/70" />

      {/* Main tactical card */}
      <div className="relative flex w-full max-w-md flex-col items-center gap-5 border-2 border-sky-400/45 bg-[#091826]/85 px-6 py-7 shadow-[0_0_50px_rgba(14,165,233,0.22)] backdrop-blur-sm">
        {/* Animated radar scanner */}
        <div className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-sky-400/75 bg-[radial-gradient(circle,rgba(16,185,129,0.14)_0%,rgba(6,17,28,0.92)_74%)] shadow-[0_0_32px_rgba(14,165,233,0.34),inset_0_0_24px_rgba(16,185,129,0.2)] overflow-hidden">
          <div className="absolute inset-4 rounded-full border border-dashed border-sky-300/35" />
          <div className="absolute inset-8 rounded-full border border-emerald-400/40" />
          <div className="absolute inset-x-0 top-1/2 h-px bg-sky-400/25" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-sky-400/25" />
          <div
            className="absolute inset-0"
            style={{
              background:
                'conic-gradient(from 0deg, transparent 0deg 280deg, rgba(56,189,248,0.52) 360deg)',
              animation: 'spin 1.65s linear infinite',
            }}
          />
          <span className="absolute top-7 left-7 h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_10px_#fbbf24] animate-pulse" />
          <span className="absolute bottom-7 right-6 h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_10px_#fb7185] animate-ping" />
          <span className="relative z-10 h-2.5 w-2.5 rounded-full bg-sky-200 shadow-[0_0_10px_#7dd3fc]" />
        </div>

        {/* Title */}
        <div className="text-center">
          <div
            dir="ltr"
            className="text-3xl font-extrabold tracking-[0.14em] text-slate-50"
            style={{
              textShadow: '0 3px 0 #091521, 0 0 22px rgba(56,189,248,0.5)',
            }}
          >
            PIXEL FRONT
          </div>
          <div className="mt-1 text-xs font-bold tracking-wide text-amber-300">
            اتاق فرماندهی تاکتیکی
          </div>
        </div>

        {/* Segmented pixel-art progress bar */}
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-sky-200">{statusText}</span>
            <span dir="ltr" className="font-mono text-amber-300">
              {clamped}%
            </span>
          </div>
          <div className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[2px] border-2 border-sky-400/70 bg-[#051019] p-1 shadow-[inset_0_0_12px_rgba(0,0,0,0.6)]">
            {Array.from({ length: totalSegs }).map((_, i) => (
              <div
                key={i}
                className={`h-3 transition-colors duration-150 ${
                  i < filledSegs
                    ? 'bg-gradient-to-b from-amber-200 via-amber-400 to-orange-500 shadow-[0_0_6px_rgba(251,191,36,0.65)]'
                    : 'bg-slate-800/70'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Rotating Persian battle tip */}
        <div className="w-full border-t border-sky-400/25 pt-3 text-center text-[11px] leading-relaxed text-slate-300">
          <span className="font-bold text-emerald-300">نکته نبرد: </span>
          {BATTLE_TIPS[tipIndex]}
        </div>
      </div>
    </div>
  );
};
