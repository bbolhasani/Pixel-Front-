export interface CareerProfile {
  xp: number;
  wins: number;
  matches: number;
  winStreak: number;
  bestStreak: number;
  bestWinTimeSec: number | null;
  bestShare: number;
  totalCrates: number;
  totalEliminations: number;
}

export interface RankInfo {
  level: number;
  title: string;
  currentXp: number;
  nextLevelXp: number;
  progressPct: number;
}

export interface EarnedMedal {
  id: string;
  name: string;
  desc: string;
  accentHex: string;
}

export interface MatchSummaryInput {
  won: boolean;
  elapsedSec: number;
  captures: number;
  cratesClaimed: number;
  eliminations: number;
  missilesLaunched: number;
  peakSharePct: number;
  bestCombo: number;
  difficulty: 'easy' | 'normal' | 'hard';
}

const RANK_TITLES = [
  'ستوان میدانی',
  'سروان خط مقدم',
  'سرگرد تاکتیکی',
  'سرهنگ زرهی',
  'سرتیپ پیشتاز',
  'سرلشکر فاتح',
  'سپهبد آسمان',
  'فرمانده کل',
] as const;

export const CAREER_STORAGE_KEY = 'openbattle_fa_career_v1';

export function createDefaultCareer(): CareerProfile {
  return {
    xp: 0,
    wins: 0,
    matches: 0,
    winStreak: 0,
    bestStreak: 0,
    bestWinTimeSec: null,
    bestShare: 0,
    totalCrates: 0,
    totalEliminations: 0,
  };
}

export function getXpThresholdForLevel(level: number): number {
  if (level <= 1) return 0;
  // Smooth escalating curve: L2=180, L3=420, L4=720, L5=1080...
  let total = 0;
  for (let i = 1; i < level; i++) {
    total += 120 + i * 60;
  }
  return total;
}

export function getRankInfo(xp: number): RankInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (level < 25 && safeXp >= getXpThresholdForLevel(level + 1)) {
    level++;
  }
  const base = getXpThresholdForLevel(level);
  const next = getXpThresholdForLevel(level + 1);
  const span = Math.max(1, next - base);
  const progressPct = Math.max(0, Math.min(100, ((safeXp - base) / span) * 100));
  const titleIdx = Math.min(RANK_TITLES.length - 1, Math.floor((level - 1) / 2));
  return {
    level,
    title: RANK_TITLES[titleIdx],
    currentXp: safeXp - base,
    nextLevelXp: span,
    progressPct,
  };
}

/**
 * Pure conquest momentum formula: chains rapid captures into extra bounty gold and faster tempo.
 */
export function computeComboMultiplier(comboCount: number): number {
  if (comboCount >= 24) return 5;
  if (comboCount >= 16) return 4;
  if (comboCount >= 10) return 3;
  if (comboCount >= 5) return 2;
  return 1;
}

export function computeComboGoldBonus(comboMult: number): number {
  if (comboMult <= 1) return 1.0;
  return 1 + (comboMult - 1) * 0.15; // up to +60% capture bounty at x5!
}

export function computeMatchXp(input: MatchSummaryInput): number {
  const diffMult = input.difficulty === 'hard' ? 1.4 : input.difficulty === 'normal' ? 1.1 : 0.9;
  const base =
    (input.won ? 160 : 35) +
    Math.min(140, Math.floor(input.captures * 0.45)) +
    input.cratesClaimed * 30 +
    input.eliminations * 65 +
    Math.min(60, input.bestCombo * 2) +
    Math.round(input.peakSharePct * 0.8);
  const speedBonus = input.won && input.elapsedSec < 210 ? 60 : input.won && input.elapsedSec < 320 ? 30 : 0;
  return Math.round((base + speedBonus) * diffMult);
}

export function evaluateMedals(input: MatchSummaryInput): EarnedMedal[] {
  const medals: EarnedMedal[] = [];
  if (input.won && input.elapsedSec < 240) {
    medals.push({
      id: 'blitz',
      name: 'فاتح برق‌آسا',
      desc: 'پیروزی در کمتر از ۴ دقیقه',
      accentHex: '#feae34',
    });
  }
  if (input.eliminations >= 2) {
    medals.push({
      id: 'warlord',
      name: 'سردار شکست‌ناپذیر',
      desc: `حذف ${input.eliminations} رقیب در یک نبرد`,
      accentHex: '#e43b44',
    });
  }
  if (input.cratesClaimed >= 2) {
    medals.push({
      id: 'scavenger',
      name: 'شکارچی محموله',
      desc: `تصاحب ${input.cratesClaimed} محموله امدادی`,
      accentHex: '#63c74d',
    });
  }
  if (input.missilesLaunched >= 3) {
    medals.push({
      id: 'striker',
      name: 'طوفان موشکی',
      desc: 'پرتاب ۳ یا بیشتر حمله هوایی',
      accentHex: '#f97316',
    });
  }
  if (input.bestCombo >= 15) {
    medals.push({
      id: 'momentum',
      name: 'موج آتشین',
      desc: `زنجیره فتح ${input.bestCombo} خانه`,
      accentHex: '#38bdf8',
    });
  }
  if (medals.length === 0 && input.peakSharePct >= 30) {
    medals.push({
      id: 'fighter',
      name: 'مدافع استوار',
      desc: `رسیدن به ${Math.round(input.peakSharePct)}٪ از نقشه`,
      accentHex: '#7dd3fc',
    });
  }
  return medals.slice(0, 3);
}

export function loadCareerProfile(): CareerProfile {
  try {
    const raw = localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return createDefaultCareer();
    const parsed = JSON.parse(raw) as Partial<CareerProfile>;
    return {
      xp: Number.isFinite(parsed.xp) ? Math.max(0, Number(parsed.xp)) : 0,
      wins: Number.isFinite(parsed.wins) ? Math.max(0, Number(parsed.wins)) : 0,
      matches: Number.isFinite(parsed.matches) ? Math.max(0, Number(parsed.matches)) : 0,
      winStreak: Number.isFinite(parsed.winStreak) ? Math.max(0, Number(parsed.winStreak)) : 0,
      bestStreak: Number.isFinite(parsed.bestStreak) ? Math.max(0, Number(parsed.bestStreak)) : 0,
      bestWinTimeSec:
        parsed.bestWinTimeSec !== null && parsed.bestWinTimeSec !== undefined && Number.isFinite(parsed.bestWinTimeSec)
          ? Number(parsed.bestWinTimeSec)
          : null,
      bestShare: Number.isFinite(parsed.bestShare) ? Math.max(0, Math.min(100, Number(parsed.bestShare))) : 0,
      totalCrates: Number.isFinite(parsed.totalCrates) ? Math.max(0, Number(parsed.totalCrates)) : 0,
      totalEliminations: Number.isFinite(parsed.totalEliminations) ? Math.max(0, Number(parsed.totalEliminations)) : 0,
    };
  } catch {
    return createDefaultCareer();
  }
}

export function saveCareerProfile(profile: CareerProfile): void {
  try {
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}
