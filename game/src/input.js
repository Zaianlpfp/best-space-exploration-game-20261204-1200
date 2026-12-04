// Keyboard and pointer input. Held keys steer and thrust; one-shot presses
// (scan, action, pause, confirm) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// A mouse click sets a nav beacon in world coordinates (the renderer draws the
// line to it); clicking also confirms on menus.
import { FIELD } from './config.js';

export const ACTION_SCAN = 1;
export const ACTION_USE = 2;
export const ACTION_PAUSE = 4;
export const ACTION_CONFIRM = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const THRUST = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const SCAN = new Set(['KeyE']);
const USE = new Set(['Space']);
const PAUSE = new Set(['KeyP', 'Escape']);
const CONFIRM = new Set(['Enter']);

export function createInput(target, toWorld) {
  let left = false;
  let right = false;
  let thrust = false;
  let brake = false;
  let actions = 0;
  let beacon = null;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (THRUST.has(event.code)) thrust = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (SCAN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (USE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_USE;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (THRUST.has(event.code)) thrust = false;
    else if (BRAKE.has(event.code)) brake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    thrust = false;
    brake = false;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    const rect = target.getBoundingClientRect();
    const viewX = ((event.clientX - rect.left) / rect.width) * FIELD.width;
    const viewY = ((event.clientY - rect.top) / rect.height) * FIELD.height;
    beacon = toWorld(viewX, viewY);
  });

  return {
    /** Held steering/thrust state for this frame. */
    held() {
      return { thrust, left, right, brake };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last clicked nav beacon in world coordinates, or null. */
    takeBeacon() {
      const taken = beacon;
      beacon = null;
      return taken;
    },
  };
}
