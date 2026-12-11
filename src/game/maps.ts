import { GameMapDef, TerrainKind, TerrainPoint, TerrainZone } from './types.ts';

function makePathZone(
  id: string,
  kind: TerrainKind,
  points: TerrainPoint[],
  width: number,
  label?: string
): TerrainZone {
  const half = width * 0.5 + 24;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x - half < minX) minX = p.x - half;
    if (p.y - half < minY) minY = p.y - half;
    if (p.x + half > maxX) maxX = p.x + half;
    if (p.y + half > maxY) maxY = p.y + half;
  }
  return {
    id,
    kind,
    x: Math.floor(minX),
    y: Math.floor(minY),
    w: Math.ceil(maxX - minX),
    h: Math.ceil(maxY - minY),
    points,
    width,
    label,
  };
}

function makePolyZone(
  id: string,
  kind: TerrainKind,
  polygon: TerrainPoint[],
  label?: string
): TerrainZone {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    id,
    kind,
    x: Math.floor(minX),
    y: Math.floor(minY),
    w: Math.ceil(maxX - minX),
    h: Math.ceil(maxY - minY),
    polygon,
    label,
  };
}

export const GAME_MAPS: GameMapDef[] = [
  {
    id: 'desert_basin',
    name: 'Al-Kharj & Wadi Hanifah',
    region: 'Saudi Arabia · 10.4km Basin',
    description:
      'Colossal 10.4km Arabian desert valley inspired by Al-Kharj and Wadi Hanifah, featuring Highway 10 corridors, oasis farms, Tuwaiq cliffs, and 26 oilfields.',
    width: 10400,
    height: 6400,
    biome: 'desert',
    spawns: {
      coalition: { x: 640, y: 3120 },
      opfor: { x: 9760, y: 3180 },
    },
    oilNodes: [
      { id: 'oil_1', x: 520, y: 2040, richness: 1.0 },
      { id: 'oil_2', x: 760, y: 4240, richness: 1.0 },
      { id: 'oil_3', x: 1620, y: 1120, richness: 1.1 },
      { id: 'oil_4', x: 1740, y: 5280, richness: 1.1 },
      { id: 'oil_5', x: 2480, y: 2340, richness: 1.25 },
      { id: 'oil_6', x: 2560, y: 4080, richness: 1.25 },
      { id: 'oil_7', x: 3560, y: 920, richness: 1.35 },
      { id: 'oil_8', x: 3620, y: 5480, richness: 1.35 },
      { id: 'oil_9', x: 4340, y: 2920, richness: 1.5 },
      { id: 'oil_10', x: 5200, y: 1780, richness: 1.65 },
      { id: 'oil_11', x: 5200, y: 4620, richness: 1.65 },
      { id: 'oil_12', x: 6080, y: 3240, richness: 1.5 },
      { id: 'oil_13', x: 6780, y: 940, richness: 1.35 },
      { id: 'oil_14', x: 6820, y: 5460, richness: 1.35 },
      { id: 'oil_15', x: 7840, y: 2320, richness: 1.25 },
      { id: 'oil_16', x: 8460, y: 4040, richness: 1.25 },
      { id: 'oil_17', x: 8660, y: 1140, richness: 1.1 },
      { id: 'oil_18', x: 8740, y: 5260, richness: 1.1 },
      { id: 'oil_19', x: 9640, y: 4260, richness: 1.0 },
      { id: 'oil_20', x: 9880, y: 2040, richness: 1.0 },
      { id: 'oil_21', x: 5220, y: 740, richness: 1.45 },
      { id: 'oil_22', x: 4980, y: 5480, richness: 1.45 },
      { id: 'oil_23', x: 2660, y: 2720, richness: 1.3 },
      { id: 'oil_24', x: 7680, y: 3260, richness: 1.3 },
      { id: 'oil_25', x: 4540, y: 2240, richness: 1.4 },
      { id: 'oil_26', x: 5880, y: 4180, richness: 1.4 },
    ],
    terrain: [
      // Curving real-world Saudi Highway 10 & Highway 105 corridors
      makePathZone(
        'rd_1',
        'road',
        [
          { x: 0, y: 3120 },
          { x: 1850, y: 2980 },
          { x: 3650, y: 3240 },
          { x: 5220, y: 3180 },
          { x: 6950, y: 2960 },
          { x: 8650, y: 3240 },
          { x: 10400, y: 3180 },
        ],
        48,
        'Highway 10 (Riyadh-Kharj)'
      ),
      makePathZone(
        'rd_2',
        'road',
        [
          { x: 4920, y: 360 },
          { x: 5120, y: 1640 },
          { x: 5220, y: 3180 },
          { x: 5380, y: 4740 },
          { x: 5580, y: 6040 },
        ],
        44,
        'Highway 105 Wadi Spur'
      ),
      makePathZone(
        'rd_3',
        'road',
        [
          { x: 1550, y: 2980 },
          { x: 2280, y: 1360 },
          { x: 4250, y: 1320 },
          { x: 6150, y: 1420 },
          { x: 7850, y: 1620 },
          { x: 8950, y: 3220 },
        ],
        34,
        'North Refinery Bypass'
      ),
      makePathZone(
        'rd_4',
        'road',
        [
          { x: 1620, y: 3000 },
          { x: 2560, y: 4780 },
          { x: 4380, y: 5040 },
          { x: 6320, y: 4920 },
          { x: 8280, y: 4980 },
          { x: 8920, y: 3220 },
        ],
        34,
        'South Oasis Loop'
      ),
      // Irregular real-world city & industrial refinery footprints
      makePolyZone(
        'urb_1',
        'urban',
        [
          { x: 2940, y: 2580 },
          { x: 3680, y: 2460 },
          { x: 3980, y: 2920 },
          { x: 3860, y: 3680 },
          { x: 3220, y: 3780 },
          { x: 2820, y: 3320 },
        ],
        'Al-Kharj West City'
      ),
      makePolyZone(
        'urb_2',
        'urban',
        [
          { x: 6420, y: 2620 },
          { x: 7180, y: 2520 },
          { x: 7480, y: 3080 },
          { x: 7340, y: 3740 },
          { x: 6620, y: 3820 },
          { x: 6280, y: 3260 },
        ],
        'Sulayyil Refinery Hub'
      ),
      makePolyZone(
        'urb_3',
        'urban',
        [
          { x: 4740, y: 1080 },
          { x: 5480, y: 1020 },
          { x: 5640, y: 1540 },
          { x: 4960, y: 1660 },
          { x: 4640, y: 1380 },
        ],
        'North Terminal Depot'
      ),
      makePolyZone(
        'urb_4',
        'urban',
        [
          { x: 4840, y: 4720 },
          { x: 5620, y: 4680 },
          { x: 5760, y: 5240 },
          { x: 5040, y: 5340 },
          { x: 4720, y: 5020 },
        ],
        'Al-Yamama Logistics'
      ),
      // Natural Tuwaiq limestone escarpments flanking Highway 105 Wadi Pass
      makePolyZone(
        'rdg_1',
        'ridge',
        [
          { x: 3180, y: 260 },
          { x: 4680, y: 200 },
          { x: 4720, y: 740 },
          { x: 3420, y: 820 },
        ],
        'West Tuwaiq Escarpment'
      ),
      makePolyZone(
        'rdg_1b',
        'ridge',
        [
          { x: 5280, y: 220 },
          { x: 6960, y: 340 },
          { x: 6680, y: 780 },
          { x: 5340, y: 720 },
        ],
        'North Tuwaiq Escarpment'
      ),
      makePolyZone(
        'rdg_2',
        'ridge',
        [
          { x: 3320, y: 5620 },
          { x: 5180, y: 5560 },
          { x: 5220, y: 6160 },
          { x: 3560, y: 6160 },
        ],
        'South Tuwaiq Escarpment'
      ),
      makePolyZone(
        'rdg_2b',
        'ridge',
        [
          { x: 5840, y: 5580 },
          { x: 7240, y: 5680 },
          { x: 7020, y: 6180 },
          { x: 5920, y: 6140 },
        ]
      ),
      makePolyZone(
        'rdg_3',
        'ridge',
        [
          { x: 2340, y: 1780 },
          { x: 2980, y: 1880 },
          { x: 2840, y: 2360 },
          { x: 2220, y: 2220 },
        ]
      ),
      makePolyZone(
        'rdg_4',
        'ridge',
        [
          { x: 7580, y: 4060 },
          { x: 8180, y: 4140 },
          { x: 8060, y: 4620 },
          { x: 7480, y: 4480 },
        ]
      ),
      // Date palm & agricultural oases
      makePolyZone(
        'for_1',
        'forest',
        [
          { x: 1920, y: 3860 },
          { x: 2640, y: 3920 },
          { x: 2740, y: 4480 },
          { x: 2180, y: 4680 },
          { x: 1780, y: 4260 },
        ],
        'Al-Dilam Date Oasis'
      ),
      makePolyZone(
        'for_2',
        'forest',
        [
          { x: 7580, y: 1740 },
          { x: 8320, y: 1820 },
          { x: 8440, y: 2380 },
          { x: 7860, y: 2540 },
          { x: 7460, y: 2140 },
        ],
        'East Wadi Oasis'
      ),
    ],
  },
  {
    id: 'iron_corridor',
    name: 'Dnipro River Bend',
    region: 'Ukraine · 11.2km River Theater',
    description:
      'Expansive 11.2km real-world river bend modeled on the Dnipro and Samara confluence, with meandering channels, three highway bridges, pine reserves, and riverbank cities.',
    width: 11200,
    height: 6800,
    biome: 'temperate',
    spawns: {
      coalition: { x: 660, y: 3340 },
      opfor: { x: 10540, y: 3420 },
    },
    oilNodes: [
      { id: 'oil_1', x: 560, y: 2140, richness: 1.0 },
      { id: 'oil_2', x: 780, y: 4580, richness: 1.0 },
      { id: 'oil_3', x: 1840, y: 980, richness: 1.15 },
      { id: 'oil_4', x: 1880, y: 5840, richness: 1.15 },
      { id: 'oil_5', x: 2880, y: 2280, richness: 1.25 },
      { id: 'oil_6', x: 2940, y: 4540, richness: 1.25 },
      { id: 'oil_7', x: 4080, y: 880, richness: 1.4 },
      { id: 'oil_8', x: 4120, y: 5920, richness: 1.4 },
      { id: 'oil_9', x: 4680, y: 2480, richness: 1.55 },
      { id: 'oil_10', x: 6460, y: 2520, richness: 1.55 },
      { id: 'oil_11', x: 6960, y: 860, richness: 1.4 },
      { id: 'oil_12', x: 7040, y: 5940, richness: 1.4 },
      { id: 'oil_13', x: 8220, y: 2320, richness: 1.25 },
      { id: 'oil_14', x: 8280, y: 4480, richness: 1.25 },
      { id: 'oil_15', x: 9320, y: 980, richness: 1.15 },
      { id: 'oil_16', x: 9360, y: 5820, richness: 1.15 },
      { id: 'oil_17', x: 10380, y: 4560, richness: 1.0 },
      { id: 'oil_18', x: 10620, y: 2160, richness: 1.0 },
      { id: 'oil_19', x: 4560, y: 1920, richness: 1.45 },
      { id: 'oil_20', x: 4580, y: 4840, richness: 1.45 },
      { id: 'oil_21', x: 6580, y: 1940, richness: 1.45 },
      { id: 'oil_22', x: 6620, y: 4820, richness: 1.45 },
      { id: 'oil_23', x: 3320, y: 3120, richness: 1.3 },
      { id: 'oil_24', x: 7540, y: 3120, richness: 1.3 },
      { id: 'oil_25', x: 5140, y: 480, richness: 1.5 },
      { id: 'oil_26', x: 5140, y: 6320, richness: 1.5 },
    ],
    terrain: [
      // Winding real-world S-curved Dnipro River + Samara Tributary
      makePathZone(
        'wat_1',
        'water',
        [
          { x: 5420, y: -60 },
          { x: 5840, y: 1180 },
          { x: 5620, y: 2420 },
          { x: 5260, y: 3380 },
          { x: 5680, y: 4540 },
          { x: 5940, y: 5660 },
          { x: 5520, y: 6860 },
        ],
        480,
        'Dnipro River'
      ),
      makePathZone(
        'wat_2',
        'water',
        [
          { x: 5720, y: 1840 },
          { x: 7020, y: 1620 },
          { x: 8420, y: 1220 },
          { x: 9640, y: 480 },
          { x: 10640, y: -80 },
        ],
        210,
        'Samara Tributary'
      ),
      // Real curving regional highways M04, H08, P85
      makePathZone(
        'rd_1',
        'road',
        [
          { x: 0, y: 1380 },
          { x: 2420, y: 1120 },
          { x: 4680, y: 1240 },
          { x: 5840, y: 1200 },
          { x: 7420, y: 1220 },
          { x: 8640, y: 1140 },
          { x: 9420, y: 1220 },
          { x: 11200, y: 1320 },
        ],
        46,
        'Highway M04 North'
      ),
      makePathZone(
        'rd_2',
        'road',
        [
          { x: 0, y: 3340 },
          { x: 2240, y: 3480 },
          { x: 4160, y: 3260 },
          { x: 5320, y: 3320 },
          { x: 6880, y: 3460 },
          { x: 8960, y: 3340 },
          { x: 11200, y: 3420 },
        ],
        48,
        'H08 Central Expressway'
      ),
      makePathZone(
        'rd_3',
        'road',
        [
          { x: 0, y: 5420 },
          { x: 2680, y: 5640 },
          { x: 4840, y: 5460 },
          { x: 5940, y: 5520 },
          { x: 7860, y: 5680 },
          { x: 9680, y: 5380 },
          { x: 11200, y: 5480 },
        ],
        46,
        'P85 Southern Corridor'
      ),
      makePathZone(
        'rd_4',
        'road',
        [
          { x: 9120, y: 1190 },
          { x: 8260, y: 2460 },
          { x: 7920, y: 3440 },
          { x: 8020, y: 4580 },
          { x: 7860, y: 5680 },
        ],
        34,
        'East Bank Ring Road'
      ),
      // Concrete highway bridges across the meandering Dnipro & Samara
      makePathZone(
        'br_1',
        'bridge',
        [
          { x: 5360, y: 1210 },
          { x: 6320, y: 1210 },
        ],
        60,
        'Amur North Bridge'
      ),
      makePathZone(
        'br_2',
        'bridge',
        [
          { x: 4860, y: 3310 },
          { x: 5820, y: 3340 },
        ],
        62,
        'Kaidak Central Bridge'
      ),
      makePathZone(
        'br_3',
        'bridge',
        [
          { x: 5440, y: 5510 },
          { x: 6420, y: 5540 },
        ],
        60,
        'Southern Hydro Bridge'
      ),
      makePathZone(
        'br_4',
        'bridge',
        [
          { x: 8140, y: 1170 },
          { x: 9060, y: 1160 },
        ],
        58,
        'Samara Crossing'
      ),
      // Real irregular urban footprints hugging river bends
      makePolyZone(
        'urb_1',
        'urban',
        [
          { x: 3740, y: 2740 },
          { x: 4680, y: 2660 },
          { x: 4880, y: 3320 },
          { x: 4720, y: 4040 },
          { x: 3920, y: 4120 },
          { x: 3580, y: 3440 },
        ],
        'Dnipro West Metro'
      ),
      makePolyZone(
        'urb_2',
        'urban',
        [
          { x: 6260, y: 2720 },
          { x: 7220, y: 2820 },
          { x: 7440, y: 3560 },
          { x: 7060, y: 4160 },
          { x: 6180, y: 4020 },
          { x: 5980, y: 3360 },
        ],
        'Left-Bank Industrial'
      ),
      makePolyZone(
        'urb_3',
        'urban',
        [
          { x: 8240, y: 1420 },
          { x: 9020, y: 1360 },
          { x: 9160, y: 2040 },
          { x: 8340, y: 2120 },
        ],
        'Novomoskovsk Town'
      ),
      makePolyZone(
        'urb_4',
        'urban',
        [
          { x: 2140, y: 4920 },
          { x: 2980, y: 4860 },
          { x: 3120, y: 5520 },
          { x: 2240, y: 5620 },
        ],
        'Sura Rural District'
      ),
      // Natural irregular national pine reserves & steppe ridges
      makePolyZone(
        'for_1',
        'forest',
        [
          { x: 2240, y: 1640 },
          { x: 3340, y: 1580 },
          { x: 3560, y: 2440 },
          { x: 2680, y: 2680 },
          { x: 2080, y: 2240 },
        ],
        'Dnipro-Orel Pine Reserve'
      ),
      makePolyZone(
        'for_2',
        'forest',
        [
          { x: 2180, y: 3920 },
          { x: 3260, y: 3860 },
          { x: 3420, y: 4680 },
          { x: 2380, y: 4780 },
        ]
      ),
      makePolyZone(
        'for_3',
        'forest',
        [
          { x: 7740, y: 2040 },
          { x: 8820, y: 1960 },
          { x: 8960, y: 2820 },
          { x: 7920, y: 2920 },
        ],
        'Samara Woods'
      ),
      makePolyZone(
        'for_4',
        'forest',
        [
          { x: 7860, y: 4160 },
          { x: 8960, y: 4220 },
          { x: 9080, y: 5060 },
          { x: 8040, y: 5140 },
          { x: 7720, y: 4680 },
        ],
        'East Steppe Forest'
      ),
      makePolyZone(
        'rdg_1',
        'ridge',
        [
          { x: 2920, y: 340 },
          { x: 4240, y: 260 },
          { x: 4460, y: 780 },
          { x: 3180, y: 880 },
        ],
        'North Steppe Heights'
      ),
      makePolyZone(
        'rdg_2',
        'ridge',
        [
          { x: 6780, y: 5980 },
          { x: 8180, y: 5860 },
          { x: 8340, y: 6420 },
          { x: 6960, y: 6520 },
        ],
        'South Quarry Ridge'
      ),
    ],
  },
  {
    id: 'black_sea_littoral',
    name: 'Sevastopol & Cape Fiolent',
    region: 'Black Sea Peninsula · 10.8km',
    description:
      'Authentic 10.8km Crimean littoral peninsula with Sevastopol Harbor inlet, Balaklava Cove, Sapun limestone heights, and the curved H19 coastal highway.',
    width: 10800,
    height: 6600,
    biome: 'coastal',
    spawns: {
      coalition: { x: 680, y: 1840 },
      opfor: { x: 10120, y: 1920 },
    },
    oilNodes: [
      { id: 'oil_1', x: 560, y: 840, richness: 1.0 },
      { id: 'oil_2', x: 1080, y: 3260, richness: 1.1 },
      { id: 'oil_3', x: 2240, y: 920, richness: 1.2 },
      { id: 'oil_4', x: 2420, y: 3940, richness: 1.25 },
      { id: 'oil_5', x: 3680, y: 1580, richness: 1.35 },
      { id: 'oil_6', x: 5400, y: 1780, richness: 1.65 },
      { id: 'oil_7', x: 5420, y: 3640, richness: 1.55 },
      { id: 'oil_8', x: 7180, y: 1680, richness: 1.35 },
      { id: 'oil_9', x: 8420, y: 3920, richness: 1.25 },
      { id: 'oil_10', x: 8560, y: 920, richness: 1.2 },
      { id: 'oil_11', x: 9720, y: 3260, richness: 1.1 },
      { id: 'oil_12', x: 10240, y: 840, richness: 1.0 },
      { id: 'oil_13', x: 4040, y: 3420, richness: 1.3 },
      { id: 'oil_14', x: 6760, y: 3420, richness: 1.3 },
      { id: 'oil_15', x: 5400, y: 740, richness: 1.4 },
      { id: 'oil_16', x: 1640, y: 4280, richness: 1.15 },
      { id: 'oil_17', x: 9160, y: 4280, richness: 1.15 },
      { id: 'oil_18', x: 3060, y: 2420, richness: 1.25 },
      { id: 'oil_19', x: 7740, y: 2420, richness: 1.25 },
      { id: 'oil_20', x: 5400, y: 1640, richness: 1.5 },
      { id: 'oil_21', x: 4080, y: 2260, richness: 1.35 },
      { id: 'oil_22', x: 6720, y: 2260, richness: 1.35 },
      { id: 'oil_23', x: 6320, y: 4120, richness: 1.45 },
      { id: 'oil_24', x: 4380, y: 4120, richness: 1.45 },
    ],
    terrain: [
      // Organic Black Sea coastline with Sevastopol Harbor bay, Cape Fiolent headland & Balaklava cove
      makePolyZone(
        'wat_1',
        'water',
        [
          { x: -120, y: 5020 },
          { x: 1180, y: 4860 },
          { x: 2240, y: 4620 },
          { x: 2980, y: 4920 },
          { x: 3820, y: 5140 },
          { x: 4720, y: 4740 },
          { x: 4880, y: 3880 },
          { x: 5540, y: 3780 },
          { x: 5860, y: 4780 },
          { x: 7160, y: 5040 },
          { x: 7680, y: 4460 },
          { x: 8240, y: 4560 },
          { x: 8480, y: 5060 },
          { x: 9640, y: 4920 },
          { x: 10920, y: 5080 },
          { x: 10920, y: 6720 },
          { x: -120, y: 6720 },
        ],
        'Black Sea · Sevastopol Bay'
      ),
      // Curving coastal highways H19 & harbor trunk roads
      makePathZone(
        'rd_1',
        'road',
        [
          { x: 0, y: 1820 },
          { x: 2150, y: 1720 },
          { x: 3980, y: 1460 },
          { x: 5400, y: 1320 },
          { x: 6950, y: 1520 },
          { x: 8740, y: 1780 },
          { x: 10800, y: 1900 },
        ],
        46,
        'H19 North Ridge Highway'
      ),
      makePathZone(
        'rd_2',
        'road',
        [
          { x: 1860, y: 1740 },
          { x: 1780, y: 3180 },
          { x: 2180, y: 4160 },
          { x: 3640, y: 4380 },
          { x: 5360, y: 4320 },
          { x: 7040, y: 4360 },
          { x: 8680, y: 4080 },
          { x: 9120, y: 3060 },
          { x: 8820, y: 1780 },
        ],
        44,
        'Sevastopol Harbor Road'
      ),
      makePathZone(
        'rd_3',
        'road',
        [
          { x: 3640, y: 4380 },
          { x: 3820, y: 2960 },
          { x: 3980, y: 1460 },
        ],
        34
      ),
      makePathZone(
        'rd_4',
        'road',
        [
          { x: 7040, y: 4360 },
          { x: 6920, y: 2940 },
          { x: 6950, y: 1520 },
        ],
        34
      ),
      makePathZone(
        'br_1',
        'bridge',
        [
          { x: 4680, y: 4320 },
          { x: 6040, y: 4340 },
        ],
        58,
        'Sevastopol Harbor Causeway'
      ),
      makePolyZone(
        'rdg_1',
        'ridge',
        [
          { x: 4380, y: 2040 },
          { x: 6260, y: 1960 },
          { x: 6680, y: 2740 },
          { x: 5980, y: 3340 },
          { x: 4520, y: 3220 },
          { x: 4160, y: 2560 },
        ],
        'Sapun Ridge Citadel'
      ),
      makePolyZone(
        'urb_1',
        'urban',
        [
          { x: 2620, y: 3240 },
          { x: 3620, y: 3180 },
          { x: 3780, y: 4140 },
          { x: 2540, y: 4220 },
        ],
        'Sevastopol West Port'
      ),
      makePolyZone(
        'urb_2',
        'urban',
        [
          { x: 7180, y: 3220 },
          { x: 8240, y: 3160 },
          { x: 8380, y: 4140 },
          { x: 7140, y: 4220 },
        ],
        'Inkerman Naval Yards'
      ),
      makePolyZone(
        'urb_3',
        'urban',
        [
          { x: 5040, y: 820 },
          { x: 5960, y: 780 },
          { x: 6080, y: 1380 },
          { x: 4920, y: 1440 },
        ],
        'Kacha Airbase Sector'
      ),
      makePolyZone(
        'for_1',
        'forest',
        [
          { x: 2480, y: 440 },
          { x: 3680, y: 380 },
          { x: 3820, y: 1240 },
          { x: 2620, y: 1320 },
        ],
        'Belbek Pine Groves'
      ),
      makePolyZone(
        'for_2',
        'forest',
        [
          { x: 7140, y: 420 },
          { x: 8360, y: 380 },
          { x: 8480, y: 1260 },
          { x: 7240, y: 1320 },
        ],
        'Bakhchysarai Woods'
      ),
      makePolyZone(
        'for_3',
        'forest',
        [
          { x: 940, y: 2380 },
          { x: 1620, y: 2320 },
          { x: 1680, y: 3560 },
          { x: 920, y: 3620 },
        ]
      ),
      makePolyZone(
        'for_4',
        'forest',
        [
          { x: 9180, y: 2380 },
          { x: 9880, y: 2340 },
          { x: 9940, y: 3580 },
          { x: 9160, y: 3640 },
        ],
        'Baider Valley Forest'
      ),
    ],
  },
  {
    id: 'alpine_pass',
    name: 'Karawanks Alpine Valley',
    region: 'Austria–Slovenia Alps · 11.0km',
    description:
      'High-altitude 11.0km Alpine valley based on the Karawanks Pass, featuring glacial lakes, the winding Sava River, E61 switchbacks, and granite peaks.',
    width: 11000,
    height: 6800,
    biome: 'alpine',
    spawns: {
      coalition: { x: 680, y: 5460 },
      opfor: { x: 10320, y: 1340 },
    },
    oilNodes: [
      { id: 'oil_1', x: 560, y: 4240, richness: 1.0 },
      { id: 'oil_2', x: 1860, y: 5940, richness: 1.1 },
      { id: 'oil_3', x: 2420, y: 2480, richness: 1.2 },
      { id: 'oil_4', x: 3480, y: 4740, richness: 1.3 },
      { id: 'oil_5', x: 4580, y: 2780, richness: 1.5 },
      { id: 'oil_6', x: 6420, y: 4020, richness: 1.5 },
      { id: 'oil_7', x: 7520, y: 2060, richness: 1.3 },
      { id: 'oil_8', x: 8580, y: 4320, richness: 1.2 },
      { id: 'oil_9', x: 9140, y: 860, richness: 1.1 },
      { id: 'oil_10', x: 10440, y: 2560, richness: 1.0 },
      { id: 'oil_11', x: 4080, y: 1120, richness: 1.25 },
      { id: 'oil_12', x: 6920, y: 5680, richness: 1.25 },
      { id: 'oil_13', x: 5500, y: 1080, richness: 1.4 },
      { id: 'oil_14', x: 5500, y: 5720, richness: 1.4 },
      { id: 'oil_15', x: 1580, y: 3460, richness: 1.15 },
      { id: 'oil_16', x: 9420, y: 3340, richness: 1.15 },
      { id: 'oil_17', x: 3120, y: 3420, richness: 1.3 },
      { id: 'oil_18', x: 7460, y: 3380, richness: 1.3 },
      { id: 'oil_19', x: 5500, y: 2260, richness: 1.55 },
      { id: 'oil_20', x: 5500, y: 4540, richness: 1.55 },
      { id: 'oil_21', x: 3960, y: 5720, richness: 1.3 },
      { id: 'oil_22', x: 7040, y: 1080, richness: 1.3 },
      { id: 'oil_23', x: 4820, y: 4080, richness: 1.45 },
      { id: 'oil_24', x: 5980, y: 2560, richness: 1.45 },
    ],
    terrain: [
      // Irregular Glacial Lakes (Lake Faak NW & Lake Bled SE)
      makePolyZone(
        'wat_1',
        'water',
        [
          { x: 1320, y: 680 },
          { x: 2340, y: 520 },
          { x: 2880, y: 1040 },
          { x: 2660, y: 1940 },
          { x: 1840, y: 2120 },
          { x: 1240, y: 1560 },
        ],
        'Lake Faak Glacial Basin'
      ),
      makePolyZone(
        'wat_2',
        'water',
        [
          { x: 8220, y: 4720 },
          { x: 9180, y: 4580 },
          { x: 9740, y: 5160 },
          { x: 9520, y: 6040 },
          { x: 8620, y: 6180 },
          { x: 8140, y: 5580 },
        ],
        'Lake Bled Alpine Basin'
      ),
      // Winding Sava River cutting through the lower valley
      makePathZone(
        'wat_3',
        'water',
        [
          { x: 2560, y: 6860 },
          { x: 3180, y: 5480 },
          { x: 4460, y: 4620 },
          { x: 5640, y: 3420 },
          { x: 6640, y: 2180 },
          { x: 7860, y: 1240 },
          { x: 8520, y: -60 },
        ],
        240,
        'Sava Alpine River'
      ),
      // Winding E61 Mountain Autobahn Switchback
      makePathZone(
        'rd_1',
        'road',
        [
          { x: 360, y: 5440 },
          { x: 2180, y: 5280 },
          { x: 3920, y: 5360 },
          { x: 5040, y: 4520 },
          { x: 5520, y: 3420 },
          { x: 5980, y: 2240 },
          { x: 7160, y: 1420 },
          { x: 8840, y: 1280 },
          { x: 10640, y: 1340 },
        ],
        46,
        'E61 Karawanks Autobahn'
      ),
      makePathZone(
        'rd_2',
        'road',
        [
          { x: 2620, y: 5300 },
          { x: 2980, y: 3440 },
          { x: 3220, y: 1380 },
          { x: 7160, y: 1360 },
        ],
        34,
        'Villach West Valley Rd'
      ),
      makePathZone(
        'rd_3',
        'road',
        [
          { x: 3920, y: 5360 },
          { x: 7740, y: 5280 },
          { x: 7860, y: 3340 },
          { x: 8260, y: 1320 },
        ],
        34,
        'Jesenice East Valley Rd'
      ),
      makePathZone(
        'br_1',
        'bridge',
        [
          { x: 5180, y: 4200 },
          { x: 5840, y: 2620 },
        ],
        62,
        'Karawanks River Bridge'
      ),
      makePathZone(
        'br_2',
        'bridge',
        [
          { x: 7180, y: 1420 },
          { x: 8240, y: 1300 },
        ],
        58,
        'Drava North Crossing'
      ),
      makePathZone(
        'br_3',
        'bridge',
        [
          { x: 2780, y: 5300 },
          { x: 3820, y: 5360 },
        ],
        58,
        'Kranjska South Crossing'
      ),
      // Massive granite Alpine peaks
      makePolyZone(
        'rdg_1',
        'ridge',
        [
          { x: 3420, y: 1840 },
          { x: 4680, y: 1640 },
          { x: 5080, y: 2240 },
          { x: 4460, y: 2740 },
          { x: 3360, y: 2480 },
        ],
        'Stol Granite Massif'
      ),
      makePolyZone(
        'rdg_2',
        'ridge',
        [
          { x: 6040, y: 4080 },
          { x: 7380, y: 4160 },
          { x: 7640, y: 4960 },
          { x: 6420, y: 5180 },
          { x: 5840, y: 4680 },
        ],
        'Košuta Ridge Overwatch'
      ),
      makePolyZone(
        'urb_1',
        'urban',
        [
          { x: 4840, y: 2880 },
          { x: 6140, y: 2840 },
          { x: 6260, y: 3860 },
          { x: 4780, y: 3920 },
        ],
        'Jesenice Pass Customs'
      ),
      makePolyZone(
        'urb_2',
        'urban',
        [
          { x: 1820, y: 4640 },
          { x: 2640, y: 4580 },
          { x: 2760, y: 5260 },
          { x: 1760, y: 5320 },
        ],
        'Kranjska Gora'
      ),
      makePolyZone(
        'urb_3',
        'urban',
        [
          { x: 8240, y: 1540 },
          { x: 9120, y: 1480 },
          { x: 9240, y: 2180 },
          { x: 8180, y: 2240 },
        ],
        'Villach South Depot'
      ),
      makePolyZone(
        'for_1',
        'forest',
        [
          { x: 1640, y: 2780 },
          { x: 3060, y: 2640 },
          { x: 3240, y: 4040 },
          { x: 1780, y: 4160 },
        ],
        'West Alpine Spruce'
      ),
      makePolyZone(
        'for_2',
        'forest',
        [
          { x: 7780, y: 2680 },
          { x: 9240, y: 2580 },
          { x: 9420, y: 3960 },
          { x: 7940, y: 4080 },
        ],
        'East Alpine Spruce'
      ),
    ],
  },
  {
    id: 'fulda_gap',
    name: 'Fulda-Hesse Autobahn Gap',
    region: 'Germany · 12.4km Grand Theater',
    description:
      'Colossal 12.4km real-life European corridor modeled on Fulda and Hesse-Thuringia, with Autobahn A7/A4/A66 arteries, meandering Fulda & Werra rivers, and 30 oilfields.',
    width: 12400,
    height: 7400,
    biome: 'temperate',
    spawns: {
      coalition: { x: 720, y: 3720 },
      opfor: { x: 11680, y: 3680 },
    },
    oilNodes: [
      { id: 'oil_1', x: 580, y: 2340, richness: 1.0 },
      { id: 'oil_2', x: 840, y: 5060, richness: 1.0 },
      { id: 'oil_3', x: 2120, y: 1080, richness: 1.15 },
      { id: 'oil_4', x: 2160, y: 6320, richness: 1.15 },
      { id: 'oil_5', x: 3260, y: 2620, richness: 1.25 },
      { id: 'oil_6', x: 3320, y: 4780, richness: 1.25 },
      { id: 'oil_7', x: 4060, y: 1040, richness: 1.35 },
      { id: 'oil_8', x: 4580, y: 6460, richness: 1.35 },
      { id: 'oil_9', x: 5280, y: 3580, richness: 1.55 },
      { id: 'oil_10', x: 6680, y: 2140, richness: 1.65 },
      { id: 'oil_11', x: 5820, y: 5260, richness: 1.65 },
      { id: 'oil_12', x: 7420, y: 2840, richness: 1.55 },
      { id: 'oil_13', x: 7820, y: 940, richness: 1.35 },
      { id: 'oil_14', x: 8680, y: 6480, richness: 1.35 },
      { id: 'oil_15', x: 9120, y: 2620, richness: 1.25 },
      { id: 'oil_16', x: 9160, y: 4780, richness: 1.25 },
      { id: 'oil_17', x: 10240, y: 1080, richness: 1.15 },
      { id: 'oil_18', x: 10280, y: 6320, richness: 1.15 },
      { id: 'oil_19', x: 11560, y: 5060, richness: 1.0 },
      { id: 'oil_20', x: 11820, y: 2340, richness: 1.0 },
      { id: 'oil_21', x: 6560, y: 760, richness: 1.5 },
      { id: 'oil_22', x: 5620, y: 6640, richness: 1.5 },
      { id: 'oil_23', x: 3860, y: 3420, richness: 1.35 },
      { id: 'oil_24', x: 8540, y: 3420, richness: 1.35 },
      { id: 'oil_25', x: 2420, y: 3440, richness: 1.2 },
      { id: 'oil_26', x: 9980, y: 3380, richness: 1.2 },
      { id: 'oil_27', x: 5280, y: 1840, richness: 1.45 },
      { id: 'oil_28', x: 7120, y: 5540, richness: 1.45 },
      { id: 'oil_29', x: 4680, y: 4840, richness: 1.35 },
      { id: 'oil_30', x: 7720, y: 2560, richness: 1.35 },
    ],
    terrain: [
      // Meandering Fulda River + Werra Tributary
      makePathZone(
        'wat_1',
        'water',
        [
          { x: 5980, y: -80 },
          { x: 6420, y: 1420 },
          { x: 6160, y: 2680 },
          { x: 5760, y: 3720 },
          { x: 6180, y: 4860 },
          { x: 6520, y: 6120 },
          { x: 6040, y: 7480 },
        ],
        430,
        'Fulda River'
      ),
      makePathZone(
        'wat_2',
        'water',
        [
          { x: 6360, y: 1960 },
          { x: 7940, y: 1740 },
          { x: 9380, y: 1240 },
          { x: 10840, y: 380 },
          { x: 11720, y: -80 },
        ],
        220,
        'Werra River Loop'
      ),
      // Real German Autobahn A4 / B27 / A66 / A7 network
      makePathZone(
        'rd_1',
        'road',
        [
          { x: 0, y: 1620 },
          { x: 2640, y: 1380 },
          { x: 5120, y: 1540 },
          { x: 6420, y: 1480 },
          { x: 8420, y: 1680 },
          { x: 10460, y: 1460 },
          { x: 12400, y: 1620 },
        ],
        48,
        'Autobahn A4 Thuringia'
      ),
      makePathZone(
        'rd_2',
        'road',
        [
          { x: 0, y: 3720 },
          { x: 2480, y: 3860 },
          { x: 4620, y: 3620 },
          { x: 5840, y: 3680 },
          { x: 7580, y: 3820 },
          { x: 9840, y: 3620 },
          { x: 12400, y: 3680 },
        ],
        50,
        'B27 Fulda Armored Corridor'
      ),
      makePathZone(
        'rd_3',
        'road',
        [
          { x: 0, y: 5680 },
          { x: 2780, y: 5940 },
          { x: 5340, y: 5720 },
          { x: 6520, y: 5820 },
          { x: 8680, y: 5980 },
          { x: 10680, y: 5640 },
          { x: 12400, y: 5740 },
        ],
        48,
        'Autobahn A66 Kinzig'
      ),
      makePathZone(
        'rd_4',
        'road',
        [
          { x: 3920, y: 240 },
          { x: 4540, y: 1520 },
          { x: 4620, y: 3620 },
          { x: 4920, y: 5760 },
          { x: 5180, y: 7160 },
        ],
        38,
        'Autobahn A7 Kurhessen'
      ),
      // Autobahn & Highway Bridges
      makePathZone(
        'br_1',
        'bridge',
        [
          { x: 5940, y: 1480 },
          { x: 6920, y: 1490 },
        ],
        62,
        'A4 Fulda Bridge'
      ),
      makePathZone(
        'br_2',
        'bridge',
        [
          { x: 5320, y: 3660 },
          { x: 6280, y: 3710 },
        ],
        64,
        'Fulda Central Bridge'
      ),
      makePathZone(
        'br_3',
        'bridge',
        [
          { x: 6040, y: 5790 },
          { x: 7020, y: 5840 },
        ],
        62,
        'A66 South Bridge'
      ),
      makePathZone(
        'br_4',
        'bridge',
        [
          { x: 7740, y: 1620 },
          { x: 8960, y: 1640 },
        ],
        60,
        'Werra Crossing'
      ),
      // Towns & Industrial hubs
      makePolyZone(
        'urb_1',
        'urban',
        [
          { x: 4040, y: 3060 },
          { x: 5040, y: 2980 },
          { x: 5220, y: 3680 },
          { x: 5020, y: 4440 },
          { x: 4160, y: 4520 },
          { x: 3880, y: 3780 },
        ],
        'Fulda West City'
      ),
      makePolyZone(
        'urb_2',
        'urban',
        [
          { x: 7160, y: 3080 },
          { x: 8180, y: 3020 },
          { x: 8380, y: 3780 },
          { x: 8060, y: 4520 },
          { x: 7220, y: 4480 },
          { x: 6960, y: 3760 },
        ],
        'Eisenach Depot East'
      ),
      makePolyZone(
        'urb_3',
        'urban',
        [
          { x: 2380, y: 1080 },
          { x: 3260, y: 1020 },
          { x: 3380, y: 1740 },
          { x: 2440, y: 1820 },
        ],
        'Alsfeld Town'
      ),
      makePolyZone(
        'urb_4',
        'urban',
        [
          { x: 9020, y: 5340 },
          { x: 9940, y: 5280 },
          { x: 10080, y: 6040 },
          { x: 9120, y: 6120 },
        ],
        'Gotha Logistics'
      ),
      makePolyZone(
        'urb_5',
        'urban',
        [
          { x: 5240, y: 1120 },
          { x: 5920, y: 1080 },
          { x: 6020, y: 1640 },
          { x: 5180, y: 1680 },
        ],
        'Bad Hersfeld'
      ),
      // Hesse & Thuringian Forest Sectors + Basalt Ridges
      makePolyZone(
        'for_1',
        'forest',
        [
          { x: 2240, y: 4220 },
          { x: 3560, y: 4140 },
          { x: 3740, y: 5320 },
          { x: 2420, y: 5440 },
        ],
        'Vogelsberg Timber'
      ),
      makePolyZone(
        'for_2',
        'forest',
        [
          { x: 8660, y: 2040 },
          { x: 9980, y: 1960 },
          { x: 10180, y: 3140 },
          { x: 8820, y: 3260 },
        ],
        'Thuringian Woods'
      ),
      makePolyZone(
        'for_3',
        'forest',
        [
          { x: 4320, y: 2020 },
          { x: 5480, y: 1960 },
          { x: 5620, y: 2880 },
          { x: 4460, y: 2940 },
        ]
      ),
      makePolyZone(
        'for_4',
        'forest',
        [
          { x: 6820, y: 4520 },
          { x: 7980, y: 4460 },
          { x: 8140, y: 5380 },
          { x: 6960, y: 5460 },
        ]
      ),
      makePolyZone(
        'rdg_1',
        'ridge',
        [
          { x: 4160, y: 360 },
          { x: 5540, y: 280 },
          { x: 5720, y: 880 },
          { x: 4340, y: 960 },
        ],
        'Knüllgebirge Heights'
      ),
      makePolyZone(
        'rdg_2',
        'ridge',
        [
          { x: 6760, y: 6380 },
          { x: 8180, y: 6320 },
          { x: 8360, y: 6980 },
          { x: 6920, y: 7060 },
        ],
        'Rhön Basalt Heights'
      ),
    ],
  },
  {
    id: 'mandeb_strait',
    name: 'Bab-el-Mandeb & Perim Strait',
    region: 'Red Sea Strait · 11.6km',
    description:
      'Massive 11.6km maritime choke-point modeled on the Bab-el-Mandeb Strait and Perim Island, with coastal tank farms, causeway spans, canyon cliffs, and 26 oilfields.',
    width: 11600,
    height: 7000,
    biome: 'desert',
    spawns: {
      coalition: { x: 700, y: 3500 },
      opfor: { x: 10900, y: 3500 },
    },
    oilNodes: [
      { id: 'oil_1', x: 560, y: 2220, richness: 1.0 },
      { id: 'oil_2', x: 840, y: 4780, richness: 1.0 },
      { id: 'oil_3', x: 2040, y: 1080, richness: 1.15 },
      { id: 'oil_4', x: 2080, y: 5920, richness: 1.15 },
      { id: 'oil_5', x: 3220, y: 2420, richness: 1.3 },
      { id: 'oil_6', x: 3240, y: 4580, richness: 1.3 },
      { id: 'oil_7', x: 4280, y: 1220, richness: 1.4 },
      { id: 'oil_8', x: 4320, y: 5780, richness: 1.4 },
      { id: 'oil_9', x: 5800, y: 4140, richness: 1.85 },
      { id: 'oil_10', x: 7320, y: 1220, richness: 1.4 },
      { id: 'oil_11', x: 7280, y: 5780, richness: 1.4 },
      { id: 'oil_12', x: 8380, y: 2420, richness: 1.3 },
      { id: 'oil_13', x: 8360, y: 4580, richness: 1.3 },
      { id: 'oil_14', x: 9560, y: 1080, richness: 1.15 },
      { id: 'oil_15', x: 9520, y: 5920, richness: 1.15 },
      { id: 'oil_16', x: 10760, y: 4780, richness: 1.0 },
      { id: 'oil_17', x: 11040, y: 2220, richness: 1.0 },
      { id: 'oil_18', x: 4380, y: 2660, richness: 1.45 },
      { id: 'oil_19', x: 7180, y: 2660, richness: 1.45 },
      { id: 'oil_20', x: 4680, y: 820, richness: 1.5 },
      { id: 'oil_21', x: 6920, y: 6180, richness: 1.5 },
      { id: 'oil_22', x: 2440, y: 3500, richness: 1.2 },
      { id: 'oil_23', x: 9160, y: 3500, richness: 1.2 },
      { id: 'oil_24', x: 5280, y: 2860, richness: 1.55 },
      { id: 'oil_25', x: 6320, y: 4160, richness: 1.55 },
      { id: 'oil_26', x: 3320, y: 1540, richness: 1.35 },
    ],
    terrain: [
      // Organic maritime channels bracketing Perim Island in the center
      makePolyZone(
        'wat_1',
        'water',
        [
          { x: 5180, y: -80 },
          { x: 6420, y: -80 },
          { x: 6560, y: 1480 },
          { x: 6320, y: 2680 },
          { x: 5620, y: 2740 },
          { x: 5080, y: 2560 },
          { x: 4980, y: 1320 },
        ],
        'Red Sea North Channel'
      ),
      makePolyZone(
        'wat_2',
        'water',
        [
          { x: 5120, y: 4420 },
          { x: 5760, y: 4280 },
          { x: 6480, y: 4460 },
          { x: 6580, y: 5780 },
          { x: 6380, y: 7080 },
          { x: 5160, y: 7080 },
          { x: 4960, y: 5640 },
        ],
        'Gulf of Aden Channel'
      ),
      // Curving Strait Causeways & Coastal Trunk Roads
      makePathZone(
        'rd_1',
        'road',
        [
          { x: 0, y: 1860 },
          { x: 2420, y: 1740 },
          { x: 4680, y: 1820 },
          { x: 5800, y: 1780 },
          { x: 6960, y: 1840 },
          { x: 9240, y: 1760 },
          { x: 11600, y: 1860 },
        ],
        48,
        'North Strait Causeway'
      ),
      makePathZone(
        'rd_2',
        'road',
        [
          { x: 0, y: 5140 },
          { x: 2480, y: 5260 },
          { x: 4680, y: 5160 },
          { x: 5800, y: 5220 },
          { x: 6980, y: 5160 },
          { x: 9280, y: 5240 },
          { x: 11600, y: 5140 },
        ],
        48,
        'South Strait Causeway'
      ),
      makePathZone(
        'rd_3',
        'road',
        [
          { x: 3580, y: 1780 },
          { x: 3740, y: 3480 },
          { x: 3560, y: 5220 },
        ],
        36,
        'Obock Coastal Spur'
      ),
      makePathZone(
        'rd_4',
        'road',
        [
          { x: 7980, y: 1800 },
          { x: 7820, y: 3500 },
          { x: 8020, y: 5200 },
        ],
        36,
        'Mocha Coastal Route N1'
      ),
      makePathZone(
        'rd_5',
        'road',
        [
          { x: 3740, y: 3480 },
          { x: 5800, y: 3500 },
          { x: 7820, y: 3500 },
        ],
        38,
        'Perim Island Spine Rd'
      ),
      makePathZone(
        'br_1',
        'bridge',
        [
          { x: 4880, y: 1800 },
          { x: 6720, y: 1800 },
        ],
        62,
        'Red Sea Causeway Span'
      ),
      makePathZone(
        'br_2',
        'bridge',
        [
          { x: 4880, y: 5180 },
          { x: 6720, y: 5200 },
        ],
        62,
        'Gulf of Aden Span'
      ),
      // Coastal terminals & Perim Island outpost
      makePolyZone(
        'urb_1',
        'urban',
        [
          { x: 3980, y: 2940 },
          { x: 4860, y: 2880 },
          { x: 4940, y: 4060 },
          { x: 3940, y: 4120 },
        ],
        'Obock West Terminal'
      ),
      makePolyZone(
        'urb_2',
        'urban',
        [
          { x: 6680, y: 2920 },
          { x: 7620, y: 2980 },
          { x: 7680, y: 4080 },
          { x: 6640, y: 4020 },
        ],
        'Mocha Oil Terminal'
      ),
      makePolyZone(
        'urb_3',
        'urban',
        [
          { x: 5440, y: 3120 },
          { x: 6180, y: 3080 },
          { x: 6240, y: 3920 },
          { x: 5380, y: 3960 },
        ],
        'Perim Strait Port'
      ),
      // Basalt canyon rims & coastal oasis groves
      makePolyZone(
        'rdg_1',
        'ridge',
        [
          { x: 2380, y: 360 },
          { x: 3940, y: 280 },
          { x: 4120, y: 920 },
          { x: 2520, y: 980 },
        ],
        'Ras Siyan Cliffs'
      ),
      makePolyZone(
        'rdg_2',
        'ridge',
        [
          { x: 7640, y: 320 },
          { x: 9240, y: 280 },
          { x: 9380, y: 940 },
          { x: 7780, y: 980 },
        ],
        'Jabal Manhali Rim'
      ),
      makePolyZone(
        'rdg_3',
        'ridge',
        [
          { x: 2420, y: 5980 },
          { x: 3980, y: 5920 },
          { x: 4120, y: 6580 },
          { x: 2540, y: 6640 },
        ]
      ),
      makePolyZone(
        'rdg_4',
        'ridge',
        [
          { x: 7660, y: 5960 },
          { x: 9240, y: 5920 },
          { x: 9360, y: 6580 },
          { x: 7780, y: 6640 },
        ]
      ),
      makePolyZone(
        'for_1',
        'forest',
        [
          { x: 2420, y: 3060 },
          { x: 3180, y: 2980 },
          { x: 3260, y: 3940 },
          { x: 2380, y: 4020 },
        ]
      ),
      makePolyZone(
        'for_2',
        'forest',
        [
          { x: 8420, y: 3040 },
          { x: 9180, y: 2980 },
          { x: 9260, y: 3960 },
          { x: 8380, y: 4020 },
        ]
      ),
    ],
  },
];

export function getMapById(mapId: string): GameMapDef {
  return GAME_MAPS.find((m) => m.id === mapId) || GAME_MAPS[0];
}
