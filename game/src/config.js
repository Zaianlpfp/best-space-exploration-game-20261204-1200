// Every tuning number, colour and place in one place. The playfield is a fixed
// 1280x720 logical view into a 3600x2400 world; the renderer scales the view to
// the window, so no rule below depends on the screen size.
//
// Fiction: the ember star Sable and its survey zone, the Sable Reach. The survey
// skiff SS Wren charts six sites for the mothership Haven before the mission
// clock runs out. All names, art and sounds are invented for this game.

export const FIELD = { width: 1280, height: 720 };
export const WORLD = { width: 3600, height: 2400 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Mission clock, in seconds: 6:00 to survey all six sites and dock at Haven. */
export const MISSION_SECONDS = 360;

export const SHIP = {
  x: 400,
  y: 1200,
  angle: -Math.PI / 2,
  radius: 14,
  thrustAccel: 300,
  turnRate: 3.4,
  maxSpeed: 400,
  /** Gentle drag, so a burn keeps carrying the ship: drift is real, and free. */
  drag: 0.045,
  brakeAccel: 220,
  fuelMax: 100,
  /** Fuel burned per second of full thrust; braking burns half. */
  thrustBurn: 5,
  brakeBurn: 2.5,
  hullMax: 100,
  cargoMax: 24,
};

export const SCAN = {
  range: 560,
  cooldown: 4,
  /** Seconds a scan pulse stays visible after it fires. */
  pulseLife: 1.6,
};

export const SCORE = {
  survey: 150,
  lead: 40,
  chunk: 25,
  timePerSecond: 2,
};

export const SITES = [
  {
    id: 'thessaly', name: 'THESSALY', kind: 'planet', x: 1500, y: 470, radius: 92,
    color: '#bfe3f0', dark: '#5d8ba0', blurb: 'Ice world. Frozen seas under a cracked shell.',
    lead: 'cache1',
  },
  {
    id: 'cinder', name: 'CINDER MOON', kind: 'moon', x: 2450, y: 700, radius: 54,
    color: '#d97b4a', dark: '#7a3a1e', blurb: 'Volcanic moon. Lava tubes glow through the dark.',
    lead: 'vent1',
  },
  {
    id: 'brumal', name: 'BRUMAL', kind: 'giant', x: 2950, y: 1650, radius: 150,
    color: '#d8a05a', dark: '#8a5a2a', blurb: 'Banded gas giant. Storms wider than worlds.',
    lead: 'motherlode',
  },
  {
    id: 'pale-ark', name: 'THE PALE ARK', kind: 'derelict', x: 900, y: 2050, radius: 42,
    color: '#9aa4b0', dark: '#4a525e', blurb: 'Derelict freighter. Silent for forty years.',
    lead: 'cache2',
  },
  {
    id: 'longtail', name: 'LONGTAIL', kind: 'comet', x: 1850, y: 2150, radius: 34,
    color: '#8fe3e0', dark: '#2e7f7c', blurb: 'Comet on a slow fall. Its tail points home.',
    lead: 'vent2',
  },
  {
    id: 'shatter', name: 'THE SHATTER', kind: 'field', x: 2150, y: 1300, radius: 330,
    color: '#b0a58e', dark: '#6e6350', blurb: 'Asteroid field. A planet that never formed.',
    lead: 'richfield',
  },
];

/** Haven, the mothership: dock here to refuel, repair and sell cargo. */
export const HAVEN = { x: 400, y: 1200, radius: 64, dockRange: 150 };

/** Hidden things a discovery reveals (a lead): not drawn or usable until revealed. */
export const HIDDEN = [
  { id: 'cache1', kind: 'cache', name: 'Supply cache', x: 1150, y: 900, chunks: 3 },
  { id: 'vent1', kind: 'vent', name: 'Fuel vent', x: 2750, y: 1150, charges: 3 },
  { id: 'motherlode', kind: 'deposit', name: 'Aetherium motherlode', x: 3250, y: 1950, chunks: 6 },
  { id: 'cache2', kind: 'cache', name: 'Ark strongbox', x: 620, y: 1780, chunks: 3 },
  { id: 'vent2', kind: 'vent', name: 'Fuel vent', x: 1500, y: 1900, charges: 3 },
  { id: 'richfield', kind: 'deposit', name: 'Rich aetherium vein', x: 2350, y: 1050, chunks: 5 },
];

/** Visible aetherium deposits, seeded at world build. */
export const DEPOSITS = [
  { x: 1050, y: 700 }, { x: 1900, y: 800 }, { x: 2600, y: 1000 },
  { x: 1300, y: 1600 }, { x: 2400, y: 1950 }, { x: 800, y: 1400 },
  { x: 3100, y: 900 }, { x: 1750, y: 1150 },
];

/** Visible fuel vents, seeded at world build. */
export const VENTS = [
  { x: 700, y: 900, charges: 3 },
  { x: 1950, y: 1750, charges: 3 },
];

export const ASTEROIDS = { fieldCount: 26, driftCount: 10, minRadius: 9, maxRadius: 26 };

export const PALETTE = {
  backdrop: '#04060f',
  space: '#070b1a',
  nebulaA: '#1c1440',
  nebulaB: '#0d2f33',
  nebulaC: '#3a1530',
  star: '#e8f0ff',
  text: '#f2ead8',
  amber: '#ffc857',
  muted: '#9aa7bd',
  dim: '#5d6b84',
  panel: 'rgba(8, 14, 30, 0.82)',
  panelEdge: '#2c3d5e',
  fuel: '#ffb347',
  hull: '#7ddc8a',
  danger: '#ff6b5e',
  cyan: '#6fe3e0',
  log: '#c9d6ea',
  beacon: '#ffd76a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = '"SF Mono", "Cascadia Mono", Consolas, monospace';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'sable-reach.best';
