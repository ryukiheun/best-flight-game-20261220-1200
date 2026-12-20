// Canvas 2D perspective renderer for Pinefall valley: sky, heightfield
// terrain, lake, town, pines, wildfire smoke and flame, the water column,
// and the red-and-white bomber in chase and cockpit views.

import { WORLD, PALETTE, clamp, wrapAngle } from "./config.js";
import { terrainHeight, groundKind, lakeEllipse, ROADS, RIVER } from "./world.js";
import { hash2 } from "./random.js";
import { targetFire, predictImpact } from "./game.js";

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function makeView(state, w, h) {
  const plane = state.plane;
  const cockpit = state.cameraMode === "cockpit" && state.phase !== "title";
  const heading = plane.heading - plane.bank * 0.14;
  const pitch = cockpit ? plane.pitch - 0.05 : -0.17 + plane.pitch * 0.5;
  const back = cockpit ? -6 : 98;
  const cam = {
    x: plane.x - Math.sin(plane.heading) * back,
    y: plane.y - Math.cos(plane.heading) * back,
    z: plane.z + (cockpit ? 7 : 36),
  };
  if (state.shake > 0) {
    cam.x += Math.sin(state.time * 47) * state.shake * 3;
    cam.z += Math.cos(state.time * 53) * state.shake * 2;
  }
  const fwd = {
    x: Math.sin(heading) * Math.cos(pitch),
    y: Math.cos(heading) * Math.cos(pitch),
    z: Math.sin(pitch),
  };
  const right = { x: Math.cos(heading), y: -Math.sin(heading), z: 0 };
  const up = cross(right, fwd);
  const focal = h * (cockpit ? 1.0 : 0.94);
  const cx = w / 2;
  const cy = h * (cockpit ? 0.46 : 0.44);

  function toCam(x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    return {
      x: dx * right.x + dy * right.y + dz * right.z,
      y: dx * up.x + dy * up.y + dz * up.z,
      z: dx * fwd.x + dy * fwd.y + dz * fwd.z,
    };
  }

  function project(x, y, z) {
    const c = toCam(x, y, z);
    if (c.z < 14) return null;
    const scale = focal / c.z;
    return { x: cx + c.x * scale, y: cy - c.y * scale, scale, depth: c.z };
  }

  function projectDirection(azimuth, elevation) {
    const dir = {
      x: Math.sin(azimuth) * Math.cos(elevation),
      y: Math.cos(azimuth) * Math.cos(elevation),
      z: Math.sin(elevation),
    };
    const cz = dir.x * fwd.x + dir.y * fwd.y + dir.z * fwd.z;
    if (cz < 0.08) return null;
    const cxx = dir.x * right.x + dir.y * right.y + dir.z * right.z;
    const cyy = dir.x * up.x + dir.y * up.y + dir.z * up.z;
    return { x: cx + (cxx / cz) * focal, y: cy - (cyy / cz) * focal };
  }

  return { cam, heading, pitch, focal, cx, cy, w, h, cockpit, toCam, project, projectDirection };
}

function drawSky(ctx, view, state) {
  const { w, h } = view;
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, PALETTE.skyTop);
  gradient.addColorStop(0.45, PALETTE.skyMid);
  gradient.addColorStop(0.72, PALETTE.skyLow);
  gradient.addColorStop(1, "#cdeed3");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  const sun = view.projectDirection(0.85, 0.62);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    glow.addColorStop(0, "rgba(255,246,190,0.95)");
    glow.addColorStop(0.25, "rgba(255,236,150,0.45)");
    glow.addColorStop(1, "rgba(255,236,150,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - 200, sun.y - 200, 400, 400);
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  const peaks = state.scenery.peaks
    .map((peak) => ({ peak, p: view.project(peak.x, peak.y, 0) }))
    .filter((item) => item.p && item.p.x > -500 && item.p.x < w + 500)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { peak, p } of peaks) {
    const width = peak.w * p.scale;
    const height = peak.h * p.scale;
    ctx.fillStyle = "#6f93ad";
    ctx.beginPath();
    ctx.moveTo(p.x - width / 2, p.y);
    ctx.lineTo(p.x - width * 0.12, p.y - height * 0.72);
    ctx.lineTo(p.x, p.y - height);
    ctx.lineTo(p.x + width * 0.2, p.y - height * 0.66);
    ctx.lineTo(p.x + width / 2, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(p.x - width * 0.13, p.y - height * 0.78);
    ctx.lineTo(p.x, p.y - height);
    ctx.lineTo(p.x + width * 0.14, p.y - height * 0.76);
    ctx.lineTo(p.x + width * 0.05, p.y - height * 0.68);
    ctx.lineTo(p.x - width * 0.04, p.y - height * 0.73);
    ctx.closePath();
    ctx.fill();
  }

  for (const cloud of state.scenery.clouds) {
    const driftX = cloud.x + ((state.time * cloud.drift) % 400);
    const p = view.project(driftX, cloud.y, cloud.z);
    if (!p || p.x < -260 || p.x > w + 260 || p.y < -120 || p.y > h * 0.62) continue;
    const size = clamp(cloud.size * p.scale, 24, 300);
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    for (const [ox, oy, r] of [[-0.42, 0.08, 0.34], [0, -0.08, 0.46], [0.44, 0.06, 0.36], [0.12, 0.14, 0.4]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * size, p.y + oy * size * 0.4, r * size, r * size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = "rgba(20,60,80,0.75)";
  ctx.lineWidth = 2;
  for (const bird of state.scenery.birds) {
    const bx = bird.x + Math.sin(state.time * 0.05 + bird.phase) * 320;
    const by = bird.y + state.time * bird.speed % 700 - 350;
    const p = view.project(bx, by, bird.z + Math.sin(state.time * 2 + bird.phase) * 8);
    if (!p || p.depth > 1500) continue;
    const flap = Math.sin(state.time * 9 + bird.phase) * 5;
    const s = clamp(9 * p.scale, 3, 13);
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y + flap * 0.4);
    ctx.quadraticCurveTo(p.x - s * 0.4, p.y - s * 0.5, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.4, p.y - s * 0.5, p.x + s, p.y + flap * 0.4);
    ctx.stroke();
  }
}

const KIND_COLORS = {
  water: ["#0e9bb5", "#0aa4bd", "#12a8c4", "#0b93ad"],
  sand: ["#ecd28f", "#e6c87e"],
  grass: ["#58b368", "#4da75e", "#63bc72", "#52ad64"],
  dry: ["#9cc45e", "#a8cc68"],
  forest: ["#1e7a46", "#1a6f3f", "#238550"],
  town: ["#8fbf6f", "#a4c97e", "#97c374"],
  rock: ["#8d99a6", "#7e8b99"],
  snow: ["#ffffff", "#eef6fb"],
};

function clipNear(points) {
  const out = [];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const aIn = a.z >= 18;
    const bIn = b.z >= 18;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (18 - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 18 });
    }
  }
  return out;
}

// Lake surface polish, no fluid sim: quantized depth bands (bright
// shallows at the shore, deep blue at the centre), a caustic lattice in
// the shallows, seeded sun sparkles that twinkle in time buckets, and a
// foam band lapping the shoreline. Everything is hash-seeded, so a fixed
// shot time always renders the same water.
const DEPTH_BANDS = ["#6fd8d2", "#2fb9c9", "#129db8", "#0c8cab", "#087a9c"];

function waterDepthColor(midX, midY, gx, gy) {
  const ellipse = lakeEllipse(midX, midY);
  const depth = clamp(1 - ellipse, 0, 1);
  // Band by ellipse thresholds so the deepest shade is only the centre
  // patch, not most of the lake.
  const band = ellipse > 0.82 ? 0 : ellipse > 0.62 ? 1 : ellipse > 0.4 ? 2 : ellipse > 0.18 ? 3 : 4;
  // A hash nudge keeps neighbouring facets from banding too cleanly.
  const nudged = clamp(band + (hash2(gx * 7 + 1, gy * 7 + 3) > 0.86 ? 1 : 0), 0, DEPTH_BANDS.length - 1);
  return { color: DEPTH_BANDS[nudged], depth };
}

function drawLakeSurface(ctx, view, state, waterCells) {
  const timeBucket = Math.floor(state.time * 2.5);
  ctx.lineCap = "round";
  for (const cell of waterCells) {
    if (cell.depth > 2700) continue;
    const cx = cell.midX;
    const cy = cell.midY;
    // Caustics: short bright lattice strokes, only where the water is
    // shallow enough for sunlight to reach the lake bed.
    if (cell.waterDepth < 0.42) {
      const marks = cell.waterDepth < 0.2 ? 3 : 2;
      for (let i = 0; i < marks; i += 1) {
        const ox = (hash2(cell.gx * 13 + i, cell.gy * 17) - 0.5) * 104;
        const oy = (hash2(cell.gx * 19, cell.gy * 23 + i) - 0.5) * 104;
        const p = view.project(cx + ox, cy + oy, WORLD.waterLevel + 2);
        if (!p || p.x < -30 || p.x > view.w + 30 || p.y < -20 || p.y > view.h + 20) continue;
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 2.4 + hash2(cell.gx + i, cell.gy) * 6.28);
        const alpha = Math.round((0.16 + pulse * 0.3) * 4) / 4;
        const len = clamp(30 * p.scale, 4, 34);
        ctx.strokeStyle = "rgba(220,255,248," + alpha + ")";
        ctx.lineWidth = clamp(3.4 * p.scale, 1, 3.6);
        ctx.beginPath();
        ctx.moveTo(p.x - len, p.y);
        ctx.quadraticCurveTo(p.x, p.y - len * 0.22, p.x + len, p.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x - len * 0.55, p.y + len * 0.3);
        ctx.quadraticCurveTo(p.x, p.y + len * 0.12, p.x + len * 0.55, p.y + len * 0.3);
        ctx.stroke();
      }
    }
    // Sun sparkles: a seeded minority of cells flash a white-gold
    // fragment for one time bucket, then go dark again.
    if (hash2(cell.gx * 31 + timeBucket * 101, cell.gy * 37) > 0.88) {
      const ox = (hash2(cell.gx * 41, cell.gy * 43 + timeBucket) - 0.5) * 90;
      const oy = (hash2(cell.gx * 47 + timeBucket, cell.gy * 53) - 0.5) * 90;
      const p = view.project(cx + ox, cy + oy, WORLD.waterLevel + 2);
      if (p && p.x > -20 && p.x < view.w + 20 && p.y > -20 && p.y < view.h + 20) {
        const arm = clamp(11 * p.scale, 2.5, 11);
        ctx.strokeStyle = "rgba(255,250,205,0.78)";
        ctx.lineWidth = clamp(2.2 * p.scale, 1, 2.4);
        ctx.beginPath();
        ctx.moveTo(p.x - arm, p.y);
        ctx.lineTo(p.x + arm, p.y);
        ctx.moveTo(p.x, p.y - arm * 0.55);
        ctx.lineTo(p.x, p.y + arm * 0.55);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(3.4 * p.scale, 1.2, 3.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Shoreline foam: a white band on the waterline that laps in and out,
  // plus a broken inner line of foam flecks.
  const lake = WORLD.lake;
  const segments = 84;
  for (let ring = 0; ring < 2; ring += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      if (ring === 1 && hash2(i * 3, timeBucket) < 0.42) continue;
      const lap = Math.sin(state.time * 1.7 + a0 * 3) * 0.006;
      const f0 = (ring === 0 ? 0.992 : 0.952) + lap;
      const wx0 = lake.x + Math.cos(a0) * lake.rx * f0;
      const wy0 = lake.y + Math.sin(a0) * lake.ry * f0;
      const wx1 = lake.x + Math.cos(a1) * lake.rx * f0;
      const wy1 = lake.y + Math.sin(a1) * lake.ry * f0;
      // Only where the shore actually meets the water; elsewhere the
      // ellipse line would paint foam up the hillside.
      if (terrainHeight(wx0, wy0) > WORLD.waterLevel + 7) continue;
      if (terrainHeight(wx1, wy1) > WORLD.waterLevel + 7) continue;
      const p0 = view.project(wx0, wy0, WORLD.waterLevel + 2.5);
      const p1 = view.project(wx1, wy1, WORLD.waterLevel + 2.5);
      if (!p0 || !p1 || p0.depth > 2900) continue;
      if (p0.x < -60 && p1.x < -60) continue;
      if (p0.x > view.w + 60 && p1.x > view.w + 60) continue;
      const alpha = ring === 0 ? 0.82 : 0.45;
      ctx.strokeStyle = "rgba(248,255,255," + alpha + ")";
      ctx.lineWidth = clamp((ring === 0 ? 11 : 6) * p0.scale, 1.4, 12);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }
}

function drawTerrain(ctx, view, state) {
  const step = 138;
  const radius = 2950;
  const cam = view.cam;
  const heightCache = new Map();
  const heightAt = (gx, gy) => {
    const key = gx + "," + gy;
    let value = heightCache.get(key);
    if (value === undefined) {
      value = terrainHeight(gx * step, gy * step);
      heightCache.set(key, value);
    }
    return value;
  };
  const cells = [];
  const gx0 = Math.max(-23, Math.floor((cam.x - radius) / step));
  const gx1 = Math.min(23, Math.ceil((cam.x + radius) / step));
  const gy0 = Math.max(-23, Math.floor((cam.y - radius) / step));
  const gy1 = Math.min(23, Math.ceil((cam.y + radius) / step));
  for (let gx = gx0; gx < gx1; gx += 1) {
    for (let gy = gy0; gy < gy1; gy += 1) {
      const x0 = gx * step;
      const y0 = gy * step;
      const centerCam = view.toCam(x0 + step / 2, y0 + step / 2, heightAt(gx, gy));
      if (centerCam.z < -160) continue;
      const corners = [
        view.toCam(x0, y0, heightAt(gx, gy)),
        view.toCam(x0 + step, y0, heightAt(gx + 1, gy)),
        view.toCam(x0 + step, y0 + step, heightAt(gx + 1, gy + 1)),
        view.toCam(x0, y0 + step, heightAt(gx, gy + 1)),
      ];
      cells.push({ gx, gy, x0, y0, corners, depth: centerCam.z });
    }
  }
  cells.sort((a, b) => b.depth - a.depth);
  const waterCells = [];
  for (const cell of cells) {
    const clipped = clipNear(cell.corners);
    if (clipped.length < 3) continue;
    const midX = cell.x0 + step / 2;
    const midY = cell.y0 + step / 2;
    const kind = groundKind(midX, midY);
    const shades = KIND_COLORS[kind];
    let color = shades[Math.floor(hash2(cell.gx, cell.gy) * shades.length) % shades.length];
    if (kind === "water") {
      const water = waterDepthColor(midX, midY, cell.gx, cell.gy);
      color = water.color;
      waterCells.push({ gx: cell.gx, gy: cell.gy, midX, midY, depth: cell.depth, waterDepth: water.depth });
    }
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    clipped.forEach((point, index) => {
      const scale = view.focal / point.z;
      const sx = view.cx + point.x * scale;
      const sy = view.cy - point.y * scale;
      if (index === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  drawLakeSurface(ctx, view, state, waterCells);
}

function groundCircle(ctx, view, x, y, radius, fill, stroke, width) {
  const points = [];
  for (let i = 0; i < 28; i += 1) {
    const angle = (i / 28) * Math.PI * 2;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    const p = view.project(px, py, terrainHeight(px, py) + 3);
    if (!p) return null;
    points.push(p);
  }
  ctx.beginPath();
  points.forEach((p, index) => (index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width || 3;
    ctx.stroke();
  }
  return view.project(x, y, terrainHeight(x, y) + 3);
}

function drawGroundLines(ctx, view, state) {
  ctx.lineCap = "round";
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i += 1) {
      const a = view.project(road[i].x, road[i].y, terrainHeight(road[i].x, road[i].y) + 2);
      const b = view.project(road[i + 1].x, road[i + 1].y, terrainHeight(road[i + 1].x, road[i + 1].y) + 2);
      if (!a || !b) continue;
      ctx.strokeStyle = "#d9c9a3";
      ctx.lineWidth = clamp(17 * ((a.scale + b.scale) / 2), 1, 22);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = clamp(2.4 * ((a.scale + b.scale) / 2), 0.6, 3);
      ctx.setLineDash([14, 12]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (let i = 0; i < RIVER.length - 1; i += 1) {
    const a = view.project(RIVER[i].x, RIVER[i].y, terrainHeight(RIVER[i].x, RIVER[i].y) + 2);
    const b = view.project(RIVER[i + 1].x, RIVER[i + 1].y, terrainHeight(RIVER[i + 1].x, RIVER[i + 1].y) + 2);
    if (!a || !b) continue;
    ctx.strokeStyle = "rgba(14,155,181,0.9)";
    ctx.lineWidth = clamp(44 * ((a.scale + b.scale) / 2), 2, 46);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  const lake = WORLD.lake;
  const a = view.project(lake.x, -1120, WORLD.waterLevel + 1);
  const b = view.project(lake.x, 1020, WORLD.waterLevel + 1);
  if (a && b) {
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = clamp(4 * a.scale, 1, 5);
    ctx.setLineDash([26, 22]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const target = targetFire(state);
  for (const fire of state.fires) {
    groundCircle(ctx, view, fire.x, fire.y, fire.out ? 165 : 185, fire.out ? "rgba(70,58,48,0.55)" : "rgba(58,42,34,0.72)", null, 0);
    if (!fire.out && target && fire.id === target.id && !state.dropping) {
      const center = view.project(fire.x, fire.y, terrainHeight(fire.x, fire.y) + 4);
      const top = view.project(fire.x, fire.y, terrainHeight(fire.x, fire.y) + 330);
      if (center && top) {
        const beamWidth = clamp(44 * center.scale, 6, 58);
        const beam = ctx.createLinearGradient(0, top.y, 0, center.y);
        beam.addColorStop(0, "rgba(53,224,230,0)");
        beam.addColorStop(1, "rgba(53,224,230,0.52)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(center.x - beamWidth, center.y);
        ctx.lineTo(top.x - beamWidth * 0.35, top.y);
        ctx.lineTo(top.x + beamWidth * 0.35, top.y);
        ctx.lineTo(center.x + beamWidth, center.y);
        ctx.closePath();
        ctx.fill();
      }
      const pulse = 205 + Math.sin(state.time * 4.2) * 7;
      ctx.setLineDash([22, 12]);
      groundCircle(ctx, view, fire.x, fire.y, pulse, null, PALETTE.cyan, center ? clamp(12 * center.scale, 4, 13) : 5);
      ctx.setLineDash([]);
      groundCircle(ctx, view, fire.x, fire.y, 122, null, "rgba(255,255,255,0.95)", center ? clamp(6.5 * center.scale, 2.4, 7) : 4);
    }
  }

  // Ring flash on a just-knocked-down fire: expanding cyan ring + label,
  // so the knockdown frame still shows the target ring it hit.
  if (state.ringFlash) {
    const fire = state.fires[state.ringFlash.fireId];
    if (fire) {
      const t = state.ringFlash.t;
      const center = view.project(fire.x, fire.y, terrainHeight(fire.x, fire.y) + 4);
      const alpha = clamp(1 - t / 1.2, 0, 1);
      groundCircle(ctx, view, fire.x, fire.y, 205 + t * 95, null, "rgba(53,224,230," + alpha + ")", center ? clamp(13 * center.scale, 4, 14) : 5);
      groundCircle(ctx, view, fire.x, fire.y, 122 + t * 55, null, "rgba(255,255,255," + alpha * 0.95 + ")", center ? clamp(7 * center.scale, 2.5, 8) : 4);
    }
  }
}

// DROP TARGET labels are drawn after the billboards so houses and flames
// can never cover them. The label sits beside the ring with a leader line
// and flips to the left when the ring is near the right-hand HUD.
export function drawRingLabels(ctx, view, state) {
  const entries = [];
  const target = targetFire(state);
  if (target && !state.dropping) entries.push({ fire: target, alpha: 1, ringRadius: 205 });
  if (state.ringFlash) {
    const fire = state.fires[state.ringFlash.fireId];
    if (fire) entries.push({ fire, alpha: clamp(1 - state.ringFlash.t / 1.2, 0, 1), ringRadius: 240 });
  }
  for (const { fire, alpha, ringRadius } of entries) {
    const center = view.project(fire.x, fire.y, terrainHeight(fire.x, fire.y) + 4);
    if (!center || center.depth > 2400) continue;
    if (center.x < 30 || center.x > view.w - 30 || center.y < 50 || center.y > view.h - 40) continue;
    ctx.font = "900 " + clamp(22 * center.scale, 13, 25) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    const label = "DROP TARGET";
    const labelWidth = ctx.measureText(label).width + 20;
    const ringOffset = clamp(ringRadius * center.scale, 52, 260);
    const side = center.x + ringOffset + labelWidth + 40 > view.w - 126 ? -1 : 1;
    const ringEdgeX = center.x + side * ringOffset;
    const labelX = ringEdgeX + side * (labelWidth / 2 + 32);
    const labelY = center.y - clamp(50 * center.scale, 17, 56);
    ctx.strokeStyle = "rgba(53,224,230," + alpha + ")";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ringEdgeX - side * 7, center.y - 7);
    ctx.lineTo(labelX - side * (labelWidth / 2 + 4), labelY - 8);
    ctx.stroke();
    ctx.fillStyle = "rgba(6,42,56," + 0.88 * alpha + ")";
    ctx.beginPath();
    ctx.roundRect(labelX - labelWidth / 2, labelY - 21, labelWidth, 30, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(53,224,230," + alpha + ")";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "rgba(53,224,230," + alpha + ")";
    ctx.fillText(label, labelX, labelY);
  }
}

// Predicted impact marker: where the column will land if released now
// (or where the falling column is locked to land), wind drift included.
export function drawAimMarker(ctx, view, state) {
  if (state.phase !== "play" || state.scooping) return;
  if (!state.dropping && state.tank < 8) return;
  const impact = state.dropping
    ? { x: state.dropping.impactX, y: state.dropping.impactY }
    : predictImpact(state);
  const groundZ = terrainHeight(impact.x, impact.y);
  const p = view.project(impact.x, impact.y, groundZ + 6);
  if (!p || p.depth > 2600) return;
  const target = targetFire(state);
  const onTarget = target && Math.hypot(target.x - impact.x, target.y - impact.y) < 205;
  const color = onTarget ? "#69f0ae" : "#ffd54f";
  if (p.depth > 230) {
    groundCircle(ctx, view, impact.x, impact.y, 62, null, color, clamp(5 * p.scale, 2, 6));
  }
  const arm = clamp(46 * p.scale, 14, 52);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(p.x - arm, p.y);
  ctx.lineTo(p.x - arm * 0.38, p.y);
  ctx.moveTo(p.x + arm * 0.38, p.y);
  ctx.lineTo(p.x + arm, p.y);
  ctx.moveTo(p.x, p.y - arm * 0.62);
  ctx.lineTo(p.x, p.y - arm * 0.24);
  ctx.moveTo(p.x, p.y + arm * 0.24);
  ctx.lineTo(p.x, p.y + arm * 0.62);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
  ctx.fill();
  if (p.depth < 1900) {
    ctx.font = "900 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(6,42,56,0.85)";
    const label = onTarget ? "ON TARGET" : "IMPACT";
    const labelWidth = ctx.measureText(label).width + 16;
    ctx.beginPath();
    ctx.roundRect(p.x - labelWidth / 2, p.y + arm * 0.7, labelWidth, 22, 7);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(label, p.x, p.y + arm * 0.7 + 15);
  }
}

function drawTree(ctx, p, tree) {
  const height = tree.size * p.scale * 2.1;
  if (height < 4) return;
  const width = height * 0.42;
  ctx.fillStyle = "#5d4037";
  ctx.fillRect(p.x - width * 0.05, p.y - height * 0.16, width * 0.1, height * 0.16);
  const greens = ["#145c34", "#1e7a46", "#2e9e5b"];
  for (let layer = 0; layer < 3; layer += 1) {
    const layerWidth = width * (1 - layer * 0.24);
    const baseY = p.y - height * (0.12 + layer * 0.26);
    const tipY = baseY - height * 0.42;
    ctx.fillStyle = greens[(layer + Math.floor(tree.tone * 3)) % 3];
    ctx.beginPath();
    ctx.moveTo(p.x - layerWidth / 2, baseY);
    ctx.lineTo(p.x, tipY);
    ctx.lineTo(p.x + layerWidth / 2, baseY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHouse(ctx, p, house) {
  const width = house.w * p.scale * 1.3;
  const height = house.h * p.scale * 1.3;
  if (width < 3) return;
  const skew = house.turn * width * 0.22;
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(p.x + width * 0.12, p.y, width * 0.58, height * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = house.wall;
  ctx.fillRect(p.x - width / 2, p.y - height * 0.62, width, height * 0.62);
  ctx.fillStyle = house.roof;
  ctx.beginPath();
  ctx.moveTo(p.x - width * 0.62, p.y - height * 0.6);
  ctx.lineTo(p.x + skew, p.y - height);
  ctx.lineTo(p.x + width * 0.62, p.y - height * 0.6);
  ctx.closePath();
  ctx.fill();
  if (width > 22) {
    ctx.fillStyle = "#5d4037";
    ctx.fillRect(p.x - width * 0.09, p.y - height * 0.34, width * 0.18, height * 0.34);
    ctx.fillStyle = "#b3e5fc";
    ctx.fillRect(p.x - width * 0.36, p.y - height * 0.5, width * 0.16, height * 0.18);
    ctx.fillRect(p.x + width * 0.2, p.y - height * 0.5, width * 0.16, height * 0.18);
  }
  if (house.church) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(p.x - width * 0.16, p.y - height * 1.28, width * 0.32, height * 0.72);
    ctx.fillStyle = "#455a64";
    ctx.beginPath();
    ctx.moveTo(p.x - width * 0.24, p.y - height * 1.26);
    ctx.lineTo(p.x, p.y - height * 1.72);
    ctx.lineTo(p.x + width * 0.24, p.y - height * 1.26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ffd54f";
    ctx.lineWidth = Math.max(2, width * 0.045);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - height * 1.86);
    ctx.lineTo(p.x, p.y - height * 1.62);
    ctx.moveTo(p.x - width * 0.09, p.y - height * 1.78);
    ctx.lineTo(p.x + width * 0.09, p.y - height * 1.78);
    ctx.stroke();
  }
}

function drawBuoy(ctx, p, buoy, state) {
  const size = clamp(17 * p.scale, 3, 30);
  const bob = Math.sin(state.time * 2.4 + buoy.y * 0.02) * size * 0.12;
  // Foam rings where the water slaps the buoy: two expanding ellipses
  // on offset phases, fading as they spread.
  for (let ring = 0; ring < 2; ring += 1) {
    const phase = ((state.time * 0.55 + buoy.y * 0.004 + ring * 0.5) % 1 + 1) % 1;
    ctx.strokeStyle = "rgba(248,255,255," + (0.85 - phase * 0.6) + ")";
    ctx.lineWidth = Math.max(1.2, size * (0.13 - phase * 0.05));
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + size * 0.28, size * (0.85 + phase * 0.95), size * (0.24 + phase * 0.3), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(248,255,255,0.8)";
  for (let i = 0; i < 4; i += 1) {
    const angle = hash2(Math.round(buoy.y), i * 7) * Math.PI * 2 + state.time * 0.4;
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(angle) * size * 0.78, p.y + size * 0.28 + Math.sin(angle) * size * 0.22, Math.max(1, size * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ff6d00";
  ctx.beginPath();
  ctx.arc(p.x, p.y + bob, size * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(p.x - size * 0.52, p.y + bob - size * 0.13, size * 1.04, size * 0.26);
  ctx.strokeStyle = "#37474f";
  ctx.lineWidth = Math.max(1.4, size * 0.09);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y + bob - size * 0.4);
  ctx.lineTo(p.x, p.y + bob - size * 1.25);
  ctx.stroke();
  ctx.fillStyle = buoy.side < 0 ? "#ff5252" : "#69f0ae";
  ctx.beginPath();
  ctx.moveTo(p.x, p.y + bob - size * 1.25);
  ctx.lineTo(p.x + size * 0.72, p.y + bob - size * 1.02);
  ctx.lineTo(p.x, p.y + bob - size * 0.78);
  ctx.closePath();
  ctx.fill();
}

function drawFire(ctx, view, state, fire) {
  const groundZ = terrainHeight(fire.x, fire.y);
  const center = view.project(fire.x, fire.y, groundZ);
  if (!center) return;
  const intensity = fire.out ? 0 : clamp(fire.health / fire.maxHealth, 0.25, 1.45);
  const steamOnly = fire.out && fire.steam > 0;

  if (!fire.out) {
    const glowRadius = clamp(250 * center.scale, 30, 330);
    const glow = ctx.createRadialGradient(center.x, center.y - glowRadius * 0.25, 4, center.x, center.y, glowRadius);
    glow.addColorStop(0, "rgba(255,140,0,0.5)");
    glow.addColorStop(1, "rgba(255,80,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(center.x - glowRadius, center.y - glowRadius * 1.3, glowRadius * 2, glowRadius * 1.6);
  }

  const puffs = steamOnly ? 9 : 15;
  for (let i = 0; i < puffs; i += 1) {
    const rise = ((state.time * 0.055 + i / puffs + fire.flicker * 0.07) % 1);
    const z = groundZ + 55 + rise * (steamOnly ? 210 : 430);
    const driftX = fire.x + state.wind.x * rise * 13 + Math.sin(state.time * 0.7 + i * 2.1) * 16 * rise;
    const driftY = fire.y + state.wind.y * rise * 13;
    const p = view.project(driftX, driftY, z);
    if (!p) continue;
    const radius = clamp((26 + rise * 80) * p.scale, 4, 104);
    const alpha = (steamOnly ? 0.27 : 0.24) * (1 - rise * 0.55);
    ctx.fillStyle = steamOnly ? "rgba(245,250,252," + alpha + ")" : "rgba(66,78,92," + alpha + ")";
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.arc(p.x + radius * 0.55, p.y + radius * 0.16, radius * 0.72, 0, Math.PI * 2);
    ctx.arc(p.x - radius * 0.5, p.y + radius * 0.2, radius * 0.66, 0, Math.PI * 2);
    ctx.fill();
  }
  if (fire.out) return;

  const tongues = 26;
  for (let i = 0; i < tongues; i += 1) {
    const a = hash2(fire.id * 97 + i, 13) * Math.PI * 2;
    const r = Math.sqrt(hash2(i, fire.id * 57 + 5)) * 105;
    const fx = fire.x + Math.cos(a) * r;
    const fy = fire.y + Math.sin(a) * r;
    const base = view.project(fx, fy, terrainHeight(fx, fy) + 4);
    if (!base) continue;
    const flicker = 0.78 + 0.34 * Math.sin(state.time * (7 + hash2(i, 3) * 5) + i * 2.39 + fire.flicker);
    const height = (62 + intensity * 88) * flicker * base.scale;
    const width = clamp(30 * base.scale, 3, 44);
    const lean = state.wind.x * base.scale * 1.6;
    const layers = [
      [PALETTE.flameOuter, 1, 1],
      [PALETTE.flameMid, 0.68, 0.76],
      [PALETTE.flameCore, 0.38, 0.5],
    ];
    for (const [color, wScale, hScale] of layers) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(base.x - width * wScale, base.y);
      ctx.quadraticCurveTo(base.x - width * wScale * 0.4, base.y - height * hScale * 0.55, base.x + lean * hScale, base.y - height * hScale);
      ctx.quadraticCurveTo(base.x + width * wScale * 0.55, base.y - height * hScale * 0.5, base.x + width * wScale, base.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.fillStyle = "#ffca28";
  for (let i = 0; i < 18; i += 1) {
    const rise = (state.time * (0.25 + hash2(i, 9) * 0.3) + hash2(i, fire.id)) % 1;
    const ex = fire.x + (hash2(i, 21) - 0.5) * 170 + state.wind.x * rise * 9;
    const ey = fire.y + (hash2(i, 31) - 0.5) * 170;
    const p = view.project(ex, ey, groundZ + 24 + rise * 230);
    if (!p) continue;
    ctx.globalAlpha = 1 - rise;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(3.4 * p.scale, 1, 4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBillboards(ctx, view, state) {
  const items = [];
  for (const tree of state.scenery.trees) {
    const p = view.project(tree.x, tree.y, tree.z);
    if (p && p.depth < 2700 && p.x > -90 && p.x < view.w + 90 && p.y > -160 && p.y < view.h + 90) {
      items.push({ depth: p.depth, draw: () => drawTree(ctx, p, tree) });
    }
  }
  for (const house of state.scenery.houses) {
    const p = view.project(house.x, house.y, house.z);
    if (p && p.depth < 3000 && p.x > -130 && p.x < view.w + 130 && p.y > -220 && p.y < view.h + 90) {
      items.push({ depth: p.depth, draw: () => drawHouse(ctx, p, house) });
    }
  }
  for (const buoy of state.scenery.buoys) {
    const p = view.project(buoy.x, buoy.y, WORLD.waterLevel + 2);
    if (p && p.depth < 2600 && p.x > -70 && p.x < view.w + 70) {
      items.push({ depth: p.depth, draw: () => drawBuoy(ctx, p, buoy, state) });
    }
  }
  for (const fire of state.fires) {
    const p = view.project(fire.x, fire.y, terrainHeight(fire.x, fire.y));
    if (p && p.depth < 3400) {
      items.push({ depth: p.depth, draw: () => drawFire(ctx, view, state, fire) });
    }
  }
  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) item.draw();
}

function drawKnockdownBursts(ctx, view, state) {
  // 2-frame white flash at the drop impact point: a small world-anchored
  // glow under the steam burst, gone before it can cover the HUD.
  if (state.hitFlash) {
    const p = view.project(state.hitFlash.x, state.hitFlash.y, state.hitFlash.z);
    if (p) {
      const fade = clamp(1 - state.hitFlash.t / (2 / 60), 0, 1);
      const radius = clamp(95 * p.scale, 26, 230);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      glow.addColorStop(0, "rgba(255,255,255," + 0.75 * fade + ")");
      glow.addColorStop(0.45, "rgba(255,255,255," + 0.32 * fade + ")");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const wave of state.shockwaves) {
    const grow = 1 - Math.pow(1 - wave.t / wave.life, 2);
    const alpha = clamp(1 - wave.t / wave.life, 0, 1);
    groundCircle(ctx, view, wave.x, wave.y, 90 + grow * 360, null, "rgba(190,242,255," + alpha * 0.9 + ")", 7);
    groundCircle(ctx, view, wave.x, wave.y, 60 + grow * 260, null, "rgba(255,213,79," + alpha * 0.75 + ")", 5);
  }
  const particles = state.steamBursts
    .map((particle) => ({ particle, p: view.project(particle.x, particle.y, particle.z) }))
    .filter((item) => item.p)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { particle, p } of particles) {
    const lifeT = clamp(particle.life / particle.maxLife, 0, 1);
    if (particle.kind === "steam") {
      const radius = clamp(particle.size * (0.55 + lifeT * 1.5) * p.scale, 3, 92);
      ctx.fillStyle = "rgba(245,250,252," + 0.5 * (1 - lifeT) + ")";
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.arc(p.x + radius * 0.5, p.y + radius * 0.18, radius * 0.66, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(255,167,38," + (1 - lifeT) + ")";
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(particle.size * p.scale, 1.2, 6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Twin-arm V wake while scooping: two foam arms spreading from the
// floats plus a churned centre trail, all in world space so the wake
// stays on the lake as the plane moves through it.
function drawScoopWake(ctx, view, state) {
  if (!state.scooping) return;
  const plane = state.plane;
  const backX = -Math.sin(plane.heading);
  const backY = -Math.cos(plane.heading);
  const sideX = Math.cos(plane.heading);
  const sideY = -Math.sin(plane.heading);
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    let prev = null;
    for (let i = 0; i <= 14; i += 1) {
      const t = i / 14;
      const along = 26 + t * 370;
      const spread = 38 + t * 235;
      const wx = plane.x + backX * along + sideX * side * spread;
      const wy = plane.y + backY * along + sideY * side * spread;
      const p = view.project(wx, wy, WORLD.waterLevel + 3);
      if (!p) {
        prev = null;
        continue;
      }
      if (prev) {
        const alpha = 0.85 * (1 - t * 0.88);
        ctx.strokeStyle = "rgba(248,255,255," + alpha + ")";
        ctx.lineWidth = clamp((11 - t * 7) * p.scale, 1.4, 11);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.strokeStyle = "rgba(170,235,250," + alpha * 0.5 + ")";
        ctx.lineWidth = clamp((18 - t * 11) * p.scale, 2, 18);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y + 3);
        ctx.lineTo(p.x, p.y + 3);
        ctx.stroke();
      }
      prev = p;
    }
  }
  // Churned foam dots down the centre of the V, seeded so the trail
  // does not shimmer randomly between frames.
  for (let i = 0; i < 26; i += 1) {
    const t = i / 26;
    const along = 20 + t * 400 + hash2(i, 91) * 26;
    const lateral = (hash2(i, 97) - 0.5) * (36 + t * 210);
    const wx = plane.x + backX * along + sideX * lateral;
    const wy = plane.y + backY * along + sideY * lateral;
    const p = view.project(wx, wy, WORLD.waterLevel + 3);
    if (!p) continue;
    ctx.fillStyle = "rgba(248,255,255," + (0.85 - t * 0.6) + ")";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, clamp((15 - t * 7) * p.scale, 2, 17), clamp((5 - t * 2) * p.scale, 1, 6), 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWaterEffects(ctx, view, state) {
  drawScoopWake(ctx, view, state);
  drawKnockdownBursts(ctx, view, state);
  for (const splash of state.splashes) {
    const p = view.project(splash.x, splash.y, splash.z + 5);
    if (!p) continue;
    const grow = 1 + splash.t * 1.5;
    for (let ring = 0; ring < 3; ring += 1) {
      ctx.strokeStyle = "rgba(190,242,255," + Math.max(0, 0.85 - splash.t * 0.3 - ring * 0.18) + ")";
      ctx.lineWidth = clamp(7 * p.scale, 1.5, 8);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, clamp((70 + ring * 58) * grow * p.scale, 8, 330), clamp((24 + ring * 19) * grow * p.scale, 3, 110), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(240,253,255,0.5)";
    for (let i = 0; i < 12; i += 1) {
      const angle = hash2(i, 77) * Math.PI * 2;
      const mist = view.project(
        splash.x + Math.cos(angle) * (40 + splash.t * 90),
        splash.y + Math.sin(angle) * (40 + splash.t * 90),
        splash.z + 26 + hash2(i, 78) * 55,
      );
      if (!mist) continue;
      ctx.beginPath();
      ctx.arc(mist.x, mist.y, clamp(30 * mist.scale, 4, 46), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.lineCap = "round";
  const drops = state.dropParticles
    .map((particle) => ({ particle, p: view.project(particle.x, particle.y, particle.z) }))
    .filter((item) => item.p)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { particle, p } of drops) {
    const tail = view.project(particle.x, particle.y, particle.z + 21);
    if (!tail) continue;
    ctx.strokeStyle = particle.life < 0.35 ? "rgba(125,211,252,0.92)" : "rgba(2,132,199,0.88)";
    ctx.lineWidth = clamp(6.2 * p.scale, 1.1, 8);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.fillStyle = "rgba(224,242,254,0.95)";
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(3.6 * p.scale, 0.8, 5), 0, Math.PI * 2);
    ctx.fill();
  }

  for (const particle of state.spray) {
    const p = view.project(particle.x, particle.y, particle.z);
    if (!p) continue;
    const fade = clamp(1 - particle.life / particle.maxLife, 0, 1);
    ctx.fillStyle = "rgba(240,253,255," + (0.28 + fade * 0.62) + ")";
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp((4 + fade * 6) * p.scale, 1, 10), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlaneShadow(ctx, view, state) {
  const plane = state.plane;
  const groundZ = Math.max(terrainHeight(plane.x, plane.y), WORLD.waterLevel);
  const p = view.project(plane.x, plane.y, groundZ + 2);
  if (!p) return;
  const altitude = Math.max(0, plane.z - groundZ);
  const size = clamp(74 * p.scale * (1 - Math.min(0.55, altitude / 900)), 8, 120);
  ctx.fillStyle = "rgba(4,40,50," + clamp(0.34 - altitude / 1600, 0.08, 0.34) + ")";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size, size * 0.24, -plane.bank * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

export function drawChasePlane(ctx, view, state) {
  const plane = state.plane;
  const span = clamp(view.w * 0.43, 300, 570);
  const s = span / 520;
  const x = view.cx - Math.sin(plane.bank) * 46;
  const y = view.h * 0.655 - plane.pitch * 62 + Math.sin(state.time * 2.1) * 2.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(plane.bank * 0.82);
  ctx.scale(s, s);

  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.beginPath();
  ctx.ellipse(0, -118, 58, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(38,50,56,0.55)";
  ctx.lineWidth = 5;
  for (let i = 0; i < 3; i += 1) {
    const angle = plane.prop + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * -54, -118 + Math.sin(angle) * 13);
    ctx.lineTo(Math.cos(angle) * 54, -118 + Math.sin(angle) * -13);
    ctx.stroke();
  }

  for (const side of [-1, 1]) {
    ctx.fillStyle = PALETTE.planeWhite;
    ctx.strokeStyle = "rgba(90,110,120,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 24, -52);
    ctx.lineTo(side * 258, -18);
    ctx.quadraticCurveTo(side * 272, -8, side * 258, 8);
    ctx.lineTo(side * 34, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.moveTo(side * 196, -29);
    ctx.lineTo(side * 258, -18);
    ctx.quadraticCurveTo(side * 272, -8, side * 258, 8);
    ctx.lineTo(side * 196, 17);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(120,140,150,0.65)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(side * 58, -42);
    ctx.lineTo(side * 190, -22);
    ctx.moveTo(side * 58, 18);
    ctx.lineTo(side * 190, 8);
    ctx.stroke();
    ctx.fillStyle = "#263238";
    ctx.font = "900 25px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(side < 0 ? "EMBER" : "LINE", side * 122, -3);

    ctx.strokeStyle = "#78909c";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(side * 92, 18);
    ctx.lineTo(side * 104, 72);
    ctx.moveTo(side * 150, 12);
    ctx.lineTo(side * 108, 72);
    ctx.stroke();
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.ellipse(side * 106, 88, 25, 58, side * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(side * 106, 66, 20, 30, side * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }

  const body = ctx.createLinearGradient(-42, 0, 42, 0);
  body.addColorStop(0, "#cfd8dc");
  body.addColorStop(0.35, "#ffffff");
  body.addColorStop(0.72, "#eceff1");
  body.addColorStop(1, "#b0bec5");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -132);
  ctx.quadraticCurveTo(40, -104, 42, -38);
  ctx.quadraticCurveTo(40, 58, 24, 126);
  ctx.quadraticCurveTo(10, 148, 0, 150);
  ctx.quadraticCurveTo(-10, 148, -24, 126);
  ctx.quadraticCurveTo(-40, 58, -42, -38);
  ctx.quadraticCurveTo(-40, -104, 0, -132);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,110,120,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = PALETTE.planeRed;
  ctx.beginPath();
  ctx.moveTo(-42, -6);
  ctx.quadraticCurveTo(0, 12, 42, -6);
  ctx.lineTo(39, 34);
  ctx.quadraticCurveTo(0, 50, -39, 34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#4fc3f7";
  ctx.beginPath();
  ctx.ellipse(0, -78, 27, 39, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-9, -92, 9, 19, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#37474f";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, -78, 27, 39, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#263238";
  ctx.beginPath();
  ctx.ellipse(0, 66, 25, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  const tankHeight = 74 * clamp(state.tank / 100, 0, 1);
  ctx.fillStyle = "#039be5";
  ctx.beginPath();
  ctx.roundRect(-18, 104 - tankHeight, 36, tankHeight, 12);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 16px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(Math.round(state.tank) + "%", 0, 60);

  for (const side of [-1, 1]) {
    ctx.fillStyle = PALETTE.planeWhite;
    ctx.beginPath();
    ctx.moveTo(side * 14, 104);
    ctx.lineTo(side * 112, 126);
    ctx.quadraticCurveTo(side * 120, 138, side * 104, 144);
    ctx.lineTo(side * 18, 140);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.moveTo(side * 76, 118);
    ctx.lineTo(side * 112, 126);
    ctx.quadraticCurveTo(side * 120, 138, side * 104, 144);
    ctx.lineTo(side * 76, 139);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.planeRed;
  ctx.beginPath();
  ctx.moveTo(0, 58);
  ctx.quadraticCurveTo(15, 92, 11, 146);
  ctx.lineTo(-11, 146);
  ctx.quadraticCurveTo(-15, 92, 0, 58);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 19px system-ui, sans-serif";
  ctx.fillText("9", 0, 116);

  if (state.scooping) {
    ctx.strokeStyle = "rgba(240,253,255,0.92)";
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) {
        ctx.lineWidth = 5 - i * 0.7;
        ctx.beginPath();
        ctx.moveTo(side * 106, 132);
        ctx.quadraticCurveTo(side * (150 + i * 24), 178 + i * 8, side * (205 + i * 34), 226 + i * 15);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function gauge(ctx, x, y, radius, label, value, min, max, unit) {
  ctx.fillStyle = "#10222c";
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#cfd8dc";
  ctx.lineWidth = 3;
  ctx.stroke();
  for (let i = 0; i <= 10; i += 1) {
    const angle = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i > 8 ? "#ff8a80" : "#eceff1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * radius * 0.78, y + Math.sin(angle) * radius * 0.78);
    ctx.lineTo(x + Math.cos(angle) * radius * 0.9, y + Math.sin(angle) * radius * 0.9);
    ctx.stroke();
  }
  const t = clamp((value - min) / (max - min), 0, 1);
  const needle = Math.PI * 0.75 + t * Math.PI * 1.5;
  ctx.strokeStyle = "#ffb300";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(needle) * radius * 0.72, y + Math.sin(needle) * radius * 0.72);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "800 " + Math.max(11, radius * 0.28) + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, x, y + radius * 0.48);
  ctx.font = "700 " + Math.max(10, radius * 0.24) + "px system-ui, sans-serif";
  ctx.fillStyle = "#b0bec5";
  ctx.fillText(unit, x, y + radius * 0.72);
}

export function drawCockpit(ctx, view, state) {
  const { w, h } = view;
  const plane = state.plane;
  ctx.save();
  ctx.translate(view.cx, view.cy);
  ctx.rotate(plane.bank * 0.22);
  ctx.translate(-view.cx, -view.cy);

  ctx.fillStyle = PALETTE.planeRed;
  ctx.beginPath();
  ctx.moveTo(w * 0.36, h);
  ctx.quadraticCurveTo(w * 0.42, h * 0.72, w * 0.5, h * 0.7);
  ctx.quadraticCurveTo(w * 0.58, h * 0.72, w * 0.64, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.73, w * 0.055, h * 0.025, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(38,50,56,0.34)";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.7, w * 0.19, h * 0.2, 0, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();

  const dashY = h * 0.76;
  const dash = ctx.createLinearGradient(0, dashY, 0, h);
  dash.addColorStop(0, "#29434f");
  dash.addColorStop(1, "#0d202a");
  ctx.fillStyle = dash;
  ctx.beginPath();
  ctx.moveTo(-30, h + 10);
  ctx.lineTo(-10, dashY + 34);
  ctx.quadraticCurveTo(w * 0.5, dashY - 58, w + 10, dashY + 34);
  ctx.lineTo(w + 30, h + 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#162f3a";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.082, 0);
  ctx.lineTo(w * 0.142, dashY + 20);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w * 0.918, 0);
  ctx.lineTo(w * 0.858, dashY + 20);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.055);
  // Pillar trim, rivets and a centre post line so the frame reads as a
  // built cockpit instead of two flat slabs.
  ctx.strokeStyle = "rgba(255,255,255,0.34)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.082, 0);
  ctx.lineTo(w * 0.142, dashY + 20);
  ctx.moveTo(w * 0.918, 0);
  ctx.lineTo(w * 0.858, dashY + 20);
  ctx.stroke();
  ctx.fillStyle = "rgba(207,216,220,0.85)";
  for (let i = 0; i < 7; i += 1) {
    const t = i / 6;
    const ry = h * 0.1 + t * h * 0.58;
    ctx.beginPath();
    ctx.arc(w * (0.062 + t * 0.048), ry, 3, 0, Math.PI * 2);
    ctx.arc(w * (0.938 - t * 0.048), ry, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(22,47,58,0.55)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.055);
  ctx.lineTo(w * 0.5, h * 0.16);
  ctx.stroke();

  const gaugeY = h * 0.872;
  const radius = clamp(h * 0.072, 38, 58);
  gauge(ctx, w * 0.3, gaugeY, radius, "SPEED", plane.speed * 1.94, 0, 340, "KT");
  gauge(ctx, w * 0.42, gaugeY - 4, radius * 1.08, "ALT", plane.z * 3.28, 0, 3200, "FT");
  gauge(ctx, w * 0.58, gaugeY - 4, radius * 1.08, "TANK", state.tank, 0, 100, "% WATER");
  gauge(ctx, w * 0.7, gaugeY, radius, "CLIMB", plane.verticalSpeed * 196, -2000, 2000, "FT/MIN");

  const lights = [
    ["TANK FULL", state.tank >= 99, "#69f0ae"],
    ["SCOOP", state.scooping, "#4fc3f7"],
    ["FIRE", state.fires.some((fire) => !fire.out), "#ff5252"],
    ["LOW", plane.z < 70, "#ffb300"],
  ];
  lights.forEach(([label, lit, color], index) => {
    const lx = w * 0.5 + (index - 1.5) * 104;
    const ly = h * 0.775;
    ctx.fillStyle = lit ? color : "#263238";
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(lx - 46, ly - 14, 92, 28, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = lit ? "#10222c" : "#78909c";
    ctx.font = "900 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, lx, ly + 5);
  });

  // Yoke sits low and narrow between the ALT and TANK gauges so it never
  // covers a dial; the nameplate is a pill fully inside the frame.
  ctx.strokeStyle = "#90a4ae";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 1.045, w * 0.062, Math.PI * 1.14, Math.PI * 1.86);
  ctx.stroke();
  ctx.fillStyle = "rgba(6,42,56,0.9)";
  ctx.beginPath();
  ctx.roundRect(w * 0.5 - 128, h * 0.945, 256, 30, 9);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#eceff1";
  ctx.font = "900 16px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("EMBERLINE · PINEFALL 9", w * 0.5, h * 0.945 + 20);
  ctx.restore();
}

export function drawScene(ctx, state, w, h) {
  const view = makeView(state, w, h);
  drawSky(ctx, view, state);
  drawTerrain(ctx, view, state);
  drawGroundLines(ctx, view, state);
  drawAimMarker(ctx, view, state);
  drawPlaneShadow(ctx, view, state);
  drawBillboards(ctx, view, state);
  drawWaterEffects(ctx, view, state);
  drawRingLabels(ctx, view, state);
  if (view.cockpit) drawCockpit(ctx, view, state);
  else drawChasePlane(ctx, view, state);

  if (state.plane.speed > 152 && state.phase === "play") {
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 18; i += 1) {
      const edge = hash2(i, Math.floor(state.time * 9));
      const x = edge < 0.5 ? edge * w * 0.32 : w - (edge - 0.5) * w * 0.64;
      const y = hash2(i, 44) * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (x < w / 2 ? -46 : 46), y + 12);
      ctx.stroke();
    }
  }
  if (state.damageFlash > 0) {
    ctx.strokeStyle = "rgba(255,40,40," + state.damageFlash * 0.75 + ")";
    ctx.lineWidth = 26;
    ctx.strokeRect(0, 0, w, h);
  }
  return view;
}

export function bearingTo(state, x, y) {
  return Math.atan2(x - state.plane.x, y - state.plane.y);
}

export function angleOffNose(state, x, y) {
  return wrapAngle(bearingTo(state, x, y) - state.plane.heading);
}
