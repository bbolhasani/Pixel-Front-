import { inBounds, tileIndex } from './mapGen';
import {
  BUILDING_CONFIG,
  BuildingType,
  DEFENSES,
  DefenseType,
  Difficulty,
  DIFFICULTY_OPTIONS,
  FactionId,
  FactionState,
  HeroDef,
  HEROES,
  HeroId,
  MAP_HEIGHT,
  MAP_WIDTH,
  MISSILE_BLAST_RADIUS,
  PLAYABLE_FACTIONS,
  Tile,
  VICTORY_LAND_SHARE,
  WALL_COST,
  WALL_MAX_HP,
  WALL_REPAIR_COST,
} from './types';

export const NEIGHBORS_4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export function getDifficultyConfig(diff: Difficulty) {
  return DIFFICULTY_OPTIONS.find((d) => d.id === diff) ?? DIFFICULTY_OPTIONS[1];
}

export function isCoastalTile(tiles: Tile[], x: number, y: number): boolean {
  for (const [dx, dy] of NEIGHBORS_4) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(nx, ny) && tiles[tileIndex(nx, ny)].terrain === 'water') {
      return true;
    }
  }
  return false;
}

/**
 * Returns the nearest water tile adjacent (4-way) to coastal tile (x, y), or null if landlocked.
 */
export function findAdjacentWaterTile(
  tiles: Tile[],
  x: number,
  y: number
): { x: number; y: number } | null {
  for (const [dx, dy] of NEIGHBORS_4) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(nx, ny) && tiles[tileIndex(nx, ny)].terrain === 'water') {
      return { x: nx, y: ny };
    }
  }
  return null;
}

/**
 * Strict water-only shortest pathfinding (4-neighbor BFS so ships NEVER cut across land corners).
 * Returns array of tile-center coordinates starting at startWater and ending at goalWater,
 * or null if no continuous water route exists.
 */
export function findWaterPath(
  tiles: Tile[],
  startX: number,
  startY: number,
  goalX: number,
  goalY: number
): Array<{ x: number; y: number }> | null {
  if (!inBounds(startX, startY) || !inBounds(goalX, goalY)) return null;
  const startIdx = tileIndex(startX, startY);
  const goalIdx = tileIndex(goalX, goalY);
  if (tiles[startIdx].terrain !== 'water' || tiles[goalIdx].terrain !== 'water') {
    return null;
  }
  if (startIdx === goalIdx) {
    return [{ x: startX + 0.5, y: startY + 0.5 }];
  }

  const total = MAP_WIDTH * MAP_HEIGHT;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  let found = false;
  while (head < tail) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % MAP_WIDTH;
    const cy = (cur - cx) / MAP_WIDTH;

    for (const [dx, dy] of NEIGHBORS_4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = tileIndex(nx, ny);
      if (visited[ni]) continue;
      if (tiles[ni].terrain !== 'water') continue;
      visited[ni] = 1;
      parent[ni] = cur;
      queue[tail++] = ni;
    }
  }

  if (!found) return null;

  const path: Array<{ x: number; y: number }> = [];
  let cur = goalIdx;
  while (cur !== -1) {
    const x = cur % MAP_WIDTH;
    const y = (cur - x) / MAP_WIDTH;
    path.push({ x: x + 0.5, y: y + 0.5 });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

/**
 * Finds a shortest path strictly across non-water tiles (land/bridges) so tanks & ground convoys
 * NEVER cross open ocean.
 */
export function findLandPath(
  tiles: Tile[],
  startX: number,
  startY: number,
  goalX: number,
  goalY: number
): Array<{ x: number; y: number }> | null {
  if (!inBounds(startX, startY) || !inBounds(goalX, goalY)) return null;
  const startIdx = tileIndex(startX, startY);
  const goalIdx = tileIndex(goalX, goalY);
  if (tiles[startIdx].terrain === 'water' || tiles[goalIdx].terrain === 'water') return null;
  if (startIdx === goalIdx) return [{ x: startX + 0.5, y: startY + 0.5 }];

  const total = MAP_WIDTH * MAP_HEIGHT;
  const parent = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  visited[startIdx] = 1;
  queue[tail++] = startIdx;
  let found = false;

  while (head < tail) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % MAP_WIDTH;
    const cy = (cur - cx) / MAP_WIDTH;
    for (const [dx, dy] of NEIGHBORS_4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = tileIndex(nx, ny);
      if (visited[ni]) continue;
      if (tiles[ni].terrain === 'water') continue;
      visited[ni] = 1;
      parent[ni] = cur;
      queue[tail++] = ni;
    }
  }

  if (!found) return null;

  const path: Array<{ x: number; y: number }> = [];
  let cur = goalIdx;
  while (cur !== -1) {
    const x = cur % MAP_WIDTH;
    const y = (cur - x) / MAP_WIDTH;
    path.push({ x: x + 0.5, y: y + 0.5 });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

/**
 * Picks the best friendly land launch point for tanks/airplanes toward (targetX, targetY):
 * prefers barracks, then HQ, then city, then any owned land tile.
 */
export function findBestLandLaunchTile(
  tiles: Tile[],
  factionId: FactionId,
  targetX: number,
  targetY: number
): Tile | null {
  let bestBarracks: Tile | null = null;
  let bestBarracksDist = Infinity;
  let bestHq: Tile | null = null;
  let bestCity: Tile | null = null;
  let bestCityDist = Infinity;
  let bestAny: Tile | null = null;
  let bestAnyDist = Infinity;

  for (const t of tiles) {
    if (t.owner !== factionId || t.terrain === 'water') continue;
    const d = Math.hypot(t.x - targetX, t.y - targetY);
    if (t.building === 'barracks' && d < bestBarracksDist) {
      bestBarracks = t;
      bestBarracksDist = d;
    } else if (t.building === 'hq') {
      bestHq = t;
    } else if (t.building === 'city' && d < bestCityDist) {
      bestCity = t;
      bestCityDist = d;
    }
    if (d < bestAnyDist) {
      bestAny = t;
      bestAnyDist = d;
    }
  }

  return bestBarracks ?? bestHq ?? bestCity ?? bestAny;
}

/**
 * Picks the nearest owned airport tile for launching aircraft (jets & helicopters).
 * Returns null if the faction does not own an airport.
 */
export function findBestAirLaunchTile(
  tiles: Tile[],
  factionId: FactionId,
  targetX: number,
  targetY: number
): Tile | null {
  let best: Tile | null = null;
  let bestDist = Infinity;
  for (const t of tiles) {
    if (t.owner !== factionId || t.terrain === 'water' || t.building !== 'airport') continue;
    const d = Math.hypot(t.x - targetX, t.y - targetY);
    if (d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  return best;
}

/**
 * Finds the nearest coastal land tile near (targetX, targetY) of any owner (for amphibious ship landings
 * to both enemy/neutral islands and friendly coastal reinforcements).
 */
export function findAnyCoastNearTarget(
  tiles: Tile[],
  targetX: number,
  targetY: number,
  maxRadius = 12
): Tile | null {
  if (inBounds(targetX, targetY)) {
    const t0 = tiles[tileIndex(targetX, targetY)];
    if (t0.terrain !== 'water' && isCoastalTile(tiles, targetX, targetY)) return t0;
  }
  let best: Tile | null = null;
  let bestDist = Infinity;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const nx = targetX + dx;
      const ny = targetY + dy;
      if (!inBounds(nx, ny)) continue;
      const t = tiles[tileIndex(nx, ny)];
      if (t.terrain === 'water' || !isCoastalTile(tiles, nx, ny)) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
  }
  return best;
}

export function computeTileDefenseBonus(tile: Tile): number {
  let base = 1.0;
  if (tile.terrain === 'mountain') base = 2.15;
  else if (tile.terrain === 'forest') base = 1.32;
  else if (tile.bridge) base = 0.9;

  if (tile.building === 'hq') base += 0.75;
  else if (tile.building === 'defense') base += 1.65;
  else if (tile.building === 'barracks') base += 0.55;
  else if (tile.building === 'city') base += 0.35;
  else if (tile.building === 'airport') base += 0.3;
  else if (tile.building === 'factory' || tile.building === 'silo' || tile.building === 'port') base += 0.25;

  if (tile.garrisonTroops > 0) base += 0.6;
  if (tile.hasWall && tile.wallHp > 0) base += 1.8;
  return base;
}

/**
 * Applies siege/blast damage to a border wall block. Returns true if the wall was destroyed.
 */
export function damageWall(tile: Tile, dmg: number): boolean {
  if (!tile.hasWall || tile.wallHp <= 0) return false;
  tile.wallHp = Math.max(0, tile.wallHp - Math.max(0, dmg));
  if (tile.wallHp <= 0) {
    tile.hasWall = false;
    tile.wallHp = 0;
    tile.defenseBonus = computeTileDefenseBonus(tile);
    return true;
  }
  return false;
}

/**
 * Checks whether a faction can build or repair a border wall block on tile (x, y).
 */
export function canBuildWallOnTile(
  tiles: Tile[],
  faction: FactionState,
  x: number,
  y: number
): { ok: boolean; isRepair?: boolean; cost?: number; reason?: string } {
  if (!inBounds(x, y)) return { ok: false, reason: 'خارج از نقشه' };
  const tile = tiles[tileIndex(x, y)];
  if (tile.owner !== faction.id) return { ok: false, reason: 'دیوار فقط داخل قلمرو خودتان ساخته می‌شود' };
  if (tile.terrain === 'water') return { ok: false, reason: 'روی آب قابل ساخت نیست' };
  if (tile.building !== null) return { ok: false, reason: 'روی ساختمان نمی‌توان دیوار ساخت' };
  if (tile.hasWall && tile.wallHp >= WALL_MAX_HP) {
    return { ok: false, reason: 'این خانه دیوار سالم دارد' };
  }
  const isRepair = tile.hasWall && tile.wallHp > 0 && tile.wallHp < WALL_MAX_HP;
  const cost = isRepair ? WALL_REPAIR_COST : WALL_COST;
  if (faction.gold < cost) {
    return { ok: false, isRepair, cost, reason: `برای ${isRepair ? 'تعمیر' : 'ساخت'} دیوار به ${cost} طلا نیاز دارید` };
  }
  return { ok: true, isRepair, cost };
}

/**
 * Returns a defensive aura multiplier bonus (+0.45) when an active (non-EMP'd) friendly
 * defense turret stands within 2 tiles of (x, y).
 */
export function computeDefenseAuraBonus(tiles: Tile[], x: number, y: number, owner: FactionId): number {
  if (owner === 0) return 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (Math.hypot(dx, dy) > 2.2) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const nt = tiles[tileIndex(nx, ny)];
      if (nt.owner === owner && nt.building === 'defense' && nt.empTimer <= 0 && nt.defenseType !== 'radar') {
        return 0.45;
      }
    }
  }
  return 0;
}

/**
 * Returns true if an active (non-EMP'd) friendly radar station covers (x, y).
 */
export function hasActiveRadarNear(tiles: Tile[], x: number, y: number, owner: FactionId): boolean {
  if (owner === 0) return false;
  const rad = DEFENSES.radar.radarRadius;
  const minX = Math.max(0, Math.floor(x - rad));
  const maxX = Math.min(MAP_WIDTH - 1, Math.ceil(x + rad));
  const minY = Math.max(0, Math.floor(y - rad));
  const maxY = Math.min(MAP_HEIGHT - 1, Math.ceil(y + rad));
  for (let ny = minY; ny <= maxY; ny++) {
    for (let nx = minX; nx <= maxX; nx++) {
      const nt = tiles[tileIndex(nx, ny)];
      if (nt.owner === owner && nt.building === 'defense' && nt.defenseType === 'radar' && nt.empTimer <= 0) {
        if (Math.hypot(nx - x, ny - y) <= rad) return true;
      }
    }
  }
  return false;
}

export function computeBarracksAttackBonus(barracksCount: number): number {
  return 1 + Math.min(3, Math.max(0, barracksCount)) * 0.12;
}

export function findNearestBarracks(
  tiles: Tile[],
  factionId: FactionId,
  targetX: number,
  targetY: number
): Tile | null {
  let best: Tile | null = null;
  let bestDist = Infinity;
  for (const t of tiles) {
    if (t.owner === factionId && t.building === 'barracks') {
      const d = Math.hypot(t.x - targetX, t.y - targetY);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
  }
  return best;
}

/**
 * Finds a nearby coastal tile belonging to the same owner (or same landmass near click)
 * so naval clicks anywhere on an enemy island smoothly land at the closest reachable shore.
 */
export function findNearestCoastNearTarget(
  tiles: Tile[],
  targetX: number,
  targetY: number,
  attacker: FactionId,
  maxRadius = 10
): Tile | null {
  if (inBounds(targetX, targetY) && isCoastalTile(tiles, targetX, targetY) && tiles[tileIndex(targetX, targetY)].terrain !== 'water') {
    return tiles[tileIndex(targetX, targetY)];
  }
  let best: Tile | null = null;
  let bestDist = Infinity;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const nx = targetX + dx;
      const ny = targetY + dy;
      if (!inBounds(nx, ny)) continue;
      const t = tiles[tileIndex(nx, ny)];
      if (t.terrain === 'water' || t.owner === attacker) continue;
      if (!isCoastalTile(tiles, nx, ny)) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
  }
  return best;
}

/**
 * Recomputes faction tile counts, building counts, troop capacity, troop/sec (OpenFront S-curve),
 * and deliberately modest gold/sec income so factories, trade ships, and expansion truly matter.
 */
export function recomputeFactionStats(
  tiles: Tile[],
  factions: Record<FactionId, FactionState>,
  difficulty: Difficulty,
  playerHeroId: HeroId = 'iron',
  factionHeroes?: Partial<Record<FactionId, HeroId>>,
  globalGoldMult = 1.0,
  globalGrowthMult = 1.0
): void {
  const diffCfg = getDifficultyConfig(difficulty);

  for (const fid of PLAYABLE_FACTIONS) {
    const f = factions[fid];
    f.tilesOwned = 0;
    f.cities = 0;
    f.factories = 0;
    f.barracks = 0;
    f.airports = 0;
    f.defenses = 0;
    f.ports = 0;
    f.silos = 0;
  }

  for (const tile of tiles) {
    if (tile.owner !== 0 && tile.terrain !== 'water') {
      const f = factions[tile.owner];
      f.tilesOwned++;
      if (tile.building === 'city') f.cities++;
      else if (tile.building === 'factory') f.factories++;
      else if (tile.building === 'barracks') f.barracks++;
      else if (tile.building === 'airport') f.airports++;
      else if (tile.building === 'defense') f.defenses++;
      else if (tile.building === 'port') f.ports++;
      else if (tile.building === 'silo') f.silos++;
    }
  }

  for (const fid of PLAYABLE_FACTIONS) {
    const f = factions[fid];
    if (f.tilesOwned <= 0) {
      f.alive = false;
      f.troops = 0;
      f.troopsPerSec = 0;
      f.goldPerSec = 0;
      f.maxTroops = 0;
      continue;
    }

    const customHeroId = factionHeroes?.[fid];
    const hero: HeroDef | null = customHeroId ? HEROES[customHeroId] : fid === 1 ? HEROES[playerHeroId] : null;

    f.alive = true;
    f.maxTroops = 260 + f.tilesOwned * 20 + f.cities * 300 + f.barracks * 120;
    const ratio = f.maxTroops > 0 ? Math.min(1, f.troops / f.maxTroops) : 0;
    // OpenFront-style logistic S-curve peaking near 45% fill
    const sCurve = 0.55 + Math.max(0.15, Math.sin(ratio * Math.PI) * 1.15);
    const baseGrowth = (10 + Math.sqrt(f.tilesOwned) * 3.8 + f.cities * 6.5 + f.barracks * 4.5) * sCurve;
    const isBot = fid !== 1;
    const growthMult =
      (hero ? hero.growthMult * (isBot ? diffCfg.botGrowthMult : 1) : diffCfg.botGrowthMult) * globalGrowthMult;
    f.troopsPerSec = ratio >= 0.995 ? 0 : baseGrowth * growthMult;

    // Deliberately low & strategic gold income rate!
    const rawGold = 0.8 + f.tilesOwned * 0.03 + f.factories * 2.8 + f.ports * 1.4 + f.cities * 0.4;
    const goldMult =
      (hero ? hero.goldMult * (isBot ? diffCfg.botGoldMult : 1) : diffCfg.botGoldMult) * globalGoldMult;
    f.goldPerSec = rawGold * goldMult;

    if (f.tilesOwned > f.peakTiles) f.peakTiles = f.tilesOwned;
    if (f.troops > f.peakTroops) f.peakTroops = f.troops;
  }
}

/**
 * Returns the troop cost required for attacker to capture target tile, accounting for terrain,
 * defense structures, and optional player hero attack/defense modifiers.
 */
export function computeCaptureCost(
  tile: Tile,
  attacker: FactionId,
  defenderState: FactionState | null,
  playerHeroId: HeroId = 'iron',
  attackerBarracks = 0,
  playerArtillery = false,
  playerArmor = false
): number {
  const hero = HEROES[playerHeroId];
  const atkTechMult = playerArtillery ? 1.25 : 1.0;
  const atkMult = (attacker === 1 ? hero.attackMult : 1.0) * computeBarracksAttackBonus(attackerBarracks) * atkTechMult;

  let baseCost = 6.5;
  if (tile.owner === 0) {
    if (tile.terrain === 'mountain') baseCost = 22;
    else if (tile.terrain === 'forest') baseCost = 10;
    else baseCost = 5.5;
    if (tile.building === 'city') baseCost += 18;
    if (tile.building === 'factory') baseCost += 16;
    if (tile.building === 'barracks') baseCost += 18;
    if (tile.building === 'airport') baseCost += 16;
    if (tile.building === 'port') baseCost += 14;
    if (tile.building === 'defense') baseCost += 22;
    return Math.max(3, baseCost / atkMult);
  }

  const density =
    defenderState && defenderState.tilesOwned > 0
      ? defenderState.troops / Math.max(4, defenderState.tilesOwned)
      : 10;
  baseCost = Math.max(6, density * 0.92 + 5);
  const defHeroMult = (tile.owner === 1 ? hero.defenseMult : 1.0) * (playerArmor ? 1.25 : 1.0);
  let terrainDef = tile.craterTimer > 0 ? 0.65 : tile.defenseBonus;
  if (tile.empTimer > 0) terrainDef *= 0.45;
  else if (tile.fireTimer > 0) terrainDef *= 0.75;
  const defenseMult = terrainDef * defHeroMult;
  return Math.max(4, (baseCost * defenseMult) / atkMult);
}

/**
 * Checks whether a faction can build the given building on tile (x, y).
 */
export function canBuildOnTile(
  tiles: Tile[],
  faction: FactionState,
  x: number,
  y: number,
  building: BuildingType,
  defenseType: DefenseType = 'flak'
): { ok: boolean; reason?: string } {
  if (!inBounds(x, y)) return { ok: false, reason: 'خارج از نقشه' };
  const tile = tiles[tileIndex(x, y)];
  if (tile.owner !== faction.id) return { ok: false, reason: 'باید داخل قلمرو خودتان باشد' };
  if (tile.terrain === 'water') return { ok: false, reason: 'روی آب قابل ساخت نیست' };
  if (tile.terrain === 'mountain' && building !== 'defense' && building !== 'silo') {
    return { ok: false, reason: 'روی کوه فقط پست دفاعی یا سیلو ساخته می‌شود' };
  }
  if (tile.building !== null) return { ok: false, reason: 'این خانه ساختمان دارد' };
  if (tile.hasWall && tile.wallHp > 0) return { ok: false, reason: 'ابتدا دیوار این خانه را بردارید' };

  const meta = BUILDING_CONFIG[building];
  if (meta.requiresCoast && !isCoastalTile(tiles, x, y)) {
    return { ok: false, reason: 'اسکله باید کنار آب باشد' };
  }
  const cost = building === 'defense' ? DEFENSES[defenseType].cost : meta.cost;
  if (faction.gold < cost) {
    return { ok: false, reason: 'طلای کافی ندارید' };
  }
  return { ok: true };
}

/**
 * Checks whether attacker owns at least one tile adjacent to (tx, ty) or targeting own border.
 */
export function bordersFaction(tiles: Tile[], x: number, y: number, factionId: FactionId): boolean {
  for (const [dx, dy] of NEIGHBORS_4) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(nx, ny) && tiles[tileIndex(nx, ny)].owner === factionId) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the best friendly coastal tile with a port (or any coastal tile) to launch a naval landing toward (tx, ty).
 */
export function findLaunchCoastTile(
  tiles: Tile[],
  attacker: FactionId,
  targetX: number,
  targetY: number
): Tile | null {
  let bestPort: Tile | null = null;
  let bestPortDist = Infinity;
  let bestCoast: Tile | null = null;
  let bestCoastDist = Infinity;

  for (const t of tiles) {
    if (t.owner !== attacker || t.terrain === 'water') continue;
    const d = Math.hypot(t.x - targetX, t.y - targetY);
    if (t.building === 'port' && d < bestPortDist) {
      bestPort = t;
      bestPortDist = d;
    } else if (isCoastalTile(tiles, t.x, t.y) && d < bestCoastDist) {
      bestCoast = t;
      bestCoastDist = d;
    }
  }
  return bestPort ?? bestCoast;
}

/**
 * Returns all tile indices within the circular missile blast zone.
 */
export function getMissileBlastTiles(tx: number, ty: number, radius = MISSILE_BLAST_RADIUS): number[] {
  const result: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.hypot(dx, dy) <= radius + 0.35) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx >= 0 && nx < MAP_WIDTH && ny >= 0 && ny < MAP_HEIGHT) {
          result.push(tileIndex(nx, ny));
        }
      }
    }
  }
  return result;
}

/**
 * Evaluates win/loss status for the player (faction 1).
 */
export function evaluateMatchOutcome(
  factions: Record<FactionId, FactionState>,
  totalLandTiles: number
): 'ongoing' | 'victory' | 'defeat' {
  const player = factions[1];
  if (!player.alive || player.tilesOwned <= 0) {
    return 'defeat';
  }
  const share = totalLandTiles > 0 ? player.tilesOwned / totalLandTiles : 0;
  if (share >= VICTORY_LAND_SHARE) {
    return 'victory';
  }
  const aliveBots = ([2, 3, 4] as FactionId[]).filter((id) => factions[id].alive).length;
  if (aliveBots === 0) {
    return 'victory';
  }
  return 'ongoing';
}

/**
 * Computes effective per-burst AA kill probability (single clean roll, no double-RNG miss bias).
 */
export function computeAaInterceptChance(
  baseChance: number,
  radarBoost: boolean,
  weatherMult: number,
  evasion: number,
  stealthExposed: boolean
): number {
  const effectiveEvasion = stealthExposed ? Math.min(evasion, 0.16) : evasion;
  const raw = (baseChance + (radarBoost ? 0.22 : 0)) * weatherMult * (1 - effectiveEvasion * 0.65);
  return Math.max(0.08, Math.min(0.96, raw));
}

export interface CrashGroundReport {
  destroyedBuildings: number;
  breachedWalls: number;
  troopsLost: number;
  hitWater: boolean;
}

/**
 * Applies flaming aircraft wreckage destruction to tiles, garrisons, walls, and non-HQ buildings.
 */
export function applyAircraftCrashToTiles(
  tiles: Tile[],
  factions: Record<FactionId, FactionState>,
  cx: number,
  cy: number,
  radius: number,
  isBomber: boolean,
  damage: number
): CrashGroundReport {
  const tx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.floor(cx)));
  const ty = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.floor(cy)));
  const centerTile = tiles[tileIndex(tx, ty)];
  if (!centerTile || centerTile.terrain === 'water') {
    return { destroyedBuildings: 0, breachedWalls: 0, troopsLost: 0, hitWater: true };
  }

  let destroyedBuildings = 0;
  let breachedWalls = 0;
  let troopsLost = 0;
  const intR = Math.ceil(radius);
  const craterDur = isBomber ? 28 : 18;
  const fireDur = isBomber ? 8.5 : 5.5;

  for (let dy = -intR; dy <= intR; dy++) {
    for (let dx = -intR; dx <= intR; dx++) {
      const dist = Math.hypot(dx, dy);
      if (dist > radius + 0.2) continue;
      const nx = tx + dx;
      const ny = ty + dy;
      if (!inBounds(nx, ny)) continue;
      const t = tiles[tileIndex(nx, ny)];
      if (t.terrain === 'water') continue;

      const falloff = Math.max(0.28, 1 - dist / (radius + 0.8));
      t.craterTimer = Math.max(t.craterTimer, craterDur * falloff);
      t.fireTimer = Math.max(t.fireTimer, fireDur * falloff);
      t.captureFlash = Math.max(t.captureFlash, 0.75 * falloff);

      // Shatter border walls under the wreckage
      if (t.hasWall && t.wallHp > 0) {
        const wDmg = Math.round((isBomber ? 72 : 48) * falloff);
        if (damageWall(t, wDmg)) breachedWalls++;
      }

      // Direct crash (and heavy bomber inner ring) destroys non-HQ buildings!
      if (t.building && t.building !== 'hq') {
        const destroyRange = isBomber ? 1.05 : 0.65;
        if (dist <= destroyRange) {
          t.building = null;
          t.defenseType = undefined;
          t.empTimer = 0;
          destroyedBuildings++;
        }
      }

      // Drain garrison troops & owner faction troops
      const tileTroopDmg = Math.round(damage * falloff * 0.65);
      if (t.garrisonTroops > 0) {
        const lostG = Math.min(t.garrisonTroops, tileTroopDmg);
        t.garrisonTroops -= lostG;
        troopsLost += lostG;
      }
      if (t.owner !== 0 && factions[t.owner]) {
        const fLoss = Math.round(damage * falloff * 0.35);
        const actual = Math.min(factions[t.owner].troops, fLoss);
        factions[t.owner].troops -= actual;
        troopsLost += actual;
      }
    }
  }

  return { destroyedBuildings, breachedWalls, troopsLost, hitWater: false };
}
