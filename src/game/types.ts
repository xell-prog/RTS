export type FactionId = 'coalition' | 'opfor';

export type GameMode = 'conquest' | 'custom' | 'ranked_mp' | 'custom_mp';

export type AIDifficulty = 'recruit' | 'veteran' | 'commander' | 'brutal';

export type WeatherType = 'clear' | 'overcast' | 'sandstorm' | 'night_ops';

export interface GameOptions {
  // Graphics & Display (Rusted Warfare style)
  renderScale: number; // 0.75 | 1 | 1.25
  showUnitHealth: 'always' | 'damaged' | 'selected';
  showAmmoIndicators: boolean;
  showRangeRings: boolean;
  screenShake: boolean;
  weatherEffects: boolean;
  highContrastTeamColors: boolean;
  // Audio
  sfxVolume: number; // 0 - 100
  ambientVolume: number; // 0 - 100
  radioVoiceConfirm: boolean;
  // Controls & Gameplay
  scrollSpeed: number; // 0.5 - 2.0
  edgeScrolling: boolean;
  smartSelection: boolean; // double click selects all same type in view
  autoPauseOnMenu: boolean;
  defaultGameSpeed: number; // 1 | 1.5 | 2
}

export type TerrainKind = 'forest' | 'urban' | 'ridge' | 'water' | 'bridge' | 'road';

export interface TerrainPoint {
  x: number;
  y: number;
}

export interface TerrainZone {
  id: string;
  kind: TerrainKind;
  x: number;
  y: number;
  w: number;
  h: number;
  points?: TerrainPoint[];
  width?: number;
  polygon?: TerrainPoint[];
  label?: string;
}

export interface ResourceNode {
  id: string;
  x: number;
  y: number;
  richness: number; // supply per second multiplier (1.0 = standard, 1.5 = rich)
  occupiedByUnitId?: string;
}

export interface GameMapDef {
  id: string;
  name: string;
  region: string;
  description: string;
  width: number;
  height: number;
  biome: 'desert' | 'temperate' | 'coastal' | 'alpine';
  terrain: TerrainZone[];
  oilNodes: ResourceNode[];
  spawns: {
    coalition: { x: number; y: number };
    opfor: { x: number; y: number };
  };
}

export type UnitCategory = 'structure' | 'infantry' | 'armor' | 'support' | 'air';

export type UnitTypeId =
  // Structures
  | 'command_fob'
  | 'oil_pumpjack'
  | 'supply_depot'
  | 'barracks'
  | 'motor_pool'
  | 'airfield'
  | 'mg_bunker'
  | 'atgm_bunker'
  | 'sam_battery'
  | 'radar_tower'
  // Infantry
  | 'rifle_squad'
  | 'at_team'
  | 'recon_sniper'
  | 'engineer_squad'
  // Ground Vehicles & Armor
  | 'recon_humvee'
  | 'ifv_bradley'
  | 'mbt_abrams'
  | 'spg_howitzer'
  | 'mobile_sam'
  | 'supply_truck'
  // Air Units
  | 'recon_uav'
  | 'attack_heli'
  | 'strike_fighter';

export interface UnitDef {
  id: UnitTypeId;
  name: string;
  shortName: string;
  category: UnitCategory;
  description: string;
  cost: number;
  buildTime: number; // seconds
  maxHp: number;
  radius: number;
  // Realistic combat stats
  speed: number; // world px/s (0 for structures)
  turnSpeed: number; // rad/s
  sightRange: number;
  radarRange: number; // detects signatures beyond direct LoS
  weaponRange: number;
  minRange: number;
  damage: number;
  armorPiercing: number; // 0..1 (1 ignores armor)
  splashRadius: number;
  reloadTime: number; // seconds
  maxAmmo: number; // 0 = unlimited
  projectileSpeed: number;
  projectileType: 'bullet' | 'autocannon' | 'apfsds' | 'atgm' | 'artillery' | 'sam' | 'bomb';
  canTargetGround: boolean;
  canTargetAir: boolean;
  // Directional armor (damage multiplier: lower = tougher)
  armorFront: number;
  armorSide: number;
  armorRear: number;
  // Special abilities
  incomePerSec?: number;
  builds?: UnitTypeId[];
  canBuildStructures?: boolean;
  canRepair?: boolean;
  resupplyRadius?: number;
  stealthInCover?: boolean;
  transportCap?: number;
  isAir?: boolean;
  isAmphibious?: boolean;
  suppressionPower?: number;
  smokeCharges?: number;
}

export interface BuildQueueItem {
  unitType: UnitTypeId;
  remainingTime: number;
  totalTime: number;
}

export interface UnitInstance {
  id: string;
  type: UnitTypeId;
  faction: FactionId;
  x: number;
  y: number;
  hullAngle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloadCooldown: number;
  suppression: number; // 0..100
  smokeCharges: number;
  smokeCooldown: number;
  // Orders
  targetX?: number;
  targetY?: number;
  attackMove?: boolean;
  targetUnitId?: string;
  buildSite?: {
    type: UnitTypeId;
    x: number;
    y: number;
    nodeId?: string;
  };
  repairTargetId?: string;
  rallyX?: number;
  rallyY?: number;
  // Production / Construction
  constructionProgress: number; // 0..1
  buildQueue: BuildQueueItem[];
  upgradeLevel: number; // 1..3
  // Transport
  cargoIds: string[];
  embarkedInId?: string;
  // Strike jet rearm state
  returningToBase?: boolean;
  // Visual/Combat tracking
  lastHitTime: number;
  kills: number;
}

export interface Projectile {
  id: string;
  faction: FactionId;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  targetUnitId?: string;
  speed: number;
  damage: number;
  armorPiercing: number;
  splashRadius: number;
  suppressionPower: number;
  type: UnitDef['projectileType'];
  canTargetAir: boolean;
  progress: number;
  totalDist: number;
}

export interface Wreckage {
  id: string;
  x: number;
  y: number;
  angle: number;
  radius: number;
  kind: 'vehicle' | 'crater' | 'structure';
  createdAt: number;
}

export interface SmokeCloud {
  id: string;
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
}

export interface TrackMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export interface VisualEffect {
  id: string;
  kind: 'explosion' | 'smoke' | 'muzzle' | 'impact' | 'ping' | 'shockwave' | 'spark' | 'dust' | 'callout';
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  angle?: number;
  vx?: number;
  vy?: number;
  text?: string;
  color?: string;
}

export interface GameConfig {
  mode: GameMode;
  mapId: string;
  startingFunds: number;
  incomeMultiplier: number;
  fogOfWar: boolean;
  weather: WeatherType;
  aiDifficulty: AIDifficulty;
  unitCap: number;
  playerFaction: FactionId;
  missionId?: string;
}

export interface FactionEconomy {
  funds: number;
  incomePerSec: number;
  unitCount: number;
  kills: number;
  losses: number;
}

export interface GameState {
  tick: number;
  elapsed: number;
  paused: boolean;
  gameSpeed: number;
  config: GameConfig;
  map: GameMapDef;
  units: UnitInstance[];
  projectiles: Projectile[];
  wreckages: Wreckage[];
  smokeClouds: SmokeCloud[];
  trackMarks: TrackMark[];
  effects: VisualEffect[];
  economy: Record<FactionId, FactionEconomy>;
  winner: FactionId | null;
  winReason: string | null;
  nextId: number;
}

export type PlayerOrder =
  | { kind: 'move'; faction: FactionId; unitIds: string[]; x: number; y: number; attackMove?: boolean }
  | { kind: 'attack'; faction: FactionId; unitIds: string[]; targetId: string }
  | { kind: 'build_unit'; faction: FactionId; structureId: string; unitType: UnitTypeId }
  | { kind: 'cancel_build'; faction: FactionId; structureId: string; index: number }
  | { kind: 'build_structure'; faction: FactionId; engineerIds: string[]; structureType: UnitTypeId; x: number; y: number }
  | { kind: 'upgrade_structure'; faction: FactionId; structureId: string }
  | { kind: 'set_rally'; faction: FactionId; structureId: string; x: number; y: number }
  | { kind: 'unload_cargo'; faction: FactionId; transportId: string }
  | { kind: 'board_transport'; faction: FactionId; unitIds: string[]; transportId: string }
  | { kind: 'repair_unit'; faction: FactionId; engineerIds: string[]; targetId: string }
  | { kind: 'deploy_smoke'; faction: FactionId; unitIds: string[] }
  | { kind: 'stop'; faction: FactionId; unitIds: string[] }
  | { kind: 'sell_structure'; faction: FactionId; structureId: string };

export interface ConquestMission {
  id: string;
  order: number;
  codename: string;
  title: string;
  theater: string;
  image: string;
  mapId: string;
  difficulty: AIDifficulty;
  startingFunds: number;
  enemyBonusIncome: number;
  weather: WeatherType;
  briefing: string;
  objectives: string[];
}

export interface MultiplayerRoomInfo {
  roomId: string;
  name: string;
  hostName: string;
  mapId: string;
  playerCount: number;
  maxPlayers: number;
  status: 'waiting' | 'playing';
  ranked: boolean;
}
