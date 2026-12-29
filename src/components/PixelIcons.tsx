import React from 'react';
import { AircraftType, BombType, DefenseType, MapId } from '../game/types';

interface IconProps {
  className?: string;
  color?: string;
}

const baseSvg = (className = 'w-4 h-4') => ({
  viewBox: '0 0 16 16',
  className: `${className} pixel-canvas shrink-0`,
  shapeRendering: 'crispEdges' as const,
  'aria-hidden': true,
});

export const PxCoin: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="1" width="8" height="14" fill="#3f2631" />
    <rect x="2" y="3" width="12" height="10" fill="#3f2631" />
    <rect x="1" y="5" width="14" height="6" fill="#3f2631" />
    <rect x="4" y="2" width="8" height="12" fill="#feae34" />
    <rect x="3" y="4" width="10" height="8" fill="#feae34" />
    <rect x="2" y="5" width="12" height="6" fill="#feae34" />
    <rect x="4" y="3" width="4" height="2" fill="#fff3b0" />
    <rect x="3" y="5" width="2" height="4" fill="#fff3b0" />
    <rect x="6" y="4" width="4" height="8" fill="#c97e12" />
    <rect x="7" y="5" width="2" height="6" fill="#ffe08a" />
  </svg>
);

export const PxFlag: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#00a8f0' }) => (
  <svg {...baseSvg(className)}>
    <rect x="2" y="1" width="3" height="14" fill="#3f2631" />
    <rect x="1" y="13" width="6" height="2" fill="#3f2631" />
    <rect x="4" y="2" width="10" height="7" fill="#3f2631" />
    <rect x="13" y="3" width="2" height="5" fill="#3f2631" />
    <rect x="3" y="2" width="1" height="12" fill="#c0cbdc" />
    <rect x="5" y="3" width="8" height="5" fill={color} />
    <rect x="5" y="3" width="6" height="2" fill="#ffffff" opacity="0.35" />
    <rect x="12" y="4" width="2" height="3" fill={color} />
  </svg>
);

export const PxClock: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="1" width="8" height="14" fill="#3f2631" />
    <rect x="1" y="4" width="14" height="8" fill="#3f2631" />
    <rect x="2" y="2" width="12" height="12" fill="#3f2631" />
    <rect x="4" y="2" width="8" height="12" fill="#cbd5e1" />
    <rect x="2" y="4" width="12" height="8" fill="#cbd5e1" />
    <rect x="4" y="3" width="8" height="10" fill="#1b2e40" />
    <rect x="3" y="4" width="10" height="8" fill="#1b2e40" />
    <rect x="7" y="4" width="2" height="5" fill="#feae34" />
    <rect x="8" y="7" width="3" height="2" fill="#e43b44" />
  </svg>
);

export const PxShield: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#7dd3fc' }) => (
  <svg {...baseSvg(className)}>
    <rect x="2" y="1" width="12" height="8" fill="#3f2631" />
    <rect x="3" y="9" width="10" height="3" fill="#3f2631" />
    <rect x="5" y="12" width="6" height="2" fill="#3f2631" />
    <rect x="7" y="14" width="2" height="1" fill="#3f2631" />
    <rect x="3" y="2" width="10" height="7" fill={color} />
    <rect x="4" y="9" width="8" height="2" fill={color} />
    <rect x="6" y="11" width="4" height="2" fill={color} />
    <rect x="7" y="3" width="2" height="8" fill="#ffffff" opacity="0.55" />
    <rect x="4" y="5" width="8" height="2" fill="#ffffff" opacity="0.45" />
  </svg>
);

export const PxPlane: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#feae34' }) => (
  <svg {...baseSvg(className)}>
    <rect x="6" y="1" width="4" height="14" fill="#3f2631" />
    <rect x="1" y="6" width="14" height="4" fill="#3f2631" />
    <rect x="4" y="11" width="8" height="3" fill="#3f2631" />
    <rect x="7" y="2" width="2" height="12" fill={color} />
    <rect x="2" y="7" width="12" height="2" fill={color} />
    <rect x="5" y="12" width="6" height="1" fill={color} />
    <rect x="7" y="3" width="2" height="3" fill="#ffffff" />
  </svg>
);

export const PxAnchor: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#38bdf8' }) => (
  <svg {...baseSvg(className)}>
    <rect x="6" y="1" width="4" height="4" fill="#3f2631" />
    <rect x="4" y="5" width="8" height="2" fill="#3f2631" />
    <rect x="6" y="4" width="4" height="11" fill="#3f2631" />
    <rect x="2" y="9" width="3" height="4" fill="#3f2631" />
    <rect x="11" y="9" width="3" height="4" fill="#3f2631" />
    <rect x="3" y="12" width="10" height="3" fill="#3f2631" />
    <rect x="7" y="2" width="2" height="2" fill="#ffffff" />
    <rect x="5" y="5" width="6" height="1" fill={color} />
    <rect x="7" y="5" width="2" height="8" fill={color} />
    <rect x="3" y="10" width="1" height="2" fill={color} />
    <rect x="12" y="10" width="1" height="2" fill={color} />
    <rect x="4" y="13" width="8" height="1" fill={color} />
  </svg>
);

export const PxTank: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#63c74d' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="4" width="6" height="4" fill="#3f2631" />
    <rect x="9" y="5" width="6" height="3" fill="#3f2631" />
    <rect x="1" y="7" width="12" height="6" fill="#3f2631" />
    <rect x="2" y="11" width="10" height="3" fill="#3f2631" />
    <rect x="5" y="5" width="4" height="3" fill={color} />
    <rect x="9" y="6" width="5" height="1" fill="#cbd5e1" />
    <rect x="2" y="8" width="10" height="3" fill={color} />
    <rect x="3" y="8" width="6" height="1" fill="#ffffff" opacity="0.45" />
    <rect x="3" y="11" width="8" height="2" fill="#5a6988" />
    <rect x="4" y="12" width="1" height="1" fill="#1a1116" />
    <rect x="7" y="12" width="1" height="1" fill="#1a1116" />
    <rect x="10" y="12" width="1" height="1" fill="#1a1116" />
  </svg>
);

export const PxMissile: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#feae34' }) => (
  <svg {...baseSvg(className)}>
    <rect x="9" y="1" width="5" height="5" fill="#3f2631" />
    <rect x="6" y="3" width="6" height="6" fill="#3f2631" />
    <rect x="3" y="6" width="6" height="6" fill="#3f2631" />
    <rect x="1" y="10" width="5" height="5" fill="#3f2631" />
    <rect x="10" y="2" width="3" height="3" fill="#e43b44" />
    <rect x="7" y="4" width="4" height="4" fill="#cbd5e1" />
    <rect x="4" y="7" width="4" height="4" fill={color} />
    <rect x="2" y="11" width="3" height="3" fill="#e43b44" />
    <rect x="1" y="13" width="2" height="2" fill="#fde047" />
  </svg>
);

export const PxBomb: React.FC<{ className?: string; type: BombType }> = ({
  className = 'w-4 h-4',
  type,
}) => {
  const fill =
    type === 'nuclear'
      ? '#fde047'
      : type === 'emp'
      ? '#38bdf8'
      : type === 'napalm'
      ? '#ef4444'
      : type === 'cluster'
      ? '#f97316'
      : '#94a3b8';
  return (
    <svg {...baseSvg(className)}>
      <rect x="10" y="1" width="3" height="3" fill="#fde047" />
      <rect x="8" y="3" width="2" height="2" fill="#feae34" />
      <rect x="4" y="4" width="8" height="10" fill="#3f2631" />
      <rect x="2" y="6" width="12" height="6" fill="#3f2631" />
      <rect x="5" y="5" width="6" height="8" fill={fill} />
      <rect x="3" y="7" width="10" height="4" fill={fill} />
      <rect x="4" y="6" width="3" height="2" fill="#ffffff" opacity="0.6" />
      {type === 'nuclear' && <rect x="6" y="7" width="4" height="4" fill="#3f2631" />}
      {type === 'emp' && <rect x="6" y="7" width="4" height="4" fill="#ffffff" />}
    </svg>
  );
};

export const PxHandshake: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg {...baseSvg(className)}>
    <rect x="1" y="5" width="6" height="6" fill="#3f2631" />
    <rect x="9" y="5" width="6" height="6" fill="#3f2631" />
    <rect x="4" y="4" width="8" height="8" fill="#3f2631" />
    <rect x="2" y="6" width="4" height="4" fill="#00a8f0" />
    <rect x="10" y="6" width="4" height="4" fill="#63c74d" />
    <rect x="5" y="5" width="6" height="6" fill="#feae34" />
    <rect x="6" y="7" width="4" height="2" fill="#fff3b0" />
  </svg>
);

export const PxPin: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#f472b6' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="1" width="8" height="8" fill="#3f2631" />
    <rect x="5" y="9" width="6" height="3" fill="#3f2631" />
    <rect x="7" y="12" width="2" height="3" fill="#3f2631" />
    <rect x="5" y="2" width="6" height="6" fill={color} />
    <rect x="6" y="9" width="4" height="2" fill={color} />
    <rect x="7" y="11" width="2" height="2" fill={color} />
    <rect x="7" y="4" width="2" height="2" fill="#ffffff" />
  </svg>
);

export const PxCrown: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="1" y="4" width="3" height="9" fill="#3f2631" />
    <rect x="6" y="2" width="4" height="11" fill="#3f2631" />
    <rect x="12" y="4" width="3" height="9" fill="#3f2631" />
    <rect x="1" y="8" width="14" height="5" fill="#3f2631" />
    <rect x="2" y="5" width="2" height="6" fill="#feae34" />
    <rect x="7" y="3" width="2" height="8" fill="#feae34" />
    <rect x="12" y="5" width="2" height="6" fill="#feae34" />
    <rect x="2" y="8" width="12" height="4" fill="#feae34" />
    <rect x="2" y="11" width="12" height="1" fill="#c97e12" />
    <rect x="7" y="8" width="2" height="2" fill="#e43b44" />
  </svg>
);

export const PxBolt: React.FC<IconProps> = ({ className = 'w-4 h-4', color = '#feae34' }) => (
  <svg {...baseSvg(className)}>
    <rect x="7" y="1" width="5" height="6" fill="#3f2631" />
    <rect x="4" y="5" width="9" height="4" fill="#3f2631" />
    <rect x="4" y="9" width="5" height="6" fill="#3f2631" />
    <rect x="8" y="2" width="3" height="4" fill={color} />
    <rect x="5" y="6" width="7" height="2" fill={color} />
    <rect x="5" y="8" width="3" height="6" fill={color} />
    <rect x="8" y="2" width="2" height="2" fill="#ffffff" opacity="0.6" />
  </svg>
);

export const PxWeather: React.FC<{ className?: string; kind: 'clear' | 'rain' | 'fog' | 'dusk' }> = ({
  className = 'w-4 h-4',
  kind,
}) => {
  if (kind === 'clear') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="7" y="1" width="2" height="2" fill="#fde047" />
        <rect x="7" y="13" width="2" height="2" fill="#fde047" />
        <rect x="1" y="7" width="2" height="2" fill="#fde047" />
        <rect x="13" y="7" width="2" height="2" fill="#fde047" />
        <rect x="5" y="4" width="6" height="8" fill="#3f2631" />
        <rect x="4" y="5" width="8" height="6" fill="#3f2631" />
        <rect x="5" y="5" width="6" height="6" fill="#fde047" />
        <rect x="6" y="6" width="2" height="2" fill="#ffffff" />
      </svg>
    );
  }
  if (kind === 'rain') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="4" y="2" width="7" height="5" fill="#cbd5e1" />
        <rect x="2" y="4" width="12" height="4" fill="#94a3b8" />
        <rect x="4" y="10" width="2" height="3" fill="#38bdf8" />
        <rect x="8" y="11" width="2" height="3" fill="#38bdf8" />
        <rect x="11" y="9" width="2" height="3" fill="#38bdf8" />
      </svg>
    );
  }
  if (kind === 'fog') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="2" y="3" width="10" height="2" fill="#cbd5e1" />
        <rect x="4" y="7" width="10" height="2" fill="#94a3b8" />
        <rect x="1" y="11" width="11" height="2" fill="#cbd5e1" />
      </svg>
    );
  }
  return (
    <svg {...baseSvg(className)}>
      <rect x="5" y="2" width="6" height="12" fill="#3f2631" />
      <rect x="3" y="4" width="10" height="8" fill="#3f2631" />
      <rect x="5" y="3" width="6" height="10" fill="#a78bfa" />
      <rect x="4" y="5" width="4" height="6" fill="#a78bfa" />
      <rect x="8" y="4" width="5" height="8" fill="#182636" />
      <rect x="12" y="2" width="2" height="2" fill="#fde047" />
    </svg>
  );
};

export const PxChip: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="1" width="2" height="14" fill="#8b9bb4" />
    <rect x="10" y="1" width="2" height="14" fill="#8b9bb4" />
    <rect x="1" y="4" width="14" height="2" fill="#8b9bb4" />
    <rect x="1" y="10" width="14" height="2" fill="#8b9bb4" />
    <rect x="3" y="3" width="10" height="10" fill="#3f2631" />
    <rect x="4" y="4" width="8" height="8" fill="#009adc" />
    <rect x="6" y="6" width="4" height="4" fill="#feae34" />
  </svg>
);

export const PxUsers: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="2" width="4" height="4" fill="#3f2631" />
    <rect x="5" y="3" width="2" height="2" fill="#7dd3fc" />
    <rect x="2" y="7" width="8" height="6" fill="#3f2631" />
    <rect x="3" y="8" width="6" height="4" fill="#00a8f0" />
    <rect x="9" y="4" width="4" height="4" fill="#3f2631" />
    <rect x="10" y="5" width="2" height="2" fill="#fde047" />
    <rect x="9" y="8" width="5" height="5" fill="#3f2631" />
    <rect x="10" y="9" width="3" height="3" fill="#feae34" />
  </svg>
);

export const PxPause: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="3" y="2" width="4" height="12" fill="#f8fafc" />
    <rect x="9" y="2" width="4" height="12" fill="#f8fafc" />
  </svg>
);

export const PxReset: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="2" width="8" height="2" fill="#f8fafc" />
    <rect x="2" y="4" width="2" height="8" fill="#f8fafc" />
    <rect x="4" y="12" width="8" height="2" fill="#f8fafc" />
    <rect x="12" y="8" width="2" height="4" fill="#f8fafc" />
    <rect x="10" y="2" width="4" height="4" fill="#feae34" />
  </svg>
);

export const PxMax: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="2" y="2" width="4" height="2" fill="#f8fafc" />
    <rect x="2" y="2" width="2" height="4" fill="#f8fafc" />
    <rect x="10" y="2" width="4" height="2" fill="#f8fafc" />
    <rect x="12" y="2" width="2" height="4" fill="#f8fafc" />
    <rect x="2" y="12" width="4" height="2" fill="#f8fafc" />
    <rect x="2" y="10" width="2" height="4" fill="#f8fafc" />
    <rect x="10" y="12" width="4" height="2" fill="#f8fafc" />
    <rect x="12" y="10" width="2" height="4" fill="#f8fafc" />
  </svg>
);

export const PxSound: React.FC<{ className?: string; muted: boolean }> = ({
  className = 'w-4 h-4',
  muted,
}) => (
  <svg {...baseSvg(className)}>
    <rect x="2" y="6" width="3" height="4" fill="#f8fafc" />
    <rect x="5" y="4" width="2" height="8" fill="#f8fafc" />
    <rect x="7" y="2" width="2" height="12" fill="#f8fafc" />
    {muted ? (
      <>
        <rect x="10" y="5" width="2" height="2" fill="#e43b44" />
        <rect x="13" y="5" width="2" height="2" fill="#e43b44" />
        <rect x="11" y="7" width="3" height="2" fill="#e43b44" />
        <rect x="10" y="9" width="2" height="2" fill="#e43b44" />
        <rect x="13" y="9" width="2" height="2" fill="#e43b44" />
      </>
    ) : (
      <>
        <rect x="11" y="5" width="1" height="6" fill="#63c74d" />
        <rect x="13" y="3" width="2" height="10" fill="#63c74d" />
      </>
    )}
  </svg>
);

export const PxChat: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseSvg(className)}>
    <rect x="2" y="2" width="12" height="9" fill="#3f2631" />
    <rect x="4" y="11" width="4" height="3" fill="#3f2631" />
    <rect x="3" y="3" width="10" height="7" fill="#63c74d" />
    <rect x="5" y="10" width="2" height="2" fill="#63c74d" />
    <rect x="5" y="5" width="6" height="1" fill="#172814" />
    <rect x="5" y="7" width="4" height="1" fill="#172814" />
  </svg>
);

export const PxTrophy: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <svg {...baseSvg(className)}>
    <rect x="4" y="1" width="8" height="7" fill="#3f2631" />
    <rect x="1" y="2" width="3" height="4" fill="#3f2631" />
    <rect x="12" y="2" width="3" height="4" fill="#3f2631" />
    <rect x="6" y="8" width="4" height="4" fill="#3f2631" />
    <rect x="4" y="12" width="8" height="3" fill="#3f2631" />
    <rect x="5" y="2" width="6" height="5" fill="#feae34" />
    <rect x="2" y="3" width="2" height="2" fill="#feae34" />
    <rect x="12" y="3" width="2" height="2" fill="#feae34" />
    <rect x="6" y="3" width="2" height="3" fill="#fff3b0" />
    <rect x="7" y="7" width="2" height="5" fill="#c97e12" />
    <rect x="5" y="13" width="6" height="1" fill="#feae34" />
  </svg>
);

export const PxSkull: React.FC<IconProps> = ({ className = 'w-8 h-8' }) => (
  <svg {...baseSvg(className)}>
    <rect x="3" y="1" width="10" height="9" fill="#3f2631" />
    <rect x="5" y="10" width="6" height="5" fill="#3f2631" />
    <rect x="4" y="2" width="8" height="7" fill="#cbd5e1" />
    <rect x="6" y="9" width="4" height="4" fill="#cbd5e1" />
    <rect x="5" y="5" width="2" height="2" fill="#1a1116" />
    <rect x="9" y="5" width="2" height="2" fill="#1a1116" />
    <rect x="7" y="7" width="2" height="2" fill="#e43b44" />
    <rect x="6" y="11" width="1" height="2" fill="#1a1116" />
    <rect x="9" y="11" width="1" height="2" fill="#1a1116" />
  </svg>
);

/* Mini pixel-art silhouette preview for each map card on TitleScreen */
export const PxMapThumb: React.FC<{ id: MapId }> = ({ id }) => (
  <svg
    viewBox="0 0 24 14"
    className="w-full h-7 sm:h-8 pixel-canvas border border-[#3f2631]"
    shapeRendering="crispEdges"
    aria-hidden="true"
  >
    <rect
      width="24"
      height="14"
      fill={
        id === 'arctic'
          ? '#163b5e'
          : id === 'volcanic'
          ? '#1c1824'
          : id === 'desert'
          ? '#194f72'
          : '#155182'
      }
    />
    {id === 'river' && (
      <>
        <rect x="1" y="1" width="8" height="12" fill="#4f9b45" />
        <rect x="15" y="1" width="8" height="12" fill="#4f9b45" />
        <rect x="10" y="5" width="4" height="4" fill="#63c74d" />
        <rect x="8" y="3" width="8" height="1" fill="#94a3b8" />
        <rect x="8" y="10" width="8" height="1" fill="#94a3b8" />
        <rect x="6" y="6" width="1" height="2" fill="#6b7280" />
        <rect x="17" y="6" width="1" height="2" fill="#6b7280" />
        <rect x="2" y="2" width="2" height="2" fill="#00f5b0" />
        <rect x="20" y="2" width="2" height="2" fill="#e43b44" />
        <rect x="2" y="10" width="2" height="2" fill="#00a8f0" />
        <rect x="20" y="10" width="2" height="2" fill="#feae34" />
      </>
    )}
    {id === 'islands' && (
      <>
        <rect x="2" y="1" width="6" height="5" fill="#4f9b45" />
        <rect x="16" y="1" width="6" height="5" fill="#4f9b45" />
        <rect x="2" y="8" width="6" height="5" fill="#4f9b45" />
        <rect x="16" y="8" width="6" height="5" fill="#4f9b45" />
        <rect x="9" y="4" width="6" height="6" fill="#63c74d" />
        <rect x="11" y="6" width="2" height="2" fill="#94a3b8" />
        <rect x="11" y="1" width="2" height="2" fill="#7ec964" />
        <rect x="11" y="11" width="2" height="2" fill="#7ec964" />
        <rect x="3" y="2" width="2" height="2" fill="#00f5b0" />
        <rect x="19" y="2" width="2" height="2" fill="#e43b44" />
        <rect x="3" y="10" width="2" height="2" fill="#00a8f0" />
        <rect x="19" y="10" width="2" height="2" fill="#feae34" />
      </>
    )}
    {id === 'continent' && (
      <>
        <rect x="2" y="2" width="20" height="10" fill="#4f9b45" />
        <rect x="4" y="1" width="16" height="12" fill="#4f9b45" />
        <rect x="10" y="5" width="4" height="4" fill="#2072ab" />
        <rect x="11" y="6" width="2" height="2" fill="#63c74d" />
        <rect x="7" y="4" width="2" height="2" fill="#94a3b8" />
        <rect x="15" y="8" width="2" height="2" fill="#94a3b8" />
        <rect x="4" y="2" width="2" height="2" fill="#00f5b0" />
        <rect x="18" y="2" width="2" height="2" fill="#e43b44" />
        <rect x="4" y="10" width="2" height="2" fill="#00a8f0" />
        <rect x="18" y="10" width="2" height="2" fill="#feae34" />
      </>
    )}
    {id === 'desert' && (
      <>
        <rect x="1" y="1" width="22" height="12" fill="#d9a452" />
        <rect x="3" y="2" width="18" height="10" fill="#c79244" />
        {/* Oasis rings */}
        <rect x="9" y="4" width="6" height="6" fill="#5da645" />
        <rect x="10" y="5" width="4" height="4" fill="#2088a6" />
        <rect x="11" y="6" width="2" height="2" fill="#5da645" />
        {/* Mesa ridges */}
        <rect x="6" y="4" width="2" height="2" fill="#9c5a3c" />
        <rect x="16" y="8" width="2" height="2" fill="#9c5a3c" />
        <rect x="2" y="2" width="2" height="2" fill="#00f5b0" />
        <rect x="20" y="2" width="2" height="2" fill="#e43b44" />
        <rect x="2" y="10" width="2" height="2" fill="#00a8f0" />
        <rect x="20" y="10" width="2" height="2" fill="#feae34" />
      </>
    )}
    {id === 'arctic' && (
      <>
        <rect x="1" y="1" width="9" height="12" fill="#c8dceb" />
        <rect x="14" y="1" width="9" height="12" fill="#c8dceb" />
        <rect x="10" y="4" width="4" height="6" fill="#dcebf7" />
        {/* Ice bridges & fjord */}
        <rect x="9" y="3" width="6" height="1" fill="#8bb2cc" />
        <rect x="9" y="10" width="6" height="1" fill="#8bb2cc" />
        <rect x="7" y="6" width="2" height="2" fill="#6d8ea8" />
        <rect x="15" y="6" width="2" height="2" fill="#6d8ea8" />
        <rect x="2" y="2" width="2" height="2" fill="#00f5b0" />
        <rect x="20" y="2" width="2" height="2" fill="#e43b44" />
        <rect x="2" y="10" width="2" height="2" fill="#00a8f0" />
        <rect x="20" y="10" width="2" height="2" fill="#feae34" />
      </>
    )}
    {id === 'volcanic' && (
      <>
        {/* Basalt ring */}
        <rect x="1" y="1" width="22" height="12" fill="#4f4854" />
        {/* Inner caldera sea */}
        <rect x="7" y="3" width="10" height="8" fill="#1c1824" />
        {/* Magma citadel island + bridges */}
        <rect x="9" y="4" width="6" height="6" fill="#63535b" />
        <rect x="11" y="6" width="2" height="2" fill="#f97316" />
        <rect x="6" y="6" width="2" height="2" fill="#7c8798" />
        <rect x="16" y="6" width="2" height="2" fill="#7c8798" />
        <rect x="2" y="2" width="2" height="2" fill="#00f5b0" />
        <rect x="20" y="2" width="2" height="2" fill="#e43b44" />
        <rect x="2" y="10" width="2" height="2" fill="#00a8f0" />
        <rect x="20" y="10" width="2" height="2" fill="#feae34" />
      </>
    )}
  </svg>
);

export const PxWall: React.FC<IconProps> = ({ className = 'w-5 h-5', color = '#94a3b8' }) => (
  <svg {...baseSvg(className)}>
    <rect x="1" y="2" width="4" height="4" fill="#26161d" />
    <rect x="6" y="2" width="4" height="4" fill="#26161d" />
    <rect x="11" y="2" width="4" height="4" fill="#26161d" />
    <rect x="1" y="4" width="14" height="11" fill="#26161d" />
    <rect x="2" y="3" width="2" height="2" fill="#cbd5e1" />
    <rect x="7" y="3" width="2" height="2" fill="#cbd5e1" />
    <rect x="12" y="3" width="2" height="2" fill="#cbd5e1" />
    <rect x="2" y="5" width="12" height="2" fill="#00a8f0" />
    <rect x="2" y="7" width="12" height="7" fill={color} />
    <rect x="2" y="7" width="5" height="3" fill="#cbd5e1" />
    <rect x="8" y="7" width="6" height="3" fill="#94a3b8" />
    <rect x="2" y="10" width="12" height="1" fill="#334155" />
    <rect x="5" y="11" width="6" height="3" fill="#64748b" />
    <rect x="7" y="7" width="1" height="3" fill="#334155" />
    <rect x="4" y="11" width="1" height="3" fill="#334155" />
    <rect x="11" y="11" width="1" height="3" fill="#334155" />
  </svg>
);

export const PxDefenseIcon: React.FC<{ className?: string; type: DefenseType }> = ({
  className = 'w-4 h-4',
  type,
}) => {
  if (type === 'sam') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="2" y="10" width="12" height="5" fill="#26161d" />
        <rect x="3" y="11" width="10" height="3" fill="#475569" />
        <rect x="4" y="2" width="4" height="9" fill="#26161d" />
        <rect x="9" y="3" width="4" height="8" fill="#26161d" />
        <rect x="5" y="3" width="2" height="7" fill="#38bdf8" />
        <rect x="5" y="2" width="2" height="2" fill="#e0f2fe" />
        <rect x="10" y="4" width="2" height="6" fill="#38bdf8" />
        <rect x="10" y="3" width="2" height="2" fill="#e0f2fe" />
      </svg>
    );
  }
  if (type === 'artillery') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="2" y="9" width="10" height="5" fill="#26161d" />
        <rect x="3" y="10" width="8" height="3" fill="#f97316" />
        <rect x="6" y="4" width="9" height="4" fill="#26161d" />
        <rect x="7" y="5" width="7" height="2" fill="#cbd5e1" />
        <rect x="13" y="4" width="2" height="3" fill="#fde047" />
        <rect x="4" y="7" width="5" height="3" fill="#9a3412" />
      </svg>
    );
  }
  if (type === 'radar') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="6" y="10" width="4" height="5" fill="#26161d" />
        <rect x="7" y="11" width="2" height="3" fill="#94a3b8" />
        <rect x="2" y="3" width="12" height="8" fill="#26161d" />
        <rect x="3" y="4" width="10" height="6" fill="#172814" />
        <rect x="4" y="5" width="8" height="4" fill="#63c74d" opacity="0.5" />
        <rect x="7" y="5" width="2" height="4" fill="#86efac" />
        <rect x="9" y="5" width="2" height="2" fill="#fef08a" />
        <rect x="7" y="1" width="2" height="3" fill="#63c74d" />
      </svg>
    );
  }
  return (
    <svg {...baseSvg(className)}>
      <rect x="2" y="9" width="12" height="6" fill="#26161d" />
      <rect x="3" y="10" width="10" height="4" fill="#64748b" />
      <rect x="4" y="3" width="3" height="7" fill="#26161d" />
      <rect x="9" y="3" width="3" height="7" fill="#26161d" />
      <rect x="5" y="4" width="1" height="5" fill="#feae34" />
      <rect x="10" y="4" width="1" height="5" fill="#feae34" />
      <rect x="4" y="7" width="8" height="3" fill="#feae34" />
    </svg>
  );
};

export const PxAircraftIcon: React.FC<{ className?: string; type: AircraftType }> = ({
  className = 'w-4 h-4',
  type,
}) => {
  if (type === 'fighter') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="7" y="1" width="2" height="14" fill="#26161d" />
        <rect x="6" y="2" width="4" height="12" fill="#38bdf8" />
        <rect x="2" y="7" width="12" height="4" fill="#26161d" />
        <rect x="3" y="8" width="10" height="2" fill="#7dd3fc" />
        <rect x="5" y="11" width="6" height="2" fill="#38bdf8" />
        <rect x="7" y="2" width="2" height="3" fill="#ffffff" />
      </svg>
    );
  }
  if (type === 'gunship') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="1" y="2" width="14" height="2" fill="#cbd5e1" />
        <rect x="7" y="3" width="2" height="3" fill="#26161d" />
        <rect x="3" y="6" width="10" height="6" fill="#26161d" />
        <rect x="4" y="7" width="8" height="4" fill="#f97316" />
        <rect x="8" y="7" width="3" height="2" fill="#38bdf8" />
        <rect x="1" y="8" width="3" height="2" fill="#f97316" />
        <rect x="4" y="12" width="8" height="2" fill="#475569" />
      </svg>
    );
  }
  if (type === 'stealth') {
    return (
      <svg {...baseSvg(className)}>
        <rect x="7" y="2" width="2" height="3" fill="#26161d" />
        <rect x="5" y="4" width="6" height="4" fill="#26161d" />
        <rect x="2" y="7" width="12" height="4" fill="#26161d" />
        <rect x="7" y="3" width="2" height="7" fill="#a78bfa" />
        <rect x="5" y="6" width="6" height="4" fill="#4c1d95" />
        <rect x="3" y="8" width="10" height="2" fill="#6d28d9" />
        <rect x="7" y="5" width="2" height="2" fill="#ddd6fe" />
      </svg>
    );
  }
  return <PxPlane className={className} color="#feae34" />;
};

export const PxRotateScreen: React.FC<{ className?: string; landscape?: boolean }> = ({
  className = 'w-4 h-4',
  landscape = false,
}) => (
  <svg {...baseSvg(className)}>
    {landscape ? (
      <>
        {/* Vertical phone silhouette + rotate arrow indicating switch back to portrait */}
        <rect x="4" y="1" width="8" height="14" fill="#26161d" />
        <rect x="5" y="2" width="6" height="12" fill="#94a3b8" />
        <rect x="6" y="3" width="4" height="9" fill="#0f2537" />
        <rect x="7" y="13" width="2" height="1" fill="#e2e8f0" />
        {/* Amber curved pixel arrow */}
        <rect x="1" y="4" width="2" height="5" fill="#feae34" />
        <rect x="2" y="3" width="2" height="2" fill="#feae34" />
        <rect x="13" y="6" width="2" height="5" fill="#feae34" />
        <rect x="12" y="10" width="2" height="2" fill="#feae34" />
      </>
    ) : (
      <>
        {/* Horizontal landscape screen silhouette + rotate arrow */}
        <rect x="1" y="4" width="14" height="8" fill="#26161d" />
        <rect x="2" y="5" width="12" height="6" fill="#94a3b8" />
        <rect x="3" y="6" width="9" height="4" fill="#0f2537" />
        <rect x="13" y="7" width="1" height="2" fill="#e2e8f0" />
        {/* Amber curved pixel arrow */}
        <rect x="4" y="1" width="5" height="2" fill="#feae34" />
        <rect x="8" y="2" width="2" height="2" fill="#feae34" />
        <rect x="6" y="13" width="5" height="2" fill="#feae34" />
        <rect x="5" y="12" width="2" height="2" fill="#feae34" />
      </>
    )}
  </svg>
);

