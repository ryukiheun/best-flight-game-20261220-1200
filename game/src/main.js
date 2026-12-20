// EMBERLINE boot: canvas sizing, the fixed-step flight loop, screenshot
// staging via ?shot=, and the accessible status line.

import { createGame, updateGame, stageShot, firesOut } from "./game.js";
import { createInput } from "./input.js";
import { createAudio } from "./audio.js";
import { drawScene } from "./render.js";
import { drawHud, drawOverlays } from "./hud.js";

const canvas = document.getElementById("game");
const status = document.getElementById("status");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get("seed") || "20261220", 10) || 20261220;
const shotName = params.get("shot");

const state = createGame(seed);
const input = createInput(canvas);
const audio = createAudio();
if (shotName) stageShot(state, shotName);

let viewWidth = 1280;
let viewHeight = 720;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewWidth = window.innerWidth;
  viewHeight = window.innerHeight;
  canvas.width = Math.round(viewWidth * dpr);
  canvas.height = Math.round(viewHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener("resize", resize);
resize();

let lastTime = performance.now();
let accumulator = 0;
let framesRendered = 0;
let statusAt = 0;
const STEP = 1 / 60;

function frame(now) {
  const elapsed = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (!state.shotMode) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      updateGame(state, input, audio, STEP);
      accumulator -= STEP;
    }
  } else {
    input.takePressed();
  }
  const view = drawScene(ctx, state, viewWidth, viewHeight);
  drawHud(ctx, state, view, viewWidth, viewHeight);
  drawOverlays(ctx, state, viewWidth, viewHeight);
  framesRendered += 1;
  if (state.shotMode && framesRendered >= 4) window.__shotReady = true;
  if (now - statusAt > 1200) {
    statusAt = now;
    status.textContent =
      "Emberline. Phase " + state.phase + ". Fires out " + firesOut(state) +
      " of 8. Tank " + Math.round(state.tank) + " percent. Town health " +
      Math.round(state.townHp) + " percent. Score " + state.score + ".";
  }
  window.requestAnimationFrame(frame);
}

window.__game = state;
window.requestAnimationFrame(frame);
