import Peer, { DataConnection } from 'peerjs';
import { applyAuthoritativeAction, classifyP2pError, extractRoomCode, sanitizeRoomText } from './actionValidator';
import { GameEngine } from './engine';
import {
  ChatMessage,
  ClientAction,
  Difficulty,
  FactionId,
  GameSyncPayload,
  HEROES,
  HeroId,
  MapId,
  PLAYABLE_FACTIONS,
  RoomLobbyState,
  RoomPlayerInfo,
} from './types';

export interface NetworkInfo {
  port: number;
  lanUrls: string[];
  activeRooms: number;
}

export interface MultiplayerHandlers {
  onStatus?: (connected: boolean) => void;
  onLobby?: (lobby: RoomLobbyState) => void;
  onGameStart?: (payload: {
    roomCode: string;
    mapId: MapId;
    difficulty: Difficulty;
    seed: number;
    mySlot: FactionId;
    players: Array<{ slot: FactionId; name: string; heroId: HeroId }>;
    sync: GameSyncPayload;
  }) => void;
  onGameSync?: (sync: GameSyncPayload) => void;
  onGameAction?: (fromSlot: FactionId, action: ClientAction) => void;
  onChat?: (msg: ChatMessage) => void;
  onError?: (message: string) => void;
}

interface P2pPlayer {
  id: string;
  name: string;
  slot: FactionId;
  heroId: HeroId;
  ready: boolean;
  connected: boolean;
  conn: DataConnection | null;
  msgCount: number;
  msgWindowStart: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_RE = /^[A-Z0-9]{4}$/;
const P2P_PREFIX = 'pf-room-v1-';
const VALID_MAPS = new Set<MapId>(['river', 'islands', 'continent', 'desert', 'arctic', 'volcanic']);
const VALID_DIFFS = new Set<Difficulty>(['easy', 'normal', 'hard']);
const VALID_HEROES = new Set<HeroId>(Object.keys(HEROES) as HeroId[]);

const PEER_OPTIONS = {
  debug: 0,
  pingInterval: 5000,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

function makeRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function makeChatId(): string {
  return makeRandomId();
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private p2pIsHost = false;
  private p2pPlayers: P2pPlayer[] = [];
  private p2pHostId = '';
  private p2pMapId: MapId = 'river';
  private p2pDifficulty: Difficulty = 'normal';
  private p2pPhase: 'lobby' | 'playing' | 'ended' = 'lobby';
  private p2pSeed = 1000;
  private p2pEngine: GameEngine | null = null;
  private p2pTickTimer: number | null = null;
  private p2pSyncSeq = 0;
  private p2pSyncAccum = 0;
  private p2pChatHistory: ChatMessage[] = [];

  private handlers: MultiplayerHandlers;
  private reconnectTimer: number | null = null;
  private reconnectDelay = 1200;
  private p2pReconnectTimer: number | null = null;
  private p2pReconnectAttempts = 0;
  private visibilityListener: (() => void) | null = null;
  private shouldReconnect = false;
  private detectedTransport: 'ws' | 'p2p' | null = null;
  private pendingWsJoin: { code: string; name: string; heroId: HeroId } | null = null;

  public activeRoomCode: string | null = null;
  public myPlayerId: string | null = null;
  public mySlot: FactionId = 1;
  public connected = false;
  public transport: 'ws' | 'p2p' | null = null;

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
  }

  public setHandlers(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
  }

  private isStaticOnlyOrigin(): boolean {
    if (typeof window === 'undefined') return true;
    return (
      window.location.protocol === 'file:' ||
      !window.location.host ||
      window.location.hostname.endsWith('.github.io')
    );
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private async resolveTransport(): Promise<'ws' | 'p2p'> {
    if (this.isStaticOnlyOrigin()) {
      this.detectedTransport = 'p2p';
      return 'p2p';
    }
    if (this.detectedTransport === 'ws') {
      return 'ws';
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 2200) : null;
    try {
      const res = await fetch('/api/health', {
        cache: 'no-store',
        signal: ctrl?.signal,
      });
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = (await res.json()) as { ok?: boolean };
          if (data && data.ok) {
            this.detectedTransport = 'ws';
            return 'ws';
          }
        }
      }
    } catch {
      // No backend server reachable at same origin -> fall back to WebRTC P2P
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
    this.detectedTransport = 'p2p';
    return 'p2p';
  }

  public async fetchNetworkInfo(): Promise<NetworkInfo | null> {
    if (this.isStaticOnlyOrigin()) return null;
    try {
      const res = await fetch('/api/network-info');
      if (!res.ok) return null;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return null;
      this.detectedTransport = 'ws';
      return (await res.json()) as NetworkInfo;
    } catch {
      return null;
    }
  }

  // =========================================================================
  // WebSocket Transport (when running on Express server / LAN / AI Studio)
  // =========================================================================
  private ensureSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return new Promise((resolve, reject) => {
        const ws = this.ws!;
        ws.addEventListener('open', () => resolve(ws), { once: true });
        ws.addEventListener('error', () => reject(new Error('WS error')), { once: true });
      });
    }

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;
      this.transport = 'ws';
      let settled = false;

      ws.addEventListener('open', () => {
        settled = true;
        this.connected = true;
        this.reconnectDelay = 1200;
        this.handlers.onStatus?.(true);
        if (this.activeRoomCode && this.myPlayerId) {
          ws.send(
            JSON.stringify({
              type: 'room:join',
              code: this.activeRoomCode,
              playerId: this.myPlayerId,
            })
          );
        }
        resolve(ws);
      });

      ws.addEventListener('message', (ev) => {
        try {
          const data = JSON.parse(String(ev.data));
          this.handleInboundMessage(data);
        } catch {
          // ignore malformed messages
        }
      });

      ws.addEventListener('close', () => {
        this.connected = false;
        this.handlers.onStatus?.(false);
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket failed'));
          return;
        }
        if (this.shouldReconnect && this.activeRoomCode && this.transport === 'ws') {
          this.scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket failed'));
        }
      });
    });
  }

  private handleInboundMessage(data: Record<string, unknown>) {
    if (data.type === 'room:lobby') {
      this.pendingWsJoin = null;
      const lobby = data.lobby as RoomLobbyState;
      this.activeRoomCode = lobby.code;
      this.myPlayerId = lobby.myId;
      this.mySlot = lobby.mySlot;
      this.handlers.onLobby?.(lobby);
    } else if (data.type === 'game:start') {
      this.pendingWsJoin = null;
      this.activeRoomCode = String(data.roomCode);
      this.mySlot = data.mySlot as FactionId;
      this.handlers.onGameStart?.(
        data as {
          roomCode: string;
          mapId: MapId;
          difficulty: Difficulty;
          seed: number;
          mySlot: FactionId;
          players: Array<{ slot: FactionId; name: string; heroId: HeroId }>;
          sync: GameSyncPayload;
        }
      );
    } else if (data.type === 'game:sync') {
      this.handlers.onGameSync?.(data.sync as GameSyncPayload);
    } else if (data.type === 'game:action') {
      this.handlers.onGameAction?.(data.fromSlot as FactionId, data.action as ClientAction);
    } else if (data.type === 'room:chat') {
      this.handlers.onChat?.(data.message as ChatMessage);
    } else if (data.type === 'error') {
      if (data.code === 'ROOM_NOT_FOUND' && this.pendingWsJoin) {
        const fallback = this.pendingWsJoin;
        this.pendingWsJoin = null;
        this.handlers.onError?.('');
        // Automatically look up the room on PeerJS P2P (e.g. room created on GitHub Pages / another host)
        this.joinP2pRoom(fallback.code, fallback.name, fallback.heroId).catch(() => {
          // error message already surfaced by joinP2pRoom
        });
        return;
      }
      this.handlers.onError?.(String(data.message || 'خطا در ارتباط'));
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureSocket().catch(() => {
        this.reconnectDelay = Math.min(8000, this.reconnectDelay * 1.6);
        if (this.shouldReconnect && this.activeRoomCode && this.transport === 'ws') {
          this.scheduleReconnect();
        }
      });
    }, this.reconnectDelay);
  }

  // =========================================================================
  // PeerJS WebRTC P2P Transport (GitHub Pages, static hosts, file:// fallback)
  // =========================================================================
  private clearP2pReconnectTimer() {
    if (this.p2pReconnectTimer !== null) {
      window.clearTimeout(this.p2pReconnectTimer);
      this.p2pReconnectTimer = null;
    }
  }

  private scheduleP2pReconnect(peer: Peer, immediate = false) {
    if (this.peer !== peer || peer.destroyed || !this.shouldReconnect) return;
    if (this.p2pReconnectTimer !== null && !immediate) return;
    if (this.p2pReconnectAttempts >= 6) {
      this.connected = false;
      this.handlers.onStatus?.(false);
      this.handlers.onError?.('ارتباط با سرور سیگنالینگ قطع شد. برای پذیرش دوستان دوباره تلاش کنید.');
      return;
    }
    this.clearP2pReconnectTimer();
    const delay = immediate ? 150 : Math.min(12_000, 1500 * Math.pow(1.8, this.p2pReconnectAttempts));
    this.p2pReconnectAttempts++;
    this.p2pReconnectTimer = window.setTimeout(() => {
      this.p2pReconnectTimer = null;
      if (this.peer !== peer || peer.destroyed || !this.shouldReconnect) return;
      if (peer.disconnected) {
        try {
          peer.reconnect();
        } catch {
          this.scheduleP2pReconnect(peer);
        }
      }
    }, delay);
  }

  private attachVisibilityReconnect(peer: Peer) {
    this.detachVisibilityReconnect();
    if (typeof document === 'undefined') return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && this.peer === peer && !peer.destroyed && peer.disconnected) {
        this.p2pReconnectAttempts = 0;
        this.scheduleP2pReconnect(peer, true);
      }
    };
    this.visibilityListener = onVisible;
    document.addEventListener('visibilitychange', onVisible);
  }

  private detachVisibilityReconnect() {
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }

  private cleanupP2p() {
    this.clearP2pReconnectTimer();
    this.detachVisibilityReconnect();
    this.p2pReconnectAttempts = 0;
    if (this.p2pTickTimer !== null) {
      window.clearInterval(this.p2pTickTimer);
      this.p2pTickTimer = null;
    }
    this.p2pEngine = null;
    for (const p of this.p2pPlayers) {
      try {
        p.conn?.close();
      } catch {
        // ignore
      }
      p.conn = null;
    }
    this.p2pPlayers = [];
    this.p2pChatHistory = [];
    try {
      this.hostConn?.close();
    } catch {
      // ignore
    }
    this.hostConn = null;
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
    this.p2pIsHost = false;
  }

  private formatP2pError(err: unknown): string {
    const type = (err as { type?: string } | null)?.type || '';
    if (type === 'peer-unavailable') {
      return 'اتاق موردنظر پیدا نشد. مطمئن شوید کد اتاق درست است و میزبان آنلاین مانده است.';
    }
    if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
      return 'اتصال آنلاین مستقیم برقرار نشد. اینترنت یا فایروال خود را بررسی کنید و دوباره تلاش کنید.';
    }
    if (type === 'webrtc') {
      return 'مرورگر شما از اتصال مستقیم آنلاین (WebRTC) پشتیبانی نمی‌کند یا مسدود شده است.';
    }
    return 'اتصال به اتاق آنلاین برقرار نشد. دوباره تلاش کنید.';
  }

  private p2pAssignSlot(): FactionId | null {
    const taken = new Set(this.p2pPlayers.map((p) => p.slot));
    for (const s of PLAYABLE_FACTIONS) {
      if (!taken.has(s)) return s;
    }
    return null;
  }

  private p2pSendTo(p: P2pPlayer, payload: unknown) {
    if (p.id === this.p2pHostId) {
      this.handleInboundMessage(payload as Record<string, unknown>);
      return;
    }
    const conn = p.conn;
    if (!conn) return;
    if (conn.open) {
      try {
        conn.send(payload);
      } catch {
        // ignore broken conn
      }
      return;
    }
    // Queue reply if host receives room:join slightly before host-side conn.open fires
    conn.once('open', () => {
      try {
        conn.send(payload);
      } catch {
        // ignore broken conn
      }
    });
  }

  private p2pBroadcast(payload: unknown) {
    for (const p of this.p2pPlayers) {
      this.p2pSendTo(p, payload);
    }
  }

  private p2pBroadcastLobby() {
    if (!this.activeRoomCode) return;
    const playersInfo: RoomPlayerInfo[] = this.p2pPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      slot: p.slot,
      heroId: p.heroId,
      ready: p.ready,
      isHost: p.id === this.p2pHostId,
      connected: p.connected,
    }));
    for (const p of this.p2pPlayers) {
      const lobby: RoomLobbyState = {
        code: this.activeRoomCode,
        mapId: this.p2pMapId,
        difficulty: this.p2pDifficulty,
        phase: this.p2pPhase,
        players: playersInfo,
        seed: this.p2pSeed,
        hostId: this.p2pHostId,
        myId: p.id,
        mySlot: p.slot,
      };
      this.p2pSendTo(p, { type: 'room:lobby', lobby });
    }
  }

  private p2pPushSystemChat(text: string) {
    const msg: ChatMessage = {
      id: makeChatId(),
      senderName: 'سیستم',
      owner: 0,
      text,
      timestamp: Date.now(),
      isSystem: true,
    };
    this.p2pChatHistory.push(msg);
    if (this.p2pChatHistory.length > 40) this.p2pChatHistory.shift();
    this.p2pBroadcast({ type: 'room:chat', message: msg });
  }

  private p2pStartMatch() {
    if (!this.activeRoomCode) return;
    if (this.p2pTickTimer !== null) {
      window.clearInterval(this.p2pTickTimer);
      this.p2pTickTimer = null;
    }
    this.p2pSeed = Math.floor(Math.random() * 900000) + 1000;
    this.p2pPhase = 'playing';
    this.p2pSyncSeq = 1;
    this.p2pSyncAccum = 0;

    const engine = new GameEngine();
    engine.startMultiplayerMatch({
      roomCode: this.activeRoomCode,
      mapId: this.p2pMapId,
      difficulty: this.p2pDifficulty,
      seed: this.p2pSeed,
      mySlot: 1,
      players: this.p2pPlayers.map((p) => ({
        slot: p.slot,
        name: p.name,
        heroId: p.heroId,
      })),
      serverMode: true,
    });
    this.p2pEngine = engine;

    this.p2pBroadcastLobby();
    const fullSync = engine.buildSyncPayload(this.p2pSyncSeq++, true);
    for (const p of this.p2pPlayers) {
      this.p2pSendTo(p, {
        type: 'game:start',
        roomCode: this.activeRoomCode,
        mapId: this.p2pMapId,
        difficulty: this.p2pDifficulty,
        seed: this.p2pSeed,
        mySlot: p.slot,
        players: this.p2pPlayers.map((pl) => ({
          slot: pl.slot,
          name: pl.name,
          heroId: pl.heroId,
        })),
        sync: fullSync,
      });
    }

    let lastTs = Date.now();
    this.p2pTickTimer = window.setInterval(() => {
      if (!this.p2pEngine || this.p2pPhase !== 'playing') {
        if (this.p2pTickTimer !== null) {
          window.clearInterval(this.p2pTickTimer);
          this.p2pTickTimer = null;
        }
        return;
      }
      const now = Date.now();
      const dt = Math.min(0.05, Math.max(0.01, (now - lastTs) / 1000));
      lastTs = now;

      this.p2pEngine.step(dt);
      this.p2pEngine.step(dt);

      this.p2pSyncAccum += dt * 2;
      if (this.p2pSyncAccum >= 0.25) {
        this.p2pSyncAccum = 0;
        const sync = this.p2pEngine.buildSyncPayload(this.p2pSyncSeq++, false);
        this.p2pBroadcast({ type: 'game:sync', sync });
        if (sync.phase === 'ended') {
          this.p2pPhase = 'ended';
          if (this.p2pTickTimer !== null) {
            window.clearInterval(this.p2pTickTimer);
            this.p2pTickTimer = null;
          }
          this.p2pBroadcastLobby();
        }
      }
    }, 100);
  }

  private p2pHandleActionFrom(player: P2pPlayer, action: unknown) {
    if (!action || typeof action !== 'object') return;
    const act = action as Partial<ClientAction>;
    if (typeof act.type !== 'string') return;

    if (act.type === 'chat') {
      const text = sanitizeRoomText((act as { text?: unknown }).text, 140);
      if (!text) return;
      const msg: ChatMessage = {
        id: makeChatId(),
        senderName: player.name,
        owner: player.slot,
        text,
        timestamp: Date.now(),
      };
      this.p2pChatHistory.push(msg);
      if (this.p2pChatHistory.length > 40) this.p2pChatHistory.shift();
      this.p2pBroadcast({ type: 'room:chat', message: msg });
      return;
    }

    if (!this.p2pEngine || this.p2pPhase !== 'playing') return;
    const accepted = applyAuthoritativeAction(this.p2pEngine, player.slot, player.name, action);
    if (accepted) {
      this.p2pBroadcast({
        type: 'game:action',
        fromSlot: player.slot,
        action: accepted,
      });
    }
  }

  private p2pHandleHostMessage(conn: DataConnection | null, playerRef: { current: P2pPlayer | null }, raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as Record<string, unknown>;
    if (typeof msg.type !== 'string') return;

    const existingPlayer = playerRef.current;
    if (existingPlayer) {
      const now = Date.now();
      if (now - existingPlayer.msgWindowStart > 1000) {
        existingPlayer.msgWindowStart = now;
        existingPlayer.msgCount = 0;
      }
      existingPlayer.msgCount++;
      if (existingPlayer.msgCount > 30) return;
    }

    if (msg.type === 'room:join' && conn) {
      const rejoinId = typeof msg.playerId === 'string' ? msg.playerId : '';
      if (rejoinId) {
        const existing = this.p2pPlayers.find((p) => p.id === rejoinId);
        if (existing) {
          existing.conn = conn;
          existing.connected = true;
          playerRef.current = existing;
          this.p2pBroadcastLobby();
          for (const c of this.p2pChatHistory.slice(-20)) {
            this.p2pSendTo(existing, { type: 'room:chat', message: c });
          }
          if (this.p2pPhase === 'playing' && this.p2pEngine && this.activeRoomCode) {
            this.p2pSendTo(existing, {
              type: 'game:start',
              roomCode: this.activeRoomCode,
              mapId: this.p2pMapId,
              difficulty: this.p2pDifficulty,
              seed: this.p2pSeed,
              mySlot: existing.slot,
              players: this.p2pPlayers.map((pl) => ({
                slot: pl.slot,
                name: pl.name,
                heroId: pl.heroId,
              })),
              sync: this.p2pEngine.buildSyncPayload(this.p2pSyncSeq++, true),
            });
          }
          return;
        }
      }

      if (this.p2pPhase !== 'lobby') {
        conn.send({ type: 'error', message: 'نبرد در این اتاق شروع شده است.' });
        return;
      }
      const slot = this.p2pAssignSlot();
      if (!slot) {
        conn.send({ type: 'error', message: 'ظرفیت این اتاق تکمیل است (حداکثر ۴ نفر).' });
        return;
      }
      const name = sanitizeRoomText(msg.name, 18, `بازیکن ${slot}`);
      const heroId = VALID_HEROES.has(msg.heroId as HeroId) ? (msg.heroId as HeroId) : 'iron';
      const player: P2pPlayer = {
        id: makeRandomId(),
        name,
        slot,
        heroId,
        ready: true,
        connected: true,
        conn,
        msgCount: 0,
        msgWindowStart: Date.now(),
      };
      this.p2pPlayers.push(player);
      playerRef.current = player;
      this.p2pBroadcastLobby();
      for (const c of this.p2pChatHistory.slice(-20)) {
        this.p2pSendTo(player, { type: 'room:chat', message: c });
      }
      this.p2pPushSystemChat(`${name} وارد اتاق شد!`);
      return;
    }

    const activePlayer = playerRef.current;
    if (!activePlayer) return;

    if (msg.type === 'room:leave') {
      const idx = this.p2pPlayers.indexOf(activePlayer);
      if (idx >= 0) this.p2pPlayers.splice(idx, 1);
      this.p2pPushSystemChat(`${activePlayer.name} اتاق را ترک کرد.`);
      this.p2pBroadcastLobby();
      return;
    }

    if (msg.type === 'room:update') {
      if (typeof msg.heroId === 'string' && VALID_HEROES.has(msg.heroId as HeroId)) {
        activePlayer.heroId = msg.heroId as HeroId;
      }
      if (typeof msg.ready === 'boolean') {
        activePlayer.ready = msg.ready;
      }
      if (activePlayer.id === this.p2pHostId && this.p2pPhase === 'lobby') {
        if (VALID_MAPS.has(msg.mapId as MapId)) this.p2pMapId = msg.mapId as MapId;
        if (VALID_DIFFS.has(msg.difficulty as Difficulty)) this.p2pDifficulty = msg.difficulty as Difficulty;
      }
      this.p2pBroadcastLobby();
      return;
    }

    if (msg.type === 'room:start') {
      if (activePlayer.id !== this.p2pHostId) {
        this.p2pSendTo(activePlayer, { type: 'error', message: 'فقط میزبان می‌تواند بازی را شروع کند.' });
        return;
      }
      this.p2pStartMatch();
      return;
    }

    if (msg.type === 'game:action') {
      this.p2pHandleActionFrom(activePlayer, msg.action);
    }
  }

  private async createP2pRoom(
    name: string,
    heroId: HeroId,
    mapId: MapId,
    difficulty: Difficulty,
    attempt = 0
  ): Promise<void> {
    this.cleanupP2p();
    this.transport = 'p2p';
    const code = generateRoomCode();
    const safeName = sanitizeRoomText(name, 18, 'فرمانده');
    const safeHero = VALID_HEROES.has(heroId) ? heroId : 'iron';
    const safeMap = VALID_MAPS.has(mapId) ? mapId : 'river';
    const safeDiff = VALID_DIFFS.has(difficulty) ? difficulty : 'normal';

    return new Promise((resolve, reject) => {
      const peer = new Peer(`${P2P_PREFIX}${code}`, PEER_OPTIONS);
      this.peer = peer;
      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.cleanupP2p();
          const msg = 'اتصال به شبکه آنلاین زمان‌بر شد. اینترنت خود را بررسی کنید و دوباره تلاش کنید.';
          this.handlers.onError?.(msg);
          reject(new Error(msg));
        }
      }, 12_000);

      this.attachVisibilityReconnect(peer);

      peer.on('open', () => {
        this.p2pReconnectAttempts = 0;
        this.clearP2pReconnectTimer();
        this.connected = true;
        this.handlers.onStatus?.(true);
        if (settled) {
          // Silently reconnected to signaling after transient drop or tab switch
          this.handlers.onError?.('');
          return;
        }
        settled = true;
        window.clearTimeout(timeout);
        const hostId = makeRandomId();
        const hostPlayer: P2pPlayer = {
          id: hostId,
          name: safeName,
          slot: 1,
          heroId: safeHero,
          ready: true,
          connected: true,
          conn: null,
          msgCount: 0,
          msgWindowStart: Date.now(),
        };
        this.p2pIsHost = true;
        this.p2pHostId = hostId;
        this.p2pMapId = safeMap;
        this.p2pDifficulty = safeDiff;
        this.p2pPhase = 'lobby';
        this.p2pSeed = Math.floor(Math.random() * 900000) + 1000;
        this.p2pPlayers = [hostPlayer];
        this.activeRoomCode = code;
        this.myPlayerId = hostId;
        this.mySlot = 1;
        this.handlers.onError?.('');
        this.p2pBroadcastLobby();
        this.p2pPushSystemChat(`${safeName} اتاق ${code} را ساخت.`);
        resolve();
      });

      peer.on('connection', (conn) => {
        const playerRef: { current: P2pPlayer | null } = { current: null };
        conn.on('data', (raw) => {
          this.p2pHandleHostMessage(conn, playerRef, raw);
        });
        conn.on('close', () => {
          if (playerRef.current) {
            playerRef.current.connected = false;
            playerRef.current.conn = null;
            this.p2pBroadcastLobby();
          }
        });
      });

      peer.on('disconnected', () => {
        if (this.peer === peer && this.shouldReconnect) {
          this.connected = false;
          this.handlers.onStatus?.(false);
          this.scheduleP2pReconnect(peer);
        }
      });

      peer.on('error', (err) => {
        const type = (err as { type?: string } | null)?.type || '';
        const action = classifyP2pError(type, settled, attempt);
        if (action === 'retry-id') {
          settled = true;
          window.clearTimeout(timeout);
          this.createP2pRoom(name, heroId, mapId, difficulty, attempt + 1).then(resolve, reject);
          return;
        }
        if (action === 'reconnect') {
          this.scheduleP2pReconnect(peer);
          return;
        }
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          this.cleanupP2p();
          const msg = this.formatP2pError(err);
          this.handlers.onError?.(msg);
          reject(new Error(msg));
        } else {
          this.handlers.onError?.(this.formatP2pError(err));
        }
      });
    });
  }

  private async joinP2pRoom(code: string, name: string, heroId: HeroId): Promise<void> {
    const cleanCode = extractRoomCode(code);
    if (!ROOM_CODE_RE.test(cleanCode)) {
      const msg = 'کد اتاق باید ۴ حرف یا عدد باشد.';
      this.handlers.onError?.(msg);
      throw new Error(msg);
    }

    this.cleanupP2p();
    this.transport = 'p2p';
    const safeName = sanitizeRoomText(name, 18, 'فرمانده');
    const safeHero = VALID_HEROES.has(heroId) ? heroId : 'iron';

    return new Promise((resolve, reject) => {
      const peer = new Peer(PEER_OPTIONS);
      this.peer = peer;
      let settled = false;
      let connAttempted = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.cleanupP2p();
          const msg = connAttempted
            ? 'اتصال مستقیم به میزبان مسدود شد (محدودیت شبکه/فایروال). بهتر است هر دو با یک لینک مشترک سرور بازی کنید.'
            : 'اتاق پیدا نشد یا پاسخ نداد. کد اتاق و آنلاین بودن میزبان را بررسی کنید.';
          this.handlers.onError?.(msg);
          reject(new Error(msg));
        }
      }, 15_000);

      peer.on('open', () => {
        if (this.hostConn) return; // signaling reconnected; direct DataChannel is already active
        connAttempted = true;
        const conn = peer.connect(`${P2P_PREFIX}${cleanCode}`, {
          reliable: true,
          serialization: 'json',
        });
        this.hostConn = conn;

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          this.connected = true;
          this.activeRoomCode = cleanCode;
          this.handlers.onStatus?.(true);
          this.handlers.onError?.('');
          conn.send({
            type: 'room:join',
            code: cleanCode,
            name: safeName,
            heroId: safeHero,
          });
          resolve();
        });

        conn.on('data', (raw) => {
          if (raw && typeof raw === 'object') {
            this.handleInboundMessage(raw as Record<string, unknown>);
          }
        });

        conn.on('close', () => {
          this.connected = false;
          this.handlers.onStatus?.(false);
          if (this.shouldReconnect && this.activeRoomCode) {
            this.handlers.onError?.('ارتباط با میزبان اتاق قطع شد.');
          }
        });

        conn.on('error', (err) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            this.cleanupP2p();
            const msg = this.formatP2pError(err);
            this.handlers.onError?.(msg);
            reject(new Error(msg));
          }
        });
      });

      peer.on('disconnected', () => {
        // Once the direct WebRTC DataChannel to the host is open, ignore signaling drops
        if (this.hostConn?.open) return;
        if (this.peer === peer && this.shouldReconnect && settled) {
          this.scheduleP2pReconnect(peer);
        }
      });

      peer.on('error', (err) => {
        const type = (err as { type?: string } | null)?.type || '';
        const action = classifyP2pError(type, settled || Boolean(this.hostConn?.open), 0);
        if (action === 'reconnect') {
          // Keep direct P2P game alive silently while signaling recovers
          return;
        }
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          this.cleanupP2p();
          const msg = this.formatP2pError(err);
          this.handlers.onError?.(msg);
          reject(new Error(msg));
        }
      });
    });
  }

  // =========================================================================
  // Unified Public API
  // =========================================================================
  private send(payload: unknown) {
    if (this.transport === 'p2p') {
      if (this.p2pIsHost) {
        const hostPlayer = this.p2pPlayers.find((p) => p.id === this.p2pHostId) ?? null;
        if (hostPlayer) {
          this.p2pHandleHostMessage(null, { current: hostPlayer }, payload);
        }
      } else if (this.hostConn && this.hostConn.open) {
        this.hostConn.send(payload);
      }
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public async createRoom(name: string, heroId: HeroId, mapId: MapId, difficulty: Difficulty) {
    this.shouldReconnect = true;
    this.activeRoomCode = null;
    this.myPlayerId = null;

    const mode = await this.resolveTransport();
    if (mode === 'ws') {
      try {
        const ws = await this.ensureSocket();
        ws.send(JSON.stringify({ type: 'room:create', name, heroId, mapId, difficulty }));
        return;
      } catch {
        // Fallback seamlessly to WebRTC P2P if /ws upgrade failed (e.g. static proxy)
        this.detectedTransport = 'p2p';
      }
    }
    await this.createP2pRoom(name, heroId, mapId, difficulty);
  }

  public async joinRoom(code: string, name: string, heroId: HeroId) {
    const cleanCode = extractRoomCode(code);
    if (!ROOM_CODE_RE.test(cleanCode)) {
      const msg = 'کد اتاق باید ۴ حرف یا عدد باشد.';
      this.handlers.onError?.(msg);
      throw new Error(msg);
    }

    this.shouldReconnect = true;
    this.activeRoomCode = null;
    this.myPlayerId = null;
    this.pendingWsJoin = null;

    const mode = await this.resolveTransport();
    if (mode === 'ws') {
      try {
        const ws = await this.ensureSocket();
        this.pendingWsJoin = { code: cleanCode, name, heroId };
        ws.send(JSON.stringify({ type: 'room:join', code: cleanCode, name, heroId }));
        return;
      } catch {
        this.pendingWsJoin = null;
        this.detectedTransport = 'p2p';
      }
    }
    await this.joinP2pRoom(cleanCode, name, heroId);
  }

  public updateLobby(opts: { heroId?: HeroId; ready?: boolean; mapId?: MapId; difficulty?: Difficulty }) {
    this.send({ type: 'room:update', ...opts });
  }

  public startMatch() {
    this.send({ type: 'room:start' });
  }

  public sendAction(action: ClientAction) {
    this.send({ type: 'game:action', action });
  }

  public sendChat(text: string) {
    this.send({ type: 'game:action', action: { type: 'chat', text } });
  }

  public leaveRoom() {
    this.shouldReconnect = false;
    this.pendingWsJoin = null;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.transport === 'p2p') {
      if (!this.p2pIsHost) {
        this.send({ type: 'room:leave' });
      }
      this.cleanupP2p();
      this.connected = false;
      this.handlers.onStatus?.(false);
    } else {
      this.send({ type: 'room:leave' });
    }
    this.activeRoomCode = null;
    this.myPlayerId = null;
  }

  public disconnect() {
    this.shouldReconnect = false;
    this.pendingWsJoin = null;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanupP2p();
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }
}
