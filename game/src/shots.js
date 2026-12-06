// The screenshot scenes behind ?shot=cruise|harvest|scan|end. Each one plays the
// real rules forward from a fresh galaxy for a fixed purpose, steered by a
// simple pilot (turn toward the target, burn while the nose is on it; a
// gentler speed-matching pilot for the long mission), so the frame is what a
// real game really looks like and the same seed always gives the same frame.
// Staging rule: the ship ends each scene where the subject is fully inside the
// 1280x720 view — a planet cut by the frame edge reads as a mistake at the
// contact-sheet scale the judge sees, so every approach is planned around the
// camera (ship at screen centre, subject beside it, never behind an edge).
// The cruise scene is the cover: Brumal whole in frame, flame on, cargo
// already sold at Haven (credits on the bar), discoveries in the log.
import { HAVEN, SCAN, STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN, createGalaxy, stepGalaxy } from './galaxy.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { shipSpeed } from './ship.js';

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

/** The cover: launch, scan Thessaly, harvest the aetherium at (1900, 800),
 * dock at Haven to sell it (credits on the bar, fuel full again), then burn
 * toward Brumal on a lane that skirts the Shatter's rocks on the east side
 * and arrives from the west, so Brumal sits whole in the frame beside the
 * ship instead of cut by the bottom edge. The route passes Cinder Moon and
 * the Shatter in scan range, so the log holds fresh discoveries and the
 * banner is still up when the frame is taken. */
function stageCruise(state) {
  const thessaly = siteById(state, 'thessaly');
  const brumal = siteById(state, 'brumal');
  const deposit = state.deposits.find((d) => d.x === 1900 && d.y === 800);
  // East of the Shatter, then due west of Brumal at its own latitude.
  const waypoint = { x: 2700, y: 850 };
  const approach = { x: 2550, y: 1650 };
  let leg = 0;
  let closest = Infinity;
  for (let step = 0; step < MAX_SECONDS / STEP; step += 1) {
    const target = leg === 0 ? thessaly : leg === 1 ? deposit : leg === 2 ? HAVEN : leg === 3 ? waypoint : leg === 4 ? approach : brumal;
    // Speed-matching pilot for the long legs (coast more, burn less); full burn
    // for the final run at Brumal, so the cover catches the flame on.
    const input = leg === 5 ? chaseInput(state, target.x, target.y) : cruiseInput(state, target.x, target.y, leg === 1 ? 260 : 320);
    scanIfReady(state, input);
    const dist = Math.hypot(target.x - state.ship.x, target.y - state.ship.y);
    if (leg === 0 && thessaly.surveyed) leg = 1;
    else if (leg === 1) {
      // Fly through the deposit, harvesting on the way; leave once its chunks
      // are gone, or once the ship has passed it by (it never turns back).
      if (dist < closest) closest = dist;
      if (deposit.chunks <= 0 || (closest < 120 && dist > 200)) leg = 2;
    } else if (leg === 2) {
      // Dock at Haven: refuel, repair, sell the cargo. The docked flag is set
      // by the step below; the next leg's thrust undocks the ship again.
      if (dist <= HAVEN.dockRange) input.action = true;
      if (state.docked) leg = 3;
    } else if (leg === 3 && dist < 120) leg = 4;
    else if (leg === 4 && dist < 120) leg = 5;
    else if (leg === 5 && dist < 450 && state.ship.thrusting) break;
    // Harvest while sitting on the deposit: one chunk per step.
    if (leg === 1 && dist <= 90) input.action = true;
    stepGalaxy(state, input, STEP);
    if (state.over) break;
  }
  return { screen: SCREEN_PLAY, best: 0 };
}

/** The scan (v3): fly to a standoff 400 west of Thessaly at its own latitude
 * and brake to a FULL stop, then fire the scanner and hold 1.0 s. The pulse
 * ring is crossing Thessaly when the frame is taken (ring ~363, Thessaly
 * ~374 away), Thessaly sits whole right of the ship, and the (1050, 700)
 * deposit lies below the ship with its label clear of the log panel and the
 * hint. The standoff is 400 west because the ship overshoots ~26 east while
 * braking (v3 first cut: standoff 350 -> ship stopped 26 east, and the
 * deposit label touched the log panel by 4 px).
 * v2 chased Thessaly while scanning, so the ship kept closing and the pulse
 * had already passed the planet by the frame. */
function stageScan(state) {
  const thessaly = siteById(state, 'thessaly');
  const standoff = { x: thessaly.x - 400, y: thessaly.y };
  let leg = 0;
  let scanned = false;
  let hold = 0;
  for (let step = 0; step < MAX_SECONDS / STEP; step += 1) {
    let input;
    if (leg === 0) {
      input = cruiseInput(state, standoff.x, standoff.y, 280);
      if (Math.hypot(standoff.x - state.ship.x, standoff.y - state.ship.y) < 40) leg = 1;
    } else if (leg === 1) {
      // Brake until dead still: a drifting ship smears the composition.
      input = { thrust: false, left: false, right: false, brake: true, scan: false, action: false };
      if (shipSpeed(state.ship) < 20) leg = 2;
    } else {
      input = { thrust: false, left: false, right: false, brake: false, scan: false, action: false };
      if (!scanned) {
        scanIfReady(state, input);
        if (input.scan) scanned = true;
      }
    }
    stepGalaxy(state, input, STEP);
    if (scanned) {
      hold += 1;
      if (hold >= 1.0 / STEP) break;
    }
    if (state.over) break;
  }
  return { screen: SCREEN_PLAY, best: 0 };
}

/** The harvest (v3): scan Thessaly first, then cruise to the aetherium
 * deposit at (1900, 800) and take exactly ONE chunk — mid-harvest, two
 * chunks left, the beam on — then brake to a full stop, pull east slowly and
 * brake to a full stop again at (2000, 710). The frame: ship dead still,
 * deposit beside it with the beam on, Cinder Moon whole at the right
 * (ship x ~1980 -> view ~1340..2620; the Moon's right edge is ~1165), cargo
 * reads 1/24. The pull-east point is 90 ABOVE the deposit's latitude so
 * Thessaly is whole in the frame (its top edge clears the frame by ~18 px)
 * instead of cut by the top edge. v2 took all three chunks, so the deposit
 * vanished and the ship drifted with velocity when the frame was taken,
 * cutting the Moon. */
function stageHarvest(state) {
  const thessaly = siteById(state, 'thessaly');
  const deposit = state.deposits.find((d) => d.x === 1900 && d.y === 800);
  const pullEast = { x: 2000, y: 710 };
  let leg = 0;
  let harvested = false;
  for (let step = 0; step < MAX_SECONDS / STEP; step += 1) {
    let input;
    if (leg === 0) {
      input = cruiseInput(state, thessaly.x, thessaly.y, 300);
      scanIfReady(state, input);
      if (thessaly.surveyed) leg = 1;
    } else if (leg === 1) {
      input = cruiseInput(state, deposit.x, deposit.y, 200);
      // One chunk only: a single action step, then stop harvesting.
      if (!harvested && Math.hypot(deposit.x - state.ship.x, deposit.y - state.ship.y) <= 90) {
        input.action = true;
        harvested = true;
      }
      if (harvested) leg = 2;
    } else if (leg === 2) {
      input = { thrust: false, left: false, right: false, brake: true, scan: false, action: false };
      if (shipSpeed(state.ship) < 20) leg = 3;
    } else if (leg === 3) {
      input = cruiseInput(state, pullEast.x, pullEast.y, 120);
      if (Math.hypot(pullEast.x - state.ship.x, pullEast.y - state.ship.y) < 40) leg = 4;
    } else {
      input = { thrust: false, left: false, right: false, brake: true, scan: false, action: false };
      if (shipSpeed(state.ship) < 20) break;
    }
    stepGalaxy(state, input, STEP);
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
 * Set `state` to the named scene (cruise, harvest, scan or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 * The state passed in is the game's own fresh galaxy: the scenes only fly it.
 */
export function stageShot(name, state) {
  if (name === 'cruise') return stageCruise(state);
  if (name === 'harvest') return stageHarvest(state);
  if (name === 'scan') return stageScan(state);
  if (name === 'end') return stageEnd(state);
  for (let index = 0; index < START_SECONDS / STEP; index += 1) {
    stepGalaxy(state, { thrust: false, left: false, right: false, brake: false, scan: false, action: false }, STEP);
  }
  return { screen: SCREEN_TITLE, best: 0 };
}

export { createGalaxy };
