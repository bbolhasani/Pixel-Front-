import React, { useEffect, useRef, useState } from 'react';
import { HeroSelect } from './components/HeroSelect';
import { Hud, HudIconUrls } from './components/Hud';
import { LoadingScreen } from './components/LoadingScreen';
import { StatusModals } from './components/Modals';
import { MultiplayerModal } from './components/MultiplayerModal';
import { TitleScreen } from './components/TitleScreen';
import { sound } from './game/audio';
import { GameEngine } from './game/engine';
import { MultiplayerClient, NetworkInfo } from './game/multiplayer';
import { GameRenderer } from './game/renderer';
import { loadSpriteAtlas } from './game/sprites';
import {
  AircraftType,
  BombType,
  BuildingType,
  ChatMessage,
  ClientAction,
  DefenseType,
  DeployMode,
  Difficulty,
  FactionId,
  GameSnapshot,
  HEROES,
  HeroId,
  MAP_HEIGHT,
  MAP_WIDTH,
  MapId,
  RoomLobbyState,
  TechId,
  ToolMode,
} from './game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const dragRef = useRef<{
    active: boolean;
    lastX: number;
    lastY: number;
    moved: boolean;
    paintingWall?: boolean;
    lastWallKey?: string;
  }>({
    active: false,
    lastX: 0,
    lastY: 0,
    moved: false,
    paintingWall: false,
    lastWallKey: '',
  });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const hadMultiTouchRef = useRef<boolean>(false);
  const lastSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const keysRef = useRef<Set<string>>(new Set());

  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [icons, setIcons] = useState<HudIconUrls | null>(null);
  const [loadProgress, setLoadProgress] = useState(14);
  const [loadStatus, setLoadStatus] = useState('در حال آماده‌سازی میدان نبرد...');
  const [loadDone, setLoadDone] = useState(false);
  const [showMpModal, setShowMpModal] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [mpConnected, setMpConnected] = useState(false);
  const [lobbyState, setLobbyState] = useState<RoomLobbyState | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [wallEraseMode, setWallEraseMode] = useState(false);
  const [garrisonRecallMode, setGarrisonRecallMode] = useState(false);
  const wallEraseRef = useRef(false);
  const garrisonRecallRef = useRef(false);

  const [orientationPref, setOrientationPref] = useState<'auto' | 'portrait' | 'landscape'>(() => {
    try {
      const saved = localStorage.getItem('openbattle_orientation');
      if (saved === 'portrait' || saved === 'landscape') return saved;
    } catch {
      // ignore storage errors
    }
    return 'auto';
  });
  const [winSize, setWinSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const syncWin = () => setWinSize({ w: window.innerWidth, h: window.innerHeight });
    syncWin();
    window.addEventListener('resize', syncWin);
    const ori = window.screen?.orientation;
    ori?.addEventListener?.('change', syncWin);
    return () => {
      window.removeEventListener('resize', syncWin);
      ori?.removeEventListener?.('change', syncWin);
    };
  }, []);

  const naturalLandscape = winSize.w >= winSize.h;
  const isMobileHardware = Math.min(winSize.w, winSize.h) < 700;
  const isEffectiveLandscape =
    orientationPref === 'landscape'
      ? true
      : orientationPref === 'portrait'
      ? false
      : naturalLandscape;
  const isRotated90 = isMobileHardware && isEffectiveLandscape !== naturalLandscape;
  const isFramedPortrait = !isMobileHardware && !isEffectiveLandscape && naturalLandscape;
  const effectiveWidth = isRotated90
    ? winSize.h
    : isFramedPortrait
    ? Math.round(Math.min(460, winSize.h * 0.56))
    : winSize.w;
  const effectiveHeight = isRotated90 ? winSize.w : winSize.h;

  const isRotatedRef = useRef(isRotated90);
  useEffect(() => {
    isRotatedRef.current = isRotated90;
    rendererRef.current?.setRotated90(isRotated90);
  }, [isRotated90]);

  useEffect(() => {
    wallEraseRef.current = wallEraseMode;
  }, [wallEraseMode]);

  useEffect(() => {
    garrisonRecallRef.current = garrisonRecallMode;
  }, [garrisonRecallMode]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setMinimapCanvas(minimapRef.current);
    }
  }, [snapshot?.phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GameEngine();
    const renderer = new GameRenderer(canvas, engine);
    engineRef.current = engine;
    rendererRef.current = renderer;

    const applyRemoteAction = (fromSlot: FactionId, action: ClientAction) => {
      switch (action.type) {
        case 'attack':
          engine.launchAttack(fromSlot, action.tx, action.ty, action.ratio);
          if (fromSlot === engine.localFactionId) sound.playAttack();
          break;
        case 'deploy':
          engine.dispatchTroops(fromSlot, action.tx, action.ty, action.ratio, action.mode, action.aircraftType);
          if (fromSlot === engine.localFactionId) sound.playDeploy(action.mode);
          break;
        case 'garrison':
          engine.deployGarrison(fromSlot, action.tx, action.ty, action.ratio);
          break;
        case 'recallGarrison': {
          const tile = engine.tiles[action.ty * MAP_WIDTH + action.tx];
          if (tile && tile.owner === fromSlot && tile.garrisonTroops > 0) {
            const ret = Math.round(tile.garrisonTroops);
            engine.factions[fromSlot].troops = Math.min(
              engine.factions[fromSlot].maxTroops,
              engine.factions[fromSlot].troops + ret
            );
            tile.garrisonTroops = 0;
          }
          break;
        }
        case 'build':
          engine.buildStructure(fromSlot, action.tx, action.ty, action.building, action.defenseType);
          break;
        case 'wall':
          engine.buildWall(fromSlot, action.tx, action.ty);
          break;
        case 'removeWall':
          engine.removeWall(fromSlot, action.tx, action.ty);
          break;
        case 'missile':
          engine.launchMissile(fromSlot, action.tx, action.ty, action.count, action.bombType);
          break;
        case 'ability':
          engine.triggerHeroAbilityFor(fromSlot);
          break;
        case 'tech':
          engine.unlockTech(action.techId, fromSlot);
          break;
        case 'ally':
          engine.toggleAllianceFor(fromSlot, action.targetId);
          break;
        case 'ping':
          engine.addPing(fromSlot, action.tx, action.ty, action.label || '');
          sound.playPing();
          break;
        case 'chat':
          break;
      }
      setSnapshot(engine.getSnapshot());
    };

    const mp = new MultiplayerClient({
      onStatus: (connected) => setMpConnected(connected),
      onLobby: (lobby) => {
        setLobbyState(lobby);
        setMpError(null);
      },
      onGameStart: (payload) => {
        setChatMessages([]);
        engine.startMultiplayerMatch({
          roomCode: payload.roomCode,
          mapId: payload.mapId,
          difficulty: payload.difficulty,
          seed: payload.seed,
          mySlot: payload.mySlot,
          players: payload.players,
        });
        engine.applySyncPayload(payload.sync);
        setShowMpModal(false);
        setMpError(null);
        renderer.focusMatchStart();
        setSnapshot(engine.getSnapshot());
      },
      onGameSync: (sync) => {
        engine.applySyncPayload(sync);
        setSnapshot(engine.getSnapshot());
      },
      onGameAction: (fromSlot, action) => {
        applyRemoteAction(fromSlot, action);
      },
      onChat: (msg) => {
        setChatMessages((prev) => [...prev.slice(-39), msg]);
        if (!msg.isSystem) sound.playPing();
      },
      onError: (message) => {
        setMpError(message);
      },
    });
    mpRef.current = mp;
    mp.fetchNetworkInfo().then((info) => {
      if (info) setNetworkInfo(info);
    });

    // Support ?autostart=1 and ?room=CODE invite links
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && /^[A-Za-z0-9]{4}$/.test(roomParam)) {
      setInviteCode(roomParam.toUpperCase());
      setShowMpModal(true);
      document.body.dataset.state = 'title';
    } else if (params.get('autostart') === '1') {
      engine.startGame();
      renderer.focusMatchStart();
    } else {
      document.body.dataset.state = 'title';
    }

    setSnapshot(engine.getSnapshot());

    engine.onPhaseChange = () => {
      setSnapshot(engine.getSnapshot());
    };

    // Load user sprite sheet atlas with live progress & smooth loader dismissal
    const bootStartedAt = performance.now();
    const minShowMs = params.get('autostart') === '1' ? 220 : 420;
    let finishTimer = 0;
    const finishBoot = () => {
      setLoadProgress(100);
      setLoadStatus('آماده نبرد!');
      const elapsed = performance.now() - bootStartedAt;
      const wait = Math.max(0, minShowMs - elapsed);
      finishTimer = window.setTimeout(() => setLoadDone(true), wait);
    };
    loadSpriteAtlas((pct, label) => {
      setLoadProgress(pct);
      setLoadStatus(label);
    })
      .then((atlas) => {
        renderer.setAtlas(atlas);
        setIcons(atlas.iconDataUrls);
        finishBoot();
      })
      .catch(() => {
        // Fallback flat shapes remain playable if atlas fails
        finishBoot();
      });

    // ResizeObserver for crisp viewport scaling (preserves user zoom/pan during mobile bar jitter)
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width);
        const h = Math.round(entry.contentRect.height);
        const prev = lastSizeRef.current;
        const orientationChanged =
          prev.w === 0 || Math.abs(prev.w - w) > 80 || (prev.w > prev.h) !== (w > h);
        lastSizeRef.current = { w, h };
        renderer.resize(w, h);
        if (orientationChanged) {
          if (engine.phase === 'playing') renderer.focusMatchStart();
          else renderer.fitMapToView();
        }
      }
    });
    ro.observe(canvas);

    // Keyboard controls
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const code = e.code;

      if (engine.phase === 'title' && (code === 'Enter' || code === 'Space')) {
        if (document.querySelector('[data-testid="multiplayer-modal"]')) return;
        e.preventDefault();
        engine.startGame();
        renderer.focusMatchStart();
        setSnapshot(engine.getSnapshot());
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (!engine.isMultiplayer && (engine.phase === 'playing' || engine.phase === 'paused')) {
          e.preventDefault();
          engine.togglePause();
          setSnapshot(engine.getSnapshot());
        }
        return;
      }

      if (code === 'KeyM') {
        sound.toggleMute();
        setSnapshot(engine.getSnapshot());
        return;
      }

      if (engine.phase === 'playing') {
        if (code === 'KeyQ') { engine.setTool('attack'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyU') { engine.setTool('deploy'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyX') { engine.setTool('garrison'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyL') { engine.setTool('wall'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyC') { engine.setTool('city'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyE') { engine.setTool('factory'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyB') { engine.setTool('barracks'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyK') { engine.setTool('airport'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyR') { engine.setTool('defense'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyT') { engine.setTool('port'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyY') { engine.setTool('silo'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyF') { engine.setTool('missile'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyG') { engine.setTool('ally'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyZ') { engine.setTool('ping'); setSnapshot(engine.getSnapshot()); }
        else if (code === 'KeyV') {
          if (engine.isMultiplayer) {
            mp.sendAction({ type: 'ability' });
          } else {
            engine.triggerHeroAbility();
            setSnapshot(engine.getSnapshot());
          }
        }
        else if (code === 'KeyH') {
          const myHq = engine.factions[engine.localFactionId];
          renderer.centerOnTile(myHq.hqX, myHq.hqY);
        }
        else if (code === 'Digit1' || code === 'Numpad1') { engine.setAttackRatio(0.2); setSnapshot(engine.getSnapshot()); }
        else if (code === 'Digit2' || code === 'Numpad2') { engine.setAttackRatio(0.35); setSnapshot(engine.getSnapshot()); }
        else if (code === 'Digit3' || code === 'Numpad3') { engine.setAttackRatio(0.5); setSnapshot(engine.getSnapshot()); }
        else if (code === 'Digit4' || code === 'Numpad4') { engine.setAttackRatio(0.75); setSnapshot(engine.getSnapshot()); }
        else if (code === 'Digit5' || code === 'Numpad5') { engine.setAttackRatio(0.95); setSnapshot(engine.getSnapshot()); }
        else if (code === 'Space') {
          e.preventDefault();
          renderer.fitMapToView();
        }
      }

      keysRef.current.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
      dragRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    // Main decoupled RAF loop
    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0, rawDt));

      // Smooth keyboard camera pan (WASD / Arrow keys)
      if (engine.phase === 'playing') {
        const panSpeed = 380 * dt;
        const keys = keysRef.current;
        if (keys.has('ArrowLeft') || keys.has('KeyA')) renderer.panBy(panSpeed, 0);
        if (keys.has('ArrowRight') || keys.has('KeyD')) renderer.panBy(-panSpeed, 0);
        if (keys.has('ArrowUp') || keys.has('KeyW')) renderer.panBy(0, panSpeed);
        if (keys.has('ArrowDown') || keys.has('KeyS')) renderer.panBy(0, -panSpeed);
      }

      engine.step(dt);
      renderer.render(dt);

      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.14) {
        hudSyncAccum = 0;
        setSnapshot(engine.getSnapshot());
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(finishTimer);
      ro.disconnect();
      mp.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const tryPaintWall = (clientX: number, clientY: number) => {
    const renderer = rendererRef.current;
    const engine = engineRef.current;
    const mp = mpRef.current;
    if (!renderer || !engine || engine.phase !== 'playing') return;
    const tile = renderer.screenToTile(clientX, clientY);
    if (!tile) return;
    const key = `${tile.x},${tile.y}`;
    if (dragRef.current.lastWallKey === key) return;
    dragRef.current.lastWallKey = key;
    if (wallEraseRef.current) {
      if (engine.isMultiplayer && mp) {
        mp.sendAction({ type: 'removeWall', tx: tile.x, ty: tile.y });
      } else if (engine.removeWall(engine.localFactionId, tile.x, tile.y)) {
        setSnapshot(engine.getSnapshot());
      }
      return;
    }
    if (engine.isMultiplayer && mp) {
      mp.sendAction({ type: 'wall', tx: tile.x, ty: tile.y });
    } else {
      const ok = engine.buildWall(engine.localFactionId, tile.x, tile.y);
      if (ok) setSnapshot(engine.getSnapshot());
    }
  };

  const toLocalPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: clientX, y: clientY };
    const rect = canvas.getBoundingClientRect();
    if (isRotatedRef.current) {
      const renderer = rendererRef.current;
      const vw = renderer?.viewW || rect.height || 1;
      const vh = renderer?.viewH || rect.width || 1;
      return {
        x: ((clientY - rect.top) * vw) / Math.max(1, rect.height),
        y: ((rect.right - clientX) * vh) / Math.max(1, rect.width),
      };
    }
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const getPinchMetrics = () => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return null;
    const a = pts[0];
    const b = pts[1];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current;
    const local = toLocalPoint(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, local);

    if (pointersRef.current.size >= 2) {
      hadMultiTouchRef.current = true;
      dragRef.current.active = false;
      dragRef.current.paintingWall = false;
      pinchRef.current = getPinchMetrics();
      return;
    }

    const paintingWall = Boolean(
      e.button === 0 && engine && engine.phase === 'playing' && engine.activeTool === 'wall' && !e.altKey
    );
    dragRef.current = {
      active: true,
      lastX: local.x,
      lastY: local.y,
      moved: false,
      paintingWall,
      lastWallKey: '',
    };
    if (paintingWall) {
      tryPaintWall(e.clientX, e.clientY);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    const engine = engineRef.current;
    if (!renderer || !engine) return;

    const local = toLocalPoint(e.clientX, e.clientY);
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, local);
    }

    if (pointersRef.current.size >= 2) {
      const next = getPinchMetrics();
      const prev = pinchRef.current;
      if (next && prev) {
        const dx = next.midX - prev.midX;
        const dy = next.midY - prev.midY;
        if (dx !== 0 || dy !== 0) {
          renderer.panBy(dx, dy);
        }
        if (prev.dist > 10 && next.dist > 10) {
          renderer.zoomBy(next.dist / prev.dist, next.midX, next.midY);
        }
      }
      pinchRef.current = next;
      return;
    }

    if (e.pointerType !== 'touch') {
      const tile = renderer.screenToTile(e.clientX, e.clientY);
      engine.hoverTile = tile;
    }

    if (dragRef.current.active) {
      if (dragRef.current.paintingWall) {
        dragRef.current.moved = true;
        tryPaintWall(e.clientX, e.clientY);
        return;
      }
      const dx = local.x - dragRef.current.lastX;
      const dy = local.y - dragRef.current.lastY;
      const panThreshold = e.pointerType === 'touch' ? 9 : 6;
      if (Math.hypot(dx, dy) > panThreshold || dragRef.current.moved) {
        dragRef.current.moved = true;
        renderer.panBy(dx, dy);
        dragRef.current.lastX = local.x;
        dragRef.current.lastY = local.y;
      }
    }
  };

  const cleanupPointer = (pointerId: number) => {
    pointersRef.current.delete(pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      const wasMulti = hadMultiTouchRef.current;
      hadMultiTouchRef.current = false;
      return wasMulti;
    }
    return true;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    const engine = engineRef.current;
    const mp = mpRef.current;
    const wasMultiGesture = cleanupPointer(e.pointerId);
    const wasMoved = dragRef.current.moved;
    const wasPaintingWall = dragRef.current.paintingWall;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    dragRef.current.paintingWall = false;
    dragRef.current.lastWallKey = '';
    if (wasPaintingWall || wasMultiGesture) return;

    if (!wasMoved && e.button === 0 && renderer && engine && engine.phase === 'playing') {
      const tile = renderer.screenToTile(e.clientX, e.clientY);
      if (!tile) return;

      // Quick Alt+Click ping works in both solo & multiplayer
      if (e.altKey || engine.activeTool === 'ping') {
        if (engine.isMultiplayer && mp) {
          mp.sendAction({ type: 'ping', tx: tile.x, ty: tile.y });
        } else {
          engine.addPing(engine.localFactionId, tile.x, tile.y);
          sound.playPing();
          setSnapshot(engine.getSnapshot());
        }
        return;
      }

      if (engine.isMultiplayer && mp) {
        const me = engine.localFactionId;
        if (engine.activeTool === 'attack') {
          const ratio = e.shiftKey ? Math.max(0.55, engine.attackRatio) : engine.attackRatio;
          mp.sendAction({ type: 'attack', tx: tile.x, ty: tile.y, ratio });
        } else if (engine.activeTool === 'deploy') {
          mp.sendAction({
            type: 'deploy',
            tx: tile.x,
            ty: tile.y,
            ratio: engine.attackRatio,
            mode: engine.selectedDeployMode,
            aircraftType: engine.selectedDeployMode === 'air' ? engine.selectedAircraftType : undefined,
          });
        } else if (engine.activeTool === 'garrison') {
          if (garrisonRecallRef.current) {
            mp.sendAction({ type: 'recallGarrison', tx: tile.x, ty: tile.y });
          } else {
            mp.sendAction({ type: 'garrison', tx: tile.x, ty: tile.y, ratio: engine.attackRatio });
          }
        } else if (engine.activeTool === 'missile') {
          mp.sendAction({
            type: 'missile',
            tx: tile.x,
            ty: tile.y,
            count: engine.missileSalvo,
            bombType: engine.selectedBombType,
          });
        } else if (engine.activeTool === 'ally') {
          const targetTile = engine.tiles[tile.y * MAP_WIDTH + tile.x];
          if (targetTile && targetTile.owner > 0 && targetTile.owner !== me) {
            mp.sendAction({ type: 'ally', targetId: targetTile.owner });
          }
        } else if (engine.activeTool === 'wall') {
          mp.sendAction({ type: wallEraseRef.current ? 'removeWall' : 'wall', tx: tile.x, ty: tile.y });
        } else {
          mp.sendAction({
            type: 'build',
            tx: tile.x,
            ty: tile.y,
            building: engine.activeTool as BuildingType,
            defenseType: engine.activeTool === 'defense' ? engine.selectedDefenseType : undefined,
          });
        }
        return;
      }

      if (engine.activeTool === 'garrison' && garrisonRecallRef.current) {
        if (engine.recallGarrison(tile.x, tile.y)) sound.playBuild();
        else sound.playError();
      } else if (engine.activeTool === 'wall' && wallEraseRef.current) {
        if (engine.removeWall(engine.localFactionId, tile.x, tile.y)) sound.playBuild();
        else sound.playError();
      } else if (e.shiftKey && engine.activeTool === 'attack') {
        engine.launchAttack(engine.localFactionId, tile.x, tile.y, Math.max(0.55, engine.attackRatio));
        sound.playAttack();
      } else {
        engine.handleTileClick(tile.x, tile.y);
      }
      setSnapshot(engine.getSnapshot());
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const local = toLocalPoint(e.clientX, e.clientY);
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    renderer.zoomBy(factor, local.x, local.y);
  };

  const handleSelectMap = (mapId: MapId) => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;
    engine.loadWorld(mapId, engine.difficulty, true);
    renderer.fitMapToView();
    setSnapshot(engine.getSnapshot());
  };

  const handleSelectDifficulty = (difficulty: Difficulty) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.difficulty = difficulty;
    setSnapshot(engine.getSnapshot());
  };

  const handleStart = () => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    engine.startGame();
    renderer.focusMatchStart();
    setSnapshot(engine.getSnapshot());
  };

  const handleRestart = () => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;
    if (engine.isMultiplayer) {
      handleLeaveMultiplayer();
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur?.();
    engine.restartGame();
    renderer.focusMatchStart();
    setSnapshot(engine.getSnapshot());
  };

  const handleLeaveMultiplayer = () => {
    mpRef.current?.leaveRoom();
    setLobbyState(null);
    setChatMessages([]);
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (engine && renderer) {
      engine.returnToTitle();
      renderer.fitMapToView();
      setSnapshot(engine.getSnapshot());
    }
  };

  const handleTitle = () => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer) return;
    if (engine.isMultiplayer) {
      mpRef.current?.leaveRoom();
      setLobbyState(null);
      setChatMessages([]);
    }
    engine.returnToTitle();
    renderer.fitMapToView();
    setSnapshot(engine.getSnapshot());
  };

  const handleOpenMultiplayer = () => {
    setMpError(null);
    setShowMpModal(true);
    mpRef.current?.fetchNetworkInfo().then((info) => {
      if (info) setNetworkInfo(info);
    });
  };

  const handleCreateRoom = (name: string, heroId: HeroId, mapId: MapId, difficulty: Difficulty) => {
    setMpError(null);
    mpRef.current?.createRoom(name, heroId, mapId, difficulty).catch((err: unknown) => {
      const msg = err instanceof Error && err.message && err.message !== 'WebSocket failed'
        ? err.message
        : 'اتصال به سرور بازی برقرار نشد.';
      setMpError(msg);
    });
  };

  const handleJoinRoom = (code: string, name: string, heroId: HeroId) => {
    setMpError(null);
    mpRef.current?.joinRoom(code, name, heroId).catch((err: unknown) => {
      const msg = err instanceof Error && err.message && err.message !== 'WebSocket failed'
        ? err.message
        : 'اتصال به سرور بازی برقرار نشد.';
      setMpError(msg);
    });
  };

  const handleUpdateLobby = (opts: { heroId?: HeroId; ready?: boolean; mapId?: MapId; difficulty?: Difficulty }) => {
    mpRef.current?.updateLobby(opts);
  };

  const handleStartMatch = () => {
    mpRef.current?.startMatch();
  };

  const handleLeaveRoom = () => {
    mpRef.current?.leaveRoom();
    setLobbyState(null);
    setMpError(null);
  };

  const handleSendChat = (text: string) => {
    mpRef.current?.sendChat(text);
  };

  const handleSetRatio = (r: number) => {
    engineRef.current?.setAttackRatio(r);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleSetTool = (tool: ToolMode) => {
    if (tool !== 'wall') setWallEraseMode(false);
    if (tool !== 'garrison') setGarrisonRecallMode(false);
    engineRef.current?.setTool(tool);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleToggleAlliance = (botId: FactionId) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.isMultiplayer) {
      mpRef.current?.sendAction({ type: 'ally', targetId: botId });
    } else {
      engine.toggleAlliance(botId);
      setSnapshot(engine.getSnapshot());
    }
  };

  const handleToggleMute = () => {
    sound.toggleMute();
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleTogglePause = () => {
    engineRef.current?.togglePause();
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleOpenHeroSelect = () => {
    engineRef.current?.openHeroSelect();
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleSelectHero = (id: HeroId) => {
    engineRef.current?.selectHero(id);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleTriggerAbility = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.isMultiplayer) {
      mpRef.current?.sendAction({ type: 'ability' });
    } else {
      engine.triggerHeroAbility();
      setSnapshot(engine.getSnapshot());
    }
  };

  const handleSetSalvo = (count: 1 | 3 | 5) => {
    engineRef.current?.setMissileSalvo(count);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleSetBombType = (bombType: BombType) => {
    engineRef.current?.setBombType(bombType);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleSetDeployMode = (mode: DeployMode) => {
    engineRef.current?.setDeployMode(mode);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleSetDefenseType = (defenseType: DefenseType) => {
    engineRef.current?.setDefenseType(defenseType);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleSetAircraftType = (aircraftType: AircraftType) => {
    engineRef.current?.setAircraftType(aircraftType);
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleCycleSpeed = () => {
    engineRef.current?.cycleSpeed();
    if (engineRef.current) setSnapshot(engineRef.current.getSnapshot());
  };

  const handleUnlockTech = (id: TechId) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.isMultiplayer) {
      mpRef.current?.sendAction({ type: 'tech', techId: id });
    } else {
      engine.unlockTech(id);
      setSnapshot(engine.getSnapshot());
    }
  };

  const handleMinimapSeek = (normX: number, normY: number) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.centerOnTile(
      Math.max(0, Math.min(MAP_WIDTH - 1, normX * MAP_WIDTH)),
      Math.max(0, Math.min(MAP_HEIGHT - 1, normY * MAP_HEIGHT))
    );
  };

  const handleFitMap = () => {
    rendererRef.current?.fitMapToView();
  };

  const handleZoomIn = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.zoomBy(1.28, renderer.viewW / 2, renderer.viewH / 2);
  };

  const handleZoomOut = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.zoomBy(0.78, renderer.viewW / 2, renderer.viewH / 2);
  };

  const handleCenterHq = () => {
    const renderer = rendererRef.current;
    const engine = engineRef.current;
    if (!renderer || !engine) return;
    const hq = engine.factions[engine.localFactionId];
    if (hq) renderer.centerOnTile(hq.hqX, hq.hqY);
  };

  const handleToggleOrientation = () => {
    const nextMode: 'portrait' | 'landscape' = isEffectiveLandscape ? 'portrait' : 'landscape';
    setOrientationPref(nextMode);
    try {
      localStorage.setItem('openbattle_orientation', nextMode);
    } catch {
      // ignore storage errors
    }
    // Attempt native OS orientation lock on mobile browsers that support it
    if (isMobileHardware && typeof document !== 'undefined') {
      const ori = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void })
        | undefined;
      if (nextMode === 'landscape') {
        const tryLock = async () => {
          try {
            if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
              await document.documentElement.requestFullscreen();
            }
            await ori?.lock?.('landscape');
          } catch {
            // Fallback CSS 90deg rotation automatically handles devices without OS orientation lock
          }
        };
        void tryLock();
      } else {
        try {
          ori?.unlock?.();
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => {});
          }
        } catch {
          // ignore
        }
      }
    }
  };

  const mainStyle: React.CSSProperties | undefined = isRotated90
    ? {
        position: 'fixed',
        top: '50%',
        left: '50%',
        width: `${winSize.h}px`,
        height: `${winSize.w}px`,
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
      }
    : isFramedPortrait
    ? {
        position: 'relative',
        width: `${effectiveWidth}px`,
        height: '100%',
        margin: '0 auto',
        transform: 'translateZ(0)',
        boxShadow: '0 0 0 2px #3f2631, 0 0 36px rgba(0, 0, 0, 0.78)',
      }
    : undefined;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#09131d]">
      <main
        data-testid="app-viewport"
        data-orientation={isEffectiveLandscape ? 'landscape' : 'portrait'}
        data-rotated={isRotated90 ? 'true' : 'false'}
        style={mainStyle}
        className="relative w-full h-full overflow-hidden bg-[#206896]"
      >
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={(e) => {
            cleanupPointer(e.pointerId);
            dragRef.current.active = false;
            dragRef.current.paintingWall = false;
          }}
          onPointerLeave={(e) => {
            cleanupPointer(e.pointerId);
            dragRef.current.active = false;
            dragRef.current.paintingWall = false;
            if (engineRef.current) engineRef.current.hoverTile = null;
          }}
          onWheel={handleWheel}
          onContextMenu={(e) => {
            e.preventDefault();
            const renderer = rendererRef.current;
            const engine = engineRef.current;
            if (renderer && engine) {
              const tile = renderer.screenToTile(e.clientX, e.clientY);
              if (tile && engine.isMultiplayer && mpRef.current) {
                const t = engine.tiles[tile.y * MAP_WIDTH + tile.x];
                if (t && t.owner === engine.localFactionId && t.garrisonTroops > 0) {
                  mpRef.current.sendAction({ type: 'recallGarrison', tx: tile.x, ty: tile.y });
                  return;
                }
                if (t && t.owner === engine.localFactionId && t.hasWall) {
                  mpRef.current.sendAction({ type: 'removeWall', tx: tile.x, ty: tile.y });
                  return;
                }
              } else if (tile && engine.recallGarrison(tile.x, tile.y)) {
                setSnapshot(engine.getSnapshot());
                return;
              } else if (tile && engine.removeWall(engine.localFactionId, tile.x, tile.y)) {
                setSnapshot(engine.getSnapshot());
                return;
              }
              engine.setTool('attack');
              setSnapshot(engine.getSnapshot());
            }
          }}
          className="block w-full h-full pixel-canvas cursor-crosshair touch-none"
        />

        {snapshot && snapshot.phase === 'title' && (
          <TitleScreen
            mapId={snapshot.mapId}
            difficulty={snapshot.difficulty}
            heroId={snapshot.heroId}
            heroName={HEROES[snapshot.heroId].name}
            onSelectMap={handleSelectMap}
            onSelectDifficulty={handleSelectDifficulty}
            onOpenHeroSelect={handleOpenHeroSelect}
            onOpenMultiplayer={handleOpenMultiplayer}
            onStart={handleStart}
            bestShare={snapshot.bestShare}
            careerLevel={snapshot.careerLevel}
            careerRankTitle={snapshot.careerRankTitle}
            careerWins={snapshot.careerWins}
            careerWinStreak={snapshot.careerWinStreak}
            isLandscape={isEffectiveLandscape}
            onToggleOrientation={handleToggleOrientation}
          />
        )}

        {snapshot && snapshot.phase === 'heroSelect' && (
          <HeroSelect
            selectedHero={snapshot.heroId}
            icons={icons}
            onSelect={handleSelectHero}
            onBack={handleTitle}
            onStart={handleStart}
          />
        )}

        {snapshot && snapshot.phase !== 'title' && snapshot.phase !== 'heroSelect' && (
          <Hud
            snapshot={snapshot}
            icons={icons}
            minimapRef={minimapRef}
            onMinimapSeek={handleMinimapSeek}
            onSetRatio={handleSetRatio}
            onSetSalvo={handleSetSalvo}
            onSetBombType={handleSetBombType}
            onSetDeployMode={handleSetDeployMode}
            onSetDefenseType={handleSetDefenseType}
            onSetAircraftType={handleSetAircraftType}
            onCycleSpeed={handleCycleSpeed}
            onUnlockTech={handleUnlockTech}
            onSetTool={handleSetTool}
            onTriggerAbility={handleTriggerAbility}
            onToggleAlliance={handleToggleAlliance}
            onToggleMute={handleToggleMute}
            onTogglePause={handleTogglePause}
            onRestart={handleRestart}
            onFitMap={handleFitMap}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onCenterHq={handleCenterHq}
            wallEraseMode={wallEraseMode}
            onToggleWallErase={() => setWallEraseMode((v) => !v)}
            garrisonRecallMode={garrisonRecallMode}
            onToggleGarrisonRecall={() => setGarrisonRecallMode((v) => !v)}
            chatMessages={chatMessages}
            onSendChat={handleSendChat}
            onLeaveMultiplayer={handleLeaveMultiplayer}
            isLandscape={isEffectiveLandscape}
            isRotated90={isRotated90}
            viewportWidth={effectiveWidth}
            viewportHeight={effectiveHeight}
            onToggleOrientation={handleToggleOrientation}
          />
        )}

        {snapshot && (
          <StatusModals
            snapshot={snapshot}
            onResume={handleTogglePause}
            onRestart={handleRestart}
            onTitle={handleTitle}
          />
        )}

        {snapshot && (
          <MultiplayerModal
            open={showMpModal}
            initialCode={inviteCode}
            initialHeroId={snapshot.heroId}
            initialMapId={snapshot.mapId}
            initialDifficulty={snapshot.difficulty}
            connected={mpConnected}
            lobby={lobbyState}
            networkInfo={networkInfo}
            error={mpError}
            onClose={() => setShowMpModal(false)}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onUpdateLobby={handleUpdateLobby}
            onStartMatch={handleStartMatch}
            onLeaveRoom={handleLeaveRoom}
            onClearError={() => setMpError(null)}
          />
        )}
        <LoadingScreen
          progress={loadProgress}
          statusText={loadStatus}
          done={loadDone}
        />
      </main>
    </div>
  );
}
