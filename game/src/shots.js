// The screenshot scenes behind ?shot=start|cruise|scan|end. Each one plays the
// real rules forward from a fresh galaxy for a fixed purpose, steered by a
// simple pilot (turn toward the target, burn while the nose is on it; a
// gentler speed-matching pilot for the long mission), so the frame is what a
// real game really looks like and the same seed always gives the same frame.
// The cruise scene is the cover: mid-flight, burning, two discoveries logged.
import { HAVEN, SCAN, STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN, createGalaxy, stepGalaxy } from './galaxy.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 3;
const MAX_SECONDS = 400;

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Turn toward (tx, ty) and burn while the nose is on the target. */
function chaseInput(state, tx, ty) {
  const ship = state.ship;
  const diff = normAngle(Math.atan2(ty - ship.y, tx - ship.x) - ship.angle);
  return {
    thrust: Math.abs(diff) < 0.5,
    left: diff < -0.08,
    right: diff > 0.08,
    brake: false,
    scan: false,
    action: false,
  };
}

/**
 * Speed-matching pilot: hold a cruise speed toward the target and ease off as
 * it nears, so a long route burns little fuel. Burns only while the velocity
 * still needs to grow toward the target.
 */
function cruiseInput(state, tx, ty, cruise) {
  const ship = state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 30) return { thrust: false, left: false, right: false, brake: true, scan: false, action: false };
  const want = Math.min(cruise, dist * 0.9);
  const dvx = (dx / dist) * want - ship.vx;
  const dvy = (dy / dist) * want - ship.vy;
  const mag = Math.hypot(dvx, dvy);
  if (mag < 18) return { thrust: false, left: false, right: false, brake: false, scan: false, action: false };
  const diff = normAngle(Math.atan2(dvy, dvx) - ship.angle);
  return {
    thrust: Math.abs(diff) < 0.6,
    left: diff < -0.08,
    right: diff > 0.08,
    brake: false,
    scan: false,
    action: false,
  };
}

/** Scan whenever a site is in range and the scanner is ready. */
function scanIfReady(state, input) {
  if (state.scanCooldown > 0) return;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    if (Math.hypot(site.x - state.ship.x, site.y - state.ship.y) <= SCAN.range + site.radius) {
      input.scan = true;
      return;
    }
  }
}

function siteById(state, id) {
  return state.sites.find((s) => s.id === id);
}

function nearestVent(state) {
  let best = null;
  let bestDist = Infinity;
  for (const vent of [...state.vents, ...state.hidden]) {
    if (vent.kind !== 'vent' || vent.charges <= 0 || vent.revealed === false) continue;
    const d = Math.hypot(vent.x - state.ship.x, vent.y - state.ship.y);
    if (d < bestDist) {
      bestDist = d;
      best = vent;
    }
  }
  return best;
}

/** The cover: launch, scan Thessaly, harvest the aetherium at (1900, 800), then burn toward Brumal on a lane that skirts the Shatter's rocks. */
function stageCruise(state) {
  const thessaly = siteById(state, 'thessaly');
  const brumal = siteById(state, 'brumal');
  const deposit = state.deposits.find((d) => d.x === 1900 && d.y === 800);
  // A lane that skirts the Shatter's drifting rocks on the north side.
  const waypoint = { x: 2700, y: 850 };
  let leg = 0;
  let closest = Infinity;
  for (let step = 0; step < MAX_SECONDS / STEP; step += 1) {
    const target = leg === 0 ? thessaly : leg === 1 ? deposit : leg === 2 ? waypoint : brumal;
    // Speed-matching pilot for the long legs (coast more, burn less); full burn
    // for the final run at Brumal, so the cover catches the flame on.
    const input = leg === 3 ? chaseInput(state, target.x, target.y) : cruiseInput(state, target.x, target.y, leg === 1 ? 260 : 320);
    scanIfReady(state, input);
    const dist = Math.hypot(target.x - state.ship.x, target.y - state.ship.y);
    if (leg === 0 && thessaly.surveyed) leg = 1;
    else if (leg === 1) {
      // Fly through the deposit, harvesting on the way; leave once its chunks
      // are gone, or once the ship has passed it by (it never turns back).
      if (dist < closest) closest = dist;
      if (deposit.chunks <= 0 || (closest < 120 && dist > 200)) leg = 2;
    } else if (leg === 2 && dist < 120) leg = 3;
    else if (leg === 3 && dist < 380 && state.ship.thrusting) break;
    // Harvest while sitting on the deposit: one chunk per step.
    if (leg === 1 && dist <= 90) input.action = true;
    stepGalaxy(state, input, STEP);
    if (state.over) break;
  }
  return { screen: SCREEN_PLAY, best: 0 };
}

/** The scan: close on Thessaly, fire the scanner, hold the frame while the pulse blooms. */
function stageScan(state) {
  const thessaly = siteById(state, 'thessaly');
  let scanned = false;
  let hold = 0;
  for (let step = 0; step < MAX_SECONDS / STEP; step += 1) {
    const input = chaseInput(state, thessaly.x, thessaly.y);
    if (!scanned) {
      scanIfReady(state, input);
      if (input.scan) scanned = true;
    }
    stepGalaxy(state, input, STEP);
    if (scanned) {
      hold += 1;
      if (hold >= 0.8 / STEP) break;
    }
    if (state.over) break;
  }
  return { screen: SCREEN_PLAY, best: 0 };
}

/** The end: fly the whole survey — all six sites, then dock at Haven — and hold the result. */
function stageEnd(state) {
  const order = ['thessaly', 'cinder', 'brumal', 'pale-ark', 'longtail', 'shatter'];
  let leg = 0;
  for (let step = 0; step < MAX_SECONDS / STEP; step += 1) {
    let input;
    if (state.surveyed >= 6) {
      // Home: dock at Haven to complete the mission.
      const d = Math.hypot(HAVEN.x - state.ship.x, HAVEN.y - state.ship.y);
      input = cruiseInput(state, HAVEN.x, HAVEN.y, 300);
      if (d <= HAVEN.dockRange) input.action = true;
    } else if (state.ship.fuel < 45) {
      // Low fuel: divert to the nearest vent with charges left.
      const vent = nearestVent(state);
      if (vent === null) {
        input = cruiseInput(state, HAVEN.x, HAVEN.y, 300);
      } else {
        input = cruiseInput(state, vent.x, vent.y, 260);
        if (Math.hypot(vent.x - state.ship.x, vent.y - state.ship.y) <= 90) input.action = true;
      }
    } else {
      const site = siteById(state, order[leg]);
      // Scan from outside the Shatter's rocks: its radius counts toward range.
      const standOff = site.id === 'shatter' ? 700 : site.radius + 260;
      const dx = site.x - state.ship.x;
      const dy = site.y - state.ship.y;
      const dist = Math.hypot(dx, dy);
      const tx = site.x - (dx / dist) * Math.min(dist, standOff);
      const ty = site.y - (dy / dist) * Math.min(dist, standOff);
      input = cruiseInput(state, tx, ty, 320);
      scanIfReady(state, input);
      if (site.surveyed) leg = Math.min(order.length - 1, leg + 1);
    }
    harvestIfNear(state, input);
    const events = stepGalaxy(state, input, STEP);
    if (events & EVENT_WIN) break;
    if (events & EVENT_OVER) break;
    if (state.over) break;
  }
  return { screen: state.over ? SCREEN_OVER : SCREEN_PLAY, best: state.score };
}

/**
 * Harvest a deposit or cache the ship is sitting on: one chunk per step while
 * in reach. Used by the end scene so the mission comes home with cargo to sell.
 */
function harvestIfNear(state, input) {
  if (state.ship.cargo >= 24) return;
  for (const node of [...state.deposits, ...state.hidden]) {
    if (node.kind !== 'deposit' && node.kind !== 'cache') continue;
    if (node.kind === 'cache' && !node.revealed) continue;
    if (node.chunks <= 0) continue;
    if (Math.hypot(node.x - state.ship.x, node.y - state.ship.y) <= 90) {
      input.action = true;
      return;
    }
  }
}

/**
 * Set `state` to the named scene (start, cruise, scan or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 * The state passed in is the game's own fresh galaxy: the scenes only fly it.
 */
export function stageShot(name, state) {
  if (name === 'cruise') return stageCruise(state);
  if (name === 'scan') return stageScan(state);
  if (name === 'end') return stageEnd(state);
  for (let index = 0; index < START_SECONDS / STEP; index += 1) {
    stepGalaxy(state, { thrust: false, left: false, right: false, brake: false, scan: false, action: false }, STEP);
  }
  return { screen: SCREEN_TITLE, best: 0 };
}

export { createGalaxy };
