// The skiff's flight model, with no drawing and no browser in it: rotate, thrust,
// brake and drift. Thrust adds velocity in the nose direction and burns fuel;
// a gentle drag keeps speed bounded and lets a burn carry the ship a long way,
// so coasting is free and burning is the decision. Pure functions on a plain
// ship object, so the same code flies in the game and in the screenshot scenes.
import { SHIP, WORLD } from './config.js';

export function createShip() {
  return {
    x: SHIP.x,
    y: SHIP.y,
    vx: 0,
    vy: 0,
    angle: SHIP.angle,
    fuel: SHIP.fuelMax,
    hull: SHIP.hullMax,
    cargo: 0,
    credits: 0,
    thrusting: false,
    braking: false,
    /** Seconds of no fuel left while nearly stopped: adrift ends the mission. */
    adrift: 0,
    invulnerable: 0,
  };
}

/**
 * One fixed step. `input` carries thrust/left/right/brake booleans. Returns
 * nothing; the ship's fields are the result. Fuel at zero means no thrust and
 * no brake — the ship keeps whatever velocity it has.
 */
export function stepShip(ship, input, dt) {
  if (input.left) ship.angle -= SHIP.turnRate * dt;
  if (input.right) ship.angle += SHIP.turnRate * dt;

  ship.thrusting = false;
  ship.braking = false;
  if (ship.fuel > 0) {
    if (input.thrust) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrustAccel * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrustAccel * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.thrustBurn * dt);
      ship.thrusting = true;
    } else if (input.brake) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 1) {
        const nx = ship.vx / speed;
        const ny = ship.vy / speed;
        const cut = Math.min(speed, SHIP.brakeAccel * dt);
        ship.vx -= nx * cut;
        ship.vy -= ny * cut;
        ship.fuel = Math.max(0, ship.fuel - SHIP.brakeBurn * dt);
        ship.braking = true;
      }
    }
  }

  const drag = 1 - SHIP.drag * dt;
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // The Reach has an edge: bounce off it softly instead of leaving the map.
  if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > WORLD.width - 40) { ship.x = WORLD.width - 40; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > WORLD.height - 40) { ship.y = WORLD.height - 40; ship.vy = -Math.abs(ship.vy) * 0.5; }

  if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

  // Adrift: out of fuel and barely moving. The clock below counts it in galaxy.js.
  if (ship.fuel <= 0 && speed < 30) ship.adrift += dt;
  else ship.adrift = 0;
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}
