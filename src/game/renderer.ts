import { UNIT_DEFS } from './catalog.ts';
import { distToPolylineSq, distToSegmentSq, getTerrainAt, isPointInZone, isUnitVisibleToFaction, pointInPolygon } from './engine.ts';
import { FactionId, GameMapDef, GameOptions, GameState, TerrainZone, UnitInstance, UnitTypeId } from './types.ts';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface RenderContextData {
  state: GameState;
  camera: CameraState;
  playerFaction: FactionId;
  selectedIds: Set<string>;
  selectionBox: { x1: number; y1: number; x2: number; y2: number } | null;
  buildPreview: { type: UnitTypeId; worldX: number; worldY: number; valid: boolean } | null;
  options: GameOptions;
  shakeAmount: number;
}

// ==================== PROCEDURAL NOISE & HEIGHTFIELD ENGINE ====================

function hash2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function valNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  // Quintic smoothstep for zero grid creases
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valNoise(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function ridgedFbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    const n = valNoise(x * freq, y * freq, seed + i * 131);
    let signal = 1 - Math.abs(n * 2 - 1);
    signal = signal * signal * weight;
    weight = Math.max(0.15, Math.min(1, signal * 1.8));
    sum += signal * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.11;
  }
  return sum / norm;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function seededRand(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ==================== CODED BOTANICAL TREE CANOPY LIBRARY ====================

let treeSpriteSheet: HTMLCanvasElement[] | null = null;
let treeSpriteBiome: string | null = null;

function getBotanicalTreeSprites(biome: GameMapDef['biome']): HTMLCanvasElement[] {
  if (treeSpriteSheet && treeSpriteBiome === biome) return treeSpriteSheet;
  const sprites: HTMLCanvasElement[] = [];

  const leafPalettes =
    biome === 'desert'
      ? [
          ['#2c451e', '#41632c', '#5d8540'],
          ['#324c22', '#496b30', '#698f46'],
        ]
      : biome === 'alpine'
        ? [
            ['#172d1b', '#234227', '#38603c'],
            ['#1b3320', '#2b4d30', '#446d46'],
          ]
        : [
            ['#1b3215', '#2c4d21', '#467032'],
            ['#213817', '#355726', '#567c39'],
            ['#2a411a', '#435e28', '#68823c'],
            ['#182d16', '#254422', '#3a6434'],
          ];

  for (let v = 0; v < 8; v++) {
    const size = 96;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const tctx = c.getContext('2d')!;
    const rand = seededRand(8800 + v * 173);
    const pal = leafPalettes[v % leafPalettes.length];
    const isConifer = biome === 'alpine' ? v % 4 !== 0 : v % 2 === 1;
    const cx = size * 0.5;
    const cy = size * 0.5;

    if (isConifer) {
      // Multi-tiered star-branch pine / spruce tree viewed from overhead
      const layers = 5;
      for (let L = 0; L < layers; L++) {
        const layerRad = (34 - L * 5.6) * (0.92 + rand() * 0.12);
        const spikes = 12 + (L % 2) * 2;
        const off = -L * 1.4; // subtle sunlit crown lean NW
        tctx.fillStyle = L === 0 ? pal[0] : L < 3 ? pal[1] : pal[2];
        tctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const ang = (i * Math.PI) / spikes + L * 0.35;
          const r = i % 2 === 0 ? layerRad * (0.85 + rand() * 0.22) : layerRad * 0.44;
          const px = cx + off + Math.cos(ang) * r;
          const py = cy + off + Math.sin(ang) * r;
          if (i === 0) tctx.moveTo(px, py);
          else tctx.lineTo(px, py);
        }
        tctx.closePath();
        tctx.fill();
      }
      tctx.fillStyle = 'rgba(235, 255, 210, 0.28)';
      tctx.beginPath();
      tctx.arc(cx - 6, cy - 6, 5.5, 0, Math.PI * 2);
      tctx.fill();
    } else {
      // Deciduous oak / broadleaf multi-cluster canopy with shaded crevices
      const clusters = 15;
      for (let k = 0; k < clusters; k++) {
        const ang = (k / clusters) * Math.PI * 2 + (rand() - 0.5) * 0.4;
        const dist = 9 + rand() * 14;
        const lr = 10 + rand() * 8;
        const lx = cx + Math.cos(ang) * dist;
        const ly = cy + Math.sin(ang) * dist;
        const shade = lx + ly < cx + cy ? pal[2] : pal[0];
        tctx.fillStyle = shade;
        tctx.beginPath();
        tctx.arc(lx, ly, lr, 0, Math.PI * 2);
        tctx.fill();
      }
      // Sunlit upper crown foliage clusters + fine outer leaf texture
      for (let k = 0; k < 10; k++) {
        const ang = rand() * Math.PI * 2;
        const dist = rand() * 12;
        const lx = cx - 3.5 + Math.cos(ang) * dist;
        const ly = cy - 3.5 + Math.sin(ang) * dist;
        tctx.fillStyle = lx + ly < cx + cy - 3 ? pal[2] : pal[1];
        tctx.beginPath();
        tctx.arc(lx, ly, 7 + rand() * 5.5, 0, Math.PI * 2);
        tctx.fill();
      }
      tctx.fillStyle = 'rgba(240, 255, 210, 0.14)';
      for (let k = 0; k < 6; k++) {
        const lx = cx - 7 + (rand() - 0.5) * 18;
        const ly = cy - 7 + (rand() - 0.5) * 18;
        tctx.beginPath();
        tctx.arc(lx, ly, 2.5 + rand() * 2.5, 0, Math.PI * 2);
        tctx.fill();
      }
    }
    sprites.push(c);
  }

  treeSpriteSheet = sprites;
  treeSpriteBiome = biome;
  return sprites;
}

// ==================== WORLD PROP CACHES FOR SHARP DPR RENDERING ====================

interface WorldBuildingProp {
  x: number;
  y: number;
  w: number;
  h: number;
  roofColor: string;
  wallColor: string;
  elev: number;
  pitched: boolean;
  hasSolar: boolean;
  hasTier: boolean;
  hasSkylight: boolean;
  hvacSide: number;
}

interface WorldCylTankProp {
  x: number;
  y: number;
  r: number;
}

interface WorldCarProp {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  isTruck: boolean;
}

interface WorldTreeProp {
  x: number;
  y: number;
  size: number;
  angle: number;
  variant: number;
}

interface WorldBoulderProp {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  shade: number;
  variant: number;
}

interface WorldGrassTuftProp {
  x: number;
  y: number;
  size: number;
  angle: number;
  tone: number;
}

let cachedBuildings: WorldBuildingProp[] = [];
let cachedCylTanks: WorldCylTankProp[] = [];
let cachedParkedCars: WorldCarProp[] = [];
let cachedTrees: WorldTreeProp[] = [];
let cachedBoulders: WorldBoulderProp[] = [];
let cachedGrassTufts: WorldGrassTuftProp[] = [];

// ==================== STATE CACHES ====================

let activeFogCanvas: HTMLCanvasElement | null = null;
let exploredFogCanvas: HTMLCanvasElement | null = null;
let fogSessionKey = '';
let lastFogTick = -1;

let terrainCacheCanvas: HTMLCanvasElement | null = null;
let cachedMapId: string | null = null;
let satelliteNoisePatternCanvas: HTMLCanvasElement | null = null;

interface WeatherDrop {
  xFrac: number;
  yFrac: number;
  speed: number;
  length: number;
  alpha: number;
  width: number;
  layer: number;
}
let rainParticles: WeatherDrop[] | null = null;
let sandParticles: WeatherDrop[] | null = null;

function getRainParticles(): WeatherDrop[] {
  if (rainParticles) return rainParticles;
  const rand = seededRand(441122);
  rainParticles = [];
  for (let i = 0; i < 300; i++) {
    const layer = rand();
    rainParticles.push({
      xFrac: rand(),
      yFrac: rand(),
      speed: 640 + layer * 480,
      length: 14 + layer * 24,
      alpha: 0.14 + layer * 0.22,
      width: 0.7 + layer * 0.8,
      layer,
    });
  }
  return rainParticles;
}

function getSandParticles(): WeatherDrop[] {
  if (sandParticles) return sandParticles;
  const rand = seededRand(778899);
  sandParticles = [];
  for (let i = 0; i < 180; i++) {
    const layer = rand();
    sandParticles.push({
      xFrac: rand(),
      yFrac: rand(),
      speed: 340 + layer * 420,
      length: 48 + layer * 110,
      alpha: 0.08 + layer * 0.16,
      width: 1.1 + layer * 2.3,
      layer,
    });
  }
  return sandParticles;
}

const unitRecoilTrack = new Map<string, { prevCooldown: number; lastFiredElapsed: number }>();

function getUnitRecoil(u: UnitInstance, elapsed: number): number {
  let entry = unitRecoilTrack.get(u.id);
  if (!entry) {
    entry = { prevCooldown: u.reloadCooldown, lastFiredElapsed: -10 };
    unitRecoilTrack.set(u.id, entry);
  }
  if (u.reloadCooldown > entry.prevCooldown + 0.12) {
    entry.lastFiredElapsed = elapsed;
  }
  entry.prevCooldown = u.reloadCooldown;
  const dt = elapsed - entry.lastFiredElapsed;
  if (dt >= 0 && dt < 0.28) {
    return dt < 0.06 ? dt / 0.06 : Math.max(0, 1 - (dt - 0.06) / 0.22);
  }
  return 0;
}

function getSatelliteNoiseTile(): HTMLCanvasElement {
  if (satelliteNoisePatternCanvas) return satelliteNoisePatternCanvas;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rand = seededRand(90210);

  for (let i = 0; i < d.length; i += 4) {
    const lum = rand();
    const val = lum > 0.5 ? 255 : 0;
    const alpha = Math.abs(lum - 0.5) * 34;
    d[i] = val;
    d[i + 1] = val;
    d[i + 2] = val;
    d[i + 3] = Math.min(20, Math.round(alpha));
  }
  ctx.putImageData(img, 0, 0);
  satelliteNoisePatternCanvas = c;
  return c;
}

export function getTerrainCacheCanvas(map: GameMapDef): HTMLCanvasElement {
  if (!terrainCacheCanvas || cachedMapId !== map.id) {
    terrainCacheCanvas = buildTerrainCache(map);
    cachedMapId = map.id;
  }
  return terrainCacheCanvas;
}

// ==================== CODED CONTINUOUS HILLSHADED HEIGHTFIELD ====================

function signedDistToZone(wx: number, wy: number, z: TerrainZone): number {
  if (z.points && z.points.length >= 2) {
    const half = (z.width || 220) * 0.5;
    return half - Math.sqrt(distToPolylineSq(wx, wy, z.points));
  }
  if (z.polygon && z.polygon.length >= 3) {
    const poly = z.polygon;
    let minSq = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const dSq = distToSegmentSq(wx, wy, poly[j].x, poly[j].y, poly[i].x, poly[i].y);
      if (dSq < minSq) minSq = dSq;
    }
    const d = Math.sqrt(minSq);
    return pointInPolygon(wx, wy, poly) ? d : -d;
  }
  const dx = Math.max(z.x - wx, 0, wx - (z.x + z.w));
  const dy = Math.max(z.y - wy, 0, wy - (z.y + z.h));
  const distOut = Math.hypot(dx, dy);
  if (distOut > 0) return -distOut;
  return Math.min(wx - z.x, z.x + z.w - wx, wy - z.y, z.y + z.h - wy);
}

function buildHeightfieldReliefCanvas(map: GameMapDef): HTMLCanvasElement {
  const hmScale = Math.min(0.42, 3200 / Math.max(map.width, map.height));
  const hw = Math.max(280, Math.ceil(map.width * hmScale));
  const hh = Math.max(170, Math.ceil(map.height * hmScale));
  const c = document.createElement('canvas');
  c.width = hw;
  c.height = hh;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(hw, hh);
  const px = img.data;

  const ridgeZones = map.terrain.filter((z) => z.kind === 'ridge');
  const waterZones = map.terrain.filter((z) => z.kind === 'water');
  const isOpenSea = map.biome === 'coastal' || (map.biome === 'desert' && waterZones.length > 0);
  const seed = map.width * 7 + map.height * 13 + map.oilNodes.length * 37;

  const elev = new Float32Array(hw * hh);
  const waterMask = new Float32Array(hw * hh);
  const ridgeMask = new Float32Array(hw * hh);
  const detailNoise = new Float32Array(hw * hh);
  const microNoise = new Float32Array(hw * hh);
  const moistureNoise = new Float32Array(hw * hh);
  const soilPatchNoise = new Float32Array(hw * hh);

  // Pass 1: High-res continuous natural heightfield + mountain erosion gullies + bathymetry
  for (let py = 0; py < hh; py++) {
    const wy = py / hmScale;
    for (let pxIdx = 0; pxIdx < hw; pxIdx++) {
      const wx = pxIdx / hmScale;
      const idx = py * hw + pxIdx;

      const macro = fbm(wx * 0.0005, wy * 0.0005, 4, seed);
      const mid = fbm(wx * 0.0022, wy * 0.0022, 3, seed + 51);
      const fine = valNoise(wx * 0.016, wy * 0.016, seed + 109);
      const micro = valNoise(wx * 0.052, wy * 0.052, seed + 313);
      const moist = fbm(wx * 0.0011, wy * 0.0011, 3, seed + 509);
      const soilPatch = valNoise(wx * 0.0046, wy * 0.0046, seed + 773);
      detailNoise[idx] = fine;
      microNoise[idx] = micro;
      moistureNoise[idx] = moist;
      soilPatchNoise[idx] = soilPatch;

      let h = macro * 0.24 + mid * 0.1 + fine * 0.045 + micro * 0.02;

      // Wind-carved desert sand dunes & dry gravel wadi channels
      if (map.biome === 'desert') {
        const dunePhase = wx * 0.012 + wy * 0.0055 + (macro - 0.5) * 6.5 + (mid - 0.5) * 2.4;
        const duneWave = Math.sin(dunePhase);
        const duneAsym = duneWave * 0.5 + Math.sin(dunePhase * 2 - 0.85) * 0.17;
        const wadi = 1 - Math.abs(fbm(wx * 0.00085, wy * 0.00085, 3, seed + 223) * 2 - 1);
        const wadiCarve = smoothstep(0.83, 0.98, wadi) * 0.19;
        h += duneAsym * 0.11 - wadiCarve;
      }

      // Continuous organic mountain escarpments with ridged strata & branching erosion ravines
      let maxRidge = 0;
      for (let r = 0; r < ridgeZones.length; r++) {
        const z = ridgeZones[r];
        if (wx < z.x - 165 || wx > z.x + z.w + 165 || wy < z.y - 165 || wy > z.y + z.h + 165) continue;
        const warpX = (mid - 0.5) * 116 + (fine - 0.5) * 32;
        const warpY = (macro - 0.5) * 116 + (fine - 0.5) * 32;
        const signed = signedDistToZone(wx + warpX, wy + warpY, z);
        if (signed > -105) {
          const falloff = smoothstep(-90, 75, signed);
          if (falloff > maxRidge) maxRidge = falloff;
        }
      }

      if (maxRidge > 0.01) {
        const crag = ridgedFbm(wx * 0.0036, wy * 0.0036, 4, seed + 401);
        const gullyWarp = fbm(wx * 0.0085 + crag * 0.6, wy * 0.0085, 3, seed + 607);
        const ravine = 1 - Math.abs(gullyWarp * 2 - 1);
        const gullyCarve = smoothstep(0.7, 0.96, ravine) * 0.15 * maxRidge;
        const strata = Math.sin(wx * 0.018 + wy * 0.012 + crag * 4.8) * 0.052;
        const scree = (micro - 0.5) * 0.048;
        h += maxRidge * (0.55 + crag * 0.76 + strata + scree) - gullyCarve;
        ridgeMask[idx] = maxRidge;
      }

      // Organic carved coastline, harbors, glacial lakes & meandering river channels
      let maxWater = 0;
      for (let w = 0; w < waterZones.length; w++) {
        const z = waterZones[w];
        if (wx < z.x - 120 || wx > z.x + z.w + 120 || wy < z.y - 120 || wy > z.y + z.h + 120) continue;
        const warpX = (mid - 0.5) * 72 + (fine - 0.5) * 24;
        const warpY = (macro - 0.5) * 56 + (fine - 0.5) * 22;
        const signed = signedDistToZone(wx + warpX, wy + warpY, z);
        if (signed > -65) {
          const depth = smoothstep(-44, 58, signed);
          if (depth > maxWater) maxWater = depth;
        }
      }
      waterMask[idx] = maxWater;
      if (maxWater > 0) {
        h = lerp(h, -0.35 - maxWater * 0.5, smoothstep(0.05, 0.35, maxWater));
      }

      elev[idx] = h;
    }
  }

  // Pass 2: Analytical NW Solar Hillshade + 10-Step Ray-Marched Cliff Shadows + Photogrammetry Earth Grading
  const lightX = -0.7;
  const lightY = -0.7;
  const lightZ = 0.52;
  const lightLen = Math.hypot(lightX, lightY, lightZ);
  const lx = lightX / lightLen;
  const ly = lightY / lightLen;
  const lz = lightZ / lightLen;
  const reliefGain = map.biome === 'desert' ? 12.5 : 16.5;

  for (let py = 0; py < hh; py++) {
    const pyUp = py > 0 ? py - 1 : py;
    const pyDn = py < hh - 1 ? py + 1 : py;
    for (let pxIdx = 0; pxIdx < hw; pxIdx++) {
      const pxL = pxIdx > 0 ? pxIdx - 1 : pxIdx;
      const pxR = pxIdx < hw - 1 ? pxIdx + 1 : pxIdx;
      const idx = py * hw + pxIdx;

      const dhdx = (elev[py * hw + pxR] - elev[py * hw + pxL]) * reliefGain;
      const dhdy = (elev[pyDn * hw + pxIdx] - elev[pyUp * hw + pxIdx]) * reliefGain;
      const nx = -dhdx;
      const ny = -dhdy;
      const nz = 1.0;
      const nLen = Math.hypot(nx, ny, nz);
      const ndotl = (nx * lx + ny * ly + nz * lz) / nLen;
      let shade = clamp01(0.42 + ndotl * 0.76);

      const h = elev[idx];
      const wm = waterMask[idx];
      const rm = ridgeMask[idx];
      const fine = detailNoise[idx];
      const micro = microNoise[idx];
      const moist = moistureNoise[idx];
      const soilPatch = soilPatchNoise[idx];

      // Ray-march 10 samples toward NW sun for sharp mountain cliff cast shadows
      if (wm < 0.22) {
        let shadowOcc = 0;
        const rayStep = 3.0;
        const slopeAllowance = 0.04;
        for (let s = 1; s <= 10; s++) {
          const sx = Math.round(pxIdx + lx * s * rayStep);
          const sy = Math.round(py + ly * s * rayStep);
          if (sx < 0 || sx >= hw || sy < 0 || sy >= hh) break;
          const blockerH = elev[sy * hw + sx];
          const diff = blockerH - (h + s * slopeAllowance);
          if (diff > 0) {
            shadowOcc = Math.max(shadowOcc, Math.min(1, diff * 2.9));
          }
        }
        if (shadowOcc > 0) {
          shade *= 1 - shadowOcc * 0.48;
        }
      }

      let r = 128;
      let g = 128;
      let b = 128;

      if (wm > 0.22) {
        const d = clamp01((wm - 0.22) / 0.78);
        const shoalBar = smoothstep(0.46, 0.78, moist) * (1 - d) * 0.28;
        const ripple = (fine - 0.5) * 10 + (micro - 0.5) * 5;
        if (isOpenSea) {
          // Coastal Black Sea / Red Sea satellite bathymetry: warm sunlit seabed -> turquoise shelf -> deep marine navy
          if (d < 0.08) {
            const foam = smoothstep(0.05, 0.0, d);
            r = lerp(52, 224, foam * 0.78) + ripple * 0.4;
            g = lerp(124, 232, foam * 0.78) + ripple * 0.5;
            b = lerp(132, 226, foam * 0.78) + ripple * 0.5;
          } else {
            r = lerp(42, 13, d) + shoalBar * 44 + ripple * 0.3;
            g = lerp(116, 40, d) + shoalBar * 48 + ripple * 0.6;
            b = lerp(128, 66, d) + shoalBar * 26 + ripple * 0.85;
          }
        } else if (map.biome === 'alpine') {
          // Alpine glacial lake & cold mountain river: deep mineral slate-teal
          if (d < 0.1) {
            const edge = 1 - d / 0.1;
            r = lerp(34, 88, edge * 0.5) + ripple * 0.3;
            g = lerp(74, 114, edge * 0.5) + ripple * 0.5;
            b = lerp(84, 110, edge * 0.5) + ripple * 0.6;
          } else {
            r = lerp(32, 18, d) + shoalBar * 18 + ripple * 0.3;
            g = lerp(72, 46, d) + shoalBar * 26 + ripple * 0.5;
            b = lerp(82, 58, d) + shoalBar * 22 + ripple * 0.65;
          }
        } else {
          // Inland temperate river (Dnipro / Fulda style): mineral olive-teal & deep silt eddies
          const siltPlume = smoothstep(0.5, 0.8, soilPatch) * (1 - d) * 0.24;
          if (d < 0.11) {
            const bank = 1 - d / 0.11;
            r = lerp(36, 78, bank * 0.58) + siltPlume * 26 + ripple * 0.35;
            g = lerp(66, 86, bank * 0.58) + siltPlume * 22 + ripple * 0.45;
            b = lerp(64, 62, bank * 0.58) + ripple * 0.45;
          } else {
            r = lerp(36, 22, d) + siltPlume * 28 + ripple * 0.3;
            g = lerp(66, 48, d) + siltPlume * 24 + ripple * 0.5;
            b = lerp(64, 52, d) + shoalBar * 16 + ripple * 0.55;
          }
        }
      } else if (wm > 0.04) {
        // Organic sandy / pebble / muddy reed riverbank shoreline
        const wet = smoothstep(0.04, 0.22, wm);
        const pebble = (micro - 0.5) * 16;
        if (isOpenSea) {
          r = lerp(212, 146, wet) + (fine - 0.5) * 18 + pebble;
          g = lerp(194, 128, wet) + (fine - 0.5) * 15 + pebble * 0.9;
          b = lerp(152, 98, wet) + (fine - 0.5) * 12 + pebble * 0.7;
        } else {
          r = lerp(142, 94, wet) + (fine - 0.5) * 15 + pebble;
          g = lerp(136, 88, wet) + (fine - 0.5) * 13 + pebble * 0.9;
          b = lerp(104, 68, wet) + (fine - 0.5) * 10 + pebble * 0.7;
        }
      } else {
        // Real satellite land photogrammetry colors + geological strata + grass/stone speckle
        const microVar = (micro - 0.5) * 18;
        const fineVar = (fine - 0.5) * 20;
        const stoneSpeck = micro > 0.86 && soilPatch > 0.45 ? smoothstep(0.86, 0.98, micro) * 0.42 : 0;
        const talus = smoothstep(0.11, 0.56, rm);
        const strataBand = Math.sin(pxIdx * 0.14 + py * 0.1 + fine * 3.8) * 10;
        const gullyScrub = rm > 0.12 && shade < 0.58 ? smoothstep(0.58, 0.36, shade) * 0.38 : 0;

        if (map.biome === 'desert') {
          const rockiness = clamp01(rm * 1.35 + smoothstep(0.28, 0.45, h) * 0.42);
          const gravelReg = smoothstep(0.62, 0.85, soilPatch) * (1 - rockiness);
          const sandR = lerp(198, 218, moist) - gravelReg * 38 + fineVar + microVar * 0.7;
          const sandG = lerp(170, 188, moist) - gravelReg * 34 + fineVar * 0.9 + microVar * 0.6;
          const sandB = lerp(126, 144, moist) - gravelReg * 26 + fineVar * 0.7 + microVar * 0.5;
          const rockR = 138 + strataBand + fineVar * 1.2 + microVar;
          const rockG = 118 + strataBand * 0.85 + fineVar + microVar * 0.9;
          const rockB = 94 + strataBand * 0.7 + fineVar * 0.8 + microVar * 0.8;
          r = lerp(sandR, rockR, rockiness);
          g = lerp(sandG, rockG, rockiness);
          b = lerp(sandB, rockB, rockiness);
        } else if (map.biome === 'temperate') {
          const lush = smoothstep(0.32, 0.68, moist);
          const dryMeadow = smoothstep(0.54, 0.82, soilPatch);
          const loamSoil = smoothstep(0.16, 0.34, h);
          let grassR = lerp(94, 66, lush) + dryMeadow * 26 + loamSoil * 12 + fineVar * 0.95 + microVar * 0.7;
          let grassG = lerp(110, 96, lush) + dryMeadow * 14 + loamSoil * 5 + fineVar * 1.05 + microVar * 0.8;
          let grassB = lerp(62, 50, lush) + dryMeadow * 8 + loamSoil * 5 + fineVar * 0.65 + microVar * 0.5;
          if (stoneSpeck > 0) {
            grassR = lerp(grassR, 126, stoneSpeck);
            grassG = lerp(grassG, 122, stoneSpeck);
            grassB = lerp(grassB, 110, stoneSpeck);
          }
          const rockR = 128 + strataBand + fineVar * 1.3 + microVar;
          const rockG = 124 + strataBand + fineVar * 1.2 + microVar;
          const rockB = 112 + strataBand * 0.9 + fineVar + microVar;
          r = lerp(grassR, rockR, talus);
          g = lerp(grassG, rockG, talus);
          b = lerp(grassB, rockB, talus);
        } else if (map.biome === 'coastal') {
          const dry = smoothstep(0.18, 0.38, h) * (1 - moist * 0.45);
          const chalk = smoothstep(0.68, 0.9, soilPatch) * 18;
          let medR = lerp(92, 148, dry) + chalk + fineVar + microVar * 0.7;
          let medG = lerp(108, 136, dry) + chalk + fineVar * 0.9 + microVar * 0.7;
          let medB = lerp(68, 96, dry) + chalk * 0.85 + fineVar * 0.7 + microVar * 0.6;
          if (stoneSpeck > 0) {
            medR = lerp(medR, 152, stoneSpeck);
            medG = lerp(medG, 146, stoneSpeck);
            medB = lerp(medB, 130, stoneSpeck);
          }
          const rockR = 152 + strataBand + fineVar * 1.2 + microVar;
          const rockG = 146 + strataBand + fineVar * 1.1 + microVar;
          const rockB = 132 + strataBand * 0.9 + fineVar + microVar;
          r = lerp(medR, rockR, talus);
          g = lerp(medG, rockG, talus);
          b = lerp(medB, rockB, talus);
        } else {
          const snow = smoothstep(0.65, 0.91, h + (shade - 0.5) * 0.08);
          const drySlope = smoothstep(0.6, 0.85, soilPatch) * 16;
          let valleyR = lerp(70, 86, moist) + drySlope + fineVar * 0.9 + microVar * 0.7;
          let valleyG = lerp(92, 104, moist) + drySlope * 0.7 + fineVar * 1.0 + microVar * 0.8;
          let valleyB = lerp(62, 72, moist) + drySlope * 0.4 + fineVar * 0.7 + microVar * 0.6;
          if (stoneSpeck > 0) {
            valleyR = lerp(valleyR, 122, stoneSpeck);
            valleyG = lerp(valleyG, 124, stoneSpeck);
            valleyB = lerp(valleyB, 120, stoneSpeck);
          }
          const graniteR = 124 + strataBand + fineVar * 1.3 + microVar;
          const graniteG = 126 + strataBand + fineVar * 1.3 + microVar;
          const graniteB = 128 + strataBand + fineVar * 1.2 + microVar;
          r = lerp(valleyR, graniteR, smoothstep(0.08, 0.54, rm));
          g = lerp(valleyG, graniteG, smoothstep(0.08, 0.54, rm));
          b = lerp(valleyB, graniteB, smoothstep(0.08, 0.54, rm));
          r = lerp(r, 240, snow);
          g = lerp(g, 246, snow);
          b = lerp(b, 252, snow);
        }

        if (gullyScrub > 0) {
          r = lerp(r, 52, gullyScrub);
          g = lerp(g, 68, gullyScrub);
          b = lerp(b, 42, gullyScrub);
        }

        // Apply crisp NW directional terrain hillshading + sunlit crest highlights
        const sunTint = shade > 0.66 ? (shade - 0.66) * 26 : 0;
        r = r * shade + sunTint;
        g = g * shade + sunTint * 0.94;
        b = b * shade + sunTint * 0.84;
      }

      const o = idx * 4;
      px[o] = Math.max(0, Math.min(255, r));
      px[o + 1] = Math.max(0, Math.min(255, g));
      px[o + 2] = Math.max(0, Math.min(255, b));
      px[o + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return c;
}

// ==================== CODED COUNTRYSIDE, RICEFIELDS, GRASS & STONES, CITIES & FORESTS ====================

function getNearestZoneTangent(
  wx: number,
  wy: number,
  zones: TerrainZone[]
): { dist: number; angle: number } {
  let bestDistSq = Infinity;
  let bestAng = 0;

  for (let zi = 0; zi < zones.length; zi++) {
    const z = zones[zi];
    if (z.points && z.points.length >= 2) {
      for (let i = 0; i < z.points.length - 1; i++) {
        const a = z.points[i];
        const b = z.points[i + 1];
        const dSq = distToSegmentSq(wx, wy, a.x, a.y, b.x, b.y);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestAng = Math.atan2(b.y - a.y, b.x - a.x);
        }
      }
    } else if (z.polygon && z.polygon.length >= 3) {
      const poly = z.polygon;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[j];
        const b = poly[i];
        const dSq = distToSegmentSq(wx, wy, a.x, a.y, b.x, b.y);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestAng = Math.atan2(b.y - a.y, b.x - a.x);
        }
      }
    } else {
      const cx = z.x + z.w * 0.5;
      const cy = z.y + z.h * 0.5;
      const dx = Math.max(z.x - wx, 0, wx - (z.x + z.w));
      const dy = Math.max(z.y - wy, 0, wy - (z.y + z.h));
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestAng = Math.abs(wx - cx) > Math.abs(wy - cy) ? Math.PI * 0.5 : 0;
      }
    }
  }
  return { dist: Math.sqrt(bestDistSq), angle: bestAng };
}

function drawRicefieldComplex(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  alignAng: number,
  isWarm: boolean,
  nearWater: boolean,
  rand: () => number
): void {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
  const span = Math.max(
    Math.hypot(pts[2].x - pts[0].x, pts[2].y - pts[0].y),
    Math.hypot(pts[3].x - pts[1].x, pts[3].y - pts[1].y)
  );

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();

  // Earthen clay bund base
  ctx.fillStyle = isWarm ? 'rgba(112, 102, 74, 0.36)' : 'rgba(84, 78, 56, 0.38)';
  ctx.fill();
  ctx.clip();

  // Align stepped paddy terraces cleanly with real river contour / road tangent
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(alignAng);

  const paddyCols = rand() > 0.4 ? 3 : 2;
  const paddyRows = rand() > 0.35 ? 3 : 2;
  const halfSpan = span * 0.54;
  const cellW = (halfSpan * 2) / paddyCols;
  const cellH = (halfSpan * 2) / paddyRows;

  const paddyPalettes = nearWater
    ? [
        { fill: 'rgba(34, 68, 66, 0.56)', water: true, shoots: 'rgba(92, 146, 56, 0.5)' }, // flooded mirror paddy
        { fill: 'rgba(68, 114, 42, 0.54)', water: false, shoots: 'rgba(116, 162, 62, 0.24)' }, // lush young rice
        { fill: 'rgba(48, 86, 40, 0.52)', water: true, shoots: 'rgba(84, 134, 52, 0.42)' }, // irrigated mid rice
        { fill: 'rgba(148, 144, 66, 0.46)', water: false, shoots: 'rgba(196, 178, 92, 0.2)' }, // ripening yellow paddy
        { fill: 'rgba(66, 58, 44, 0.48)', water: false, shoots: 'rgba(36, 30, 22, 0.2)' }, // wet tilled paddy mud
      ]
    : [
        { fill: 'rgba(72, 116, 44, 0.52)', water: false, shoots: 'rgba(118, 162, 64, 0.24)' },
        { fill: 'rgba(40, 74, 64, 0.52)', water: true, shoots: 'rgba(88, 140, 54, 0.45)' },
        { fill: 'rgba(154, 146, 72, 0.48)', water: false, shoots: 'rgba(202, 184, 96, 0.2)' },
        { fill: 'rgba(92, 118, 52, 0.46)', water: false, shoots: 'rgba(132, 158, 72, 0.2)' },
      ];

  for (let pr = 0; pr < paddyRows; pr++) {
    for (let pc = 0; pc < paddyCols; pc++) {
      const px = -halfSpan + pc * cellW + 2;
      const py = -halfSpan + pr * cellH + 2;
      const pw = cellW - 4;
      const ph = cellH - 4;
      const state = paddyPalettes[Math.floor(rand() * paddyPalettes.length)];

      ctx.fillStyle = state.fill;
      ctx.fillRect(px, py, pw, ph);

      // Subtle reflective sunlight sheen on flooded paddies
      if (state.water) {
        const sheen = ctx.createLinearGradient(px, py, px + pw, py + ph);
        sheen.addColorStop(0, 'rgba(186, 226, 232, 0.16)');
        sheen.addColorStop(0.55, 'rgba(120, 176, 172, 0.04)');
        sheen.addColorStop(1, 'rgba(16, 34, 34, 0.18)');
        ctx.fillStyle = sheen;
        ctx.fillRect(px, py, pw, ph);
      }

      // Fine rice seedling row lines
      ctx.strokeStyle = state.shoots;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let ry = py + 5; ry < py + ph - 3; ry += 6.5) {
        ctx.moveTo(px + 2, ry);
        ctx.lineTo(px + pw - 2, ry);
      }
      ctx.stroke();

      // Raised grassy/muddy bund dike border around each paddy step
      ctx.strokeStyle = 'rgba(122, 114, 82, 0.58)';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(66, 86, 44, 0.42)';
      ctx.lineWidth = 1.0;
      ctx.strokeRect(px - 1, py - 1, pw + 2, ph + 2);
    }
  }

  // Thin irrigation feeder ditch running along the paddy terrace spine
  ctx.strokeStyle = '#254a4d';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-halfSpan, 0);
  ctx.lineTo(halfSpan, 0);
  ctx.stroke();

  ctx.restore();
  ctx.restore();

  // Outer grassy dike / dirt farm path border
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(142, 132, 102, 0.42)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
}

function drawFieldParcel(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  kind: 'plowed' | 'wheat' | 'crop' | 'pasture' | 'orchard',
  alignAng: number,
  isWarm: boolean,
  rand: () => number
): void {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;

  let fill = 'rgba(72, 96, 48, 0.42)';
  if (kind === 'plowed') {
    fill = isWarm ? 'rgba(92, 74, 54, 0.44)' : 'rgba(62, 52, 40, 0.46)';
  } else if (kind === 'wheat') {
    fill = isWarm ? 'rgba(174, 152, 94, 0.45)' : 'rgba(162, 146, 84, 0.45)';
  } else if (kind === 'crop') {
    fill = isWarm ? 'rgba(84, 108, 56, 0.42)' : 'rgba(60, 88, 42, 0.44)';
  } else if (kind === 'pasture') {
    fill = isWarm ? 'rgba(136, 130, 82, 0.34)' : 'rgba(104, 114, 66, 0.34)';
  } else {
    fill = isWarm ? 'rgba(116, 102, 76, 0.38)' : 'rgba(86, 82, 56, 0.38)';
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  const span = Math.max(
    Math.hypot(pts[2].x - pts[0].x, pts[2].y - pts[0].y),
    Math.hypot(pts[3].x - pts[1].x, pts[3].y - pts[1].y)
  );

  ctx.save();
  ctx.clip();

  // Tractor plow furrows / harvester swaths aligned with real map road/valley angle
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(alignAng);
  const step = kind === 'wheat' ? 14 : kind === 'plowed' ? 8 : 11;
  ctx.strokeStyle = kind === 'plowed' ? 'rgba(20, 14, 10, 0.16)' : 'rgba(255, 250, 224, 0.065)';
  ctx.lineWidth = kind === 'wheat' ? 4.5 : 1.5;
  ctx.beginPath();
  for (let fy = -span * 0.55; fy <= span * 0.55; fy += step) {
    ctx.moveTo(-span * 0.6, fy);
    ctx.lineTo(span * 0.6, fy);
  }
  ctx.stroke();

  if (kind === 'wheat' && rand() > 0.35) {
    // Round golden hay bales casting small SE shadows
    for (let hb = 0; hb < 6; hb++) {
      const bx = (rand() - 0.5) * span * 0.36;
      const by = (rand() - 0.5) * span * 0.32;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.arc(bx + 2, by + 2.2, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8d084';
      ctx.beginPath();
      ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'orchard') {
    // Neat Google-satellite parallel rows of orchard trees / vines
    for (let oy = -span * 0.36; oy <= span * 0.36; oy += 18) {
      for (let ox = -span * 0.36; ox <= span * 0.36; ox += 16) {
        const jx = ox + (rand() - 0.5) * 2.5;
        const jy = oy + (rand() - 0.5) * 2.5;
        ctx.fillStyle = 'rgba(8, 14, 6, 0.34)';
        ctx.beginPath();
        ctx.arc(jx + 2.2, jy + 2.5, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isWarm ? '#3a5727' : '#2d4d21';
        ctx.beginPath();
        ctx.arc(jx, jy, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
  ctx.restore();

  // Subtle field boundary & soil berm
  ctx.strokeStyle = rand() > 0.65 ? 'rgba(154, 138, 108, 0.38)' : 'rgba(28, 44, 18, 0.42)';
  ctx.lineWidth = rand() > 0.65 ? 3.0 : 2.0;
  ctx.stroke();

  // Occasional rural farmstead tucked into a corner of the parcel
  if (rand() > 0.89) {
    const fx = pts[0].x * 0.72 + cx * 0.28;
    const fy = pts[0].y * 0.72 + cy * 0.28;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(alignAng);
    ctx.fillStyle = 'rgba(152, 140, 120, 0.78)';
    ctx.fillRect(-16, -12, 38, 28);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(-7, -4, 19, 11);
    ctx.fillStyle = '#8b4336';
    ctx.fillRect(-10, -7, 19, 11);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(-10, -7, 19, 5.5);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(14, -1, 4.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    cachedTrees.push({
      x: fx + (rand() - 0.5) * 16,
      y: fy + (rand() - 0.5) * 16,
      size: 17 + rand() * 8,
      angle: rand() * Math.PI * 2,
      variant: Math.floor(rand() * 8),
    });
  }
}

function drawCodedCountryside(
  ctx: CanvasRenderingContext2D,
  map: GameMapDef,
  rand: () => number
): void {
  const isWarm = map.biome === 'coastal';
  const waterZones = map.terrain.filter((z) => z.kind === 'water');
  const roadZones = map.terrain.filter((z) => z.kind === 'road');
  const ridgeZones = map.terrain.filter((z) => z.kind === 'ridge');

  const cellW = 285;
  const cellH = 235;
  const cols = Math.floor((map.width - 160) / cellW);
  const rows = Math.floor((map.height - 160) / cellH);

  // Shared perturbed vertex lattice warped subtly along river/valley contours
  const vx: number[][] = [];
  const vy: number[][] = [];
  for (let r = 0; r <= rows; r++) {
    vx[r] = [];
    vy[r] = [];
    for (let c = 0; c <= cols; c++) {
      const baseX = 80 + c * cellW;
      const baseY = 80 + r * cellH;
      const jx = c === 0 || c === cols ? 0 : (rand() - 0.5) * cellW * 0.42;
      const jy = r === 0 || r === rows ? 0 : (rand() - 0.5) * cellH * 0.42;
      vx[r][c] = baseX + jx;
      vy[r][c] = baseY + jy;
    }
  }

  const uplandKinds: Array<'plowed' | 'wheat' | 'crop' | 'pasture' | 'orchard'> = [
    'wheat',
    'crop',
    'plowed',
    'pasture',
    'wheat',
    'crop',
    'orchard',
    'pasture',
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p0 = { x: vx[r][c], y: vy[r][c] };
      const p1 = { x: vx[r][c + 1], y: vy[r][c + 1] };
      const p2 = { x: vx[r + 1][c + 1], y: vy[r + 1][c + 1] };
      const p3 = { x: vx[r + 1][c], y: vy[r + 1][c] };
      const cx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
      const cy = (p0.y + p1.y + p2.y + p3.y) * 0.25;

      const t = getTerrainAt(map, cx, cy);
      if (t.inWater || t.onRidge || t.inUrban || t.inForest || t.onRoad) continue;
      // Leave ~16% uncultivated wild grass & rocky meadow pockets
      if (rand() < 0.16) continue;

      const t0 = getTerrainAt(map, p0.x, p0.y);
      const t2 = getTerrainAt(map, p2.x, p2.y);
      if (t0.inWater || t2.inWater || t0.onRidge || t2.onRidge) continue;

      // Determine real-life geographic alignment & ricefield floodplain placement
      const nearWater = getNearestZoneTangent(cx, cy, waterZones);
      const nearRoad = getNearestZoneTangent(cx, cy, roadZones);
      const nearRidge = getNearestZoneTangent(cx, cy, ridgeZones);

      let alignAng = nearRoad.dist < 1600 ? nearRoad.angle : Math.atan2(p1.y - p0.y, p1.x - p0.x);
      let isRiceZone = false;

      if (nearWater.dist < 980 && map.biome !== 'coastal') {
        // River valley alluvial floodplains (Dnipro, Fulda, Sava) -> contoured ricefields & irrigated terraces
        alignAng = nearWater.angle;
        isRiceZone = rand() < (nearWater.dist < 560 ? 0.78 : 0.45);
      } else if (nearWater.dist < 760 && map.biome === 'coastal') {
        alignAng = nearWater.angle;
        isRiceZone = rand() < 0.34;
      } else if (nearRidge.dist < 380) {
        // Foothill contour terraces following ridge base
        alignAng = nearRidge.angle;
        isRiceZone = map.biome !== 'coastal' && rand() < 0.42;
      }

      if (isRiceZone) {
        drawRicefieldComplex(ctx, [p0, p1, p2, p3], alignAng, isWarm, nearWater.dist < 560, rand);
      } else if (rand() < 0.38) {
        const splitHoriz = rand() > 0.5;
        const frac = 0.4 + rand() * 0.2;
        if (splitHoriz) {
          const mL = { x: lerp(p0.x, p3.x, frac), y: lerp(p0.y, p3.y, frac) };
          const mR = { x: lerp(p1.x, p2.x, frac), y: lerp(p1.y, p2.y, frac) };
          drawFieldParcel(ctx, [p0, p1, mR, mL], uplandKinds[Math.floor(rand() * uplandKinds.length)], alignAng, isWarm, rand);
          drawFieldParcel(ctx, [mL, mR, p2, p3], uplandKinds[Math.floor(rand() * uplandKinds.length)], alignAng, isWarm, rand);
        } else {
          const mT = { x: lerp(p0.x, p1.x, frac), y: lerp(p0.y, p1.y, frac) };
          const mB = { x: lerp(p3.x, p2.x, frac), y: lerp(p3.y, p2.y, frac) };
          drawFieldParcel(ctx, [p0, mT, mB, p3], uplandKinds[Math.floor(rand() * uplandKinds.length)], alignAng, isWarm, rand);
          drawFieldParcel(ctx, [mT, p1, p2, mB], uplandKinds[Math.floor(rand() * uplandKinds.length)], alignAng, isWarm, rand);
        }
      } else {
        drawFieldParcel(ctx, [p0, p1, p2, p3], uplandKinds[Math.floor(rand() * uplandKinds.length)], alignAng, isWarm, rand);
      }

      // Hedgerow windbreak tree belts along ~50% of outer parcel edges
      if (rand() < 0.5) {
        const edgeA = rand() > 0.5 ? p0 : p1;
        const edgeB = rand() > 0.5 ? p1 : p2;
        const treeCount = 4 + Math.floor(rand() * 4);
        for (let k = 0; k < treeCount; k++) {
          const f = (k + 0.5) / treeCount;
          const tx = lerp(edgeA.x, edgeB.x, f) + (rand() - 0.5) * 10;
          const ty = lerp(edgeA.y, edgeB.y, f) + (rand() - 0.5) * 10;
          const tt = getTerrainAt(map, tx, ty);
          if (tt.inWater || tt.onRoad || tt.inUrban) continue;
          cachedTrees.push({
            x: tx,
            y: ty,
            size: 16 + rand() * 14,
            angle: rand() * Math.PI * 2,
            variant: Math.floor(rand() * 8),
          });
        }
      }
    }
  }

  // Winding tree-lined country irrigation creeks
  for (let st = 0; st < 3; st++) {
    let sx = rand() * map.width * 0.12;
    let sy = 500 + rand() * (map.height - 1000);
    const pts: { x: number; y: number }[] = [{ x: sx, y: sy }];
    while (sx < map.width) {
      sx += 160 + rand() * 140;
      sy += (rand() - 0.5) * 240;
      pts.push({ x: sx, y: sy });
    }
    ctx.strokeStyle = 'rgba(26, 44, 18, 0.56)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.strokeStyle = '#254a4d';
    ctx.lineWidth = 8.5;
    ctx.stroke();
  }
}

function drawCodedGrassAndStones(
  ctx: CanvasRenderingContext2D,
  map: GameMapDef,
  rand: () => number
): void {
  // Natural organic grass turf mottles, moss collars, soil scuffs, and embedded stone clusters (non-tiled!)
  const turfCount = Math.floor((map.width * map.height) / 14500);
  const isDesert = map.biome === 'desert';
  const grassTones = isDesert
    ? ['rgba(164, 146, 102, 0.16)', 'rgba(134, 122, 82, 0.14)', 'rgba(186, 166, 126, 0.16)']
    : map.biome === 'alpine'
      ? ['rgba(68, 92, 54, 0.2)', 'rgba(98, 108, 66, 0.16)', 'rgba(54, 72, 42, 0.2)', 'rgba(116, 112, 92, 0.14)']
      : ['rgba(74, 102, 48, 0.2)', 'rgba(118, 118, 68, 0.16)', 'rgba(56, 78, 38, 0.2)', 'rgba(92, 84, 62, 0.15)'];

  for (let i = 0; i < turfCount; i++) {
    const gx = 40 + rand() * (map.width - 80);
    const gy = 40 + rand() * (map.height - 80);
    const t = getTerrainAt(map, gx, gy);
    if (t.inWater || t.inUrban || t.onRoad) continue;

    // Soft feathered meadow/soil mottle patch
    ctx.fillStyle = grassTones[Math.floor(rand() * grassTones.length)];
    const rx = 10 + rand() * 24;
    const ry = 7 + rand() * 16;
    ctx.beginPath();
    ctx.ellipse(gx, gy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    // Fine directional grass-blade tufts & tiny embedded stones
    if (!t.onRidge && rand() > 0.45) {
      ctx.strokeStyle = isDesert ? 'rgba(146, 132, 92, 0.26)' : 'rgba(46, 68, 30, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let b = 0; b < 3; b++) {
        const bx = gx + (rand() - 0.5) * 14;
        const by = gy + (rand() - 0.5) * 10;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (rand() - 0.5) * 4.5, by - (3.5 + rand() * 4));
      }
      ctx.stroke();
    }

    // Embedded ground pebble clusters with soft soil/moss blending ring
    if (rand() > 0.72) {
      const pCount = 2 + Math.floor(rand() * 3);
      for (let p = 0; p < pCount; p++) {
        const px = gx + (rand() - 0.5) * 18;
        const py = gy + (rand() - 0.5) * 14;
        const pr = 1.4 + rand() * 2.4;
        ctx.fillStyle = isDesert ? 'rgba(116, 102, 82, 0.32)' : 'rgba(54, 62, 42, 0.34)';
        ctx.beginPath();
        ctx.arc(px, py, pr + 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isDesert ? '#a6967f' : '#8c8c82';
        ctx.beginPath();
        ctx.arc(px - 0.3, py - 0.3, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawDesertCenterPivots(
  ctx: CanvasRenderingContext2D,
  map: GameMapDef,
  rand: () => number
): void {
  // Real-life Arabian oasis center-pivot circular irrigated farms visible on satellite imagery
  const pivotColors = ['rgba(68, 108, 48, 0.56)', 'rgba(84, 124, 54, 0.52)', 'rgba(136, 134, 72, 0.44)'];
  const count = Math.floor((map.width * map.height) / 950000);
  for (let i = 0; i < count; i++) {
    const cx = 320 + rand() * (map.width - 640);
    const cy = 320 + rand() * (map.height - 640);
    const t = getTerrainAt(map, cx, cy);
    if (t.inWater || t.onRidge || t.inUrban || t.onRoad) continue;
    const rad = 75 + rand() * 75;
    const col = pivotColors[Math.floor(rand() * pivotColors.length)];

    ctx.save();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(218, 198, 154, 0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(24, 42, 18, 0.25)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.62, 0, Math.PI * 2);
    ctx.moveTo(cx, cy);
    const armAng = rand() * Math.PI * 2;
    ctx.lineTo(cx + Math.cos(armAng) * rad, cy + Math.sin(armAng) * rad);
    ctx.stroke();
    ctx.restore();
  }
}

function drawCodedUrbanCities(
  ctx: CanvasRenderingContext2D,
  map: GameMapDef,
  rand: () => number
): void {
  const commercialRoofs = ['#cfd4da', '#aeb5be', '#9aa3ad', '#b8b2a6', '#7b838d'];
  const downtownRoofs = ['#7d8590', '#626973', '#989184', '#555d67', '#a6adb6'];
  const homeRoofs = ['#8d4d3a', '#6e5c4c', '#4e5864', '#9c6248', '#786c5a', '#b8a994'];
  const wallColors = ['#58606c', '#4b525d', '#63534b', '#525962'];

  for (const z of map.terrain) {
    if (z.kind !== 'urban') continue;

    ctx.save();
    if (z.polygon && z.polygon.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(z.polygon[0].x, z.polygon[0].y);
      for (let i = 1; i < z.polygon.length; i++) ctx.lineTo(z.polygon[i].x, z.polygon[i].y);
      ctx.closePath();
      // Soft grass/soil verge blending urban perimeter seamlessly into countryside
      ctx.strokeStyle = map.biome === 'desert' ? 'rgba(156, 138, 108, 0.42)' : 'rgba(84, 98, 64, 0.48)';
      ctx.lineWidth = 22;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fillStyle = '#3c424b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(112, 120, 130, 0.72)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.clip();
    } else {
      ctx.fillStyle = '#3c424b';
      ctx.fillRect(z.x, z.y, z.w, z.h);
    }

    const cols = Math.max(4, Math.floor(z.w / 108));
    const rows = Math.max(4, Math.floor(z.h / 108));
    const cellW = z.w / cols;
    const cellH = z.h / rows;

    // Street lane markings & zebra crosswalks
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([10, 12]);
    for (let c = 1; c < cols; c++) {
      ctx.beginPath();
      ctx.moveTo(z.x + c * cellW, z.y);
      ctx.lineTo(z.x + c * cellW, z.y + z.h);
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath();
      ctx.moveTo(z.x, z.y + r * cellH);
      ctx.lineTo(z.x + z.w, z.y + r * cellH);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Intersection zebra crosswalks & landscaped traffic roundabouts
    const centerC = Math.floor(cols / 2);
    const centerR = Math.floor(rows / 2);
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const ix = z.x + c * cellW;
        const iy = z.y + r * cellH;
        if (!isPointInZone(ix, iy, z)) continue;

        const isRoundabout =
          cols >= 5 &&
          rows >= 5 &&
          ((c === centerC && r === centerR) || (cols >= 7 && c === 2 && r === centerR));

        if (isRoundabout) {
          ctx.fillStyle = '#383e46';
          ctx.beginPath();
          ctx.arc(ix, iy, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
          ctx.lineWidth = 1.3;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.arc(ix, iy, 15.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#9aa1ab';
          ctx.beginPath();
          ctx.arc(ix, iy, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#4e6b3a';
          ctx.beginPath();
          ctx.arc(ix, iy, 8.2, 0, Math.PI * 2);
          ctx.fill();
          cachedTrees.push({
            x: ix,
            y: iy,
            size: 13,
            angle: rand() * Math.PI * 2,
            variant: Math.floor(rand() * 8),
          });
          continue;
        }

        ctx.fillStyle = 'rgba(248, 250, 252, 0.42)';
        for (let st = -6; st <= 4; st += 4) {
          ctx.fillRect(ix + st, iy - 12, 2, 5);
          ctx.fillRect(ix + st, iy + 7, 2, 5);
        }
        if (rand() > 0.42) {
          cachedTrees.push({
            x: ix - 13,
            y: iy - 13,
            size: 12 + rand() * 5,
            angle: rand() * Math.PI * 2,
            variant: Math.floor(rand() * 8),
          });
        }
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const blockX = z.x + c * cellW + 9.5;
        const blockY = z.y + r * cellH + 9.5;
        const blockW = cellW - 19;
        const blockH = cellH - 19;
        const centerX = blockX + blockW * 0.5;
        const centerY = blockY + blockH * 0.5;
        if (!isPointInZone(centerX, centerY, z)) continue;

        const distNorm = Math.hypot((c + 0.5 - cols * 0.5) / (cols * 0.5), (r + 0.5 - rows * 0.5) / (rows * 0.5));
        const isEdgeBlock = r === 0 || c === 0 || r === rows - 1 || c === cols - 1 || distNorm > 0.72;

        // 1. City park / green plaza
        if ((r === 1 && c === 1) || (r === rows - 2 && c === cols - 2) || rand() < 0.08) {
          ctx.fillStyle = '#4e6b3a';
          ctx.fillRect(blockX, blockY, blockW, blockH);
          ctx.strokeStyle = 'rgba(212, 204, 184, 0.55)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(blockX, blockY + blockH / 2);
          ctx.lineTo(blockX + blockW, blockY + blockH / 2);
          ctx.moveTo(blockX + blockW / 2, blockY);
          ctx.lineTo(blockX + blockW / 2, blockY + blockH);
          ctx.stroke();
          for (let pt = 0; pt < 8; pt++) {
            const tx = blockX + 10 + rand() * Math.max(10, blockW - 20);
            const ty = blockY + 10 + rand() * Math.max(10, blockH - 20);
            const tSz = 15 + rand() * 9;
            ctx.fillStyle = '#2a481e';
            ctx.beginPath();
            ctx.arc(tx, ty, tSz * 0.34, 0, Math.PI * 2);
            ctx.fill();
            cachedTrees.push({
              x: tx,
              y: ty,
              size: tSz,
              angle: rand() * Math.PI * 2,
              variant: Math.floor(rand() * 8),
            });
          }
          continue;
        }

        // 2. Suburban residential neighborhood with mowed green lawns, driveways & pitched-roof homes
        if (isEdgeBlock && rand() < 0.62) {
          ctx.fillStyle = map.biome === 'desert' ? '#8c8369' : '#536c3e';
          ctx.fillRect(blockX, blockY, blockW, blockH);
          ctx.strokeStyle = '#9aa1ab';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(blockX, blockY, blockW, blockH);

          // Lot divider hedges & pale concrete walkways
          ctx.strokeStyle = 'rgba(205, 200, 186, 0.5)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(blockX, blockY + blockH * 0.5);
          ctx.lineTo(blockX + blockW, blockY + blockH * 0.5);
          ctx.stroke();

          const lotsX = blockW > 68 ? 2 : 1;
          const lotsY = blockH > 68 ? 2 : 1;
          for (let ly = 0; ly < lotsY; ly++) {
            for (let lx = 0; lx < lotsX; lx++) {
              const lotX = blockX + (lx * blockW) / lotsX;
              const lotY = blockY + (ly * blockH) / lotsY;
              const lw = blockW / lotsX;
              const lh = blockH / lotsY;
              const hw = lw * (0.44 + rand() * 0.16);
              const hh = lh * (0.42 + rand() * 0.16);
              const hx = lotX + 4 + rand() * Math.max(2, lw - hw - 8);
              const hy = lotY + 4 + rand() * Math.max(2, lh - hh - 8);
              const roofColor = homeRoofs[Math.floor(rand() * homeRoofs.length)];

              ctx.fillStyle = 'rgba(182, 178, 168, 0.72)';
              ctx.fillRect(hx - 2, hy + hh, 6, Math.max(3, lotY + lh - (hy + hh)));
              ctx.fillStyle = roofColor;
              ctx.fillRect(hx, hy, hw, hh);
              cachedBuildings.push({
                x: hx,
                y: hy,
                w: hw,
                h: hh,
                roofColor,
                wallColor: wallColors[Math.floor(rand() * wallColors.length)],
                elev: 4 + rand() * 3.5,
                pitched: true,
                hasSolar: false,
                hasTier: false,
                hasSkylight: false,
                hvacSide: 0,
              });
              if (rand() > 0.35) {
                cachedTrees.push({
                  x: lotX + lw * (0.2 + rand() * 0.6),
                  y: lotY + lh * (0.2 + rand() * 0.6),
                  size: 13 + rand() * 6,
                  angle: rand() * Math.PI * 2,
                  variant: Math.floor(rand() * 8),
                });
              }
            }
          }
          continue;
        }

        // 3. Industrial / Commercial Warehouse & Striped Asphalt Parking Lot Block
        if (rand() < 0.34) {
          ctx.fillStyle = '#7b828c';
          ctx.fillRect(blockX, blockY, blockW, blockH);
          ctx.strokeStyle = '#9aa1ab';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(blockX, blockY, blockW, blockH);

          // Tank farm
          if (rand() > 0.74) {
            for (const [ox, oy] of [
              [0.3, 0.34],
              [0.7, 0.34],
              [0.5, 0.72],
            ]) {
              const tx = blockX + blockW * ox;
              const ty = blockY + blockH * oy;
              ctx.fillStyle = '#cbd5e1';
              ctx.beginPath();
              ctx.arc(tx, ty, 11, 0, Math.PI * 2);
              ctx.fill();
              cachedCylTanks.push({ x: tx, y: ty, r: 11.5 });
            }
            continue;
          }

          // Dark asphalt parking lot strip on south side + white parking stall stripes + parked cars
          const lotH = Math.min(24, blockH * 0.3);
          const lotY = blockY + blockH - lotH - 2;
          ctx.fillStyle = '#2d333b';
          ctx.fillRect(blockX + 3, lotY, blockW - 6, lotH);
          ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (let sx = blockX + 8; sx < blockX + blockW - 8; sx += 7.5) {
            ctx.moveTo(sx, lotY + 1);
            ctx.lineTo(sx, lotY + 8);
          }
          ctx.stroke();

          const carColors = ['#e2e8f0', '#334155', '#991b1b', '#1e40af', '#cbd5e1', '#b45309', '#475569'];
          const carCols = Math.max(3, Math.floor((blockW - 14) / 8.5));
          for (let k = 0; k < carCols; k++) {
            if (rand() < 0.25) continue;
            const isTruck = k === carCols - 1 && rand() > 0.5;
            cachedParkedCars.push({
              x: blockX + 6 + k * 8.5,
              y: lotY + 2.5,
              w: isTruck ? 7.4 : 4.8,
              h: isTruck ? 3.8 : 2.9,
              color: isTruck ? '#f8fafc' : carColors[Math.floor(rand() * carColors.length)],
              isTruck,
            });
          }

          const whW = blockW * (0.7 + rand() * 0.16);
          const whH = Math.max(16, blockH - lotH - 12);
          const whX = blockX + 4 + rand() * Math.max(2, blockW - whW - 8);
          const whY = blockY + 4;
          const roofColor = commercialRoofs[Math.floor(rand() * commercialRoofs.length)];
          ctx.fillStyle = roofColor;
          ctx.fillRect(whX, whY, whW, whH);
          cachedBuildings.push({
            x: whX,
            y: whY,
            w: whW,
            h: whH,
            roofColor,
            wallColor: wallColors[Math.floor(rand() * wallColors.length)],
            elev: 6.5 + rand() * 5,
            pitched: false,
            hasSolar: rand() > 0.42,
            hasTier: false,
            hasSkylight: rand() > 0.45,
            hvacSide: rand(),
          });
          continue;
        }

        // 4. Downtown / Courtyard Civic Apartment Block
        ctx.fillStyle = '#68707b';
        ctx.fillRect(blockX, blockY, blockW, blockH);
        ctx.strokeStyle = '#9aa1ab';
        ctx.lineWidth = 2;
        ctx.strokeRect(blockX, blockY, blockW, blockH);

        // Inner green courtyard planter island
        ctx.fillStyle = map.biome === 'desert' ? '#857d66' : '#4f683c';
        ctx.fillRect(blockX + blockW * 0.24, blockY + blockH * 0.28, blockW * 0.52, blockH * 0.42);

        if (rand() > 0.3) {
          const carColors = ['#e2e8f0', '#334155', '#991b1b', '#1e40af', '#cbd5e1', '#475569'];
          for (let k = 0; k < 5; k++) {
            cachedParkedCars.push({
              x: blockX + 6 + k * 9.5,
              y: blockY + blockH - 8,
              w: 5.0,
              h: 2.9,
              color: carColors[Math.floor(rand() * carColors.length)],
              isTruck: false,
            });
          }
        }

        const bCount = rand() > 0.35 ? 2 : 1;
        for (let b = 0; b < bCount; b++) {
          const bw = bCount === 2 ? blockW * 0.41 : blockW * (0.64 + rand() * 0.2);
          const bh = blockH * (0.52 + rand() * 0.22);
          const bx = blockX + (b === 1 ? blockW * 0.53 : 5);
          const by = blockY + 5 + rand() * Math.max(4, blockH - bh - 12);
          const roofColor = downtownRoofs[Math.floor(rand() * downtownRoofs.length)];
          const wallColor = wallColors[Math.floor(rand() * wallColors.length)];
          const pitched = rand() > 0.65;

          ctx.fillStyle = roofColor;
          ctx.fillRect(bx, by, bw, bh);

          cachedBuildings.push({
            x: bx,
            y: by,
            w: bw,
            h: bh,
            roofColor,
            wallColor,
            elev: 7 + rand() * 7.5,
            pitched,
            hasSolar: !pitched && rand() > 0.55,
            hasTier: !pitched && bw > 26 && bh > 22 && rand() > 0.4,
            hasSkylight: !pitched && rand() > 0.65,
            hvacSide: rand(),
          });
        }
      }
    }
    ctx.restore();
  }
}

function drawCodedForests(
  ctx: CanvasRenderingContext2D,
  map: GameMapDef,
  rand: () => number
): void {
  for (const z of map.terrain) {
    if (z.kind !== 'forest') continue;

    ctx.save();
    // Dark shaded forest floor following irregular polygon or ellipse
    ctx.fillStyle = 'rgba(12, 22, 10, 0.5)';
    if (z.polygon && z.polygon.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(z.polygon[0].x, z.polygon[0].y);
      for (let i = 1; i < z.polygon.length; i++) ctx.lineTo(z.polygon[i].x, z.polygon[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.clip();
    } else {
      ctx.beginPath();
      ctx.ellipse(z.x + z.w / 2, z.y + z.h / 2, z.w * 0.52, z.h * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.clip();
    }

    // Winding dirt forestry logging firebreak trail inside large forests
    const hasTrail = z.w > 420 || z.h > 420;
    const trailMidY = z.y + z.h * (0.38 + rand() * 0.24);
    const trailAmp = 34 + rand() * 35;
    if (hasTrail) {
      ctx.strokeStyle = map.biome === 'desert' ? 'rgba(168, 140, 102, 0.55)' : 'rgba(116, 102, 78, 0.58)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let sx = z.x; sx <= z.x + z.w; sx += 36) {
        const sy = trailMidY + Math.sin(sx * 0.008) * trailAmp;
        if (sx === z.x) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Multi-scale clustered woodland canopies with organic clearings
    const step = 25;
    for (let ty = z.y + 10; ty < z.y + z.h - 8; ty += step) {
      for (let tx = z.x + 10; tx < z.x + z.w - 8; tx += step) {
        const jx = tx + (rand() - 0.5) * 22;
        const jy = ty + (rand() - 0.5) * 22;
        if (z.polygon && z.polygon.length >= 3) {
          if (!isPointInZone(jx, jy, z) && rand() > 0.14) continue;
        } else {
          const nx = (jx - (z.x + z.w / 2)) / (z.w * 0.5);
          const ny = (jy - (z.y + z.h / 2)) / (z.h * 0.5);
          if (nx * nx + ny * ny > 0.94 + rand() * 0.28) continue;
        }

        // Keep firebreak track clear of tree trunks
        if (hasTrail && Math.abs(jy - (trailMidY + Math.sin(jx * 0.008) * trailAmp)) < 16) continue;
        // Occasional small natural meadow clearing pocket
        if (valNoise(jx * 0.0085, jy * 0.0085, 771) > 0.78 && rand() > 0.22) continue;

        const scaleRoll = rand();
        const tSz = scaleRoll < 0.22 ? 15 + rand() * 8 : scaleRoll < 0.75 ? 24 + rand() * 14 : 36 + rand() * 12;
        ctx.fillStyle = 'rgba(26, 48, 22, 0.72)';
        ctx.beginPath();
        ctx.arc(jx, jy, tSz * 0.35, 0, Math.PI * 2);
        ctx.fill();

        cachedTrees.push({
          x: jx,
          y: jy,
          size: tSz,
          angle: rand() * Math.PI * 2,
          variant: Math.floor(rand() * 8),
        });
      }
    }
    ctx.restore();
  }
}

function buildTerrainCache(map: GameMapDef): HTMLCanvasElement {
  cachedBuildings = [];
  cachedCylTanks = [];
  cachedParkedCars = [];
  cachedTrees = [];
  cachedBoulders = [];
  cachedGrassTufts = [];

  const scale = Math.min(0.62, 5600 / Math.max(map.width, map.height));
  const cw = Math.ceil(map.width * scale);
  const ch = Math.ceil(map.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  const rand = seededRand(map.width * 31 + map.height * 17 + map.oilNodes.length);

  // 1. Continuous Coded Hillshaded + Ray-Marched Heightfield + Erosion Gullies
  const reliefCanvas = buildHeightfieldReliefCanvas(map);
  ctx.drawImage(reliefCanvas, 0, 0, map.width, map.height);

  // 2. Natural Seamless Grass Mottles, Turf Strokes & Embedded Stones
  drawCodedGrassAndStones(ctx, map, rand);

  // 3. Real-Map-Aligned Ricefields, Countryside Farms, Center-Pivot Desert Farms & Creeks
  if (map.biome === 'desert') {
    drawDesertCenterPivots(ctx, map, rand);
  } else {
    drawCodedCountryside(ctx, map, rand);
  }

  // 4. Oilfield Dirt Feeder Tracks connecting wells to nearest highway curve
  ctx.strokeStyle = map.biome === 'desert' ? 'rgba(176, 146, 106, 0.64)' : 'rgba(128, 114, 92, 0.62)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  for (const node of map.oilNodes) {
    let bestX = node.x;
    let bestY = node.y;
    let bestDist = Infinity;
    for (const z of map.terrain) {
      if (z.kind !== 'road') continue;
      if (z.points && z.points.length >= 2) {
        for (let i = 0; i < z.points.length - 1; i++) {
          const ax = z.points[i].x;
          const ay = z.points[i].y;
          const bx = z.points[i + 1].x;
          const by = z.points[i + 1].y;
          const lenSq = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = lenSq > 1 ? Math.max(0, Math.min(1, ((node.x - ax) * (bx - ax) + (node.y - ay) * (by - ay)) / lenSq)) : 0;
          const px = ax + (bx - ax) * t;
          const py = ay + (by - ay) * t;
          const d = Math.hypot(px - node.x, py - node.y);
          if (d < bestDist) {
            bestDist = d;
            bestX = px;
            bestY = py;
          }
        }
      } else if (z.w > z.h) {
        const cy = z.y + z.h / 2;
        const d = Math.abs(cy - node.y);
        if (d < bestDist) {
          bestDist = d;
          bestX = node.x;
          bestY = cy;
        }
      }
    }
    if (bestDist < 1700) {
      ctx.beginPath();
      ctx.moveTo(node.x, node.y);
      ctx.quadraticCurveTo(
        (node.x + bestX) * 0.5 + (rand() - 0.5) * 90,
        (node.y + bestY) * 0.5 + (rand() - 0.5) * 90,
        bestX,
        bestY
      );
      ctx.stroke();
    }
  }

  // 5. Urban District Bases & Minimap Footprints (Crisp 3D Rooftops Queued to World Space)
  drawCodedUrbanCities(ctx, map, rand);

  // 6. Shaded Forest Floors & Minimap Footprints (Crisp Canopies Queued to World Space)
  drawCodedForests(ctx, map, rand);

  // 7. Natural Faceted Field Stones, Ridge Talus Boulders, Shoreline Cobbles & Grass Tufts
  for (const z of map.terrain) {
    if (z.kind === 'ridge') {
      const rockCount = Math.floor((z.w * z.h) / 11500);
      for (let i = 0; i < rockCount; i++) {
        const bx = z.x - 32 + rand() * (z.w + 64);
        const by = z.y - 32 + rand() * (z.h + 64);
        if (z.polygon && !isPointInZone(bx, by, z) && rand() > 0.28) continue;
        const bt = getTerrainAt(map, bx, by);
        if (bt.onRoad || bt.inWater) continue;
        cachedBoulders.push({
          x: bx,
          y: by,
          rx: 4.5 + rand() * 9.0,
          ry: 3.5 + rand() * 7.0,
          angle: rand() * Math.PI,
          shade: 0.72 + rand() * 0.35,
          variant: Math.floor(rand() * 5),
        });
      }
    } else if (z.kind === 'water' && map.biome !== 'desert') {
      const shoreRocks = Math.min(95, Math.floor((z.w + z.h) / 42));
      for (let i = 0; i < shoreRocks; i++) {
        const bx = z.x - 20 + rand() * (z.w + 40);
        const by = z.y - 20 + rand() * (z.h + 40);
        const d = signedDistToZone(bx, by, z);
        if (d > -28 && d < 6) {
          const bt = getTerrainAt(map, bx, by);
          if (bt.onRoad) continue;
          cachedBoulders.push({
            x: bx,
            y: by,
            rx: 3.2 + rand() * 5.0,
            ry: 2.6 + rand() * 4.0,
            angle: rand() * Math.PI,
            shade: 0.65 + rand() * 0.32,
            variant: Math.floor(rand() * 5),
          });
        }
      }
    }
  }

  // Meadow & valley field stones + crisp grass tuft blades blended naturally into ground
  const meadowStoneCount = Math.floor((map.width * map.height) / 145000);
  for (let i = 0; i < meadowStoneCount; i++) {
    const sx = 90 + rand() * (map.width - 180);
    const sy = 90 + rand() * (map.height - 180);
    const st = getTerrainAt(map, sx, sy);
    if (st.inWater || st.onRoad || st.inUrban) continue;
    cachedBoulders.push({
      x: sx,
      y: sy,
      rx: 2.8 + rand() * 4.4,
      ry: 2.2 + rand() * 3.5,
      angle: rand() * Math.PI,
      shade: 0.75 + rand() * 0.25,
      variant: Math.floor(rand() * 5),
    });
    if (map.biome !== 'desert') {
      cachedGrassTufts.push({
        x: sx + (rand() - 0.5) * 14,
        y: sy + (rand() - 0.5) * 14,
        size: 6.5 + rand() * 5.5,
        angle: rand() * Math.PI * 2,
        tone: rand(),
      });
    }
  }

  const grassTuftCount = Math.floor((map.width * map.height) / (map.biome === 'desert' ? 180000 : 52000));
  for (let i = 0; i < grassTuftCount; i++) {
    const gx = 80 + rand() * (map.width - 160);
    const gy = 80 + rand() * (map.height - 160);
    const gt = getTerrainAt(map, gx, gy);
    if (gt.inWater || gt.onRoad || gt.inUrban || gt.onRidge) continue;
    cachedGrassTufts.push({
      x: gx,
      y: gy,
      size: 6 + rand() * 6,
      angle: rand() * Math.PI * 2,
      tone: rand(),
    });
  }

  const wildTrees = Math.floor((map.width * map.height) / (map.biome === 'desert' ? 620000 : 210000));
  for (let i = 0; i < wildTrees; i++) {
    const wx = 120 + rand() * (map.width - 240);
    const wy = 120 + rand() * (map.height - 240);
    const t = getTerrainAt(map, wx, wy);
    if (!t.inWater && !t.onRidge && !t.inUrban && !t.inForest && !t.onRoad) {
      cachedTrees.push({
        x: wx,
        y: wy,
        size: 16 + rand() * 14,
        angle: rand() * Math.PI * 2,
        variant: Math.floor(rand() * 8),
      });
    }
  }

  // 8. Subtle Micro Surface Grain
  const noisePat = ctx.createPattern(getSatelliteNoiseTile(), 'repeat');
  if (noisePat) {
    ctx.fillStyle = noisePat;
    ctx.fillRect(0, 0, map.width, map.height);
  }

  return canvas;
}

// ==================== WORLD-SPACE CRISP URBAN BUILDINGS, TREES, HIGHWAYS & BRIDGES ====================

function drawWorldUrbanAndTrees(
  ctx: CanvasRenderingContext2D,
  biome: GameMapDef['biome'],
  elapsed: number,
  viewLeft: number,
  viewTop: number,
  viewRight: number,
  viewBottom: number
): void {
  const pad = 90;

  // Natural grass tuft clusters blended softly into meadows & stone margins
  for (let i = 0; i < cachedGrassTufts.length; i++) {
    const gt = cachedGrassTufts[i];
    if (gt.x < viewLeft - pad || gt.x > viewRight + pad || gt.y < viewTop - pad || gt.y > viewBottom + pad) {
      continue;
    }
    ctx.save();
    ctx.translate(gt.x, gt.y);
    ctx.fillStyle = biome === 'desert' ? 'rgba(132, 118, 76, 0.24)' : 'rgba(34, 52, 22, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, gt.size * 0.65, gt.size * 0.42, gt.angle, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle =
      biome === 'desert'
        ? gt.tone > 0.5
          ? 'rgba(156, 138, 86, 0.58)'
          : 'rgba(116, 108, 68, 0.55)'
        : gt.tone > 0.5
          ? 'rgba(72, 102, 42, 0.65)'
          : 'rgba(118, 124, 68, 0.58)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let b = -2; b <= 2; b++) {
      const fan = b * 0.34;
      const len = gt.size * (0.72 + (b === 0 ? 0.24 : 0));
      ctx.moveTo(b * 1.1, 1);
      ctx.lineTo(b * 1.1 + Math.sin(fan) * len, 1 - Math.cos(fan) * len);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Faceted natural mountain & field stones with grassy moss collars and sunlit NW faces
  for (let i = 0; i < cachedBoulders.length; i++) {
    const b = cachedBoulders[i];
    if (b.x < viewLeft - pad || b.x > viewRight + pad || b.y < viewTop - pad || b.y > viewBottom + pad) {
      continue;
    }
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);

    // Embedded soil/moss collar so stone sits naturally inside grass
    ctx.fillStyle = biome === 'desert' ? 'rgba(132, 112, 82, 0.38)' : 'rgba(48, 66, 36, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 0, b.rx * 1.28, b.ry * 1.24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft SE shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(2.6, 3.0, b.rx * 1.02, b.ry * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();

    const baseLum = Math.round((biome === 'desert' ? 146 : 120) * b.shade);
    const rg = ctx.createRadialGradient(-b.rx * 0.32, -b.ry * 0.32, 0.8, 0, 0, Math.max(b.rx, b.ry));
    rg.addColorStop(0, `rgb(${baseLum + 34}, ${baseLum + 30}, ${baseLum + 22})`);
    rg.addColorStop(0.68, `rgb(${baseLum}, ${baseLum - 2}, ${baseLum - 6})`);
    rg.addColorStop(1, `rgb(${baseLum - 30}, ${baseLum - 30}, ${baseLum - 26})`);
    ctx.fillStyle = rg;

    // Irregular faceted stone silhouette
    const sides = 6;
    ctx.beginPath();
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const jitter = 0.78 + ((b.variant * 31 + s * 17) % 10) * 0.036;
      const vx = Math.cos(a) * b.rx * jitter;
      const vy = Math.sin(a) * b.ry * jitter;
      if (s === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();

    // Subtle sunlit ridge bevel across top face
    ctx.strokeStyle = `rgba(255, 250, 240, 0.18)`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-b.rx * 0.45, -b.ry * 0.15);
    ctx.lineTo(b.rx * 0.15, -b.ry * 0.45);
    ctx.stroke();

    ctx.restore();
  }

  // Parked civilian cars & delivery box trucks with windshields & ground shadows
  for (let i = 0; i < cachedParkedCars.length; i++) {
    const car = cachedParkedCars[i];
    if (car.x < viewLeft - pad || car.x > viewRight + pad || car.y < viewTop - pad || car.y > viewBottom + pad) {
      continue;
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(car.x + 1.4, car.y + 1.6, car.w + 0.3, car.h + 0.3);
    ctx.fillStyle = car.color;
    ctx.fillRect(car.x, car.y, car.w, car.h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(car.x + car.w - 2.1, car.y + 0.4, 1.3, car.h - 0.8);
    if (car.isTruck) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(car.x + car.w - 2.8, car.y, 0.6, car.h);
    }
  }

  // 3D Extruded Architectural Buildings + Rooftop Details + Cast SE Shadows
  for (let i = 0; i < cachedBuildings.length; i++) {
    const b = cachedBuildings[i];
    if (b.x + b.w < viewLeft - pad || b.x > viewRight + pad || b.y + b.h < viewTop - pad || b.y > viewBottom + pad) {
      continue;
    }

    const shX = b.elev * 0.95;
    const shY = b.elev * 1.1;

    // Ground cast building shadow toward SE
    ctx.fillStyle = 'rgba(8, 12, 18, 0.5)';
    ctx.beginPath();
    ctx.moveTo(b.x + b.w, b.y);
    ctx.lineTo(b.x + b.w + shX, b.y + shY);
    ctx.lineTo(b.x + b.w + shX, b.y + b.h + shY);
    ctx.lineTo(b.x + shX, b.y + b.h + shY);
    ctx.lineTo(b.x, b.y + b.h);
    ctx.closePath();
    ctx.fill();

    // 3D South & East wall facades (subtle oblique aerial perspective)
    const wallOff = b.elev * 0.28;
    ctx.fillStyle = b.wallColor;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + b.h);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.lineTo(b.x + b.w + wallOff, b.y + b.h + wallOff);
    ctx.lineTo(b.x + wallOff, b.y + b.h + wallOff);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 20, 28, 0.65)';
    ctx.beginPath();
    ctx.moveTo(b.x + b.w, b.y);
    ctx.lineTo(b.x + b.w + wallOff, b.y + wallOff);
    ctx.lineTo(b.x + b.w + wallOff, b.y + b.h + wallOff);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath();
    ctx.fill();

    // Roof slab
    ctx.fillStyle = b.roofColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    if (b.pitched) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.fillRect(b.x + b.w * 0.5, b.y, b.w * 0.5, b.h);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(b.x + b.w * 0.5, b.y);
      ctx.lineTo(b.x + b.w * 0.5, b.y + b.h);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }

    // Optional upper stepped tier / penthouse + shadow
    if (b.hasTier) {
      const tw = b.w * 0.45;
      const th = b.h * 0.44;
      const tx = b.x + b.w * 0.14;
      const ty = b.y + b.h * 0.14;
      ctx.fillStyle = 'rgba(8, 12, 18, 0.36)';
      ctx.fillRect(tx + 2.8, ty + 3.2, tw, th);
      ctx.fillStyle = b.roofColor;
      ctx.fillRect(tx, ty, tw, th);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx, ty, tw, th);
    } else {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fillRect(b.x + b.w * 0.16 + 1.5, b.y + b.h * 0.2 + 1.5, Math.max(6, b.w * 0.22), Math.max(5, b.h * 0.22));
      ctx.fillStyle = '#3b424d';
      ctx.fillRect(b.x + b.w * 0.16, b.y + b.h * 0.2, Math.max(6, b.w * 0.22), Math.max(5, b.h * 0.22));
    }

    // HVAC chillers + fan blades
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(b.x + b.w * 0.62, b.y + b.h * 0.22, 4.4, 4.4);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(b.x + b.w * 0.62 + 2.2, b.y + b.h * 0.22 + 2.2, 1.5, 0, Math.PI * 2);
    ctx.fill();

    if (b.hasSkylight && b.w > 22 && b.h > 20) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(b.x + b.w * 0.2, b.y + b.h * 0.64, b.w * 0.24, 3.2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(b.x + b.w * 0.2, b.y + b.h * 0.64, b.w * 0.24, 1.2);
    }

    if (b.hasSolar && b.w > 24 && b.h > 22) {
      const sx = b.x + b.w * 0.54;
      const sy = b.y + b.h * 0.52;
      ctx.fillStyle = '#1e3a5f';
      ctx.fillRect(sx, sy, b.w * 0.32, b.h * 0.28);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(sx + b.w * 0.16, sy);
      ctx.lineTo(sx + b.w * 0.16, sy + b.h * 0.28);
      ctx.stroke();
    } else if (b.hvacSide > 0.35) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(b.x + b.w * 0.62, b.y + b.h * 0.56, 4.4, 4.4);
    }
  }

  // Industrial cylindrical storage tanks with catwalk pipe bridges
  for (let i = 0; i < cachedCylTanks.length; i++) {
    const tk = cachedCylTanks[i];
    if (tk.x < viewLeft - pad || tk.x > viewRight + pad || tk.y < viewTop - pad || tk.y > viewBottom + pad) {
      continue;
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
    ctx.beginPath();
    ctx.arc(tk.x + 6, tk.y + 7, tk.r, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(tk.x - 3.5, tk.y - 3.5, 1.5, tk.x, tk.y, tk.r);
    g.addColorStop(0, '#f8fafc');
    g.addColorStop(0.68, '#cbd5e1');
    g.addColorStop(1, '#64748b');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tk.x, tk.y, tk.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Botanical oak & conifer trees rendered at full DPR with gentle organic breeze sway
  const treeSprites = getBotanicalTreeSprites(biome);
  for (let i = 0; i < cachedTrees.length; i++) {
    const tr = cachedTrees[i];
    if (tr.x < viewLeft - pad || tr.x > viewRight + pad || tr.y < viewTop - pad || tr.y > viewBottom + pad) {
      continue;
    }
    const sway = Math.sin(elapsed * 1.4 + tr.x * 0.015 + tr.y * 0.01) * 0.045;
    ctx.fillStyle = 'rgba(6, 12, 6, 0.42)';
    ctx.beginPath();
    ctx.arc(tr.x + 6.5, tr.y + 7.5, tr.size * 0.38, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(tr.x, tr.y);
    ctx.rotate(tr.angle + sway);
    const spr = treeSprites[tr.variant % treeSprites.length];
    ctx.drawImage(spr, -tr.size / 2, -tr.size / 2, tr.size, tr.size);
    ctx.restore();
  }
}

function segmentIntersection(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): { x: number; y: number } | null {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-4) return null;
  const t = ((cx - ax) * sY - (cy - ay) * sX) / denom;
  const u = ((cx - ax) * rY - (cy - ay) * rX) / denom;
  if (t >= -0.02 && t <= 1.02 && u >= -0.02 && u <= 1.02) {
    return { x: ax + t * rX, y: ay + t * rY };
  }
  return null;
}

function drawWorldRoadsAndBridges(
  ctx: CanvasRenderingContext2D,
  map: GameMapDef,
  viewLeft: number,
  viewTop: number,
  viewRight: number,
  viewBottom: number
): void {
  const pad = 220;
  const roads = map.terrain.filter((z) => z.kind === 'road');

  // Normalize all roads into polyline paths + widths so intersections merge cleanly without layer overlap
  const roadPaths = roads.map((z) => {
    const rw = z.width || Math.min(z.w, z.h) || 115;
    const pts =
      z.points && z.points.length >= 2
        ? z.points
        : z.w > z.h
          ? [
              { x: z.x, y: z.y + z.h * 0.5 },
              { x: z.x + z.w, y: z.y + z.h * 0.5 },
            ]
          : [
              { x: z.x + z.w * 0.5, y: z.y },
              { x: z.x + z.w * 0.5, y: z.y + z.h },
            ];
    return { z, rw, pts };
  });

  // Detect all road-to-road crossings & T-junctions so curbs & barriers never slice through intersections
  const junctions: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < roadPaths.length; i++) {
    const A = roadPaths[i];
    for (let j = i + 1; j < roadPaths.length; j++) {
      const B = roadPaths[j];
      let found = false;
      for (let sa = 0; sa < A.pts.length - 1; sa++) {
        for (let sb = 0; sb < B.pts.length - 1; sb++) {
          const hit = segmentIntersection(
            A.pts[sa].x,
            A.pts[sa].y,
            A.pts[sa + 1].x,
            A.pts[sa + 1].y,
            B.pts[sb].x,
            B.pts[sb].y,
            B.pts[sb + 1].x,
            B.pts[sb + 1].y
          );
          if (hit) {
            junctions.push({ x: hit.x, y: hit.y, r: Math.max(A.rw, B.rw) * 0.85 });
            found = true;
          }
        }
      }
      if (!found) {
        // Also check T-junctions where an endpoint of one road meets the body of another
        const checkEndpoint = (p: { x: number; y: number }, otherPts: { x: number; y: number }[], rad: number) => {
          if (Math.sqrt(distToPolylineSq(p.x, p.y, otherPts)) <= rad * 0.9) {
            junctions.push({ x: p.x, y: p.y, r: rad * 0.85 });
          }
        };
        checkEndpoint(A.pts[0], B.pts, Math.max(A.rw, B.rw));
        checkEndpoint(A.pts[A.pts.length - 1], B.pts, Math.max(A.rw, B.rw));
        checkEndpoint(B.pts[0], A.pts, Math.max(A.rw, B.rw));
        checkEndpoint(B.pts[B.pts.length - 1], A.pts, Math.max(A.rw, B.rw));
      }
    }
  }

  const visibleRoads = roadPaths.filter(
    ({ z }) => !(z.x + z.w < viewLeft - pad || z.x > viewRight + pad || z.y + z.h < viewTop - pad || z.y > viewBottom + pad)
  );

  const tracePath = (pts: { x: number; y: number }[]) => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  };

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // PASS 1: Compacted gravel/sand highway embankment shoulders for ALL roads
  ctx.strokeStyle = map.biome === 'desert' ? '#ae9a7b' : '#7b786c';
  for (const r of visibleRoads) {
    ctx.lineWidth = r.rw + 18;
    tracePath(r.pts);
    ctx.stroke();
  }

  // PASS 2: Outer guardrail curbs for ALL roads
  ctx.strokeStyle = '#cbd5e1';
  for (const r of visibleRoads) {
    ctx.lineWidth = r.rw + 4;
    tracePath(r.pts);
    ctx.stroke();
  }

  // PASS 3: Main asphalt carriageways + wheel-rut wear bands for ALL roads (cleanly unifies intersections!)
  ctx.strokeStyle = '#333840';
  for (const r of visibleRoads) {
    ctx.lineWidth = r.rw;
    tracePath(r.pts);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(12, 16, 20, 0.24)';
  for (const r of visibleRoads) {
    ctx.lineWidth = r.rw * 0.72;
    tracePath(r.pts);
    ctx.stroke();
  }

  // Smooth paved asphalt junction flares where highways meet
  for (const jn of junctions) {
    if (jn.x < viewLeft - pad || jn.x > viewRight + pad || jn.y < viewTop - pad || jn.y > viewBottom + pad) continue;
    ctx.fillStyle = '#333840';
    ctx.beginPath();
    ctx.arc(jn.x, jn.y, jn.r * 0.76, 0, Math.PI * 2);
    ctx.fill();
  }

  // PASS 4: Dashed lane markings & median barriers (clipped clear of junctions so barriers don't cross lanes!)
  const isNearJunction = (wx: number, wy: number, extra = 0) => {
    for (let k = 0; k < junctions.length; k++) {
      const jn = junctions[k];
      if (Math.hypot(wx - jn.x, wy - jn.y) < jn.r + extra) return true;
    }
    return false;
  };

  for (const r of visibleRoads) {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.52)';
    ctx.lineWidth = 1.9;
    ctx.setLineDash([18, 24]);
    tracePath(r.pts);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw median concrete barrier + amber line segment-by-segment, trimming cleanly outside junction aprons
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i];
      const b = r.pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen < 20) continue;
      const steps = Math.max(4, Math.ceil(segLen / 45));
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const mx = lerp(a.x, b.x, (t0 + t1) * 0.5);
        const my = lerp(a.y, b.y, (t0 + t1) * 0.5);
        if (isNearJunction(mx, my, 18)) continue;

        const x0 = lerp(a.x, b.x, t0);
        const y0 = lerp(a.y, b.y, t0);
        const x1 = lerp(a.x, b.x, t1);
        const y1 = lerp(a.y, b.y, t1);

        ctx.strokeStyle = '#9ea6b2';
        ctx.lineWidth = 6.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(234, 179, 8, 0.85)';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }

      // Lane directional arrows & overhead highway sign gantries away from junctions
      const segMidX = (a.x + b.x) * 0.5;
      const segMidY = (a.y + b.y) * 0.5;
      if (segMidX < viewLeft - pad || segMidX > viewRight + pad || segMidY < viewTop - pad || segMidY > viewBottom + pad) {
        continue;
      }
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const ax = lerp(a.x, b.x, 0.3);
      const ay = lerp(a.y, b.y, 0.3);
      if (segLen > 340 && !isNearJunction(ax, ay, 80)) {
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(248, 250, 252, 0.45)';
        for (const laneSign of [-1, 1]) {
          const ly = laneSign * r.rw * 0.26;
          const dir = laneSign;
          ctx.beginPath();
          ctx.moveTo(dir * 9, ly);
          ctx.lineTo(dir * 2, ly - 3.5);
          ctx.lineTo(dir * 2, ly - 1.3);
          ctx.lineTo(-dir * 8, ly - 1.3);
          ctx.lineTo(-dir * 8, ly + 1.3);
          ctx.lineTo(dir * 2, ly + 1.3);
          ctx.lineTo(dir * 2, ly + 3.5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      if (segLen >= 700 && !isNearJunction(segMidX, segMidY, 90)) {
        ctx.save();
        ctx.translate(segMidX, segMidY);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.fillRect(8, -r.rw * 0.5 + 8, 5, r.rw);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(0, -r.rw * 0.5 - 2, 4, r.rw + 4);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(-2, -r.rw * 0.42, 7, r.rw * 0.32);
        ctx.fillRect(-2, r.rw * 0.1, 7, r.rw * 0.32);
        ctx.restore();
      }
    }
  }

  // Painted highway intersection guide rings & stop bars
  for (const jn of junctions) {
    if (jn.x < viewLeft - pad || jn.x > viewRight + pad || jn.y < viewTop - pad || jn.y > viewBottom + pad) continue;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(jn.x, jn.y, jn.r * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(116, 124, 134, 0.85)';
    ctx.beginPath();
    ctx.arc(jn.x, jn.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = map.biome === 'desert' ? '#9e8f70' : '#4e6b3a';
    ctx.beginPath();
    ctx.arc(jn.x, jn.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // PASS 5: Concrete & Steel Highway Bridges spanning rivers cleanly
  for (const z of map.terrain) {
    if (z.kind !== 'bridge') continue;
    if (z.x + z.w < viewLeft - pad || z.x > viewRight + pad || z.y + z.h < viewTop - pad || z.y > viewBottom + pad) {
      continue;
    }

    let cx = z.x + z.w / 2;
    let cy = z.y + z.h / 2;
    let len = z.w;
    let wid = z.h;
    let ang = 0;

    if (z.points && z.points.length >= 2) {
      const p0 = z.points[0];
      const p1 = z.points[z.points.length - 1];
      cx = (p0.x + p1.x) * 0.5;
      cy = (p0.y + p1.y) * 0.5;
      len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      wid = z.width || 165;
      ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const hx = -len * 0.5;
    const hy = -wid * 0.5;

    // Deep bridge deck shadow + submerged concrete piers
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(hx + 14, hy + 22, len, wid);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    for (let bx = hx + 48; bx < hx + len; bx += 64) {
      ctx.fillRect(bx + 6, hy + wid + 4, 10, 14);
    }

    ctx.fillStyle = '#9aa1ac';
    ctx.fillRect(hx, hy, len, wid);
    ctx.fillStyle = '#3f454e';
    ctx.fillRect(hx, hy + 12, len, wid - 24);

    // Concrete approach abutment collars on both bridge ends
    ctx.fillStyle = '#b4bcc6';
    ctx.fillRect(hx - 6, hy - 4, 14, wid + 8);
    ctx.fillRect(hx + len - 8, hy - 4, 14, wid + 8);

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
    ctx.lineWidth = 2.5;
    for (let bx = hx + 48; bx < hx + len; bx += 64) {
      ctx.beginPath();
      ctx.moveTo(bx, hy);
      ctx.lineTo(bx, hy + wid);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([20, 20]);
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx + len, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(hx, hy, len, 5);
    ctx.fillRect(hx, hy + wid - 5, len, 5);
    ctx.restore();
  }
}

// ==================== AUTHENTIC MILITARY COLOR PALETTES ====================

export function getFactionColors(faction: FactionId, highContrast: boolean) {
  if (faction === 'coalition') {
    return {
      primary: highContrast ? '#0ea5e9' : '#3b82f6',
      dark: '#1e3a8a',
      hullLight: '#b3a384',
      hullDark: '#7a6d52',
      turretLight: '#bfb090',
      turretDark: '#87795b',
      gear: '#555d42',
      camo: '#9e9274',
      helmet: '#696950',
      bdu: '#8c8369',
    };
  }
  return {
    primary: highContrast ? '#f97316' : '#ef4444',
    dark: '#7f1d1d',
    hullLight: '#60694f',
    hullDark: '#3c4432',
    turretLight: '#6c7659',
    turretDark: '#444c38',
    gear: '#44493b',
    camo: '#565e48',
    helmet: '#454a3d',
    bdu: '#5b614e',
  };
}

// ==================== TWO-TIER TACTICAL FOG OF WAR ====================

function updateFogBuffers(state: GameState, playerFaction: FactionId): void {
  const scale = 0.16;
  const fw = Math.ceil(state.map.width * scale);
  const fh = Math.ceil(state.map.height * scale);
  const sessionKey = `${state.map.id}_${state.config.mode}_${state.config.missionId || ''}_${playerFaction}`;

  if (!activeFogCanvas) activeFogCanvas = document.createElement('canvas');
  if (!exploredFogCanvas) exploredFogCanvas = document.createElement('canvas');

  const needsReset =
    fogSessionKey !== sessionKey ||
    state.tick < lastFogTick ||
    exploredFogCanvas.width !== fw ||
    exploredFogCanvas.height !== fh;

  if (activeFogCanvas.width !== fw || activeFogCanvas.height !== fh) {
    activeFogCanvas.width = fw;
    activeFogCanvas.height = fh;
  }

  if (needsReset) {
    exploredFogCanvas.width = fw;
    exploredFogCanvas.height = fh;
    const ectx = exploredFogCanvas.getContext('2d');
    if (ectx) {
      ectx.globalCompositeOperation = 'source-over';
      ectx.fillStyle = 'rgba(10, 16, 26, 0.46)';
      ectx.fillRect(0, 0, fw, fh);
    }
    fogSessionKey = sessionKey;
  }
  lastFogTick = state.tick;

  const actx = activeFogCanvas.getContext('2d');
  const ectx = exploredFogCanvas.getContext('2d');
  if (!actx || !ectx) return;

  actx.globalCompositeOperation = 'source-over';
  actx.clearRect(0, 0, fw, fh);
  actx.fillStyle = 'rgba(12, 20, 32, 0.24)';
  actx.fillRect(0, 0, fw, fh);

  actx.globalCompositeOperation = 'destination-out';
  ectx.globalCompositeOperation = 'destination-out';

  const weatherMult =
    state.config.weather === 'sandstorm' ? 0.72 : state.config.weather === 'night_ops' ? 0.78 : 1.0;

  for (const u of state.units) {
    if (u.faction !== playerFaction || u.constructionProgress < 1 || u.embarkedInId) continue;
    const def = UNIT_DEFS[u.type];
    const t = getTerrainAt(state.map, u.x, u.y);
    const r = def.sightRange * weatherMult * (t.onRidge ? 1.18 : 1.0) * scale;
    const ux = u.x * scale;
    const uy = u.y * scale;

    const grad = actx.createRadialGradient(ux, uy, r * 0.62, ux, uy, r);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');

    actx.fillStyle = grad;
    actx.beginPath();
    actx.arc(ux, uy, r, 0, Math.PI * 2);
    actx.fill();

    ectx.fillStyle = grad;
    ectx.beginPath();
    ectx.arc(ux, uy, r, 0, Math.PI * 2);
    ectx.fill();
  }
}

export function renderFogOnMinimap(
  mctx: CanvasRenderingContext2D,
  mw: number,
  mh: number,
  state: GameState
): void {
  if (!state.config.fogOfWar) return;
  if (activeFogCanvas) mctx.drawImage(activeFogCanvas, 0, 0, mw, mh);
  if (exploredFogCanvas) mctx.drawImage(exploredFogCanvas, 0, 0, mw, mh);
}

function isWorldPointInPlayerVision(state: GameState, x: number, y: number, playerFaction: FactionId): boolean {
  if (!state.config.fogOfWar) return true;
  const weatherMult =
    state.config.weather === 'sandstorm' ? 0.72 : state.config.weather === 'night_ops' ? 0.78 : 1.0;
  for (const u of state.units) {
    if (u.faction !== playerFaction || u.constructionProgress < 1 || u.embarkedInId) continue;
    const def = UNIT_DEFS[u.type];
    const t = getTerrainAt(state.map, u.x, u.y);
    const r = def.sightRange * weatherMult * (t.onRidge ? 1.18 : 1.0);
    if (Math.hypot(u.x - x, u.y - y) <= r) return true;
  }
  return false;
}

// ==================== MAIN RENDER PASS ====================

export function renderBattlefield(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: RenderContextData
): void {
  const { state, camera, playerFaction, selectedIds, selectionBox, buildPreview, options, shakeAmount } = data;
  const terrainCache = getTerrainCacheCanvas(state.map);

  if (state.config.fogOfWar) {
    updateFogBuffers(state, playerFaction);
  }

  ctx.save();
  ctx.fillStyle = '#0e131a';
  ctx.fillRect(0, 0, width, height);

  const minZoom = Math.max(width / state.map.width, height / state.map.height);
  const safeZoom = Math.max(minZoom, camera.zoom);
  const halfW = width / (2 * safeZoom);
  const halfH = height / (2 * safeZoom);

  const shakeWorldX =
    options.screenShake && shakeAmount > 0 ? ((Math.random() - 0.5) * shakeAmount * 10) / safeZoom : 0;
  const shakeWorldY =
    options.screenShake && shakeAmount > 0 ? ((Math.random() - 0.5) * shakeAmount * 10) / safeZoom : 0;

  const camX = Math.max(halfW, Math.min(state.map.width - halfW, camera.x + shakeWorldX));
  const camY = Math.max(halfH, Math.min(state.map.height - halfH, camera.y + shakeWorldY));

  const viewLeft = camX - halfW;
  const viewTop = camY - halfH;
  const viewRight = camX + halfW;
  const viewBottom = camY + halfH;

  ctx.translate(width / 2, height / 2);
  ctx.scale(safeZoom, safeZoom);
  ctx.translate(-camX, -camY);

  // 1. Coded Continuous Heightfield + Ray-Marched Mountains + Countryside
  ctx.drawImage(terrainCache, 0, 0, state.map.width, state.map.height);

  // 2. Crisp World-Space Highways, Sign Gantries & Concrete Bridges
  drawWorldRoadsAndBridges(ctx, state.map, viewLeft, viewTop, viewRight, viewBottom);

  // 3. Crisp World-Space Boulders, 3D Urban Architecture, Tanks, Cars & Swaying Trees
  drawWorldUrbanAndTrees(ctx, state.map.biome, state.elapsed, viewLeft, viewTop, viewRight, viewBottom);

  // 4. Animated Water Wavelets, Solar Specular Glints & Rain Splash Ripples
  const rippleOffset = (state.elapsed * 22) % 90;
  ctx.strokeStyle = 'rgba(236, 250, 255, 0.28)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const z of state.map.terrain) {
    if (z.kind !== 'water') continue;
    const minWy = Math.max(z.y + 34, Math.floor((viewTop - 40) / 58) * 58);
    const maxWy = Math.min(z.y + z.h - 24, viewBottom + 40);
    const minWx = Math.max(z.x + 28, Math.floor((viewLeft - 40) / 108) * 108);
    const maxWx = Math.min(z.x + z.w - 44, viewRight + 40);
    for (let wy = minWy; wy < maxWy; wy += 58) {
      for (let wx = minWx + rippleOffset; wx < maxWx; wx += 108) {
        if (!isPointInZone(wx, wy, z)) continue;
        const sway = Math.sin(wx * 0.03 + state.elapsed * 1.4) * 2.2;
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + 24, wy + sway);
      }
    }
  }
  ctx.stroke();

  // Moving solar specular highlights on water
  if (state.config.weather !== 'night_ops') {
    ctx.fillStyle = 'rgba(255, 252, 232, 0.22)';
    for (const z of state.map.terrain) {
      if (z.kind !== 'water') continue;
      const minWy = Math.max(z.y + 44, Math.floor((viewTop - 40) / 94) * 94);
      const maxWy = Math.min(z.y + z.h - 36, viewBottom + 40);
      const minWx = Math.max(z.x + 52, Math.floor((viewLeft - 40) / 140) * 140);
      const maxWx = Math.min(z.x + z.w - 52, viewRight + 40);
      for (let wy = minWy; wy < maxWy; wy += 94) {
        for (let wx = minWx; wx < maxWx; wx += 140) {
          if (!isPointInZone(wx, wy, z)) continue;
          const glint = Math.sin(state.elapsed * 2.4 + wx * 0.02 + wy * 0.03);
          if (glint > 0.62) {
            ctx.beginPath();
            ctx.ellipse(wx + glint * 6, wy, 5.5, 1.4, -0.35, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  if (options.weatherEffects && state.config.weather === 'overcast') {
    for (const z of state.map.terrain) {
      if (z.kind !== 'water') continue;
      for (let i = 0; i < 14; i++) {
        const phase = (state.elapsed * 1.8 + i * 0.37) % 1;
        const rx = z.x + ((i * 217 + Math.floor(state.elapsed * 1.8 + i * 0.37) * 97) % Math.max(40, z.w - 20));
        const ry = z.y + ((i * 313 + Math.floor(state.elapsed * 1.8 + i * 0.37) * 131) % Math.max(40, z.h - 20));
        if (rx < viewLeft - 20 || rx > viewRight + 20 || ry < viewTop - 20 || ry > viewBottom + 20) continue;
        if (!isPointInZone(rx, ry, z)) continue;
        ctx.strokeStyle = `rgba(224, 244, 255, ${(1 - phase) * 0.34})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(rx, ry, 2 + phase * 11, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // 4. Armored Track Ruts
  if (state.trackMarks.length > 0) {
    ctx.strokeStyle = 'rgba(38, 30, 20, 0.3)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    for (const tm of state.trackMarks) {
      ctx.moveTo(tm.x1, tm.y1);
      ctx.lineTo(tm.x2, tm.y2);
    }
    ctx.stroke();
  }

  // 5. Wellhead Oilfield Pads
  for (const node of state.map.oilNodes) {
    if (node.x < viewLeft - 60 || node.x > viewRight + 60 || node.y < viewTop - 60 || node.y > viewBottom + 60) continue;
    ctx.save();
    ctx.translate(node.x, node.y);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
    ctx.beginPath();
    ctx.arc(3, 4, 31, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#9ca3af';
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4b5563';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(18, 20, 24, 0.72)';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-14, -2.5, 28, 5);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();

    if (!node.occupiedByUnitId) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // 6. Scorched Shell Craters & Burned-Out Armored Wreckages
  for (const w of state.wreckages) {
    if (w.x < viewLeft - 60 || w.x > viewRight + 60 || w.y < viewTop - 60 || w.y > viewBottom + 60) continue;
    if (w.kind === 'vehicle' && !isWorldPointInPlayerVision(state, w.x, w.y, playerFaction)) continue;
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.angle);
    if (w.kind === 'crater') {
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, w.radius);
      grad.addColorStop(0, 'rgba(12, 10, 8, 0.88)');
      grad.addColorStop(0.55, 'rgba(42, 34, 26, 0.65)');
      grad.addColorStop(0.85, 'rgba(72, 58, 44, 0.25)');
      grad.addColorStop(1, 'rgba(54, 44, 34, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, w.radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const soot = ctx.createRadialGradient(0, 0, w.radius * 0.3, 0, 0, w.radius * 1.7);
      soot.addColorStop(0, 'rgba(12, 12, 14, 0.72)');
      soot.addColorStop(1, 'rgba(12, 12, 14, 0)');
      ctx.fillStyle = soot;
      ctx.beginPath();
      ctx.arc(0, 0, w.radius * 1.7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.fillRect(-w.radius * 0.88 + 4, -w.radius * 0.56 + 5, w.radius * 1.76, w.radius * 1.12);

      ctx.fillStyle = '#1f2126';
      ctx.fillRect(-w.radius * 0.88, -w.radius * 0.56, w.radius * 1.76, w.radius * 1.12);
      ctx.fillStyle = '#332924';
      ctx.fillRect(-w.radius * 0.65, -w.radius * 0.38, w.radius * 1.3, w.radius * 0.76);
      ctx.fillStyle = '#111216';
      ctx.beginPath();
      ctx.arc(w.radius * 0.14, 2, w.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#181a1f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w.radius * 0.2, 2);
      ctx.lineTo(w.radius * 1.15, -6);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Order Lines, Radar Sweep Pulses & Rally Points
  for (const u of state.units) {
    if (u.faction === playerFaction && u.type === 'radar_tower' && u.constructionProgress >= 1) {
      const pulse = (state.elapsed * 0.45) % 1;
      const rad = UNIT_DEFS.radar_tower.radarRange * pulse;
      ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - pulse) * 0.22})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(u.x, u.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (!selectedIds.has(u.id)) continue;
    if (u.targetX !== undefined && u.targetY !== undefined) {
      ctx.strokeStyle = u.attackMove ? 'rgba(239, 68, 68, 0.82)' : 'rgba(56, 189, 248, 0.82)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(u.x, u.y);
      ctx.lineTo(u.targetX, u.targetY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = u.attackMove ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(u.targetX, u.targetY, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (u.rallyX !== undefined && u.rallyY !== undefined) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.82)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(u.x, u.y);
      ctx.lineTo(u.rallyX, u.rallyY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#f59e0b';
      ctx.strokeRect(u.rallyX - 5, u.rallyY - 5, 10, 10);
    }
  }

  // 8. Ground Units & Structures
  const radarBlips: UnitInstance[] = [];
  const airUnits: UnitInstance[] = [];

  for (const u of state.units) {
    if (u.embarkedInId) continue;
    const def = UNIT_DEFS[u.type];
    const vis = isUnitVisibleToFaction(state, u, playerFaction);
    if (!vis.direct) {
      if (vis.radar) radarBlips.push(u);
      continue;
    }
    if (def.isAir) {
      airUnits.push(u);
      continue;
    }
    if (
      u.x < viewLeft - 90 ||
      u.x > viewRight + 90 ||
      u.y < viewTop - 90 ||
      u.y > viewBottom + 90
    ) {
      continue;
    }

    // Subtle track/tire dust wake behind moving ground vehicles
    if (
      def.category !== 'structure' &&
      def.category !== 'infantry' &&
      u.targetX !== undefined &&
      u.targetY !== undefined &&
      u.constructionProgress >= 1
    ) {
      const dustCol =
        state.map.biome === 'desert' ? '216, 188, 146' : state.map.biome === 'alpine' ? '186, 192, 188' : '158, 144, 118';
      const backX = -Math.cos(u.hullAngle);
      const backY = -Math.sin(u.hullAngle);
      for (let d = 1; d <= 3; d++) {
        const phase = (state.elapsed * 2.8 + d * 0.33) % 1;
        const dist = def.radius * 0.85 + phase * 22;
        const dx = u.x + backX * dist + Math.sin(state.elapsed * 6 + d) * 3;
        const dy = u.y + backY * dist + Math.cos(state.elapsed * 5 + d) * 3;
        const dr = (3.5 + phase * 6.5) * (def.radius / 18);
        ctx.fillStyle = `rgba(${dustCol}, ${(1 - phase) * 0.19})`;
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawUnit(ctx, state, u, selectedIds.has(u.id), options);

    // Rising engine damage smoke / embers on heavily damaged vehicles & structures
    if (u.hp < u.maxHp * 0.55 && u.constructionProgress >= 1) {
      const dmgPhase = (state.elapsed * 1.9 + u.x * 0.01) % 1;
      const sx = u.x + dmgPhase * 12;
      const sy = u.y - dmgPhase * 18;
      const sr = (4 + dmgPhase * 8) * (def.category === 'structure' ? 1.4 : 0.9);
      ctx.fillStyle = `rgba(26, 28, 32, ${(1 - dmgPhase) * 0.42})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      if (u.hp < u.maxHp * 0.3 && dmgPhase < 0.35) {
        ctx.fillStyle = `rgba(251, 146, 60, ${(0.35 - dmgPhase) * 1.8})`;
        ctx.beginPath();
        ctx.arc(u.x + 2, u.y - 2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 9. Volumetric Tactical Smoke Clouds
  for (const sc of state.smokeClouds) {
    if (!isWorldPointInPlayerVision(state, sc.x, sc.y, playerFaction)) continue;
    const fade = Math.min(1, sc.ttl / 2.5);
    const grad = ctx.createRadialGradient(
      sc.x - sc.radius * 0.2,
      sc.y - sc.radius * 0.2,
      sc.radius * 0.12,
      sc.x,
      sc.y,
      sc.radius
    );
    grad.addColorStop(0, `rgba(244, 248, 252, ${0.84 * fade})`);
    grad.addColorStop(0.55, `rgba(195, 206, 220, ${0.52 * fade})`);
    grad.addColorStop(1, 'rgba(195, 206, 220, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sc.x, sc.y, sc.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 10. Projectiles, Tracers & Multi-Stage Rocket Exhaust Plumes
  for (const p of state.projectiles) {
    if (
      p.faction !== playerFaction &&
      !isWorldPointInPlayerVision(state, p.x, p.y, playerFaction) &&
      !isWorldPointInPlayerVision(state, p.fromX, p.fromY, playerFaction)
    ) {
      continue;
    }
    ctx.save();
    if (p.type === 'artillery' || p.type === 'bomb') {
      const arcHeight = Math.sin(p.progress * Math.PI) * 68;
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.arc(p.x + 8, p.y + 8, 4, 0, Math.PI * 2);
      ctx.fill();
      const ang = Math.atan2(p.targetY - p.fromY, p.targetX - p.fromX);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - arcHeight);
      ctx.lineTo(p.x - Math.cos(ang) * 26, p.y - arcHeight - Math.sin(ang) * 26);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(p.x, p.y - arcHeight, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y - arcHeight, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'apfsds') {
      const ang = Math.atan2(p.targetY - p.fromY, p.targetX - p.fromX);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.96)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(ang) * 32, p.y - Math.sin(ang) * 32);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'atgm' || p.type === 'sam') {
      const ang = Math.atan2(p.targetY - p.fromY, p.targetX - p.fromX);
      for (let s = 1; s <= 4; s++) {
        const sx = p.x - Math.cos(ang) * (s * 12);
        const sy = p.y - Math.sin(ang) * (s * 12);
        ctx.fillStyle = `rgba(226, 232, 240, ${0.42 - s * 0.08})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2 + s * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(ang) * 28, p.y - Math.sin(ang) * 28);
      ctx.stroke();
      ctx.fillStyle = p.type === 'sam' ? '#38bdf8' : '#fb923c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const ang = Math.atan2(p.targetY - p.fromY, p.targetX - p.fromX);
      ctx.strokeStyle = p.type === 'autocannon' ? '#fb923c' : '#fef08a';
      ctx.lineWidth = p.type === 'autocannon' ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(ang) * 16, p.y - Math.sin(ang) * 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 11. High-Altitude Air Units
  for (const u of airUnits) {
    drawUnit(ctx, state, u, selectedIds.has(u.id), options);
  }

  // 12. Multi-Layer Combat Explosions, Shockwaves, Soot & Muzzle Blasts
  for (const fx of state.effects) {
    if (fx.kind !== 'ping' && !isWorldPointInPlayerVision(state, fx.x, fx.y, playerFaction)) continue;
    const t = Math.max(0, fx.ttl / fx.maxTtl);
    ctx.save();
    ctx.translate(fx.x, fx.y);
    if (fx.kind === 'explosion') {
      const sootR = fx.radius * (1.5 - t * 0.4);
      const sootGrad = ctx.createRadialGradient(0, 0, sootR * 0.15, 0, 0, sootR);
      sootGrad.addColorStop(0, `rgba(24, 24, 28, ${t * 0.65})`);
      sootGrad.addColorStop(1, 'rgba(24, 24, 28, 0)');
      ctx.fillStyle = sootGrad;
      ctx.beginPath();
      ctx.arc(0, 0, sootR, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = 'lighter';
      // Dynamic warm ground light spill around detonation
      const spillR = fx.radius * 2.4;
      const spillGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, spillR);
      spillGrad.addColorStop(0, `rgba(255, 168, 64, ${t * 0.36})`);
      spillGrad.addColorStop(1, 'rgba(255, 120, 20, 0)');
      ctx.fillStyle = spillGrad;
      ctx.beginPath();
      ctx.arc(0, 0, spillR, 0, Math.PI * 2);
      ctx.fill();

      const r = fx.radius * (1.28 - t * 0.45);
      const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, r);
      grad.addColorStop(0, `rgba(255, 255, 244, ${t})`);
      grad.addColorStop(0.32, `rgba(251, 146, 60, ${t * 0.94})`);
      grad.addColorStop(0.7, `rgba(185, 28, 28, ${t * 0.5})`);
      grad.addColorStop(1, 'rgba(185, 28, 28, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'shockwave') {
      const r = fx.radius * (1.1 - t * 0.78);
      ctx.strokeStyle = `rgba(235, 224, 200, ${t * 0.55})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'muzzle') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.rotate(fx.angle || 0);
      const mSpill = ctx.createRadialGradient(4, 0, 1, 4, 0, fx.radius * 3.2);
      mSpill.addColorStop(0, `rgba(255, 210, 120, ${t * 0.45})`);
      mSpill.addColorStop(1, 'rgba(255, 160, 40, 0)');
      ctx.fillStyle = mSpill;
      ctx.beginPath();
      ctx.arc(4, 0, fx.radius * 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 248, 195, ${t})`;
      ctx.beginPath();
      ctx.ellipse(6, 0, fx.radius * 1.32, fx.radius * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'spark') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(253, 224, 71, ${t})`;
      ctx.beginPath();
      ctx.arc(0, 0, fx.radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'smoke') {
      const r = fx.radius * (1.55 - t * 0.42);
      const sGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, r);
      sGrad.addColorStop(0, `rgba(28, 32, 38, ${t * 0.62})`);
      sGrad.addColorStop(1, 'rgba(28, 32, 38, 0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'dust') {
      const r = fx.radius * (1.6 - t * 0.5);
      const dGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, r);
      dGrad.addColorStop(0, `rgba(216, 196, 162, ${t * 0.42})`);
      dGrad.addColorStop(1, 'rgba(216, 196, 162, 0)');
      ctx.fillStyle = dGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'impact') {
      ctx.fillStyle = `rgba(251, 191, 36, ${t * 0.9})`;
      ctx.beginPath();
      ctx.arc(0, 0, fx.radius * (1.18 - t * 0.3), 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'ping') {
      ctx.strokeStyle = fx.color || `rgba(245, 158, 11, ${t * 0.85})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, fx.radius * (1.3 - t * 0.5), 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'callout' && fx.text) {
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = fx.color || '#ffffff';
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.fillText(fx.text, 0, 0);
    }
    ctx.restore();
  }

  // 13. Drifting High-Altitude Cloud Shadows
  if (options.weatherEffects && state.config.weather !== 'night_ops') {
    const cloudCount = 6;
    const spanW = state.map.width + 1800;
    for (let i = 0; i < cloudCount; i++) {
      const cx = ((i * 1490 + state.elapsed * (24 + (i % 3) * 8)) % spanW) - 900;
      const cy = ((i * 840 + state.elapsed * 8) % (state.map.height + 1000)) - 500;
      const rad = 460 + (i % 3) * 150;
      const grad = ctx.createRadialGradient(cx, cy, rad * 0.2, cx, cy, rad);
      grad.addColorStop(0, 'rgba(6, 12, 22, 0.12)');
      grad.addColorStop(0.65, 'rgba(6, 12, 22, 0.05)');
      grad.addColorStop(1, 'rgba(6, 12, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad * 1.35, rad * 0.88, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 14. Two-Tier Tactical Fog of War
  if (state.config.fogOfWar) {
    if (activeFogCanvas) ctx.drawImage(activeFogCanvas, 0, 0, state.map.width, state.map.height);
    if (exploredFogCanvas) ctx.drawImage(exploredFogCanvas, 0, 0, state.map.width, state.map.height);
  }

  // 15. Radar Blips
  for (const blip of radarBlips) {
    const fc = getFactionColors(blip.faction, options.highContrastTeamColors);
    const pulse = 1 + Math.sin(state.elapsed * 7) * 0.14;
    ctx.save();
    ctx.translate(blip.x, blip.y);
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = fc.primary;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(9, 0);
    ctx.lineTo(0, 9);
    ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 16. Structure Placement Preview
  if (buildPreview) {
    const def = UNIT_DEFS[buildPreview.type];
    ctx.save();
    ctx.translate(buildPreview.worldX, buildPreview.worldY);
    ctx.fillStyle = buildPreview.valid ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.32)';
    ctx.strokeStyle = buildPreview.valid ? '#10b981' : '#ef4444';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, def.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (def.weaponRange > 0) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.48)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, def.weaponRange, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 16b. Crisp Satellite-Hybrid Cartographic Place Labels (world-DPR crisp at every zoom)
  ctx.save();
  const labelWorldScale = Math.min(2.4, Math.max(0.85, 1 / Math.pow(safeZoom, 0.68)));
  ctx.font = '600 13px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const z of state.map.terrain) {
    if (!z.label) continue;
    let lx = z.x + z.w * 0.5;
    let ly = z.y + 24;
    if (z.points && z.points.length >= 2) {
      const midPt = z.points[Math.floor(z.points.length / 2)];
      lx = midPt.x;
      ly = midPt.y - 16;
    } else if (z.kind === 'water') {
      ly = Math.max(60, Math.min(state.map.height - 60, z.y + z.h * 0.45));
    } else if (z.kind === 'urban') {
      ly = z.y + z.h * 0.5;
    }
    if (lx < viewLeft - 220 || lx > viewRight + 220 || ly < viewTop - 120 || ly > viewBottom + 120) continue;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.scale(labelWorldScale, labelWorldScale);
    const txt = z.label.toUpperCase();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(6, 10, 16, 0.88)';
    ctx.strokeText(txt, 0, 0);
    ctx.fillStyle =
      z.kind === 'water'
        ? 'rgba(186, 230, 253, 0.88)'
        : z.kind === 'urban'
          ? 'rgba(248, 250, 252, 0.92)'
          : 'rgba(226, 232, 240, 0.84)';
    ctx.fillText(txt, 0, 0);
    ctx.restore();
  }
  ctx.restore();

  ctx.restore();

  // 17. Natural Particle-Based Weather Effects
  if (options.weatherEffects) {
    if (state.config.weather === 'night_ops') {
      ctx.fillStyle = 'rgba(10, 22, 42, 0.16)';
      ctx.fillRect(0, 0, width, height);
    } else if (state.config.weather === 'sandstorm') {
      ctx.fillStyle = 'rgba(214, 174, 112, 0.08)';
      ctx.fillRect(0, 0, width, height);
      const particles = getSandParticles();
      for (const s of particles) {
        const px = ((s.xFrac * width + state.elapsed * s.speed) % (width + 160)) - 80;
        const py =
          ((s.yFrac * height + Math.sin(state.elapsed * 1.3 + s.xFrac * 10) * 28 + state.elapsed * 45) %
            (height + 60)) -
          30;
        ctx.strokeStyle = `rgba(252, 226, 176, ${s.alpha})`;
        ctx.lineWidth = s.width;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + s.length, py + 7);
        ctx.stroke();
      }
    } else if (state.config.weather === 'overcast') {
      const drops = getRainParticles();
      for (const d of drops) {
        const py = ((d.yFrac * height + state.elapsed * d.speed) % (height + 80)) - 40;
        const px =
          (((d.xFrac * width - state.elapsed * (d.speed * 0.22)) % (width + 80)) + width + 80) % (width + 80) -
          40;
        ctx.strokeStyle = `rgba(220, 238, 255, ${d.alpha})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - d.length * 0.22, py + d.length);
        ctx.stroke();
      }
    }
  }

  // Subtle NW-to-SE daylight solar atmospheric perspective wash (keeps daylight bright & crisp)
  if (state.config.weather !== 'night_ops') {
    const sunWash = ctx.createLinearGradient(0, 0, width, height);
    sunWash.addColorStop(0, 'rgba(255, 246, 224, 0.055)');
    sunWash.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    sunWash.addColorStop(1, 'rgba(12, 20, 34, 0.05)');
    ctx.fillStyle = sunWash;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle optical EO/satellite camera lens vignette at extreme corners only
  const vigRad = Math.hypot(width, height) * 0.54;
  const vig = ctx.createRadialGradient(width * 0.5, height * 0.5, vigRad * 0.62, width * 0.5, height * 0.5, vigRad);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(6, 10, 16, 0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // 18. Selection Box
  if (selectionBox) {
    const rx = Math.min(selectionBox.x1, selectionBox.x2);
    const ry = Math.min(selectionBox.y1, selectionBox.y2);
    const rw = Math.abs(selectionBox.x2 - selectionBox.x1);
    const rh = Math.abs(selectionBox.y2 - selectionBox.y1);
    ctx.save();
    ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 1.6;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }
}

// ==================== CODED MILITARY UNIT & BASE HARDWARE SPRITES ====================

function drawUnit(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  u: UnitInstance,
  isSelected: boolean,
  options: GameOptions
): void {
  const def = UNIT_DEFS[u.type];
  const fc = getFactionColors(u.faction, options.highContrastTeamColors);

  ctx.save();
  ctx.translate(u.x, u.y);

  // Subtle tactical IFF ring on ground
  if (!isSelected && def.category !== 'structure') {
    ctx.strokeStyle = u.faction === 'coalition' ? 'rgba(59, 130, 246, 0.35)' : 'rgba(239, 68, 68, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, def.radius + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (isSelected) {
    const sr = def.radius + 8;
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, sr, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    const arm = 6;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(sx * sr, sy * (sr - arm));
      ctx.lineTo(sx * sr, sy * sr);
      ctx.lineTo(sx * (sr - arm), sy * sr);
      ctx.stroke();
    }

    if (options.showRangeRings && def.weaponRange > 0) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, def.weaponRange, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (def.resupplyRadius) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.36)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, def.resupplyRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (u.constructionProgress < 1) {
    ctx.globalAlpha = 0.5 + u.constructionProgress * 0.45;
  }

  // Soft ambient occlusion + SE midday sun shadows
  if (def.isAir) {
    ctx.save();
    ctx.translate(48, 56);
    ctx.rotate(u.hullAngle);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, def.radius * 0.96, def.radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (def.category !== 'infantry') {
    ctx.save();
    if (def.category === 'structure') {
      const aoGrad = ctx.createRadialGradient(0, 0, def.radius * 0.7, 0, 0, def.radius * 1.25);
      aoGrad.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
      aoGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aoGrad;
      ctx.fillRect(-def.radius * 1.25, -def.radius * 1.25, def.radius * 2.5, def.radius * 2.5);
      ctx.translate(6.5, 7.5);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
      ctx.fillRect(-def.radius, -def.radius, def.radius * 2, def.radius * 2);
    } else {
      ctx.rotate(u.hullAngle);
      const aoGrad = ctx.createRadialGradient(0, 0, def.radius * 0.3, 0, 0, def.radius * 1.18);
      aoGrad.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
      aoGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aoGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, def.radius * 1.18, def.radius * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(5, 6);
      ctx.rotate(u.hullAngle);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
      ctx.fillRect(-def.radius * 0.96, -def.radius * 0.72, def.radius * 1.92, def.radius * 1.44);
    }
    ctx.restore();
  }

  if (def.category === 'structure') {
    drawStructureSprite(ctx, state, u, fc);
  } else if (def.category === 'infantry') {
    drawInfantrySprite(ctx, state, u, fc);
  } else if (def.isAir) {
    drawAirSprite(ctx, state, u, fc);
  } else {
    drawVehicleSprite(ctx, state, u, fc);
  }

  ctx.globalAlpha = 1;

  const showHp =
    options.showUnitHealth === 'always' ||
    isSelected ||
    (options.showUnitHealth === 'damaged' && u.hp < u.maxHp);

  if (showHp) {
    const barW = Math.max(24, def.radius * 1.65);
    const barH = 3.5;
    const bx = -barW / 2;
    const by = -def.radius - 13;
    const ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = ratio > 0.55 ? '#22c55e' : ratio > 0.28 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, barW * ratio, barH);
  }

  if (options.showAmmoIndicators && u.maxAmmo > 0 && (isSelected || u.ammo < u.maxAmmo * 0.25)) {
    const barW = Math.max(20, def.radius * 1.45);
    const bx = -barW / 2;
    const by = -def.radius - 8;
    const ammoRatio = Math.max(0, Math.min(1, u.ammo / u.maxAmmo));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(bx, by, barW, 2.2);
    ctx.fillStyle = ammoRatio > 0.2 ? '#fbbf24' : '#ef4444';
    ctx.fillRect(bx, by, barW * ammoRatio, 2.2);
  }

  if (def.category === 'infantry' && u.suppression >= 55) {
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('PINNED', 0, def.radius + 12);
  } else if (u.cargoIds.length > 0) {
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`INF x${u.cargoIds.length}`, 0, def.radius + 12);
  }

  if (u.constructionProgress < 1) {
    const barW = 36;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(-barW / 2, def.radius + 7, barW, 4.5);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-barW / 2, def.radius + 7, barW * u.constructionProgress, 4.5);
  }

  ctx.restore();
}

function drawStructureSprite(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  u: UnitInstance,
  fc: ReturnType<typeof getFactionColors>
): void {
  const def = UNIT_DEFS[u.type];
  const r = def.radius;

  // Gravel foundation + poured concrete compound slab
  ctx.fillStyle = '#8b8e88';
  ctx.fillRect(-r - 3, -r - 3, r * 2 + 6, r * 2 + 6);

  const padGrad = ctx.createLinearGradient(-r, -r, r, r);
  padGrad.addColorStop(0, '#a3a9b1');
  padGrad.addColorStop(1, '#717780');
  ctx.fillStyle = padGrad;
  ctx.strokeStyle = '#333942';
  ctx.lineWidth = 1.6;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.strokeRect(-r, -r, r * 2, r * 2);

  // Concrete expansion joints + weathered oil stains
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.moveTo(0, -r);
  ctx.lineTo(0, r);
  ctx.stroke();

  ctx.fillStyle = 'rgba(20, 22, 26, 0.14)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, r * 0.28, r * 0.22, r * 0.14, 0.4, 0, Math.PI * 2);
  ctx.fill();

  if (u.type === 'command_fob') {
    // Individual sand-filled HESCO bastion cells + top wire mesh shadow
    ctx.fillStyle = '#baa37d';
    for (let x = -r + 2; x < r - 4; x += 8) {
      ctx.fillRect(x, -r + 2, 6.5, 5);
      ctx.fillRect(x, r - 7, 6.5, 5);
    }
    for (let y = -r + 8; y < r - 8; y += 8) {
      ctx.fillRect(-r + 2, y, 5, 6.5);
      ctx.fillRect(r - 7, y, 5, 6.5);
    }
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.32)';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(-r + 1.5, -r + 1.5, r * 2 - 3, r * 2 - 3);
    ctx.fillStyle = '#6b7179';
    ctx.fillRect(-r + 8, -r + 8, r * 2 - 16, r * 2 - 16);

    // Tactical Operations Center trailers under camo netting
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(-r + 14, -r + 14, 29, 23);
    ctx.fillStyle = fc.gear;
    ctx.fillRect(-r + 11, -r + 11, 29, 23);
    // Camo netting texture stripes + rooftop AC units
    ctx.strokeStyle = 'rgba(20, 28, 16, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-r + 11, -r + 17);
    ctx.lineTo(-r + 40, -r + 17);
    ctx.moveTo(-r + 11, -r + 25);
    ctx.lineTo(-r + 40, -r + 25);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-r + 31, -r + 13, 5, 4);
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-r + 11, -r + 11, 6, 6);

    // SATCOM Radome
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.arc(-11, 18, 6.5, 0, Math.PI * 2);
    ctx.fill();
    const satGrad = ctx.createRadialGradient(-16, 14, 1, -14, 16, 7);
    satGrad.addColorStop(0, '#ffffff');
    satGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = satGrad;
    ctx.beginPath();
    ctx.arc(-14, 16, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Sandbagged Helipad + weathered yellow H
    ctx.fillStyle = '#474e58';
    ctx.beginPath();
    ctx.arc(14, 10, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(234, 179, 8, 0.85)';
    ctx.font = '700 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('H', 14, 14);

    // Corner sandbagged guard bunkers + tall radio antenna mast with SE shadow
    for (const [bx, by] of [
      [-r + 6, -r + 6],
      [r - 6, -r + 6],
      [-r + 6, r - 6],
      [r - 6, r - 6],
    ]) {
      ctx.fillStyle = '#9c8663';
      ctx.beginPath();
      ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#525b66';
      ctx.beginPath();
      ctx.arc(bx, by, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-r + 14, -r + 14);
    ctx.lineTo(-r + 24, -r + 22);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(-r + 14, -r + 14, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (u.type === 'oil_pumpjack') {
    ctx.fillStyle = '#737982';
    ctx.fillRect(-r + 3, -r + 3, r * 2 - 6, r * 2 - 6);
    for (const cy of [-10, 4]) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.arc(-8, cy + 2, 6, 0, Math.PI * 2);
      ctx.fill();
      const tankGrad = ctx.createRadialGradient(-12, cy - 2, 1, -10, cy, 6);
      tankGrad.addColorStop(0, '#f8fafc');
      tankGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = tankGrad;
      ctx.beginPath();
      ctx.arc(-10, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, -10);
    ctx.lineTo(4, -10);
    ctx.moveTo(-4, 4);
    ctx.lineTo(4, 4);
    ctx.stroke();

    const rock = Math.sin(state.elapsed * 3.8) * 7.5;
    ctx.fillStyle = fc.gear;
    ctx.fillRect(0, -6, 16, 12);
    ctx.fillStyle = fc.primary;
    ctx.fillRect(11, -6, 4, 4);
    // Steel Samson A-frame support struts & shadow
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, -5);
    ctx.lineTo(8, 2);
    ctx.moveTo(4, 5);
    ctx.lineTo(8, 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fillRect(-13 + rock * 0.48, 1, 32, 5);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-15 + rock * 0.48, -2.5, 32, 5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-16 + rock * 0.48, -3.5, 4, 7);

    if (u.upgradeLevel > 1) {
      ctx.fillStyle = '#facc15';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`T${u.upgradeLevel}`, 6, r - 4);
    }
  } else if (u.type === 'airfield') {
    ctx.fillStyle = '#383e47';
    ctx.fillRect(-r, -r, r * 2, r * 2);
    // Jet blast deflector & threshold markings
    ctx.fillStyle = '#525b66';
    ctx.fillRect(-r + 1, 6, 3.5, 22);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    for (let sx = -r + 6; sx < -r + 18; sx += 5) {
      ctx.fillRect(sx, 6, 3, 22);
    }
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.86)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(-r + 20, 17);
    ctx.lineTo(r - 4, 17);
    ctx.stroke();
    ctx.setLineDash([]);
    // Apron hold-short yellow taxi stripe
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-r + 6, 2);
    ctx.lineTo(r - 6, 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fillRect(-r + 9, -r + 8, r * 2 - 12, 24);
    const hGrad = ctx.createLinearGradient(-r + 6, -r + 5, -r + 6, -r + 29);
    hGrad.addColorStop(0, '#b5bcc6');
    hGrad.addColorStop(0.5, '#9198a3');
    hGrad.addColorStop(1, '#686f78');
    ctx.fillStyle = hGrad;
    ctx.fillRect(-r + 6, -r + 5, r * 2 - 12, 24);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    for (let hx = -r + 10; hx < r - 8; hx += 6) {
      ctx.fillRect(hx, -r + 5, 2, 24);
    }
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-r + 6, -r + 5, 7, 5);
  } else if (u.type === 'motor_pool') {
    ctx.fillStyle = '#6c737d';
    ctx.fillRect(-r + 3, -r + 3, r * 2 - 6, r * 2 - 6);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(-r + 10, -r + 10, 26, r * 2 - 14);
    ctx.fillStyle = '#9ca4af';
    ctx.fillRect(-r + 7, -r + 7, 26, r * 2 - 14);
    ctx.fillStyle = '#2d343e';
    ctx.fillRect(4, -r + 10, 22, 18);
    ctx.fillRect(4, 6, 22, 18);
    // Overhead crane gantry rail
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, -r + 19);
    ctx.lineTo(26, -r + 19);
    ctx.stroke();
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-r + 7, -r + 7, 6, 6);
  } else if (u.type === 'barracks') {
    ctx.fillStyle = '#737982';
    ctx.fillRect(-r + 3, -r + 3, r * 2 - 6, r * 2 - 6);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(-16, -15, 38, 13);
    ctx.fillRect(-16, 6, 38, 13);
    ctx.fillStyle = fc.gear;
    ctx.fillRect(-19, -18, 38, 13);
    ctx.fillRect(-19, 3, 38, 13);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(-19, -11, 38, 6);
    ctx.fillRect(-19, 10, 38, 6);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(10, -16, 4, 4);
    ctx.fillRect(10, 5, 4, 4);
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-19, -18, 5, 5);
  } else if (u.type === 'supply_depot') {
    ctx.fillStyle = '#7b8088';
    ctx.fillRect(-r + 3, -r + 3, r * 2 - 6, r * 2 - 6);
    ctx.fillStyle = fc.gear;
    ctx.fillRect(-18, -15, 16, 10);
    ctx.fillStyle = '#92613a';
    ctx.fillRect(2, -15, 16, 10);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-18, 3, 36, 12);
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-18, -15, 4, 4);
  } else if (u.type === 'radar_tower') {
    ctx.fillStyle = '#6b7280';
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.save();
    ctx.rotate(state.elapsed * 2.5);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-13, -1, 30, 7);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-15, -3.5, 30, 7);
    // Parabolic lattice dish ribs
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.9;
    for (let rx = -12; rx <= 12; rx += 4) {
      ctx.beginPath();
      ctx.moveTo(rx, -3.5);
      ctx.lineTo(rx, 3.5);
      ctx.stroke();
    }
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  } else if (u.type === 'sam_battery') {
    ctx.fillStyle = '#5c646e';
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.rotate(u.turretAngle);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-10, -11, 20, 7);
    ctx.fillRect(-10, 4, 20, 7);
    ctx.fillStyle = fc.gear;
    ctx.fillRect(-5, -4, 10, 8);
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-2.5, -2.5, 5, 5);
    ctx.restore();
  } else if (u.type === 'atgm_bunker') {
    ctx.fillStyle = '#b4a382';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b7280';
    ctx.beginPath();
    ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.rotate(u.turretAngle);
    ctx.fillStyle = '#374151';
    ctx.fillRect(-8, -7, 16, 14);
    ctx.fillStyle = '#a16207';
    ctx.fillRect(2, -6, 12, 4);
    ctx.fillRect(2, 2, 12, 4);
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-2.5, -2.5, 5, 5);
    ctx.restore();
  } else {
    ctx.fillStyle = '#b4a382';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#737a84';
    ctx.beginPath();
    ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.rotate(u.turretAngle);
    ctx.fillStyle = fc.gear;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.fillRect(4, -1.6, 15, 3.2);
    ctx.fillStyle = fc.primary;
    ctx.beginPath();
    ctx.arc(-2, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawInfantrySprite(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  u: UnitInstance,
  fc: ReturnType<typeof getFactionColors>
): void {
  const t = getTerrainAt(state.map, u.x, u.y);
  if (t.inForest || t.inUrban) {
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.56)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
  }

  const isPinned = u.suppression >= 55;
  const isMoving = u.targetX !== undefined && u.targetY !== undefined;
  const stride = isMoving && !isPinned ? Math.sin(state.elapsed * 14) * 2.4 : 0;
  const recoil = getUnitRecoil(u, state.elapsed);

  ctx.save();
  ctx.rotate(u.hullAngle);

  const soldiers =
    u.type === 'rifle_squad'
      ? [
          { x: 6.5, y: 0, lead: true },
          { x: -2, y: -6.5, lead: false },
          { x: -2, y: 6.5, lead: false },
          { x: -8.5, y: 0, lead: false },
        ]
      : u.type === 'at_team'
        ? [
            { x: 4.5, y: -3.5, lead: true },
            { x: -4.5, y: 4, lead: false },
          ]
        : u.type === 'recon_sniper'
          ? [
              { x: 4.5, y: -2.5, lead: true },
              { x: -5.5, y: 3.5, lead: false },
            ]
          : [
              { x: 5.5, y: 0, lead: true },
              { x: -4.5, y: -5.5, lead: false },
              { x: -4.5, y: 5.5, lead: false },
            ];

  soldiers.forEach((s, idx) => {
    const legShift = idx % 2 === 0 ? stride : -stride;
    const idleSway = !isMoving ? Math.sin(state.elapsed * 2.8 + idx * 1.9 + u.id.charCodeAt(0)) * 0.32 : 0;
    ctx.save();
    ctx.translate(s.x - (s.lead ? recoil * 1.4 : 0), s.y + idleSway);
    if (isPinned) ctx.scale(1.16, 0.84);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(2.5, 3.0, 5.2, 4.0, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#18181b';
    ctx.fillRect(-1.6 + legShift, -3.5, 3.0, 2.0);
    ctx.fillRect(-1.6 - legShift, 1.5, 3.0, 2.0);

    if (u.type === 'at_team' && !s.lead) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(-5.4, -3.0, 3.2, 6.0);
    } else if (u.type === 'engineer_squad') {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-4.8, -2.6, 2.8, 5.2);
    } else if (u.type === 'recon_sniper') {
      ctx.fillStyle = '#38522e';
      ctx.beginPath();
      ctx.ellipse(-1.4, 0, 4.4, 5.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = u.type === 'recon_sniper' ? '#446137' : fc.bdu;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.2, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tactical plate-carrier + shoulder straps
    ctx.fillStyle = fc.gear;
    ctx.fillRect(-1.9, -3.0, 3.8, 6.0);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(-1.2, -3.4, 2.0, 1.2);
    ctx.fillRect(-1.2, 2.2, 2.0, 1.2);

    ctx.strokeStyle = fc.bdu;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -3.6);
    ctx.lineTo(4.0, -0.6);
    ctx.moveTo(0, 3.6);
    ctx.lineTo(3.4, 0.7);
    ctx.stroke();

    if (u.type === 'at_team' && s.lead) {
      ctx.fillStyle = '#365314';
      ctx.fillRect(-4.2, 0.8, 12.2, 2.6);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(6.5, 0.8, 2.0, 2.6);
    } else if (u.type === 'recon_sniper' && s.lead) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(1, 0);
      ctx.lineTo(12.2, 0);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(1.4, 0.3);
      ctx.lineTo(8.5, 0.3);
      ctx.stroke();
    }

    // Subtle crisp muzzle spark on lead soldier firing
    if (s.lead && recoil > 0.55) {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.beginPath();
      ctx.arc(u.type === 'recon_sniper' ? 12.8 : 9.2, 0.3, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Combat helmet + NVG mount highlight
    ctx.fillStyle = u.type === 'recon_sniper' ? '#365314' : fc.helmet;
    ctx.beginPath();
    ctx.arc(0.5, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(0, -0.5, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  });

  ctx.restore();
}

function drawVehicleSprite(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  u: UnitInstance,
  fc: ReturnType<typeof getFactionColors>
): void {
  const def = UNIT_DEFS[u.type];
  const r = def.radius;
  const recoil = getUnitRecoil(u, state.elapsed);
  const isMoving = u.targetX !== undefined && u.targetY !== undefined;

  if (state.config.weather === 'night_ops') {
    ctx.save();
    ctx.rotate(u.hullAngle);
    ctx.fillStyle = 'rgba(254, 249, 195, 0.18)';
    ctx.beginPath();
    ctx.moveTo(r * 0.8, -4);
    ctx.lineTo(r * 3.8, -26);
    ctx.lineTo(r * 3.8, 26);
    ctx.lineTo(r * 0.8, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.rotate(u.hullAngle);

  if (u.type === 'recon_humvee' || u.type === 'supply_truck') {
    ctx.fillStyle = '#18181b';
    const wheelOffsets = u.type === 'supply_truck' ? [-0.65, 0, 0.62] : [-0.58, 0.58];
    for (const wx of wheelOffsets) {
      ctx.fillRect(r * wx - 3.6, -r * 0.8, 7.2, 3.2);
      ctx.fillRect(r * wx - 3.6, r * 0.8 - 3.2, 7.2, 3.2);
    }

    const hullGrad = ctx.createLinearGradient(0, -r * 0.62, 0, r * 0.62);
    hullGrad.addColorStop(0, fc.hullLight);
    hullGrad.addColorStop(1, fc.hullDark);
    ctx.fillStyle = hullGrad;
    ctx.fillRect(-r * 0.88, -r * 0.62, r * 1.76, r * 1.24);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-r * 0.88, -r * 0.62, r * 1.76, r * 1.24);

    if (u.type === 'supply_truck') {
      ctx.fillStyle = '#6f6b58';
      ctx.fillRect(-r * 0.82, -r * 0.56, r * 1.12, r * 1.12);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.lineWidth = 1.2;
      for (let rx = -r * 0.65; rx < r * 0.22; rx += 5) {
        ctx.beginPath();
        ctx.moveTo(rx, -r * 0.56);
        ctx.lineTo(rx, r * 0.56);
        ctx.stroke();
      }
      ctx.fillStyle = fc.hullDark;
      ctx.fillRect(r * 0.32, -r * 0.52, r * 0.5, r * 1.04);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(r * 0.56, -r * 0.44, 4, r * 0.88);
      ctx.fillStyle = 'rgba(148, 210, 255, 0.44)';
      ctx.fillRect(r * 0.58, -r * 0.4, 1.5, r * 0.8);
    } else {
      // Humvee armored hood louvers, slanted windshield, spare tire carrier & gunner ring
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(r * 0.48, -r * 0.32, 4, r * 0.64);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(r * 0.2, -r * 0.44, 4, r * 0.88);
      ctx.fillStyle = 'rgba(148, 210, 255, 0.44)';
      ctx.fillRect(r * 0.22, -r * 0.4, 1.5, r * 0.8);
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-r * 0.98, -4, 3, 8);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-r * 0.12, 0, r * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = fc.primary;
      ctx.fillRect(-r * 0.72, -2, 3.5, 4);
    }
  } else {
    // Heavy tracked armor chassis + moving track treads + dusty mudguard edges
    ctx.fillStyle = '#1c1f24';
    ctx.fillRect(-r * 0.98, -r * 0.76, r * 1.96, r * 1.52);
    ctx.fillStyle = '#363d47';
    const treadPhase = isMoving ? (state.elapsed * 26) % 4.5 : 0;
    for (let tx = -r * 0.9 + treadPhase; tx < r * 0.9; tx += 4.5) {
      ctx.fillRect(tx, -r * 0.76, 2, 3.2);
      ctx.fillRect(tx, r * 0.76 - 3.2, 2, 3.2);
    }

    // Sculpted composite armor glacis + side ERA ballistic skirts
    const armorGrad = ctx.createLinearGradient(-r, -r * 0.62, r, r * 0.62);
    armorGrad.addColorStop(0, fc.hullLight);
    armorGrad.addColorStop(0.55, fc.camo);
    armorGrad.addColorStop(1, fc.hullDark);
    ctx.fillStyle = armorGrad;
    ctx.beginPath();
    ctx.moveTo(r * 0.94, -r * 0.44);
    ctx.lineTo(r * 0.72, -r * 0.62);
    ctx.lineTo(-r * 0.88, -r * 0.62);
    ctx.lineTo(-r * 0.92, r * 0.62);
    ctx.lineTo(r * 0.72, r * 0.62);
    ctx.lineTo(r * 0.94, r * 0.44);
    ctx.closePath();
    ctx.fill();

    // Subtle 2-tone matte military camouflage blotches + front tow shackles
    ctx.save();
    ctx.clip();
    ctx.fillStyle = u.faction === 'coalition' ? 'rgba(130, 114, 82, 0.34)' : 'rgba(34, 44, 28, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.2, -r * 0.28, r * 0.42, r * 0.24, 0.4, 0, Math.PI * 2);
    ctx.ellipse(r * 0.28, r * 0.26, r * 0.34, r * 0.2, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(12, 16, 22, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.fillRect(r * 0.92, -r * 0.32, 2.5, 2.2);
    ctx.fillRect(r * 0.92, r * 0.32 - 2.2, 2.5, 2.2);

    // Side & front glacis reactive armor (ERA) brick blocks
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = 0.9;
    for (let sx = -r * 0.72; sx < r * 0.62; sx += 5.5) {
      ctx.beginPath();
      ctx.moveTo(sx, -r * 0.62);
      ctx.lineTo(sx, -r * 0.48);
      ctx.moveTo(sx, r * 0.48);
      ctx.lineTo(sx, r * 0.62);
      ctx.stroke();
    }
    if (u.type === 'mbt_abrams' || u.type === 'ifv_bradley') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      for (let ey = -r * 0.36; ey <= r * 0.24; ey += r * 0.24) {
        ctx.fillRect(r * 0.62, ey, 3.4, r * 0.16);
      }
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(r * 0.92, -r * 0.42);
    ctx.lineTo(r * 0.42, -r * 0.54);
    ctx.lineTo(r * 0.42, r * 0.54);
    ctx.lineTo(r * 0.92, r * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#20242a';
    ctx.fillRect(-r * 0.84, -r * 0.44, r * 0.44, r * 0.88);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.9;
    for (let lx = -r * 0.8; lx < -r * 0.44; lx += 3.5) {
      ctx.beginPath();
      ctx.moveTo(lx, -r * 0.4);
      ctx.lineTo(lx, r * 0.4);
      ctx.stroke();
    }

    if (u.type === 'spg_howitzer') {
      ctx.fillStyle = '#475569';
      ctx.fillRect(-r * 1.08, -r * 0.52, 4.5, 4.5);
      ctx.fillRect(-r * 1.08, r * 0.52 - 4.5, 4.5, 4.5);
    }
  }
  ctx.restore();

  if (u.type !== 'supply_truck') {
    ctx.save();
    ctx.rotate(u.turretAngle);
    const tSize = u.type === 'mbt_abrams' ? r * 0.6 : u.type === 'spg_howitzer' ? r * 0.56 : r * 0.46;

    if (u.type === 'mobile_sam') {
      ctx.fillStyle = fc.turretDark;
      ctx.fillRect(-tSize, -tSize * 0.85, tSize * 2, tSize * 1.7);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-tSize * 0.55, -tSize * 0.95, tSize * 1.3, 4);
      ctx.fillRect(-tSize * 0.55, tSize * 0.95 - 4, tSize * 1.3, 4);
      ctx.fillStyle = fc.primary;
      ctx.fillRect(-2.5, -2.5, 5, 5);
    } else {
      const traceTurret = (ox: number, oy: number) => {
        ctx.beginPath();
        ctx.moveTo(tSize * 0.98 + ox, -tSize * 0.42 + oy);
        ctx.lineTo(tSize * 0.35 + ox, -tSize * 0.84 + oy);
        ctx.lineTo(-tSize * 0.95 + ox, -tSize * 0.72 + oy);
        ctx.lineTo(-tSize * 0.95 + ox, tSize * 0.72 + oy);
        ctx.lineTo(tSize * 0.35 + ox, tSize * 0.84 + oy);
        ctx.lineTo(tSize * 0.98 + ox, tSize * 0.42 + oy);
        ctx.closePath();
      };

      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      traceTurret(2, 2.5);
      ctx.fill();

      const tGrad = ctx.createLinearGradient(-tSize, -tSize, tSize, tSize);
      tGrad.addColorStop(0, fc.turretLight);
      tGrad.addColorStop(1, fc.turretDark);
      ctx.fillStyle = tGrad;
      traceTurret(0, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(12, 16, 22, 0.7)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(tSize * 0.12, -tSize * 0.38, 2.8, 0, Math.PI * 2);
      ctx.arc(-tSize * 0.1, tSize * 0.36, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10b981';
      ctx.fillRect(tSize * 0.42, -tSize * 0.46, 2, 2.8);

      // Turret bustle stowage rack + hatches + CITV lens glint
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(-tSize * 0.92, -tSize * 0.62, tSize * 0.34, tSize * 1.24);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(-tSize * 0.98, -tSize * 0.56, tSize * 0.28, tSize * 1.12);

      ctx.fillStyle = fc.primary;
      ctx.beginPath();
      ctx.arc(-tSize * 0.3, -tSize * 0.02, 2.2, 0, Math.PI * 2);
      ctx.fill();

      if (u.type === 'mbt_abrams') {
        // CROWS remote weapon station M2HB pintle gun + CITV dome + 4-tube smoke grenade launchers
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(tSize * 0.12, -tSize * 0.38);
        ctx.lineTo(tSize * 0.55, -tSize * 0.44);
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(tSize * 0.25, tSize * 0.42, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(tSize * 0.28, tSize * 0.4, 1.3, 1.3);
        ctx.fillStyle = '#334155';
        ctx.fillRect(tSize * 0.22, -tSize * 0.88, 4.2, 2.2);
        ctx.fillRect(tSize * 0.22, tSize * 0.88 - 2.2, 4.2, 2.2);
      }

      if (u.type === 'ifv_bradley') {
        ctx.fillStyle = fc.gear;
        ctx.fillRect(-tSize * 0.2, tSize * 0.66, tSize * 0.88, 4.4);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(tSize * 0.68, tSize * 0.68, 1.6, 1.8);
        ctx.fillRect(tSize * 0.68, tSize * 0.86, 1.6, 1.8);
      }

      const barrelKick = recoil * (u.type === 'mbt_abrams' || u.type === 'spg_howitzer' ? 5.8 : 2.6);
      const barrelLen = u.type === 'spg_howitzer' ? r * 1.54 : u.type === 'mbt_abrams' ? r * 1.34 : r * 0.94;
      const barrelW = u.type === 'mbt_abrams' || u.type === 'spg_howitzer' ? 3.8 : 2.2;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.fillRect(tSize * 0.55 - barrelKick + 2, -barrelW / 2 + 2, barrelLen, barrelW);
      ctx.fillStyle = '#181c22';
      ctx.fillRect(tSize * 0.55 - barrelKick, -barrelW / 2, barrelLen, barrelW);
      if (u.type === 'mbt_abrams' || u.type === 'spg_howitzer') {
        ctx.fillStyle = fc.turretDark;
        ctx.fillRect(tSize * 0.55 - barrelKick + barrelLen * 0.42, -barrelW * 0.88, 6.5, barrelW * 1.76);
        // Dark bore muzzle collar
        ctx.fillStyle = '#090d14';
        ctx.fillRect(tSize * 0.55 - barrelKick + barrelLen - 1.8, -barrelW * 0.55, 2.2, barrelW * 1.1);
        if (u.type === 'spg_howitzer') {
          ctx.fillStyle = '#334155';
          ctx.fillRect(tSize * 0.55 - barrelKick + barrelLen - 4, -barrelW * 0.95, 4.5, barrelW * 1.9);
        }
      }
    }
    ctx.restore();
  }
}

function drawAirSprite(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  u: UnitInstance,
  fc: ReturnType<typeof getFactionColors>
): void {
  const def = UNIT_DEFS[u.type];
  const r = def.radius;

  ctx.save();
  ctx.rotate(u.hullAngle);

  if (u.type === 'attack_heli') {
    ctx.fillStyle = '#252c35';
    ctx.fillRect(-r * 1.15, -2.1, r * 0.9, 4.2);
    ctx.fillRect(-r * 1.12, -5.8, 3.2, 11.6);

    ctx.fillStyle = '#2d3540';
    ctx.beginPath();
    ctx.ellipse(r * 0.08, 0, r * 0.78, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e242c';
    ctx.fillRect(-4, -r * 0.34, 11, 3.2);
    ctx.fillRect(-4, r * 0.34 - 3.2, 11, 3.2);

    ctx.fillStyle = fc.gear;
    ctx.fillRect(-3, -r * 0.76, 7.2, r * 1.52);
    ctx.fillStyle = '#181c22';
    ctx.fillRect(-1.5, -r * 0.72, 8, 2.8);
    ctx.fillRect(-1.5, r * 0.72 - 2.8, 8, 2.8);
    // Hellfire quad-rail missile caps + FLIR/TADS nose sensor ball + crew helmets
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(6, -r * 0.71, 2.2, 2.4);
    ctx.fillRect(6, r * 0.71 - 2.4, 2.2, 2.4);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(r * 0.86, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(r * 0.89, -0.5, 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(r * 0.44, 0, 5.8, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(r * 0.54, 0, 1.1, 0, Math.PI * 2);
    ctx.arc(r * 0.33, 0, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.ellipse(r * 0.48, -0.6, 2.8, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fc.primary;
    ctx.fillRect(-5, -1.8, 3.6, 3.6);

    const rotorDisc = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.2);
    rotorDisc.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
    rotorDisc.addColorStop(0.75, 'rgba(226, 232, 240, 0.08)');
    rotorDisc.addColorStop(1, 'rgba(226, 232, 240, 0.22)');
    ctx.fillStyle = rotorDisc;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.rotate(state.elapsed * 34);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.58)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 1.18, 0);
    ctx.lineTo(r * 1.18, 0);
    ctx.moveTo(0, -r * 1.18);
    ctx.lineTo(0, r * 1.18);
    ctx.stroke();
    ctx.restore();

    // AN/APG-78 Longbow mast-mounted radar dome + tail rotor blur
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(0, 0, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
    ctx.fillRect(-r * 1.14, -5.2, 1.8, 10.4);
  } else if (u.type === 'strike_fighter') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, -r * 0.96);
    ctx.lineTo(-r * 2.4, -r * 0.96);
    ctx.moveTo(-r * 0.6, r * 0.96);
    ctx.lineTo(-r * 2.4, r * 0.96);
    ctx.stroke();

    // Underwing ordnance pylons
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-r * 0.24, -r * 0.64, 7, 2);
    ctx.fillRect(-r * 0.24, r * 0.64 - 2, 7, 2);

    const jGrad = ctx.createLinearGradient(r * 1.25, 0, -r * 0.9, 0);
    jGrad.addColorStop(0, '#64748b');
    jGrad.addColorStop(0.55, '#475569');
    jGrad.addColorStop(1, '#334155');
    ctx.fillStyle = jGrad;
    ctx.beginPath();
    ctx.moveTo(r * 1.28, 0);
    ctx.lineTo(r * 0.45, -r * 0.24);
    ctx.lineTo(-r * 0.48, -r * 0.96);
    ctx.lineTo(-r * 0.72, -r * 0.96);
    ctx.lineTo(-r * 0.62, -r * 0.34);
    ctx.lineTo(-r * 0.94, -r * 0.58);
    ctx.lineTo(-r * 0.94, -r * 0.16);
    ctx.lineTo(-r * 0.68, 0);
    ctx.lineTo(-r * 0.94, r * 0.16);
    ctx.lineTo(-r * 0.94, r * 0.58);
    ctx.lineTo(-r * 0.62, r * 0.34);
    ctx.lineTo(-r * 0.72, r * 0.96);
    ctx.lineTo(-r * 0.48, r * 0.96);
    ctx.lineTo(r * 0.45, r * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // DSI engine intakes + metallic leading-edge highlights + stealth chine lines
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(r * 0.14, -r * 0.27, 4.5, 2.2);
    ctx.fillRect(r * 0.14, r * 0.27 - 2.2, 4.5, 2.2);

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.36)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(r * 0.45, -r * 0.24);
    ctx.lineTo(-r * 0.48, -r * 0.96);
    ctx.moveTo(r * 0.45, r * 0.24);
    ctx.lineTo(-r * 0.48, r * 0.96);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(r * 0.95, 0);
    ctx.lineTo(-r * 0.45, -r * 0.32);
    ctx.moveTo(r * 0.95, 0);
    ctx.lineTo(-r * 0.45, r * 0.32);
    ctx.stroke();

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.52, -r * 0.22);
    ctx.lineTo(-r * 0.9, -r * 0.42);
    ctx.moveTo(-r * 0.52, r * 0.22);
    ctx.lineTo(-r * 0.9, r * 0.42);
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.ellipse(r * 0.42, 0, 5.8, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.beginPath();
    ctx.ellipse(r * 0.48, -0.6, 2.6, 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fc.primary;
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.42, 2.0, 0, Math.PI * 2);
    ctx.arc(-r * 0.22, r * 0.42, 2.0, 0, Math.PI * 2);
    ctx.fill();

    // Twin wingtip navigation strobes (port red / starboard green)
    if (Math.sin(state.elapsed * 9) > 0.15) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(-r * 0.6, -r * 0.95, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(-r * 0.6, r * 0.95, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const flicker = 0.85 + Math.sin(state.elapsed * 45) * 0.22;
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.ellipse(-r * 0.8, -2.6, 5.4 * flicker, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(-r * 0.8, 2.6, 5.4 * flicker, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-r * 0.72, -2.6, 1.7, 0, Math.PI * 2);
    ctx.arc(-r * 0.72, 2.6, 1.7, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Reaper UAV with tapered wing + EO/IR sensor ball + SATCOM radome + rear pusher prop blur
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(2.4, -r * 1.12);
    ctx.lineTo(3.2, 0);
    ctx.lineTo(2.4, r * 1.12);
    ctx.lineTo(-1.2, r * 1.12);
    ctx.lineTo(-1.8, 0);
    ctx.lineTo(-1.2, -r * 1.12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.ellipse(r * 0.1, 0, r * 0.76, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(r * 0.45, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, 0);
    ctx.lineTo(-r * 0.78, -5.5);
    ctx.moveTo(-r * 0.56, 0);
    ctx.lineTo(-r * 0.78, 5.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.fillRect(-r * 0.76, -4.5, 1.5, 9);
    ctx.fillStyle = fc.primary;
    ctx.fillRect(0, -1.5, 3, 3);
  }

  ctx.restore();
}
