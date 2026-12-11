import { UNIT_DEFS } from './catalog.ts';
import { getMapById } from './maps.ts';
import {
  AIDifficulty,
  FactionId,
  GameConfig,
  GameMapDef,
  GameState,
  PlayerOrder,
  TerrainPoint,
  TerrainZone,
  UnitInstance,
  UnitTypeId,
} from './types.ts';

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function rotateToward(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function pointInPolygon(x: number, y: number, poly: TerrainPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const cx = ax + vx * t;
  const cy = ay + vy * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

export function distToPolylineSq(x: number, y: number, pts: TerrainPoint[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const dSq = distToSegmentSq(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
    if (dSq < best) best = dSq;
  }
  return best;
}

export function isPointInZone(x: number, y: number, z: TerrainZone): boolean {
  if (x < z.x || x > z.x + z.w || y < z.y || y > z.y + z.h) return false;
  if (z.points && z.points.length >= 2) {
    const half = (z.width || 110) * 0.5;
    return distToPolylineSq(x, y, z.points) <= half * half;
  }
  if (z.polygon && z.polygon.length >= 3) {
    return pointInPolygon(x, y, z.polygon);
  }
  return true;
}

export interface TerrainModifiers {
  inWater: boolean;
  onBridge: boolean;
  inForest: boolean;
  inUrban: boolean;
  onRidge: boolean;
  onRoad: boolean;
}

export function getTerrainAt(map: GameMapDef, x: number, y: number): TerrainModifiers {
  const mods: TerrainModifiers = {
    inWater: false,
    onBridge: false,
    inForest: false,
    inUrban: false,
    onRidge: false,
    onRoad: false,
  };
  for (const z of map.terrain) {
    if (isPointInZone(x, y, z)) {
      if (z.kind === 'water') mods.inWater = true;
      else if (z.kind === 'bridge') mods.onBridge = true;
      else if (z.kind === 'forest') mods.inForest = true;
      else if (z.kind === 'urban') mods.inUrban = true;
      else if (z.kind === 'ridge') mods.onRidge = true;
      else if (z.kind === 'road') mods.onRoad = true;
    }
  }
  if (mods.onBridge) {
    mods.inWater = false;
  }
  return mods;
}

export function isPointInSmoke(state: GameState, x: number, y: number): boolean {
  for (const sc of state.smokeClouds) {
    if (dist(x, y, sc.x, sc.y) <= sc.radius) return true;
  }
  return false;
}

function spawnUnit(
  state: GameState,
  type: UnitTypeId,
  faction: FactionId,
  x: number,
  y: number,
  complete = true
): UnitInstance {
  const def = UNIT_DEFS[type];
  const id = `u_${state.nextId++}`;
  const facing = faction === 'coalition' ? 0 : Math.PI;
  const unit: UnitInstance = {
    id,
    type,
    faction,
    x: Math.max(24, Math.min(state.map.width - 24, x)),
    y: Math.max(24, Math.min(state.map.height - 24, y)),
    hullAngle: facing,
    turretAngle: facing,
    hp: complete ? def.maxHp : Math.max(40, Math.floor(def.maxHp * 0.15)),
    maxHp: def.maxHp,
    ammo: def.maxAmmo,
    maxAmmo: def.maxAmmo,
    reloadCooldown: 0,
    suppression: 0,
    smokeCharges: def.smokeCharges || 0,
    smokeCooldown: 0,
    constructionProgress: complete ? 1 : 0.05,
    buildQueue: [],
    upgradeLevel: 1,
    cargoIds: [],
    lastHitTime: -10,
    kills: 0,
  };
  state.units.push(unit);
  return unit;
}

export function createGameState(config: GameConfig): GameState {
  const mapTemplate = getMapById(config.mapId);
  const map: GameMapDef = {
    ...mapTemplate,
    oilNodes: mapTemplate.oilNodes.map((n) => ({ ...n, occupiedByUnitId: undefined })),
    terrain: mapTemplate.terrain.map((t) => ({ ...t })),
  };

  const state: GameState = {
    tick: 0,
    elapsed: 0,
    paused: false,
    gameSpeed: 1,
    config,
    map,
    units: [],
    projectiles: [],
    wreckages: [],
    smokeClouds: [],
    trackMarks: [],
    effects: [],
    economy: {
      coalition: {
        funds: config.startingFunds,
        incomePerSec: 0,
        unitCount: 0,
        kills: 0,
        losses: 0,
      },
      opfor: {
        funds: config.startingFunds,
        incomePerSec: 0,
        unitCount: 0,
        kills: 0,
        losses: 0,
      },
    },
    winner: null,
    winReason: null,
    nextId: 1,
  };

  // Spawn Coalition starting forces
  const cSpawn = map.spawns.coalition;
  spawnUnit(state, 'command_fob', 'coalition', cSpawn.x, cSpawn.y, true);
  spawnUnit(state, 'engineer_squad', 'coalition', cSpawn.x + 70, cSpawn.y - 40, true);
  spawnUnit(state, 'engineer_squad', 'coalition', cSpawn.x + 70, cSpawn.y + 40, true);
  spawnUnit(state, 'rifle_squad', 'coalition', cSpawn.x + 105, cSpawn.y - 16, true);
  spawnUnit(state, 'recon_humvee', 'coalition', cSpawn.x + 130, cSpawn.y + 24, true);

  // Spawn OpFor starting forces
  const oSpawn = map.spawns.opfor;
  spawnUnit(state, 'command_fob', 'opfor', oSpawn.x, oSpawn.y, true);
  spawnUnit(state, 'engineer_squad', 'opfor', oSpawn.x - 70, oSpawn.y - 40, true);
  spawnUnit(state, 'engineer_squad', 'opfor', oSpawn.x - 70, oSpawn.y + 40, true);
  spawnUnit(state, 'rifle_squad', 'opfor', oSpawn.x - 105, oSpawn.y - 16, true);
  spawnUnit(state, 'recon_humvee', 'opfor', oSpawn.x - 130, oSpawn.y + 24, true);

  // Forward defensive outposts in Conquest
  if (config.mode === 'conquest' && config.aiDifficulty !== 'recruit') {
    const midX = map.width / 2;
    const towardOpforX = oSpawn.x < midX ? oSpawn.x + 340 : oSpawn.x - 340;
    spawnUnit(state, 'mg_bunker', 'opfor', towardOpforX, oSpawn.y - 170, true);
    spawnUnit(state, 'mg_bunker', 'opfor', towardOpforX, oSpawn.y + 170, true);
    if (config.aiDifficulty === 'commander' || config.aiDifficulty === 'brutal') {
      spawnUnit(state, 'atgm_bunker', 'opfor', towardOpforX - 40, oSpawn.y, true);
      spawnUnit(state, 'sam_battery', 'opfor', oSpawn.x - 130, oSpawn.y - 130, true);
      spawnUnit(state, 'mbt_abrams', 'opfor', towardOpforX - 80, oSpawn.y + 70, true);
    }
  }

  return state;
}

export function isUnitVisibleToFaction(
  state: GameState,
  target: UnitInstance,
  observerFaction: FactionId
): { direct: boolean; radar: boolean } {
  if (target.faction === observerFaction) return { direct: true, radar: false };
  if (!state.config.fogOfWar) return { direct: true, radar: false };
  if (target.embarkedInId) return { direct: false, radar: false };

  const targetDef = UNIT_DEFS[target.type];
  const terrain = getTerrainAt(state.map, target.x, target.y);
  const inCover = terrain.inForest || terrain.inUrban;
  const inSmoke = isPointInSmoke(state, target.x, target.y);
  const stealthPenalty = inSmoke ? 0.25 : targetDef.stealthInCover && inCover ? 0.32 : 1.0;

  let direct = false;
  let radar = false;

  for (const u of state.units) {
    if (u.faction !== observerFaction || u.constructionProgress < 1 || u.embarkedInId) continue;
    const uDef = UNIT_DEFS[u.type];
    const uTerrain = getTerrainAt(state.map, u.x, u.y);
    const weatherVisionMult =
      state.config.weather === 'sandstorm'
        ? 0.72
        : state.config.weather === 'night_ops'
          ? 0.78
          : 1.0;
    const ridgeMult = uTerrain.onRidge ? 1.18 : 1.0;
    const effSight = uDef.sightRange * weatherVisionMult * ridgeMult * stealthPenalty;
    const d = dist(u.x, u.y, target.x, target.y);
    if (d <= effSight) {
      direct = true;
      break;
    }
    if (uDef.radarRange > 0 && d <= uDef.radarRange && targetDef.category !== 'infantry') {
      radar = true;
    }
  }

  return { direct, radar };
}

function triggerSmokeScreen(state: GameState, u: UnitInstance): void {
  if (u.smokeCharges <= 0 || u.smokeCooldown > 0) return;
  u.smokeCharges -= 1;
  u.smokeCooldown = 12;
  state.smokeClouds.push({
    id: `smk_${state.nextId++}`,
    x: u.x,
    y: u.y,
    radius: 82,
    ttl: 11,
    maxTtl: 11,
  });
  state.effects.push({
    id: `fx_${state.nextId++}`,
    kind: 'ping',
    x: u.x,
    y: u.y,
    radius: 56,
    ttl: 0.45,
    maxTtl: 0.45,
    color: '#cbd5e1',
  });
}

export function applyOrder(state: GameState, order: PlayerOrder): void {
  if (state.winner) return;

  switch (order.kind) {
    case 'move': {
      const count = order.unitIds.length;
      const cols = Math.ceil(Math.sqrt(count));
      const spacing = 22;
      order.unitIds.forEach((uid, idx) => {
        const u = state.units.find((unit) => unit.id === uid && unit.faction === order.faction);
        if (!u || u.embarkedInId) return;
        const def = UNIT_DEFS[u.type];
        if (def.speed <= 0) return;
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const offsetX = (col - (cols - 1) / 2) * spacing;
        const offsetY = (row - (Math.ceil(count / cols) - 1) / 2) * spacing;
        u.targetX = Math.max(24, Math.min(state.map.width - 24, order.x + offsetX));
        u.targetY = Math.max(24, Math.min(state.map.height - 24, order.y + offsetY));
        u.attackMove = !!order.attackMove;
        u.targetUnitId = undefined;
        u.buildSite = undefined;
        u.repairTargetId = undefined;
      });
      break;
    }

    case 'attack': {
      const target = state.units.find((t) => t.id === order.targetId);
      if (!target || target.faction === order.faction) return;
      for (const uid of order.unitIds) {
        const u = state.units.find((unit) => unit.id === uid && unit.faction === order.faction);
        if (!u || u.embarkedInId) continue;
        const def = UNIT_DEFS[u.type];
        if (def.damage <= 0) continue;
        u.targetUnitId = target.id;
        u.buildSite = undefined;
        u.repairTargetId = undefined;
        u.attackMove = false;
      }
      break;
    }

    case 'deploy_smoke': {
      for (const uid of order.unitIds) {
        const u = state.units.find((unit) => unit.id === uid && unit.faction === order.faction);
        if (!u || u.embarkedInId) continue;
        triggerSmokeScreen(state, u);
      }
      break;
    }

    case 'stop': {
      for (const uid of order.unitIds) {
        const u = state.units.find((unit) => unit.id === uid && unit.faction === order.faction);
        if (!u) continue;
        u.targetX = undefined;
        u.targetY = undefined;
        u.targetUnitId = undefined;
        u.buildSite = undefined;
        u.repairTargetId = undefined;
        u.attackMove = false;
      }
      break;
    }

    case 'build_unit': {
      const struct = state.units.find(
        (u) => u.id === order.structureId && u.faction === order.faction && u.constructionProgress >= 1
      );
      if (!struct) return;
      const structDef = UNIT_DEFS[struct.type];
      if (!structDef.builds || !structDef.builds.includes(order.unitType)) return;
      if (struct.buildQueue.length >= 6) return;

      const unitDef = UNIT_DEFS[order.unitType];
      const econ = state.economy[order.faction];
      if (econ.funds < unitDef.cost) return;
      if (econ.unitCount + struct.buildQueue.length >= state.config.unitCap) return;

      econ.funds -= unitDef.cost;
      struct.buildQueue.push({
        unitType: order.unitType,
        remainingTime: unitDef.buildTime,
        totalTime: unitDef.buildTime,
      });
      break;
    }

    case 'cancel_build': {
      const struct = state.units.find((u) => u.id === order.structureId && u.faction === order.faction);
      if (!struct) return;
      if (order.index < 0 || order.index >= struct.buildQueue.length) return;
      const [removed] = struct.buildQueue.splice(order.index, 1);
      state.economy[order.faction].funds += UNIT_DEFS[removed.unitType].cost;
      break;
    }

    case 'build_structure': {
      const structDef = UNIT_DEFS[order.structureType];
      if (structDef.category !== 'structure') return;
      const econ = state.economy[order.faction];
      if (econ.funds < structDef.cost) return;

      let placeX = Math.max(44, Math.min(state.map.width - 44, order.x));
      let placeY = Math.max(44, Math.min(state.map.height - 44, order.y));
      let nodeId: string | undefined;

      if (order.structureType === 'oil_pumpjack') {
        let bestNode = null as (typeof state.map.oilNodes)[0] | null;
        let bestDist = 175;
        for (const node of state.map.oilNodes) {
          const occupied = state.units.some(
            (u) => u.type === 'oil_pumpjack' && dist(u.x, u.y, node.x, node.y) < 32
          );
          if (occupied) continue;
          const d = dist(placeX, placeY, node.x, node.y);
          if (d < bestDist) {
            bestDist = d;
            bestNode = node;
          }
        }
        if (!bestNode) return;
        placeX = bestNode.x;
        placeY = bestNode.y;
        nodeId = bestNode.id;
      } else {
        const terrain = getTerrainAt(state.map, placeX, placeY);
        if (terrain.inWater) return;
        const overlapping = state.units.some(
          (u) =>
            UNIT_DEFS[u.type].category === 'structure' &&
            dist(u.x, u.y, placeX, placeY) < UNIT_DEFS[u.type].radius + structDef.radius + 6
        );
        if (overlapping) return;
      }

      const engineers = state.units.filter(
        (u) =>
          order.engineerIds.includes(u.id) &&
          u.faction === order.faction &&
          UNIT_DEFS[u.type].canBuildStructures &&
          !u.embarkedInId
      );
      if (engineers.length === 0) return;

      econ.funds -= structDef.cost;
      const siteUnit = spawnUnit(state, order.structureType, order.faction, placeX, placeY, false);
      if (nodeId) {
        const node = state.map.oilNodes.find((n) => n.id === nodeId);
        if (node) node.occupiedByUnitId = siteUnit.id;
      }

      for (const eng of engineers) {
        eng.buildSite = {
          type: order.structureType,
          x: placeX,
          y: placeY,
          nodeId,
        };
        eng.targetX = placeX;
        eng.targetY = placeY;
        eng.targetUnitId = undefined;
        eng.repairTargetId = siteUnit.id;
      }
      break;
    }

    case 'upgrade_structure': {
      const struct = state.units.find(
        (u) =>
          u.id === order.structureId &&
          u.faction === order.faction &&
          u.type === 'oil_pumpjack' &&
          u.constructionProgress >= 1
      );
      if (!struct || struct.upgradeLevel >= 3) return;
      const upgradeCost = struct.upgradeLevel === 1 ? 380 : 540;
      if (state.economy[order.faction].funds < upgradeCost) return;
      state.economy[order.faction].funds -= upgradeCost;
      struct.upgradeLevel += 1;
      struct.maxHp += 250;
      struct.hp += 250;
      state.effects.push({
        id: `fx_${state.nextId++}`,
        kind: 'ping',
        x: struct.x,
        y: struct.y,
        radius: 38,
        ttl: 0.6,
        maxTtl: 0.6,
      });
      break;
    }

    case 'set_rally': {
      const struct = state.units.find((u) => u.id === order.structureId && u.faction === order.faction);
      if (!struct) return;
      struct.rallyX = Math.max(24, Math.min(state.map.width - 24, order.x));
      struct.rallyY = Math.max(24, Math.min(state.map.height - 24, order.y));
      break;
    }

    case 'board_transport': {
      const transport = state.units.find(
        (u) => u.id === order.transportId && u.faction === order.faction && (UNIT_DEFS[u.type].transportCap || 0) > 0
      );
      if (!transport) return;
      const cap = UNIT_DEFS[transport.type].transportCap || 0;
      for (const uid of order.unitIds) {
        if (transport.cargoIds.length >= cap) break;
        const inf = state.units.find(
          (u) =>
            u.id === uid &&
            u.faction === order.faction &&
            UNIT_DEFS[u.type].category === 'infantry' &&
            !u.embarkedInId
        );
        if (!inf) continue;
        if (dist(inf.x, inf.y, transport.x, transport.y) <= 58) {
          inf.embarkedInId = transport.id;
          inf.targetX = undefined;
          inf.targetY = undefined;
          inf.targetUnitId = undefined;
          transport.cargoIds.push(inf.id);
        } else {
          inf.targetX = transport.x;
          inf.targetY = transport.y;
        }
      }
      break;
    }

    case 'unload_cargo': {
      const transport = state.units.find(
        (u) => u.id === order.transportId && u.faction === order.faction && u.cargoIds.length > 0
      );
      if (!transport) return;
      transport.cargoIds.forEach((cid, i) => {
        const passenger = state.units.find((u) => u.id === cid);
        if (!passenger) return;
        const angle = (i / Math.max(1, transport.cargoIds.length)) * Math.PI * 2;
        passenger.embarkedInId = undefined;
        passenger.x = transport.x + Math.cos(angle) * 30;
        passenger.y = transport.y + Math.sin(angle) * 30;
        passenger.targetX = undefined;
        passenger.targetY = undefined;
      });
      transport.cargoIds = [];
      break;
    }

    case 'repair_unit': {
      const target = state.units.find((u) => u.id === order.targetId && u.faction === order.faction);
      if (!target) return;
      for (const uid of order.engineerIds) {
        const eng = state.units.find(
          (u) => u.id === uid && u.faction === order.faction && UNIT_DEFS[u.type].canRepair && !u.embarkedInId
        );
        if (!eng) continue;
        eng.repairTargetId = target.id;
        eng.targetX = target.x;
        eng.targetY = target.y;
        eng.targetUnitId = undefined;
      }
      break;
    }

    case 'sell_structure': {
      const struct = state.units.find(
        (u) =>
          u.id === order.structureId &&
          u.faction === order.faction &&
          UNIT_DEFS[u.type].category === 'structure' &&
          u.type !== 'command_fob'
      );
      if (!struct) return;
      const refund = Math.floor(UNIT_DEFS[struct.type].cost * 0.65 * (struct.hp / struct.maxHp));
      state.economy[order.faction].funds += refund;
      for (const node of state.map.oilNodes) {
        if (node.occupiedByUnitId === struct.id) node.occupiedByUnitId = undefined;
      }
      state.units = state.units.filter((u) => u.id !== struct.id);
      break;
    }
  }
}

export function stepGameState(state: GameState, rawDt: number): void {
  if (state.paused || state.winner) return;
  const dt = Math.min(0.1, rawDt * state.gameSpeed);
  state.tick += 1;
  state.elapsed += dt;

  // 1. Update Economy, Resupply & Construction
  const incomeAccum: Record<FactionId, number> = { coalition: 0, opfor: 0 };
  const unitCounts: Record<FactionId, number> = { coalition: 0, opfor: 0 };

  for (const u of state.units) {
    const def = UNIT_DEFS[u.type];
    if (def.category !== 'structure') {
      unitCounts[u.faction] += 1;
    }
    if (u.constructionProgress < 1) continue;

    if (def.incomePerSec) {
      let mult = state.config.incomeMultiplier;
      if (u.type === 'oil_pumpjack') {
        const node = state.map.oilNodes.find((n) => dist(n.x, n.y, u.x, u.y) < 34);
        const richness = node ? node.richness : 1;
        const levelMult = u.upgradeLevel === 1 ? 1 : u.upgradeLevel === 2 ? 1.65 : 2.4;
        mult *= richness * levelMult;
      }
      if (u.faction === 'opfor' && state.config.mode === 'conquest') {
        const diffBonus =
          state.config.aiDifficulty === 'recruit'
            ? 0.88
            : state.config.aiDifficulty === 'veteran'
              ? 1.04
              : state.config.aiDifficulty === 'commander'
                ? 1.18
                : 1.32;
        mult *= diffBonus;
      }
      incomeAccum[u.faction] += def.incomePerSec * mult;
    }

    if (u.buildQueue.length > 0) {
      const current = u.buildQueue[0];
      current.remainingTime -= dt;
      if (current.remainingTime <= 0) {
        u.buildQueue.shift();
        const angle = Math.random() * Math.PI * 2;
        const spawnX = u.x + Math.cos(angle) * (def.radius + 24);
        const spawnY = u.y + Math.sin(angle) * (def.radius + 24);
        const created = spawnUnit(state, current.unitType, u.faction, spawnX, spawnY, true);
        if (u.rallyX !== undefined && u.rallyY !== undefined) {
          created.targetX = u.rallyX + (Math.random() - 0.5) * 30;
          created.targetY = u.rallyY + (Math.random() - 0.5) * 30;
          created.attackMove = true;
        }
      }
    }

    if (def.resupplyRadius && def.resupplyRadius > 0) {
      for (const ally of state.units) {
        if (ally.faction !== u.faction || ally.id === u.id || ally.embarkedInId) continue;
        if (dist(u.x, u.y, ally.x, ally.y) <= def.resupplyRadius) {
          if (ally.maxAmmo > 0 && ally.ammo < ally.maxAmmo) {
            ally.ammo = Math.min(ally.maxAmmo, ally.ammo + dt * Math.max(2.4, ally.maxAmmo * 0.25));
          }
          if (u.type === 'supply_depot' || u.type === 'command_fob' || u.type === 'airfield') {
            if (ally.hp < ally.maxHp && state.elapsed - ally.lastHitTime > 4) {
              ally.hp = Math.min(ally.maxHp, ally.hp + dt * 16);
            }
          }
        }
      }
    }
  }

  state.economy.coalition.incomePerSec = incomeAccum.coalition;
  state.economy.opfor.incomePerSec = incomeAccum.opfor;
  state.economy.coalition.funds += incomeAccum.coalition * dt;
  state.economy.opfor.funds += incomeAccum.opfor * dt;
  state.economy.coalition.unitCount = unitCounts.coalition;
  state.economy.opfor.unitCount = unitCounts.opfor;

  // 2. Unit Movement, Smoke, Track Marks, Repair & Combat
  for (const u of state.units) {
    if (u.embarkedInId) {
      const host = state.units.find((h) => h.id === u.embarkedInId);
      if (host) {
        u.x = host.x;
        u.y = host.y;
      } else {
        u.embarkedInId = undefined;
      }
      continue;
    }

    const def = UNIT_DEFS[u.type];
    if (u.reloadCooldown > 0) u.reloadCooldown = Math.max(0, u.reloadCooldown - dt);
    if (u.smokeCooldown > 0) u.smokeCooldown = Math.max(0, u.smokeCooldown - dt);
    if (u.suppression > 0) u.suppression = Math.max(0, u.suppression - dt * 11);

    if (u.constructionProgress < 1) continue;

    // Damaged vehicles emit realistic dark engine smoke
    if (def.category !== 'infantry' && u.hp < u.maxHp * 0.45 && Math.random() < dt * 2.5) {
      state.effects.push({
        id: `fx_${state.nextId++}`,
        kind: 'smoke',
        x: u.x + (Math.random() - 0.5) * 8,
        y: u.y + (Math.random() - 0.5) * 8,
        radius: 6 + Math.random() * 5,
        ttl: 1.1,
        maxTtl: 1.1,
        vx: (Math.random() - 0.5) * 8,
        vy: -12 - Math.random() * 10,
      });
    }

    // Engineer repair / construction
    if (def.canRepair && u.repairTargetId) {
      const target = state.units.find((t) => t.id === u.repairTargetId && t.faction === u.faction);
      if (!target) {
        u.repairTargetId = undefined;
        u.buildSite = undefined;
      } else {
        const d = dist(u.x, u.y, target.x, target.y);
        const reach = UNIT_DEFS[target.type].radius + def.radius + 28;
        if (d <= reach) {
          u.targetX = undefined;
          u.targetY = undefined;
          if (target.constructionProgress < 1) {
            const buildSpeed = 1 / Math.max(3, UNIT_DEFS[target.type].buildTime);
            target.constructionProgress = Math.min(1, target.constructionProgress + buildSpeed * dt);
            target.hp = Math.min(target.maxHp, target.hp + target.maxHp * 0.85 * buildSpeed * dt);
            u.hullAngle = Math.atan2(target.y - u.y, target.x - u.x);
          } else if (target.hp < target.maxHp) {
            target.hp = Math.min(target.maxHp, target.hp + 42 * dt);
            u.hullAngle = Math.atan2(target.y - u.y, target.x - u.x);
          } else {
            u.repairTargetId = undefined;
            u.buildSite = undefined;
          }
        } else {
          u.targetX = target.x;
          u.targetY = target.y;
        }
      }
    }

    // Strike Fighter Rearm
    if (u.type === 'strike_fighter' && u.maxAmmo > 0 && u.ammo < 1) {
      u.returningToBase = true;
      const base = state.units.find(
        (b) =>
          b.faction === u.faction &&
          b.constructionProgress >= 1 &&
          (b.type === 'airfield' || b.type === 'command_fob')
      );
      if (base) {
        u.targetX = base.x;
        u.targetY = base.y;
        u.targetUnitId = undefined;
        if (dist(u.x, u.y, base.x, base.y) < 52) {
          u.ammo = u.maxAmmo;
          u.returningToBase = false;
        }
      }
    }

    // Target acquisition
    let currentTarget: UnitInstance | undefined;
    if (u.targetUnitId) {
      currentTarget = state.units.find((t) => t.id === u.targetUnitId && !t.embarkedInId);
      if (!currentTarget) u.targetUnitId = undefined;
    }

    const terrain = getTerrainAt(state.map, u.x, u.y);
    const rangeMult = terrain.onRidge && !def.isAir ? 1.15 : 1.0;
    const effRange = def.weaponRange * rangeMult;

    if (!currentTarget && def.damage > 0 && !u.returningToBase) {
      const isMovingCommand = u.targetX !== undefined && !u.attackMove;
      const searchRadius = isMovingCommand ? effRange : Math.max(effRange, def.sightRange * 0.92);
      let bestScore = Infinity;

      for (const enemy of state.units) {
        if (enemy.faction === u.faction || enemy.embarkedInId) continue;
        const eDef = UNIT_DEFS[enemy.type];
        if (eDef.isAir && !def.canTargetAir) continue;
        if (!eDef.isAir && !def.canTargetGround) continue;
        const vis = isUnitVisibleToFaction(state, enemy, u.faction);
        if (!vis.direct) continue;

        const d = dist(u.x, u.y, enemy.x, enemy.y);
        if (d > searchRadius || d < def.minRange) continue;
        const priority = eDef.category === 'structure' ? d + 120 : d;
        if (priority < bestScore) {
          bestScore = priority;
          currentTarget = enemy;
        }
      }
    }

    let wantsToMove = u.targetX !== undefined && u.targetY !== undefined;
    let moveGoalX = u.targetX ?? u.x;
    let moveGoalY = u.targetY ?? u.y;

    if (u.targetUnitId && currentTarget && def.speed > 0) {
      const d = dist(u.x, u.y, currentTarget.x, currentTarget.y);
      if (d > effRange * 0.92) {
        wantsToMove = true;
        moveGoalX = currentTarget.x;
        moveGoalY = currentTarget.y;
      } else {
        wantsToMove = false;
      }
    } else if (u.attackMove && currentTarget && def.speed > 0) {
      const d = dist(u.x, u.y, currentTarget.x, currentTarget.y);
      if (d <= effRange * 0.92) {
        wantsToMove = false;
      }
    }

    if (wantsToMove && def.speed > 0) {
      const prevX = u.x;
      const prevY = u.y;
      const dx = moveGoalX - u.x;
      const dy = moveGoalY - u.y;
      const d = Math.hypot(dx, dy);
      if (d < 8) {
        u.targetX = undefined;
        u.targetY = undefined;
        u.attackMove = false;
      } else {
        const desiredAngle = Math.atan2(dy, dx);
        u.hullAngle = rotateToward(u.hullAngle, desiredAngle, def.turnSpeed * dt);

        let speedMult = 1.0;
        if (!def.isAir) {
          if (terrain.onRoad) speedMult *= 1.25;
          else if (terrain.inForest) speedMult *= def.category === 'infantry' ? 0.95 : 0.62;
          else if (terrain.inUrban) speedMult *= def.category === 'infantry' ? 1.0 : 0.72;
          else if (terrain.onRidge) speedMult *= 0.85;
          if (terrain.inWater) {
            speedMult *= def.isAmphibious ? 0.44 : 0.08;
          }
          if (def.category === 'infantry' && u.suppression >= 55) {
            speedMult *= 0.52;
          }
        }

        const step = def.speed * speedMult * dt;
        const nx = u.x + (dx / d) * step;
        const ny = u.y + (dy / d) * step;

        if (!def.isAir && !def.isAmphibious) {
          const nextTerrain = getTerrainAt(state.map, nx, ny);
          if (nextTerrain.inWater && !terrain.inWater) {
            const bridges = state.map.terrain.filter((t) => t.kind === 'bridge');
            if (bridges.length > 0) {
              let bestBr = bridges[0];
              let bestBrDist = Infinity;
              for (const br of bridges) {
                const bx = br.x + br.w / 2;
                const by = br.y + br.h / 2;
                const bd = dist(u.x, u.y, bx, by) + dist(bx, by, moveGoalX, moveGoalY);
                if (bd < bestBrDist) {
                  bestBrDist = bd;
                  bestBr = br;
                }
              }
              const brX = bestBr.x + bestBr.w / 2;
              const brY = bestBr.y + bestBr.h / 2;
              const toBrAng = Math.atan2(brY - u.y, brX - u.x);
              const tryX = u.x + Math.cos(toBrAng) * step * 0.92;
              const tryY = u.y + Math.sin(toBrAng) * step * 0.92;
              if (!getTerrainAt(state.map, tryX, tryY).inWater) {
                u.x = Math.max(24, Math.min(state.map.width - 24, tryX));
                u.y = Math.max(24, Math.min(state.map.height - 24, tryY));
              } else {
                const slideY = u.y + Math.sign(brY - u.y) * step * 0.92;
                if (!getTerrainAt(state.map, u.x, slideY).inWater) {
                  u.y = Math.max(24, Math.min(state.map.height - 24, slideY));
                } else {
                  const slideX = u.x + Math.sign(brX - u.x) * step * 0.92;
                  if (!getTerrainAt(state.map, slideX, u.y).inWater) {
                    u.x = Math.max(24, Math.min(state.map.width - 24, slideX));
                  }
                }
              }
            }
          } else {
            u.x = Math.max(24, Math.min(state.map.width - 24, nx));
            u.y = Math.max(24, Math.min(state.map.height - 24, ny));
          }
        } else {
          u.x = Math.max(24, Math.min(state.map.width - 24, nx));
          u.y = Math.max(24, Math.min(state.map.height - 24, ny));
        }

        // Armored track marks & dust trails
        if (!def.isAir && def.category !== 'infantry' && !terrain.inWater && state.tick % 6 === 0) {
          if (Math.hypot(u.x - prevX, u.y - prevY) > 0.5) {
            state.trackMarks.push({
              x1: prevX,
              y1: prevY,
              x2: u.x,
              y2: u.y,
              alpha: 0.32,
            });
            if (state.trackMarks.length > 260) state.trackMarks.shift();

            if (!terrain.onRoad && Math.random() < 0.35) {
              state.effects.push({
                id: `fx_${state.nextId++}`,
                kind: 'dust',
                x: u.x - Math.cos(u.hullAngle) * def.radius * 0.8,
                y: u.y - Math.sin(u.hullAngle) * def.radius * 0.8,
                radius: 3.2 + Math.random() * 2.5,
                ttl: 0.55,
                maxTtl: 0.55,
              });
            }
          }
        }
      }
    }

    // Firing
    if (currentTarget && def.damage > 0 && !u.returningToBase) {
      const targetDef = UNIT_DEFS[currentTarget.type];
      const validType =
        (targetDef.isAir && def.canTargetAir) || (!targetDef.isAir && def.canTargetGround);
      const d = dist(u.x, u.y, currentTarget.x, currentTarget.y);

      if (validType && d <= effRange && d >= def.minRange) {
        const aimAngle = Math.atan2(currentTarget.y - u.y, currentTarget.x - u.x);
        u.turretAngle = rotateToward(u.turretAngle, aimAngle, (def.turnSpeed + 2.4) * dt);

        const hasAmmo = u.maxAmmo === 0 || u.ammo >= 1;
        if (hasAmmo && u.reloadCooldown <= 0 && Math.abs(normalizeAngle(aimAngle - u.turretAngle)) < 0.35) {
          if (u.maxAmmo > 0) u.ammo = Math.max(0, u.ammo - 1);
          const suppressionSlow = def.category === 'infantry' && u.suppression >= 55 ? 1.45 : 1.0;
          u.reloadCooldown = def.reloadTime * suppressionSlow;

          const scatter = def.projectileType === 'artillery' ? 32 : 4;
          const tx = currentTarget.x + (Math.random() - 0.5) * scatter;
          const ty = currentTarget.y + (Math.random() - 0.5) * scatter;

          state.projectiles.push({
            id: `p_${state.nextId++}`,
            faction: u.faction,
            fromX: u.x,
            fromY: u.y,
            x: u.x + Math.cos(u.turretAngle) * (def.radius * 0.7),
            y: u.y + Math.sin(u.turretAngle) * (def.radius * 0.7),
            targetX: tx,
            targetY: ty,
            targetUnitId:
              def.projectileType === 'artillery' || def.projectileType === 'bomb' ? undefined : currentTarget.id,
            speed: def.projectileSpeed,
            damage: def.damage,
            armorPiercing: def.armorPiercing,
            splashRadius: def.splashRadius,
            suppressionPower: def.suppressionPower || 6,
            type: def.projectileType,
            canTargetAir: def.canTargetAir,
            progress: 0,
            totalDist: Math.max(10, dist(u.x, u.y, tx, ty)),
          });

          state.effects.push({
            id: `fx_${state.nextId++}`,
            kind: 'muzzle',
            x: u.x + Math.cos(u.turretAngle) * (def.radius + 3.5),
            y: u.y + Math.sin(u.turretAngle) * (def.radius + 3.5),
            radius: def.projectileType === 'apfsds' || def.projectileType === 'artillery' ? 9.5 : 4.5,
            ttl: 0.14,
            maxTtl: 0.14,
            angle: u.turretAngle,
          });
        }
      }
    } else if (def.speed > 0) {
      u.turretAngle = rotateToward(u.turretAngle, u.hullAngle, 2.0 * dt);
    }
  }

  // 3. Soft Separation
  for (let i = 0; i < state.units.length; i++) {
    const a = state.units[i];
    if (a.embarkedInId) continue;
    const defA = UNIT_DEFS[a.type];
    if (defA.speed <= 0) continue;
    for (let j = i + 1; j < state.units.length; j++) {
      const b = state.units[j];
      if (b.embarkedInId) continue;
      const defB = UNIT_DEFS[b.type];
      if (defB.speed <= 0 || defA.isAir !== defB.isAir) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minD = defA.radius + defB.radius + 2;
      if (d > 0.01 && d < minD) {
        const push = (minD - d) * 0.35;
        const nx = (dx / d) * push;
        const ny = (dy / d) * push;
        a.x -= nx;
        a.y -= ny;
        b.x += nx;
        b.y += ny;
      }
    }
  }

  // 4. Projectiles & Directional Armor + Sparks + Shockwaves
  const remainingProjectiles = [];
  for (const p of state.projectiles) {
    if (p.targetUnitId) {
      const tgt = state.units.find((u) => u.id === p.targetUnitId && !u.embarkedInId);
      if (tgt) {
        p.targetX = tgt.x;
        p.targetY = tgt.y;
      }
    }

    const dx = p.targetX - p.x;
    const dy = p.targetY - p.y;
    const rem = Math.hypot(dx, dy);
    const step = p.speed * dt;

    if (rem <= step + 6) {
      const isHeavy = p.type === 'artillery' || p.type === 'bomb' || p.type === 'apfsds' || p.type === 'atgm';
      state.effects.push({
        id: `fx_${state.nextId++}`,
        kind: isHeavy ? 'explosion' : 'impact',
        x: p.targetX,
        y: p.targetY,
        radius: Math.max(8, p.splashRadius > 0 ? p.splashRadius * 0.65 : isHeavy ? 17 : 6),
        ttl: isHeavy ? 0.48 : 0.2,
        maxTtl: isHeavy ? 0.48 : 0.2,
      });

      if (p.type === 'artillery' || p.type === 'bomb') {
        state.effects.push({
          id: `fx_${state.nextId++}`,
          kind: 'shockwave',
          x: p.targetX,
          y: p.targetY,
          radius: p.splashRadius * 1.45,
          ttl: 0.45,
          maxTtl: 0.45,
        });
        // Debris smoke puffs
        for (let s = 0; s < 3; s++) {
          state.effects.push({
            id: `fx_${state.nextId++}`,
            kind: 'smoke',
            x: p.targetX + (Math.random() - 0.5) * 20,
            y: p.targetY + (Math.random() - 0.5) * 20,
            radius: 14 + Math.random() * 10,
            ttl: 1.5,
            maxTtl: 1.5,
            vx: (Math.random() - 0.5) * 16,
            vy: -14 - Math.random() * 12,
          });
        }
        state.wreckages.push({
          id: `w_${state.nextId++}`,
          x: p.targetX,
          y: p.targetY,
          angle: Math.random() * Math.PI * 2,
          radius: p.splashRadius * 0.48,
          kind: 'crater',
          createdAt: state.elapsed,
        });
        if (state.wreckages.length > 130) state.wreckages.shift();
      }

      for (const u of state.units) {
        if (u.faction === p.faction || u.embarkedInId) continue;
        const uDef = UNIT_DEFS[u.type];
        if (uDef.isAir && !p.canTargetAir) continue;
        if (!uDef.isAir && p.type === 'sam') continue;

        const d = dist(p.targetX, p.targetY, u.x, u.y);
        const hitRadius = Math.max(p.splashRadius, uDef.radius + 8);
        if (d > hitRadius) continue;
        if (p.splashRadius === 0 && p.targetUnitId && u.id !== p.targetUnitId) continue;

        const falloff = p.splashRadius > 0 ? Math.max(0.35, 1 - (d / (p.splashRadius + uDef.radius)) * 0.65) : 1.0;

        // Directional armor
        const incomingAngle = Math.atan2(p.fromY - u.y, p.fromX - u.x);
        const relAngle = Math.abs(normalizeAngle(incomingAngle - u.hullAngle));
        let armorMult = uDef.armorSide;
        let hitZone: 'front' | 'side' | 'rear' = 'side';
        if (relAngle <= Math.PI * 0.34) {
          armorMult = uDef.armorFront;
          hitZone = 'front';
        } else if (relAngle >= Math.PI * 0.7) {
          armorMult = uDef.armorRear;
          hitZone = 'rear';
        }

        // Cover & Smoke reduction
        let coverMult = 1.0;
        if (uDef.category === 'infantry') {
          const t = getTerrainAt(state.map, u.x, u.y);
          if (t.inUrban) coverMult = 0.56;
          else if (t.inForest) coverMult = 0.66;
        }
        if (isPointInSmoke(state, u.x, u.y)) {
          coverMult *= 0.55;
        }

        const effectiveArmor = Math.min(
          1.6,
          armorMult * (1 - p.armorPiercing * 0.25) + p.armorPiercing * 0.32
        );
        const finalDmg = Math.max(1.5, p.damage * falloff * effectiveArmor * coverMult);

        u.hp -= finalDmg;
        u.lastHitTime = state.elapsed;
        if (uDef.category === 'infantry') {
          u.suppression = Math.min(100, u.suppression + p.suppressionPower * falloff);
        }

        // Auto-pop smoke on critical damage for armor
        if (u.smokeCharges > 0 && u.smokeCooldown <= 0 && u.hp > 0 && u.hp < u.maxHp * 0.36) {
          triggerSmokeScreen(state, u);
        }

        // Visual sparks & directional callout on heavy armor hits
        if (uDef.category === 'armor' && (p.type === 'apfsds' || p.type === 'atgm')) {
          if (hitZone === 'front' && uDef.armorFront <= 0.45) {
            state.effects.push({
              id: `fx_${state.nextId++}`,
              kind: 'callout',
              x: u.x,
              y: u.y - uDef.radius - 14,
              radius: 1,
              ttl: 0.75,
              maxTtl: 0.75,
              text: 'FRONT ARMOR',
              color: '#93c5fd',
            });
            for (let sp = 0; sp < 4; sp++) {
              const ang = incomingAngle + (Math.random() - 0.5) * 1.1;
              state.effects.push({
                id: `fx_${state.nextId++}`,
                kind: 'spark',
                x: u.x,
                y: u.y,
                radius: 2.5,
                ttl: 0.28,
                maxTtl: 0.28,
                vx: Math.cos(ang) * (60 + Math.random() * 60),
                vy: Math.sin(ang) * (60 + Math.random() * 60),
              });
            }
          } else if (hitZone === 'rear') {
            state.effects.push({
              id: `fx_${state.nextId++}`,
              kind: 'callout',
              x: u.x,
              y: u.y - uDef.radius - 14,
              radius: 1,
              ttl: 0.85,
              maxTtl: 0.85,
              text: 'REAR CRIT',
              color: '#f87171',
            });
          }
        }
      }
    } else {
      p.x += (dx / rem) * step;
      p.y += (dy / rem) * step;
      p.progress = Math.min(1, 1 - rem / p.totalDist);
      remainingProjectiles.push(p);
    }
  }
  state.projectiles = remainingProjectiles;

  // 5. Destroyed Units & Burning Wreckages
  const aliveUnits: UnitInstance[] = [];
  const deadIds = new Set<string>();
  for (const u of state.units) {
    if (u.hp <= 0) {
      deadIds.add(u.id);
      const def = UNIT_DEFS[u.type];
      const killerFaction: FactionId = u.faction === 'coalition' ? 'opfor' : 'coalition';
      state.economy[u.faction].losses += 1;
      state.economy[killerFaction].kills += 1;

      for (const node of state.map.oilNodes) {
        if (node.occupiedByUnitId === u.id) node.occupiedByUnitId = undefined;
      }

      if (def.category === 'armor' || def.category === 'support' || def.category === 'structure') {
        state.wreckages.push({
          id: `w_${state.nextId++}`,
          x: u.x,
          y: u.y,
          angle: u.hullAngle,
          radius: def.radius,
          kind: def.category === 'structure' ? 'structure' : 'vehicle',
          createdAt: state.elapsed,
        });
        if (state.wreckages.length > 130) state.wreckages.shift();
      }

      state.effects.push({
        id: `fx_${state.nextId++}`,
        kind: 'explosion',
        x: u.x,
        y: u.y,
        radius: def.radius * 2.1,
        ttl: 0.72,
        maxTtl: 0.72,
      });
      state.effects.push({
        id: `fx_${state.nextId++}`,
        kind: 'shockwave',
        x: u.x,
        y: u.y,
        radius: def.radius * 3.0,
        ttl: 0.5,
        maxTtl: 0.5,
      });
      for (let s = 0; s < 4; s++) {
        state.effects.push({
          id: `fx_${state.nextId++}`,
          kind: 'smoke',
          x: u.x + (Math.random() - 0.5) * 14,
          y: u.y + (Math.random() - 0.5) * 14,
          radius: def.radius * 0.75,
          ttl: 1.8,
          maxTtl: 1.8,
          vx: (Math.random() - 0.5) * 18,
          vy: -16 - Math.random() * 14,
        });
      }
    } else {
      aliveUnits.push(u);
    }
  }
  if (deadIds.size > 0) {
    state.units = aliveUnits.filter((u) => !u.embarkedInId || !deadIds.has(u.embarkedInId));
  }

  // Smoldering smoke from recent vehicle wrecks
  for (const w of state.wreckages) {
    if (w.kind !== 'crater' && state.elapsed - w.createdAt < 35 && Math.random() < dt * 1.3) {
      state.effects.push({
        id: `fx_${state.nextId++}`,
        kind: 'smoke',
        x: w.x + (Math.random() - 0.5) * 8,
        y: w.y + (Math.random() - 0.5) * 8,
        radius: 8 + Math.random() * 6,
        ttl: 1.4,
        maxTtl: 1.4,
        vx: 4,
        vy: -14,
      });
    }
  }

  // 6. Decay Smoke Clouds & Visual Effects
  state.smokeClouds = state.smokeClouds.filter((sc) => {
    sc.ttl -= dt;
    return sc.ttl > 0;
  });

  state.effects = state.effects.filter((fx) => {
    fx.ttl -= dt;
    if (fx.vx) fx.x += fx.vx * dt;
    if (fx.vy) fx.y += fx.vy * dt;
    if (fx.kind === 'callout') fx.y -= 14 * dt;
    return fx.ttl > 0;
  });

  // 7. Victory Check
  const coalitionAlive = state.units.some(
    (u) =>
      u.faction === 'coalition' &&
      (u.type === 'command_fob' || u.type === 'barracks' || u.type === 'motor_pool' || u.type === 'airfield')
  );
  const opforAlive = state.units.some(
    (u) =>
      u.faction === 'opfor' &&
      (u.type === 'command_fob' || u.type === 'barracks' || u.type === 'motor_pool' || u.type === 'airfield')
  );

  if (!opforAlive && coalitionAlive) {
    state.winner = 'coalition';
    state.winReason = 'All OpFor command and production infrastructure neutralized.';
  } else if (!coalitionAlive && opforAlive) {
    state.winner = 'opfor';
    state.winReason = 'Coalition Command FOB and production sectors lost.';
  }
}

// ======================== AI COMMANDER ========================
export function runAiCommander(
  state: GameState,
  aiFaction: FactionId,
  difficulty: AIDifficulty
): void {
  if (state.paused || state.winner) return;

  const myUnits = state.units.filter((u) => u.faction === aiFaction);
  const enemyFaction: FactionId = aiFaction === 'coalition' ? 'opfor' : 'coalition';
  const enemies = state.units.filter((u) => u.faction === enemyFaction && !u.embarkedInId);
  const econ = state.economy[aiFaction];

  const fob = myUnits.find((u) => u.type === 'command_fob');
  if (!fob) return;

  const engineers = myUnits.filter((u) => u.type === 'engineer_squad' && !u.repairTargetId && !u.buildSite);
  const pumpjacks = myUnits.filter((u) => u.type === 'oil_pumpjack');
  const barracks = myUnits.find((u) => u.type === 'barracks' && u.constructionProgress >= 1);
  const motorPool = myUnits.find((u) => u.type === 'motor_pool' && u.constructionProgress >= 1);
  const airfield = myUnits.find((u) => u.type === 'airfield' && u.constructionProgress >= 1);
  const supplyDepot = myUnits.find((u) => u.type === 'supply_depot' && u.constructionProgress >= 1);
  const radar = myUnits.find((u) => u.type === 'radar_tower');

  // 1. Expand economy across colossal 10km-12.4km theaters (up to 11 pumpjacks)
  if (engineers.length > 0 && econ.funds >= UNIT_DEFS.oil_pumpjack.cost && pumpjacks.length < 11) {
    const freeNodes = state.map.oilNodes
      .filter((n) => !state.units.some((u) => u.type === 'oil_pumpjack' && dist(u.x, u.y, n.x, n.y) < 34))
      .sort((a, b) => dist(fob.x, fob.y, a.x, a.y) - dist(fob.x, fob.y, b.x, b.y));
    if (freeNodes.length > 0 && dist(fob.x, fob.y, freeNodes[0].x, freeNodes[0].y) < 6800) {
      applyOrder(state, {
        kind: 'build_structure',
        faction: aiFaction,
        engineerIds: [engineers[0].id],
        structureType: 'oil_pumpjack',
        x: freeNodes[0].x,
        y: freeNodes[0].y,
      });
      return;
    }
  }

  for (const pj of pumpjacks) {
    if (pj.upgradeLevel < 2 && econ.funds > 700) {
      applyOrder(state, { kind: 'upgrade_structure', faction: aiFaction, structureId: pj.id });
      break;
    }
  }

  // 2. Build infrastructure
  const dirX = fob.x > state.map.width / 2 ? -1 : 1;
  if (engineers.length > 0) {
    if (!myUnits.some((u) => u.type === 'barracks') && econ.funds >= UNIT_DEFS.barracks.cost) {
      applyOrder(state, {
        kind: 'build_structure',
        faction: aiFaction,
        engineerIds: [engineers[0].id],
        structureType: 'barracks',
        x: fob.x + dirX * 125,
        y: fob.y - 95,
      });
      return;
    }
    if (!myUnits.some((u) => u.type === 'motor_pool') && econ.funds >= UNIT_DEFS.motor_pool.cost) {
      applyOrder(state, {
        kind: 'build_structure',
        faction: aiFaction,
        engineerIds: [engineers[0].id],
        structureType: 'motor_pool',
        x: fob.x + dirX * 145,
        y: fob.y + 95,
      });
      return;
    }
    if (!supplyDepot && myUnits.some((u) => u.type === 'motor_pool') && econ.funds >= UNIT_DEFS.supply_depot.cost) {
      applyOrder(state, {
        kind: 'build_structure',
        faction: aiFaction,
        engineerIds: [engineers[0].id],
        structureType: 'supply_depot',
        x: fob.x + dirX * 85,
        y: fob.y + 155,
      });
      return;
    }
    if (
      difficulty !== 'recruit' &&
      !myUnits.some((u) => u.type === 'airfield') &&
      econ.funds >= UNIT_DEFS.airfield.cost + 200
    ) {
      applyOrder(state, {
        kind: 'build_structure',
        faction: aiFaction,
        engineerIds: [engineers[0].id],
        structureType: 'airfield',
        x: fob.x - dirX * 85,
        y: fob.y - 155,
      });
      return;
    }
    if (!radar && difficulty !== 'recruit' && econ.funds >= UNIT_DEFS.radar_tower.cost + 300) {
      applyOrder(state, {
        kind: 'build_structure',
        faction: aiFaction,
        engineerIds: [engineers[0].id],
        structureType: 'radar_tower',
        x: fob.x - dirX * 100,
        y: fob.y + 110,
      });
      return;
    }
    if (
      difficulty !== 'recruit' &&
      myUnits.filter((u) => u.type === 'atgm_bunker').length < 2 &&
      econ.funds >= UNIT_DEFS.atgm_bunker.cost + 450
    ) {
      applyOrder(state, {
        kind: 'build_structure',
        faction: aiFaction,
        engineerIds: [engineers[0].id],
        structureType: 'atgm_bunker',
        x: fob.x + dirX * 260,
        y: fob.y + (Math.random() > 0.5 ? 120 : -120),
      });
      return;
    }
  }

  if (myUnits.filter((u) => u.type === 'engineer_squad').length < 3 && fob.buildQueue.length === 0) {
    if (econ.funds >= UNIT_DEFS.engineer_squad.cost) {
      applyOrder(state, {
        kind: 'build_unit',
        faction: aiFaction,
        structureId: fob.id,
        unitType: 'engineer_squad',
      });
    }
  }

  // 3. Train Combined Arms
  if (barracks && barracks.buildQueue.length < 2 && econ.funds >= 220) {
    const r = Math.random();
    const pick: UnitTypeId = r < 0.52 ? 'rifle_squad' : r < 0.85 ? 'at_team' : 'recon_sniper';
    if (econ.funds >= UNIT_DEFS[pick].cost) {
      applyOrder(state, { kind: 'build_unit', faction: aiFaction, structureId: barracks.id, unitType: pick });
    }
  }

  if (motorPool && motorPool.buildQueue.length < 2 && econ.funds >= 450) {
    const tankCount = myUnits.filter((u) => u.type === 'mbt_abrams').length;
    const aaCount = myUnits.filter((u) => u.type === 'mobile_sam').length;
    const artyCount = myUnits.filter((u) => u.type === 'spg_howitzer').length;
    let pick: UnitTypeId = 'ifv_bradley';
    if (tankCount < 4 || Math.random() < 0.48) pick = 'mbt_abrams';
    else if (aaCount < 2) pick = 'mobile_sam';
    else if (artyCount < 2 && difficulty !== 'recruit') pick = 'spg_howitzer';
    if (econ.funds >= UNIT_DEFS[pick].cost) {
      applyOrder(state, { kind: 'build_unit', faction: aiFaction, structureId: motorPool.id, unitType: pick });
    }
  }

  if (supplyDepot && supplyDepot.buildQueue.length === 0 && myUnits.filter((u) => u.type === 'supply_truck').length < 2) {
    if (econ.funds >= UNIT_DEFS.supply_truck.cost) {
      applyOrder(state, { kind: 'build_unit', faction: aiFaction, structureId: supplyDepot.id, unitType: 'supply_truck' });
    }
  }

  if (airfield && airfield.buildQueue.length < 1 && difficulty !== 'recruit' && econ.funds >= 800) {
    const uavCount = myUnits.filter((u) => u.type === 'recon_uav').length;
    const pick: UnitTypeId =
      uavCount === 0 ? 'recon_uav' : Math.random() < 0.65 ? 'attack_heli' : 'strike_fighter';
    if (econ.funds >= UNIT_DEFS[pick].cost) {
      applyOrder(state, { kind: 'build_unit', faction: aiFaction, structureId: airfield.id, unitType: pick });
    }
  }

  // 4. Base defense
  const threatNearFob = enemies.find((e) => dist(e.x, e.y, fob.x, fob.y) < 560);
  const idleCombat = myUnits.filter(
    (u) =>
      UNIT_DEFS[u.type].speed > 0 &&
      UNIT_DEFS[u.type].damage > 0 &&
      !u.targetX &&
      !u.targetUnitId &&
      !u.returningToBase
  );

  if (threatNearFob && idleCombat.length > 0) {
    applyOrder(state, {
      kind: 'move',
      faction: aiFaction,
      unitIds: idleCombat.map((u) => u.id),
      x: threatNearFob.x,
      y: threatNearFob.y,
      attackMove: true,
    });
    return;
  }

  // 5. Launch offensive waves
  const waveSize =
    difficulty === 'recruit' ? 5 : difficulty === 'veteran' ? 6 : difficulty === 'commander' ? 8 : 10;
  if (idleCombat.length >= waveSize && enemies.length > 0) {
    const targetFob = enemies.find((e) => e.type === 'command_fob') || enemies[0];
    applyOrder(state, {
      kind: 'move',
      faction: aiFaction,
      unitIds: idleCombat.map((u) => u.id),
      x: targetFob.x,
      y: targetFob.y,
      attackMove: true,
    });

    const supplyTruck = myUnits.find((u) => u.type === 'supply_truck' && !u.targetX);
    if (supplyTruck) {
      applyOrder(state, {
        kind: 'move',
        faction: aiFaction,
        unitIds: [supplyTruck.id],
        x: (fob.x + targetFob.x) * 0.5,
        y: (fob.y + targetFob.y) * 0.5,
      });
    }
  }
}
