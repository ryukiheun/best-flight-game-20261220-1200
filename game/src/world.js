// Pinefall valley: an analytic heightfield plus seeded scenery placement.
// No assets are loaded; every hill, pine, roof and buoy is placed here.

import { WORLD } from "./config.js";
import { makeRng, hash2, seededRange } from "./random.js";

const LAKE = WORLD.lake;
const TOWN = WORLD.town;

export function lakeEllipse(x, y) {
  const dx = (x - LAKE.x) / LAKE.rx;
  const dy = (y - LAKE.y) / LAKE.ry;
  return dx * dx + dy * dy;
}

export function townDistance(x, y) {
  return Math.hypot(x - TOWN.x, y - TOWN.y);
}

function ridge(x, y) {
  const north = Math.max(0, (y - 1650) / 900);
  const east = Math.max(0, (x - 1950) / 850);
  const south = Math.max(0, (-y - 2050) / 900);
  const west = Math.max(0, (-x - 2300) / 800);
  const rim = Math.max(north, east, south, west);
  const jag = 0.72 + 0.28 * Math.sin(x * 0.004 + y * 0.0031);
  return rim * rim * 450 * jag;
}

export function terrainHeight(x, y) {
  let h =
    26 +
    17 * Math.sin(x * 0.0016 + 1.7) * Math.cos(y * 0.0013 - 0.6) +
    9 * Math.sin(x * 0.0042) * Math.sin(y * 0.0037 + 2.1) +
    ridge(x, y);
  const lake = lakeEllipse(x, y);
  if (lake < 1.45) {
    const t = Math.min(1, Math.max(0, (1.45 - lake) / 0.85));
    h = h * (1 - t) + -14 * t;
  }
  const town = townDistance(x, y);
  if (town < TOWN.radius + 260) {
    const t = Math.min(1, Math.max(0, (TOWN.radius + 260 - town) / 420));
    h = h * (1 - t * 0.88) + 30 * (t * 0.88);
  }
  return h;
}

export function isWater(x, y) {
  return lakeEllipse(x, y) < 1 && terrainHeight(x, y) < WORLD.waterLevel + 1;
}

export function groundKind(x, y) {
  const h = terrainHeight(x, y);
  if (lakeEllipse(x, y) < 1 && h < WORLD.waterLevel + 1) return "water";
  if (lakeEllipse(x, y) < 1.18 && h < 12) return "sand";
  if (h > 560) return "snow";
  if (h > 330) return "rock";
  if (townDistance(x, y) < TOWN.radius) return "town";
  const forestNoise = Math.sin(x * 0.0011 + y * 0.0019) + hash2(Math.round(x / 240), Math.round(y / 240));
  if (forestNoise > 0.55) return "forest";
  if (hash2(Math.round(x / 300), Math.round(y / 300)) > 0.72) return "dry";
  return "grass";
}

export function buildScenery(seed) {
  const rng = makeRng(seed * 7919 + 104729);
  const trees = [];
  let guard = 0;
  while (trees.length < 1150 && guard < 9000) {
    guard += 1;
    const x = seededRange(rng, -2900, 2900);
    const y = seededRange(rng, -2900, 2900);
    const kind = groundKind(x, y);
    if (kind === "water" || kind === "snow" || kind === "town") continue;
    if (townDistance(x, y) < TOWN.radius * 0.82) continue;
    const density = kind === "forest" ? 0.92 : 0.38;
    if (rng() > density) continue;
    trees.push({ x, y, z: terrainHeight(x, y), size: seededRange(rng, 17, 34), tone: rng() });
  }

  const roofColors = ["#c0392b", "#e67e22", "#7d4a2d", "#546e7a", "#a93226", "#d4ac0d"];
  const wallColors = ["#fff8e1", "#fdebd0", "#eaf2f8", "#f9ebea", "#fef9e7"];
  const houses = [];
  for (let i = 0; i < 86; i += 1) {
    const angle = rng() * Math.PI * 2;
    const radius = 70 + Math.pow(rng(), 0.72) * (TOWN.radius - 130);
    const x = TOWN.x + Math.cos(angle) * radius;
    const y = TOWN.y + Math.sin(angle) * radius * 0.86;
    houses.push({
      x,
      y,
      z: terrainHeight(x, y),
      w: seededRange(rng, 34, 58),
      h: seededRange(rng, 22, 40),
      roof: roofColors[i % roofColors.length],
      wall: wallColors[i % wallColors.length],
      turn: rng() * 0.9 - 0.45,
    });
  }
  houses.push({
    x: TOWN.x - 40,
    y: TOWN.y + 90,
    z: terrainHeight(TOWN.x - 40, TOWN.y + 90),
    w: 62,
    h: 96,
    roof: "#455a64",
    wall: "#ffffff",
    turn: 0,
    church: true,
  });

  const buoys = [];
  for (let y = -1080; y <= 980; y += 172) {
    buoys.push({ x: LAKE.x - 86, y, side: -1 });
    buoys.push({ x: LAKE.x + 86, y: y + 86, side: 1 });
  }

  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    clouds.push({
      x: seededRange(rng, -3200, 3200),
      y: seededRange(rng, -3200, 3200),
      z: seededRange(rng, 520, 820),
      size: seededRange(rng, 130, 330),
      drift: seededRange(rng, 2, 6),
    });
  }

  const peaks = [];
  for (let i = 0; i < 26; i += 1) {
    const angle = (i / 26) * Math.PI * 2;
    const radius = seededRange(rng, 3450, 3950);
    peaks.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      h: seededRange(rng, 500, 860),
      w: seededRange(rng, 520, 900),
    });
  }

  const birds = [];
  for (let i = 0; i < 14; i += 1) {
    birds.push({
      x: seededRange(rng, -1600, 1600),
      y: seededRange(rng, -1600, 1600),
      z: seededRange(rng, 240, 420),
      phase: rng() * Math.PI * 2,
      speed: seededRange(rng, 9, 16),
    });
  }

  return { trees, houses, buoys, clouds, peaks, birds };
}

export const ROADS = [
  [
    { x: -420, y: -120 },
    { x: 60, y: 40 },
    { x: 470, y: 150 },
    { x: 820, y: 230 },
    { x: 1230, y: 320 },
    { x: 1750, y: 430 },
  ],
  [
    { x: 820, y: -780 },
    { x: 800, y: -260 },
    { x: 820, y: 230 },
    { x: 860, y: 760 },
    { x: 940, y: 1320 },
  ],
  [
    { x: 330, y: -420 },
    { x: 560, y: 60 },
    { x: 820, y: 230 },
    { x: 1080, y: 520 },
    { x: 1260, y: 980 },
  ],
];

export const RIVER = [
  { x: -520, y: 1120 },
  { x: -180, y: 880 },
  { x: 140, y: 640 },
  { x: 260, y: 260 },
  { x: 180, y: -220 },
  { x: 330, y: -700 },
  { x: 620, y: -1180 },
];
