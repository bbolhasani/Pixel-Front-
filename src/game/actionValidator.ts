import { GameEngine } from './engine';
import { inBounds } from './mapGen';
import {
  AIRCRAFT_TYPES,
  AircraftType,
  BOMBS,
  BombType,
  BUILDING_CONFIG,
  BuildingType,
  ClientAction,
  DEFENSES,
  DefenseType,
  DEPLOY_MODES,
  DeployMode,
  FactionId,
  MAP_WIDTH,
  PLAYABLE_FACTIONS,
  TechId,
  TECHS,
} from './types';

export const VALID_BUILDINGS = new Set<BuildingType>(
  (Object.keys(BUILDING_CONFIG) as BuildingType[]).filter((b) => b !== 'hq')
);
export const VALID_BOMBS = new Set<BombType>(Object.keys(BOMBS) as BombType[]);
export const VALID_TECHS = new Set<TechId>(Object.keys(TECHS) as TechId[]);
export const VALID_DEPLOY_MODES = new Set<DeployMode>(Object.keys(DEPLOY_MODES) as DeployMode[]);
export const VALID_DEFENSES = new Set<DefenseType>(Object.keys(DEFENSES) as DefenseType[]);
export const VALID_AIRCRAFT = new Set<AircraftType>(Object.keys(AIRCRAFT_TYPES) as AircraftType[]);

export function sanitizeRoomText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

export type P2pErrorAction = 'retry-id' | 'reconnect' | 'fatal';

const TRANSIENT_P2P_ERRORS = new Set([
  'network',
  'socket-error',
  'socket-closed',
  'server-error',
  'disconnected',
]);

/**
 * Classifies PeerJS errors so transient signaling drops after a room is created
 * trigger silent background reconnection instead of flashing a fatal error banner.
 */
export function classifyP2pError(
  errorType: string,
  isEstablished: boolean,
  attempt: number
): P2pErrorAction {
  if (!isEstablished) {
    if (errorType === 'unavailable-id' && attempt < 4) return 'retry-id';
    return 'fatal';
  }
  if (TRANSIENT_P2P_ERRORS.has(errorType) || errorType === 'unavailable-id') {
    return 'reconnect';
  }
  return 'fatal';
}

/**
 * Extracts a clean 4-character uppercase room code from either a raw code
 * (e.g. "bp 26") or a pasted invite URL (e.g. "https://.../?room=BP26").
 */
export function extractRoomCode(raw: string): string {
  const input = String(raw || '').trim();
  if (!input) return '';
  const match = input.match(/[?&]room=([A-Za-z0-9]{1,8})/i);
  if (match && match[1]) {
    return match[1].toUpperCase().slice(0, 4);
  }
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

/**
 * Authoritatively validates and applies a single gameplay action for `fid`
 * on the authoritative GameEngine (used by both the Express WebSocket server
 * and the P2P WebRTC host).
 */
export function applyAuthoritativeAction(
  engine: GameEngine,
  fid: FactionId,
  playerName: string,
  action: unknown
): ClientAction | null {
  if (!action || typeof action !== 'object') return null;
  const act = action as Partial<ClientAction>;
  if (typeof act.type !== 'string' || act.type === 'chat') return null;

  switch (act.type) {
    case 'attack': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const ratio = Number((act as { ratio?: unknown }).ratio);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty) && Number.isFinite(ratio)) {
        const safeRatio = Math.max(0.1, Math.min(0.95, ratio));
        if (engine.launchAttack(fid, tx, ty, safeRatio)) {
          return { type: 'attack', tx, ty, ratio: safeRatio };
        }
      }
      return null;
    }
    case 'deploy': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const ratio = Number((act as { ratio?: unknown }).ratio);
      const mode = (act as { mode?: unknown }).mode as DeployMode;
      const rawAc = (act as { aircraftType?: unknown }).aircraftType;
      const aircraftType =
        mode === 'air' && typeof rawAc === 'string' && VALID_AIRCRAFT.has(rawAc as AircraftType)
          ? (rawAc as AircraftType)
          : undefined;
      if (
        Number.isInteger(tx) &&
        Number.isInteger(ty) &&
        inBounds(tx, ty) &&
        Number.isFinite(ratio) &&
        VALID_DEPLOY_MODES.has(mode)
      ) {
        const safeRatio = Math.max(0.1, Math.min(0.95, ratio));
        if (engine.dispatchTroops(fid, tx, ty, safeRatio, mode, aircraftType)) {
          return { type: 'deploy', tx, ty, ratio: safeRatio, mode, aircraftType };
        }
      }
      return null;
    }
    case 'garrison': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const ratio = Number((act as { ratio?: unknown }).ratio);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty) && Number.isFinite(ratio)) {
        const safeRatio = Math.max(0.1, Math.min(0.85, ratio));
        if (engine.deployGarrison(fid, tx, ty, safeRatio)) {
          return { type: 'garrison', tx, ty, ratio: safeRatio };
        }
      }
      return null;
    }
    case 'recallGarrison': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        const tile = engine.tiles[ty * MAP_WIDTH + tx];
        if (tile && tile.owner === fid && tile.garrisonTroops > 0) {
          const ret = Math.round(tile.garrisonTroops);
          engine.factions[fid].troops = Math.min(engine.factions[fid].maxTroops, engine.factions[fid].troops + ret);
          tile.garrisonTroops = 0;
          return { type: 'recallGarrison', tx, ty };
        }
      }
      return null;
    }
    case 'build': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const building = (act as { building?: unknown }).building as BuildingType;
      const rawDef = (act as { defenseType?: unknown }).defenseType;
      const defenseType =
        building === 'defense' && typeof rawDef === 'string' && VALID_DEFENSES.has(rawDef as DefenseType)
          ? (rawDef as DefenseType)
          : undefined;
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty) && VALID_BUILDINGS.has(building)) {
        if (engine.buildStructure(fid, tx, ty, building, defenseType)) {
          return { type: 'build', tx, ty, building, defenseType };
        }
      }
      return null;
    }
    case 'wall': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        if (engine.buildWall(fid, tx, ty)) {
          return { type: 'wall', tx, ty };
        }
      }
      return null;
    }
    case 'removeWall': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        if (engine.removeWall(fid, tx, ty)) {
          return { type: 'removeWall', tx, ty };
        }
      }
      return null;
    }
    case 'missile': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const countRaw = Number((act as { count?: unknown }).count);
      const bombType = (act as { bombType?: unknown }).bombType as BombType;
      const safeCount = countRaw === 5 ? 5 : countRaw === 3 ? 3 : 1;
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty) && VALID_BOMBS.has(bombType)) {
        if (engine.launchMissile(fid, tx, ty, safeCount, bombType)) {
          return { type: 'missile', tx, ty, count: safeCount, bombType };
        }
      }
      return null;
    }
    case 'ability': {
      if (engine.triggerHeroAbilityFor(fid)) {
        return { type: 'ability' };
      }
      return null;
    }
    case 'tech': {
      const techId = (act as { techId?: unknown }).techId as TechId;
      if (VALID_TECHS.has(techId) && engine.unlockTech(techId, fid)) {
        return { type: 'tech', techId };
      }
      return null;
    }
    case 'ally': {
      const targetId = Number((act as { targetId?: unknown }).targetId) as FactionId;
      if (PLAYABLE_FACTIONS.includes(targetId) && targetId !== fid) {
        engine.toggleAllianceFor(fid, targetId);
        return { type: 'ally', targetId };
      }
      return null;
    }
    case 'ping': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const label = sanitizeRoomText((act as { label?: unknown }).label, 24, playerName);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        engine.addPing(fid, tx, ty, label);
        return { type: 'ping', tx, ty, label };
      }
      return null;
    }
    default:
      return null;
  }
}
