// Flight instruments and mission HUD: heading tape, speed and altitude,
// score, fires-out progress, water tank, town health, wind, minimap,
// target marker and the title / pause / help / end overlays.

import { WORLD, PALETTE, HELP_LINES, clamp, headingDegrees, compassPoint, formatClock } from "./config.js";
import { firesOut, targetFire } from "./game.js";
import { terrainHeight } from "./world.js";
import { angleOffNose } from "./render.js";

function panel(ctx, x, y, w, h, radius) {
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius || 13);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, value, x, y, size, color, align, weight) {
  ctx.font = (weight || 800) + " " + size + "px system-ui, sans-serif";
  ctx.textAlign = align || "left";
  ctx.fillStyle = color || "#ffffff";
  ctx.fillText(value, x, y);
}

function flameIcon(ctx, x, y, size, out) {
  ctx.fillStyle = out ? "#546e7a" : PALETTE.flameOuter;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x + size * 0.72, y - size * 0.15, x + size * 0.48, y + size * 0.55);
  ctx.quadraticCurveTo(x, y + size * 0.95, x - size * 0.48, y + size * 0.55);
  ctx.quadraticCurveTo(x - size * 0.72, y - size * 0.15, x, y - size);
  ctx.fill();
  if (!out) {
    ctx.fillStyle = PALETTE.flameCore;
    ctx.beginPath();
    ctx.arc(x, y + size * 0.28, size * 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = "#b0bec5";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - size * 0.42, y + size * 0.1);
    ctx.lineTo(x - size * 0.1, y + size * 0.48);
    ctx.lineTo(x + size * 0.5, y - size * 0.42);
    ctx.stroke();
  }
}

function bar(ctx, x, y, w, h, fraction, color, back) {
  ctx.fillStyle = back || "rgba(255,255,255,0.2)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  const filled = clamp(fraction, 0, 1) * w;
  if (filled > 3) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, filled, h, h / 2);
    ctx.fill();
  }
}

function drawHeadingTape(ctx, state, w) {
  const tapeW = Math.min(380, w * 0.34);
  const x = w / 2 - tapeW / 2;
  panel(ctx, x, 12, tapeW, 56, 13);
  const heading = headingDegrees(state.plane.heading);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 6, 16, tapeW - 12, 48, 9);
  ctx.clip();
  for (let deg = 0; deg < 360; deg += 10) {
    let offset = deg - heading;
    if (offset > 180) offset -= 360;
    if (offset < -180) offset += 360;
    if (Math.abs(offset) > 72) continue;
    const tx = w / 2 + offset * (tapeW / 150);
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? "#ffffff" : "rgba(255,255,255,0.55)";
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(tx, 20);
    ctx.lineTo(tx, major ? 34 : 29);
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S" : deg === 270 ? "W" : String(deg / 10).padStart(2, "0");
      text(ctx, label, tx, 52, 15, deg % 90 === 0 ? PALETTE.accent : "#ffffff", "center", 900);
    }
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.accent;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, 12);
  ctx.lineTo(w / 2 + 9, 12);
  ctx.lineTo(w / 2, 25);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(6,42,56,0.78)";
  ctx.beginPath();
  ctx.roundRect(w / 2 - 52, 70, 104, 24, 8);
  ctx.fill();
  text(ctx, String(heading).padStart(3, "0") + "° " + compassPoint(state.plane.heading), w / 2, 87, 16, "#ffffff", "center", 900);
}

function drawMinimap(ctx, state, w, h) {
  const size = clamp(Math.min(w, h) * 0.27, 148, 202);
  const x = w - size - 16;
  const y = h - size - 16;
  panel(ctx, x - 7, y - 7, size + 14, size + 14, 15);
  const toMap = (wx, wy) => ({
    x: x + ((wx + 2250) / 4500) * size,
    y: y + size - ((wy + 2250) / 4500) * size,
  });
  ctx.fillStyle = "#2e7d4f";
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 10);
  ctx.fill();
  const lake = toMap(WORLD.lake.x, WORLD.lake.y);
  ctx.fillStyle = PALETTE.water;
  ctx.beginPath();
  ctx.ellipse(lake.x, lake.y, (WORLD.lake.rx / 4500) * size, (WORLD.lake.ry / 4500) * size, 0, 0, Math.PI * 2);
  ctx.fill();
  const town = toMap(WORLD.town.x, WORLD.town.y);
  ctx.fillStyle = "#d7b98a";
  ctx.beginPath();
  ctx.arc(town.x, town.y, (WORLD.town.radius / 4500) * size, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5d4037";
  for (const house of state.scenery.houses.slice(0, 40)) {
    const p = toMap(house.x, house.y);
    ctx.fillRect(p.x - 1.6, p.y - 1.6, 3.2, 3.2);
  }
  text(ctx, "LAKE", lake.x, lake.y + 4, 10, "#e0f7fa", "center", 900);
  // Town label rides on a dark pill inside the town disc's lower edge so it
  // never collides with fire icons or the minimap border.
  const townRadiusPx = (WORLD.town.radius / 4500) * size;
  ctx.fillStyle = "rgba(6,42,56,0.88)";
  ctx.beginPath();
  ctx.roundRect(town.x - 34, town.y + townRadiusPx - 17, 68, 17, 6);
  ctx.fill();
  text(ctx, "PINEFALL", town.x, town.y + townRadiusPx - 4.5, 10, "#ffffff", "center", 900);
  const target = targetFire(state);
  for (const fire of state.fires) {
    const p = toMap(fire.x, fire.y);
    if (fire.out) {
      ctx.fillStyle = "#90a4ae";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      flameIcon(ctx, p.x, p.y, target && fire.id === target.id ? 10 : 8, false);
      if (target && fire.id === target.id) {
        ctx.strokeStyle = PALETTE.cyan;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 14 + Math.sin(state.time * 5) * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  const plane = toMap(state.plane.x, state.plane.y);
  ctx.save();
  ctx.translate(plane.x, plane.y);
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = PALETTE.planeRed;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  text(ctx, "N ↑", x + size - 4, y + 15, 11, "#ffffff", "right", 900);
}

function drawTargetMarker(ctx, state, view, w, h, ui) {
  const fire = targetFire(state);
  if (!fire || state.phase !== "play" || state.dropping) return;
  const dist = Math.round(Math.hypot(fire.x - state.plane.x, fire.y - state.plane.y));
  const raw = view.project(fire.x, fire.y, terrainHeight(fire.x, fire.y) + 215);
  const p = raw ? { x: raw.x / ui, y: raw.y / ui } : null;
  const onScreen = p && p.x > 70 && p.x < w - 70 && p.y > 105 && p.y < h - 120;
  if (onScreen) {
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 17);
    ctx.lineTo(p.x + 14, p.y);
    ctx.lineTo(p.x, p.y + 17);
    ctx.lineTo(p.x - 14, p.y);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = PALETTE.cyan;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
    ctx.fill();
    const label = fire.name + " · " + dist + " m";
    ctx.font = "900 15px system-ui, sans-serif";
    const labelW = ctx.measureText(label).width + 20;
    ctx.fillStyle = "rgba(6,42,56,0.82)";
    ctx.beginPath();
    ctx.roundRect(p.x - labelW / 2, p.y - 52, labelW, 27, 8);
    ctx.fill();
    text(ctx, label, p.x, p.y - 33, 15, "#ffffff", "center", 900);
    return;
  }
  const off = angleOffNose(state, fire.x, fire.y);
  const ax = clamp(w / 2 + Math.sin(off) * w * 0.42, 54, w - 54);
  const ay = Math.abs(off) > 2.4 ? h - 150 : h * 0.42;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(clamp(off, -1.5, 1.5));
  ctx.fillStyle = PALETTE.accent;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(15, 12);
  ctx.lineTo(0, 4);
  ctx.lineTo(-15, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, fire.name + " " + dist + "m", ax, ay + 38, 14, "#ffffff", "center", 900);
}

function easeOutBack(t) {
  const c = 1.9;
  const u = clamp(t, 0, 1) - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

// Rising score popups anchored at the reward's world position, with a
// size-pop on entry so knockdowns land with a visible thump.
function drawScorePopups(ctx, state, view, w, h, ui) {
  for (const popup of state.scorePopups) {
    const raw = view.project(popup.x, popup.y, popup.z + popup.t * 62);
    if (!raw) continue;
    const x = clamp(raw.x / ui, 150, w - 150);
    const y = clamp(raw.y / ui, 120, h - 90);
    const pop = easeOutBack(popup.t / 0.24);
    const fade = clamp((popup.life - popup.t) / 0.45, 0, 1);
    const size = 34 * popup.scale * pop;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(x, y);
    ctx.rotate(Math.sin(popup.t * 3.2) * 0.018);
    ctx.font = "900 " + size + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = Math.max(4, size * 0.16);
    ctx.strokeStyle = "rgba(6,42,56,0.92)";
    ctx.strokeText(popup.text, 0, 0);
    ctx.fillStyle = popup.color;
    ctx.fillText(popup.text, 0, 0);
    if (popup.sub) {
      const subSize = 16 * popup.scale * Math.min(1, pop);
      ctx.font = "900 " + subSize + "px system-ui, sans-serif";
      ctx.lineWidth = 4;
      ctx.strokeText(popup.sub, 0, size * 0.72);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(popup.sub, 0, size * 0.72);
    }
    ctx.restore();
  }
}

export function drawHud(ctx, state, view, w, h) {
  if (state.phase === "title") return;
  // Small windows scale the whole HUD down instead of letting panels
  // collide: below 1000 px wide the layout is the 1280x800 one, shrunk.
  const ui = w < 1000 || h < 620 ? clamp(Math.min(w / 1280, h / 800), 0.55, 1) : 1;
  ctx.save();
  ctx.scale(ui, ui);
  drawHudScaled(ctx, state, view, w / ui, h / ui, ui);
  ctx.restore();
}

function drawHudScaled(ctx, state, view, w, h, ui) {
  const plane = state.plane;
  const out = firesOut(state);

  panel(ctx, 16, 14, 262, 96);
  text(ctx, "SCORE", 32, 40, 14, "#b0bec5", "left", 900);
  text(ctx, state.score.toLocaleString("en-US"), 32, 72, 34, "#ffffff", "left", 900);
  if (state.combo > 1) {
    const flare = state.comboFlare ? easeOutBack(state.comboFlare.t / 0.26) : 1;
    const comboSize = 18.5 * flare;
    text(ctx, "COMBO ×" + state.combo, 160, 42, comboSize, PALETTE.accent, "left", 900);
    bar(ctx, 160, 50, 100, 7, state.comboTimer / 55, PALETTE.accent, "rgba(255,255,255,0.22)");
  }
  text(ctx, "FIRES OUT " + out + " / 8", 32, 98, 17, out === 8 ? PALETTE.good : "#ffcc80", "left", 900);
  state.fires.forEach((fire, index) => {
    flameIcon(ctx, 168 + index * 13.5, 92, 7.5, fire.out);
  });

  drawHeadingTape(ctx, state, w);
  const fire = targetFire(state);
  // Keep the scoop objective until the tank is genuinely drop-worthy, so a
  // half-filled tank never lures the player into a weak drop.
  const tankReady = state.tank >= 70;
  const objective = !tankReady
    ? "OBJECTIVE: SKIM THE LAKE TO SCOOP"
    : fire
      ? "OBJECTIVE: DROP ON " + fire.name
      : "OBJECTIVE: PINEFALL IS SAFE";
  ctx.font = "900 15px system-ui, sans-serif";
  const objectiveW = ctx.measureText(objective).width + 30;
  panel(ctx, w / 2 - objectiveW / 2, 100, objectiveW, 32, 10);
  text(ctx, objective, w / 2, 122, 15, !tankReady ? "#81d4fa" : PALETTE.cyan, "center", 900);

  panel(ctx, w - 278, 14, 262, 96);
  text(ctx, "TIME", w - 262, 40, 14, "#b0bec5", "left", 900);
  text(ctx, formatClock(state.timeLeft), w - 262, 72, 34, state.timeLeft < 60 ? PALETTE.danger : "#ffffff", "left", 900);
  text(ctx, "TOWN HP", w - 150, 40, 14, "#b0bec5", "left", 900);
  text(ctx, Math.round(state.townHp) + "%", w - 150, 72, 30, state.townHp < 34 ? PALETTE.danger : PALETTE.good, "left", 900);
  bar(ctx, w - 262, 86, 230, 13, state.townHp / 100, state.townHp < 34 ? PALETTE.danger : PALETTE.good);

  const windSpeed = Math.hypot(state.wind.x, state.wind.y);
  const windDeg = Math.round(((Math.atan2(state.wind.x, state.wind.y) * 180) / Math.PI + 360) % 360);
  panel(ctx, w - 278, 116, 196, 30, 9);
  text(ctx, "WIND → " + windDeg + "° · " + Math.round(windSpeed * 1.94) + " kt", w - 262, 137, 15, "#ffffff", "left", 900);

  const sideY = h * 0.37;
  panel(ctx, 16, sideY, 104, 128);
  text(ctx, "SPEED", 68, sideY + 26, 13, "#b0bec5", "center", 900);
  text(ctx, String(Math.round(plane.speed * 1.94)), 68, sideY + 64, 36, "#ffffff", "center", 900);
  text(ctx, "KNOTS", 68, sideY + 86, 12, "#b0bec5", "center", 900);
  bar(ctx, 30, sideY + 98, 76, 10, plane.throttle, PALETTE.accent);
  text(ctx, "THR " + Math.round(plane.throttle * 100) + "%", 68, sideY + 124, 12, "#ffffff", "center", 800);

  panel(ctx, w - 120, sideY, 104, 128);
  text(ctx, "ALTITUDE", w - 68, sideY + 26, 13, "#b0bec5", "center", 900);
  text(ctx, String(Math.round(plane.z * 3.28)), w - 68, sideY + 64, 34, plane.z < 70 ? PALETTE.accent : "#ffffff", "center", 900);
  text(ctx, "FEET", w - 68, sideY + 86, 12, "#b0bec5", "center", 900);
  const climb = Math.round(plane.verticalSpeed * 196);
  text(ctx, (climb >= 0 ? "▲ " : "▼ ") + Math.abs(climb), w - 68, sideY + 110, 16, climb >= 0 ? PALETTE.good : "#ffcc80", "center", 900);
  text(ctx, "FT/MIN", w - 68, sideY + 126, 11, "#b0bec5", "center", 800);

  panel(ctx, 16, h - 112, 300, 96);
  text(ctx, "WATER TANK", 34, h - 82, 16, "#b0bec5", "left", 900);
  text(ctx, Math.round(state.tank) + "%", 298, h - 78, 30, state.tank >= 99 ? PALETTE.good : "#81d4fa", "right", 900);
  bar(ctx, 34, h - 68, 264, 24, state.tank / 100, state.scooping ? "#4fc3f7" : "#039be5", "rgba(255,255,255,0.18)");
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(34 + i * 66, h - 68);
    ctx.lineTo(34 + i * 66, h - 44);
    ctx.stroke();
  }
  const tankHint = state.scooping
    ? "SCOOPING… HOLD HER LOW"
    : state.tank >= 99
      ? "FULL — SPACE TO DROP ON THE RING"
      : state.tank >= 70
        ? "READY — SPACE DROPS ON THE RING"
        : state.tank >= 8
          ? "KEEP SKIMMING — FILL FIRST"
          : "EMPTY — SKIM THE LAKE BETWEEN BUOYS";
  text(ctx, tankHint, 34, h - 26, 14, state.scooping ? PALETTE.good : "#ffffff", "left", 900);

  drawMinimap(ctx, state, w, h);
  drawTargetMarker(ctx, state, view, w, h, ui);
  drawScorePopups(ctx, state, view, w, h, ui);

  if (plane.speed < 54 && state.phase === "play") {
    text(ctx, "⚠ STALL — NOSE DOWN, ADD POWER", w / 2, h * 0.3, 24, PALETTE.danger, "center", 900);
  } else if (plane.z < 55 && !state.scooping && state.phase === "play") {
    text(ctx, "⚠ LOW ALTITUDE", w / 2, h * 0.3, 22, PALETTE.accent, "center", 900);
  }

  if (state.hullDamage > 0) {
    panel(ctx, 16, h - 148, 196, 30, 9);
    text(ctx, "HULL DAMAGE " + state.hullDamage + "%", 30, h - 128, 14, PALETTE.danger, "left", 900);
  }
  if (state.banner) {
    const pop = easeOutBack(state.banner.t / 0.3);
    ctx.globalAlpha = clamp(1.6 - state.banner.t * 0.55, 0, 1);
    ctx.font = "900 " + 46 * pop + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "rgba(6,42,56,0.9)";
    ctx.strokeText(state.banner.text, w / 2, h * 0.24);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(state.banner.text, w / 2, h * 0.24);
    ctx.globalAlpha = 1;
  }
  if (state.message) {
    const alpha = clamp(1.4 - Math.max(0, state.message.t - 2.2), 0, 1);
    ctx.globalAlpha = alpha;
    ctx.font = "900 31px system-ui, sans-serif";
    const titleW = ctx.measureText(state.message.text).width;
    ctx.font = "700 16px system-ui, sans-serif";
    const subW = state.message.sub ? ctx.measureText(state.message.sub).width : 0;
    const messageW = Math.max(titleW, subW, 260) + 48;
    panel(ctx, w / 2 - messageW / 2, h * 0.175, messageW, state.message.sub ? 76 : 54, 14);
    text(ctx, state.message.text, w / 2, h * 0.175 + 38, 31, state.message.color, "center", 900);
    if (state.message.sub) text(ctx, state.message.sub, w / 2, h * 0.175 + 64, 16, "#eceff1", "center", 700);
    ctx.globalAlpha = 1;
  }

  if (state.cameraMode === "cockpit") return;
  const hint = "Mouse steer · Space DROP · C cockpit · P pause · H help";
  ctx.font = "700 14px system-ui, sans-serif";
  const hintW = ctx.measureText(hint).width + 28;
  panel(ctx, w / 2 - hintW / 2, h - 42, hintW, 30, 10);
  text(ctx, hint, w / 2, h - 21, 14, "#eceff1", "center", 700);
}

function overlayPanel(ctx, w, h, width, height) {
  ctx.fillStyle = "rgba(4,32,44,0.42)";
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - width / 2, h / 2 - height / 2, width, height, 22);
  return { x: w / 2 - width / 2, y: h / 2 - height / 2 };
}

export function drawOverlays(ctx, state, w, h) {
  const ui = w < 1000 || h < 620 ? clamp(Math.min(w / 1280, h / 800), 0.55, 1) : 1;
  ctx.save();
  ctx.scale(ui, ui);
  drawOverlaysScaled(ctx, state, w / ui, h / ui);
  ctx.restore();
}

function drawOverlaysScaled(ctx, state, w, h) {
  if (state.phase === "title") {
    const width = Math.min(620, w * 0.56);
    const x = Math.max(28, w * 0.055);
    const y = h * 0.14;
    panel(ctx, x, y, width, Math.min(500, h * 0.74), 24);
    text(ctx, "EMBERLINE", x + 38, y + 78, 64, "#ffffff", "left", 900);
    text(ctx, "Scoop. Drop. Save Pinefall.", x + 40, y + 116, 25, PALETTE.accent, "left", 900);
    const lines = [
      "Eight wildfires are closing on the town of Pinefall.",
      "Skim the lake between the orange buoys to fill your tank,",
      "then drop the water column onto each cyan target ring.",
      "Wind pushes every drop. Fires grow. The town is counting on you.",
    ];
    lines.forEach((line, index) => text(ctx, line, x + 40, y + 158 + index * 27, 18, "#eceff1", "left", 600));
    HELP_LINES.forEach((line, index) => text(ctx, line, x + 40, y + 292 + index * 26, 16, "#b0bec5", "left", 700));
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.roundRect(x + 40, y + 382, 300, 56, 15);
    ctx.fill();
    text(ctx, "▶  CLICK OR PRESS ENTER", x + 190, y + 418, 20, "#ffffff", "center", 900);
    return;
  }
  if (state.phase === "pause" || state.phase === "help") {
    const origin = overlayPanel(ctx, w, h, 620, 430);
    text(ctx, state.phase === "pause" ? "PAUSED" : "HOW TO FLY", w / 2, origin.y + 72, 44, "#ffffff", "center", 900);
    const lines = [
      "Mouse steers the bomber; A/D bank, W/S climb and dive.",
      "+ / − set throttle, Shift boosts, C swaps chase and cockpit.",
      "Skim the lake low and fast between the buoys to scoop.",
      "Space drops the whole tank — lead the ring, mind the wind.",
      "Fires nearest Pinefall drain Town HP fastest. Put them out first.",
      "Chain quick knockdowns for combo points. Finish with town",
      "health and time to spare for an S grade.",
      "",
      "P resume · H help · M mute · R new sortie",
    ];
    lines.forEach((line, index) => text(ctx, line, w / 2, origin.y + 126 + index * 30, 18, "#eceff1", "center", 650));
    return;
  }
  if (state.phase === "won" || state.phase === "lost") {
    const origin = overlayPanel(ctx, w, h, 680, 470);
    const won = state.phase === "won";
    text(ctx, won ? "PINEFALL IS SAFE!" : "THE VALLEY BURNS", w / 2, origin.y + 78, 46, won ? PALETTE.good : PALETTE.danger, "center", 900);
    if (won) {
      ctx.fillStyle = PALETTE.accent;
      ctx.beginPath();
      ctx.arc(w / 2, origin.y + 168, 54, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, state.grade, w / 2, origin.y + 190, 64, "#263238", "center", 900);
    }
    text(ctx, "SCORE  " + state.score.toLocaleString("en-US"), w / 2, origin.y + (won ? 268 : 170), 34, "#ffffff", "center", 900);
    const stats = [
      "Fires out " + firesOut(state) + " / 8   ·   Town HP " + Math.round(state.townHp) + "%",
      "Drops " + state.drops + "   ·   Hits " + state.hits + "   ·   Time left " + formatClock(state.timeLeft),
    ];
    stats.forEach((line, index) => text(ctx, line, w / 2, origin.y + (won ? 312 : 216) + index * 32, 19, "#eceff1", "center", 700));
    ctx.font = "600 16px system-ui, sans-serif";
    const words = state.endReason.split(" ");
    let line = "";
    let lineY = origin.y + (won ? 382 : 292);
    for (const word of words) {
      if (ctx.measureText(line + word).width > 560) {
        text(ctx, line.trim(), w / 2, lineY, 16, "#b0bec5", "center", 600);
        line = "";
        lineY += 24;
      }
      line += word + " ";
    }
    if (line.trim()) text(ctx, line.trim(), w / 2, lineY, 16, "#b0bec5", "center", 600);
    ctx.fillStyle = PALETTE.planeRed;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 170, origin.y + 398, 340, 52, 14);
    ctx.fill();
    text(ctx, "R — FLY ANOTHER SORTIE", w / 2, origin.y + 432, 19, "#ffffff", "center", 900);
  }
}
