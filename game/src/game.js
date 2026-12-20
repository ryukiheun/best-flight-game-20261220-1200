// EMBERLINE mission logic: flight, scooping, water drops, spreading fires,
// town damage, scoring and the staged scenes used for screenshots.

import { WORLD, PLANE, FIRE_SPOTS, clamp, wrapAngle } from "./config.js";
import { buildScenery, terrainHeight, isWater, townDistance } from "./world.js";
import { makeRng } from "./random.js";

export function createGame(seed) {
  const state = {
    seed,
    scenery: buildScenery(seed),
    rng: makeRng(seed * 31 + 7),
    phase: "title",
    shotMode: false,
    time: 0,
    cameraMode: "chase",
    shake: 0,
    damageFlash: 0,
    message: null,
    banner: null,
  };
  resetMission(state);
  state.phase = "title";
  stageTitleFlight(state);
  return state;
}

export function resetMission(state) {
  state.plane = {
    x: -1150,
    y: -1250,
    z: 190,
    heading: 0.32,
    bank: 0,
    pitch: 0.02,
    speed: PLANE.cruiseSpeed,
    throttle: 0.62,
    prop: 0,
    verticalSpeed: 0,
  };
  state.fires = FIRE_SPOTS.map((spot, index) => ({
    ...spot,
    id: index,
    health: spot.strength,
    maxHealth: spot.strength,
    out: false,
    steam: 0,
    flicker: index * 1.37,
  }));
  state.tank = 0;
  state.scooping = false;
  state.scoopBonusArmed = false;
  state.dropping = null;
  state.dropParticles = [];
  state.spray = [];
  state.splashes = [];
  state.scorePopups = [];
  state.steamBursts = [];
  state.shockwaves = [];
  state.ringFlash = null;
  state.comboFlare = null;
  state.hitFlash = null;
  state.hitStop = 0;
  state.slowMo = 0;
  state.pendingWin = 0;
  state.hullDamage = 0;
  state.damageCooldown = 0;
  state.score = 0;
  state.combo = 0;
  state.comboTimer = 0;
  state.lastOutAt = -999;
  state.drops = 0;
  state.hits = 0;
  state.accuracyTotal = 0;
  state.townHp = 100;
  state.timeLeft = WORLD.missionSeconds;
  state.elapsed = 0;
  state.wind = { x: 7, y: 2 };
  state.message = null;
  state.banner = null;
  state.grade = "";
  state.endReason = "";
  state.alarmAt = 0;
  state.alarmStage = 0;
  state.scoopSoundAt = 0;
}

// One wind-drift constant drives both the predicted impact marker and the
// resolved impact, so the crosshair the player aims with never lies.
export const DROP_LEAD_SECONDS = 0.55;
export const WIND_PUSH = 2.4;
export const COMBO_WINDOW_SECONDS = 55;

export function predictImpact(state) {
  const plane = state.plane;
  return {
    x: plane.x + Math.sin(plane.heading) * plane.speed * DROP_LEAD_SECONDS + state.wind.x * WIND_PUSH,
    y: plane.y + Math.cos(plane.heading) * plane.speed * DROP_LEAD_SECONDS + state.wind.y * WIND_PUSH,
  };
}

function stageTitleFlight(state) {
  state.plane.x = -620;
  state.plane.y = -820;
  state.plane.z = 230;
  state.plane.heading = 0.38;
  state.plane.bank = 0.22;
  state.tank = 72;
}

export function firesOut(state) {
  return state.fires.filter((fire) => fire.out).length;
}

export function targetFire(state) {
  let best = null;
  let bestScore = Infinity;
  for (const fire of state.fires) {
    if (fire.out) continue;
    const dx = fire.x - state.plane.x;
    const dy = fire.y - state.plane.y;
    const dist = Math.hypot(dx, dy);
    const bearing = Math.atan2(dx, dy);
    const off = Math.abs(wrapAngle(bearing - state.plane.heading));
    const score = dist + off * 900;
    if (score < bestScore) {
      bestScore = score;
      best = fire;
    }
  }
  return best;
}

export function nearestFireDistance(state) {
  const fire = targetFire(state);
  if (!fire) return 0;
  return Math.hypot(fire.x - state.plane.x, fire.y - state.plane.y);
}

function say(state, text, sub, color) {
  state.message = { text, sub: sub || "", color: color || "#ffffff", t: 0, life: 3.4 };
}

function addScore(state, points, label) {
  state.score += Math.round(points);
  if (label) say(state, label, "+" + Math.round(points) + " pts", "#ffd54f");
}

// --- Dopamine reward layer -------------------------------------------------
// Every rewarding event (knockdown, direct hit, combo chain, tank full)
// fires a rising score popup at the event's world position, a particle
// burst, a sound and, for knockdowns, hit-stop + screen shake.
//
// Hit-stop follows the indie game-feel norm: a medium hit (water connects,
// partial knockdown) freezes 65 ms at timeScale 0.05 with shake and a
// 2-frame white flash at the impact point; a finisher (fire fully out)
// freezes 110 ms. Light events (scoop start, tank full) get no hit-stop —
// anything over ~40 ms on a light hit reads as lag, not impact.
const HITSTOP_MEDIUM_SECONDS = 0.065;
const HITSTOP_FINISHER_SECONDS = 0.11;
const HIT_FLASH_SECONDS = 2 / 60; // exactly two frames at 60 fps

export function scorePopup(state, x, y, z, text, sub, color, scale) {
  state.scorePopups.push({
    x, y, z,
    text,
    sub: sub || "",
    color: color || "#ffd54f",
    scale: scale || 1,
    t: 0,
    life: 1.9,
  });
  if (state.scorePopups.length > 14) state.scorePopups.splice(0, state.scorePopups.length - 14);
}

export function knockdownBurst(state, fire, age) {
  const groundZ = terrainHeight(fire.x, fire.y);
  const steamCount = 90;
  for (let i = 0; i < steamCount; i += 1) {
    const angle = (i / steamCount) * Math.PI * 2 + state.rng() * 0.35;
    const ring = 26 + state.rng() * 95;
    const speed = 55 + state.rng() * 95;
    state.steamBursts.push({
      kind: "steam",
      x: fire.x + Math.cos(angle) * ring,
      y: fire.y + Math.sin(angle) * ring,
      z: groundZ + 14 + state.rng() * 60,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      vz: 62 + state.rng() * 88,
      size: 17 + state.rng() * 26,
      life: age || 0,
      maxLife: 1.25 + state.rng() * 0.9,
    });
  }
  for (let i = 0; i < 46; i += 1) {
    const angle = state.rng() * Math.PI * 2;
    const speed = 90 + state.rng() * 210;
    state.steamBursts.push({
      kind: "ember",
      x: fire.x + (state.rng() - 0.5) * 90,
      y: fire.y + (state.rng() - 0.5) * 90,
      z: groundZ + 22 + state.rng() * 46,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      vz: 120 + state.rng() * 190,
      size: 2.6 + state.rng() * 3.4,
      life: age || 0,
      maxLife: 0.75 + state.rng() * 0.65,
    });
  }
  state.shockwaves.push({ x: fire.x, y: fire.y, z: groundZ + 5, t: age || 0, life: 1.05 });
}

function comboFlare(state) {
  state.comboFlare = { t: 0, combo: state.combo };
}

function updateRewardFx(state, dt) {
  for (const popup of state.scorePopups) popup.t += dt;
  state.scorePopups = state.scorePopups.filter((popup) => popup.t < popup.life);
  for (const p of state.steamBursts) {
    p.life += dt;
    if (p.kind === "ember") p.vz -= 330 * dt;
    else {
      p.vz += 26 * dt;
      p.vx *= 1 - dt * 1.5;
      p.vy *= 1 - dt * 1.5;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  }
  state.steamBursts = state.steamBursts.filter((p) => p.life < p.maxLife);
  for (const wave of state.shockwaves) wave.t += dt;
  state.shockwaves = state.shockwaves.filter((wave) => wave.t < wave.life);
  if (state.comboFlare) {
    state.comboFlare.t += dt;
    if (state.comboFlare.t > 1.15) state.comboFlare = null;
  }
  if (state.ringFlash) {
    state.ringFlash.t += dt;
    if (state.ringFlash.t > 1.2) state.ringFlash = null;
  }
  if (state.hitFlash) {
    state.hitFlash.t += dt;
    if (state.hitFlash.t >= HIT_FLASH_SECONDS) state.hitFlash = null;
  }
}

function startDrop(state, audio) {
  if (state.tank < 8) {
    say(state, "TANK EMPTY", "Skim the lake low to scoop water", "#ffcc80");
    audio.alarm();
    return;
  }
  if (state.dropping) return;
  // Impact is fixed at release from the plane's position, heading and speed;
  // steering after release cannot bend the column onto the target.
  const impact = predictImpact(state);
  state.dropping = {
    t: 0,
    amount: state.tank,
    hitChecked: false,
    impactX: impact.x,
    impactY: impact.y,
    releaseX: state.plane.x,
    releaseY: state.plane.y,
  };
  state.drops += 1;
  state.tank = 0;
  state.scooping = false;
  say(state, "WATER AWAY!", "Watch the wind push the column", "#81d4fa");
  audio.drop();
}

function resolveDropImpact(state, audio) {
  const drop = state.dropping;
  if (!drop || drop.hitChecked) return;
  drop.hitChecked = true;
  const impactX = drop.impactX;
  const impactY = drop.impactY;
  let best = null;
  let bestDist = Infinity;
  for (const fire of state.fires) {
    if (fire.out) continue;
    const dist = Math.hypot(fire.x - impactX, fire.y - impactY);
    if (dist < bestDist) {
      bestDist = dist;
      best = fire;
    }
  }
  state.splashes.push({ x: impactX, y: impactY, z: terrainHeight(impactX, impactY), t: 0, big: true });
  audio.splash();
  if (!best || bestDist > 430) {
    state.combo = 0;
    state.comboTimer = 0;
    say(state, "MISSED THE FIRE", "Lead the target ring and mind the wind", "#ffcc80");
    scorePopup(state, impactX, impactY, terrainHeight(impactX, impactY) + 90, "MISS", "combo lost", "#ffcc80", 0.85);
    return;
  }
  const accuracy = clamp(1 - bestDist / 430, 0.12, 1);
  const directHit = bestDist < 135;
  state.accuracyTotal += accuracy;
  state.hits += 1;
  state.shake = Math.max(state.shake, 0.55);
  // 2-frame white flash at the impact point (medium-hit combo, with the
  // hit-stop below and the shake above). World-anchored and small, so it
  // never covers the HUD.
  state.hitFlash = { x: impactX, y: impactY, z: terrainHeight(impactX, impactY) + 40, t: 0 };
  const healthBefore = best.health;
  const power = drop.amount * (0.55 + accuracy * 1.05);
  best.health -= power;
  audio.hiss();
  if (directHit && audio.directHit) audio.directHit();
  const fireZ = terrainHeight(best.x, best.y);
  if (best.health <= 0 && !best.out) {
    best.out = true;
    best.health = 0;
    best.steam = 26;
    const quick = state.comboTimer > 0 && state.elapsed - state.lastOutAt < COMBO_WINDOW_SECONDS;
    state.combo = quick ? state.combo + 1 : 1;
    state.comboTimer = COMBO_WINDOW_SECONDS;
    state.lastOutAt = state.elapsed;
    const comboMultiplier = 1 + (state.combo - 1) * 0.35;
    const points = Math.round((820 + accuracy * 640 + (directHit ? 260 : 0)) * comboMultiplier);
    state.score += points;
    knockdownBurst(state, best, 0);
    state.ringFlash = { fireId: best.id, t: 0 };
    comboFlare(state);
    // Finisher: fire fully out — 110 ms freeze.
    state.hitStop = Math.max(state.hitStop, HITSTOP_FINISHER_SECONDS);
    scorePopup(
      state, best.x, best.y, fireZ + 150,
      "+" + points.toLocaleString("en-US") + (directHit ? "  DIRECT HIT!" : "  KNOCKDOWN!"),
      best.name + " IS OUT  ·  FIRES OUT " + firesOut(state) + " / 8" + (state.combo > 1 ? "  ·  COMBO ×" + state.combo : ""),
      directHit ? "#ffd54f" : "#69f0ae",
      directHit ? 1.3 : 1.12,
    );
    if (audio.knockdown) audio.knockdown(state.combo);
    else audio.chime();
    if (firesOut(state) >= WORLD.fireCount) {
      // Last fire: savour it — brief slow-mo and a big banner before the
      // grade screen replaces the scene. Slow-mo starts after the finisher
      // hit-stop, so it is trimmed to 0.28 s: freeze + stretch stays near
      // the old total instead of stacking into a long stall.
      state.slowMo = 0.28;
      state.pendingWin = 0.95;
      state.banner = { text: "PINEFALL IS SAFE!", t: 0 };
    }
  } else {
    const pct = clamp(Math.round((1 - best.health / best.maxHealth) * 100), 0, 100);
    // Partial-knockdown points scale with water actually dropped and aim,
    // so dribbling small tanks on a fire cannot farm score.
    const dealt = Math.min(power, healthBefore);
    const points = Math.round(dealt * (1.6 + accuracy * 2.6));
    state.score += points;
    // Medium hit: water connected but the fire survives — 65 ms freeze
    // (with the shake and 2-frame flash set above).
    state.hitStop = Math.max(state.hitStop, HITSTOP_MEDIUM_SECONDS);
    knockdownBurst(state, best, 0);
    scorePopup(
      state, best.x, best.y, fireZ + 140,
      "+" + points.toLocaleString("en-US") + (directHit ? "  DIRECT HIT!" : ""),
      best.name + " " + pct + "% OUT",
      directHit ? "#ffd54f" : "#81d4fa",
      directHit ? 1.15 : 0.95,
    );
    say(state, best.name + " " + pct + "% OUT", "+" + points + " pts — one more pass", "#81d4fa");
  }
}

function finishMission(state, won, audio) {
  if (state.phase === "won" || state.phase === "lost") return;
  if (won) {
    const timeBonus = Math.round(state.timeLeft) * 9;
    const townBonus = Math.round(state.townHp) * 14;
    const accuracy = state.drops ? state.accuracyTotal / state.drops : 0;
    state.score += timeBonus + townBonus;
    const total = state.score;
    state.grade = total > 12500 ? "S" : total > 10200 ? "A" : total > 7800 ? "B" : "C";
    state.endReason =
      "Pinefall is safe. Time bonus +" + timeBonus + " · Town bonus +" + townBonus +
      " · Drop accuracy " + Math.round(accuracy * 100) + "%";
    state.phase = "won";
    audio.chime();
  } else {
    state.grade = "—";
    state.phase = "lost";
    audio.thud();
  }
}

function spawnSpray(state, count, spread) {
  const plane = state.plane;
  const backX = plane.x - Math.sin(plane.heading) * 16;
  const backY = plane.y - Math.cos(plane.heading) * 16;
  for (let i = 0; i < count; i += 1) {
    state.spray.push({
      x: backX + (state.rng() - 0.5) * spread,
      y: backY + (state.rng() - 0.5) * spread,
      z: Math.max(WORLD.waterLevel + 1, plane.z - 7),
      vx: -Math.sin(plane.heading) * plane.speed * 0.32 + (state.rng() - 0.5) * 22,
      vy: -Math.cos(plane.heading) * plane.speed * 0.32 + (state.rng() - 0.5) * 22,
      vz: 16 + state.rng() * 30,
      life: 0,
      maxLife: 0.9 + state.rng() * 0.8,
    });
  }
  if (state.spray.length > 700) state.spray.splice(0, state.spray.length - 700);
}

function spawnDropParticles(state, dt) {
  const plane = state.plane;
  const count = Math.round(260 * dt) + 4;
  for (let i = 0; i < count; i += 1) {
    state.dropParticles.push({
      x: plane.x + (state.rng() - 0.5) * 26,
      y: plane.y + (state.rng() - 0.5) * 26,
      z: plane.z - 9,
      vx: Math.sin(plane.heading) * plane.speed * 0.86 + state.wind.x,
      vy: Math.cos(plane.heading) * plane.speed * 0.86 + state.wind.y,
      vz: -6 - state.rng() * 10,
      life: 0,
    });
  }
  if (state.dropParticles.length > 1600) {
    state.dropParticles.splice(0, state.dropParticles.length - 1600);
  }
}

function updateParticles(state, dt) {
  for (const p of state.dropParticles) {
    p.life += dt;
    p.vz -= 68 * dt;
    p.vx += state.wind.x * dt * 0.55;
    p.vy += state.wind.y * dt * 0.55;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  }
  state.dropParticles = state.dropParticles.filter(
    (p) => p.z > terrainHeight(p.x, p.y) - 4 && p.life < 4,
  );
  for (const p of state.spray) {
    p.life += dt;
    p.vz -= 58 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  }
  state.spray = state.spray.filter((p) => p.life < p.maxLife && p.z > 0);
  for (const splash of state.splashes) splash.t += dt;
  state.splashes = state.splashes.filter((splash) => splash.t < 2.6);
}

function updateFires(state, dt, audio) {
  let townThreat = 0;
  for (const fire of state.fires) {
    if (fire.out) {
      fire.steam = Math.max(0, fire.steam - dt);
      continue;
    }
    const growth = 0.2 + state.elapsed / 700;
    fire.health = Math.min(fire.maxHealth * 1.3, fire.health + growth * dt);
    const distTown = townDistance(fire.x, fire.y);
    if (distTown < WORLD.town.radius + 520) {
      const closeness = 1 - Math.max(0, distTown - WORLD.town.radius) / 520;
      townThreat += closeness * (fire.health / fire.maxHealth);
    }
  }
  if (townThreat > 0) {
    // Tuned so an idle town survives well past 240 s and the first drop
    // (about 30 s in) still sees Town HP above 90%.
    state.townHp -= townThreat * dt * 0.078;
    const stage = state.townHp < 40 ? 2 : state.townHp < 70 ? 1 : 0;
    if (stage > state.alarmStage) {
      state.alarmStage = stage;
      state.alarmAt = state.elapsed;
      say(
        state,
        stage === 2 ? "PINEFALL IS BURNING" : "SMOKE OVER PINEFALL",
        "Knock down the fires nearest town first",
        "#ff8a80",
      );
      audio.alarm();
    } else if (stage === 2 && state.elapsed - state.alarmAt > 9) {
      state.alarmAt = state.elapsed;
      audio.alarm();
    }
  }
  if (state.townHp <= 0) {
    state.townHp = 0;
    state.endReason = "The flames reached Pinefall. The town had to evacuate.";
    finishMission(state, false, audio);
  }
}

export function updateGame(state, input, audio, rawDt) {
  // Hit-stop freezes the sim for a beat on a connecting drop (65 ms medium
  // / 110 ms finisher, timeScale 0.05); slow-mo stretches the final
  // knockdown. Reward particles/popups always run on real time, so the
  // flash and burst stay crisp while the world holds still. Only the time
  // scale changes — seeded RNG and sim outcomes are untouched.
  let dt = rawDt;
  if (state.phase === "play" && state.hitStop > 0) {
    state.hitStop -= rawDt;
    dt = rawDt * 0.05;
  } else if (state.phase === "play" && state.slowMo > 0) {
    state.slowMo -= rawDt;
    dt = rawDt * 0.35;
  }
  updateRewardFx(state, rawDt);
  state.damageCooldown = Math.max(0, state.damageCooldown - rawDt);
  if (state.phase === "play" && state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) {
      state.comboTimer = 0;
      state.combo = 0;
    }
  }
  if (state.phase === "play" && state.pendingWin > 0) {
    state.pendingWin -= rawDt;
    if (state.pendingWin <= 0) finishMission(state, true, audio);
  }
  state.time += dt;
  if (state.message) {
    state.message.t += dt;
    if (state.message.t > state.message.life) state.message = null;
  }
  if (state.banner) {
    state.banner.t += dt;
    if (state.banner.t > 2.6) state.banner = null;
  }
  state.shake = Math.max(0, state.shake - dt * 2.4);
  state.damageFlash = Math.max(0, state.damageFlash - dt * 1.8);

  const pressed = input.takePressed();
  for (const key of pressed) {
    if (key === "m") {
      const muted = audio.toggleMute();
      say(state, muted ? "SOUND OFF" : "SOUND ON", "", "#b0bec5");
    }
    if (state.phase === "title" && (key === "Enter" || key === " " || key === "click")) {
      resetMission(state);
      state.phase = "play";
      say(state, "SAVE PINEFALL", "Skim the lake to scoop, then drop on the ring", "#ffd54f");
      audio.start();
    } else if ((state.phase === "won" || state.phase === "lost") && (key === "r" || key === "Enter" || key === "click")) {
      resetMission(state);
      state.phase = "play";
      audio.start();
    } else if (state.phase === "play") {
      if (key === " ") startDrop(state, audio);
      if (key === "c") state.cameraMode = state.cameraMode === "chase" ? "cockpit" : "chase";
      if (key === "p") state.phase = "pause";
      if (key === "h") state.phase = "help";
      if (key === "r") {
        resetMission(state);
        say(state, "NEW SORTIE", "Eight fires. One lake. Save Pinefall.", "#ffd54f");
      }
    } else if (state.phase === "pause" && (key === "p" || key === "Enter" || key === "click")) {
      state.phase = "play";
    } else if (state.phase === "help" && (key === "h" || key === "Enter" || key === "click" || key === "Escape")) {
      state.phase = "play";
    }
  }

  const plane = state.plane;
  plane.prop += dt * (14 + plane.throttle * 42);

  if (state.phase === "title") {
    plane.heading += dt * 0.045;
    plane.bank += (0.24 - plane.bank) * dt;
    plane.x += Math.sin(plane.heading) * plane.speed * dt;
    plane.y += Math.cos(plane.heading) * plane.speed * dt;
    plane.z += Math.sin(state.time * 0.5) * dt * 3;
    if (Math.hypot(plane.x, plane.y) > 2100) plane.heading += dt * 0.5;
    updateParticles(state, dt);
    return;
  }
  if (state.phase !== "play") {
    audio.engine(0, 0, false);
    return;
  }

  state.elapsed += dt;
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    if (firesOut(state) < WORLD.fireCount) {
      state.endReason = "Darkness fell with fires still burning over Pinefall.";
      finishMission(state, false, audio);
      return;
    }
  }

  state.wind.x = 7 + Math.sin(state.elapsed * 0.021) * 6;
  state.wind.y = 2 + Math.cos(state.elapsed * 0.017) * 4;

  let bankTarget = 0;
  let pitchTarget = 0;
  if (input.mouse.active) {
    bankTarget += clamp(input.mouse.x * 1.25, -1, 1) * PLANE.maxBank;
    pitchTarget += clamp(-input.mouse.y * 1.1, -1, 1) * PLANE.maxPitch;
  }
  if (input.held("a", "ArrowLeft")) bankTarget -= PLANE.maxBank;
  if (input.held("d", "ArrowRight")) bankTarget += PLANE.maxBank;
  if (input.held("w", "ArrowUp")) pitchTarget += PLANE.maxPitch;
  if (input.held("s", "ArrowDown")) pitchTarget -= PLANE.maxPitch;
  bankTarget = clamp(bankTarget, -PLANE.maxBank, PLANE.maxBank);
  pitchTarget = clamp(pitchTarget, -PLANE.maxPitch, PLANE.maxPitch);
  plane.bank += (bankTarget - plane.bank) * Math.min(1, dt * 3.4);
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, dt * 2.8);

  if (input.held("=", "+", "]")) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (input.held("-", "_", "[")) plane.throttle = clamp(plane.throttle - dt * 0.55, 0, 1);
  const boost = input.held("Shift");
  const targetSpeed = boost
    ? PLANE.boostSpeed
    : PLANE.minSpeed + plane.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
  plane.speed += (targetSpeed - plane.speed) * Math.min(1, dt * 0.85);
  plane.speed -= plane.pitch * dt * 26;
  plane.speed = clamp(plane.speed, 34, PLANE.boostSpeed + 12);

  const turnRate = Math.sin(plane.bank) * (plane.speed / 150) * 0.92;
  plane.heading = wrapAngle(plane.heading + turnRate * dt);
  const stall = plane.speed < 52 ? (52 - plane.speed) * 0.9 : 0;
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed - stall;
  plane.x += Math.sin(plane.heading) * plane.speed * dt + state.wind.x * dt * 0.22;
  plane.y += Math.cos(plane.heading) * plane.speed * dt + state.wind.y * dt * 0.22;
  plane.z += plane.verticalSpeed * dt;

  const ground = terrainHeight(plane.x, plane.y);
  const overLake = isWater(plane.x, plane.y);
  const floor = overLake ? WORLD.waterLevel + 6 : ground + 9;
  const wasScooping = state.scooping;
  state.scooping = false;
  if (overLake && plane.z < PLANE.scoopCeiling && plane.speed > 58 && !state.dropping) {
    state.scooping = true;
    if (!wasScooping) state.scoopBonusArmed = state.tank < 8;
    const before = state.tank;
    state.tank = clamp(state.tank + PLANE.scoopRate * dt, 0, PLANE.tankCapacity);
    plane.speed -= dt * 7;
    plane.z += (13 - plane.z) * Math.min(1, dt * 2.2);
    spawnSpray(state, Math.round(150 * dt) + 2, 34);
    state.shake = Math.max(state.shake, 0.12);
    if (state.elapsed - state.scoopSoundAt > 0.55) {
      state.scoopSoundAt = state.elapsed;
      audio.scoop();
    }
    if (before < 100 && state.tank >= 100) {
      say(state, "TANK FULL — 100%", "Climb out and line up the drop ring", "#69f0ae");
      // Full-tank bonus only for a genuine empty-to-full scoop run.
      if (state.scoopBonusArmed) {
        state.score += 120;
        scorePopup(state, plane.x, plane.y, plane.z + 46, "+120  TANK FULL!", "empty to full in one skim", "#69f0ae", 1.05);
        state.scoopBonusArmed = false;
      }
      if (audio.scoopFull) audio.scoopFull();
      else audio.chime();
    }
  }
  if (plane.z < floor) {
    plane.z = floor;
    if (plane.verticalSpeed < -24 && !overLake && state.damageCooldown <= 0) {
      // Ground contact hurts the airframe, not the town: hull damage and a
      // speed penalty, kept separate from Town HP.
      state.damageCooldown = 1.4;
      state.hullDamage = Math.min(100, state.hullDamage + 14);
      plane.speed = Math.max(PLANE.minSpeed, plane.speed * 0.72);
      state.shake = 0.7;
      state.damageFlash = 0.8;
      say(state, "HARD CONTACT!", "Hull damage " + state.hullDamage + "% — climb!", "#ff8a80");
      scorePopup(state, plane.x, plane.y, plane.z + 52, "HULL DAMAGE " + state.hullDamage + "%", "", "#ff8a80", 0.95);
      audio.thud();
    }
    plane.pitch = Math.max(plane.pitch, 0.08);
  }
  plane.z = Math.min(plane.z, 980);
  const bound = WORLD.bound;
  if (Math.abs(plane.x) > bound || Math.abs(plane.y) > bound) {
    plane.x = clamp(plane.x, -bound, bound);
    plane.y = clamp(plane.y, -bound, bound);
    say(state, "TURN BACK", "Pinefall needs you in the valley", "#ffcc80");
  }

  if (state.dropping) {
    state.dropping.t += dt;
    spawnDropParticles(state, dt);
    if (state.dropping.t > 0.72) resolveDropImpact(state, audio);
    if (state.dropping && state.dropping.t > 1.25) state.dropping = null;
  }

  updateParticles(state, dt);
  updateFires(state, dt, audio);
  audio.engine(plane.throttle, plane.speed, true);
}

function setFireStates(state, outCount, weakenedIndex, weakenedHealth) {
  state.fires.forEach((fire, index) => {
    fire.out = index < outCount;
    fire.health = fire.out ? 0 : fire.maxHealth;
    fire.steam = fire.out ? 20 : 0;
  });
  if (weakenedIndex >= 0 && state.fires[weakenedIndex]) {
    const fire = state.fires[weakenedIndex];
    fire.out = false;
    fire.health = weakenedHealth;
  }
}

function prefillDropColumn(state, fromZ) {
  const plane = state.plane;
  const impactX = state.dropping ? state.dropping.impactX : plane.x;
  const impactY = state.dropping ? state.dropping.impactY : plane.y;
  const impactZ = terrainHeight(impactX, impactY);
  for (let i = 0; i < 460; i += 1) {
    const t = i / 460;
    state.dropParticles.push({
      x: plane.x + (impactX - plane.x) * t + (state.rng() + state.rng() - 1) * (10 + t * 64),
      y: plane.y + (impactY - plane.y) * t + (state.rng() + state.rng() - 1) * (10 + t * 64),
      z: Math.max(impactZ + 6, fromZ - t * t * (fromZ - impactZ - 10)),
      vx: 0,
      vy: 0,
      vz: -40,
      life: t,
    });
  }
  state.splashes.push({ x: impactX, y: impactY, z: impactZ, t: 0.3, big: true });
}

function prefillSprayTrail(state) {
  const plane = state.plane;
  for (let i = 0; i < 420; i += 1) {
    const t = i / 420;
    const back = t * 430;
    state.spray.push({
      x: plane.x - Math.sin(plane.heading) * back + (state.rng() - 0.5) * (16 + t * 120),
      y: plane.y - Math.cos(plane.heading) * back + (state.rng() - 0.5) * (16 + t * 120),
      z: WORLD.waterLevel + 3 + Math.sin(t * Math.PI) * 34 * (1 - t * 0.4) + state.rng() * 12,
      vx: 0,
      vy: 0,
      vz: 0,
      life: t * 0.8,
      maxLife: 2,
    });
  }
}

export function stageShot(state, name) {
  resetMission(state);
  state.shotMode = true;
  state.phase = "play";
  state.time = 42.6;
  const plane = state.plane;
  if (name === "cover") {
    // Peak dopamine frame, 0.3 s after a direct-hit knockdown: popup,
    // steam crown, shockwave ring and the falling column all at once,
    // plane banked off to the side so it never covers the ring or label.
    plane.x = -540;
    plane.y = -280;
    plane.z = 218;
    plane.heading = 0.3;
    plane.bank = 0.38;
    plane.pitch = -0.04;
    plane.speed = 106;
    plane.throttle = 0.78;
    plane.verticalSpeed = -2.2;
    state.tank = 18;
    state.score = 4860;
    state.combo = 2;
    state.comboTimer = 52;
    state.comboFlare = { t: 0.18, combo: 2 };
    state.townHp = 89;
    state.timeLeft = 238;
    state.elapsed = 122;
    setFireStates(state, 0, -1, 0);
    state.fires[6].out = true;
    state.fires[6].health = 0;
    state.fires[6].steam = 18;
    state.fires[5].out = true;
    state.fires[5].health = 0;
    state.fires[5].steam = 14;
    const knocked = state.fires[0];
    knocked.out = true;
    knocked.health = 0;
    knocked.steam = 24;
    state.dropping = {
      t: 0.95,
      amount: 82,
      hitChecked: true,
      impactX: knocked.x,
      impactY: knocked.y,
      releaseX: plane.x,
      releaseY: plane.y,
    };
    prefillDropColumn(state, plane.z - 8);
    knockdownBurst(state, knocked, 0);
    state.ringFlash = { fireId: knocked.id, t: 0 };
    scorePopup(
      state, knocked.x, knocked.y, terrainHeight(knocked.x, knocked.y) + 165,
      "+1,840  DIRECT HIT!", "LAKESHORE PINES IS OUT  ·  FIRES OUT 3 / 8  ·  COMBO ×2", "#ffd54f", 1.3,
    );
    updateRewardFx(state, 0.3);
  } else if (name === "cockpit") {
    state.cameraMode = "cockpit";
    plane.x = 40;
    plane.y = -10;
    plane.z = 338;
    plane.heading = 0.67;
    plane.bank = -0.12;
    plane.pitch = -0.08;
    plane.speed = 98;
    plane.throttle = 0.7;
    plane.verticalSpeed = 1.9;
    state.tank = 100;
    state.score = 2940;
    state.combo = 1;
    state.comboTimer = 41;
    state.townHp = 93;
    state.timeLeft = 286;
    state.elapsed = 74;
    setFireStates(state, 0, -1, 0);
    state.fires[6].out = true;
    state.fires[6].health = 0;
    state.fires[6].steam = 16;
    state.fires[5].out = true;
    state.fires[5].health = 0;
    state.fires[5].steam = 12;
    say(state, "TANK FULL — 100%", "Old Town Edge ahead: drop on the cyan ring", "#69f0ae");
  } else if (name === "scoop") {
    plane.x = -1150;
    plane.y = -420;
    plane.z = 15;
    plane.heading = 0.06;
    plane.bank = 0.1;
    plane.pitch = 0.01;
    plane.speed = 96;
    plane.throttle = 0.82;
    plane.verticalSpeed = 0.7;
    state.tank = 68;
    state.scooping = true;
    state.scoopBonusArmed = true;
    state.score = 1730;
    state.townHp = 96;
    state.timeLeft = 312;
    state.elapsed = 48;
    setFireStates(state, 0, -1, 0);
    state.fires[6].out = true;
    state.fires[6].health = 0;
    state.fires[6].steam = 15;
    prefillSprayTrail(state);
    say(state, "SCOOPING… TANK 68%", "Hold her low between the orange buoys", "#81d4fa");
  } else if (name === "save") {
    plane.x = -70;
    plane.y = -390;
    plane.z = 344;
    plane.heading = 0.66;
    plane.bank = -0.28;
    plane.pitch = 0.04;
    plane.speed = 108;
    plane.throttle = 0.74;
    plane.verticalSpeed = 2.7;
    state.tank = 86;
    state.score = 9640;
    state.combo = 3;
    state.comboTimer = 38;
    state.townHp = 71;
    state.timeLeft = 96;
    state.elapsed = 264;
    state.fires.forEach((fire, index) => {
      fire.out = index !== 7;
      fire.health = fire.out ? 0 : 34;
      fire.steam = fire.out ? 22 : 0;
    });
    say(state, "ONE FIRE LEFT", "Old Town Edge — finish it and Pinefall is safe", "#ffd54f");
  }
  if (state.message) state.message.t = 0.4;
  return state;
}
