// EMBERLINE tuning constants and the fixed geography of Pinefall valley.
// World axes: x = metres east, y = metres north, z = metres above the lake.

export const WORLD = {
  bound: 3100,
  waterLevel: 2,
  lake: { x: -1150, y: -60, rx: 820, ry: 1280 },
  town: { x: 820, y: 230, radius: 620, name: "PINEFALL" },
  missionSeconds: 360,
  fireCount: 8,
};

export const PLANE = {
  minSpeed: 46,
  cruiseSpeed: 92,
  maxSpeed: 148,
  boostSpeed: 172,
  maxBank: 1.05,
  maxPitch: 0.42,
  tankCapacity: 100,
  scoopRate: 38,
  scoopCeiling: 26,
};

export const FIRE_SPOTS = [
  { x: -60, y: 420, name: "LAKESHORE PINES", strength: 92 },
  { x: 330, y: 1010, name: "NORTH RIDGE", strength: 105 },
  { x: 1080, y: 1080, name: "CHAPEL HILL", strength: 98 },
  { x: 1620, y: 430, name: "EAST TIMBER", strength: 112 },
  { x: 1380, y: -520, name: "SOUTH ORCHARD", strength: 100 },
  { x: 430, y: -700, name: "RIVER BEND", strength: 88 },
  { x: -330, y: -330, name: "FERRY WOODS", strength: 84 },
  { x: 610, y: 680, name: "OLD TOWN EDGE", strength: 118 },
];

export const PALETTE = {
  skyTop: "#4fb6f2",
  skyMid: "#8fd8f7",
  skyLow: "#e8f8e9",
  sun: "#fff3b0",
  water: "#0e9bb5",
  waterDeep: "#07738f",
  waterFoam: "#dffbff",
  sand: "#ecd28f",
  grass: "#58b368",
  grassDry: "#9cc45e",
  forest: "#1e7a46",
  forestDark: "#145c34",
  rock: "#8d99a6",
  snow: "#ffffff",
  scorch: "#3a2a22",
  flameOuter: "#f4511e",
  flameMid: "#fb8c00",
  flameCore: "#ffd54f",
  smoke: "#5d6d7e",
  planeRed: "#d92323",
  planeWhite: "#ffffff",
  ink: "#0b2e3d",
  panel: "rgba(6,42,56,0.78)",
  panelEdge: "rgba(255,255,255,0.55)",
  accent: "#ffb300",
  cyan: "#35e0e6",
  good: "#69f0ae",
  danger: "#ff5252",
};

export const HELP_LINES = [
  "Mouse steers · A/D or ←/→ bank · W/S or ↑/↓ climb and dive",
  "+ / − throttle · Shift boost · Space DROP WATER · C cockpit",
  "Skim the lake low to scoop · P pause · H help · M mute · R restart",
];

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

export function headingDegrees(heading) {
  const deg = Math.round(((heading * 180) / Math.PI) % 360);
  return (deg + 360) % 360;
}

export function compassPoint(heading) {
  const points = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return points[Math.round(headingDegrees(heading) / 45) % 8];
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ":" + String(s).padStart(2, "0");
}
