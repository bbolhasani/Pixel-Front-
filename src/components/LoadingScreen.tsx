import React, { useEffect, useState } from 'react';

interface LoadingScreenProps {
  progress: number;
  statusText: string;
  done: boolean;
}

const BRAND_CHARS = ['B', '&', 'B', ' ', 'S', 'T', 'U', 'D', 'I', 'O'];
const ENTER_STAGGER_MS = 105;
const ENTER_DURATION_MS = 960;
const HOLD_DURATION_MS = 1650;
const EXIT_STAGGER_MS = 65;
const EXIT_DURATION_MS = 820;

// Smooth cinema-studio timing (~4.9s full rise -> hold -> descend sequence; tap to skip anytime)
const VISIBLE_COUNT = BRAND_CHARS.filter((c) => c !== ' ').length;
const HOLD_END_MS =
  (VISIBLE_COUNT - 1) * ENTER_STAGGER_MS + ENTER_DURATION_MS + HOLD_DURATION_MS;
const EXIT_TOTAL_MS =
  (VISIBLE_COUNT - 1) * EXIT_STAGGER_MS + EXIT_DURATION_MS + 220;

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  progress,
  statusText,
  done,
}) => {
  const [stage, setStage] = useState<'enter' | 'exit' | 'gone'>('enter');
  const [holdElapsed, setHoldElapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setMounted(true));
    });
    const holdTimer = window.setTimeout(() => setHoldElapsed(true), HOLD_END_MS);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(holdTimer);
    };
  }, []);

  useEffect(() => {
    if (stage !== 'enter' || !holdElapsed || !done) return;
    setStage('exit');
  }, [stage, holdElapsed, done]);

  useEffect(() => {
    if (stage !== 'exit') return;
    const t = window.setTimeout(() => setStage('gone'), EXIT_TOTAL_MS);
    return () => window.clearTimeout(t);
  }, [stage]);

  if (stage === 'gone') return null;

  const handleSkip = () => {
    if (!done || stage !== 'enter') return;
    setStage('exit');
  };

  const clamped = Math.max(4, Math.min(100, Math.round(progress)));
  let letterIdx = 0;

  return (
    <div
      dir="rtl"
      onClick={handleSkip}
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-700 ${
        stage === 'exit' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 48%, #191b22 0%, #0e1014 55%, #07080b 100%)',
        transitionDelay: stage === 'exit' ? '480ms' : '0ms',
      }}
    >
      {/* Ultra-subtle soft ambient radial warmth (zero harsh neon) */}
      <div
        className="pointer-events-none absolute h-80 w-80 rounded-full blur-3xl transition-all duration-1000"
        style={{
          background:
            'radial-gradient(circle, rgba(212,180,131,0.12) 0%, rgba(255,255,255,0.03) 48%, transparent 72%)',
          opacity: stage === 'exit' ? 0 : mounted ? 1 : 0,
          transform: `scale(${stage === 'exit' ? 0.8 : mounted ? 1.25 : 0.7})`,
        }}
      />

      {/* Center studio wordmark: B&B STUDIO */}
      <div className="relative flex flex-col items-center justify-center px-6">
        <div
          dir="ltr"
          className="flex items-baseline justify-center font-bold leading-none"
          style={{
            fontSize: 'clamp(2.3rem, 8vw, 5.1rem)',
            letterSpacing: '0.12em',
            fontFamily: '"IBM Plex Mono", "Vazirmatn", system-ui, sans-serif',
          }}
          aria-label="B&B STUDIO"
        >
          {BRAND_CHARS.map((ch, i) => {
            if (ch === ' ') {
              return <span key={`sp-${i}`} className="inline-block w-[0.42em]" />;
            }
            const idx = letterIdx++;
            const isAmp = ch === '&';
            const enterDelay = `${idx * ENTER_STAGGER_MS}ms`;
            const exitDelay = `${idx * EXIT_STAGGER_MS}ms`;

            const translateY =
              stage === 'exit' ? '46vh' : mounted ? '0px' : '46vh';
            const opacity = stage === 'exit' ? 0 : mounted ? 1 : 0;
            const scale = stage === 'exit' ? 0.94 : mounted ? 1 : 0.94;
            const transition =
              stage === 'exit'
                ? `transform ${EXIT_DURATION_MS}ms cubic-bezier(0.45, 0, 0.55, 1) ${exitDelay}, opacity ${EXIT_DURATION_MS * 0.72}ms ease ${exitDelay}`
                : `transform ${ENTER_DURATION_MS}ms cubic-bezier(0.16, 1, 0.3, 1) ${enterDelay}, opacity ${ENTER_DURATION_MS * 0.7}ms ease-out ${enterDelay}`;

            return (
              <span
                key={`ch-${i}`}
                className="inline-block will-change-transform"
                style={{
                  color: isAmp ? '#d4b483' : '#f3f4f6',
                  textShadow: isAmp
                    ? '0 8px 28px rgba(212,180,131,0.22)'
                    : '0 8px 26px rgba(0,0,0,0.55)',
                  transform: `translate3d(0, ${translateY}, 0) scale(${scale})`,
                  opacity,
                  transition,
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>

        {/* Small refined ATLAS AI credit */}
        <div
          dir="ltr"
          className="mt-5 flex items-center justify-center gap-4 will-change-transform"
          style={{
            transform:
              stage === 'exit'
                ? 'translate3d(0, 28vh, 0)'
                : mounted
                ? 'translate3d(0, 0, 0)'
                : 'translate3d(0, 28vh, 0)',
            opacity: stage === 'exit' ? 0 : mounted ? 1 : 0,
            transition:
              stage === 'exit'
                ? `transform ${EXIT_DURATION_MS}ms cubic-bezier(0.45, 0, 0.55, 1) 140ms, opacity 420ms ease 90ms`
                : `transform 920ms cubic-bezier(0.16, 1, 0.3, 1) 680ms, opacity 760ms ease-out 760ms`,
          }}
        >
          <span className="h-[1px] w-10 bg-gradient-to-l from-[#d4b483]/60 to-transparent sm:w-14" />
          <span
            className="text-[11px] font-medium tracking-[0.48em] text-zinc-400 sm:text-xs"
            style={{
              fontFamily: '"IBM Plex Mono", system-ui, sans-serif',
            }}
          >
            ATLAS AI
          </span>
          <span className="h-[1px] w-10 bg-gradient-to-r from-[#d4b483]/60 to-transparent sm:w-14" />
        </div>
      </div>

      {/* Minimalist bottom progress hairline */}
      <div
        className={`absolute bottom-9 left-1/2 flex w-56 -translate-x-1/2 flex-col items-center gap-2 transition-opacity duration-500 sm:w-64 ${
          stage === 'exit' ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="flex w-full items-center justify-between text-[11px] font-medium text-zinc-400">
          <span>{statusText}</span>
          <span dir="ltr" className="font-mono text-[#d4b483]">
            {clamped}%
          </span>
        </div>
        <div className="h-[2px] w-full overflow-hidden rounded-full bg-zinc-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-l from-[#d4b483] via-[#e7d4b3] to-zinc-200 transition-[width] duration-300 ease-out"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>
    </div>
  );
};
