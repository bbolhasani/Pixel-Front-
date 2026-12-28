import {
  ChatMessage,
  ClientAction,
  Difficulty,
  FactionId,
  GameSyncPayload,
  HeroId,
  MapId,
  RoomLobbyState,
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

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerHandlers;
  private reconnectTimer: number | null = null;
  private reconnectDelay = 1200;
  private shouldReconnect = false;

  public activeRoomCode: string | null = null;
  public myPlayerId: string | null = null;
  public mySlot: FactionId = 1;
  public connected = false;

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
  }

  public setHandlers(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
  }

  private isOfflineOrigin(): boolean {
    if (typeof window === 'undefined') return true;
    return (
      window.location.protocol === 'file:' ||
      window.origin === 'null' ||
      !window.location.host ||
      window.location.hostname.endsWith('.github.io')
    );
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  public async fetchNetworkInfo(): Promise<NetworkInfo | null> {
    if (this.isOfflineOrigin()) return null;
    try {
      const res = await fetch('/api/network-info');
      if (!res.ok) return null;
      return (await res.json()) as NetworkInfo;
    } catch {
      return null;
    }
  }

  private ensureSocket(): Promise<WebSocket> {
    if (this.isOfflineOrigin()) {
      const msg = 'حالت آنلاین نیازمند اجرای سرور است؛ بخش تک‌نفره به‌صورت آفلاین کاملاً فعال است.';
      this.handlers.onError?.(msg);
      return Promise.reject(new Error(msg));
    }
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

      ws.addEventListener('open', () => {
        this.connected = true;
        this.reconnectDelay = 1200;
        this.handlers.onStatus?.(true);
        // Rejoin active room after unexpected disconnect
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
          if (data.type === 'room:lobby') {
            const lobby = data.lobby as RoomLobbyState;
            this.activeRoomCode = lobby.code;
            this.myPlayerId = lobby.myId;
            this.mySlot = lobby.mySlot;
            this.handlers.onLobby?.(lobby);
          } else if (data.type === 'game:start') {
            this.activeRoomCode = data.roomCode;
            this.mySlot = data.mySlot;
            this.handlers.onGameStart?.(data);
          } else if (data.type === 'game:sync') {
            this.handlers.onGameSync?.(data.sync as GameSyncPayload);
          } else if (data.type === 'game:action') {
            this.handlers.onGameAction?.(data.fromSlot as FactionId, data.action as ClientAction);
          } else if (data.type === 'room:chat') {
            this.handlers.onChat?.(data.message as ChatMessage);
          } else if (data.type === 'error') {
            this.handlers.onError?.(String(data.message || 'خطا در ارتباط'));
          }
        } catch {
          // ignore malformed messages
        }
      });

      ws.addEventListener('close', () => {
        this.connected = false;
        this.handlers.onStatus?.(false);
        if (this.shouldReconnect && this.activeRoomCode) {
          this.scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        this.handlers.onError?.('خطا در اتصال به سرور بازی.');
        reject(new Error('WebSocket failed'));
      });
    });
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureSocket().catch(() => {
        this.reconnectDelay = Math.min(8000, this.reconnectDelay * 1.6);
        if (this.shouldReconnect && this.activeRoomCode) {
          this.scheduleReconnect();
        }
      });
    }, this.reconnectDelay);
  }

  private send(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public async createRoom(name: string, heroId: HeroId, mapId: MapId, difficulty: Difficulty) {
    this.shouldReconnect = true;
    this.activeRoomCode = null;
    this.myPlayerId = null;
    const ws = await this.ensureSocket();
    ws.send(JSON.stringify({ type: 'room:create', name, heroId, mapId, difficulty }));
  }

  public async joinRoom(code: string, name: string, heroId: HeroId) {
    this.shouldReconnect = true;
    this.activeRoomCode = null;
    this.myPlayerId = null;
    const ws = await this.ensureSocket();
    ws.send(JSON.stringify({ type: 'room:join', code: code.toUpperCase(), name, heroId }));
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
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.send({ type: 'room:leave' });
    this.activeRoomCode = null;
    this.myPlayerId = null;
  }

  public disconnect() {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }
}
