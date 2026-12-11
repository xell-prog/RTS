import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  FastForward,
  SlidersHorizontal,
  BookOpen,
  LogOut,
  Crosshair,
  Square,
  Wrench,
  ArrowUpCircle,
  Trash2,
  Users,
  Shield,
  Home,
  Maximize2,
  Minimize2,
  Plus,
  Minus,
} from 'lucide-react';
import { UNIT_DEFS } from '../game/catalog.ts';
import {
  createGameState,
  applyOrder,
  stepGameState,
  runAiCommander,
  getTerrainAt,
  isUnitVisibleToFaction,
} from '../game/engine.ts';
import {
  CameraState,
  getFactionColors,
  getTerrainCacheCanvas,
  renderBattlefield,
  renderFogOnMinimap,
} from '../game/renderer.ts';
import { tacticalAudio } from '../game/audio.ts';
import {
  FactionId,
  GameConfig,
  GameOptions,
  GameState,
  PlayerOrder,
  UnitInstance,
  UnitTypeId,
} from '../game/types.ts';

interface BattlefieldScreenProps {
  soloConfig: GameConfig | null;
  initialMpState: GameState | null;
  mpStateRef: React.MutableRefObject<GameState | null>;
  isMultiplayer: boolean;
  playerFaction: FactionId;
  opponentLabel?: string;
  eloResult: { eloDelta: number; newElo?: number } | null;
  options: GameOptions;
  onSendMpOrder: (order: PlayerOrder) => void;
  onSurrenderMp: () => void;
  onOpenOptions: () => void;
  onOpenManual: () => void;
  onMatchEnd: (winner: FactionId, missionId?: string) => void;
  onExitBattle: () => void;
}

const BUILDABLE_STRUCTURES: UnitTypeId[] = [
  'oil_pumpjack',
  'supply_depot',
  'barracks',
  'motor_pool',
  'airfield',
  'mg_bunker',
  'atgm_bunker',
  'sam_battery',
  'radar_tower',
];

const THEATER_GEO_ANCHORS: Record<string, { lat: number; lon: number }> = {
  desert_basin: { lat: 24.1554, lon: 47.3346 },
  iron_corridor: { lat: 48.4647, lon: 35.0462 },
  black_sea_littoral: { lat: 44.6167, lon: 33.5254 },
  alpine_pass: { lat: 46.5024, lon: 14.0172 },
  fulda_gap: { lat: 50.5558, lon: 9.6808 },
  mandeb_strait: { lat: 12.6486, lon: 43.3324 },
};

export const BattlefieldScreen: React.FC<BattlefieldScreenProps> = ({
  soloConfig,
  initialMpState,
  mpStateRef,
  isMultiplayer,
  playerFaction,
  opponentLabel,
  eloResult,
  options,
  onSendMpOrder,
  onSurrenderMp,
  onOpenOptions,
  onOpenManual,
  onMatchEnd,
  onExitBattle,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const localStateRef = useRef<GameState | null>(
    isMultiplayer
      ? initialMpState
      : soloConfig
        ? createGameState(soloConfig)
        : null
  );

  const getActiveState = (): GameState | null =>
    isMultiplayer ? mpStateRef.current : localStateRef.current;

  const cameraRef = useRef<CameraState>({ x: 350, y: 750, zoom: 0.9 });
  const selectedIdsRef = useRef<Set<string>>(new Set());
  const selectionBoxRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const mouseScreenRef = useRef<{ x: number; y: number }>({ x: 600, y: 400 });
  const isPanningRef = useRef<boolean>(false);
  const minimapDragRef = useRef<boolean>(false);
  const panLastRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const shakeRef = useRef<number>(0);
  const prevEffectsCountRef = useRef<number>(0);
  const victoryReportedRef = useRef<boolean>(false);

  const [hudTick, setHudTick] = useState<number>(0);
  const [attackMoveArmed, setAttackMoveArmed] = useState<boolean>(false);
  const [placingStructure, setPlacingStructure] = useState<UnitTypeId | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const placingRef = useRef<UnitTypeId | null>(null);
  const attackMoveRef = useRef<boolean>(false);

  const clampCamera = (cam: CameraState, mapW: number, mapH: number, viewW: number, viewH: number) => {
    const safeW = Math.max(1, viewW);
    const safeH = Math.max(1, viewH);
    const minZoom = Math.max(safeW / mapW, safeH / mapH);
    cam.zoom = Math.max(minZoom, Math.min(2.6, cam.zoom));
    const halfW = safeW / (2 * cam.zoom);
    const halfH = safeH / (2 * cam.zoom);
    cam.x = Math.max(halfW, Math.min(mapW - halfW, cam.x));
    cam.y = Math.max(halfH, Math.min(mapH - halfH, cam.y));
  };

  useEffect(() => {
    placingRef.current = placingStructure;
  }, [placingStructure]);

  useEffect(() => {
    attackMoveRef.current = attackMoveArmed;
  }, [attackMoveArmed]);

  // Center camera on player FOB initially & apply default speed
  useEffect(() => {
    const st = getActiveState();
    if (st) {
      if (!isMultiplayer) {
        st.gameSpeed = options.defaultGameSpeed;
      }
      const fob = st.units.find((u) => u.faction === playerFaction && u.type === 'command_fob');
      if (fob) {
        cameraRef.current = { x: fob.x + (playerFaction === 'coalition' ? 220 : -220), y: fob.y, zoom: 0.85 };
        if (canvasRef.current) {
          const rect = canvasRef.current.getBoundingClientRect();
          clampCamera(cameraRef.current, st.map.width, st.map.height, rect.width, rect.height);
        }
        selectedIdsRef.current = new Set([fob.id]);
      }
      setHudTick((t) => t + 1);
    }

    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Issue order helper (solo vs multiplayer)
  const dispatchOrder = (order: PlayerOrder) => {
    if (isMultiplayer) {
      onSendMpOrder(order);
    } else if (localStateRef.current) {
      applyOrder(localStateRef.current, order);
    }
  };

  // Main 60FPS Simulation & Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let aiTimer = 0;
    let hudTimer = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const state = getActiveState();
      const canvas = canvasRef.current;

      if (state && canvas) {
        // 1. Step solo simulation
        if (!isMultiplayer) {
          stepGameState(state, dt);
          if (!state.paused && !state.winner) {
            aiTimer += dt * state.gameSpeed;
            if (aiTimer >= 1.15) {
              aiTimer = 0;
              const aiFaction: FactionId = playerFaction === 'coalition' ? 'opfor' : 'coalition';
              runAiCommander(state, aiFaction, state.config.aiDifficulty);
            }
          }
        }

        // Report victory once
        if (state.winner && !victoryReportedRef.current) {
          victoryReportedRef.current = true;
          tacticalAudio.playAlert();
          onMatchEnd(state.winner, state.config.missionId);
        }

        // Audio / Shake triggers from new explosions
        if (state.effects.length > prevEffectsCountRef.current) {
          const newExpl = state.effects.slice(prevEffectsCountRef.current).find((e) => e.kind === 'explosion');
          if (newExpl) {
            shakeRef.current = Math.min(1.5, shakeRef.current + 0.55);
            tacticalAudio.playExplosion();
          }
        }
        prevEffectsCountRef.current = state.effects.length;
        shakeRef.current = Math.max(0, shakeRef.current - dt * 3.5);

        // 2. Camera Pan (WASD / Arrows / Edge Scroll)
        const cam = cameraRef.current;
        const panBase = (560 * options.scrollSpeed * dt) / cam.zoom;
        const keys = keysPressedRef.current;
        if (keys.has('KeyW') || keys.has('ArrowUp')) cam.y -= panBase;
        if (keys.has('KeyS') || keys.has('ArrowDown')) cam.y += panBase;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) cam.x -= panBase;
        if (keys.has('KeyD') || keys.has('ArrowRight')) cam.x += panBase;

        const rect = canvas.getBoundingClientRect();
        if (options.edgeScrolling && !isPanningRef.current) {
          const mx = mouseScreenRef.current.x;
          const my = mouseScreenRef.current.y;
          const edge = 16;
          if (mx > 0 && mx < edge) cam.x -= panBase * 0.8;
          else if (mx > rect.width - edge && mx < rect.width) cam.x += panBase * 0.8;
          if (my > 0 && my < edge) cam.y -= panBase * 0.8;
          else if (my > rect.height - edge && my < rect.height) cam.y += panBase * 0.8;
        }

        // Strict full-screen map clamping (handles window widening, zooming & panning)
        clampCamera(cam, state.map.width, state.map.height, rect.width, rect.height);

        // 3. Resize canvas crisply with DPR + renderScale
        const dpr = Math.min(2, window.devicePixelRatio || 1) * options.renderScale;
        const targetW = Math.max(320, Math.floor(rect.width * dpr));
        const targetH = Math.max(240, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Compute build preview world coords
          let buildPreview: { type: UnitTypeId; worldX: number; worldY: number; valid: boolean } | null = null;
          if (placingRef.current) {
            const wPos = screenToWorld(
              mouseScreenRef.current.x,
              mouseScreenRef.current.y,
              rect.width,
              rect.height,
              cam
            );
            const stType = placingRef.current;
            let px = wPos.x;
            let py = wPos.y;
            let valid = true;

            if (stType === 'oil_pumpjack') {
              const freeNode = state.map.oilNodes.find(
                (n) =>
                  Math.hypot(n.x - px, n.y - py) < 140 &&
                  !state.units.some((u) => u.type === 'oil_pumpjack' && Math.hypot(u.x - n.x, u.y - n.y) < 30)
              );
              if (freeNode) {
                px = freeNode.x;
                py = freeNode.y;
                valid = true;
              } else {
                valid = false;
              }
            } else {
              const t = getTerrainAt(state.map, px, py);
              const def = UNIT_DEFS[stType];
              const overlap = state.units.some(
                (u) =>
                  UNIT_DEFS[u.type].category === 'structure' &&
                  Math.hypot(u.x - px, u.y - py) < UNIT_DEFS[u.type].radius + def.radius + 6
              );
              valid = !t.inWater && !overlap;
            }
            buildPreview = { type: stType, worldX: px, worldY: py, valid };
          }

          renderBattlefield(ctx, rect.width, rect.height, {
            state,
            camera: cam,
            playerFaction,
            selectedIds: selectedIdsRef.current,
            selectionBox: selectionBoxRef.current,
            buildPreview,
            options,
            shakeAmount: shakeRef.current,
          });
          ctx.restore();
        }

        // 4. Render Minimap
        renderMinimap(state, rect.width, rect.height);

        // 5. Refresh React HUD ~10 times/sec
        hudTimer += dt;
        if (hudTimer >= 0.1) {
          hudTimer = 0;
          // Prune dead IDs from selection
          const aliveSet = new Set(state.units.filter((u) => !u.embarkedInId).map((u) => u.id));
          let changed = false;
          for (const sid of selectedIdsRef.current) {
            if (!aliveSet.has(sid)) {
              selectedIdsRef.current.delete(sid);
              changed = true;
            }
          }
          if (changed || true) setHudTick((t) => (t + 1) % 100000);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isMultiplayer, playerFaction, options]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysPressedRef.current.add(e.code);
      if (e.code === 'Escape') {
        setPlacingStructure(null);
        setAttackMoveArmed(false);
      } else if (e.code === 'KeyS' && !e.repeat) {
        // Stop selected units only if shift/ctrl not held or if units selected and not panning? Wait: S pans camera down!
        // Use KeyX for Stop so WASD camera panning stays unobstructed!
      } else if (e.code === 'KeyX') {
        const ids = Array.from(selectedIdsRef.current);
        if (ids.length > 0) {
          dispatchOrder({ kind: 'stop', faction: playerFaction, unitIds: ids });
        }
      } else if (e.code === 'KeyQ') {
        setAttackMoveArmed((v) => !v);
      } else if (e.code === 'KeyE') {
        const ids = Array.from(selectedIdsRef.current);
        if (ids.length > 0) {
          dispatchOrder({ kind: 'deploy_smoke', faction: playerFaction, unitIds: ids });
          tacticalAudio.playClick();
        }
      } else if (e.code === 'Space' && !isMultiplayer) {
        e.preventDefault();
        if (localStateRef.current) {
          localStateRef.current.paused = !localStateRef.current.paused;
          setHudTick((t) => t + 1);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isMultiplayer, playerFaction]);

  const screenToWorld = (sx: number, sy: number, viewW: number, viewH: number, cam: CameraState) => ({
    x: (sx - viewW / 2) / cam.zoom + cam.x,
    y: (sy - viewH / 2) / cam.zoom + cam.y,
  });

  const renderMinimap = (state: GameState, viewW: number, viewH: number) => {
    const mini = minimapRef.current;
    if (!mini) return;
    const mctx = mini.getContext('2d');
    if (!mctx) return;
    const mw = mini.width;
    const mh = mini.height;
    const sx = mw / state.map.width;
    const sy = mh / state.map.height;

    const terrainCache = getTerrainCacheCanvas(state.map);
    mctx.drawImage(terrainCache, 0, 0, mw, mh);

    // Subtle radar grid
    mctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    mctx.lineWidth = 1;
    mctx.beginPath();
    mctx.moveTo(mw * 0.5, 0);
    mctx.lineTo(mw * 0.5, mh);
    mctx.moveTo(0, mh * 0.5);
    mctx.lineTo(mw, mh * 0.5);
    mctx.stroke();

    for (const n of state.map.oilNodes) {
      mctx.fillStyle = n.occupiedByUnitId ? '#cbd5e1' : '#f59e0b';
      mctx.fillRect(n.x * sx - 1.5, n.y * sy - 1.5, 3, 3);
    }

    renderFogOnMinimap(mctx, mw, mh, state);

    for (const u of state.units) {
      if (u.embarkedInId) continue;
      const vis = isUnitVisibleToFaction(state, u, playerFaction);
      if (!vis.direct && !vis.radar) continue;
      const fc = getFactionColors(u.faction, options.highContrastTeamColors);
      mctx.fillStyle = fc.primary;
      const sz = UNIT_DEFS[u.type].category === 'structure' ? 4 : 2.5;
      mctx.fillRect(u.x * sx - sz / 2, u.y * sy - sz / 2, sz, sz);
    }

    // Viewport rectangle
    const cam = cameraRef.current;
    const vw = (viewW / cam.zoom) * sx;
    const vh = (viewH / cam.zoom) * sy;
    const vx = Math.max(0, cam.x * sx - vw / 2);
    const vy = Math.max(0, cam.y * sy - vh / 2);
    mctx.strokeStyle = '#ffffff';
    mctx.lineWidth = 1.2;
    mctx.strokeRect(vx, vy, Math.min(mw - vx, vw), Math.min(mh - vy, vh));
  };

  // Canvas Mouse Handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const state = getActiveState();
    if (!canvas || !state) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    mouseScreenRef.current = { x: sx, y: sy };

    // Middle-click or Alt+Left pan
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      isPanningRef.current = true;
      panLastRef.current = { x: sx, y: sy };
      return;
    }

    const world = screenToWorld(sx, sy, rect.width, rect.height, cameraRef.current);

    if (e.button === 0) {
      // If placing structure
      if (placingStructure) {
        const engIds = Array.from(selectedIdsRef.current).filter((id) => {
          const u = state.units.find((x) => x.id === id);
          return u && u.faction === playerFaction && UNIT_DEFS[u.type].canBuildStructures;
        });
        if (engIds.length > 0) {
          dispatchOrder({
            kind: 'build_structure',
            faction: playerFaction,
            engineerIds: engIds,
            structureType: placingStructure,
            x: world.x,
            y: world.y,
          });
          tacticalAudio.playRadioConfirm();
        }
        setPlacingStructure(null);
        return;
      }

      // If attack-move armed
      if (attackMoveArmed) {
        const mobileIds = Array.from(selectedIdsRef.current).filter((id) => {
          const u = state.units.find((x) => x.id === id);
          return u && u.faction === playerFaction && UNIT_DEFS[u.type].speed > 0;
        });
        if (mobileIds.length > 0) {
          dispatchOrder({
            kind: 'move',
            faction: playerFaction,
            unitIds: mobileIds,
            x: world.x,
            y: world.y,
            attackMove: true,
          });
          tacticalAudio.playRadioConfirm();
        }
        setAttackMoveArmed(false);
        return;
      }

      // Start selection box
      selectionBoxRef.current = { x1: sx, y1: sy, x2: sx, y2: sy };
    } else if (e.button === 2) {
      e.preventDefault();
      if (placingStructure) {
        setPlacingStructure(null);
        return;
      }
      setAttackMoveArmed(false);

      const selected = state.units.filter(
        (u) => selectedIdsRef.current.has(u.id) && u.faction === playerFaction
      );
      if (selected.length === 0) return;

      // Check clicked target unit
      const clickedTarget = state.units.find(
        (u) =>
          !u.embarkedInId &&
          Math.hypot(u.x - world.x, u.y - world.y) <= UNIT_DEFS[u.type].radius + 8 &&
          isUnitVisibleToFaction(state, u, playerFaction).direct
      );

      if (clickedTarget && clickedTarget.faction !== playerFaction) {
        dispatchOrder({
          kind: 'attack',
          faction: playerFaction,
          unitIds: selected.map((u) => u.id),
          targetId: clickedTarget.id,
        });
        tacticalAudio.playRadioConfirm();
        return;
      }

      // Right-click friendly IFV with infantry selected -> board
      if (
        clickedTarget &&
        clickedTarget.faction === playerFaction &&
        (UNIT_DEFS[clickedTarget.type].transportCap || 0) > 0 &&
        selected.some((u) => UNIT_DEFS[u.type].category === 'infantry')
      ) {
        dispatchOrder({
          kind: 'board_transport',
          faction: playerFaction,
          unitIds: selected.map((u) => u.id),
          transportId: clickedTarget.id,
        });
        tacticalAudio.playRadioConfirm();
        return;
      }

      // Right-click damaged friendly unit/building with engineer -> repair
      if (
        clickedTarget &&
        clickedTarget.faction === playerFaction &&
        (clickedTarget.hp < clickedTarget.maxHp || clickedTarget.constructionProgress < 1) &&
        selected.some((u) => UNIT_DEFS[u.type].canRepair)
      ) {
        dispatchOrder({
          kind: 'repair_unit',
          faction: playerFaction,
          engineerIds: selected.filter((u) => UNIT_DEFS[u.type].canRepair).map((u) => u.id),
          targetId: clickedTarget.id,
        });
        tacticalAudio.playRadioConfirm();
        return;
      }

      // Right-click ground with factory selected -> set rally point
      const factories = selected.filter((u) => (UNIT_DEFS[u.type].builds?.length || 0) > 0);
      if (factories.length > 0 && selected.every((u) => UNIT_DEFS[u.type].category === 'structure')) {
        for (const f of factories) {
          dispatchOrder({
            kind: 'set_rally',
            faction: playerFaction,
            structureId: f.id,
            x: world.x,
            y: world.y,
          });
        }
        tacticalAudio.playClick();
        return;
      }

      // Otherwise move mobile units
      const mobileIds = selected.filter((u) => UNIT_DEFS[u.type].speed > 0).map((u) => u.id);
      if (mobileIds.length > 0) {
        dispatchOrder({
          kind: 'move',
          faction: playerFaction,
          unitIds: mobileIds,
          x: world.x,
          y: world.y,
          attackMove: false,
        });
        tacticalAudio.playRadioConfirm();
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const state = getActiveState();
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    mouseScreenRef.current = { x: sx, y: sy };

    if (isPanningRef.current) {
      const dx = sx - panLastRef.current.x;
      const dy = sy - panLastRef.current.y;
      cameraRef.current.x -= dx / cameraRef.current.zoom;
      cameraRef.current.y -= dy / cameraRef.current.zoom;
      if (state) {
        clampCamera(cameraRef.current, state.map.width, state.map.height, rect.width, rect.height);
      }
      panLastRef.current = { x: sx, y: sy };
      return;
    }

    if (selectionBoxRef.current) {
      selectionBoxRef.current.x2 = sx;
      selectionBoxRef.current.y2 = sy;
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      return;
    }

    if (e.button === 0 && selectionBoxRef.current) {
      const box = selectionBoxRef.current;
      selectionBoxRef.current = null;
      const canvas = canvasRef.current;
      const state = getActiveState();
      if (!canvas || !state) return;
      const rect = canvas.getBoundingClientRect();

      const dragDist = Math.hypot(box.x2 - box.x1, box.y2 - box.y1);
      const p1 = screenToWorld(Math.min(box.x1, box.x2), Math.min(box.y1, box.y2), rect.width, rect.height, cameraRef.current);
      const p2 = screenToWorld(Math.max(box.x1, box.x2), Math.max(box.y1, box.y2), rect.width, rect.height, cameraRef.current);

      if (dragDist < 8) {
        // Single click selection
        const clicked = state.units.find(
          (u) =>
            !u.embarkedInId &&
            u.faction === playerFaction &&
            Math.hypot(u.x - p1.x, u.y - p1.y) <= UNIT_DEFS[u.type].radius + 8
        );
        if (clicked) {
          if (e.shiftKey) {
            if (selectedIdsRef.current.has(clicked.id)) selectedIdsRef.current.delete(clicked.id);
            else selectedIdsRef.current.add(clicked.id);
          } else {
            selectedIdsRef.current = new Set([clicked.id]);
          }
          tacticalAudio.playClick();
        } else if (!e.shiftKey) {
          selectedIdsRef.current.clear();
        }
      } else {
        // Box selection: prefer mobile combat/engineer units over structures
        const inBox = state.units.filter(
          (u) =>
            !u.embarkedInId &&
            u.faction === playerFaction &&
            u.x >= p1.x &&
            u.x <= p2.x &&
            u.y >= p1.y &&
            u.y <= p2.y
        );
        const mobile = inBox.filter((u) => UNIT_DEFS[u.type].category !== 'structure');
        const chosen = mobile.length > 0 ? mobile : inBox;
        if (!e.shiftKey) selectedIdsRef.current.clear();
        for (const u of chosen) selectedIdsRef.current.add(u.id);
        if (chosen.length > 0) tacticalAudio.playClick();
      }
      setHudTick((t) => t + 1);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!options.smartSelection) return;
    const canvas = canvasRef.current;
    const state = getActiveState();
    if (!canvas || !state) return;
    const rect = canvas.getBoundingClientRect();
    const world = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, cameraRef.current);

    const clicked = state.units.find(
      (u) =>
        !u.embarkedInId &&
        u.faction === playerFaction &&
        Math.hypot(u.x - world.x, u.y - world.y) <= UNIT_DEFS[u.type].radius + 8
    );
    if (!clicked) return;

    const topLeft = screenToWorld(0, 0, rect.width, rect.height, cameraRef.current);
    const botRight = screenToWorld(rect.width, rect.height, rect.width, rect.height, cameraRef.current);
    const matching = state.units.filter(
      (u) =>
        !u.embarkedInId &&
        u.faction === playerFaction &&
        u.type === clicked.type &&
        u.x >= topLeft.x &&
        u.x <= botRight.x &&
        u.y >= topLeft.y &&
        u.y <= botRight.y
    );
    selectedIdsRef.current = new Set(matching.map((u) => u.id));
    tacticalAudio.playClick();
    setHudTick((t) => t + 1);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const state = getActiveState();
    if (!canvas || !state) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cam = cameraRef.current;

    const worldBefore = screenToWorld(sx, sy, rect.width, rect.height, cam);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const minZoom = Math.max(rect.width / state.map.width, rect.height / state.map.height);
    cam.zoom = Math.max(minZoom, Math.min(2.6, cam.zoom * factor));
    cam.x = worldBefore.x - (sx - rect.width / 2) / cam.zoom;
    cam.y = worldBefore.y - (sy - rect.height / 2) / cam.zoom;
    clampCamera(cam, state.map.width, state.map.height, rect.width, rect.height);
    setHudTick((t) => t + 1);
  };

  const adjustZoom = (factor: number) => {
    const canvas = canvasRef.current;
    const state = getActiveState();
    if (!canvas || !state) return;
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    const minZoom = Math.max(rect.width / state.map.width, rect.height / state.map.height);
    cam.zoom = Math.max(minZoom, Math.min(2.6, cam.zoom * factor));
    clampCamera(cam, state.map.width, state.map.height, rect.width, rect.height);
    setHudTick((t) => t + 1);
  };

  const panFromMinimap = (clientX: number, clientY: number) => {
    const mini = minimapRef.current;
    const canvas = canvasRef.current;
    const state = getActiveState();
    if (!mini || !canvas || !state) return;
    const mrect = mini.getBoundingClientRect();
    const crect = canvas.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (clientX - mrect.left) / mrect.width));
    const ry = Math.max(0, Math.min(1, (clientY - mrect.top) / mrect.height));
    cameraRef.current.x = rx * state.map.width;
    cameraRef.current.y = ry * state.map.height;
    clampCamera(cameraRef.current, state.map.width, state.map.height, crect.width, crect.height);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore if iframe disables native fullscreen
    }
  };

  // HUD derived state
  const state = getActiveState();
  if (!state) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0e1217] text-slate-300">
        Initializing tactical theater...
      </div>
    );
  }

  const econ = state.economy[playerFaction];
  const selectedUnits: UnitInstance[] = state.units.filter(
    (u) => selectedIdsRef.current.has(u.id) && u.faction === playerFaction && !u.embarkedInId
  );
  const primaryUnit = selectedUnits[0] || null;
  const primaryDef = primaryUnit ? UNIT_DEFS[primaryUnit.type] : null;
  const hasEngineers = selectedUnits.some((u) => UNIT_DEFS[u.type].canBuildStructures);
  const hasMobile = selectedUnits.some((u) => UNIT_DEFS[u.type].speed > 0);
  const producingBuilding =
    selectedUnits.length === 1 && primaryDef?.builds && primaryUnit.constructionProgress >= 1
      ? primaryUnit
      : null;

  const mins = Math.floor(state.elapsed / 60);
  const secs = Math.floor(state.elapsed % 60);
  const clockStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  // Google Maps Satellite Telemetry (cursor geo coordinates & dynamic metric scale bar)
  const canvasRect = canvasRef.current?.getBoundingClientRect();
  const cursorWorld = canvasRect
    ? screenToWorld(
        mouseScreenRef.current.x,
        mouseScreenRef.current.y,
        canvasRect.width,
        canvasRect.height,
        cameraRef.current
      )
    : { x: cameraRef.current.x, y: cameraRef.current.y };
  const clampedWx = Math.max(0, Math.min(state.map.width, cursorWorld.x));
  const clampedWy = Math.max(0, Math.min(state.map.height, cursorWorld.y));
  const anchor = THEATER_GEO_ANCHORS[state.map.id] || { lat: 38.7223, lon: 21.4125 };
  const latDeg = anchor.lat + (state.map.height * 0.5 - clampedWy) * 0.000009;
  const lonDeg = anchor.lon + (clampedWx - state.map.width * 0.5) * 0.000011;
  const latStr = `${Math.abs(latDeg).toFixed(4)}°${latDeg >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lonDeg).toFixed(4)}°${lonDeg >= 0 ? 'E' : 'W'}`;

  const scaleCandidates = [50, 100, 200, 250, 500, 1000, 2000];
  const scaleMeters =
    scaleCandidates.find((m) => m * cameraRef.current.zoom >= 64) ||
    scaleCandidates[scaleCandidates.length - 1];
  const scaleBarPx = Math.round(scaleMeters * cameraRef.current.zoom);
  const scaleLabel = scaleMeters >= 1000 ? `${scaleMeters / 1000} km` : `${scaleMeters} m`;

  return (
    <div className="fixed inset-0 w-screen h-screen flex flex-col bg-[#0e1217] text-slate-100 select-none overflow-hidden">
      {/* ==================== TOP TACTICAL BAR ==================== */}
      <header className="h-10 px-3 border-b border-white/10 bg-[#12171e] flex items-center justify-between gap-3 shrink-0 z-20">
        <div className="flex items-center gap-5 text-xs">
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-400">Funds</span>
            <span className="font-mono-tabular text-base font-bold text-amber-400">
              ${Math.floor(econ.funds).toLocaleString()}
            </span>
            <span className="font-mono-tabular text-emerald-400">
              (+{econ.incomePerSec.toFixed(0)}/s)
            </span>
          </div>
          <span aria-hidden="true" className="text-white/15">|</span>
          <div className="hidden sm:flex items-center gap-1.5">
            <span className="text-slate-400">Forces</span>
            <span className="font-mono-tabular font-semibold text-white">
              {econ.unitCount}/{state.config.unitCap}
            </span>
          </div>
          <span aria-hidden="true" className="hidden sm:inline text-white/15">|</span>
          <div className="hidden md:flex items-center gap-2 text-slate-300">
            <span className="font-medium">{state.map.name}</span>
            {opponentLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400">vs {opponentLabel}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-xs text-slate-300 px-2">{clockStr}</span>

          {!isMultiplayer && (
            <div className="flex items-center gap-1 bg-[#1b222c] border border-white/10 rounded p-0.5">
              <button
                onClick={() => {
                  state.paused = !state.paused;
                  setHudTick((t) => t + 1);
                }}
                title="Pause / Resume (Space)"
                className={`p-1.5 rounded cursor-pointer ${
                  state.paused ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {state.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              {[1, 1.5, 2].map((spd) => (
                <button
                  key={spd}
                  onClick={() => {
                    state.gameSpeed = spd;
                    state.paused = false;
                    setHudTick((t) => t + 1);
                  }}
                  className={`px-2 py-1 text-[11px] font-mono-tabular rounded cursor-pointer ${
                    !state.paused && state.gameSpeed === spd
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          )}

          <button
            onClick={() => {
              if (!isMultiplayer && options.autoPauseOnMenu && localStateRef.current) {
                localStateRef.current.paused = true;
              }
              onOpenManual();
            }}
            title="Field Manual"
            className="p-1.5 text-slate-300 hover:text-white border border-white/10 rounded hover:bg-white/5 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              if (!isMultiplayer && options.autoPauseOnMenu && localStateRef.current) {
                localStateRef.current.paused = true;
              }
              onOpenOptions();
            }}
            title="Options"
            className="p-1.5 text-slate-300 hover:text-white border border-white/10 rounded hover:bg-white/5 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={toggleFullscreen}
            title="Toggle Fullscreen"
            className="p-1.5 text-slate-300 hover:text-white border border-white/10 rounded hover:bg-white/5 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              if (isMultiplayer && !state.winner) {
                onSurrenderMp();
              } else {
                onExitBattle();
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-[#1e2631] hover:bg-red-900/60 border border-white/10 rounded cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isMultiplayer && !state.winner ? 'Surrender' : 'Exit'}</span>
          </button>
        </div>
      </header>

      {/* ==================== BATTLEFIELD CANVAS ==================== */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => e.preventDefault()}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            isPanningRef.current = false;
          }}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
          className={`w-full h-full block ${
            placingStructure || attackMoveArmed ? 'cursor-crosshair' : 'cursor-default'
          }`}
        />

        {/* Paused Banner */}
        {state.paused && !state.winner && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#12171e]/95 border border-amber-500/50 rounded text-xs font-semibold text-amber-400 pointer-events-none">
            SIMULATION PAUSED — PRESS SPACE TO RESUME
          </div>
        )}

        {/* Placement Mode Hint */}
        {placingStructure && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#12171e]/95 border border-emerald-500/50 rounded text-xs text-emerald-300 pointer-events-none">
            Left-click terrain to construct {UNIT_DEFS[placingStructure].name} · Right-click or Esc to cancel
          </div>
        )}

        {/* Google Maps Satellite Telemetry Overlay */}
        <div className="absolute bottom-2.5 right-3 flex items-center gap-2.5 pointer-events-none">
          <div className="hidden sm:flex items-center gap-2.5 px-2.5 py-1 bg-[#0e1319]/80 backdrop-blur-sm border border-white/15 rounded text-[10px] font-mono-tabular text-slate-200 shadow-lg">
            <span className="text-slate-300">
              {latStr}, {lonStr}
            </span>
            <span aria-hidden="true" className="text-white/20">|</span>
            <div className="flex items-center gap-1.5">
              <span>{scaleLabel}</span>
              <div
                style={{ width: `${Math.min(140, Math.max(44, scaleBarPx))}px` }}
                className="h-2 border-b-2 border-l-2 border-r-2 border-white/90"
              />
            </div>
          </div>

          <div className="flex items-center bg-[#0e1319]/85 backdrop-blur-sm border border-white/15 rounded overflow-hidden pointer-events-auto shadow-lg">
            <button
              onClick={() => adjustZoom(0.84)}
              title="Zoom Out"
              className="p-1.5 text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[10px] font-mono-tabular text-slate-300 border-x border-white/10">
              {Math.round(cameraRef.current.zoom * 100)}%
            </span>
            <button
              onClick={() => adjustZoom(1.18)}
              title="Zoom In"
              className="p-1.5 text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ==================== BOTTOM COMMAND DECK ==================== */}
      <div className="h-36 border-t border-white/10 bg-[#12171e] flex items-stretch shrink-0 z-20">
        {/* Minimap Zone */}
        <div className="w-52 p-2 border-r border-white/10 flex flex-col justify-between shrink-0 bg-[#0f141a]">
          <div className="relative">
            <canvas
              ref={minimapRef}
              width={192}
              height={108}
              onMouseDown={(e) => {
                minimapDragRef.current = true;
                panFromMinimap(e.clientX, e.clientY);
              }}
              onMouseMove={(e) => {
                if (minimapDragRef.current) panFromMinimap(e.clientX, e.clientY);
              }}
              onMouseUp={() => {
                minimapDragRef.current = false;
              }}
              onMouseLeave={() => {
                minimapDragRef.current = false;
              }}
              className="w-full h-26 rounded border border-white/15 cursor-pointer block"
            />
            <span className="absolute top-1 right-1 px-1 py-0.5 bg-black/70 border border-white/20 rounded text-[9px] font-mono-tabular font-bold text-amber-300 leading-none pointer-events-none">
              N
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular pt-1">
            <span>SAT RADAR</span>
            <span>{Math.round(cameraRef.current.zoom * 100)}% ZOOM</span>
          </div>
        </div>

        {/* Selection Inspector & Orders */}
        <div className="w-80 p-3 border-r border-white/10 flex flex-col justify-between shrink-0">
          {selectedUnits.length === 0 ? (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Quick Command Selection
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  onClick={() => {
                    const fob = state.units.find((u) => u.faction === playerFaction && u.type === 'command_fob');
                    if (fob) {
                      selectedIdsRef.current = new Set([fob.id]);
                      cameraRef.current.x = fob.x;
                      cameraRef.current.y = fob.y;
                      if (canvasRef.current) {
                        const rect = canvasRef.current.getBoundingClientRect();
                        clampCamera(cameraRef.current, state.map.width, state.map.height, rect.width, rect.height);
                      }
                      setHudTick((t) => t + 1);
                    }
                  }}
                  className="flex items-center gap-2 px-3 py-1.5 bg-[#1b222c] hover:bg-[#242e3b] border border-white/10 rounded text-xs text-slate-200 cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5 text-amber-400" />
                  <span>Select Command FOB</span>
                </button>
                <button
                  onClick={() => {
                    const engs = state.units.filter(
                      (u) => u.faction === playerFaction && u.type === 'engineer_squad' && !u.embarkedInId
                    );
                    if (engs.length > 0) {
                      selectedIdsRef.current = new Set(engs.map((u) => u.id));
                      cameraRef.current.x = engs[0].x;
                      cameraRef.current.y = engs[0].y;
                      if (canvasRef.current) {
                        const rect = canvasRef.current.getBoundingClientRect();
                        clampCamera(cameraRef.current, state.map.width, state.map.height, rect.width, rect.height);
                      }
                      setHudTick((t) => t + 1);
                    }
                  }}
                  className="flex items-center gap-2 px-3 py-1.5 bg-[#1b222c] hover:bg-[#242e3b] border border-white/10 rounded text-xs text-slate-200 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 text-amber-400" />
                  <span>Select Combat Engineers</span>
                </button>
                <button
                  onClick={() => {
                    const combat = state.units.filter(
                      (u) =>
                        u.faction === playerFaction &&
                        !u.embarkedInId &&
                        UNIT_DEFS[u.type].speed > 0 &&
                        UNIT_DEFS[u.type].damage > 0
                    );
                    if (combat.length > 0) {
                      selectedIdsRef.current = new Set(combat.map((u) => u.id));
                      setHudTick((t) => t + 1);
                    }
                  }}
                  className="flex items-center gap-2 px-3 py-1.5 bg-[#1b222c] hover:bg-[#242e3b] border border-white/10 rounded text-xs text-slate-200 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-amber-400" />
                  <span>Select All Combat Forces</span>
                </button>
              </div>
            </div>
          ) : selectedUnits.length === 1 && primaryUnit && primaryDef ? (
            <div className="flex flex-col justify-between h-full">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-lg font-bold text-white truncate">
                    {primaryDef.name}
                  </span>
                  <span className="font-mono-tabular text-xs text-emerald-400 shrink-0">
                    {Math.ceil(primaryUnit.hp)}/{primaryUnit.maxHp} HP
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                  {primaryDef.description}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 mt-2 text-[11px] font-mono-tabular text-slate-300">
                  {primaryUnit.maxAmmo > 0 && (
                    <span className={primaryUnit.ammo < 2 ? 'text-red-400' : 'text-amber-400'}>
                      AMMO {Math.floor(primaryUnit.ammo)}/{primaryUnit.maxAmmo}
                    </span>
                  )}
                  {primaryDef.armorFront < 0.7 && (
                    <span>ARMOR F:{Math.round((1 - primaryDef.armorFront) * 100)}%</span>
                  )}
                  {primaryUnit.suppression >= 55 && <span className="text-amber-400">PINNED</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                {hasMobile && (
                  <>
                    <button
                      onClick={() => setAttackMoveArmed((v) => !v)}
                      className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded border cursor-pointer ${
                        attackMoveArmed
                          ? 'bg-red-600 border-red-400 text-white'
                          : 'bg-[#1c232d] border-white/10 text-slate-200 hover:bg-[#252f3d]'
                      }`}
                    >
                      <Crosshair className="w-3 h-3" />
                      <span>Atk-Move (Q)</span>
                    </button>
                    <button
                      onClick={() =>
                        dispatchOrder({
                          kind: 'stop',
                          faction: playerFaction,
                          unitIds: selectedUnits.map((u) => u.id),
                        })
                      }
                      className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#1c232d] hover:bg-[#252f3d] border border-white/10 rounded text-slate-200 cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                      <span>Stop (X)</span>
                    </button>
                  </>
                )}

                {primaryUnit.smokeCharges > 0 && (
                  <button
                    onClick={() => {
                      dispatchOrder({
                        kind: 'deploy_smoke',
                        faction: playerFaction,
                        unitIds: selectedUnits.map((u) => u.id),
                      });
                      tacticalAudio.playClick();
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs bg-slate-600 hover:bg-slate-500 rounded text-white font-medium cursor-pointer"
                  >
                    <span>Smoke (E) ({primaryUnit.smokeCharges})</span>
                  </button>
                )}

                {primaryUnit.cargoIds.length > 0 && (
                  <button
                    onClick={() =>
                      dispatchOrder({
                        kind: 'unload_cargo',
                        faction: playerFaction,
                        transportId: primaryUnit.id,
                      })
                    }
                    className="flex items-center gap-1 px-2.5 py-1 text-xs bg-sky-600 hover:bg-sky-500 rounded text-white font-medium cursor-pointer"
                  >
                    <Users className="w-3 h-3" />
                    <span>Unload ({primaryUnit.cargoIds.length})</span>
                  </button>
                )}

                {primaryUnit.type === 'oil_pumpjack' && primaryUnit.upgradeLevel < 3 && (
                  <button
                    onClick={() =>
                      dispatchOrder({
                        kind: 'upgrade_structure',
                        faction: playerFaction,
                        structureId: primaryUnit.id,
                      })
                    }
                    className="flex items-center gap-1 px-2.5 py-1 text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded cursor-pointer"
                  >
                    <ArrowUpCircle className="w-3 h-3" />
                    <span>Upgrade T{primaryUnit.upgradeLevel + 1} (${primaryUnit.upgradeLevel === 1 ? 380 : 540})</span>
                  </button>
                )}

                {primaryDef.category === 'structure' && primaryUnit.type !== 'command_fob' && (
                  <button
                    onClick={() =>
                      dispatchOrder({
                        kind: 'sell_structure',
                        faction: playerFaction,
                        structureId: primaryUnit.id,
                      })
                    }
                    className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#261a1d] hover:bg-red-900/70 border border-red-500/30 rounded text-red-200 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Salvage</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col justify-between h-full">
              <div>
                <div className="font-display text-lg font-bold text-white">
                  {selectedUnits.length} Units Selected
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2 max-h-16 overflow-y-auto">
                  {Object.entries(
                    selectedUnits.reduce<Record<string, number>>((acc, u) => {
                      const n = UNIT_DEFS[u.type].shortName;
                      acc[n] = (acc[n] || 0) + 1;
                      return acc;
                    }, {})
                  ).map(([name, cnt]) => (
                    <span
                      key={name}
                      className="text-[11px] font-mono-tabular px-2 py-0.5 bg-[#1b222c] border border-white/10 rounded text-slate-200"
                    >
                      {cnt}x {name}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={() => setAttackMoveArmed((v) => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded border cursor-pointer ${
                    attackMoveArmed
                      ? 'bg-red-600 border-red-400 text-white'
                      : 'bg-[#1c232d] border-white/10 text-slate-200 hover:bg-[#252f3d]'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Attack-Move (Q)</span>
                </button>
                <button
                  onClick={() =>
                    dispatchOrder({
                      kind: 'stop',
                      faction: playerFaction,
                      unitIds: selectedUnits.map((u) => u.id),
                    })
                  }
                  className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#1c232d] hover:bg-[#252f3d] border border-white/10 rounded text-slate-200 cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  <span>Stop (X)</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Panel: Production / Construction */}
        <div className="flex-1 p-3 overflow-y-auto">
          {hasEngineers ? (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Engineer Construction — Click Structure then Place on Map
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {BUILDABLE_STRUCTURES.map((stId) => {
                  const sDef = UNIT_DEFS[stId];
                  const canAfford = econ.funds >= sDef.cost;
                  const active = placingStructure === stId;
                  return (
                    <button
                      key={stId}
                      disabled={!canAfford}
                      onClick={() => {
                        tacticalAudio.playClick();
                        setPlacingStructure(active ? null : stId);
                      }}
                      title={sDef.description}
                      className={`p-2 rounded border text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-amber-500 text-slate-950 border-amber-300'
                          : 'bg-[#1a212b] hover:bg-[#232c39] border-white/10 text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold truncate">{sDef.shortName}</span>
                        <span
                          className={`font-mono-tabular text-[11px] font-bold ${
                            active ? 'text-slate-900' : 'text-amber-400'
                          }`}
                        >
                          ${sDef.cost}
                        </span>
                      </div>
                      <div className={`text-[10px] truncate mt-0.5 ${active ? 'text-slate-900' : 'text-slate-400'}`}>
                        {sDef.buildTime}s build
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : producingBuilding && primaryDef?.builds ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {primaryDef.name} Production (Right-click map to set Rally Point)
                </span>
                {producingBuilding.buildQueue.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    {producingBuilding.buildQueue.map((q, idx) => (
                      <button
                        key={idx}
                        onClick={() =>
                          dispatchOrder({
                            kind: 'cancel_build',
                            faction: playerFaction,
                            structureId: producingBuilding.id,
                            index: idx,
                          })
                        }
                        title="Click to cancel & refund"
                        className="px-2 py-0.5 bg-amber-500/20 border border-amber-500/40 rounded text-[10px] font-mono-tabular text-amber-300 hover:bg-red-500/30 cursor-pointer"
                      >
                        {UNIT_DEFS[q.unitType].shortName} {Math.ceil(q.remainingTime)}s
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {primaryDef.builds.map((uId) => {
                  const uDef = UNIT_DEFS[uId];
                  const canAfford = econ.funds >= uDef.cost;
                  return (
                    <button
                      key={uId}
                      disabled={!canAfford}
                      onClick={() => {
                        tacticalAudio.playClick();
                        dispatchOrder({
                          kind: 'build_unit',
                          faction: playerFaction,
                          structureId: producingBuilding.id,
                          unitType: uId,
                        });
                      }}
                      title={uDef.description}
                      className="p-2 bg-[#1a212b] hover:bg-[#232c39] disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 rounded text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-white truncate">{uDef.shortName}</span>
                        <span className="font-mono-tabular text-[11px] font-bold text-amber-400">
                          ${uDef.cost}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {uDef.buildTime}s · {uDef.category.toUpperCase()}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-400 text-center px-4">
              Select a Command FOB, Barracks, Motor Pool, or Airfield to train units — or select Combat Engineers to construct bases and Oil Pumpjacks.
            </div>
          )}
        </div>
      </div>

      {/* ==================== END OF MATCH DEBRIEF OVERLAY ==================== */}
      {state.winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md bg-[#141920] border border-white/15 rounded-lg p-6 shadow-2xl space-y-5">
            <div className="space-y-1 text-center">
              <div
                className={`text-xs font-semibold uppercase tracking-widest ${
                  state.winner === playerFaction ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {state.winner === playerFaction ? 'Theater Secured' : 'Command Lost'}
              </div>
              <h2 className="font-display text-4xl font-bold text-white">
                {state.winner === playerFaction ? 'VICTORY' : 'DEFEAT'}
              </h2>
              <p className="text-sm text-slate-300 pt-1">{state.winReason}</p>
            </div>

            <div className="grid grid-cols-3 gap-3 p-3.5 bg-[#1a212b] border border-white/8 rounded text-center">
              <div>
                <div className="text-[11px] text-slate-400">Duration</div>
                <div className="font-mono-tabular text-sm font-bold text-white">{clockStr}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Hostiles Destroyed</div>
                <div className="font-mono-tabular text-sm font-bold text-amber-400">{econ.kills}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Friendly Losses</div>
                <div className="font-mono-tabular text-sm font-bold text-slate-200">{econ.losses}</div>
              </div>
            </div>

            {eloResult && eloResult.eloDelta !== 0 && (
              <div className="text-center text-sm font-mono-tabular">
                Ranked Rating:{' '}
                <span className={eloResult.eloDelta > 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {eloResult.eloDelta > 0 ? `+${eloResult.eloDelta}` : eloResult.eloDelta} ELO
                </span>
                {eloResult.newElo ? ` (${eloResult.newElo})` : ''}
              </div>
            )}

            <div className="flex items-center gap-3">
              {!isMultiplayer && soloConfig && (
                <button
                  onClick={() => {
                    tacticalAudio.playClick();
                    victoryReportedRef.current = false;
                    localStateRef.current = createGameState(soloConfig);
                    localStateRef.current.gameSpeed = options.defaultGameSpeed;
                    const fob = localStateRef.current.units.find(
                      (u) => u.faction === playerFaction && u.type === 'command_fob'
                    );
                    if (fob) {
                      cameraRef.current = { x: fob.x, y: fob.y, zoom: 0.92 };
                      selectedIdsRef.current = new Set([fob.id]);
                    }
                    setHudTick((t) => t + 1);
                  }}
                  className="flex-1 py-2.5 bg-[#242e3b] hover:bg-[#2f3c4d] text-white text-sm font-semibold rounded cursor-pointer"
                >
                  Play Again
                </button>
              )}
              <button
                onClick={() => {
                  tacticalAudio.playClick();
                  onExitBattle();
                }}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold rounded cursor-pointer"
              >
                Return to Operations
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
