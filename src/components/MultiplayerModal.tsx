import React, { useEffect, useState } from 'react';
import { Check, Copy, Link2, LogOut, Radio, Wifi, X } from 'lucide-react';
import {
  DIFFICULTY_OPTIONS,
  Difficulty,
  FACTIONS,
  HERO_LIST,
  HEROES,
  HeroId,
  MAP_OPTIONS,
  MapId,
  PLAYABLE_FACTIONS,
  RoomLobbyState,
} from '../game/types';
import { NetworkInfo } from '../game/multiplayer';
import { HeroPortrait } from './HeroPortrait';
import { PxUsers } from './PixelIcons';

interface MultiplayerModalProps {
  open: boolean;
  initialCode?: string;
  initialHeroId: HeroId;
  initialMapId: MapId;
  initialDifficulty: Difficulty;
  connected: boolean;
  lobby: RoomLobbyState | null;
  networkInfo: NetworkInfo | null;
  error: string | null;
  onClose: () => void;
  onCreateRoom: (name: string, heroId: HeroId, mapId: MapId, difficulty: Difficulty) => void;
  onJoinRoom: (code: string, name: string, heroId: HeroId) => void;
  onUpdateLobby: (opts: {
    heroId?: HeroId;
    ready?: boolean;
    mapId?: MapId;
    difficulty?: Difficulty;
  }) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onClearError: () => void;
}

const NAME_STORAGE_KEY = 'openbattle_mp_name';

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  open,
  initialCode = '',
  initialHeroId,
  initialMapId,
  initialDifficulty,
  connected,
  lobby,
  networkInfo,
  error,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onUpdateLobby,
  onStartMatch,
  onLeaveRoom,
  onClearError,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>(initialCode ? 'join' : 'create');
  const [name, setName] = useState<string>(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || 'فرمانده';
    } catch {
      return 'فرمانده';
    }
  });
  const [roomCode, setRoomCode] = useState<string>(initialCode.toUpperCase());
  const [selectedHero, setSelectedHero] = useState<HeroId>(initialHeroId);
  const [selectedMap, setSelectedMap] = useState<MapId>(initialMapId);
  const [selectedDiff, setSelectedDiff] = useState<Difficulty>(initialDifficulty);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (initialCode) {
      setRoomCode(initialCode.toUpperCase());
      setTab('join');
    }
  }, [initialCode]);

  useEffect(() => {
    setSelectedHero(initialHeroId);
  }, [initialHeroId]);

  if (!open) return null;

  const saveName = (v: string) => {
    setName(v);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, v);
    } catch {
      // ignore storage errors
    }
  };

  const copyText = (text: string, key: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopiedKey(key);
          window.setTimeout(() => setCopiedKey(null), 1800);
        })
        .catch(() => {});
    }
  };

  const myPlayer = lobby?.players.find((p) => p.id === lobby.myId) ?? null;
  const isHost = Boolean(lobby && lobby.hostId === lobby.myId);
  const canShareUrl =
    typeof window !== 'undefined' &&
    window.location.protocol !== 'file:' &&
    Boolean(window.location.host);
  const shareUrl =
    lobby && canShareUrl
      ? `${window.location.origin}${window.location.pathname}?room=${lobby.code}`
      : '';
  const primaryLanUrl =
    lobby && networkInfo?.lanUrls?.[0] ? `${networkInfo.lanUrls[0]}/?room=${lobby.code}` : '';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 pixel-scrim"
      data-testid="multiplayer-modal"
    >
      <div className="tactical-panel pixel-rivets w-full max-w-lg p-3.5 sm:p-5 flex flex-col gap-3 sm:gap-3.5 max-h-[92dvh] overflow-y-auto px-scroll text-right">
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#3f2631] pb-2.5">
          <div className="flex items-center gap-2.5">
            <div className="pixel-inset w-9 h-9 flex items-center justify-center shrink-0">
              <PxUsers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white stroke-text leading-tight">
                {lobby ? `اتاق نبرد · ${lobby.code}` : 'بازی با دوست (آنلاین و شبکه)'}
              </h2>
              <p className="text-[11px] text-slate-300">
                {lobby
                  ? 'لینک یا کد اتاق را برای دوستان خود بفرستید'
                  : 'با یک اینترنت یا وای‌فای مشترک تا ۴ نفر همزمان بازی کنید'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {lobby && (
              <span
                className={`flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-bold border-2 border-[#3f2631] ${
                  connected ? 'bg-[#1d3b26] text-[#63c74d]' : 'bg-[#4a1c24] text-rose-300'
                }`}
              >
                <span
                  className={`w-2 h-2 border border-[#1a1116] ${
                    connected ? 'bg-[#63c74d]' : 'bg-[#e43b44]'
                  }`}
                />
                {connected ? 'متصل' : 'قطع'}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="tactical-btn w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-[#1b2f43] text-slate-200 hover:bg-[#274058] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#4a1c24] border-2 border-[#e43b44] text-xs font-bold text-rose-100">
            <span>{error}</span>
            <button
              type="button"
              onClick={onClearError}
              className="text-rose-200 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* VIEW 1: Create / Join Room */}
        {!lobby && (
          <div className="flex flex-col gap-3">
            {/* Tabs */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="mp-tab-create"
                onClick={() => {
                  setTab('create');
                  onClearError();
                }}
                className={`tactical-btn py-2 text-xs font-extrabold cursor-pointer ${
                  tab === 'create'
                    ? 'bg-[#008fd0] text-white px-active-ring'
                    : 'bg-[#152536] text-slate-300 hover:bg-[#1e354d]'
                }`}
              >
                ساخت اتاق جدید
              </button>
              <button
                type="button"
                data-testid="mp-tab-join"
                onClick={() => {
                  setTab('join');
                  onClearError();
                }}
                className={`tactical-btn py-2 text-xs font-extrabold cursor-pointer ${
                  tab === 'join'
                    ? 'bg-[#feae34] text-[#26161d] px-active-ring'
                    : 'bg-[#152536] text-slate-300 hover:bg-[#1e354d]'
                }`}
              >
                ورود با کد اتاق
              </button>
            </div>

            {/* Player Name */}
            <div className="flex flex-col gap-1">
              <label htmlFor="mp-player-name" className="text-xs font-semibold text-slate-300">
                نام فرمانده شما
              </label>
              <input
                id="mp-player-name"
                data-testid="mp-name-input"
                type="text"
                maxLength={18}
                value={name}
                onChange={(e) => saveName(e.target.value)}
                placeholder="مثلاً: آریا"
                className="pixel-inset w-full px-3 py-2 text-sm text-white font-bold focus:outline-none focus:border-[#00a8f0]"
              />
            </div>

            {tab === 'join' && (
              <div className="flex flex-col gap-1">
                <label htmlFor="mp-room-code" className="text-xs font-semibold text-slate-300">
                  کد ۴ کاراکتری اتاق
                </label>
                <input
                  id="mp-room-code"
                  data-testid="mp-code-input"
                  type="text"
                  maxLength={4}
                  dir="ltr"
                  value={roomCode}
                  onChange={(e) =>
                    setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))
                  }
                  placeholder="ABCD"
                  className="pixel-inset w-full px-3 py-2 text-center font-num text-2xl font-bold tracking-[0.28em] text-[#feae34] focus:outline-none focus:border-[#feae34]"
                />
              </div>
            )}

            {/* Hero Selection */}
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-300">انتخاب قهرمان</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {HERO_LIST.map((h) => {
                  const active = selectedHero === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setSelectedHero(h.id)}
                      className={`tactical-btn px-2 py-2 text-center cursor-pointer flex flex-col items-center gap-1 ${
                        active
                          ? 'bg-[#1c3e5c] text-white px-active-ring'
                          : 'bg-[#142333] text-slate-300 hover:bg-[#1b3045]'
                      }`}
                      style={{ borderColor: active ? h.accentHex : '#1a1116' }}
                    >
                      <HeroPortrait heroId={h.id} className="w-9 h-9 border border-[#3f2631]" />
                      <span
                        className="text-[11px] font-bold"
                        style={{ color: active ? h.accentHex : undefined }}
                      >
                        {h.name}
                      </span>
                      <span className="text-[9px] text-slate-300">{h.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {tab === 'create' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-slate-300">نقشه</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MAP_OPTIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMap(m.id)}
                        className={`tactical-btn px-1.5 py-1.5 text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                          selectedMap === m.id
                            ? 'bg-[#008fd0] text-white'
                            : 'bg-[#142333] text-slate-300'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-slate-300">سختی ربات‌ها</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DIFFICULTY_OPTIONS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setSelectedDiff(d.id)}
                        className={`tactical-btn px-1.5 py-1.5 text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                          selectedDiff === d.id
                            ? 'bg-[#feae34] text-[#26161d]'
                            : 'bg-[#142333] text-slate-300'
                        }`}
                      >
                        {d.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Submit */}
            {tab === 'create' ? (
              <button
                type="button"
                data-testid="mp-create-btn"
                onClick={() =>
                  onCreateRoom(name.trim() || 'فرمانده', selectedHero, selectedMap, selectedDiff)
                }
                className="tactical-btn w-full bg-[#63c74d] hover:bg-[#72d65c] text-[#11240e] font-extrabold text-base py-2.5 cursor-pointer"
              >
                ساخت اتاق و دریافت کد دعوت
              </button>
            ) : (
              <button
                type="button"
                data-testid="mp-join-btn"
                disabled={roomCode.length !== 4}
                onClick={() => onJoinRoom(roomCode, name.trim() || 'فرمانده', selectedHero)}
                className={`tactical-btn w-full font-extrabold text-base py-2.5 ${
                  roomCode.length === 4
                    ? 'bg-[#feae34] hover:bg-[#ffc057] text-[#26161d] cursor-pointer'
                    : 'bg-[#26313d] text-slate-400 cursor-not-allowed'
                }`}
              >
                ورود به اتاق {roomCode ? `(${roomCode})` : ''}
              </button>
            )}

            {networkInfo?.lanUrls?.[0] && (
              <div className="pixel-inset flex items-center gap-2 text-[10px] text-sky-200/90 px-2.5 py-1.5">
                <Wifi className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                <span className="truncate">
                  آدرس شبکه محلی (وای‌فای مشترک):{' '}
                  <span dir="ltr" className="font-pixel-mono text-white">
                    {networkInfo.lanUrls[0]}
                  </span>
                </span>
              </div>
            )}
          </div>
        )}

        {/* VIEW 2: Active Lobby */}
        {lobby && (
          <div className="flex flex-col gap-3">
            {/* Shareable Room Code & Links */}
            <div className="pixel-inset p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] text-slate-300 font-semibold">کد دعوت اتاق</div>
                  <div
                    className="font-num text-2xl font-bold tracking-[0.22em] text-[#feae34]"
                    dir="ltr"
                    data-testid="mp-lobby-code"
                  >
                    {lobby.code}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(lobby.code, 'code')}
                    className="tactical-btn px-2.5 py-1.5 bg-[#1b2f43] hover:bg-[#2a455e] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-[#63c74d]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'code' ? 'کپی شد' : 'کپی کد'}
                  </button>
                  {shareUrl && (
                    <button
                      type="button"
                      data-testid="mp-copy-link-btn"
                      onClick={() => copyText(shareUrl, 'link')}
                      className="tactical-btn px-2.5 py-1.5 bg-[#008fd0] hover:bg-[#19abeb] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'link' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === 'link' ? 'کپی شد!' : 'لینک دعوت'}
                    </button>
                  )}
                </div>
              </div>

              {primaryLanUrl && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t-2 border-[#3f2631] text-[10px]">
                  <div className="flex items-center gap-1.5 text-sky-200 truncate min-w-0">
                    <Wifi className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                    <span className="truncate">
                      وای‌فای مشترک:{' '}
                      <span dir="ltr" className="font-pixel-mono text-white">
                        {primaryLanUrl}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(primaryLanUrl, 'lan')}
                    className="tactical-btn px-2 py-0.5 bg-[#1b2f43] text-sky-200 font-bold cursor-pointer shrink-0"
                  >
                    {copiedKey === 'lan' ? 'کپی شد' : 'کپی'}
                  </button>
                </div>
              )}
            </div>

            {/* 4-Slot Roster */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-testid="mp-roster">
              {PLAYABLE_FACTIONS.map((slot) => {
                const p = lobby.players.find((pl) => pl.slot === slot);
                const def = FACTIONS[slot];
                const isMe = p?.id === lobby.myId;
                return (
                  <div
                    key={slot}
                    className="pixel-inset p-2.5 flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: p ? 'rgba(26, 46, 64, 0.94)' : 'rgba(16, 28, 40, 0.72)',
                      borderColor: isMe ? '#feae34' : p ? def.borderHex : '#3f2631',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {p ? (
                        <HeroPortrait
                          heroId={p.heroId}
                          className="w-8 h-8 border-2 shrink-0"
                        />
                      ) : (
                        <span
                          className="w-3.5 h-3.5 border border-[#1a1116] shrink-0"
                          style={{
                            backgroundColor: def.borderHex,
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45)',
                          }}
                        />
                      )}
                      <div className="flex flex-col leading-tight min-w-0">
                        <span className="text-xs font-extrabold text-white truncate">
                          {p ? p.name : 'ربات هوشمند'}
                          {p?.isHost ? ' (میزبان)' : ''}
                          {isMe ? ' · شما' : ''}
                        </span>
                        <span className="text-[10px] text-slate-300 truncate">
                          {p
                            ? HEROES[p.heroId].name
                            : `${def.shortName} · ${def.archetypeLabel || 'خودکار'}`}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-1">
                      {p ? (
                        <span
                          className={`px-1.5 py-0.5 text-[9px] font-bold border border-[#1a1116] ${
                            !p.connected
                              ? 'bg-[#4a1c24] text-rose-200'
                              : p.ready || p.isHost
                              ? 'bg-[#1d3b26] text-[#63c74d]'
                              : 'bg-[#26313d] text-slate-300'
                          }`}
                        >
                          {!p.connected
                            ? 'آفلاین'
                            : p.isHost
                            ? 'میزبان'
                            : p.ready
                            ? 'آماده'
                            : 'منتظر'}
                        </span>
                      ) : (
                        <Radio className="w-3.5 h-3.5 text-slate-500" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Per-player Hero Switch */}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-300">تغییر فرمانده شما</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {HERO_LIST.map((h) => {
                  const active = myPlayer?.heroId === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onUpdateLobby({ heroId: h.id })}
                      className={`tactical-btn px-1.5 py-1.5 text-[10px] font-bold cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
                        active
                          ? 'bg-[#1c3e5c] text-white px-active-ring'
                          : 'bg-[#142333] text-slate-300 hover:bg-[#1b3045]'
                      }`}
                      style={{ borderColor: active ? h.accentHex : '#1a1116' }}
                    >
                      <HeroPortrait heroId={h.id} className="w-5 h-5 border border-[#3f2631] shrink-0" />
                      <span>{h.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Host Controls: Map & Difficulty */}
            {isHost ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-slate-300">نقشه اتاق</span>
                  <div className="grid grid-cols-3 gap-1">
                    {MAP_OPTIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateLobby({ mapId: m.id })}
                        className={`tactical-btn px-1.5 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                          lobby.mapId === m.id
                            ? 'bg-[#008fd0] text-white'
                            : 'bg-[#142333] text-slate-300'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold text-slate-300">
                    سختی ربات‌های جایگزین
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {DIFFICULTY_OPTIONS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onUpdateLobby({ difficulty: d.id })}
                        className={`tactical-btn px-1.5 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                          lobby.difficulty === d.id
                            ? 'bg-[#feae34] text-[#26161d]'
                            : 'bg-[#142333] text-slate-300'
                        }`}
                      >
                        {d.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="pixel-inset text-[11px] text-slate-300 text-center py-1.5 px-2">
                نقشه:{' '}
                <strong className="text-white">
                  {MAP_OPTIONS.find((m) => m.id === lobby.mapId)?.name}
                </strong>{' '}
                · منتظر شروع بازی توسط میزبان
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-2 pt-1">
              {isHost ? (
                <button
                  type="button"
                  data-testid="mp-start-btn"
                  onClick={onStartMatch}
                  className="tactical-btn flex-1 bg-[#63c74d] hover:bg-[#72d65c] text-[#11240e] font-extrabold text-base py-2.5 cursor-pointer"
                >
                  شروع نبرد مشترک ({lobby.players.length}/4)
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="mp-ready-btn"
                  onClick={() => onUpdateLobby({ ready: !myPlayer?.ready })}
                  className={`tactical-btn flex-1 font-extrabold text-base py-2.5 cursor-pointer ${
                    myPlayer?.ready
                      ? 'bg-[#63c74d] text-[#11240e]'
                      : 'bg-[#feae34] text-[#26161d]'
                  }`}
                >
                  {myPlayer?.ready ? 'آماده نبرد (لغو)' : 'اعلام آمادگی'}
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveRoom}
                className="tactical-btn px-3 py-2.5 bg-[#4a1c24] hover:bg-[#622630] text-rose-100 font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                خروج
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
