import { BuildingType, DefenseType, FactionId, FACTIONS, MapUnitKind } from './types';

declare const __SPRITE_SHEET_DATA_URL__: string | undefined;

export const SPRITE_SHEET_URL =
  typeof __SPRITE_SHEET_DATA_URL__ !== 'undefined' && __SPRITE_SHEET_DATA_URL__
    ? __SPRITE_SHEET_DATA_URL__
    : '/assets/aistudio/image_a6a07e34.png';

// Exact verified row bounds from the 765x467 sprite sheet (18 cols x 10 main rows)
const ROW_YS = [0, 42, 85, 127, 170, 212, 254, 297, 339, 382];
const ROW_HS = [42, 43, 42, 43, 42, 42, 43, 42, 43, 42];

// Unit column mapping inside rows 5..9
const UNIT_COL: Record<MapUnitKind, number> = {
  truck: 5,
  cargoTruck: 6,
  apc: 7,
  tank: 8,
  artillery: 9,
  jet: 10,
  helicopter: 11,
  flakVehicle: 12,
  transport: 13,
  warship: 14,
  trade: 15,
  soldier: 16,
  bazooka: 17,
};

// Building column mapping inside rows 0..4 (port is composited from sheet dock/crane/boat assets)
const BUILDING_COL: Partial<Record<BuildingType, number>> = {
  city: 8,
  hq: 9,
  barracks: 10,
  factory: 11,
  defense: 13,
  silo: 14,
  airport: 15,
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
  bridgeH: HTMLCanvasElement;
  mountain: HTMLCanvasElement;
  jeep: HTMLCanvasElement;
  cranePipe: HTMLCanvasElement;
  tree1: HTMLCanvasElement;
  tree2: HTMLCanvasElement;
  bunkerX: HTMLCanvasElement;
  wallBlock: HTMLCanvasElement;
  bracket: HTMLCanvasElement;
  hazard: HTMLCanvasElement;
  buildings: Record<FactionId, Record<BuildingType, HTMLCanvasElement>>;
  defenses: Record<FactionId, Record<DefenseType, HTMLCanvasElement>>;
  flags: Record<FactionId, [HTMLCanvasElement, HTMLCanvasElement]>;
  units: Record<FactionId, Record<MapUnitKind, HTMLCanvasElement>>;
  iconDataUrls: {
    city: string;
    factory: string;
    barracks: string;
    airport: string;
    defense: string;
    flak: string;
    sam: string;
    artilleryDef: string;
    radar: string;
    port: string;
    silo: string;
    wall: string;
    flag: string;
    heart: string;
    fuel: string;
    ammo: string;
    lock: string;
    cursor: string;
    sword: string;
    jet: string;
    helicopter: string;
    warship: string;
    trade: string;
    transport: string;
  };
}

function getColBounds(col: number): { sx: number; sw: number } {
  const x0 = Math.max(0, Math.round(-3.5 + col * 42.5));
  const x1 = Math.min(765, Math.round(-3.5 + (col + 1) * 42.5));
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
 * Checks whether an RGB pixel matches the sprite sheet's chroma background (#3399da),
 * grid separator line (#2774a6), or slight bilinear fringe between them.
 */
function isSheetBackdrop(r: number, g: number, b: number, a = 255): boolean {
  if (a < 20) return true;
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
  // Soft cyan/blue blend along sheet seams (never hits interior navy/blue faction fill)
  if (r >= 26 && r <= 96 && g >= 95 && g <= 182 && b >= 145 && b <= 238 && b - r >= 65) {
    return true;
  }
  return false;
}

/**
 * Extracts a sprite cell and removes its exterior background via border flood-fill,
 * preserving every interior pixel including blue faction armor/glass!
 */
interface SheetBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Extracts a rectangular region from the pre-read master RGBA buffer and removes its exterior
 * background via border flood-fill, preserving interior blue faction armor & glass pixels!
 */
function cropKeyedRect(
  buf: SheetBuffer,
  sx: number,
  sy: number,
  cw: number,
  ch: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(cw, ch);
  const dst = imgData.data;
  const src = buf.data;
  const sw = buf.width;

  for (let y = 0; y < ch; y++) {
    const srcRow = (sy + y) * sw + sx;
    const dstRow = y * cw;
    const startSrc = srcRow * 4;
    dst.set(src.subarray(startSrc, startSrc + cw * 4), dstRow * 4);
  }

  const visited = new Uint8Array(cw * ch);
  const queue = new Int32Array(cw * ch);
  let head = 0;
  let tail = 0;

  const tryPush = (x: number, y: number) => {
    if (x < 0 || x >= cw || y < 0 || y >= ch) return;
    const idx = y * cw + x;
    if (visited[idx]) return;
    const p = idx * 4;
    if (isSheetBackdrop(dst[p], dst[p + 1], dst[p + 2], dst[p + 3])) {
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
    dst[idx * 4 + 3] = 0;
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

function cropKeyedSprite(
  buf: SheetBuffer,
  col: number,
  row: number,
  padTrim = 0
): HTMLCanvasElement {
  const { sx, sw } = getColBounds(col);
  const sy = ROW_YS[row];
  const sh = ROW_HS[row];
  const cw = Math.max(8, sw - padTrim * 2);
  const ch = Math.max(8, sh - padTrim * 2);
  return cropKeyedRect(buf, sx + padTrim, sy + padTrim, cw, ch);
}

function cropBottomIcon(buf: SheetBuffer, x0: number, x1: number, y0 = 430, y1 = 466): HTMLCanvasElement {
  return cropKeyedRect(buf, x0, y0, x1 - x0, y1 - y0);
}

function getFactionPalette(fid: FactionId) {
  if (fid === 1) return { main: '#009adc', light: '#5fd4ff', dark: '#0b5d93' };
  if (fid === 2) return { main: '#63c74d', light: '#a7f382', dark: '#2e7d32' };
  if (fid === 3) return { main: '#e43b44', light: '#ff8a80', dark: '#8f242c' };
  if (fid === 4) return { main: '#f77622', light: '#feae34', dark: '#a64514' };
  return { main: '#8b9bb4', light: '#c0cbdc', dark: '#5a6988' };
}

/**
 * Composites a crisp, palette-matched seaport/harbor dock sprite from the sprite sheet's
 * own water tile, industrial mooring crane (col 7, row 0), and moored boat (col 13),
 * outlined in #3f2631 so it looks 100% native alongside the buildings.
 */
function createPortSprite(
  fid: FactionId,
  waterTile: HTMLCanvasElement,
  craneSprite: HTMLCanvasElement,
  boatSprite: HTMLCanvasElement
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 40;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const ol = '#3f2631';
  const pal = getFactionPalette(fid);

  // Lower harbor water basin from the actual sprite sheet water tile
  g.fillStyle = ol;
  g.fillRect(1, 18, 38, 20);
  g.drawImage(waterTile, 0, 0, waterTile.width, waterTile.height, 2, 19, 36, 18);

  // Subtle harbor foam lines near pier edge
  g.fillStyle = '#d6f4ff';
  g.fillRect(16, 20, 14, 2);
  g.fillRect(3, 30, 10, 1);

  // Concrete quay / pier wall foundation
  g.fillStyle = ol;
  g.fillRect(1, 11, 19, 24);
  g.fillRect(1, 11, 36, 10);
  g.fillStyle = '#8b9bb4';
  g.fillRect(2, 12, 34, 7);
  g.fillStyle = '#c0cbdc';
  g.fillRect(2, 12, 34, 2);
  // Vertical wooden/stone pier deck side
  g.fillStyle = '#5a6988';
  g.fillRect(2, 19, 17, 14);
  g.fillStyle = '#8b9bb4';
  g.fillRect(2, 19, 17, 2);
  // Bollards along quay edge
  g.fillStyle = ol;
  g.fillRect(21, 10, 3, 4);
  g.fillRect(29, 10, 3, 4);
  g.fillStyle = '#feae34';
  g.fillRect(22, 11, 1, 2);
  g.fillRect(30, 11, 1, 2);

  // Wooden pier finger extending right to berth the boat
  g.fillStyle = ol;
  g.fillRect(17, 22, 16, 5);
  g.fillStyle = '#a06a42';
  g.fillRect(18, 23, 14, 3);
  g.fillStyle = '#c88d5c';
  g.fillRect(19, 23, 3, 2);
  g.fillRect(24, 23, 3, 2);
  g.fillRect(29, 23, 2, 2);

  // Faction-colored harbor warehouse/office on left quay
  g.fillStyle = ol;
  g.fillRect(3, 3, 16, 14);
  g.fillStyle = pal.main;
  g.fillRect(4, 4, 14, 12);
  g.fillStyle = pal.light;
  g.fillRect(4, 4, 14, 3);
  g.fillStyle = pal.dark;
  g.fillRect(4, 13, 14, 3);
  // Warehouse cargo door & tiny lit window
  g.fillStyle = ol;
  g.fillRect(6, 9, 6, 7);
  g.fillStyle = '#262b44';
  g.fillRect(7, 10, 4, 6);
  g.fillStyle = '#75e3ff';
  g.fillRect(13, 8, 3, 3);
  // Small orange shipping container stacked by quay
  g.fillStyle = ol;
  g.fillRect(4, 21, 11, 7);
  g.fillStyle = fid === 4 ? '#38bdf8' : '#feae34';
  g.fillRect(5, 22, 9, 5);
  g.fillStyle = '#ffffff';
  g.fillRect(5, 22, 9, 1);

  // Sheet industrial crane/pipe asset mounted on the pier!
  g.drawImage(craneSprite, 17, 0, 17, 17);

  // Moored faction boat extracted directly from the sprite sheet!
  g.drawImage(boatSprite, 16, 19, 23, 20);

  return c;
}

/**
 * Mounts a ground defense vehicle sprite onto a crisp #3f2631-outlined concrete bunker pad
 * so flak and artillery defenses match the building visual footprint on the map.
 */
function createDefensePadSprite(
  fid: FactionId,
  vehicleSprite: HTMLCanvasElement,
  accentHex: string
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 40;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const ol = '#3f2631';
  const pal = getFactionPalette(fid);

  // Octagonal concrete fortification base
  g.fillStyle = ol;
  g.fillRect(5, 21, 30, 16);
  g.fillRect(3, 23, 34, 12);
  g.fillStyle = '#5a6988';
  g.fillRect(6, 22, 28, 13);
  g.fillStyle = '#8b9bb4';
  g.fillRect(6, 22, 28, 4);
  g.fillStyle = pal.main;
  g.fillRect(6, 32, 28, 2);

  // Corner warning studs
  g.fillStyle = accentHex;
  g.fillRect(7, 23, 3, 2);
  g.fillRect(30, 23, 3, 2);

  // Real vehicle/gun sprite from the sheet perched on top
  g.drawImage(vehicleSprite, 4, 2, 32, 32);
  return c;
}

/**
 * Builds a crisp #3f2631-outlined twin-missile SAM battery on the same concrete pad
 * so SAM is unmistakably a missile launcher while flak uses the sheet's twin-barrel AA turret (col 13).
 */
function createSamLauncherSprite(fid: FactionId): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 40;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const ol = '#3f2631';
  const pal = getFactionPalette(fid);

  // Octagonal concrete fortification base
  g.fillStyle = ol;
  g.fillRect(5, 23, 30, 14);
  g.fillRect(3, 25, 34, 10);
  g.fillStyle = '#5a6988';
  g.fillRect(6, 24, 28, 11);
  g.fillStyle = '#8b9bb4';
  g.fillRect(6, 24, 28, 3);
  g.fillStyle = pal.main;
  g.fillRect(6, 32, 28, 2);
  // Corner cyan warning studs
  g.fillStyle = '#38bdf8';
  g.fillRect(7, 25, 3, 2);
  g.fillRect(30, 25, 3, 2);

  // Rotating turret pedestal & steel support strut
  g.fillStyle = ol;
  g.fillRect(11, 17, 16, 10);
  g.fillStyle = pal.dark;
  g.fillRect(12, 22, 14, 4);
  g.fillStyle = pal.main;
  g.fillRect(12, 18, 14, 4);
  g.fillStyle = pal.light;
  g.fillRect(13, 18, 10, 2);
  // Steel cradle arm
  g.fillStyle = ol;
  g.fillRect(15, 13, 6, 6);
  g.fillStyle = '#8b9bb4';
  g.fillRect(16, 14, 4, 4);

  // Helper to draw a stepped pixel-crisp angled missile pointing up-right
  const drawMissile = (bx: number, by: number) => {
    const steps = 11;
    // Outline pass
    g.fillStyle = ol;
    for (let i = 0; i <= steps; i++) {
      const mx = bx + i;
      const my = by - i;
      g.fillRect(mx - 1, my - 2, 5, 5);
    }
    // Exhaust fin base
    g.fillStyle = '#475569';
    g.fillRect(bx, by - 1, 3, 3);
    // White/slate body
    for (let i = 1; i <= steps - 2; i++) {
      const mx = bx + i;
      const my = by - i;
      g.fillStyle = '#e2e8f0';
      g.fillRect(mx, my - 1, 3, 2);
      g.fillStyle = '#94a3b8';
      g.fillRect(mx, my + 1, 3, 1);
    }
    // Faction stripe band
    g.fillStyle = pal.main;
    g.fillRect(bx + 4, by - 5, 3, 3);
    // Bright cyan warhead tip
    g.fillStyle = '#0ea5e9';
    g.fillRect(bx + steps - 2, by - (steps - 2) - 1, 3, 3);
    g.fillStyle = '#7dd3fc';
    g.fillRect(bx + steps - 1, by - (steps - 2) - 1, 2, 2);
    g.fillStyle = '#e0f2fe';
    g.fillRect(bx + steps, by - (steps - 2) - 1, 1, 1);
  };

  // Twin angled SAM missiles (rear higher, front lower)
  drawMissile(13, 15);
  drawMissile(19, 19);

  return c;
}

/**
 * Cleanly trims empty transparent margins around a sprite and centers it on a square canvas
 * for crisp UI button thumbnails.
 */
function toCenteredIconUrl(src: HTMLCanvasElement, size = 40): string {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const pad = 2;
  const scale = Math.min((size - pad * 2) / src.width, (size - pad * 2) / src.height);
  const dw = Math.round(src.width * scale);
  const dh = Math.round(src.height * scale);
  g.drawImage(src, Math.round((size - dw) / 2), Math.round((size - dh) / 2), dw, dh);
  return c.toDataURL();
}

let cachedAtlasPromise: Promise<SpriteAtlas> | null = null;

function yieldMacroTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function loadSpriteAtlas(
  onProgress?: (pct: number, statusText: string) => void
): Promise<SpriteAtlas> {
  if (cachedAtlasPromise) {
    const ready = await cachedAtlasPromise;
    onProgress?.(100, 'آماده نبرد!');
    return ready;
  }

  cachedAtlasPromise = (async () => {
    onProgress?.(12, 'در حال دریافت بافت‌ها و نقشه...');
    const img = new Image();
    if (!SPRITE_SHEET_URL.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = (e) => reject(e);
      img.src = SPRITE_SHEET_URL;
    });

    onProgress?.(32, 'استخراج لایه‌های پیکسل‌آرت...');
    await yieldMacroTask();

    // Read the entire sprite sheet into CPU memory ONCE (eliminates ~120 GPU readbacks!)
    const master = document.createElement('canvas');
    master.width = img.width;
    master.height = img.height;
    const mctx = master.getContext('2d', { willReadFrequently: true })!;
    mctx.imageSmoothingEnabled = false;
    mctx.drawImage(img, 0, 0);
    const buf: SheetBuffer = {
      width: img.width,
      height: img.height,
      data: mctx.getImageData(0, 0, img.width, img.height).data,
    };

    const buildings = {} as Record<FactionId, Record<BuildingType, HTMLCanvasElement>>;
    const defenses = {} as Record<FactionId, Record<DefenseType, HTMLCanvasElement>>;
    const flags = {} as Record<FactionId, [HTMLCanvasElement, HTMLCanvasElement]>;
    const units = {} as Record<FactionId, Record<MapUnitKind, HTMLCanvasElement>>;

    const waterTile = cropOpaqueTile(img, 1, 2, 3);
    const cranePipe = cropKeyedSprite(buf, 7, 0, 0);
    const bunkerX = cropKeyedSprite(buf, 5, 1, 0);
    const wallBlock = cropKeyedSprite(buf, 7, 1, 0);
    const jeep = cropKeyedSprite(buf, 6, 0, 0);

    const fids: FactionId[] = [0, 1, 2, 3, 4];
    const bDirectTypes: BuildingType[] = ['hq', 'city', 'barracks', 'factory', 'defense', 'silo', 'airport'];
    const uTypes: MapUnitKind[] = [
      'truck',
      'cargoTruck',
      'apc',
      'tank',
      'artillery',
      'jet',
      'helicopter',
      'flakVehicle',
      'transport',
      'warship',
      'trade',
      'soldier',
      'bazooka',
    ];

    for (let fi = 0; fi < fids.length; fi++) {
      const fid = fids[fi];
      const bRow = FACTIONS[fid].spriteBuildingRow;
      const uRow = FACTIONS[fid].spriteUnitRow;

      units[fid] = {} as Record<MapUnitKind, HTMLCanvasElement>;
      for (const ut of uTypes) {
        units[fid][ut] = cropKeyedSprite(buf, UNIT_COL[ut], uRow, 0);
      }

      buildings[fid] = {} as Record<BuildingType, HTMLCanvasElement>;
      for (const bt of bDirectTypes) {
        const col = BUILDING_COL[bt]!;
        buildings[fid][bt] = cropKeyedSprite(buf, col, bRow, 0);
      }
      // Authentic seaport / harbor dock sprite composed from sheet water + crane + moored boat
      buildings[fid].port = createPortSprite(fid, waterTile, cranePipe, units[fid].transport);

      // Distinct defense sprites for all 4 defense types (flak uses sheet col 13 twin-barrel AA turret)
      defenses[fid] = {
        radar: cropKeyedSprite(buf, 12, bRow, 0),
        sam: createSamLauncherSprite(fid),
        flak: cropKeyedSprite(buf, 13, bRow, 0),
        artillery: createDefensePadSprite(fid, units[fid].artillery, '#f97316'),
      };

      flags[fid] = [
        cropKeyedSprite(buf, 16, bRow, 0),
        cropKeyedSprite(buf, 17, bRow, 0),
      ];

      onProgress?.(40 + Math.round(((fi + 1) / fids.length) * 42), 'تجهیز ارتش‌ها و پدافندها...');
    }

    onProgress?.(88, 'تنظیم آیکون‌های فرماندهی...');
    // Exact bottom-row UI icons from image_a6a07e34.png (y=430..466)
    const ammoIcon = cropBottomIcon(buf, 472, 497);
    const fuelIcon = cropBottomIcon(buf, 512, 539);
    const lockIcon = cropBottomIcon(buf, 557, 582);
    const flagIcon = cropBottomIcon(buf, 600, 624);
    const heartIcon = cropBottomIcon(buf, 640, 669);
    const cursorIcon = cropBottomIcon(buf, 682, 711);

    const atlas: SpriteAtlas = {
      ready: true,
      grass: [
        cropOpaqueTile(img, 0, 0, 3),
        cropOpaqueTile(img, 1, 0, 3),
        cropOpaqueTile(img, 2, 0, 3),
      ],
      water: waterTile,
      waterRipple: waterTile,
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
        const road = cropOpaqueTile(img, 0, 8, 2);
        const out = document.createElement('canvas');
        out.width = road.width;
        out.height = road.height;
        const octx = out.getContext('2d')!;
        octx.imageSmoothingEnabled = false;
        octx.drawImage(waterTile, 0, 0, out.width, out.height);
        const deckX = Math.round(out.width * 0.14);
        const deckW = Math.round(out.width * 0.72);
        octx.drawImage(road, 0, 0, road.width, road.height, deckX, 0, deckW, out.height);
        // Vertical dark outline + steel guardrails along LEFT & RIGHT edges
        octx.fillStyle = '#3f2631';
        octx.fillRect(deckX - 2, 0, 3, out.height);
        octx.fillRect(deckX + deckW - 1, 0, 3, out.height);
        octx.fillStyle = '#c0cbdc';
        octx.fillRect(deckX, 0, 2, out.height);
        octx.fillRect(deckX + deckW - 3, 0, 2, out.height);
        return out;
      })(),
      bridgeH: (() => {
        const road = cropOpaqueTile(img, 2, 6, 2);
        const out = document.createElement('canvas');
        out.width = road.width;
        out.height = road.height;
        const octx = out.getContext('2d')!;
        octx.imageSmoothingEnabled = false;
        octx.drawImage(waterTile, 0, 0, out.width, out.height);
        const deckY = Math.round(out.height * 0.14);
        const deckH = Math.round(out.height * 0.72);
        octx.drawImage(road, 0, 0, road.width, road.height, 0, deckY, out.width, deckH);
        // Horizontal dark outline + steel guardrails along TOP & BOTTOM edges
        octx.fillStyle = '#3f2631';
        octx.fillRect(0, deckY - 2, out.width, 3);
        octx.fillRect(0, deckY + deckH - 1, out.width, 3);
        octx.fillStyle = '#c0cbdc';
        octx.fillRect(0, deckY, out.width, 2);
        octx.fillRect(0, deckY + deckH - 3, out.width, 2);
        return out;
      })(),
      mountain: cropKeyedSprite(buf, 5, 0, 0),
      jeep,
      cranePipe,
      bunkerX,
      wallBlock,
      tree1: cropKeyedSprite(buf, 4, 5, 0),
      tree2: cropKeyedSprite(buf, 4, 6, 0),
      bracket: cropKeyedSprite(buf, 7, 2, 0),
      hazard: cropKeyedSprite(buf, 7, 3, 0),
      buildings,
      defenses,
      flags,
      units,
    iconDataUrls: {
      city: toCenteredIconUrl(buildings[1].city),
      factory: toCenteredIconUrl(buildings[1].factory),
      barracks: toCenteredIconUrl(buildings[1].barracks),
      airport: toCenteredIconUrl(buildings[1].airport),
      defense: toCenteredIconUrl(defenses[1].flak),
      flak: toCenteredIconUrl(defenses[1].flak),
      sam: toCenteredIconUrl(defenses[1].sam),
      artilleryDef: toCenteredIconUrl(defenses[1].artillery),
      radar: toCenteredIconUrl(defenses[1].radar),
      port: toCenteredIconUrl(buildings[1].port),
      silo: toCenteredIconUrl(buildings[1].silo),
      wall: toCenteredIconUrl(bunkerX),
      flag: toCenteredIconUrl(flagIcon),
      heart: toCenteredIconUrl(heartIcon),
      fuel: toCenteredIconUrl(fuelIcon),
      ammo: toCenteredIconUrl(ammoIcon),
      lock: toCenteredIconUrl(lockIcon),
      cursor: toCenteredIconUrl(cursorIcon),
      sword: toCenteredIconUrl(units[1].tank),
      jet: toCenteredIconUrl(units[1].jet),
      helicopter: toCenteredIconUrl(units[1].helicopter),
      warship: toCenteredIconUrl(units[1].warship),
      trade: toCenteredIconUrl(units[1].trade),
      transport: toCenteredIconUrl(units[1].transport),
      },
    };
    onProgress?.(100, 'آماده نبرد!');
    return atlas;
  })().catch((err) => {
    cachedAtlasPromise = null;
    throw err;
  });

  return cachedAtlasPromise;
}
