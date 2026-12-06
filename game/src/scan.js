// Scanning, discovery, harvest and docking: the verbs that turn flying into
// exploring. A scan answers with what is in range; the first scan of a site is
// a DISCOVERY, and every discovery reveals a LEAD — a hidden cache, vent or
// rich deposit — so what you find changes where you fly next. All of it works
// on the galaxy's plain state object, with no drawing and no browser in it.
import { HAVEN, SCAN, SCORE, SHIP, SITES } from './config.js';

export const EVENT_SCAN = 1;
export const EVENT_DISCOVERY = 2;
export const EVENT_LEAD = 4;
export const EVENT_HARVEST = 8;
export const EVENT_DOCK = 16;
export const EVENT_HIT = 32;
export const EVENT_OVER = 64;
export const EVENT_WIN = 128;

/** A log line the HUD shows, stamped with the mission clock. */
export function addLog(state, text) {
  const left = Math.max(0, state.clock);
  const mm = String(Math.floor(left / 60)).padStart(1, '0');
  const ss = String(Math.floor(left % 60)).padStart(2, '0');
  state.log.unshift(`T-${mm}:${ss}  ${text}`);
  if (state.log.length > 7) state.log.length = 7;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/**
 * Fire a scan pulse from the ship. Sites in range become surveyed (a discovery
 * the first time); hidden things in range are revealed (a lead). Returns the
 * events that happened, as bit flags.
 */
export function tryScan(state) {
  if (state.scanCooldown > 0) return 0;
  state.scanCooldown = SCAN.cooldown;
  state.pulse = SCAN.pulseLife;
  let events = EVENT_SCAN;
  let found = 0;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    if (distance(state.ship.x, state.ship.y, site.x, site.y) <= SCAN.range + site.radius) {
      site.surveyed = true;
      state.surveyed += 1;
      state.score += SCORE.survey;
      found += 1;
      events |= EVENT_DISCOVERY;
      addLog(state, `DISCOVERY — ${site.name} surveyed (+${SCORE.survey})`);
      addLog(state, site.blurb);
      const lead = state.hidden.find((h) => h.id === site.lead);
      if (lead && !lead.revealed) {
        lead.revealed = true;
        state.score += SCORE.lead;
        events |= EVENT_LEAD;
        addLog(state, `LEAD — ${lead.name} marked on the chart (+${SCORE.lead})`);
      }
    }
  }
  for (const hidden of state.hidden) {
    if (hidden.revealed) continue;
    if (distance(state.ship.x, state.ship.y, hidden.x, hidden.y) <= SCAN.range) {
      hidden.revealed = true;
      events |= EVENT_LEAD;
      addLog(state, `LEAD — ${hidden.name} marked on the chart`);
    }
  }
  if (found === 0) addLog(state, 'Scan complete — no new site in range.');
  return events;
}

/** Take one chunk from the nearest deposit or cache in reach. */
export function tryHarvest(state) {
  if (state.ship.cargo >= SHIP.cargoMax) {
    addLog(state, 'Cargo hold full — dock at Haven to sell.');
    return 0;
  }
  const ship = state.ship;
  for (const node of [...state.deposits, ...state.hidden]) {
    if (node.kind !== 'deposit' && node.kind !== 'cache') continue;
    if (node.kind === 'cache' && !node.revealed) continue;
    if (node.chunks <= 0) continue;
    if (distance(ship.x, ship.y, node.x, node.y) <= 90) {
      node.chunks -= 1;
      ship.cargo += 1;
      // The harvest beam shows where the verb is happening (render.js draws
      // it while it lives); it fades out over a few seconds in stepGalaxy.
      state.harvestBeam = { x: node.x, y: node.y, life: 4 };
      addLog(state, `Harvested aetherium from ${node.name} (${ship.cargo}/${SHIP.cargoMax})`);
      return EVENT_HARVEST;
    }
  }
  return 0;
}

/** Draw fuel from the nearest vent in reach. */
export function tryRefuel(state) {
  const ship = state.ship;
  for (const vent of [...state.vents, ...state.hidden]) {
    if (vent.kind !== 'vent') continue;
    if (vent.kind === 'vent' && vent.charges <= 0) continue;
    if (vent.revealed === false) continue;
    if (distance(ship.x, ship.y, vent.x, vent.y) <= 100) {
      if (ship.fuel >= SHIP.fuelMax) {
        addLog(state, 'Fuel tanks already full.');
        return 0;
      }
      vent.charges -= 1;
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + 60);
      addLog(state, `Fuel vent tapped — fuel ${Math.round(ship.fuel)} (${vent.charges} charges left)`);
      return EVENT_HARVEST;
    }
  }
  return 0;
}

/**
 * Dock at Haven: refuel, repair, sell the cargo. Docking with all six sites
 * surveyed completes the mission. Returns EVENT_DOCK, and EVENT_WIN when the
 * mission is complete.
 */
export function tryDock(state) {
  const ship = state.ship;
  if (distance(ship.x, ship.y, HAVEN.x, HAVEN.y) > HAVEN.dockRange) return 0;
  ship.fuel = SHIP.fuelMax;
  ship.hull = SHIP.hullMax;
  ship.vx = 0;
  ship.vy = 0;
  let events = EVENT_DOCK;
  if (ship.cargo > 0) {
    const earned = ship.cargo * SCORE.chunk;
    ship.credits += earned;
    addLog(state, `Sold ${ship.cargo} aetherium at Haven (+${earned} cr)`);
    ship.cargo = 0;
  }
  addLog(state, 'Docked at Haven — fuel full, hull repaired.');
  if (state.surveyed >= SITES.length) {
    state.score += Math.round(state.clock) * SCORE.timePerSecond;
    events |= EVENT_WIN;
    addLog(state, `MISSION COMPLETE — time bonus +${Math.round(state.clock) * SCORE.timePerSecond}`);
  }
  return events;
}
