// Drawing only: the galaxy's state and the current screen in, pixels out. The
// 1280x720 view follows the ship through the 3600x2400 Reach, the margin filled
// with deep space. Planets are drawn as places (bands, caps, craters, a ring),
// the skiff as a silhouette you know, the HUD as the fiction's own instruments:
// fuel and hull bars, the mission clock, cargo and credits, the six-site
// objective list, the ship's log, and a minimap of the whole Reach. Text that
// holds a number is rebuilt only when the number changes, so a frame allocates
// almost nothing.
import { FIELD, FONT, HAVEN, MONO, PALETTE, SCAN, SHIP, WORLD } from './config.js';
import { shipSpeed } from './ship.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Nebula clouds, fixed in world coordinates: the Reach's deep-space backdrop. */
const NEBULAE = [
  { x: 700, y: 500, r: 620, color: 'rgba(28, 20, 64, 0.55)' },
  { x: 2900, y: 600, r: 540, color: 'rgba(13, 47, 51, 0.5)' },
  { x: 1800, y: 2000, r: 700, color: 'rgba(58, 21, 48, 0.45)' },
  { x: 3200, y: 1900, r: 420, color: 'rgba(28, 20, 64, 0.4)' },
];

const TRAIL_MAX = 42;

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, camX: 0, camY: 0 };
  const trail = [];
  const fuelLabel = cachedLabel('FUEL ');
  const hullLabel = cachedLabel('HULL ');
  const timeLabel = cachedLabel('TIME ');
  const cargoLabel = cachedLabel('CARGO ');
  const creditsLabel = cachedLabel('CR ');
  const surveyLabel = cachedLabel('SURVEY ');
  const scoreLabel = cachedLabel('SCORE ');
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, mono) {
    const key = `${size}${mono ? 'm' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${size}px ${mono ? MONO : FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function bar(x, y, w, h, frac, color, back) {
    context.fillStyle = back;
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  }

  function cameraFor(ship) {
    const cx = Math.max(FIELD.width / 2, Math.min(WORLD.width - FIELD.width / 2, ship.x));
    const cy = Math.max(FIELD.height / 2, Math.min(WORLD.height - FIELD.height / 2, ship.y));
    view.camX = cx - FIELD.width / 2;
    view.camY = cy - FIELD.height / 2;
  }

  function inView(x, y, pad) {
    return x > view.camX - pad && x < view.camX + FIELD.width + pad
      && y > view.camY - pad && y < view.camY + FIELD.height + pad;
  }

  function drawStarfield(state) {
    for (const nebula of NEBULAE) {
      if (!inView(nebula.x, nebula.y, nebula.r)) continue;
      const g = context.createRadialGradient(nebula.x, nebula.y, 0, nebula.x, nebula.y, nebula.r);
      g.addColorStop(0, nebula.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = g;
      context.fillRect(nebula.x - nebula.r, nebula.y - nebula.r, nebula.r * 2, nebula.r * 2);
    }
    for (const star of state.stars) {
      if (!inView(star.x, star.y, 4)) continue;
      context.globalAlpha = star.bright;
      context.fillStyle = PALETTE.star;
      context.fillRect(star.x, star.y, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  function drawPlanet(site) {
    if (!inView(site.x, site.y, site.radius + 30)) return;
    const { x, y, radius: r } = site;
    context.save();
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.clip();
    // The Shatter is a region, not a body: no filled disc, only its boundary.
    if (site.kind !== 'field') {
      context.fillStyle = site.color;
      context.fillRect(x - r, y - r, r * 2, r * 2);
    }
    if (site.kind === 'giant') {
      const bands = ['#d8a05a', '#a8763a', '#e8c184', '#8a5a2a', '#d8a05a', '#c08a4a'];
      for (let i = 0; i < bands.length; i += 1) {
        context.fillStyle = bands[i];
        context.fillRect(x - r, y - r + (i * r * 2) / bands.length, r * 2, r / 2.2);
      }
      context.fillStyle = '#b4502e';
      context.beginPath();
      context.ellipse(x + r * 0.3, y + r * 0.25, r * 0.34, r * 0.16, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
      context.save();
      context.strokeStyle = 'rgba(232, 193, 132, 0.75)';
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(x, y, r * 1.45, r * 0.32, -0.18, 0, Math.PI * 2);
      context.stroke();
      context.restore();
      context.save();
    } else if (site.kind === 'planet') {
      context.fillStyle = 'rgba(255,255,255,0.85)';
      context.beginPath();
      context.ellipse(x, y - r * 0.82, r * 0.55, r * 0.2, 0, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.ellipse(x, y + r * 0.85, r * 0.45, r * 0.16, 0, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(93,139,160,0.8)';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x - r * 0.5, y - r * 0.1);
      context.lineTo(x + r * 0.1, y + r * 0.3);
      context.lineTo(x + r * 0.55, y + r * 0.05);
      context.stroke();
    } else if (site.kind === 'moon') {
      context.fillStyle = site.dark;
      for (const [cx, cy, cr] of [[-0.35, -0.2, 0.22], [0.3, 0.15, 0.28], [0.05, -0.45, 0.16], [-0.1, 0.4, 0.18]]) {
        context.beginPath();
        context.arc(x + cx * r, y + cy * r, cr * r, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = '#ffb347';
      context.beginPath();
      context.arc(x + 0.3 * r, y + 0.15 * r, 4, 0, Math.PI * 2);
      context.fill();
    } else if (site.kind === 'derelict') {
      context.fillStyle = site.dark;
      context.fillRect(x - r, y - r * 0.35, r * 2, r * 0.7);
      context.fillStyle = site.color;
      context.fillRect(x - r * 0.7, y - r * 0.55, r * 1.4, r * 0.35);
      context.fillStyle = '#ffd76a';
      context.fillRect(x + r * 0.4, y - r * 0.1, 5, 5);
    } else if (site.kind === 'comet') {
      const tail = 130;
      const g = context.createLinearGradient(x, y, x - tail, y + tail * 0.4);
      g.addColorStop(0, 'rgba(143,227,224,0.7)');
      g.addColorStop(1, 'rgba(143,227,224,0)');
      context.fillStyle = g;
      context.beginPath();
      context.moveTo(x, y - 8);
      context.lineTo(x - tail, y + tail * 0.4);
      context.lineTo(x, y + 8);
      context.closePath();
      context.fill();
      context.fillStyle = site.color;
      context.beginPath();
      context.arc(x, y, r * 0.5, 0, Math.PI * 2);
      context.fill();
    } else if (site.kind === 'field') {
      context.setLineDash([10, 12]);
      context.strokeStyle = 'rgba(176,165,142,0.5)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    context.restore();
    // Shade the night side, so a body reads round. The field region stays flat.
    if (site.kind !== 'field') {
      const shade = context.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.2, x, y, r * 1.15);
      shade.addColorStop(0, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,10,0.42)');
      context.fillStyle = shade;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.fill();
    }
    // Name plate above the body, with its survey mark.
    text(`${site.surveyed ? '✓ ' : ''}${site.name}`, x, y - r - 12, 15, site.surveyed ? PALETTE.hull : PALETTE.text, 'center');
    if (!site.surveyed) text('unsurveyed — scan in range', x, y - r + 26, 12, PALETTE.muted, 'center');
  }

  function drawHaven(state) {
    const { x, y, radius: r } = HAVEN;
    if (!inView(x, y, r + 40)) return;
    context.strokeStyle = '#c9a35a';
    context.lineWidth = 6;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = '#8a6f3a';
    context.lineWidth = 3;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + state.elapsed * 0.05;
      context.beginPath();
      context.moveTo(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35);
      context.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      context.stroke();
    }
    context.fillStyle = '#e8c184';
    context.beginPath();
    context.arc(x, y, r * 0.32, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#3a2c12';
    context.beginPath();
    context.arc(x, y, r * 0.18, 0, Math.PI * 2);
    context.fill();
    text('HAVEN — dock to refuel · repair · sell', x, y - r - 12, 15, PALETTE.amber, 'center');
  }

  function drawNodes(state) {
    for (const node of state.deposits) {
      if (node.chunks <= 0 || !inView(node.x, node.y, 30)) continue;
      context.fillStyle = PALETTE.cyan;
      context.save();
      context.translate(node.x, node.y);
      context.rotate(Math.PI / 4);
      context.fillRect(-7, -7, 14, 14);
      context.restore();
      context.fillStyle = 'rgba(111,227,224,0.35)';
      context.beginPath();
      context.arc(node.x, node.y, 16, 0, Math.PI * 2);
      context.fill();
      text('AETHERIUM', node.x, node.y - 22, 11, PALETTE.cyan, 'center');
    }
    for (const vent of state.vents) {
      if (vent.charges <= 0 || !inView(vent.x, vent.y, 30)) continue;
      context.strokeStyle = PALETTE.fuel;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(vent.x, vent.y, 18, 0, Math.PI * 2);
      context.stroke();
      text('FUEL VENT', vent.x, vent.y - 26, 11, PALETTE.fuel, 'center');
    }
    for (const hidden of state.hidden) {
      if (!hidden.revealed || !inView(hidden.x, hidden.y, 30)) continue;
      if (hidden.kind === 'cache') {
        if (hidden.chunks <= 0) continue;
        context.fillStyle = PALETTE.amber;
        context.fillRect(hidden.x - 9, hidden.y - 9, 18, 18);
        context.fillStyle = '#3a2c12';
        context.fillRect(hidden.x - 4, hidden.y - 2, 8, 4);
        text(hidden.name.toUpperCase(), hidden.x, hidden.y - 24, 11, PALETTE.amber, 'center');
      } else if (hidden.kind === 'vent') {
        if (hidden.charges <= 0) continue;
        context.strokeStyle = PALETTE.fuel;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(hidden.x, hidden.y, 18, 0, Math.PI * 2);
        context.stroke();
        text('FUEL VENT', hidden.x, hidden.y - 26, 11, PALETTE.fuel, 'center');
      } else if (hidden.kind === 'deposit') {
        if (hidden.chunks <= 0) continue;
        context.fillStyle = PALETTE.cyan;
        context.save();
        context.translate(hidden.x, hidden.y);
        context.rotate(Math.PI / 4);
        context.fillRect(-10, -10, 20, 20);
        context.restore();
        text(hidden.name.toUpperCase(), hidden.x, hidden.y - 26, 11, PALETTE.cyan, 'center');
      }
    }
    for (const rock of state.asteroids) {
      if (!inView(rock.x, rock.y, rock.radius + 4)) continue;
      context.save();
      context.translate(rock.x, rock.y);
      context.rotate(rock.rot);
      context.fillStyle = '#8d8578';
      context.beginPath();
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * Math.PI * 2;
        const rr = rock.radius * (0.75 + ((i * 37) % 10) / 40);
        if (i === 0) context.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else context.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      context.closePath();
      context.fill();
      context.fillStyle = '#6e6350';
      context.beginPath();
      context.arc(-rock.radius * 0.2, -rock.radius * 0.1, rock.radius * 0.25, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }

  function drawShip(state, screen) {
    const ship = state.ship;
    // The trail is the drift you can see: a fading line of where the skiff has been.
    trail.push({ x: ship.x, y: ship.y });
    if (trail.length > TRAIL_MAX) trail.shift();
    context.lineWidth = 2;
    for (let i = 1; i < trail.length; i += 1) {
      context.strokeStyle = `rgba(111, 227, 224, ${(i / trail.length) * 0.4})`;
      context.beginPath();
      context.moveTo(trail[i - 1].x, trail[i - 1].y);
      context.lineTo(trail[i].x, trail[i].y);
      context.stroke();
    }
    // Scan range: a faint dashed ring, so the player can see what a scan reaches.
    if (screen === SCREEN_PLAY) {
      context.setLineDash([6, 10]);
      context.strokeStyle = state.scanCooldown > 0 ? 'rgba(111,227,224,0.12)' : 'rgba(111,227,224,0.3)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(ship.x, ship.y, SCAN.range, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    // The scan pulse itself: a bright ring racing out from the ship.
    if (state.pulse > 0) {
      const frac = 1 - state.pulse / SCAN.pulseLife;
      context.strokeStyle = `rgba(111, 227, 224, ${0.9 * (1 - frac)})`;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(ship.x, ship.y, 20 + frac * SCAN.range, 0, Math.PI * 2);
      context.stroke();
    }
    // The skiff: a dart you know at a glance, flame on when it burns.
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flick = 26 + Math.sin(state.elapsed * 47) * 6;
      context.fillStyle = '#ff9a3d';
      context.beginPath();
      context.moveTo(-12, -6);
      context.lineTo(-12 - flick, 0);
      context.lineTo(-12, 6);
      context.closePath();
      context.fill();
      context.fillStyle = '#ffe08a';
      context.beginPath();
      context.moveTo(-12, -3);
      context.lineTo(-12 - flick * 0.6, 0);
      context.lineTo(-12, 3);
      context.closePath();
      context.fill();
    }
    const blink = ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0;
    if (!blink) {
      context.fillStyle = '#f2f5f8';
      context.beginPath();
      context.moveTo(18, 0);
      context.lineTo(-12, -11);
      context.lineTo(-6, 0);
      context.lineTo(-12, 11);
      context.closePath();
      context.fill();
      context.fillStyle = '#ff7a3d';
      context.beginPath();
      context.moveTo(14, 0);
      context.lineTo(-2, -5);
      context.lineTo(-2, 5);
      context.closePath();
      context.fill();
    }
    context.restore();
    // The drift vector: a short line ahead of the nose showing where velocity points.
    const speed = shipSpeed(ship);
    if (speed > 40) {
      context.strokeStyle = 'rgba(242, 245, 248, 0.35)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(ship.x, ship.y);
      context.lineTo(ship.x + (ship.vx / speed) * 46, ship.y + (ship.vy / speed) * 46);
      context.stroke();
    }
  }

  function drawBeacon(state) {
    if (!state.beacon) return;
    const ship = state.ship;
    context.setLineDash([4, 8]);
    context.strokeStyle = 'rgba(255, 215, 106, 0.55)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(ship.x, ship.y);
    context.lineTo(state.beacon.x, state.beacon.y);
    context.stroke();
    context.setLineDash([]);
    context.strokeStyle = PALETTE.beacon;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(state.beacon.x, state.beacon.y, 10, 0, Math.PI * 2);
    context.stroke();
    text('BEACON', state.beacon.x, state.beacon.y - 16, 11, PALETTE.beacon, 'center');
  }

  function drawWorld(state, screen) {
    cameraFor(state.ship);
    context.setTransform(view.scale, 0, 0, view.scale, view.x - view.camX * view.scale, view.y - view.camY * view.scale);
    context.fillStyle = PALETTE.space;
    context.fillRect(view.camX, view.camY, FIELD.width, FIELD.height);
    drawStarfield(state);
    drawHaven(state);
    for (const site of state.sites) drawPlanet(site);
    drawNodes(state);
    drawBeacon(state);
    drawShip(state, screen);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  function mmss(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    return `${String(Math.floor(s / 60)).padStart(1, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function drawHud(state) {
    const ship = state.ship;
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // Top instrument bar.
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 0, FIELD.width, 48);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 48, FIELD.width, 2);
    text('SABLE REACH', 16, 31, 20, PALETTE.text, 'left');
    text(fuelLabel(Math.round(ship.fuel)), 190, 31, 18, ship.fuel < 25 ? PALETTE.danger : PALETTE.fuel, 'left');
    bar(268, 17, 110, 14, ship.fuel / SHIP.fuelMax, ship.fuel < 25 ? PALETTE.danger : PALETTE.fuel, '#2a2118');
    text(hullLabel(Math.round(ship.hull)), 398, 31, 18, ship.hull < 30 ? PALETTE.danger : PALETTE.hull, 'left');
    bar(476, 17, 110, 14, ship.hull / SHIP.hullMax, ship.hull < 30 ? PALETTE.danger : PALETTE.hull, '#18241a');
    text(timeLabel(mmss(state.clock)), 640, 31, 18, state.clock < 60 ? PALETTE.danger : PALETTE.text, 'left');
    text(cargoLabel(`${ship.cargo}/${SHIP.cargoMax}`), 790, 31, 18, PALETTE.cyan, 'left');
    text(creditsLabel(ship.credits), 920, 31, 18, PALETTE.amber, 'left');
    text(surveyLabel(`${state.surveyed}/6`), 1030, 31, 18, PALETTE.hull, 'left');
    text(scoreLabel(state.score), 1264, 31, 18, PALETTE.text, 'right');

    // Objective list, left.
    context.fillStyle = PALETTE.panel;
    context.fillRect(16, 62, 236, 196);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(16, 62, 236, 2);
    text('CHART THE REACH', 28, 88, 15, PALETTE.amber, 'left');
    state.sites.forEach((site, i) => {
      const y = 112 + i * 22;
      const d = Math.round(Math.hypot(site.x - ship.x, site.y - ship.y) / 10);
      text(site.surveyed ? '✓' : '○', 28, y, 15, site.surveyed ? PALETTE.hull : PALETTE.muted, 'left');
      text(site.name, 50, y, 14, site.surveyed ? PALETTE.muted : PALETTE.text, 'left');
      if (!site.surveyed) text(`${d} km`, 236, y, 13, PALETTE.muted, 'right');
    });
    text('Then dock at Haven.', 28, 246, 13, PALETTE.muted, 'left');

    // Ship's log, bottom left.
    context.fillStyle = PALETTE.panel;
    context.fillRect(16, 556, 470, 148);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(16, 556, 470, 2);
    text("SHIP'S LOG", 28, 580, 14, PALETTE.amber, 'left');
    state.log.slice(0, 5).forEach((line, i) => {
      text(line, 28, 604 + i * 20, 13, i === 0 ? PALETTE.log : PALETTE.muted, 'left', true);
    });

    // Minimap, bottom right.
    const mapW = 220;
    const mapH = 148;
    const mapX = FIELD.width - mapW - 16;
    const mapY = FIELD.height - mapH - 16;
    context.fillStyle = PALETTE.panel;
    context.fillRect(mapX, mapY, mapW, mapH);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(mapX, mapY, mapW, 2);
    const sx = mapW / WORLD.width;
    const sy = mapH / WORLD.height;
    const dot = (x, y, color, r) => {
      context.fillStyle = color;
      context.fillRect(mapX + x * sx - r, mapY + y * sy - r, r * 2, r * 2);
    };
    dot(HAVEN.x, HAVEN.y, PALETTE.amber, 4);
    for (const site of state.sites) dot(site.x, site.y, site.surveyed ? PALETTE.hull : site.color, 3);
    for (const node of state.deposits) if (node.chunks > 0) dot(node.x, node.y, PALETTE.cyan, 2);
    for (const hidden of state.hidden) if (hidden.revealed) dot(hidden.x, hidden.y, PALETTE.beacon, 2);
    context.strokeStyle = 'rgba(242,245,248,0.6)';
    context.lineWidth = 1;
    context.strokeRect(mapX + view.camX * sx, mapY + view.camY * sy, FIELD.width * sx, FIELD.height * sy);
    context.fillStyle = '#ffffff';
    context.save();
    context.translate(mapX + ship.x * sx, mapY + ship.y * sy);
    context.rotate(ship.angle);
    context.beginPath();
    context.moveTo(6, 0);
    context.lineTo(-4, -4);
    context.lineTo(-4, 4);
    context.closePath();
    context.fill();
    context.restore();
    text('THE REACH', mapX + 8, mapY + 16, 11, PALETTE.muted, 'left');

    // Context hint, bottom centre (not over the mission-over panel).
    const nearDeposit = !state.over && (state.deposits.some((n) => n.chunks > 0 && Math.hypot(n.x - ship.x, n.y - ship.y) <= 90)
      || state.hidden.some((n) => n.revealed && (n.kind === 'deposit' || n.kind === 'cache') && n.chunks > 0 && Math.hypot(n.x - ship.x, n.y - ship.y) <= 90));
    const nearVent = [...state.vents, ...state.hidden].some((v) => v.kind === 'vent' && v.charges > 0 && v.revealed !== false && Math.hypot(v.x - ship.x, v.y - ship.y) <= 100);
    const nearHaven = Math.hypot(HAVEN.x - ship.x, HAVEN.y - ship.y) <= HAVEN.dockRange;
    const hint = nearHaven
      ? 'SPACE — dock at Haven'
      : nearDeposit
        ? 'SPACE — harvest aetherium'
        : nearVent
          ? 'SPACE — tap the fuel vent'
          : state.scanCooldown > 0
            ? 'WASD fly · E scan · SPACE harvest · CLICK beacon · P pause'
            : 'E — SCAN   ·   WASD fly   ·   SPACE harvest / dock   ·   CLICK beacon   ·   P pause';
    if (!state.over) {
      text(hint, FIELD.width / 2, 712, 14, nearHaven || nearDeposit || nearVent ? PALETTE.amber : PALETTE.muted, 'center');
    }

    // Discovery banner.
    if (state.bannerLife > 0) {
      const alpha = Math.min(1, state.bannerLife);
      context.globalAlpha = alpha;
      const w = 560;
      context.fillStyle = 'rgba(58, 44, 18, 0.9)';
      context.fillRect((FIELD.width - w) / 2, 62, w, 40);
      context.strokeStyle = PALETTE.amber;
      context.lineWidth = 2;
      context.strokeRect((FIELD.width - w) / 2, 62, w, 40);
      text(state.banner, FIELD.width / 2, 89, 19, PALETTE.amber, 'center');
      context.globalAlpha = 1;
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawPanel(title, lines, prompt, accent) {
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const width = 640;
    const height = 150 + lines.length * 30 + 70;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 64, 40, PALETTE.text, 'center');
    lines.forEach((line, i) => {
      text(line.text, FIELD.width / 2, y + 112 + i * 30, line.size || 18, line.color || PALETTE.muted, 'center');
    });
    text(prompt, FIELD.width / 2, y + height - 30, 20, PALETTE.amber, 'center');
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawTitle(state, best) {
    drawPanel('SABLE REACH', [
      { text: 'Survey of the Ember Star — chart all six sites, then dock at Haven.', size: 18, color: PALETTE.text },
      { text: 'Thrust burns fuel. Coast when you can. A scan answers; a discovery', size: 17 },
      { text: 'reveals a lead. The clock runs 6:00 — the Reach rewards going further.', size: 17 },
      { text: 'WASD / arrows — fly      E — scan      SPACE — harvest / dock', size: 16, color: PALETTE.log },
      { text: 'CLICK — set a nav beacon      P — pause      M — mute', size: 16, color: PALETTE.log },
      { text: best > 0 ? `Best survey score: ${best}` : 'First survey of the Reach. Good hunting, pilot.', size: 16, color: PALETTE.amber },
    ], 'Press ENTER or click to launch');
  }

  function drawOver(state, best) {
    if (state.won) {
      const timeBonus = Math.round(state.clock) * 2;
      drawPanel('MISSION COMPLETE', [
        { text: 'All six sites charted. The Wren is home.', size: 20, color: PALETTE.hull },
        { text: `Survey data  ${state.surveyed} / 6 sites`, size: 18, color: PALETTE.text },
        { text: `Credits earned  ${state.ship.credits} cr`, size: 18, color: PALETTE.text },
        { text: `Time bonus  +${timeBonus}  (clock ${mmss(state.clock)} left)`, size: 18, color: PALETTE.text },
        { text: `Final score  ${state.score}`, size: 22, color: PALETTE.amber },
        { text: best > 0 ? `Best score: ${best}` : '', size: 16, color: PALETTE.muted },
      ], 'Press ENTER or click to fly again', PALETTE.hull);
    } else {
      drawPanel('MISSION FAILED', [
        { text: state.overReason, size: 19, color: PALETTE.danger },
        { text: `Sites charted  ${state.surveyed} / 6      Credits  ${state.ship.credits} cr`, size: 18, color: PALETTE.text },
        { text: `Score  ${state.score}`, size: 22, color: PALETTE.amber },
        { text: best > 0 ? `Best score: ${best}` : '', size: 16, color: PALETTE.muted },
      ], 'Press ENTER or click to try again', PALETTE.danger);
    }
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawWorld(state, screen);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', [{ text: 'The Reach waits for you.', size: 18 }], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawOver(state, best);
    } else if (state.docked && !state.over) {
      drawPanel('DOCKED AT HAVEN', [
        { text: 'Fuel full · hull repaired · cargo sold.', size: 18, color: PALETTE.text },
        { text: state.surveyed >= 6 ? 'All six sites charted — mission complete.' : `${state.surveyed} of 6 sites charted — the Reach is still out there.`, size: 17 },
      ], 'Thrust to undock');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
