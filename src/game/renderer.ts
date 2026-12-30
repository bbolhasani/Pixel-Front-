import { GameEngine } from './engine';
import { inBounds, tileIndex } from './mapGen';
import {
  canBuildOnTile,
  canBuildWallOnTile,
  computeCaptureCost,
  findBestAirLaunchTile,
  findBestLandLaunchTile,
  findLaunchCoastTile,
} from './rules';
import { SpriteAtlas } from './sprites';
import {
  AIRCRAFT_TYPES,
  BOMBS,
  BuildingType,
  DEFENSES,
  DEPLOY_MODES,
  FACTIONS,
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYABLE_FACTIONS,
  WALL_MAX_HP,
} from './types';

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private engine: GameEngine;
  private atlas: SpriteAtlas | null = null;

  public tileSize = 18;
  private zoomFloat = 18;
  public camX = 0; // world offset in CSS pixels
  public camY = 0;
  public viewW = 1280;
  public viewH = 720;
  private dpr = 1;
  private animTime = 0;
  private minimapBuf: HTMLCanvasElement | null = null;
  private minimapAccum = 1.0;
  private waterDepth: Uint8Array = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
  private cachedTilesRef: unknown = null;
  private cachedLandCount = -1;
  private rotated90 = false;

  private ensureTerrainCache() {
    const tiles = this.engine.tiles;
    if (
      tiles.length !== MAP_WIDTH * MAP_HEIGHT ||
      (this.cachedTilesRef === tiles && this.cachedLandCount === this.engine.totalLandTiles)
    ) {
      return;
    }
    this.cachedTilesRef = tiles;
    this.cachedLandCount = this.engine.totalLandTiles;

    // Fast BFS computing water depth (distance in tiles from nearest land) for rich bathymetry!
    const total = MAP_WIDTH * MAP_HEIGHT;
    const dist = this.waterDepth;
    dist.fill(255);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < total; i++) {
      if (tiles[i].terrain !== 'water') {
        dist[i] = 0;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const cur = queue[head++];
      const d = dist[cur];
      if (d >= 5) continue;
      const cx = cur % MAP_WIDTH;
      const cy = (cur - cx) / MAP_WIDTH;
      if (cx > 0 && dist[cur - 1] > d + 1) { dist[cur - 1] = d + 1; queue[tail++] = cur - 1; }
      if (cx < MAP_WIDTH - 1 && dist[cur + 1] > d + 1) { dist[cur + 1] = d + 1; queue[tail++] = cur + 1; }
      if (cy > 0 && dist[cur - MAP_WIDTH] > d + 1) { dist[cur - MAP_WIDTH] = d + 1; queue[tail++] = cur - MAP_WIDTH; }
      if (cy < MAP_HEIGHT - 1 && dist[cur + MAP_WIDTH] > d + 1) { dist[cur + MAP_WIDTH] = d + 1; queue[tail++] = cur + MAP_WIDTH; }
    }
  }

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.engine = engine;
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    this.fitMapToView();
  }

  public setAtlas(atlas: SpriteAtlas) {
    this.atlas = atlas;
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null) {
    this.minimapCanvas = canvas;
  }

  public setRotated90(rotated: boolean) {
    this.rotated90 = rotated;
  }

  public resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.viewW = width;
    this.viewH = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.clampCamera();
  }

  private getMinTileSize(): number {
    const isPortraitMobile = this.viewW < 768 && this.viewH > this.viewW;
    if (isPortraitMobile) {
      return Math.max(4, Math.floor(Math.min(this.viewW / MAP_WIDTH, this.viewH / MAP_HEIGHT)));
    }
    return Math.max(10, Math.ceil(Math.max(this.viewW / MAP_WIDTH, this.viewH / MAP_HEIGHT)));
  }

  public fitMapToView() {
    const isPortraitMobile = this.viewW < 768 && this.viewH > this.viewW;
    if (isPortraitMobile && this.engine.phase !== 'title') {
      // Portrait mobile overview fits the entire 96-tile map width cleanly on screen
      const fitScale = Math.max(4, Math.floor(this.viewW / MAP_WIDTH));
      this.tileSize = fitScale;
      this.zoomFloat = fitScale;
    } else {
      // Full-screen cover scaling on desktop/landscape & title demo backdrop
      const coverScale = Math.max(this.viewW / MAP_WIDTH, this.viewH / MAP_HEIGHT);
      this.tileSize = Math.max(10, Math.ceil(coverScale));
      this.zoomFloat = this.tileSize;
    }
    const worldW = MAP_WIDTH * this.tileSize;
    const worldH = MAP_HEIGHT * this.tileSize;
    this.camX = Math.round((this.viewW - worldW) / 2);
    this.camY = Math.round((this.viewH - worldH) / 2);
    this.clampCamera();
  }

  public focusMatchStart() {
    const isPortraitMobile = this.viewW < 768 && this.viewH > this.viewW;
    if (!isPortraitMobile) {
      this.fitMapToView();
      return;
    }
    // On portrait phones, zoom to comfortable playable tiles and center on player's HQ
    const tacticalTile = Math.max(12, Math.min(18, Math.round(this.viewW / 28)));
    this.tileSize = tacticalTile;
    this.zoomFloat = tacticalTile;
    const hq = this.engine.factions[this.engine.localFactionId];
    if (hq) {
      this.centerOnTile(hq.hqX, hq.hqY);
    } else {
      this.fitMapToView();
    }
  }

  public centerOnTile(tx: number, ty: number) {
    this.camX = Math.round(this.viewW / 2 - (tx + 0.5) * this.tileSize);
    this.camY = Math.round(this.viewH / 2 - (ty + 0.5) * this.tileSize);
    this.clampCamera();
  }

  public zoomBy(factor: number, anchorScreenX: number, anchorScreenY: number) {
    const oldSize = this.tileSize;
    const minTile = this.getMinTileSize();
    this.zoomFloat = Math.max(minTile, Math.min(54, this.zoomFloat * factor));
    const nextSize = Math.max(minTile, Math.min(54, Math.round(this.zoomFloat)));
    if (nextSize === oldSize) return;
    const wx = (anchorScreenX - this.camX) / oldSize;
    const wy = (anchorScreenY - this.camY) / oldSize;
    this.tileSize = nextSize;
    this.camX = anchorScreenX - wx * nextSize;
    this.camY = anchorScreenY - wy * nextSize;
    this.clampCamera();
  }

  public panBy(dxPx: number, dyPx: number) {
    this.camX += dxPx;
    this.camY += dyPx;
    this.clampCamera();
  }

  private clampCamera() {
    const worldW = MAP_WIDTH * this.tileSize;
    const worldH = MAP_HEIGHT * this.tileSize;
    if (worldW <= this.viewW) {
      this.camX = Math.round((this.viewW - worldW) / 2);
    } else {
      this.camX = Math.min(0, Math.max(this.viewW - worldW, this.camX));
    }
    if (worldH <= this.viewH) {
      this.camY = Math.round((this.viewH - worldH) / 2);
    } else {
      this.camY = Math.min(0, Math.max(this.viewH - worldH, this.camY));
    }
  }

  public screenToTile(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    let sx: number;
    let sy: number;
    if (this.rotated90) {
      sx = ((clientY - rect.top) * this.viewW) / Math.max(1, rect.height);
      sy = ((rect.right - clientX) * this.viewH) / Math.max(1, rect.width);
    } else {
      sx = ((clientX - rect.left) * this.viewW) / Math.max(1, rect.width);
      sy = ((clientY - rect.top) * this.viewH) / Math.max(1, rect.height);
    }
    const tx = Math.floor((sx - this.camX) / this.tileSize);
    const ty = Math.floor((sy - this.camY) / this.tileSize);
    if (!inBounds(tx, ty)) return null;
    return { x: tx, y: ty };
  }

  public render(dt: number) {
    this.animTime += dt;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    // Deep ocean backdrop matching sprite sheet water tones
    ctx.fillStyle = '#206896';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Apply decaying trauma*trauma camera shake
    const shakeMag = this.engine.trauma * this.engine.trauma * 12;
    const shakeX = shakeMag > 0.2 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
    const shakeY = shakeMag > 0.2 ? (Math.random() - 0.5) * 2 * shakeMag : 0;

    ctx.save();
    ctx.translate(Math.round(this.camX + shakeX), Math.round(this.camY + shakeY));

    const ts = this.tileSize;
    const tiles = this.engine.tiles;
    const atlas = this.atlas;
    const flagFrame = Math.floor(this.animTime * 3.5) % 2;

    // Frustum culling bounds so huge 96x56 map renders at smooth 60 FPS!
    const startX = Math.max(0, Math.floor(-this.camX / ts) - 1);
    const startY = Math.max(0, Math.floor(-this.camY / ts) - 1);
    const endX = Math.min(MAP_WIDTH - 1, Math.ceil((this.viewW - this.camX) / ts) + 1);
    const endY = Math.min(MAP_HEIGHT - 1, Math.ceil((this.viewH - this.camY) / ts) + 1);

    this.ensureTerrainCache();
    const waterDepth = this.waterDepth;

    // Pass 1: Terrain tiles (bathymetric oceans, beaches, 2.5D cliff edges, biomes, micro-decor, roads, bridges)
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const tIdx = tileIndex(x, y);
        const t = tiles[tIdx];
        const px = x * ts;
        const py = y * ts;

        if (t.terrain === 'water') {
          const depth = waterDepth[tIdx];
          const mapId = this.engine.mapId;
          if (atlas) {
            ctx.drawImage(atlas.water, px, py, ts, ts);
          } else {
            ctx.fillStyle = '#4fbce6';
            ctx.fillRect(px, py, ts, ts);
          }
          // Biome-tuned bathymetry & sea color tiers
          if (mapId === 'arctic') {
            if (depth === 1) ctx.fillStyle = 'rgba(165, 243, 252, 0.34)';
            else if (depth === 2) ctx.fillStyle = 'rgba(15, 76, 129, 0.34)';
            else if (depth === 3) ctx.fillStyle = 'rgba(12, 46, 92, 0.50)';
            else ctx.fillStyle = 'rgba(9, 28, 64, 0.64)';
          } else if (mapId === 'volcanic') {
            if (depth === 1) ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
            else if (depth === 2) ctx.fillStyle = 'rgba(15, 32, 52, 0.42)';
            else if (depth === 3) ctx.fillStyle = 'rgba(12, 20, 38, 0.58)';
            else ctx.fillStyle = 'rgba(10, 14, 28, 0.72)';
          } else if (mapId === 'desert') {
            if (depth === 1) ctx.fillStyle = 'rgba(94, 234, 212, 0.30)';
            else if (depth === 2) ctx.fillStyle = 'rgba(13, 148, 136, 0.24)';
            else if (depth === 3) ctx.fillStyle = 'rgba(15, 82, 114, 0.38)';
            else ctx.fillStyle = 'rgba(8, 42, 74, 0.52)';
          } else {
            if (depth === 1) ctx.fillStyle = 'rgba(130, 240, 255, 0.26)';
            else if (depth === 2) ctx.fillStyle = 'rgba(14, 72, 118, 0.18)';
            else if (depth === 3) ctx.fillStyle = 'rgba(10, 48, 86, 0.36)';
            else ctx.fillStyle = 'rgba(7, 32, 62, 0.52)';
          }
          ctx.fillRect(px, py, ts, ts);

          // Coral reefs / submerged sandbars in shallows (depth === 1)
          const cellHash = (x * 73 + y * 139) % 23;
          if (depth === 1 && ts >= 10) {
            if (cellHash === 2 || cellHash === 9) {
              ctx.fillStyle = mapId === 'arctic' ? 'rgba(224, 242, 254, 0.45)' : 'rgba(253, 230, 138, 0.30)';
              ctx.fillRect(px + Math.round(ts * 0.2), py + Math.round(ts * 0.3), Math.max(2, Math.round(ts * 0.28)), Math.max(2, Math.round(ts * 0.18)));
            } else if ((mapId === 'islands' || mapId === 'volcanic') && cellHash === 5) {
              ctx.fillStyle = mapId === 'volcanic' ? 'rgba(71, 85, 105, 0.72)' : 'rgba(251, 146, 60, 0.45)';
              ctx.fillRect(px + Math.round(ts * 0.46), py + Math.round(ts * 0.5), Math.max(2, Math.round(ts * 0.2)), Math.max(2, Math.round(ts * 0.18)));
            }
          }

          // Arctic drifting sea-ice floes or Volcanic steaming sea vents
          if (mapId === 'arctic' && depth >= 2 && cellHash <= 1 && ts >= 10) {
            const iceDrift = Math.round(Math.sin(this.animTime * 0.7 + x) * 1.5);
            ctx.fillStyle = '#bae6fd';
            ctx.fillRect(px + Math.round(ts * 0.18) + iceDrift, py + Math.round(ts * 0.28), Math.max(3, Math.round(ts * 0.56)), Math.max(3, Math.round(ts * 0.4)));
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(px + Math.round(ts * 0.22) + iceDrift, py + Math.round(ts * 0.28), Math.max(2, Math.round(ts * 0.46)), Math.max(2, Math.round(ts * 0.24)));
          } else if (mapId === 'volcanic' && depth === 2 && cellHash === 4 && ts >= 12) {
            const glow = 0.4 + 0.4 * Math.sin(this.animTime * 3.5 + x + y);
            ctx.fillStyle = `rgba(249, 115, 22, ${glow * 0.55})`;
            ctx.fillRect(px + Math.round(ts * 0.35), py + Math.round(ts * 0.35), Math.max(2, Math.round(ts * 0.26)), Math.max(2, Math.round(ts * 0.24)));
          }

          // Subtle cartographic lat/long atlas grid hairlines over open sea
          if (depth >= 2 && ts >= 10) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
            if (x % 12 === 0) ctx.fillRect(px, py, 1, ts);
            if (y % 12 === 0) ctx.fillRect(px, py, ts, 1);
          }

          // Animated ocean sparkle / wave crests
          const shimmerPhase = (x * 7 + y * 13 + Math.floor(this.animTime * 1.9)) % 11;
          if (shimmerPhase === 0) {
            ctx.fillStyle = depth >= 3 ? 'rgba(180, 226, 255, 0.28)' : 'rgba(255, 255, 255, 0.44)';
            ctx.fillRect(
              px + Math.round(ts * 0.16),
              py + Math.round(ts * 0.46),
              Math.round(ts * 0.48),
              Math.max(1, Math.round(ts * 0.08))
            );
          }

          // Animated shallow foam + sandy beach shoreline + earthy cliff drop-shadow on southern coasts!
          const nLand = y > 0 && tiles[tileIndex(x, y - 1)].terrain !== 'water';
          const sLand = y < MAP_HEIGHT - 1 && tiles[tileIndex(x, y + 1)].terrain !== 'water';
          const wLand = x > 0 && tiles[tileIndex(x - 1, y)].terrain !== 'water';
          const eLand = x < MAP_WIDTH - 1 && tiles[tileIndex(x + 1, y)].terrain !== 'water';
          const lip = Math.max(2, Math.round(ts * 0.16));
          if (nLand || sLand || wLand || eLand) {
            const waveShift = Math.round((0.5 + 0.5 * Math.sin(this.animTime * 2.6 + x * 0.8 + y * 0.6)) * 2.4);
            ctx.fillStyle = mapId === 'arctic' ? 'rgba(224, 242, 254, 0.65)' : 'rgba(226, 250, 255, 0.54)';
            const foam = lip + 1 + waveShift;
            if (nLand) ctx.fillRect(px, py, ts, foam);
            if (sLand) ctx.fillRect(px, py + ts - foam, ts, foam);
            if (wLand) ctx.fillRect(px, py, foam, ts);
            if (eLand) ctx.fillRect(px + ts - foam, py, foam, ts);
            ctx.fillStyle =
              mapId === 'arctic'
                ? '#cbd5e1'
                : mapId === 'volcanic'
                ? '#57534e'
                : '#e0c28a';
            if (nLand) ctx.fillRect(px, py, ts, lip);
            if (sLand) ctx.fillRect(px, py + ts - lip, ts, lip);
            if (wLand) ctx.fillRect(px, py, lip, ts);
            if (eLand) ctx.fillRect(px + ts - lip, py, lip, ts);
            // Crisp 2.5D tabletop cliff face where land overhangs water to the north
            if (nLand) {
              ctx.fillStyle =
                mapId === 'arctic'
                  ? '#64748b'
                  : mapId === 'volcanic'
                  ? '#292524'
                  : '#6f593b';
              ctx.fillRect(px, py, ts, Math.max(2, Math.round(ts * 0.18)));
              ctx.fillStyle = 'rgba(24, 38, 52, 0.38)';
              ctx.fillRect(px, py + Math.max(2, Math.round(ts * 0.18)), ts, 2);
            }
          }
          continue;
        }

        // Land tile base grass
        if (atlas) {
          ctx.drawImage(atlas.grass[t.grassVariant], px, py, ts, ts);
        } else {
          ctx.fillStyle = '#7cb363';
          ctx.fillRect(px, py, ts, ts);
        }

        // Biome & Elevation cartographic wash so every map reads unmistakably!
        if (t.biome === 'arid') {
          ctx.fillStyle = t.owner === 0 ? 'rgba(224, 178, 92, 0.64)' : 'rgba(224, 178, 92, 0.28)';
          ctx.fillRect(px, py, ts, ts);
        } else if (t.biome === 'tundra') {
          ctx.fillStyle = t.owner === 0 ? 'rgba(218, 236, 248, 0.68)' : 'rgba(218, 236, 248, 0.26)';
          ctx.fillRect(px, py, ts, ts);
        } else if (t.biome === 'volcanic') {
          ctx.fillStyle = t.owner === 0 ? 'rgba(54, 48, 56, 0.62)' : 'rgba(54, 48, 56, 0.26)';
          ctx.fillRect(px, py, ts, ts);
        } else if (t.biome === 'highland') {
          ctx.fillStyle = t.owner === 0 ? 'rgba(98, 134, 138, 0.20)' : 'rgba(98, 134, 138, 0.08)';
          ctx.fillRect(px, py, ts, ts);
        } else if (t.biome === 'wetland') {
          ctx.fillStyle = t.owner === 0 ? 'rgba(42, 132, 92, 0.22)' : 'rgba(42, 132, 92, 0.08)';
          ctx.fillRect(px, py, ts, ts);
        } else if (t.owner === 0) {
          const lat = y / (MAP_HEIGHT - 1);
          if (lat < 0.24) ctx.fillStyle = 'rgba(120, 165, 175, 0.12)';
          else if (lat > 0.76) ctx.fillStyle = 'rgba(186, 152, 76, 0.12)';
          else ctx.fillStyle = 'rgba(130, 122, 68, 0.08)';
          ctx.fillRect(px, py, ts, ts);
        }

        // Subtle sunlit elevation contour shadow where mountain ridge lies NW/N of tile
        if (t.terrain !== 'mountain') {
          const mtnN = y > 0 && tiles[tileIndex(x, y - 1)].terrain === 'mountain';
          const mtnW = x > 0 && tiles[tileIndex(x - 1, y)].terrain === 'mountain';
          if (mtnN) {
            ctx.fillStyle = 'rgba(15, 23, 35, 0.18)';
            ctx.fillRect(px, py, ts, Math.max(2, Math.round(ts * 0.18)));
          }
          if (mtnW) {
            ctx.fillStyle = 'rgba(15, 23, 35, 0.12)';
            ctx.fillRect(px, py, Math.max(2, Math.round(ts * 0.14)), ts);
          }
        }

        // Soft coastal beach / frostbank / basalt rim on coastal land edges
        if (t.owner === 0) {
          const sWater = y < MAP_HEIGHT - 1 && tiles[tileIndex(x, y + 1)].terrain === 'water';
          const nWater = y > 0 && tiles[tileIndex(x, y - 1)].terrain === 'water';
          const wWater = x > 0 && tiles[tileIndex(x - 1, y)].terrain === 'water';
          const eWater = x < MAP_WIDTH - 1 && tiles[tileIndex(x + 1, y)].terrain === 'water';
          if (sWater || nWater || wWater || eWater) {
            const bRim = Math.max(1, Math.round(ts * 0.14));
            ctx.fillStyle =
              t.biome === 'tundra'
                ? 'rgba(241, 245, 249, 0.65)'
                : t.biome === 'volcanic'
                ? 'rgba(41, 37, 36, 0.65)'
                : 'rgba(232, 204, 144, 0.52)';
            if (nWater) ctx.fillRect(px, py, ts, bRim);
            if (sWater) ctx.fillRect(px, py + ts - bRim, ts, bRim);
            if (wWater) ctx.fillRect(px, py, bRim, ts);
            if (eWater) ctx.fillRect(px + ts - bRim, py, bRim, ts);
          }
        }

        // Rich Biome-Aware Map Details (wildflowers, rocks, reeds, cultivated farms, dunes, snowdrifts, ruins, scree, driftwood, cacti)
        if (t.owner === 0 && t.building === null && !t.road && !t.bridge && t.terrain === 'grass' && t.decor > 0 && ts >= 10) {
          if (t.decor === 1) {
            ctx.fillStyle = t.biome === 'arid' ? '#fb923c' : (x + y) % 2 === 0 ? '#fef08a' : '#f9a8d4';
            ctx.fillRect(px + Math.round(ts * 0.25), py + Math.round(ts * 0.32), 2, 2);
            ctx.fillRect(px + Math.round(ts * 0.62), py + Math.round(ts * 0.60), 2, 2);
            if (ts >= 15) {
              ctx.fillStyle = '#bae6fd';
              ctx.fillRect(px + Math.round(ts * 0.45), py + Math.round(ts * 0.22), 2, 2);
            }
          } else if (t.decor === 2) {
            ctx.fillStyle = t.biome === 'arid' ? '#a16207' : '#64748b';
            ctx.fillRect(px + Math.round(ts * 0.28), py + Math.round(ts * 0.56), 3, 2);
            ctx.fillRect(px + Math.round(ts * 0.62), py + Math.round(ts * 0.32), 2, 2);
            ctx.fillStyle = t.biome === 'arid' ? '#eab308' : '#cbd5e1';
            ctx.fillRect(px + Math.round(ts * 0.28), py + Math.round(ts * 0.53), 2, 1);
          } else if (t.decor === 3) {
            // Reeds / tall marsh tufts
            ctx.fillStyle = t.biome === 'wetland' ? '#15803d' : '#4f7d3a';
            ctx.fillRect(px + Math.round(ts * 0.35), py + Math.round(ts * 0.44), 2, 4);
            ctx.fillRect(px + Math.round(ts * 0.52), py + Math.round(ts * 0.38), 2, 5);
            if (t.biome === 'wetland') {
              ctx.fillStyle = '#92400e';
              ctx.fillRect(px + Math.round(ts * 0.52), py + Math.round(ts * 0.34), 2, 2);
            }
          } else if (t.decor === 4) {
            if (t.biome === 'arid') {
              // Wind-sculpted sand dune wave crest
              ctx.fillStyle = 'rgba(254, 243, 199, 0.45)';
              ctx.fillRect(px + 2, py + Math.round(ts * 0.36), ts - 5, Math.max(1, Math.round(ts * 0.14)));
              ctx.fillStyle = 'rgba(146, 64, 14, 0.24)';
              ctx.fillRect(px + 3, py + Math.round(ts * 0.50), ts - 5, Math.max(1, Math.round(ts * 0.12)));
            } else if (t.biome === 'tundra') {
              // Crisp windblown snowdrift crescent
              ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
              ctx.fillRect(px + 2, py + Math.round(ts * 0.35), ts - 4, Math.max(2, Math.round(ts * 0.18)));
              ctx.fillStyle = 'rgba(148, 163, 184, 0.30)';
              ctx.fillRect(px + 3, py + Math.round(ts * 0.54), ts - 5, Math.max(1, Math.round(ts * 0.10)));
            } else if (t.biome === 'volcanic') {
              // Warm geothermal slag crack
              const ember = 0.45 + 0.35 * Math.sin(this.animTime * 3 + x + y);
              ctx.fillStyle = `rgba(249, 115, 22, ${ember * 0.68})`;
              ctx.fillRect(px + Math.round(ts * 0.24), py + Math.round(ts * 0.45), Math.max(3, Math.round(ts * 0.45)), 2);
            } else {
              // Cultivated golden farmland crop rows!
              ctx.fillStyle = 'rgba(180, 146, 62, 0.52)';
              ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
              ctx.fillStyle = (x + y) % 2 === 0 ? 'rgba(250, 204, 21, 0.55)' : 'rgba(101, 163, 13, 0.48)';
              const step = Math.max(3, Math.round(ts * 0.24));
              for (let ry = 3; ry < ts - 3; ry += step) {
                ctx.fillRect(px + 3, py + ry, ts - 6, Math.max(1, Math.round(ts * 0.1)));
              }
            }
          } else if (t.decor === 5) {
            // Ancient weathered stone ruins
            ctx.fillStyle = '#334155';
            ctx.fillRect(px + Math.round(ts * 0.22), py + Math.round(ts * 0.42), Math.max(2, Math.round(ts * 0.2)), Math.max(3, Math.round(ts * 0.36)));
            ctx.fillRect(px + Math.round(ts * 0.56), py + Math.round(ts * 0.52), Math.max(2, Math.round(ts * 0.22)), Math.max(2, Math.round(ts * 0.26)));
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(px + Math.round(ts * 0.22), py + Math.round(ts * 0.42), Math.max(2, Math.round(ts * 0.2)), 2);
            ctx.fillRect(px + Math.round(ts * 0.56), py + Math.round(ts * 0.52), Math.max(2, Math.round(ts * 0.22)), 1);
          } else if (t.decor === 6) {
            // Foothill rocky scree boulders
            ctx.fillStyle = t.biome === 'volcanic' ? '#1c1917' : '#475569';
            ctx.fillRect(px + Math.round(ts * 0.20), py + Math.round(ts * 0.48), Math.max(3, Math.round(ts * 0.26)), Math.max(2, Math.round(ts * 0.22)));
            ctx.fillRect(px + Math.round(ts * 0.54), py + Math.round(ts * 0.28), Math.max(2, Math.round(ts * 0.22)), Math.max(2, Math.round(ts * 0.2)));
            ctx.fillStyle = t.biome === 'volcanic' ? '#57534e' : '#94a3b8';
            ctx.fillRect(px + Math.round(ts * 0.20), py + Math.round(ts * 0.48), Math.max(2, Math.round(ts * 0.2)), 1);
          } else if (t.decor === 7) {
            // Coastal driftwood & tiny pearl shells
            ctx.fillStyle = '#92400e';
            ctx.fillRect(px + Math.round(ts * 0.22), py + Math.round(ts * 0.55), Math.max(4, Math.round(ts * 0.42)), 2);
            ctx.fillStyle = '#fef3c7';
            ctx.fillRect(px + Math.round(ts * 0.68), py + Math.round(ts * 0.35), 2, 2);
          } else if (t.decor === 8) {
            if (t.biome === 'arid') {
              // Saguaro desert cactus!
              ctx.fillStyle = '#15803d';
              ctx.fillRect(px + Math.round(ts * 0.45), py + Math.round(ts * 0.26), 2, Math.max(4, Math.round(ts * 0.48)));
              ctx.fillRect(px + Math.round(ts * 0.3), py + Math.round(ts * 0.38), 2, 3);
              ctx.fillRect(px + Math.round(ts * 0.6), py + Math.round(ts * 0.35), 2, 3);
            } else if (t.biome === 'tundra') {
              // Frosted ice crystal / snow shrub
              ctx.fillStyle = '#38bdf8';
              ctx.fillRect(px + Math.round(ts * 0.42), py + Math.round(ts * 0.34), Math.max(2, Math.round(ts * 0.18)), Math.max(3, Math.round(ts * 0.36)));
              ctx.fillStyle = '#e0f2fe';
              ctx.fillRect(px + Math.round(ts * 0.42), py + Math.round(ts * 0.34), 2, 2);
            } else {
              // Young meadow sapling / bush
              ctx.fillStyle = '#365314';
              ctx.fillRect(px + Math.round(ts * 0.44), py + Math.round(ts * 0.54), 2, 3);
              ctx.fillStyle = '#65a30d';
              ctx.fillRect(px + Math.round(ts * 0.36), py + Math.round(ts * 0.38), Math.max(3, Math.round(ts * 0.28)), Math.max(3, Math.round(ts * 0.22)));
            }
          }
        }

        // Oriented roads & multi-arch timber/stone bridges
        if (t.bridge) {
          const bU = y > 0 && (tiles[tileIndex(x, y - 1)].road || tiles[tileIndex(x, y - 1)].bridge);
          const bD = y < MAP_HEIGHT - 1 && (tiles[tileIndex(x, y + 1)].road || tiles[tileIndex(x, y + 1)].bridge);
          const bL = x > 0 && (tiles[tileIndex(x - 1, y)].road || tiles[tileIndex(x - 1, y)].bridge);
          const bR = x < MAP_WIDTH - 1 && (tiles[tileIndex(x + 1, y)].road || tiles[tileIndex(x + 1, y)].bridge);
          const isVertical = (bU || bD) && !(bL && bR);
          if (isVertical) {
            if (atlas) ctx.drawImage(atlas.bridgeV, px, py, ts, ts);
            else {
              ctx.fillStyle = '#92714d';
              ctx.fillRect(px + 2, py, ts - 4, ts);
            }
            // Side pilings & vertical center lane dash
            if (ts >= 12) {
              ctx.fillStyle = '#334155';
              ctx.fillRect(px + 1, py + Math.round(ts * 0.44), 2, Math.round(ts * 0.18));
              ctx.fillRect(px + ts - 3, py + Math.round(ts * 0.44), 2, Math.round(ts * 0.18));
              ctx.fillStyle = '#e2e8f0';
              ctx.fillRect(px + Math.round(ts * 0.48), py + Math.round(ts * 0.22), Math.max(1, Math.round(ts * 0.08)), Math.round(ts * 0.52));
            }
          } else {
            if (atlas) ctx.drawImage(atlas.bridgeH, px, py, ts, ts);
            else {
              ctx.fillStyle = '#475569';
              ctx.fillRect(px, py + Math.round(ts * 0.12), ts, Math.round(ts * 0.76));
            }
            if (ts >= 12) {
              ctx.fillStyle = '#334155';
              ctx.fillRect(px + Math.round(ts * 0.44), py + 1, Math.round(ts * 0.18), 2);
              ctx.fillRect(px + Math.round(ts * 0.44), py + ts - 3, Math.round(ts * 0.18), 2);
              ctx.fillStyle = '#e2e8f0';
              ctx.fillRect(px + Math.round(ts * 0.24), py + Math.round(ts * 0.48), Math.round(ts * 0.52), Math.max(1, Math.round(ts * 0.08)));
            }
          }
        } else if (t.road && atlas) {
          const rL = x > 0 && (tiles[tileIndex(x - 1, y)].road || tiles[tileIndex(x - 1, y)].bridge);
          const rR = x < MAP_WIDTH - 1 && (tiles[tileIndex(x + 1, y)].road || tiles[tileIndex(x + 1, y)].bridge);
          const rU = y > 0 && (tiles[tileIndex(x, y - 1)].road || tiles[tileIndex(x, y - 1)].bridge);
          const rD = y < MAP_HEIGHT - 1 && (tiles[tileIndex(x, y + 1)].road || tiles[tileIndex(x, y + 1)].bridge);
          if ((rL || rR) && (rU || rD)) {
            ctx.drawImage(atlas.roadCross, px, py, ts, ts);
          } else if (rU || rD) {
            ctx.drawImage(atlas.roadV, px, py, ts, ts);
          } else {
            ctx.drawImage(atlas.roadH, px, py, ts, ts);
          }
        }

        // Faction territory tint overlay
        if (t.owner !== 0) {
          ctx.fillStyle = FACTIONS[t.owner].overlayRgba;
          ctx.fillRect(px, py, ts, ts);
          // Subtle diagonal cartographic hatching on Emerald (faction 2) so it stands out unmistakably on green grass!
          if (t.owner === 2 && ts >= 12) {
            ctx.fillStyle = 'rgba(0, 75, 58, 0.24)';
            ctx.fillRect(px, py, ts, 2);
            ctx.fillRect(px, py + Math.floor(ts * 0.5), ts, 1);
          }
        }

        // Scorched blast crater rendered as a full crisp pixel-art square tile
        if (t.craterTimer > 0) {
          const alpha = Math.min(0.76, 0.22 + t.craterTimer * 0.032);
          ctx.fillStyle = `rgba(34, 20, 26, ${alpha})`;
          ctx.fillRect(px, py, ts, ts);
          // Subtle darker inner scorched plate when zoomed in
          if (ts >= 10) {
            ctx.fillStyle = `rgba(58, 36, 40, ${alpha * 0.5})`;
            ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
          }
          // Cooling glowing pixel ember flecks on fresh craters
          if (t.craterTimer > 9 && ts >= 10) {
            const ep = 0.45 + 0.35 * Math.sin(this.animTime * 9 + x * 4 + y * 7);
            const es = Math.max(2, Math.round(ts * 0.12));
            ctx.fillStyle = `rgba(249, 115, 22, ${ep * 0.72})`;
            ctx.fillRect(px + Math.round(ts * 0.25), py + Math.round(ts * 0.32), es, es);
            ctx.fillRect(px + Math.round(ts * 0.62), py + Math.round(ts * 0.62), Math.max(1, es - 1), Math.max(1, es - 1));
          }
        }

        // Burning napalm flames overlay
        if (t.fireTimer > 0) {
          const fl = 0.4 + 0.3 * Math.sin(this.animTime * 14 + x * 3 + y * 5);
          ctx.fillStyle = `rgba(239, 68, 68, ${fl * 0.65})`;
          ctx.fillRect(px, py, ts, ts);
          ctx.fillStyle = '#fde047';
          const fw = Math.max(2, Math.round(ts * 0.25));
          const fh = Math.max(3, Math.round(ts * (0.3 + fl * 0.3)));
          ctx.fillRect(px + Math.round(ts * 0.2), py + ts - fh - 1, fw, fh);
          ctx.fillRect(px + Math.round(ts * 0.56), py + ts - fh, fw, Math.max(2, fh - 2));
        }

        // EMP disabled electric cyan shimmer
        if (t.empTimer > 0) {
          const ep = 0.35 + 0.35 * Math.sin(this.animTime * 10 + x + y);
          ctx.fillStyle = `rgba(56, 189, 248, ${ep * 0.42})`;
          ctx.fillRect(px, py, ts, ts);
          ctx.strokeStyle = `rgba(125, 211, 252, ${ep * 0.8})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
        }

        // Capture/build highlight flash
        if (t.captureFlash > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${t.captureFlash * 0.55})`;
          ctx.fillRect(px, py, ts, ts);
        }
      }
    }

    // Pass 2: Crisp double-rim cartographic faction territory border outlines
    const bw = Math.max(2, Math.round(ts * 0.14));
    const obw = bw + 1;
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const t = tiles[tileIndex(x, y)];
        if (t.owner === 0 || t.terrain === 'water') continue;
        const px = x * ts;
        const py = y * ts;
        const topEdge = y === 0 || tiles[tileIndex(x, y - 1)].owner !== t.owner;
        const botEdge = y === MAP_HEIGHT - 1 || tiles[tileIndex(x, y + 1)].owner !== t.owner;
        const lftEdge = x === 0 || tiles[tileIndex(x - 1, y)].owner !== t.owner;
        const rgtEdge = x === MAP_WIDTH - 1 || tiles[tileIndex(x + 1, y)].owner !== t.owner;

        if (!topEdge && !botEdge && !lftEdge && !rgtEdge) continue;

        // Dark outer rim for crisp contrast against terrain
        ctx.fillStyle = t.owner === 2 ? '#052e22' : '#26161d';
        if (topEdge) ctx.fillRect(px, py, ts, obw);
        if (botEdge) ctx.fillRect(px, py + ts - obw, ts, obw);
        if (lftEdge) ctx.fillRect(px, py, obw, ts);
        if (rgtEdge) ctx.fillRect(px + ts - obw, py, obw, ts);

        // Bright inner faction stripe
        ctx.fillStyle = FACTIONS[t.owner].borderHex;
        if (topEdge) ctx.fillRect(px, py, ts, bw);
        if (botEdge) ctx.fillRect(px, py + ts - bw, ts, bw);
        if (lftEdge) ctx.fillRect(px, py, bw, ts);
        if (rgtEdge) ctx.fillRect(px + ts - bw, py, bw, ts);
      }
    }

    // Pass 3: Terrain props (trees, mountains) & Buildings + waving HQ flags + Stationed Border Garrisons
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const t = tiles[tileIndex(x, y)];
        if (t.terrain === 'water') continue;
        const px = x * ts;
        const py = y * ts;

        if (t.building && atlas) {
          // Grounded tabletop contact shadow beneath structures
          ctx.fillStyle = 'rgba(15, 23, 35, 0.28)';
          ctx.beginPath();
          ctx.ellipse(px + ts * 0.5, py + ts * 0.86, ts * 0.44, ts * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          const sprite =
            t.building === 'defense'
              ? atlas.defenses[t.owner][t.defenseType ?? 'flak']
              : atlas.buildings[t.owner][t.building];
          const pad = Math.round(ts * -0.1);
          ctx.drawImage(sprite, px + pad, py + pad - Math.round(ts * 0.08), ts - pad * 2, ts - pad * 2);

          if (t.building === 'hq') {
            const flag = atlas.flags[t.owner][flagFrame];
            const fw = Math.round(ts * 0.78);
            ctx.drawImage(flag, px + Math.round(ts * 0.36), py - Math.round(ts * 0.56), fw, fw);
            if (this.engine.weather === 'dusk') {
              const bp = 0.5 + 0.5 * Math.sin(this.animTime * 4 + t.owner);
              const rg = ctx.createRadialGradient(px + ts / 2, py + ts / 2, 2, px + ts / 2, py + ts / 2, ts * 2.4);
              rg.addColorStop(0, `rgba(254, 240, 138, ${0.28 + bp * 0.18})`);
              rg.addColorStop(1, 'rgba(254, 240, 138, 0)');
              ctx.fillStyle = rg;
              ctx.fillRect(px - ts * 2, py - ts * 2, ts * 5, ts * 5);
            }
          } else if (
            t.building === 'silo' &&
            t.owner === this.engine.localFactionId &&
            this.engine.factions[this.engine.localFactionId].gold >= this.engine.getMissileCost(this.engine.localFactionId)
          ) {
            const p = 0.5 + 0.5 * Math.sin(this.animTime * 5);
            ctx.strokeStyle = `rgba(254, 174, 52, ${0.4 + p * 0.55})`;
            ctx.lineWidth = 2;
            ctx.strokeRect(px - 1, py - 1, ts + 2, ts + 2);
          } else if (t.building === 'airport' && t.owner !== 0) {
            // Crisp runway strobe beacons at edge of airport strip
            const strobe = 0.45 + 0.55 * Math.sin(this.animTime * 5.2 + x + y);
            ctx.fillStyle = `rgba(56, 189, 248, ${this.engine.weather === 'dusk' ? strobe : strobe * 0.55})`;
            ctx.fillRect(px + Math.round(ts * 0.16), py + Math.round(ts * 0.72), 2, 2);
            ctx.fillRect(px + Math.round(ts * 0.48), py + Math.round(ts * 0.72), 2, 2);
            ctx.fillRect(px + Math.round(ts * 0.78), py + Math.round(ts * 0.72), 2, 2);
          } else if (t.building === 'defense' && t.owner !== 0) {
            const dt = t.defenseType ?? 'flak';
            const dDef = DEFENSES[dt];
            const cx = px + ts / 2;
            const cy = py + ts / 2;
            if (dt === 'radar' && t.empTimer <= 0) {
              // Subtle emerald radar coverage ring + rotating sweep arm
              ctx.save();
              ctx.strokeStyle = 'rgba(99, 199, 77, 0.22)';
              ctx.lineWidth = 1.2;
              ctx.setLineDash([5, 5]);
              ctx.beginPath();
              ctx.arc(cx, cy, ts * dDef.radarRadius, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
              const ang = this.animTime * 2.1 + x * 0.4 + y * 0.3;
              ctx.strokeStyle = 'rgba(134, 239, 172, 0.52)';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(cx + Math.cos(ang) * ts * 2.0, cy + Math.sin(ang) * ts * 2.0);
              ctx.stroke();
              ctx.restore();
            }
          } else if (this.engine.weather === 'dusk' && (t.building === 'city' || t.building === 'factory' || t.building === 'barracks')) {
            ctx.fillStyle = 'rgba(254, 224, 120, 0.75)';
            ctx.fillRect(px + Math.round(ts * 0.26), py + Math.round(ts * 0.42), 2, 2);
            ctx.fillRect(px + Math.round(ts * 0.62), py + Math.round(ts * 0.42), 2, 2);
            ctx.fillRect(px + Math.round(ts * 0.44), py + Math.round(ts * 0.64), 2, 2);
          }
        } else if (t.terrain === 'mountain' && atlas) {
          ctx.fillStyle = 'rgba(15, 23, 35, 0.30)';
          ctx.beginPath();
          ctx.ellipse(px + ts * 0.52, py + ts * 0.84, ts * 0.46, ts * 0.17, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(atlas.mountain, px - 1, py - 2, ts + 2, ts + 2);
          // Biome-specific mountain tint + sunlit crest / snowcap / volcanic crater glow!
          if (t.biome === 'volcanic') {
            ctx.fillStyle = 'rgba(41, 37, 36, 0.45)';
            ctx.fillRect(px + 1, py + 2, ts - 2, ts - 3);
            if ((x + y * 3) % 4 === 0 && ts >= 10) {
              const lava = 0.65 + 0.35 * Math.sin(this.animTime * 4 + x + y);
              ctx.fillStyle = `rgba(249, 115, 22, ${lava})`;
              ctx.fillRect(px + Math.round(ts * 0.40), py + Math.round(ts * 0.08), Math.max(3, Math.round(ts * 0.22)), Math.max(2, Math.round(ts * 0.14)));
              ctx.fillStyle = '#fde047';
              ctx.fillRect(px + Math.round(ts * 0.45), py + Math.round(ts * 0.08), Math.max(2, Math.round(ts * 0.12)), 2);
            }
          } else if (t.biome === 'arid') {
            // Sunlit red-ochre sandstone mesa Mesa tint
            ctx.fillStyle = 'rgba(194, 112, 54, 0.34)';
            ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
          } else if (
            (t.biome === 'tundra' || t.biome === 'highland' || t.elevation > 0.64 || y < MAP_HEIGHT * 0.34 || (x + y * 3) % 5 === 0) &&
            ts >= 10
          ) {
            ctx.fillStyle = t.biome === 'tundra' ? 'rgba(248, 250, 252, 0.94)' : 'rgba(241, 245, 249, 0.88)';
            ctx.beginPath();
            ctx.moveTo(px + ts * 0.5, py);
            ctx.lineTo(px + ts * 0.30, py + ts * 0.30);
            ctx.lineTo(px + ts * 0.70, py + ts * 0.30);
            ctx.closePath();
            ctx.fill();
          }
        } else if (t.terrain === 'forest' && atlas) {
          ctx.fillStyle = 'rgba(15, 28, 22, 0.26)';
          ctx.beginPath();
          ctx.ellipse(px + ts * 0.5, py + ts * 0.82, ts * 0.38, ts * 0.13, 0, 0, Math.PI * 2);
          ctx.fill();
          if (t.biome === 'arid') {
            // Oasis Palm Grove silhouette!
            ctx.fillStyle = '#92400e';
            ctx.fillRect(px + Math.round(ts * 0.45), py + Math.round(ts * 0.40), Math.max(2, Math.round(ts * 0.12)), Math.max(4, Math.round(ts * 0.42)));
            ctx.fillStyle = '#15803d';
            ctx.fillRect(px + Math.round(ts * 0.20), py + Math.round(ts * 0.24), Math.max(5, Math.round(ts * 0.6)), Math.max(3, Math.round(ts * 0.22)));
            ctx.fillStyle = '#4ade80';
            ctx.fillRect(px + Math.round(ts * 0.26), py + Math.round(ts * 0.18), Math.max(4, Math.round(ts * 0.48)), Math.max(2, Math.round(ts * 0.14)));
          } else {
            const tree = (x + y) % 2 === 0 ? atlas.tree1 : atlas.tree2;
            ctx.drawImage(tree, px + 1, py - 1, ts - 2, ts - 2);
            if (ts >= 15 && (x * 5 + y * 3) % 3 === 0) {
              // Secondary overlapping woodland canopy for dense organic forests
              ctx.drawImage(tree, px + Math.round(ts * 0.22), py + Math.round(ts * 0.12), Math.round(ts * 0.68), Math.round(ts * 0.68));
            }
            if (t.biome === 'tundra' && ts >= 10) {
              // Crisp snow cap resting on northern pine boughs
              ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
              ctx.fillRect(px + Math.round(ts * 0.34), py + Math.round(ts * 0.08), Math.max(3, Math.round(ts * 0.32)), Math.max(2, Math.round(ts * 0.18)));
            } else if (t.biome === 'volcanic') {
              ctx.fillStyle = 'rgba(41, 37, 36, 0.42)';
              ctx.fillRect(px + 2, py + 1, ts - 4, ts - 3);
            }
          }
        } else if (t.landmark && !t.building) {
          // Iconic non-blocking cartographic map landmarks!
          if (t.landmark === 'lighthouse') {
            ctx.fillStyle = '#1a1116';
            ctx.fillRect(px + Math.round(ts * 0.34), py + Math.round(ts * 0.20), Math.max(4, Math.round(ts * 0.32)), Math.max(6, Math.round(ts * 0.68)));
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(px + Math.round(ts * 0.38), py + Math.round(ts * 0.24), Math.max(2, Math.round(ts * 0.24)), Math.max(5, Math.round(ts * 0.60)));
            ctx.fillStyle = '#e43b44';
            ctx.fillRect(px + Math.round(ts * 0.38), py + Math.round(ts * 0.44), Math.max(2, Math.round(ts * 0.24)), Math.max(2, Math.round(ts * 0.16)));
            ctx.fillStyle = '#fde047';
            ctx.fillRect(px + Math.round(ts * 0.38), py + Math.round(ts * 0.16), Math.max(2, Math.round(ts * 0.24)), Math.max(2, Math.round(ts * 0.14)));
            // Rotating lighthouse beam sweeping across nearby waters
            const beamAng = this.animTime * 1.4 + x;
            ctx.save();
            ctx.fillStyle = 'rgba(254, 240, 138, 0.16)';
            ctx.beginPath();
            ctx.moveTo(px + ts * 0.5, py + ts * 0.22);
            ctx.arc(px + ts * 0.5, py + ts * 0.22, ts * 2.8, beamAng - 0.24, beamAng + 0.24);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          } else if (t.landmark === 'oilfield') {
            // Desert/Volcanic oil derrick silhouette
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(px + Math.round(ts * 0.32), py + Math.round(ts * 0.66), Math.max(5, Math.round(ts * 0.38)), Math.max(2, Math.round(ts * 0.18)));
            ctx.fillRect(px + Math.round(ts * 0.42), py + Math.round(ts * 0.24), Math.max(2, Math.round(ts * 0.18)), Math.max(4, Math.round(ts * 0.44)));
            ctx.fillStyle = '#feae34';
            ctx.fillRect(px + Math.round(ts * 0.36), py + Math.round(ts * 0.26), Math.max(4, Math.round(ts * 0.32)), 2);
          } else if (t.landmark === 'pass') {
            // Twin stone pass gatehouse pillars
            ctx.fillStyle = '#475569';
            ctx.fillRect(px + Math.round(ts * 0.16), py + Math.round(ts * 0.32), Math.max(2, Math.round(ts * 0.2)), Math.max(4, Math.round(ts * 0.48)));
            ctx.fillRect(px + Math.round(ts * 0.64), py + Math.round(ts * 0.32), Math.max(2, Math.round(ts * 0.2)), Math.max(4, Math.round(ts * 0.48)));
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(px + Math.round(ts * 0.16), py + Math.round(ts * 0.32), Math.max(2, Math.round(ts * 0.2)), 2);
            ctx.fillRect(px + Math.round(ts * 0.64), py + Math.round(ts * 0.32), Math.max(2, Math.round(ts * 0.2)), 2);
          } else if (t.landmark === 'ruin') {
            // Ancient temple columns
            ctx.fillStyle = '#475569';
            ctx.fillRect(px + Math.round(ts * 0.22), py + Math.round(ts * 0.30), Math.max(2, Math.round(ts * 0.18)), Math.max(4, Math.round(ts * 0.50)));
            ctx.fillRect(px + Math.round(ts * 0.58), py + Math.round(ts * 0.34), Math.max(2, Math.round(ts * 0.18)), Math.max(4, Math.round(ts * 0.46)));
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(px + Math.round(ts * 0.20), py + Math.round(ts * 0.26), Math.max(6, Math.round(ts * 0.58)), 2);
          }
        }

        // Fortified border wall block using the real sprite sheet concrete bunker & iron hedgehog!
        if (t.hasWall && t.wallHp > 0 && t.owner !== 0) {
          const sameWall = (nx: number, ny: number) =>
            inBounds(nx, ny) &&
            tiles[tileIndex(nx, ny)].owner === t.owner &&
            tiles[tileIndex(nx, ny)].hasWall &&
            tiles[tileIndex(nx, ny)].wallHp > 0;
          const wN = sameWall(x, y - 1);
          const wS = sameWall(x, y + 1);
          const wW = sameWall(x - 1, y);
          const wE = sameWall(x + 1, y);
          const pad = wW || wE ? 0 : Math.max(1, Math.round(ts * 0.06));
          const left = px + (wW ? 0 : pad);
          const right = px + ts - (wE ? 0 : pad);
          const top = py + (wN ? 0 : Math.max(1, Math.round(ts * 0.08)));
          const bot = py + ts - (wS ? 0 : Math.max(1, Math.round(ts * 0.04)));
          const ww = Math.max(4, right - left);
          const wh = Math.max(4, bot - top);

          // Ground contact shadow
          ctx.fillStyle = 'rgba(15, 23, 35, 0.36)';
          ctx.beginPath();
          ctx.ellipse(px + ts * 0.5, py + ts * 0.88, ts * 0.45, ts * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();

          if (atlas) {
            // Solid concrete grate bunker pad connecting wall lines + iron X anti-tank hedgehog barrier
            ctx.drawImage(atlas.wallBlock, left, top, ww, wh);
            const hx = px + Math.round(ts * 0.06);
            const hy = py + Math.round(ts * 0.04);
            const hs = Math.max(6, Math.round(ts * 0.88));
            ctx.drawImage(atlas.bunkerX, hx, hy, hs, hs);
          } else {
            ctx.fillStyle = '#26161d';
            ctx.fillRect(left, top, ww, wh);
            ctx.fillStyle = '#64748b';
            ctx.fillRect(left + 1, top + 1, Math.max(2, ww - 2), Math.max(2, wh - 2));
          }

          // Subtle faction ownership rim stripe along bottom edge
          const stripeH = Math.max(2, Math.round(ts * 0.14));
          ctx.fillStyle = '#26161d';
          ctx.fillRect(left, bot - stripeH - 1, ww, stripeH + 1);
          ctx.fillStyle = FACTIONS[t.owner].borderHex;
          ctx.fillRect(left, bot - stripeH, ww, stripeH);

          // Visible battle cracks when damaged
          const hpRatio = t.wallHp / WALL_MAX_HP;
          if (hpRatio < 0.72) {
            ctx.fillStyle = '#1f1018';
            ctx.fillRect(px + Math.round(ts * 0.32), py + Math.round(ts * 0.36), 2, Math.max(2, Math.round(ts * 0.25)));
            ctx.fillRect(px + Math.round(ts * 0.44), py + Math.round(ts * 0.52), 2, Math.max(2, Math.round(ts * 0.2)));
          }
          if (hpRatio < 0.4) {
            ctx.fillStyle = '#1f1018';
            ctx.fillRect(px + Math.round(ts * 0.62), py + Math.round(ts * 0.28), 2, Math.max(2, Math.round(ts * 0.36)));
            ctx.fillStyle = '#f97316';
            ctx.fillRect(px + Math.round(ts * 0.38), py + Math.round(ts * 0.48), 2, 2);
          }

          // Compact HP bar when damaged
          if (hpRatio < 0.99 && ts >= 10) {
            const barW = Math.max(10, ts - 2);
            const barH = 3;
            const bx = px + (ts - barW) / 2;
            const by = Math.max(0, top - 6);
            ctx.fillStyle = '#1a1116';
            ctx.fillRect(bx, by, barW, barH);
            ctx.fillStyle = hpRatio > 0.5 ? '#63c74d' : hpRatio > 0.25 ? '#feae34' : '#e43b44';
            ctx.fillRect(bx + 0.5, by + 0.5, Math.max(1, (barW - 1) * hpRatio), barH - 1);
          }
        }

        // Stationed Border Garrison marker & pulsing intercept perimeter
        if (t.garrisonTroops > 0 && t.owner !== 0) {
          const pulse = 0.55 + 0.35 * Math.sin(this.animTime * 4.5 + x + y);
          ctx.strokeStyle = `rgba(125, 211, 252, ${pulse * 0.45})`;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(px + ts / 2, py + ts / 2, ts * 2.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          if (atlas) {
            const gSprite = atlas.units[t.owner][t.garrisonTroops >= 80 ? 'tank' : 'bazooka'];
            const gs = Math.round(ts * 0.92);
            ctx.drawImage(gSprite, px + Math.round((ts - gs) / 2), py + Math.round((ts - gs) / 2), gs, gs);
          }

          // Shield badge count
          const gLabel = `${Math.round(t.garrisonTroops)}`;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          const bw2 = Math.max(20, gLabel.length * 6.5 + 8);
          ctx.fillRect(px + ts / 2 - bw2 / 2, py + ts - 6, bw2, 11);
          ctx.strokeStyle = FACTIONS[t.owner].borderHex;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(px + ts / 2 - bw2 / 2, py + ts - 6, bw2, 11);
          ctx.fillStyle = '#fef08a';
          ctx.font = '700 9px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(gLabel, px + ts / 2, py + ts);
        }
      }
    }

    // Pass 4: Hover cursor & tool preview
    if (this.engine.phase === 'playing' && this.engine.hoverTile) {
      const { x, y } = this.engine.hoverTile;
      const px = x * ts;
      const py = y * ts;
      const tool = this.engine.activeTool;

      if (tool === 'missile') {
        const bt = this.engine.selectedBombType;
        const bDef = BOMBS[bt];
        const techBonus = this.engine.unlockedTechs.has('supersonic') && bt !== 'cluster' ? 1 : 0;
        const rad = bDef.radius + techBonus;
        const offsets: Array<[number, number]> = [
          [0, 0],
          [-3, -2],
          [3, 2],
          [-2, 3],
          [3, -2],
        ];
        const clusterSub: Array<[number, number]> =
          bt === 'cluster'
            ? [
                [0, 0],
                [-2, -1],
                [2, 1],
                [0, 2],
              ]
            : [[0, 0]];
        const count = this.engine.missileSalvo;
        ctx.strokeStyle = bDef.accentHex;
        ctx.lineWidth = 2;
        for (let s = 0; s < count; s++) {
          const [ox, oy] = offsets[s];
          const btx = Math.min(MAP_WIDTH - 1, Math.max(0, x + ox));
          const bty = Math.min(MAP_HEIGHT - 1, Math.max(0, y + oy));
          for (const [cxOff, cyOff] of clusterSub) {
            const tx = Math.min(MAP_WIDTH - 1, Math.max(0, btx + cxOff));
            const ty = Math.min(MAP_HEIGHT - 1, Math.max(0, bty + cyOff));
            for (let dy = -rad; dy <= rad; dy++) {
              for (let dx = -rad; dx <= rad; dx++) {
                if (Math.hypot(dx, dy) <= rad + 0.35 && inBounds(tx + dx, ty + dy)) {
                  const bx = (tx + dx) * ts;
                  const by = (ty + dy) * ts;
                  if (atlas) {
                    ctx.globalAlpha = 0.28;
                    ctx.drawImage(atlas.hazard, bx, by, ts, ts);
                    ctx.globalAlpha = 1;
                  }
                  ctx.fillStyle = `${bDef.accentHex}33`;
                  ctx.fillRect(bx, by, ts, ts);
                }
              }
            }
            ctx.beginPath();
            ctx.arc((tx + 0.5) * ts, (ty + 0.5) * ts, (rad + 0.5) * ts, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      } else if (tool === 'ping') {
        const pulse = 0.6 + 0.4 * Math.sin(this.animTime * 10);
        ctx.strokeStyle = FACTIONS[this.engine.localFactionId].borderHex;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(px + ts / 2, py + ts / 2, ts * (0.9 + pulse * 0.7), 0, Math.PI * 2);
        ctx.stroke();
      } else if (tool === 'deploy') {
        const me = this.engine.localFactionId;
        const mode = this.engine.selectedDeployMode;
        const acType = this.engine.selectedAircraftType;
        const acDef = AIRCRAFT_TYPES[acType];
        const dDef = DEPLOY_MODES[mode];
        const accentHex = mode === 'air' ? acDef.accentHex : dDef.accentHex;
        const needsTroops = mode !== 'air' || acDef.usesTroops;
        const ht = tiles[tileIndex(x, y)];
        const isWater = ht.terrain === 'water';
        const cost = this.engine.getDeployCost(me, mode, acType);
        const f = this.engine.factions[me];
        const missingAirport = mode === 'air' && f.airports <= 0;
        const canAfford = f.gold >= cost && (!needsTroops || f.troops >= 16) && !missingAirport;
        const valid = (mode === 'ship' || !needsTroops ? true : !isWater) && canAfford;
        const origin =
          mode === 'ship'
            ? findLaunchCoastTile(tiles, me, x, y)
            : mode === 'air'
            ? findBestAirLaunchTile(tiles, me, x, y)
            : findBestLandLaunchTile(tiles, me, x, y);

        if (origin) {
          ctx.save();
          ctx.strokeStyle = valid ? accentHex : '#e43b44';
          ctx.lineWidth = 2.2;
          ctx.setLineDash([7, 5]);
          ctx.lineDashOffset = -this.animTime * 36;
          ctx.beginPath();
          ctx.moveTo((origin.x + 0.5) * ts, (origin.y + 0.5) * ts);
          ctx.lineTo(px + ts / 2, py + ts / 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = valid ? accentHex : '#e43b44';
          ctx.beginPath();
          ctx.arc((origin.x + 0.5) * ts, (origin.y + 0.5) * ts, Math.max(4, ts * 0.35), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Show patrol radius for Fighter / Gunship
        if (mode === 'air' && (acType === 'fighter' || acType === 'gunship')) {
          ctx.save();
          ctx.strokeStyle = valid ? `${accentHex}cc` : '#e43b44';
          ctx.fillStyle = valid ? `${accentHex}18` : 'rgba(228, 59, 68, 0.1)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.arc(px + ts / 2, py + ts / 2, ts * (acType === 'fighter' ? 6.8 : 5.8), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        const pulse = 0.65 + 0.35 * Math.sin(this.animTime * 9);
        ctx.fillStyle = valid ? `${accentHex}38` : 'rgba(228, 59, 68, 0.35)';
        ctx.fillRect(px, py, ts, ts);
        ctx.strokeStyle = valid ? accentHex : '#e43b44';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(px + ts / 2, py + ts / 2, ts * (0.85 + pulse * 0.45), 0, Math.PI * 2);
        ctx.stroke();

        // Compact mode + troops + cost label above target tile
        const send = Math.max(12, Math.floor(f.troops * this.engine.attackRatio));
        const unitLabel = mode === 'air' ? acDef.name : dDef.name;
        const label = missingAirport
          ? 'ابتدا فرودگاه بسازید!'
          : isWater && mode !== 'ship' && needsTroops
          ? 'روی خشکی کلیک کنید'
          : `${unitLabel} · ${needsTroops ? `${send} نیرو` : 'بدون نیرو'}${cost > 0 ? ` · ${cost} طلا` : ' · رایگان'}`;
        ctx.save();
        ctx.font = 'bold 11px "Vazirmatn", sans-serif';
        const tw = ctx.measureText(label).width;
        const bx = px + ts / 2 - tw / 2 - 7;
        const by = py - 24;
        ctx.fillStyle = 'rgba(15, 28, 42, 0.92)';
        ctx.strokeStyle = valid ? accentHex : '#e43b44';
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, tw + 14, 19);
        ctx.strokeRect(bx, by, tw + 14, 19);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + ts / 2, by + 9.5);
        ctx.restore();
      } else if (tool === 'garrison') {
        const me = this.engine.localFactionId;
        const valid = tiles[tileIndex(x, y)].owner === me && tiles[tileIndex(x, y)].terrain !== 'water';
        ctx.fillStyle = valid ? 'rgba(56, 189, 248, 0.32)' : 'rgba(228, 59, 68, 0.35)';
        ctx.fillRect(px, py, ts, ts);
        ctx.strokeStyle = valid ? '#38bdf8' : '#e43b44';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(px + ts / 2, py + ts / 2, ts * 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (tool === 'wall') {
        const me = this.engine.localFactionId;
        const check = canBuildWallOnTile(tiles, this.engine.factions[me], x, y);
        ctx.fillStyle = check.ok ? 'rgba(99, 199, 77, 0.42)' : 'rgba(228, 59, 68, 0.42)';
        ctx.fillRect(px, py, ts, ts);
        ctx.strokeStyle = check.ok ? '#cbd5e1' : '#fca5a5';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 2, py + 2, Math.max(2, ts - 4), Math.max(2, ts - 4));
        const label = check.ok
          ? check.isRepair
            ? `تعمیر دیوار · ${check.cost}`
            : `دیوار مرزی · ${check.cost}`
          : check.reason || 'ناممکن';
        ctx.save();
        ctx.font = 'bold 10px "Vazirmatn", sans-serif';
        const tw = ctx.measureText(label).width;
        const bx = px + ts / 2 - tw / 2 - 7;
        const by = Math.max(4, py - 22);
        ctx.fillStyle = 'rgba(15, 28, 42, 0.92)';
        ctx.strokeStyle = check.ok ? '#cbd5e1' : '#e43b44';
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, tw + 14, 18);
        ctx.strokeRect(bx, by, tw + 14, 18);
        ctx.fillStyle = check.ok ? '#f8fafc' : '#fca5a5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + ts / 2, by + 9);
        ctx.restore();
      } else if (tool !== 'attack' && tool !== 'ally') {
        const me = this.engine.localFactionId;
        const selDef = tool === 'defense' ? this.engine.selectedDefenseType : undefined;
        const check = canBuildOnTile(tiles, this.engine.factions[me], x, y, tool as BuildingType, selDef);
        ctx.fillStyle = check.ok ? 'rgba(99, 199, 77, 0.42)' : 'rgba(228, 59, 68, 0.45)';
        ctx.fillRect(px, py, ts, ts);
        if (tool === 'defense') {
          const dDef = DEFENSES[this.engine.selectedDefenseType];
          if (dDef.aaRadius > 0) {
            ctx.strokeStyle = check.ok ? (dDef.id === 'sam' ? '#38bdf8' : '#7dd3fc') : '#fca5a5';
            ctx.fillStyle = check.ok && dDef.id === 'sam' ? 'rgba(56, 189, 248, 0.1)' : 'rgba(0,0,0,0)';
            ctx.lineWidth = dDef.id === 'sam' ? 2.0 : 1.6;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(px + ts / 2, py + ts / 2, ts * dDef.aaRadius, 0, Math.PI * 2);
            if (dDef.id === 'sam') ctx.fill();
            ctx.stroke();
          }
          if (dDef.artilleryRadius > 0) {
            ctx.strokeStyle = check.ok ? dDef.accentHex : '#fca5a5';
            ctx.fillStyle = check.ok ? `${dDef.accentHex}1c` : 'rgba(228, 59, 68, 0.1)';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(px + ts / 2, py + ts / 2, ts * dDef.artilleryRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          if (dDef.radarRadius > 0) {
            ctx.strokeStyle = check.ok ? '#63c74d' : '#fca5a5';
            ctx.fillStyle = check.ok ? 'rgba(99, 199, 77, 0.1)' : 'rgba(228, 59, 68, 0.1)';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([7, 4]);
            ctx.beginPath();
            ctx.arc(px + ts / 2, py + ts / 2, ts * dDef.radarRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.setLineDash([]);
          const label = check.ok ? `${dDef.name} · ${dDef.cost} طلا` : check.reason || 'ناممکن';
          ctx.save();
          ctx.font = 'bold 10px "Vazirmatn", sans-serif';
          const tw = ctx.measureText(label).width;
          const bx = px + ts / 2 - tw / 2 - 7;
          const by = Math.max(4, py - 22);
          ctx.fillStyle = 'rgba(15, 28, 42, 0.92)';
          ctx.strokeStyle = check.ok ? dDef.accentHex : '#e43b44';
          ctx.lineWidth = 1.5;
          ctx.fillRect(bx, by, tw + 14, 18);
          ctx.strokeRect(bx, by, tw + 14, 18);
          ctx.fillStyle = check.ok ? '#f8fafc' : '#fca5a5';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, px + ts / 2, by + 9);
          ctx.restore();
        }
        if (atlas && check.ok) {
          ctx.globalAlpha = 0.85;
          const ghost =
            tool === 'defense'
              ? atlas.defenses[me][this.engine.selectedDefenseType]
              : atlas.buildings[me][tool as BuildingType];
          ctx.drawImage(ghost, px, py, ts, ts);
          ctx.globalAlpha = 1;
        }
      }

      if (atlas) {
        ctx.drawImage(atlas.bracket, px - 2, py - 2, ts + 4, ts + 4);
      } else {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, ts, ts);
      }

      // Live tactical hover badge showing terrain, defense multiplier & attack troop cost
      if (tool === 'attack') {
        const me = this.engine.localFactionId;
        const ht = tiles[tileIndex(x, y)];
        if (ht.terrain !== 'water') {
          const grassName =
            ht.biome === 'arid'
              ? 'کویر'
              : ht.biome === 'tundra'
              ? 'برفراز'
              : ht.biome === 'volcanic'
              ? 'بازالت'
              : ht.biome === 'wetland'
              ? 'تالاب'
              : ht.decor === 4
              ? 'مزرعه'
              : 'دشت';
          const tName =
            ht.terrain === 'mountain'
              ? 'کوه'
              : ht.terrain === 'forest'
              ? ht.biome === 'arid'
                ? 'نخلستان'
                : 'جنگل'
              : ht.bridge
              ? 'پل'
              : grassName;
          const status = ht.empTimer > 0 ? ' · EMP' : ht.fireTimer > 0 ? ' · آتش' : '';
          let badge = `${tName} · ×${ht.defenseBonus.toFixed(1)}${status}`;
          let ratioColor = '#cbd5e1';

          if (ht.owner !== me) {
            const defState = ht.owner !== 0 ? this.engine.factions[ht.owner] : null;
            const tileCost = computeCaptureCost(
              ht,
              me,
              defState,
              this.engine.factionHeroes[me] ?? this.engine.heroId,
              this.engine.factions[me].barracks,
              this.engine.unlockedTechs.has('artillery'),
              this.engine.unlockedTechs.has('armor')
            );
            const sendTroops = Math.max(0, Math.floor(this.engine.factions[me].troops * this.engine.attackRatio));
            ratioColor = sendTroops >= tileCost * 2.5 ? '#63c74d' : sendTroops >= tileCost ? '#feae34' : '#fca5a5';
            badge = `${tName}${status} | ${Math.round(sendTroops)} / ~${Math.round(tileCost)}`;
          }

          ctx.font = '700 10px "Vazirmatn", "IBM Plex Mono", sans-serif';
          const bw3 = ctx.measureText(badge).width + 14;
          const bx = px + ts / 2 - bw3 / 2;
          const by = Math.max(4, py - 22);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(bx, by, bw3, 18);
          ctx.strokeStyle = ratioColor;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(bx, by, bw3, 18);
          ctx.fillStyle = ratioColor;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badge, px + ts / 2, by + 9);
        }
      }
    }

    // Pass 4.5: Air-Drop Supply Crates with parachute descent & golden beacon ring!
    for (const c of this.engine.supplyCrates) {
      const cx = (c.x + 0.5) * ts;
      const cy = (c.y + 0.5) * ts;
      const pulse = 0.6 + 0.4 * Math.sin(c.pulsePhase);
      const accent = c.kind === 'gold' ? '#feae34' : c.kind === 'troops' ? '#63c74d' : '#e43b44';

      // Pulsing golden capture ring on ground
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.35 + pulse * 0.5;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * (0.9 + pulse * 0.65), 0, Math.PI * 2);
      ctx.stroke();

      // Altitude offset during parachute descent
      const alt = (1 - c.dropProgress) * ts * 4.5;
      const shadowScale = 0.45 + c.dropProgress * 0.55;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.ellipse(cx, cy + ts * 0.15, ts * 0.48 * shadowScale, ts * 0.22 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Draw parachute canopy if still descending
      ctx.globalAlpha = 1;
      if (c.dropProgress < 0.98) {
        const py = cy - alt;
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - ts * 0.55, py - ts * 0.7);
        ctx.lineTo(cx, py);
        ctx.moveTo(cx + ts * 0.55, py - ts * 0.7);
        ctx.lineTo(cx, py);
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#26161d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, py - ts * 0.65, ts * 0.65, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Crisp pixel-styled supply crate box
      const box = Math.max(12, Math.round(ts * 0.86));
      const by = cy - alt - box / 2 + (c.dropProgress >= 1 ? Math.sin(c.pulsePhase * 0.8) * 2 : 0);
      ctx.fillStyle = accent;
      ctx.fillRect(Math.round(cx - box / 2), Math.round(by), box, box);
      ctx.strokeStyle = '#26161d';
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.round(cx - box / 2), Math.round(by), box, box);
      ctx.fillStyle = '#26161d';
      ctx.font = `900 ${Math.max(10, Math.round(box * 0.68))}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.kind === 'gold' ? '$' : c.kind === 'troops' ? '+' : '★', Math.round(cx), Math.round(by + box / 2 + 1));
      ctx.restore();
    }

    // Pass 5: Living Units (tanks, soldiers, ships, jets, helicopters) with foam wakes!
    for (const u of this.engine.units) {
      if (!atlas) break;
      const sprite = atlas.units[u.owner][u.kind];
      const size =
        u.kind === 'jet' || u.kind === 'helicopter'
          ? ts * 1.48
          : u.kind === 'warship' || u.kind === 'transport' || u.kind === 'trade'
          ? ts * 1.28
          : ts * 1.06;
      const ux = u.x * ts;
      const uy = u.y * ts + (u.kind === 'soldier' || u.kind === 'bazooka' ? Math.sin(this.animTime * 16 + u.id) * 2 : 0);

      // Animated white water foam wake behind ships!
      if (u.kind === 'warship' || u.kind === 'transport' || u.kind === 'trade') {
        const dir = u.facingLeft ? 1 : -1;
        const wakePulse = Math.sin(this.animTime * 8 + u.id) * 2;
        ctx.fillStyle = 'rgba(224, 247, 255, 0.55)';
        ctx.fillRect(Math.round(ux + dir * ts * 0.55), Math.round(uy + ts * 0.1 + wakePulse * 0.3), Math.round(ts * 0.35), 2);
        ctx.fillRect(Math.round(ux + dir * ts * 0.85), Math.round(uy + ts * 0.25 - wakePulse * 0.3), Math.round(ts * 0.28), 2);
        ctx.fillStyle = 'rgba(224, 247, 255, 0.32)';
        ctx.fillRect(Math.round(ux + dir * ts * 0.7), Math.round(uy - ts * 0.08), Math.round(ts * 0.3), 2);
      }

      // Animated paratrooper canopy descent!
      if (u.isParatrooper) {
        const altNorm = Math.max(0, Math.min(1.2, u.dropAltitude ?? 0));
        const altPx = altNorm * ts * 4.2;
        const py = uy - altPx;
        const sScale = Math.max(0.35, 1 - altNorm * 0.45);
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.ellipse(ux, uy + ts * 0.15, ts * 0.35 * sScale, ts * 0.16 * sScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ux - ts * 0.42, py - ts * 0.65);
        ctx.lineTo(ux, py - ts * 0.05);
        ctx.moveTo(ux + ts * 0.42, py - ts * 0.65);
        ctx.lineTo(ux, py - ts * 0.05);
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#26161d';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(ux, py - ts * 0.65, ts * 0.46, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.translate(Math.round(ux), Math.round(py));
        if (u.facingLeft) ctx.scale(-1, 1);
        ctx.drawImage(sprite, -size * 0.42, -size * 0.42, size * 0.84, size * 0.84);
        ctx.restore();
        continue;
      }

      if (u.deployMode === 'tank' || u.deployMode === 'air' || u.deployMode === 'ship') {
        const ringColor =
          u.deployMode === 'air' && u.aircraftType
            ? AIRCRAFT_TYPES[u.aircraftType].accentHex
            : DEPLOY_MODES[u.deployMode].accentHex;
        ctx.save();
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = u.aircraftType === 'stealth' ? 0.52 : 0.72;
        ctx.beginPath();
        ctx.arc(ux, uy, size * 0.56, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (u.kind === 'helicopter') {
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(ux, uy + ts * 0.72, size * 0.34, size * 0.15, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(Math.round(ux), Math.round(uy));
        if (u.facingLeft) ctx.scale(-1, 1);
        ctx.drawImage(atlas.units[u.owner].helicopter, -size / 2, -size / 2, size, size);
        // Subtle animated rotor shimmer over the real sheet helicopter sprite
        const rot = this.animTime * 28 + u.id;
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.75)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(rot) * size * 0.44, Math.sin(rot) * size * 0.12 - size * 0.16);
        ctx.lineTo(-Math.cos(rot) * size * 0.44, -Math.sin(rot) * size * 0.12 - size * 0.16);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (u.kind === 'jet') {
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(ux, uy + ts * 0.85, size * 0.35, size * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();

        const heading =
          u.loiterTimer !== undefined && u.progress >= 1
            ? (u.orbitAngle ?? 0) + Math.PI / 2
            : Math.atan2(u.targetY - u.startY, u.targetX - u.startX);

        ctx.save();
        ctx.translate(Math.round(ux), Math.round(uy));
        ctx.rotate(heading);
        if (u.aircraftType === 'stealth') {
          ctx.globalAlpha = 0.78;
          ctx.filter = 'brightness(0.75) saturate(1.15)';
        }
        const jSize = u.aircraftType === 'fighter' ? size * 1.08 : u.aircraftType === 'stealth' ? size * 1.12 : size;
        ctx.drawImage(atlas.units[u.owner].jet, -jSize / 2, -jSize / 2, jSize, jSize);
        ctx.filter = 'none';
        if (u.aircraftType === 'fighter' || u.aircraftType === 'stealth') {
          // Crisp tiny afterburner glow at jet exhaust
          ctx.fillStyle = u.aircraftType === 'stealth' ? '#a78bfa' : '#38bdf8';
          ctx.beginPath();
          ctx.arc(-jSize * 0.44, 0, Math.max(2, ts * 0.14), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }

      ctx.save();
      ctx.translate(Math.round(ux), Math.round(uy));
      if (u.facingLeft) ctx.scale(-1, 1);
      ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
      ctx.restore();
    }

    // Pass 5.5: Live animated tactical assault arrows from Barracks/HQ -> front line!
    for (const atk of this.engine.attacks) {
      if (atk.troops <= 5) continue;
      const sx = atk.originX * ts;
      const sy = atk.originY * ts;
      const ex = (atk.targetX + 0.5) * ts;
      const ey = (atk.targetY + 0.5) * ts;
      const dist = Math.hypot(ex - sx, ey - sy);
      if (dist < ts * 1.4) continue;

      ctx.save();
      ctx.strokeStyle = FACTIONS[atk.attacker].borderHex;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = Math.max(2, ts * 0.14);
      ctx.setLineDash([ts * 0.45, ts * 0.35]);
      ctx.lineDashOffset = -this.animTime * ts * 2.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // Crisp arrowhead at target end
      const ang = Math.atan2(ey - sy, ex - sx);
      const ah = Math.max(6, ts * 0.4);
      ctx.fillStyle = FACTIONS[atk.attacker].borderHex;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - Math.cos(ang - 0.5) * ah, ey - Math.sin(ang - 0.5) * ah);
      ctx.lineTo(ex - Math.cos(ang + 0.5) * ah, ey - Math.sin(ang + 0.5) * ah);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Pass 5.6: Persistent Smoldering Ground Aircraft Wrecks
    for (const gw of this.engine.groundWrecks) {
      const fade = Math.min(1, gw.life / 3.0);
      const gx = gw.x * ts;
      const gy = gw.y * ts;
      ctx.save();
      ctx.globalAlpha = fade;
      // Crisp pixel-art square scorch plate underneath wreckage
      const sq = Math.round(ts * 1.1 * gw.scale);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(Math.round(gx - sq / 2), Math.round(gy - sq / 2), sq, sq);
      // Charred crashed fuselage sprite
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(gw.rot);
      const wSize = ts * 1.45 * gw.scale;
      ctx.filter = 'brightness(0.32) saturate(0.25) contrast(1.25)';
      if (atlas) {
        const spr = gw.aircraftKind === 'helicopter' ? atlas.units[gw.owner].helicopter : atlas.units[gw.owner].jet;
        ctx.drawImage(spr, -wSize / 2, -wSize / 2, wSize, wSize);
      } else {
        ctx.fillStyle = '#334155';
        ctx.fillRect(-wSize * 0.4, -wSize * 0.18, wSize * 0.8, wSize * 0.36);
      }
      ctx.filter = 'none';
      ctx.restore();
      // Flickering fire core inside the crashed fuselage
      if (gw.life > 1.5) {
        const fl = 0.65 + 0.35 * Math.sin(this.animTime * 18 + gw.id * 2.3);
        ctx.fillStyle = `rgba(249, 115, 22, ${0.85 * fl})`;
        ctx.beginPath();
        ctx.arc(gx + Math.sin(gw.id) * 2, gy - 1, Math.max(2.5, ts * 0.24 * fl), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(254, 240, 138, ${0.9 * fl})`;
        ctx.beginPath();
        ctx.arc(gx + Math.sin(gw.id) * 2, gy - 1, Math.max(1.4, ts * 0.12 * fl), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Pass 5.8: Rich AA Flak Airbursts, Artillery Arcs, SAM Lock Beams & Fighter Cannon Bolts!
    for (const ft of this.engine.flakTracers) {
      const ratio = Math.max(0, ft.life / ft.maxLife);
      const sx = ft.startX * ts;
      const sy = ft.startY * ts;
      const ex = ft.endX * ts;
      const ey = ft.endY * ts;
      ctx.save();
      ctx.globalAlpha = ratio;
      if (ft.kind === 'artillery') {
        // Thick glowing parabolic artillery shell arc
        const mx = (sx + ex) * 0.5;
        const my = (sy + ey) * 0.5 - Math.min(ts * 4.5, Math.hypot(ex - sx, ey - sy) * 0.28);
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.38)';
        ctx.lineWidth = Math.max(3, ts * 0.22);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(mx, my, ex, ey);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = Math.max(1.5, ts * 0.1);
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(mx, my, ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);
        // Turret muzzle flash
        if (ratio > 0.55) {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(3, ts * 0.32 * ratio), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ft.kind === 'fighter') {
        // Crisp twin cyan autocannon tracer bolts
        const ang = Math.atan2(ey - sy, ex - sx);
        const ox = -Math.sin(ang) * Math.max(2, ts * 0.14);
        const oy = Math.cos(ang) * Math.max(2, ts * 0.14);
        ctx.strokeStyle = ft.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(sx + ox, sy + oy);
        ctx.lineTo(ex + ox, ey + oy);
        ctx.moveTo(sx - ox, sy - oy);
        ctx.lineTo(ex - ox, ey - oy);
        ctx.stroke();
      } else if (ft.kind === 'sam') {
        // Thin crisp cyan radar lock line
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Flak tracer + bright muzzle star + dark airburst smoke puff!
        ctx.strokeStyle = ft.color;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);
        if (ratio > 0.5) {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(2.5, ts * 0.25 * ratio), 0, Math.PI * 2);
          ctx.fill();
        }
        // Dark flak airburst cloud + orange core at detonation end
        const pr = Math.max(4, ts * (0.42 + (1 - ratio) * 0.28));
        ctx.fillStyle = `rgba(30, 41, 59, ${0.72 * ratio})`;
        ctx.beginPath();
        ctx.arc(ex, ey, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(251, 146, 60, ${0.9 * ratio})`;
        ctx.beginPath();
        ctx.arc(ex, ey, pr * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Pass 5.9: Curving SAM Homing Interceptor Missiles
    for (const s of this.engine.samInterceptors) {
      const u = Math.min(1, s.progress);
      const uPrev = Math.max(0, u - 0.14);
      const mx = s.startX + (s.targetX - s.startX) * u;
      const my = s.startY + (s.targetY - s.startY) * u - Math.sin(u * Math.PI) * 1.15;
      const px = s.startX + (s.targetX - s.startX) * uPrev;
      const py = s.startY + (s.targetY - s.startY) * uPrev - Math.sin(uPrev * Math.PI) * 1.15;
      const ang = Math.atan2(my - py, mx - px);

      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.lineWidth = Math.max(2, ts * 0.12);
      ctx.beginPath();
      ctx.moveTo(px * ts, py * ts);
      ctx.lineTo(mx * ts, my * ts);
      ctx.stroke();

      ctx.translate(mx * ts, my * ts);
      ctx.rotate(ang);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-ts * 0.35, -ts * 0.12, ts * 0.72, ts * 0.24);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-ts * 0.3, -ts * 0.08, ts * 0.55, ts * 0.16);
      ctx.fillStyle = s.color;
      ctx.fillRect(ts * 0.15, -ts * 0.08, ts * 0.2, ts * 0.16);
      // Glowing booster flame
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-ts * 0.35, 0, Math.max(2, ts * 0.12), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pass 6: Synchronized Fighter-Bomber Jets & Falling Bombs (bombs ALWAYS drop directly from their jet!)
    for (const m of this.engine.missiles) {
      const pos = this.engine.getJetWorldPos(m);
      const jx = pos.x * ts;
      const jy = pos.y * ts;
      const tx = m.targetX * ts;
      const ty = m.targetY * ts;

      const bDef = BOMBS[m.bombType];

      // Ground target lock reticle while bomb has not detonated
      if (!m.bombDetonated && !m.intercepted) {
        const pulse = 0.72 + 0.32 * Math.sin(this.animTime * 16);
        ctx.save();
        ctx.strokeStyle = m.owner === 1 ? bDef.accentHex : '#e43b44';
        ctx.lineWidth = m.bombType === 'nuclear' ? 3 : 2;
        ctx.beginPath();
        ctx.arc(tx, ty, ts * (m.bombType === 'nuclear' ? 1.5 : 1) * pulse, 0, Math.PI * 2);
        ctx.stroke();
        // Faint dashed approach vector from jet -> target
        if (!m.bombDropped) {
          ctx.globalAlpha = 0.35;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(jx, jy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // Falling bomb plunging vertically directly from jet altitude onto target!
      if (m.bombDropped && !m.bombDetonated && !m.intercepted) {
        const alt = ts * 1.45 * (1 - m.bombFall);
        const subOffsets: Array<[number, number]> =
          m.bombType === 'cluster'
            ? [
                [0, 0],
                [-2 * m.bombFall, -1 * m.bombFall],
                [2 * m.bombFall, 1 * m.bombFall],
                [0, 2 * m.bombFall],
              ]
            : [[0, 0]];
        const bSize = Math.max(
          4,
          ts * ((m.bombType === 'nuclear' ? 0.42 : 0.28) - m.bombFall * 0.08)
        );
        for (const [sox, soy] of subOffsets) {
          const fx = tx + sox * ts;
          const fy = ty + soy * ts;
          // Growing ground shadow under falling bomb
          ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          ctx.beginPath();
          ctx.ellipse(fx, fy, bSize * 1.3, bSize * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
          // Bomb warhead body tinted to bomb type
          ctx.fillStyle = '#26161d';
          ctx.beginPath();
          ctx.arc(fx, fy - alt, bSize + 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = bDef.accentHex;
          ctx.beginPath();
          ctx.arc(fx, fy - alt, bSize, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(fx - 1, fy - alt - 1, bSize * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Jet ground shadow directly below flight path
      const jetAlt = ts * 1.15;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(jx, jy + jetAlt * 0.65, ts * 0.72, ts * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      // Draw rotated fighter-bomber jet sprite facing EXACTLY along its heading!
      ctx.save();
      ctx.translate(Math.round(jx), Math.round(jy - jetAlt * 0.35));
      ctx.rotate(m.headingRad);
      if (atlas) {
        const jSize = ts * (m.bombType === 'nuclear' ? 2.25 : 1.85);
        ctx.drawImage(atlas.units[m.owner].jet, -jSize / 2, -jSize / 2, jSize, jSize);
      } else {
        ctx.fillStyle = FACTIONS[m.owner].borderHex;
        ctx.beginPath();
        ctx.moveTo(ts * 0.8, 0);
        ctx.lineTo(-ts * 0.6, -ts * 0.5);
        ctx.lineTo(-ts * 0.6, ts * 0.5);
        ctx.closePath();
        ctx.fill();
      }
      // Visible glowing bomb payload under the jet before drop!
      if (!m.bombDropped && !m.intercepted) {
        ctx.fillStyle = bDef.accentHex;
        ctx.strokeStyle = '#26161d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(3, ts * (m.bombType === 'nuclear' ? 0.24 : 0.16)), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Pass 6.2: Spiraling Flaming Falling Aircraft Wreckage (shadow converges as altitude drops!)
    for (const w of this.engine.fallingWrecks) {
      const wx = w.x * ts;
      const wy = w.y * ts;
      const altPx = w.altitude * ts * 1.15;
      const impactRatio = Math.max(0, Math.min(1, 1 - w.altitude / 1.38));

      // Ground impact warning ring growing sharper just before crash!
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.28 + impactRatio * 0.6})`;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(wx, wy, w.blastRadius * ts * (0.45 + impactRatio * 0.45), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Converging dark ground shadow
      ctx.fillStyle = `rgba(0, 0, 0, ${0.28 + impactRatio * 0.28})`;
      ctx.beginPath();
      ctx.ellipse(wx, wy, ts * (0.55 + impactRatio * 0.35), ts * (0.28 + impactRatio * 0.2), 0, 0, Math.PI * 2);
      ctx.fill();

      // Spinning flaming fuselage diving downward
      ctx.translate(wx, wy - altPx);
      ctx.rotate(w.rot);
      const wScale = 0.72 + (w.altitude / 1.38) * 0.52;
      const jSize = ts * (w.isBomber ? 2.1 : 1.75) * wScale;
      // Blazing fireball halo behind the falling hull
      const fl = 0.8 + 0.3 * Math.sin(this.animTime * 28 + w.id);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.beginPath();
      ctx.arc(-jSize * 0.12, 0, jSize * 0.36 * fl, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
      ctx.beginPath();
      ctx.arc(-jSize * 0.12, 0, jSize * 0.2 * fl, 0, Math.PI * 2);
      ctx.fill();
      // Slightly charred spinning sprite
      ctx.filter = 'brightness(0.75) contrast(1.25)';
      if (atlas) {
        const spr = w.aircraftKind === 'helicopter' ? atlas.units[w.owner].helicopter : atlas.units[w.owner].jet;
        ctx.drawImage(spr, -jSize / 2, -jSize / 2, jSize, jSize);
      } else {
        ctx.fillStyle = FACTIONS[w.owner].borderHex;
        ctx.fillRect(-jSize * 0.35, -jSize * 0.2, jSize * 0.7, jSize * 0.4);
      }
      ctx.filter = 'none';
      ctx.restore();
    }

    // Pass 6.5: Layered Expanding Shockwave Rings
    for (const sw of this.engine.shockwaves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = Math.max(2, (sw.life / sw.maxLife) * 5);
      ctx.beginPath();
      ctx.arc(sw.x * ts, sw.y * ts, sw.radius * ts, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Pass 7: Pooled Particles
    for (let i = 0; i < this.engine.particles.length; i++) {
      const p = this.engine.particles[i];
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      const ps = Math.max(2, p.size * ts);
      ctx.fillRect(Math.round(p.x * ts - ps / 2), Math.round(p.y * ts - ps / 2), Math.round(ps), Math.round(ps));
    }
    ctx.globalAlpha = 1;

    // Pass 7.2: Subtle drifting ambient cloud shadows for epic map scale
    ctx.save();
    ctx.fillStyle = 'rgba(10, 26, 44, 0.11)';
    const worldW = MAP_WIDTH * ts;
    const worldH = MAP_HEIGHT * ts;
    for (let ci = 0; ci < 5; ci++) {
      const cx = ((this.animTime * (12 + ci * 3.5) + ci * 410) % (worldW + 320)) - 160;
      const cy = ((ci * 185 + this.animTime * 2.5) % worldH);
      const rw = (110 + (ci % 3) * 45) * (ts / 18);
      const rh = (46 + (ci % 2) * 22) * (ts / 18);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, -0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Pass 8: Crisp Faction Name & Troop Counter Badges over each alive HQ
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.max(10, Math.round(ts * 0.55));
    ctx.font = `700 ${fontSize}px "IBM Plex Mono", "Vazirmatn", monospace`;

    for (const fid of PLAYABLE_FACTIONS) {
      const f = this.engine.factions[fid];
      if (!f.alive) continue;
      const cx = (f.hqX + 0.5) * ts;
      const cy = (f.hqY + 1.25) * ts;
      const label = `${Math.round(f.troops)}`;
      const isAlly = Boolean(this.engine.factions[1].allies[fid] && this.engine.factions[1].allies[fid]! > 0);
      const pillW = Math.max(38, label.length * fontSize * 0.72 + (isAlly ? 18 : 12));
      const pillH = fontSize + 6;

      ctx.fillStyle = 'rgba(20, 30, 42, 0.9)';
      ctx.fillRect(Math.round(cx - pillW / 2), Math.round(cy - pillH / 2), Math.round(pillW), Math.round(pillH));
      ctx.strokeStyle = isAlly ? '#86efac' : FACTIONS[fid].borderHex;
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.round(cx - pillW / 2), Math.round(cy - pillH / 2), Math.round(pillW), Math.round(pillH));

      ctx.fillStyle = '#ffffff';
      ctx.fillText(isAlly ? `★${label}` : label, Math.round(cx), Math.round(cy + 1));
    }

    // Pass 9: Floating Texts
    ctx.font = `700 ${Math.max(11, Math.round(ts * 0.58))}px "Vazirmatn", sans-serif`;
    for (const ft of this.engine.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = '#26161d';
      ctx.fillText(ft.text, ft.x * ts + 1, ft.y * ts + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x * ts, ft.y * ts);
    }
    ctx.globalAlpha = 1;

    // Pass 9.5: Pulsing Tactical Map Pings (visible to both friends in multiplayer!)
    for (const pg of this.engine.pings) {
      const px2 = pg.x * ts;
      const py2 = pg.y * ts;
      const tNorm = 1 - pg.life / pg.maxLife;
      const ringPhase = (tNorm * 3.5) % 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, pg.life / 0.8);
      ctx.strokeStyle = pg.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px2, py2, ts * (0.5 + ringPhase * 2.8), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = pg.color;
      ctx.beginPath();
      ctx.arc(px2, py2, Math.max(4, ts * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#26161d';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (pg.label) {
        ctx.font = '700 11px "Vazirmatn", sans-serif';
        const lw = ctx.measureText(pg.label).width + 10;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(px2 - lw / 2, py2 - ts * 1.15 - 8, lw, 16);
        ctx.strokeStyle = pg.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px2 - lw / 2, py2 - ts * 1.15 - 8, lw, 16);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pg.label, px2, py2 - ts * 1.15);
      }
      ctx.restore();
    }

    ctx.restore();

    // Dynamic Weather Atmosphere Overlay (screen-space for crisp 60fps performance)
    if (this.engine.weather === 'rain') {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 38, 62, 0.16)';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 65; i++) {
        const rx = ((i * 97 + this.animTime * 420) % (this.viewW + 120)) - 60;
        const ry = ((i * 67 + this.animTime * 860) % (this.viewH + 120)) - 60;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 9, ry + 22);
      }
      ctx.stroke();
      ctx.restore();
    } else if (this.engine.weather === 'fog') {
      ctx.save();
      ctx.fillStyle = 'rgba(203, 213, 225, 0.18)';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      for (let fi = 0; fi < 4; fi++) {
        const fx = ((this.animTime * (16 + fi * 5) + fi * 320) % (this.viewW + 400)) - 200;
        const fy = (fi + 0.5) * (this.viewH / 4);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.1)';
        ctx.beginPath();
        ctx.ellipse(fx, fy, 260, 80, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (this.engine.weather === 'dusk') {
      ctx.save();
      ctx.fillStyle = 'rgba(22, 18, 52, 0.28)';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    // Screen-wide white flash on missile impact
    if (this.engine.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 245, 210, ${this.engine.flashAlpha})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // Update interactive tactical minimap with true frame delta
    this.renderMinimap(dt);
  }

  private renderMinimap(dt = 0.016) {
    const mc = this.minimapCanvas;
    if (!mc) return;
    const mctx = mc.getContext('2d');
    if (!mctx) return;

    const mw = mc.width;
    const mh = mc.height;
    const sx = mw / MAP_WIDTH;
    const sy = mh / MAP_HEIGHT;

    if (!this.minimapBuf || this.minimapBuf.width !== mw || this.minimapBuf.height !== mh) {
      this.minimapBuf = document.createElement('canvas');
      this.minimapBuf.width = mw;
      this.minimapBuf.height = mh;
      this.minimapAccum = 1;
    }

    this.minimapAccum += dt;
    if (this.minimapAccum >= 0.22) {
      this.minimapAccum = 0;
      const bctx = this.minimapBuf.getContext('2d')!;
      const tiles = this.engine.tiles;
      this.ensureTerrainCache();
      const depth = this.waterDepth;
      bctx.fillStyle = '#0f3d66';
      bctx.fillRect(0, 0, mw, mh);

      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const ti = tileIndex(x, y);
          const t = tiles[ti];
          if (t.terrain === 'water') {
            const d = depth[ti];
            if (this.engine.mapId === 'arctic') {
              if (d === 1) bctx.fillStyle = '#67e8f9';
              else if (d === 2) bctx.fillStyle = '#155e75';
              else if (d === 3) bctx.fillStyle = '#164e63';
              else continue;
            } else if (this.engine.mapId === 'volcanic') {
              if (d === 1) bctx.fillStyle = '#2dd4bf';
              else if (d === 2) bctx.fillStyle = '#1e293b';
              else if (d === 3) bctx.fillStyle = '#0f172a';
              else continue;
            } else {
              if (d === 1) bctx.fillStyle = '#48b2e2';
              else if (d === 2) bctx.fillStyle = '#2072ab';
              else if (d === 3) bctx.fillStyle = '#155182';
              else continue;
            }
            bctx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.ceil(sx), Math.ceil(sy));
            continue;
          }
          if (t.owner === 1) bctx.fillStyle = '#00a8f0';
          else if (t.owner === 2) bctx.fillStyle = '#00f5b0';
          else if (t.owner === 3) bctx.fillStyle = '#e43b44';
          else if (t.owner === 4) bctx.fillStyle = '#feae34';
          else if (t.terrain === 'mountain') bctx.fillStyle = t.biome === 'tundra' ? '#cbd5e1' : t.biome === 'volcanic' ? '#44403c' : '#6c655c';
          else if (t.terrain === 'forest') bctx.fillStyle = t.biome === 'arid' ? '#22c55e' : '#4c7e3b';
          else if (t.road) bctx.fillStyle = '#94a3b8';
          else if (t.biome === 'arid') bctx.fillStyle = '#d4af64';
          else if (t.biome === 'tundra') bctx.fillStyle = '#cfe4f2';
          else if (t.biome === 'volcanic') bctx.fillStyle = '#524b54';
          else if (t.biome === 'wetland') bctx.fillStyle = '#3c8056';
          else bctx.fillStyle = '#89b066';
          bctx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.ceil(sx), Math.ceil(sy));

          if (t.landmark && t.owner === 0) {
            bctx.fillStyle = '#fef08a';
            bctx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.max(2, Math.ceil(sx)), Math.max(2, Math.ceil(sy)));
          }

          if (t.garrisonTroops > 0) {
            bctx.fillStyle = '#ffffff';
            bctx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.max(2, Math.ceil(sx)), Math.max(2, Math.ceil(sy)));
          }
        }
      }
    }

    mctx.drawImage(this.minimapBuf, 0, 0);

    // Active supply crates pulse gold on minimap!
    const cp = 0.5 + 0.5 * Math.sin(this.animTime * 7);
    for (const c of this.engine.supplyCrates) {
      mctx.fillStyle = cp > 0.5 ? '#feae34' : '#ffffff';
      mctx.fillRect(c.x * sx - 2, c.y * sy - 2, 4, 4);
    }

    // Active fighter-bomber jets on minimap
    mctx.fillStyle = '#fef08a';
    for (const m of this.engine.missiles) {
      const pos = this.engine.getJetWorldPos(m);
      mctx.fillRect(pos.x * sx - 1.5, pos.y * sy - 1.5, 3, 3);
    }

    // Active tactical pings on minimap
    for (const pg of this.engine.pings) {
      mctx.strokeStyle = pg.color;
      mctx.lineWidth = 1.5;
      mctx.beginPath();
      mctx.arc(pg.x * sx, pg.y * sy, 3 + (1 - pg.life / pg.maxLife) * 4, 0, Math.PI * 2);
      mctx.stroke();
    }

    // Current camera viewport rectangle
    const vx = (-this.camX / this.tileSize) * sx;
    const vy = (-this.camY / this.tileSize) * sy;
    const vw = (this.viewW / this.tileSize) * sx;
    const vh = (this.viewH / this.tileSize) * sy;
    mctx.strokeStyle = '#ffffff';
    mctx.lineWidth = 1.5;
    mctx.strokeRect(
      Math.max(0.5, vx),
      Math.max(0.5, vy),
      Math.min(mw - 1, vw),
      Math.min(mh - 1, vh)
    );
  }
}
