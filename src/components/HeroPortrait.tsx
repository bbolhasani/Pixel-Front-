import React, { useState } from 'react';
import { HEROES, HeroId } from '../game/types';
import { PxShield } from './PixelIcons';
import heroIronImg from '../assets/images/hero_iron_commander_1798391278565.jpg';
import heroEconomistImg from '../assets/images/hero_economist_commander_1798391277729.jpg';
import heroAdmiralImg from '../assets/images/hero_admiral_commander_1798391278893.jpg';
import heroStrikerImg from '../assets/images/hero_striker_commander_1798391279535.jpg';

const HERO_PORTRAIT_SRC: Record<HeroId, string> = {
  iron: heroIronImg,
  economist: heroEconomistImg,
  admiral: heroAdmiralImg,
  striker: heroStrikerImg,
};

interface HeroPortraitProps {
  heroId: HeroId;
  className?: string;
  alt?: string;
}

export const HeroPortrait: React.FC<HeroPortraitProps> = ({
  heroId,
  className = 'w-16 h-16',
  alt,
}) => {
  const [failed, setFailed] = useState(false);
  const hero = HEROES[heroId];

  if (failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-[#0f1b28] border border-[#3f2631]`}
        style={{
          background: `radial-gradient(circle at 50% 35%, ${hero.accentHex}33, #0f1b28 75%)`,
        }}
      >
        <PxShield className="w-7 h-7" color={hero.accentHex} />
      </div>
    );
  }

  return (
    <img
      src={HERO_PORTRAIT_SRC[heroId]}
      alt={alt ?? hero.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} pixel-canvas object-cover object-top select-none`}
    />
  );
};
