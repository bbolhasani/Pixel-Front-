import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { GameEngine } from './src/game/engine';
import { inBounds } from './src/game/mapGen';
import {
  AIRCRAFT_TYPES,
  AircraftType,
  BOMBS,
  BombType,
  BUILDING_CONFIG,
  BuildingType,
  ChatMessage,
  ClientAction,
  DEFENSES,
  DefenseType,
  DEPLOY_MODES,
  DeployMode,
  Difficulty,
  FactionId,
  HEROES,
  HeroId,
  MapId,
  PLAYABLE_FACTIONS,
  RoomLobbyState,
  RoomPlayerInfo,
  TECHS,
  TechId,
} from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_ROOMS = 40;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_RE = /^[A-Z0-9]{4}$/;

const VALID_MAPS = new Set<MapId>(['river', 'islands', 'continent', 'desert', 'arctic', 'volcanic']);
const VALID_DIFFS = new Set<Difficulty>(['easy', 'normal', 'hard']);
const VALID_HEROES = new Set<HeroId>(Object.keys(HEROES) as HeroId[]);
const VALID_BUILDINGS = new Set<BuildingType>(
  (Object.keys(BUILDING_CONFIG) as BuildingType[]).filter((b) => b !== 'hq')
);
const VALID_BOMBS = new Set<BombType>(Object.keys(BOMBS) as BombType[]);
const VALID_TECHS = new Set<TechId>(Object.keys(TECHS) as TechId[]);
const VALID_DEPLOY_MODES = new Set<DeployMode>(Object.keys(DEPLOY_MODES) as DeployMode[]);
const VALID_DEFENSES = new Set<DefenseType>(Object.keys(DEFENSES) as DefenseType[]);
const VALID_AIRCRAFT = new Set<AircraftType>(Object.keys(AIRCRAFT_TYPES) as AircraftType[]);

interface ServerPlayer {
  id: string;
  name: string;
  slot: FactionId;
  heroId: HeroId;
  ready: boolean;
  connected: boolean;
  ws: WebSocket | null;
  msgCount: number;
  msgWindowStart: number;
}

interface RoomState {
  code: string;
  mapId: MapId;
  difficulty: Difficulty;
  phase: 'lobby' | 'playing' | 'ended';
  seed: number;
  hostId: string;
  players: ServerPlayer[];
  engine: GameEngine | null;
  tickTimer: NodeJS.Timeout | null;
  syncSeq: number;
  syncAccum: number;
  chatHistory: ChatMessage[];
  lastActivity: number;
}

const rooms = new Map<string, RoomState>();

function sanitizeText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

function sendJson(ws: WebSocket | null, payload: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastLobby(room: RoomState) {
  const playersInfo: RoomPlayerInfo[] = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    slot: p.slot,
    heroId: p.heroId,
    ready: p.ready,
    isHost: p.id === room.hostId,
    connected: p.connected,
  }));
  for (const p of room.players) {
    const state: RoomLobbyState = {
      code: room.code,
      mapId: room.mapId,
      difficulty: room.difficulty,
      phase: room.phase,
      players: playersInfo,
      seed: room.seed,
      hostId: room.hostId,
      myId: p.id,
      mySlot: p.slot,
    };
    sendJson(p.ws, { type: 'room:lobby', lobby: state });
  }
}

function broadcastRoom(room: RoomState, payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const p of room.players) {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(raw);
    }
  }
}

function stopRoomLoop(room: RoomState) {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
}

function pushSystemChat(room: RoomState, text: string) {
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    senderName: 'سیستم',
    owner: 0,
    text,
    timestamp: Date.now(),
    isSystem: true,
  };
  room.chatHistory.push(msg);
  if (room.chatHistory.length > 40) room.chatHistory.shift();
  broadcastRoom(room, { type: 'room:chat', message: msg });
}

function startRoomMatch(room: RoomState) {
  stopRoomLoop(room);
  room.seed = Math.floor(Math.random() * 900000) + 1000;
  room.phase = 'playing';
  room.syncSeq = 1;
  room.syncAccum = 0;

  const engine = new GameEngine();
  engine.startMultiplayerMatch({
    roomCode: room.code,
    mapId: room.mapId,
    difficulty: room.difficulty,
    seed: room.seed,
    mySlot: 1,
    players: room.players.map((p) => ({
      slot: p.slot,
      name: p.name,
      heroId: p.heroId,
    })),
    serverMode: true,
  });
  room.engine = engine;

  broadcastLobby(room);
  const fullSync = engine.buildSyncPayload(room.syncSeq++, true);
  for (const p of room.players) {
    sendJson(p.ws, {
      type: 'game:start',
      roomCode: room.code,
      mapId: room.mapId,
      difficulty: room.difficulty,
      seed: room.seed,
      mySlot: p.slot,
      players: room.players.map((pl) => ({
        slot: pl.slot,
        name: pl.name,
        heroId: pl.heroId,
      })),
      sync: fullSync,
    });
  }

  let lastTs = Date.now();
  room.tickTimer = setInterval(() => {
    if (!room.engine || room.phase !== 'playing') {
      stopRoomLoop(room);
      return;
    }
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.01, (now - lastTs) / 1000));
    lastTs = now;

    // Step server-authoritative simulation cleanly (split into 2 sub-steps for crisp ticks)
    room.engine.step(dt);
    room.engine.step(dt);

    room.syncAccum += dt * 2;
    if (room.syncAccum >= 0.25) {
      room.syncAccum = 0;
      const sync = room.engine.buildSyncPayload(room.syncSeq++, false);
      broadcastRoom(room, { type: 'game:sync', sync });
      if (sync.phase === 'ended') {
        room.phase = 'ended';
        stopRoomLoop(room);
        broadcastLobby(room);
      }
    }
  }, 100);
}

function validateAndApplyAction(room: RoomState, player: ServerPlayer, action: unknown) {
  if (!action || typeof action !== 'object') return;
  const act = action as Partial<ClientAction>;
  if (typeof act.type !== 'string') return;

  if (act.type === 'chat') {
    const text = sanitizeText((act as { text?: unknown }).text, 140);
    if (!text) return;
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      senderName: player.name,
      owner: player.slot,
      text,
      timestamp: Date.now(),
    };
    room.chatHistory.push(msg);
    if (room.chatHistory.length > 40) room.chatHistory.shift();
    broadcastRoom(room, { type: 'room:chat', message: msg });
    return;
  }

  const engine = room.engine;
  if (!engine || room.phase !== 'playing') return;

  const fid = player.slot;
  let accepted = false;
  let broadcastAction: ClientAction | null = null;

  switch (act.type) {
    case 'attack': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const ratio = Number((act as { ratio?: unknown }).ratio);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty) && Number.isFinite(ratio)) {
        const safeRatio = Math.max(0.1, Math.min(0.95, ratio));
        accepted = engine.launchAttack(fid, tx, ty, safeRatio);
        if (accepted) broadcastAction = { type: 'attack', tx, ty, ratio: safeRatio };
      }
      break;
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
        accepted = engine.dispatchTroops(fid, tx, ty, safeRatio, mode, aircraftType);
        if (accepted) broadcastAction = { type: 'deploy', tx, ty, ratio: safeRatio, mode, aircraftType };
      }
      break;
    }
    case 'garrison': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const ratio = Number((act as { ratio?: unknown }).ratio);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty) && Number.isFinite(ratio)) {
        const safeRatio = Math.max(0.1, Math.min(0.85, ratio));
        accepted = engine.deployGarrison(fid, tx, ty, safeRatio);
        if (accepted) broadcastAction = { type: 'garrison', tx, ty, ratio: safeRatio };
      }
      break;
    }
    case 'recallGarrison': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        const tile = engine.tiles[ty * 96 + tx];
        if (tile && tile.owner === fid && tile.garrisonTroops > 0) {
          const ret = Math.round(tile.garrisonTroops);
          engine.factions[fid].troops = Math.min(engine.factions[fid].maxTroops, engine.factions[fid].troops + ret);
          tile.garrisonTroops = 0;
          accepted = true;
          broadcastAction = { type: 'recallGarrison', tx, ty };
        }
      }
      break;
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
        accepted = engine.buildStructure(fid, tx, ty, building, defenseType);
        if (accepted) broadcastAction = { type: 'build', tx, ty, building, defenseType };
      }
      break;
    }
    case 'wall': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        accepted = engine.buildWall(fid, tx, ty);
        if (accepted) broadcastAction = { type: 'wall', tx, ty };
      }
      break;
    }
    case 'removeWall': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        accepted = engine.removeWall(fid, tx, ty);
        if (accepted) broadcastAction = { type: 'removeWall', tx, ty };
      }
      break;
    }
    case 'missile': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const countRaw = Number((act as { count?: unknown }).count);
      const bombType = (act as { bombType?: unknown }).bombType as BombType;
      const safeCount = countRaw === 5 ? 5 : countRaw === 3 ? 3 : 1;
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty) && VALID_BOMBS.has(bombType)) {
        accepted = engine.launchMissile(fid, tx, ty, safeCount, bombType);
        if (accepted) broadcastAction = { type: 'missile', tx, ty, count: safeCount, bombType };
      }
      break;
    }
    case 'ability': {
      accepted = engine.triggerHeroAbilityFor(fid);
      if (accepted) broadcastAction = { type: 'ability' };
      break;
    }
    case 'tech': {
      const techId = (act as { techId?: unknown }).techId as TechId;
      if (VALID_TECHS.has(techId)) {
        accepted = engine.unlockTech(techId, fid);
        if (accepted) broadcastAction = { type: 'tech', techId };
      }
      break;
    }
    case 'ally': {
      const targetId = Number((act as { targetId?: unknown }).targetId) as FactionId;
      if (PLAYABLE_FACTIONS.includes(targetId) && targetId !== fid) {
        engine.toggleAllianceFor(fid, targetId);
        accepted = true;
        broadcastAction = { type: 'ally', targetId };
      }
      break;
    }
    case 'ping': {
      const tx = Number((act as { tx?: unknown }).tx);
      const ty = Number((act as { ty?: unknown }).ty);
      const label = sanitizeText((act as { label?: unknown }).label, 24, player.name);
      if (Number.isInteger(tx) && Number.isInteger(ty) && inBounds(tx, ty)) {
        engine.addPing(fid, tx, ty, label);
        accepted = true;
        broadcastAction = { type: 'ping', tx, ty, label };
      }
      break;
    }
  }

  if (accepted && broadcastAction) {
    broadcastRoom(room, {
      type: 'game:action',
      fromSlot: fid,
      action: broadcastAction,
    });
  }
}

function assignNextSlot(room: RoomState): FactionId | null {
  const taken = new Set(room.players.map((p) => p.slot));
  for (const s of PLAYABLE_FACTIONS) {
    if (!taken.has(s)) return s;
  }
  return null;
}

function getLocalLanUrls(): string[] {
  const nets = os.networkInterfaces();
  const urls: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const ni of list) {
      if (ni.family === 'IPv4' && !ni.internal) {
        urls.push(`http://${ni.address}:${PORT}`);
      }
    }
  }
  return urls;
}

// Cleanup idle rooms periodically
setInterval(() => {
  const cutoff = Date.now() - 1000 * 60 * 30;
  for (const [code, room] of rooms.entries()) {
    const anyConnected = room.players.some((p) => p.connected);
    if (!anyConnected && room.lastActivity < cutoff) {
      stopRoomLoop(room);
      rooms.delete(code);
    }
  }
}, 60_000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/network-info', (_req, res) => {
    res.json({
      port: PORT,
      lanUrls: getLocalLanUrls(),
      activeRooms: rooms.size,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir =
      path.basename(__dirname) === 'dist' ? __dirname : path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      const indexFile = path.resolve(distDir, 'index.html');
      if (indexFile.startsWith(distDir) && fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        next();
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

  wss.on('connection', (ws) => {
    let activeRoom: RoomState | null = null;
    let activePlayer: ServerPlayer | null = null;

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        sendJson(ws, { type: 'error', message: 'پیام نامعتبر است.' });
        return;
      }

      if (typeof msg !== 'object' || !msg || typeof msg.type !== 'string') return;

      // Per-socket rate limit (30 msgs/sec)
      if (activePlayer) {
        const now = Date.now();
        if (now - activePlayer.msgWindowStart > 1000) {
          activePlayer.msgWindowStart = now;
          activePlayer.msgCount = 0;
        }
        activePlayer.msgCount++;
        if (activePlayer.msgCount > 30) {
          return;
        }
      }

      if (msg.type === 'room:create') {
        if (rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: 'error', message: 'ظرفیت سرور موقتاً پر است.' });
          return;
        }
        const name = sanitizeText(msg.name, 18, 'فرمانده');
        const heroId = VALID_HEROES.has(msg.heroId as HeroId) ? (msg.heroId as HeroId) : 'iron';
        const mapId = VALID_MAPS.has(msg.mapId as MapId) ? (msg.mapId as MapId) : 'river';
        const difficulty = VALID_DIFFS.has(msg.difficulty as Difficulty) ? (msg.difficulty as Difficulty) : 'normal';
        const code = generateRoomCode();
        const playerId = crypto.randomUUID();
        const player: ServerPlayer = {
          id: playerId,
          name,
          slot: 1,
          heroId,
          ready: true,
          connected: true,
          ws,
          msgCount: 0,
          msgWindowStart: Date.now(),
        };
        const room: RoomState = {
          code,
          mapId,
          difficulty,
          phase: 'lobby',
          seed: Math.floor(Math.random() * 900000) + 1000,
          hostId: playerId,
          players: [player],
          engine: null,
          tickTimer: null,
          syncSeq: 0,
          syncAccum: 0,
          chatHistory: [],
          lastActivity: Date.now(),
        };
        rooms.set(code, room);
        activeRoom = room;
        activePlayer = player;
        broadcastLobby(room);
        pushSystemChat(room, `${name} اتاق ${code} را ساخت.`);
        return;
      }

      if (msg.type === 'room:join') {
        const code = sanitizeText(msg.code, 4).toUpperCase();
        if (!ROOM_CODE_RE.test(code)) {
          sendJson(ws, { type: 'error', message: 'کد اتاق باید ۴ حرف یا عدد باشد.' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'error', message: `اتاق ${code} پیدا نشد.` });
          return;
        }
        room.lastActivity = Date.now();

        // Check reconnection by existing playerId
        const rejoinId = typeof msg.playerId === 'string' ? msg.playerId : '';
        if (rejoinId) {
          const existing = room.players.find((p) => p.id === rejoinId);
          if (existing) {
            existing.ws = ws;
            existing.connected = true;
            activeRoom = room;
            activePlayer = existing;
            broadcastLobby(room);
            for (const c of room.chatHistory.slice(-20)) {
              sendJson(ws, { type: 'room:chat', message: c });
            }
            if (room.phase === 'playing' && room.engine) {
              sendJson(ws, {
                type: 'game:start',
                roomCode: room.code,
                mapId: room.mapId,
                difficulty: room.difficulty,
                seed: room.seed,
                mySlot: existing.slot,
                players: room.players.map((pl) => ({
                  slot: pl.slot,
                  name: pl.name,
                  heroId: pl.heroId,
                })),
                sync: room.engine.buildSyncPayload(room.syncSeq++, true),
              });
            }
            return;
          }
        }

        if (room.phase !== 'lobby') {
          sendJson(ws, { type: 'error', message: 'نبرد در این اتاق شروع شده است.' });
          return;
        }
        const slot = assignNextSlot(room);
        if (!slot) {
          sendJson(ws, { type: 'error', message: 'ظرفیت این اتاق تکمیل است (حداکثر ۴ نفر).' });
          return;
        }
        const name = sanitizeText(msg.name, 18, `بازیکن ${slot}`);
        const heroId = VALID_HEROES.has(msg.heroId as HeroId) ? (msg.heroId as HeroId) : 'iron';
        const playerId = crypto.randomUUID();
        const player: ServerPlayer = {
          id: playerId,
          name,
          slot,
          heroId,
          ready: true,
          connected: true,
          ws,
          msgCount: 0,
          msgWindowStart: Date.now(),
        };
        room.players.push(player);
        activeRoom = room;
        activePlayer = player;
        broadcastLobby(room);
        for (const c of room.chatHistory.slice(-20)) {
          sendJson(ws, { type: 'room:chat', message: c });
        }
        pushSystemChat(room, `${name} وارد اتاق شد!`);
        return;
      }

      if (!activeRoom || !activePlayer) return;
      activeRoom.lastActivity = Date.now();

      if (msg.type === 'room:leave') {
        const idx = activeRoom.players.indexOf(activePlayer);
        if (idx >= 0) activeRoom.players.splice(idx, 1);
        pushSystemChat(activeRoom, `${activePlayer.name} اتاق را ترک کرد.`);
        if (activeRoom.players.length === 0) {
          stopRoomLoop(activeRoom);
          rooms.delete(activeRoom.code);
        } else {
          if (activeRoom.hostId === activePlayer.id) {
            activeRoom.hostId = activeRoom.players[0].id;
          }
          broadcastLobby(activeRoom);
        }
        activeRoom = null;
        activePlayer = null;
        return;
      }

      if (msg.type === 'room:update') {
        if (typeof msg.heroId === 'string' && VALID_HEROES.has(msg.heroId as HeroId)) {
          activePlayer.heroId = msg.heroId as HeroId;
        }
        if (typeof msg.ready === 'boolean') {
          activePlayer.ready = msg.ready;
        }
        if (activeRoom.hostId === activePlayer.id && activeRoom.phase === 'lobby') {
          if (VALID_MAPS.has(msg.mapId as MapId)) activeRoom.mapId = msg.mapId as MapId;
          if (VALID_DIFFS.has(msg.difficulty as Difficulty)) activeRoom.difficulty = msg.difficulty as Difficulty;
        }
        broadcastLobby(activeRoom);
        return;
      }

      if (msg.type === 'room:start') {
        if (activeRoom.hostId !== activePlayer.id) {
          sendJson(ws, { type: 'error', message: 'فقط میزبان می‌تواند بازی را شروع کند.' });
          return;
        }
        startRoomMatch(activeRoom);
        return;
      }

      if (msg.type === 'game:action') {
        validateAndApplyAction(activeRoom, activePlayer, msg.action);
      }
    });

    ws.on('close', () => {
      if (activeRoom && activePlayer) {
        activePlayer.connected = false;
        activePlayer.ws = null;
        activeRoom.lastActivity = Date.now();
        broadcastLobby(activeRoom);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pixel Front server listening on http://0.0.0.0:${PORT}`);
    const lans = getLocalLanUrls();
    if (lans.length > 0) {
      console.log(`LAN URLs: ${lans.join(', ')}`);
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
