// Boot and the one loop: input is read every frame, the galaxy advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused
// and mission over. Mute with M; restart with R.
//
// ?seed=N fixes the galaxy. ?shot=cruise|harvest|scan|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createGalaxy, stepGalaxy } from './galaxy.js';
import {
  EVENT_DISCOVERY, EVENT_DOCK, EVENT_HARVEST, EVENT_HIT, EVENT_OVER, EVENT_SCAN, EVENT_WIN,
} from './scan.js';
import {
  ACTION_CONFIRM, ACTION_PAUSE, ACTION_SCAN, ACTION_USE, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const state = createGalaxy(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, state);
  let painted = 0;
  // Keep painting every frame (the staged scene is static, so frames are
  // identical): a late window resize clears the canvas, and the next frame
  // repaints it, so a screenshot never catches a blank canvas.
  function paint() {
    renderer.draw(state, scene.screen, scene.best);
    painted += 1;
    if (painted === 2) window.__shotReady = true;
    requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
}

function runGame() {
  // The input layer hands us a click in 1280x720 field coordinates; the world
  // point under it is the camera offset plus that field point (the renderer
  // draws the world shifted by exactly the camera offset).
  const input = createInput(canvas, (viewX, viewY) => {
    const camX = Math.max(640, Math.min(3600 - 640, state.ship.x)) - 640;
    const camY = Math.max(360, Math.min(2400 - 360, state.ship.y)) - 360;
    return { x: camX + viewX, y: camY + viewY };
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each discovery.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    const fresh = createGalaxy(createRandom(Math.floor(Math.random() * 4294967296)));
    for (const key of Object.keys(fresh)) state[key] = fresh[key];
    state.beacon = null;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Survey launched. Six sites to chart, then dock at Haven.');
  }

  function endGame(won) {
    screen = SCREEN_OVER;
    if (state.score > best) {
      best = state.score;
      saveBest(best);
    }
    announce(won ? `Mission complete. Score ${state.score}.` : `Mission failed. Score ${state.score}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const beacon = input.takeBeacon();
    if (beacon) state.beacon = beacon;
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function playStep() {
    const held = input.held();
    const actions = input.takeActions();
    const stepInput = {
      thrust: held.thrust,
      left: held.left,
      right: held.right,
      brake: held.brake,
      scan: Boolean(actions & ACTION_SCAN),
      action: Boolean(actions & ACTION_USE),
    };
    const events = stepGalaxy(state, stepInput, STEP);
    audio.setThrust(state.ship.thrusting && screen === SCREEN_PLAY);
    if (events & EVENT_SCAN) audio.scan();
    if (events & EVENT_DISCOVERY) {
      audio.discovery();
      announce(state.log[0] ?? 'Discovery.');
    }
    if (events & EVENT_HARVEST) audio.harvest();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_HIT) {
      audio.hit();
      announce('Hull hit.');
    }
    if (events & EVENT_WIN) {
      audio.win();
      endGame(true);
    } else if (events & EVENT_OVER) {
      endGame(false);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        if (screen === SCREEN_PLAY) playStep();
        else stepGalaxy(state, { thrust: false, left: false, right: false, brake: false, scan: false, action: false }, STEP);
        accumulator -= STEP;
        if (screen !== SCREEN_TITLE && screen !== SCREEN_PLAY) break;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyM') {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound muted.' : 'Sound on.');
    }
    if (event.code === 'KeyR' && screen !== SCREEN_TITLE) startGame();
    audio.unlock();
  });
  canvas.addEventListener('pointerdown', () => audio.unlock());

  announce('Sable Reach. Press Enter or click to launch the survey.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
