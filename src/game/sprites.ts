import { BuildingType, FactionId, FACTIONS, MapUnitKind } from './types';

declare const __SPRITE_SHEET_DATA_URL__: string | undefined;

export const SPRITE_SHEET_URL =
  typeof __SPRITE_SHEET_DATA_URL__ !== 'undefined' && __SPRITE_SHEET_DATA_URL__
    ? __SPRITE_SHEET_DATA_URL__
    : '/assets/aistudio/image__1__4acd59be.png';

// Exact measured row bounds from the 772x475 sprite sheet
const ROW_YS = [2, 44, 86, 128, 171, 213, 255, 297, 340, 382];
const ROW_HS = [41, 41, 41, 42, 41, 41, 41, 42, 41, 41];

// Unit column mapping inside rows 5..9
const UNIT_COL: Record<MapUnitKind, number> = {
  transport: 13,
  warship: 14,
  trade: 13,
  tank: 8,
  artillery: 9,
  jet: 10,
  soldier: 16,
  bazooka: 17,
};

// Building column mapping inside rows 0..4
const BUILDING_COL: Record<BuildingType, number> = {
  city: 8,
  hq: 9,
  factory: 11,
  barracks: 12,
  defense: 13,
  silo: 14,
  port: 15,
};

export interface SpriteAtlas {
  ready: boolean;
  grass: HTMLCanvasElement[];
  water: HTMLCanvasElement;
  waterRipple: HTMLCanvasElement;
  shoreNW: HTMLCanvasElement;
  shoreN: HTMLCanvasElement;
  shoreNE: HTMLCanvasElement;
  shoreW: HTMLCanvasElement;
  shoreE: HTMLCanvasElement;
  shoreSW: HTMLCanvasElement;
  shoreS: HTMLCanvasElement;
  shoreSE: HTMLCanvasElement;
  roadH: HTMLCanvasElement;
  roadV: HTMLCanvasElement;
  roadCross: HTMLCanvasElement;
  bridgeV: HTMLCanvasElement;
  mountain: HTMLCanvasElement;
  tree1: HTMLCanvasElement;
  tree2: HTMLCanvasElement;
  bunkerX: HTMLCanvasElement;
  bracket: HTMLCanvasElement;
  hazard: HTMLCanvasElement;
  buildings: Record<FactionId, Record<BuildingType, HTMLCanvasElement>>;
  flags: Record<FactionId, [HTMLCanvasElement, HTMLCanvasElement]>;
  units: Record<FactionId, Record<MapUnitKind, HTMLCanvasElement>>;
  iconDataUrls: {
    city: string;
    factory: string;
    barracks: string;
    defense: string;
    port: string;
    silo: string;
    flag: string;
    heart: string;
    fuel: string;
    ammo: string;
    sword: string;
    jet: string;
    warship: string;
  };
}

function getColBounds(col: number): { sx: number; sw: number } {
  const x0 = Math.round(2.5 + col * 42.5);
  const x1 = Math.round(2.5 + (col + 1) * 42.5);
  return { sx: x0, sw: x1 - x0 };
}

function cropOpaqueTile(
  img: HTMLImageElement,
  col: number,
  row: number,
  inset = 2
): HTMLCanvasElement {
  const { sx, sw } = getColBounds(col);
  const sy = ROW_YS[row];
  const sh = ROW_HS[row];
  const cw = Math.max(8, sw - inset * 2);
  const ch = Math.max(8, sh - inset * 2);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx + inset, sy + inset, cw, ch, 0, 0, cw, ch);
  return canvas;
}

/**
 * Checks whether an RGB pixel matches the sprite sheet's chroma background (#3399da)
 * or grid separator line (#2774a6) or slight bilinear fringe between them.
 */
function isSheetBackdrop(r: number, g: number, b: number): boolean {
  // Exact dark outline (#3f2631) ALWAYS stops flood fill
  if (r < 85 && g < 65 && b < 85) return false;
  // Pure backdrop #3399da (51,153,218)
  if (Math.abs(r - 51) <= 18 && Math.abs(g - 153) <= 18 && Math.abs(b - 218) <= 18) {
    return true;
  }
  // Grid border blue #2774a6 (39,116,166)
  if (Math.abs(r - 39) <= 22 && Math.abs(g - 116) <= 22 && Math.abs(b - 166) <= 22) {
    return true;
  }
  // Soft cyan/blue blend along sheet seams (never hits interior navy/blue faction fill which has lower R and brighter pure blue)
  if (r >= 26 && r <= 96 && g >= 95 && g <= 182 && b >= 145 && b <= 238 && b - r >= 65) {
    return true;
  }
  return false;
}

/**
 * Extracts a sprite cell and removes its exterior background via border flood-fill,
 * preserving every interior pixel including blue faction armor/glass!
 */
function cropKeyedSprite(
  img: HTMLImageElement,
  col: number,
  row: number,
  padTrim = 0
): HTMLCanvasElement {
  const { sx, sw } = getColBounds(col);
  const sy = ROW_YS[row];
  const sh = ROW_HS[row];
  const cw = Math.max(8, sw - padTrim * 2);
  const ch = Math.max(8, sh - padTrim * 2);

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx + padTrim, sy + padTrim, cw, ch, 0, 0, cw, ch);

  const imgData = ctx.getImageData(0, 0, cw, ch);
  const data = imgData.data;
  const visited = new Uint8Array(cw * ch);
  const queue = new Int32Array(cw * ch);
  let head = 0;
  let tail = 0;

  const tryPush = (x: number, y: number) => {
    if (x < 0 || x >= cw || y < 0 || y >= ch) return;
    const idx = y * cw + x;
    if (visited[idx]) return;
    const p = idx * 4;
    if (isSheetBackdrop(data[p], data[p + 1], data[p + 2])) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < cw; x++) {
    tryPush(x, 0);
    tryPush(x, ch - 1);
  }
  for (let y = 0; y < ch; y++) {
    tryPush(0, y);
    tryPush(cw - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    data[idx * 4 + 3] = 0;
    const x = idx % cw;
    const y = (idx - x) / cw;
    tryPush(x + 1, y);
    tryPush(x - 1, y);
    tryPush(x, y + 1);
    tryPush(x, y - 1);
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function cropBottomIcon(img: HTMLImageElement, x0: number, x1: number, y0 = 432, y1 = 469): HTMLCanvasElement {
  const cw = x1 - x0;
  const ch = y1 - y0;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);

  const imgData = ctx.getImageData(0, 0, cw, ch);
  const data = imgData.data;
  const visited = new Uint8Array(cw * ch);
  const queue = new Int32Array(cw * ch);
  let head = 0;
  let tail = 0;
  const tryPush = (x: number, y: number) => {
    if (x < 0 || x >= cw || y < 0 || y >= ch) return;
    const idx = y * cw + x;
    if (visited[idx]) return;
    const p = idx * 4;
    if (isSheetBackdrop(data[p], data[p + 1], data[p + 2])) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = 0; x < cw; x++) {
    tryPush(x, 0);
    tryPush(x, ch - 1);
  }
  for (let y = 0; y < ch; y++) {
    tryPush(0, y);
    tryPush(cw - 1, y);
  }
  while (head < tail) {
    const idx = queue[head++];
    data[idx * 4 + 3] = 0;
    const x = idx % cw;
    const y = (idx - x) / cw;
    tryPush(x + 1, y);
    tryPush(x - 1, y);
    tryPush(x, y + 1);
    tryPush(x, y - 1);
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export async function loadSpriteAtlas(): Promise<SpriteAtlas> {
  const img = new Image();
  if (!SPRITE_SHEET_URL.startsWith('data:')) {
    img.crossOrigin = 'anonymous';
  }
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (e) => reject(e);
    img.src = SPRITE_SHEET_URL;
  });

  const buildings = {} as Record<FactionId, Record<BuildingType, HTMLCanvasElement>>;
  const flags = {} as Record<FactionId, [HTMLCanvasElement, HTMLCanvasElement]>;
  const units = {} as Record<FactionId, Record<MapUnitKind, HTMLCanvasElement>>;

  const fids: FactionId[] = [0, 1, 2, 3, 4];
  const bTypes: BuildingType[] = ['hq', 'city', 'factory', 'defense', 'port', 'silo'];
  const uTypes: MapUnitKind[] = ['soldier', 'bazooka', 'tank', 'artillery', 'jet', 'transport', 'warship', 'trade'];

  const createBarracksSprite = (fid: FactionId): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 40;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const main = fid === 0 ? '#8b9bb4' : fid === 1 ? '#009adc' : fid === 2 ? '#00d99f' : fid === 3 ? '#e43b44' : '#f77622';
    const light = fid === 0 ? '#c0cbdc' : fid === 1 ? '#5fd4ff' : fid === 2 ? '#6effcf' : fid === 3 ? '#ff8b8e' : '#feae34';
    const dark = fid === 0 ? '#5a6988' : fid === 1 ? '#0a5e94' : fid === 2 ? '#0b7d60' : fid === 3 ? '#8c222a' : '#a84712';
    const ol = '#3f2631';

    // Thick pixel outline shadow base
    g.fillStyle = ol;
    g.fillRect(4, 15, 32, 22);
    g.fillRect(10, 8, 20, 9);
    g.fillRect(16, 2, 4, 8);
    // Side watch-turret outline
    g.fillRect(28, 9, 9, 12);

    // Concrete foundation wall
    g.fillStyle = '#5a6988';
    g.fillRect(6, 27, 28, 8);
    g.fillStyle = '#3a4466';
    g.fillRect(6, 32, 28, 3);

    // Main armored barracks body (faction colored)
    g.fillStyle = main;
    g.fillRect(6, 17, 28, 12);
    g.fillStyle = light;
    g.fillRect(6, 17, 28, 3);
    g.fillStyle = dark;
    g.fillRect(6, 26, 28, 3);

    // Slanted pitched roof hall
    g.fillStyle = dark;
    g.fillRect(12, 10, 16, 7);
    g.fillStyle = main;
    g.fillRect(12, 10, 16, 4);
    g.fillStyle = light;
    g.fillRect(13, 10, 14, 2);

    // Right flank guard tower
    g.fillStyle = main;
    g.fillRect(30, 11, 5, 16);
    g.fillStyle = light;
    g.fillRect(30, 11, 5, 2);
    g.fillStyle = ol;
    g.fillRect(31, 14, 3, 2);

    // Wide armored garage gate (where armies march out!)
    g.fillStyle = ol;
    g.fillRect(13, 23, 14, 12);
    g.fillStyle = '#262b44';
    g.fillRect(15, 25, 10, 10);
    // Gate horizontal shutter bars
    g.fillStyle = '#8b9bb4';
    g.fillRect(15, 26, 10, 2);
    g.fillRect(15, 30, 10, 2);
    // Caution chevron dots
    g.fillStyle = '#feae34';
    g.fillRect(11, 31, 2, 3);
    g.fillRect(27, 31, 2, 3);

    // Twin armored windows
    g.fillStyle = ol;
    g.fillRect(8, 20, 4, 4);
    g.fillRect(28, 20, 4, 4);
    g.fillStyle = '#75e3ff';
    g.fillRect(9, 21, 2, 2);
    g.fillRect(29, 21, 2, 2);

    // Star/shield emblem over barracks entrance
    g.fillStyle = '#feae34';
    g.fillRect(18, 19, 4, 4);
    g.fillStyle = '#ffffff';
    g.fillRect(19, 20, 2, 2);

    // Flagpole & crisp pennant banner
    g.fillStyle = ol;
    g.fillRect(17, 3, 2, 7);
    g.fillStyle = light;
    g.fillRect(19, 3, 8, 4);
    g.fillStyle = ol;
    g.fillRect(19, 2, 9, 1);
    g.fillRect(19, 7, 9, 1);
    g.fillRect(27, 3, 1, 4);

    return c;
  };

  for (const fid of fids) {
    const bRow = FACTIONS[fid].spriteBuildingRow;
    const uRow = FACTIONS[fid].spriteUnitRow;

    buildings[fid] = {} as Record<BuildingType, HTMLCanvasElement>;
    for (const bt of bTypes) {
      buildings[fid][bt] = cropKeyedSprite(img, BUILDING_COL[bt], bRow, 1);
    }
    buildings[fid].barracks = createBarracksSprite(fid);

    flags[fid] = [
      cropKeyedSprite(img, 16, bRow, 1),
      cropKeyedSprite(img, 17, bRow, 1),
    ];

    units[fid] = {} as Record<MapUnitKind, HTMLCanvasElement>;
    for (const ut of uTypes) {
      units[fid][ut] = cropKeyedSprite(img, UNIT_COL[ut], uRow, 1);
    }
  }

  // Exact bottom-row UI icons
  const ammoIcon = cropBottomIcon(img, 476, 507);
  const fuelIcon = cropBottomIcon(img, 517, 549);
  const flagIcon = cropBottomIcon(img, 603, 636);
  const heartIcon = cropBottomIcon(img, 644, 681);

  return {
    ready: true,
    grass: [
      cropOpaqueTile(img, 0, 0, 3),
      cropOpaqueTile(img, 1, 0, 3),
      cropOpaqueTile(img, 2, 0, 3),
    ],
    water: cropOpaqueTile(img, 1, 2, 3),
    waterRipple: cropOpaqueTile(img, 1, 2, 3),
    shoreNW: cropOpaqueTile(img, 0, 1, 2),
    shoreN: cropOpaqueTile(img, 1, 1, 2),
    shoreNE: cropOpaqueTile(img, 2, 1, 2),
    shoreW: cropOpaqueTile(img, 0, 2, 2),
    shoreE: cropOpaqueTile(img, 2, 2, 2),
    shoreSW: cropOpaqueTile(img, 0, 3, 2),
    shoreS: cropOpaqueTile(img, 1, 3, 2),
    shoreSE: cropOpaqueTile(img, 2, 3, 2),
    roadCross: cropOpaqueTile(img, 0, 6, 2),
    roadH: cropOpaqueTile(img, 2, 6, 2),
    roadV: cropOpaqueTile(img, 0, 8, 2),
    bridgeV: (() => {
      const road = cropOpaqueTile(img, 2, 6, 2);
      const out = document.createElement('canvas');
      out.width = road.width;
      out.height = road.height;
      const octx = out.getContext('2d')!;
      octx.imageSmoothingEnabled = false;
      // Draw crisp water beneath bridge deck
      const wTile = cropOpaqueTile(img, 1, 2, 3);
      octx.drawImage(wTile, 0, 0, out.width, out.height);
      // Draw horizontal asphalt bridge deck across middle with guard rails
      const deckY = Math.round(out.height * 0.14);
      const deckH = Math.round(out.height * 0.72);
      octx.drawImage(road, 0, 0, road.width, road.height, 0, deckY, out.width, deckH);
      // Steel bridge rail highlight & support shadow
      octx.fillStyle = '#3f2631';
      octx.fillRect(0, deckY - 2, out.width, 3);
      octx.fillRect(0, deckY + deckH - 1, out.width, 3);
      octx.fillStyle = '#c0cbdc';
      octx.fillRect(0, deckY, out.width, 2);
      octx.fillRect(0, deckY + deckH - 3, out.width, 2);
      return out;
    })(),
    mountain: cropKeyedSprite(img, 5, 0, 1),
    bunkerX: cropKeyedSprite(img, 5, 1, 1),
    tree1: cropKeyedSprite(img, 4, 5, 1),
    tree2: cropKeyedSprite(img, 4, 6, 1),
    bracket: cropKeyedSprite(img, 7, 3, 1),
    hazard: cropKeyedSprite(img, 7, 4, 1),
    buildings,
    flags,
    units,
    iconDataUrls: {
      city: buildings[1].city.toDataURL(),
      factory: buildings[1].factory.toDataURL(),
      barracks: buildings[1].barracks.toDataURL(),
      defense: buildings[1].defense.toDataURL(),
      port: buildings[1].port.toDataURL(),
      silo: buildings[1].silo.toDataURL(),
      flag: flagIcon.toDataURL(),
      heart: heartIcon.toDataURL(),
      fuel: fuelIcon.toDataURL(),
      ammo: ammoIcon.toDataURL(),
      sword: units[1].tank.toDataURL(),
      jet: units[1].jet.toDataURL(),
      warship: units[1].warship.toDataURL(),
    },
  };
}
