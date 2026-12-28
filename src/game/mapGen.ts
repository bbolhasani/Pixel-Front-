import { FactionId, MAP_HEIGHT, MAP_WIDTH, MapId, Tile } from './types';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashNoise(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number, freq: number): number {
  const fx = x * freq;
  const fy = y * freq;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = hashNoise(x0, y0, seed);
  const n10 = hashNoise(x0 + 1, y0, seed);
  const n01 = hashNoise(x0, y0 + 1, seed);
  const n11 = hashNoise(x0 + 1, y0 + 1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbm(x: number, y: number, seed: number): number {
  return (
    valueNoise(x, y, seed, 0.065) * 0.50 +
    valueNoise(x, y, seed + 17, 0.145) * 0.30 +
    valueNoise(x, y, seed + 53, 0.31) * 0.20
  );
}

export interface GeneratedMap {
  tiles: Tile[];
  totalLandTiles: number;
  spawns: Record<FactionId, { x: number; y: number }>;
}

export function tileIndex(x: number, y: number): number {
  return y * MAP_WIDTH + x;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < MAP_WIDTH && y >= 0 && y < MAP_HEIGHT;
}

function isCoast(tiles: Tile[], x: number, y: number): boolean {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(nx, ny) && tiles[tileIndex(nx, ny)].terrain === 'water') return true;
  }
  return false;
}

function carveDisk(tiles: Tile[], cx: number, cy: number, radius: number, terrain: Tile['terrain']) {
  const rCeil = Math.ceil(radius);
  for (let dy = -rCeil; dy <= rCeil; dy++) {
    for (let dx = -rCeil; dx <= rCeil; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      if (!inBounds(tx, ty)) continue;
      if (Math.hypot(dx, dy) <= radius) {
        const t = tiles[tileIndex(tx, ty)];
        t.terrain = terrain;
        t.defenseBonus = terrain === 'mountain' ? 2.15 : terrain === 'forest' ? 1.32 : 1.0;
      }
    }
  }
}

function carveRoad(tiles: Tile[], x1: number, y1: number, x2: number, y2: number, allowBridge = true) {
  let x = x1;
  let y = y1;
  const maxSteps = MAP_WIDTH + MAP_HEIGHT + 20;
  let steps = 0;
  while ((x !== x2 || y !== y2) && steps++ < maxSteps) {
    if (inBounds(x, y)) {
      const t = tiles[tileIndex(x, y)];
      if (t.terrain === 'mountain') t.terrain = 'grass';
      t.decor = 0;
      if (t.terrain === 'water') {
        if (allowBridge) {
          t.terrain = 'grass';
          t.bridge = true;
          t.road = true;
          t.defenseBonus = 0.9;
        }
      } else {
        t.road = true;
      }
    }
    if (x !== x2) x += x < x2 ? 1 : -1;
    else if (y !== y2) y += y < y2 ? 1 : -1;
  }
}

export function generateMap(mapId: MapId, seed = 42): GeneratedMap {
  const rng = mulberry32(seed);
  const tiles: Tile[] = [];
  const cx = Math.floor(MAP_WIDTH / 2);
  const cy = Math.floor(MAP_HEIGHT / 2);

  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const nx = x / (MAP_WIDTH - 1);
      const ny = y / (MAP_HEIGHT - 1);
      const dx = (nx - 0.5) * 2;
      const dy = (ny - 0.5) * 2;
      const distEdge = Math.min(nx, 1 - nx, ny, 1 - ny);
      const n = fbm(x, y, seed);
      const nFine = fbm(x + 61, y + 37, seed + 131);
      const detail = valueNoise(x, y, seed + 211, 0.24);

      let isLand = true;

      if (mapId === 'islands') {
        // Grand Archipelago: 4 sculpted corner continents + Central Citadel + 4 stepping-stone atolls + 4 outer islets
        const c1 = Math.hypot((nx - 0.175) * 0.96, (ny - 0.245) * 1.05);
        const c2 = Math.hypot((nx - 0.825) * 0.96, (ny - 0.245) * 1.05);
        const c3 = Math.hypot((nx - 0.175) * 0.96, (ny - 0.755) * 1.05);
        const c4 = Math.hypot((nx - 0.825) * 0.96, (ny - 0.755) * 1.05);
        const center = Math.hypot((nx - 0.5) * 1.08, (ny - 0.5) * 1.16);
        const sN = Math.hypot((nx - 0.5) * 1.45, (ny - 0.16) * 1.85);
        const sS = Math.hypot((nx - 0.5) * 1.45, (ny - 0.84) * 1.85);
        const sW = Math.hypot((nx - 0.13) * 1.75, (ny - 0.5) * 1.45);
        const sE = Math.hypot((nx - 0.87) * 1.75, (ny - 0.5) * 1.45);
        // Sculpted small reef islets for dramatic ocean silhouette
        const r1 = Math.hypot(nx - 0.34, ny - 0.33) * 2.5;
        const r2 = Math.hypot(nx - 0.66, ny - 0.33) * 2.5;
        const r3 = Math.hypot(nx - 0.34, ny - 0.67) * 2.5;
        const r4 = Math.hypot(nx - 0.66, ny - 0.67) * 2.5;

        const minC = Math.min(c1, c2, c3, c4, center, sN, sS, sW, sE, r1, r2, r3, r4);
        isLand = minC + (n - 0.5) * 0.115 + (nFine - 0.5) * 0.04 < 0.21;

        // Guarantee clean navigable ocean ring around the Central Citadel
        const ringDist = Math.hypot((nx - 0.5) * 1.0, (ny - 0.5) * 1.0);
        if (ringDist > 0.135 && ringDist < 0.195 && Math.min(sN, sS, sW, sE) > 0.2) {
          isLand = false;
        }
        if (distEdge < 0.035) isLand = false;
      } else if (mapId === 'river') {
        // Grand River Valley: sculpted continental banks + winding twin-channel river + central island + river deltas + alpine lakes
        const edgeMask = 1 - Math.max(Math.abs(dx) * 0.96, Math.abs(dy) * 0.96);
        isLand = edgeMask + (n - 0.49) * 0.38 > 0.085;
        if (distEdge < 0.025) isLand = false;

        // Primary meandering river with wide delta mouths at north & south
        const riverX =
          MAP_WIDTH * 0.5 +
          Math.sin(y * 0.125 + seed * 0.25) * 5.6 +
          Math.cos(y * 0.055) * 2.4;
        const deltaWiden = ny < 0.16 ? (0.16 - ny) * 28 : ny > 0.84 ? (ny - 0.84) * 28 : 0;
        const riverWidth = 1.9 + deltaWiden + (detail > 0.68 ? 0.55 : 0);
        if (Math.abs(x - riverX) < riverWidth) {
          isLand = false;
        }

        // Split the river around a dramatic central fortress island!
        const cDist = Math.hypot((x - cx) * 0.82, (y - cy) * 0.95);
        if (cDist < 5.6 + (n - 0.5) * 1.3) {
          isLand = true;
        } else if (cDist >= 5.6 && cDist < 7.8) {
          isLand = false;
        }

        // Twin winding tributaries feeding west & east lakes
        if (x < riverX && y > 16 && y < 40) {
          const tribY = 28 + Math.sin(x * 0.15 + seed) * 2.6;
          if (Math.abs(y - tribY) < 1.15 && x > 22) isLand = false;
        }
        if (x > riverX && y > 16 && y < 40) {
          const tribY = 28 + Math.cos(x * 0.15 + seed) * 2.6;
          if (Math.abs(y - tribY) < 1.15 && x < MAP_WIDTH - 22) isLand = false;
        }

        // Scenic lakes & flank coves
        if (Math.hypot((x - 27) * 0.84, y - 28) < 4.2 + (n - 0.5) * 1.5) isLand = false;
        if (Math.hypot((x - 69) * 0.84, y - 28) < 4.2 + (n - 0.5) * 1.5) isLand = false;
        if (Math.hypot(x - 33, y - 8) < 2.9 + (nFine - 0.5) * 1.1) isLand = false;
        if (Math.hypot(x - 63, y - 47) < 2.9 + (nFine - 0.5) * 1.1) isLand = false;
        if (Math.hypot(x - 4, y - 28) < 3.4) isLand = false;
        if (Math.hypot(x - (MAP_WIDTH - 5), y - 28) < 3.4) isLand = false;
      } else {
        // 'continent' — grand landmass with sculpted fjords, coastal bays, alpine passes, and central Emerald Lagoon
        const radial = Math.hypot(dx * 0.90, dy * 1.02);
        const peninsulas = Math.sin(Math.atan2(dy, dx) * 5 + seed * 0.4) * 0.08;
        isLand = 1.12 + peninsulas - radial + (n - 0.5) * 0.42 > 0.22;
        if (distEdge < 0.025) isLand = false;

        // Dramatic central lagoon with fortified citadel islet
        const lagoonDist = Math.hypot((x - cx) * 0.72, y - cy);
        if (lagoonDist < 7.6 + (n - 0.5) * 2.0 && lagoonDist > 3.6 + (nFine - 0.5) * 0.8) {
          isLand = false;
        } else if (lagoonDist <= 3.6) {
          isLand = true;
        }

        // Deep coastal fjords / naval bays on all 4 rims for exciting port & air warfare
        if (Math.hypot(x - 24, y - 2) < 4.9 + (n - 0.5) * 1.4) isLand = false;
        if (Math.hypot(x - 72, y - 53) < 4.9 + (n - 0.5) * 1.4) isLand = false;
        if (Math.hypot(x - 72, y - 3) < 3.8 + (nFine - 0.5)) isLand = false;
        if (Math.hypot(x - 24, y - 52) < 3.8 + (nFine - 0.5)) isLand = false;
        if (Math.hypot(x - 2, y - 28) < 3.6) isLand = false;
        if (Math.hypot(x - (MAP_WIDTH - 3), y - 28) < 3.6) isLand = false;
      }

      const r = rng();
      const grassVariant: 0 | 1 | 2 = r < 0.62 ? 0 : r < 0.86 ? 1 : 2;
      let terrain: Tile['terrain'] = isLand ? 'grass' : 'water';
      let decor: Tile['decor'] = 0;

      if (isLand) {
        const elev = fbm(x + 140, y + 97, seed + 99);
        const ridge = Math.abs(fbm(x + 300, y + 200, seed + 313) - 0.5);
        // Sculpted mountain spines framing flanks on 'continent' and 'river'
        const alpineSpine =
          mapId === 'continent'
            ? (Math.abs((x - cx) * 0.65 + (y - cy) * 0.9) < 2.2 ||
                Math.abs((x - cx) * 0.65 - (y - cy) * 0.9) < 2.2) &&
              Math.hypot(x - cx, y - cy) > 12 &&
              Math.hypot(x - cx, y - cy) < 25 &&
              elev > 0.44
            : mapId === 'river'
            ? (Math.abs(x - 32) < 1.6 || Math.abs(x - 64) < 1.6) &&
              Math.abs(y - 28) > 10 &&
              elev > 0.48
            : false;

        if (
          alpineSpine ||
          ((elev > 0.72 || (ridge < 0.032 && elev > 0.58)) && Math.hypot(dx, dy) < 0.84)
        ) {
          terrain = 'mountain';
        } else if (elev > 0.51 && rng() < (mapId === 'river' ? 0.56 : 0.48)) {
          terrain = 'forest';
        } else {
          const dr = rng();
          if (dr < 0.08) decor = 1; // wildflowers
          else if (dr < 0.16) decor = 2; // pebbles
          else if (dr < 0.25) decor = 3; // grass tuft
          else if (dr < 0.34) decor = 4; // warm sunlit meadow patch
        }
      }

      tiles.push({
        x,
        y,
        terrain,
        grassVariant,
        owner: 0,
        building: null,
        road: false,
        bridge: false,
        craterTimer: 0,
        fireTimer: 0,
        empTimer: 0,
        captureFlash: 0,
        defenseBonus: terrain === 'mountain' ? 2.15 : terrain === 'forest' ? 1.32 : 1.0,
        garrisonTroops: 0,
        hasWall: false,
        wallHp: 0,
        decor,
      });
    }
  }

  // Fair spacious quadrant spawn positions across the 96x56 world
  const spawnCoords: Record<FactionId, { x: number; y: number }> = {
    0: { x: 0, y: 0 },
    1: { x: 16, y: 42 },  // Player (Blue) - bottom-left quadrant
    2: { x: 16, y: 13 },  // Emerald bot - top-left quadrant
    3: { x: 79, y: 13 },  // Red bot - top-right quadrant
    4: { x: 79, y: 42 },  // Orange bot - bottom-right quadrant
  };

  // Carve generous open starting pads (radius 5.5) & initial homeland with HQ + Barracks
  const playable: FactionId[] = [1, 2, 3, 4];
  for (const fid of playable) {
    const sc = spawnCoords[fid];
    carveDisk(tiles, sc.x, sc.y, 5.5, 'grass');
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const tx = sc.x + dx;
        const ty = sc.y + dy;
        if (inBounds(tx, ty)) {
          const t = tiles[tileIndex(tx, ty)];
          t.owner = fid;
          t.terrain = 'grass';
          t.decor = 0;
          t.defenseBonus = 1.0;
        }
      }
    }
    const hq = tiles[tileIndex(sc.x, sc.y)];
    hq.building = 'hq';
    hq.defenseBonus = 1.75;
    const bx = fid === 1 || fid === 2 ? sc.x + 2 : sc.x - 2;
    const by = sc.y;
    if (inBounds(bx, by)) {
      const bt = tiles[tileIndex(bx, by)];
      bt.owner = fid;
      bt.building = 'barracks';
      bt.defenseBonus = 1.5;
    }
  }

  // Strategic highway & bridge networks per map!
  if (mapId === 'river') {
    const bridgeYs = [11, 20, 28, 36, 44];
    for (const by of bridgeYs) {
      carveRoad(tiles, 16, by, 79, by, true);
    }
    // North-south riverbank highways linking every bridge
    carveRoad(tiles, 16, 13, 16, 42, false);
    carveRoad(tiles, 79, 13, 79, 42, false);
    carveRoad(tiles, 38, 11, 38, 44, false);
    carveRoad(tiles, 58, 11, 58, 44, false);
  } else if (mapId === 'islands') {
    // Carve bold Central Citadel plateau & open flanking reef beaches
    carveDisk(tiles, cx, cy, 6.2, 'grass');
    // Internal island roads connecting HQ to coastal ports
    carveRoad(tiles, 16, 42, 23, 39, false);
    carveRoad(tiles, 16, 13, 23, 16, false);
    carveRoad(tiles, 79, 13, 72, 16, false);
    carveRoad(tiles, 79, 42, 72, 39, false);
  } else {
    // 'continent' — grand ring expressway + 4 cardinal bridges onto Central Citadel Island
    carveRoad(tiles, 16, 13, 79, 13, false);
    carveRoad(tiles, 16, 42, 79, 42, false);
    carveRoad(tiles, 16, 13, 16, 42, false);
    carveRoad(tiles, 79, 13, 79, 42, false);
    // Cardinal bridges across Emerald Lagoon
    carveRoad(tiles, cx - 12, cy, cx + 12, cy, true);
    carveRoad(tiles, cx, cy - 11, cx, cy + 11, true);
    // Ensure scenic mountain pass openings along diagonal expressways
    for (const [px, py] of [
      [34, 20],
      [62, 20],
      [34, 36],
      [62, 36],
    ]) {
      carveDisk(tiles, px, py, 2.2, 'grass');
    }
  }

  // Rich network of contested neutral cities, factories, barracks, defenses & coastal ports
  const neutralPois: Array<{
    x: number;
    y: number;
    b: 'city' | 'factory' | 'barracks' | 'defense' | 'port';
  }> = [
    // Central high-value citadel cluster
    { x: cx, y: cy, b: 'city' },
    { x: cx, y: cy - 13, b: 'factory' },
    { x: cx, y: cy + 13, b: 'factory' },
    { x: 35, y: 21, b: 'barracks' },
    { x: 61, y: 21, b: 'barracks' },
    { x: 35, y: 35, b: 'city' },
    { x: 61, y: 35, b: 'city' },
    // Mid-quadrant contested hubs near each faction
    { x: 25, y: 15, b: 'city' },
    { x: 25, y: 40, b: 'city' },
    { x: 71, y: 15, b: 'city' },
    { x: 71, y: 40, b: 'city' },
    { x: 22, y: 28, b: 'factory' },
    { x: 74, y: 28, b: 'factory' },
    { x: 14, y: 27, b: 'barracks' },
    { x: 82, y: 27, b: 'barracks' },
    // Outer flanks & resource hubs
    { x: 38, y: 7, b: 'factory' },
    { x: 58, y: 7, b: 'city' },
    { x: 38, y: 49, b: 'city' },
    { x: 58, y: 49, b: 'factory' },
    { x: 32, y: 13, b: 'factory' },
    { x: 64, y: 42, b: 'factory' },
    { x: 32, y: 42, b: 'barracks' },
    { x: 64, y: 13, b: 'barracks' },
  ];

  // Add fortified citadel guards & key coastal ports based on map type
  if (mapId === 'islands') {
    neutralPois.push(
      { x: cx - 3, y: cy, b: 'defense' },
      { x: cx + 3, y: cy, b: 'defense' },
      { x: 23, y: 39, b: 'port' },
      { x: 23, y: 16, b: 'port' },
      { x: 72, y: 16, b: 'port' },
      { x: 72, y: 39, b: 'port' },
      { x: cx, y: 9, b: 'port' },
      { x: cx, y: 47, b: 'port' }
    );
  } else if (mapId === 'river') {
    neutralPois.push(
      { x: cx - 3, y: cy, b: 'defense' },
      { x: cx + 3, y: cy, b: 'defense' },
      { x: cx, y: cy - 3, b: 'barracks' },
      { x: cx, y: 7, b: 'port' },
      { x: cx, y: 49, b: 'port' }
    );
  } else {
    neutralPois.push(
      { x: cx - 2, y: cy, b: 'defense' },
      { x: cx + 2, y: cy, b: 'defense' },
      { x: 24, y: 7, b: 'port' },
      { x: 72, y: 48, b: 'port' }
    );
  }

  for (const poi of neutralPois) {
    if (!inBounds(poi.x, poi.y)) continue;
    let target: Tile | null = tiles[tileIndex(poi.x, poi.y)];
    if (poi.b === 'port') {
      // Snap neutral ports onto the closest genuine coastal land tile within 7 tiles
      let best: Tile | null = null;
      let bestDist = Infinity;
      for (let dy = -7; dy <= 7; dy++) {
        for (let dx = -7; dx <= 7; dx++) {
          const nx = poi.x + dx;
          const ny = poi.y + dy;
          if (!inBounds(nx, ny)) continue;
          const cand = tiles[tileIndex(nx, ny)];
          if (cand.owner === 0 && cand.terrain !== 'water' && !cand.bridge && cand.building === null && isCoast(tiles, nx, ny)) {
            const d = Math.hypot(dx, dy);
            if (d < bestDist) {
              bestDist = d;
              best = cand;
            }
          }
        }
      }
      target = best;
    }
    if (target && target.owner === 0 && target.terrain !== 'water' && !target.bridge && target.building === null) {
      target.terrain = 'grass';
      target.decor = 0;
      target.building = poi.b;
      target.defenseBonus = poi.b === 'defense' ? 2.2 : poi.b === 'barracks' ? 1.55 : 1.35;
    }
  }

  let totalLandTiles = 0;
  for (const t of tiles) {
    if (t.terrain !== 'water') totalLandTiles++;
  }

  return {
    tiles,
    totalLandTiles,
    spawns: spawnCoords,
  };
}
