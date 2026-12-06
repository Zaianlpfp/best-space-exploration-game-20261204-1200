// The world and its rules, with no drawing and no browser in it: the star, the
// six sites, the asteroids, the deposits and vents, the mission clock, and what
// ends a mission. step() advances one fixed step and returns what happened as
// bit flags, so the caller can react without the world knowing about screens or
// sound. Nothing here allocates after createGalaxy returns.
import {
  ASTEROIDS, DEPOSITS, HIDDEN, MISSION_SECONDS, SHIP, SITES, VENTS, WORLD,
} from './config.js';
import { createShip, stepShip, shipSpeed } from './ship.js';
import {
  EVENT_DOCK, EVENT_HIT, EVENT_OVER, EVENT_WIN, addLog, tryDock, tryHarvest,
  tryRefuel, tryScan,
} from './scan.js';

export { EVENT_OVER, EVENT_WIN };

/** Seconds adrift (no fuel, barely moving) before the mission is lost. */
const ADRIFT_LIMIT = 5;
/** Hull lost on an asteroid hit, and the grace period after one. */
const HIT_DAMAGE = 12;
const HIT_GRACE = 1.0;

function placeAsteroids(random, count, cx, cy, spread) {
  const rocks = [];
  for (let i = 0; i < count; i += 1) {
    const a = random() * Math.PI * 2;
    const d = Math.sqrt(random()) * spread;
    rocks.push({
      x: cx + Math.cos(a) * d,
      y: cy + Math.sin(a) * d,
      radius: ASTEROIDS.minRadius + random() * (ASTEROIDS.maxRadius - ASTEROIDS.minRadius),
      vx: (random() - 0.5) * 14,
      vy: (random() - 0.5) * 14,
      spin: (random() - 0.5) * 0.6,
      rot: random() * Math.PI * 2,
    });
  }
  return rocks;
}

export function createGalaxy(random) {
  const ship = createShip();
  const state = {
    ship,
    clock: MISSION_SECONDS,
    score: 0,
    surveyed: 0,
    elapsed: 0,
    over: false,
    won: false,
    overReason: '',
    scanCooldown: 0,
    pulse: 0,
    banner: '',
    bannerLife: 0,
    docked: false,
    harvestBeam: null,
    faintStars: [],
    log: [],
    sites: SITES.map((s) => ({ ...s, surveyed: false })),
    hidden: HIDDEN.map((h) => ({ ...h, revealed: false })),
    deposits: DEPOSITS.map((d, i) => ({
      kind: 'deposit', name: 'Aetherium deposit', x: d.x, y: d.y, chunks: 3, id: `dep${i}`,
    })),
    vents: VENTS.map((v, i) => ({
      kind: 'vent', name: 'Fuel vent', x: v.x, y: v.y, charges: v.charges, revealed: true, id: `vent${i}`,
    })),
    asteroids: [],
    stars: [],
    comet: { x: 1850, y: 2150, vx: -6, vy: -3 },
  };

  // The starfield never moves: 380 stars, seeded, spread over the whole Reach.
  for (let i = 0; i < 380; i += 1) {
    state.stars.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      size: 0.6 + random() * 1.8,
      bright: 0.35 + random() * 0.65,
    });
  }
  // The Shatter's rocks, plus a few drifters out in the open dark.
  const shatter = SITES.find((s) => s.id === 'shatter');
  state.asteroids.push(...placeAsteroids(random, ASTEROIDS.fieldCount, shatter.x, shatter.y, shatter.radius));
  for (let i = 0; i < ASTEROIDS.driftCount; i += 1) {
    state.asteroids.push(...placeAsteroids(random, 1, 300 + random() * (WORLD.width - 600), 300 + random() * (WORLD.height - 600), 1));
  }
  // A faint background layer, filled after the asteroids are placed so their
  // seeded positions never move: the dark between stars reads less empty.
  for (let i = 0; i < 180; i += 1) {
    state.faintStars.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      size: 0.5 + random() * 0.9,
      bright: 0.1 + random() * 0.22,
    });
  }

  addLog(state, 'Survey launched. Six sites to chart, then dock at Haven.');
  addLog(state, 'Thrust burns fuel — coast when you can. Scan with E.');
  return state;
}

export function resetGalaxy(state, random) {
  const fresh = createGalaxy(random);
  for (const key of Object.keys(fresh)) state[key] = fresh[key];
}

function collideAsteroids(state) {
  const ship = state.ship;
  if (ship.invulnerable > 0) return 0;
  for (const rock of state.asteroids) {
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    const gap = rock.radius + SHIP.radius;
    if (dx * dx + dy * dy >= gap * gap) continue;
    const dist = Math.max(1, Math.hypot(dx, dy));
    ship.x = rock.x + (dx / dist) * gap;
    ship.y = rock.y + (dy / dist) * gap;
    // Bounce off the rock, harder than you came in.
    ship.vx = (dx / dist) * 160 + rock.vx;
    ship.vy = (dy / dist) * 160 + rock.vy;
    ship.hull = Math.max(0, ship.hull - HIT_DAMAGE);
    ship.invulnerable = HIT_GRACE;
    addLog(state, `Hull hit — asteroid strike, hull ${Math.round(ship.hull)}`);
    return EVENT_HIT;
  }
  return 0;
}

/**
 * One fixed step. `input` carries thrust/left/right/brake/scan/action booleans
 * plus an optional nav beacon (world coordinates, for the HUD line only).
 * Returns bit-flag events for the caller (audio, announcements).
 */
export function stepGalaxy(state, input, dt) {
  if (state.over) return 0;
  let events = 0;
  state.elapsed += dt;
  state.clock = Math.max(0, state.clock - dt);
  if (state.scanCooldown > 0) state.scanCooldown -= dt;
  if (state.pulse > 0) state.pulse -= dt;
  if (state.bannerLife > 0) state.bannerLife -= dt;
  if (state.harvestBeam) {
    state.harvestBeam.life -= dt;
    if (state.harvestBeam.life <= 0) state.harvestBeam = null;
  }

  // The comet falls slowly along its own path, on the mission clock alone.
  state.comet.x += state.comet.vx * dt;
  state.comet.y += state.comet.vy * dt;
  for (const rock of state.asteroids) {
    rock.x += rock.vx * dt;
    rock.y += rock.vy * dt;
    rock.rot += rock.spin * dt;
  }

  if (state.docked) {
    // Undock by thrusting away; docking itself is a safe pause in the flying.
    if (input.thrust) {
      state.docked = false;
      addLog(state, 'Undocked — the Reach is waiting.');
    }
  } else {
    stepShip(state.ship, input, dt);
    events |= collideAsteroids(state);
    if (input.scan) {
      const before = state.surveyed;
      events |= tryScan(state);
      if (state.surveyed > before) {
        state.banner = `DISCOVERY — ${state.surveyed} OF 6 SITES CHARTED`;
        state.bannerLife = 3;
      }
    }
    if (input.action) {
      events |= tryHarvest(state) | tryRefuel(state);
      const docked = tryDock(state);
      events |= docked;
      if (docked & EVENT_DOCK) state.docked = true;
      if (docked & EVENT_WIN) {
        state.over = true;
        state.won = true;
        state.overReason = 'All six sites charted. The Wren is home.';
        return events | EVENT_WIN;
      }
    }
  }

  if (state.ship.hull <= 0) {
    state.over = true;
    state.overReason = 'Hull breached. The Wren is lost among the rocks.';
    addLog(state, 'MISSION FAILED — hull breached.');
    return events | EVENT_OVER;
  }
  if (state.ship.adrift >= ADRIFT_LIMIT) {
    state.over = true;
    state.overReason = 'Out of fuel and adrift, too far from any vent or Haven.';
    addLog(state, 'MISSION FAILED — adrift.');
    return events | EVENT_OVER;
  }
  if (state.clock <= 0) {
    state.over = true;
    state.overReason = `Time up — ${state.surveyed} of 6 sites charted.`;
    addLog(state, 'MISSION FAILED — the clock ran out.');
    return events | EVENT_OVER;
  }
  return events;
}

export function nearestUnsurveyed(state) {
  let best = null;
  let bestDist = Infinity;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    const d = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
    if (d < bestDist) {
      bestDist = d;
      best = site;
    }
  }
  return best === null ? null : { site: best, distance: bestDist };
}

export { shipSpeed };
