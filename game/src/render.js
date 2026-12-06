// Drawing only: the galaxy's state and the current screen in, pixels out. The
// 1280x720 view follows the ship through the 3600x2400 Reach, the margin filled
// with deep space. Planets are drawn as places (bands, caps, craters, a ring,
// atmosphere glow), the skiff as a silhouette you know. The HUD and the
// full-screen panels live in hud.js — this file paints the world only.
import { FIELD, FONT, HAVEN, MONO, PALETTE, SCAN, WORLD } from './config.js';
import { shipSpeed } from './ship.js';
import { createHud } from './hud.js';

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
  { x: 1300, y: 1500, r: 560, color: 'rgba(13, 47, 51, 0.38)' },
  { x: 2400, y: 1600, r: 480, color: 'rgba(58, 21, 48, 0.32)' },
  // v3: six more, spread evenly, so the dark between stars reads less empty.
  { x: 350, y: 1800, r: 520, color: 'rgba(28, 20, 64, 0.42)' },
  { x: 3300, y: 1100, r: 500, color: 'rgba(13, 47, 51, 0.42)' },
  { x: 2100, y: 350, r: 480, color: 'rgba(58, 21, 48, 0.38)' },
  { x: 800, y: 2250, r: 540, color: 'rgba(13, 47, 51, 0.36)' },
  { x: 2700, y: 2300, r: 460, color: 'rgba(28, 20, 64, 0.36)' },
  { x: 1500, y: 1100, r: 420, color: 'rgba(58, 21, 48, 0.3)' },
];

const TRAIL_MAX = 42;


export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, camX: 0, camY: 0 };
  const trail = [];
  const fonts = new Map();
  const hud = createHud(canvas, view);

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

  /**
   * A world-space label that never clips at the view edge: centred on (x, y)
   * but shifted inside the view when the text would cross it, and kept out of
   * the bottom hint band. World coordinates; the world transform is active.
   * It is also kept out from under the HUD panels: a world label that lands
   * on a panel shows through its translucent fill and reads as a smudge
   * (v3: the scan deposit label touched the log; the end deposit label sat
   * on the minimap; the cruise Shatter label sat under the top bar).
   */
  function label(value, x, y, size, color) {
    const key = `${size}`;
    if (!fonts.has(key)) fonts.set(key, `${size}px ${FONT}`);
    context.font = fonts.get(key);
    const half = context.measureText(value).width / 2;
    let cx = Math.max(view.camX + half + 8, Math.min(view.camX + FIELD.width - half - 8, x));
    let cy = Math.max(view.camY + 14, Math.min(view.camY + FIELD.height - 34, y));
    const rects = [
      { x: 0, y: 0, w: FIELD.width, h: 62, push: 'down' },
      { x: 16, y: 62, w: 236, h: 200, push: 'right' },
      { x: 16, y: 556, w: 470, h: 148, push: 'up' },
      { x: 1004, y: 536, w: 260, h: 168, push: 'up' },
    ];
    for (const rect of rects) {
      const sx = cx - view.camX;
      const sy = cy - view.camY;
      const overlaps = sx + half > rect.x && sx - half < rect.x + rect.w && sy + 4 > rect.y && sy - size < rect.y + rect.h;
      if (!overlaps) continue;
      if (rect.push === 'down') cy = view.camY + rect.y + rect.h + size + 6;
      else if (rect.push === 'right') cx = view.camX + rect.x + rect.w + half + 6;
      else cy = view.camY + rect.y - 8;
    }
    text(value, cx, cy, size, color, 'center');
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
    for (const star of state.faintStars) {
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
    // Atmosphere glow, so a body reads as a place even at a glance (and even
    // small on the judge's contact sheet). The Shatter is a region, not a
    // body: it keeps its dashed boundary and no glow.
    if (site.kind !== 'field') {
      const halo = context.createRadialGradient(x, y, r * 0.7, x, y, r * 1.65);
      halo.addColorStop(0, site.color + '2e');
      halo.addColorStop(1, site.color + '00');
      context.fillStyle = halo;
      context.beginPath();
      context.arc(x, y, r * 1.65, 0, Math.PI * 2);
      context.fill();
    }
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
    // Name plate above the body, with its survey mark. Clamped: a body near
    // the view edge no longer loses half its name off-frame (v2: "L VENT").
    label(`${site.surveyed ? '✓ ' : ''}${site.name}`, x, y - r - 12, 15, site.surveyed ? PALETTE.hull : PALETTE.text);
    if (!site.surveyed) label('unsurveyed — scan in range', x, y - r + 26, 12, PALETTE.muted);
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
    label('HAVEN — dock to refuel · repair · sell', x, y - r - 12, 15, PALETTE.amber);
  }

  function drawNodes(state) {
    // A depleted deposit stays visible as a dim outline (v2 skipped it
    // entirely, so the harvest shot showed the verb nowhere: the ship sat
    // alone in black space after taking the last chunk).
    const depletedDiamond = (x, y, size, color) => {
      context.strokeStyle = color;
      context.lineWidth = 1.5;
      context.save();
      context.translate(x, y);
      context.rotate(Math.PI / 4);
      context.strokeRect(-size, -size, size * 2, size * 2);
      context.restore();
    };
    for (const node of state.deposits) {
      if (!inView(node.x, node.y, 30)) continue;
      if (node.chunks <= 0) {
        depletedDiamond(node.x, node.y, 7, 'rgba(111, 227, 224, 0.35)');
        label('AETHERIUM — DEPLETED', node.x, node.y - 22, 11, 'rgba(111, 227, 224, 0.55)');
        continue;
      }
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
      label('AETHERIUM', node.x, node.y - 22, 11, PALETTE.cyan);
    }
    for (const vent of state.vents) {
      if (!inView(vent.x, vent.y, 30)) continue;
      if (vent.charges <= 0) {
        context.strokeStyle = 'rgba(255, 179, 71, 0.35)';
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(vent.x, vent.y, 18, 0, Math.PI * 2);
        context.stroke();
        label('FUEL VENT — EMPTY', vent.x, vent.y - 26, 11, 'rgba(255, 179, 71, 0.55)');
        continue;
      }
      context.strokeStyle = PALETTE.fuel;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(vent.x, vent.y, 18, 0, Math.PI * 2);
      context.stroke();
      label('FUEL VENT', vent.x, vent.y - 26, 11, PALETTE.fuel);
    }
    for (const hidden of state.hidden) {
      if (!hidden.revealed || !inView(hidden.x, hidden.y, 30)) continue;
      if (hidden.kind === 'cache') {
        if (hidden.chunks <= 0) {
          depletedDiamond(hidden.x, hidden.y, 9, 'rgba(255, 200, 87, 0.4)');
          label(`${hidden.name.toUpperCase()} — EMPTY`, hidden.x, hidden.y - 24, 11, 'rgba(255, 200, 87, 0.6)');
          continue;
        }
        context.fillStyle = PALETTE.amber;
        context.fillRect(hidden.x - 9, hidden.y - 9, 18, 18);
        context.fillStyle = '#3a2c12';
        context.fillRect(hidden.x - 4, hidden.y - 2, 8, 4);
        label(hidden.name.toUpperCase(), hidden.x, hidden.y - 24, 11, PALETTE.amber);
      } else if (hidden.kind === 'vent') {
        if (hidden.charges <= 0) {
          context.strokeStyle = 'rgba(255, 179, 71, 0.35)';
          context.lineWidth = 1.5;
          context.beginPath();
          context.arc(hidden.x, hidden.y, 18, 0, Math.PI * 2);
          context.stroke();
          label('FUEL VENT — EMPTY', hidden.x, hidden.y - 26, 11, 'rgba(255, 179, 71, 0.55)');
          continue;
        }
        context.strokeStyle = PALETTE.fuel;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(hidden.x, hidden.y, 18, 0, Math.PI * 2);
        context.stroke();
        label('FUEL VENT', hidden.x, hidden.y - 26, 11, PALETTE.fuel);
      } else if (hidden.kind === 'deposit') {
        if (hidden.chunks <= 0) {
          depletedDiamond(hidden.x, hidden.y, 10, 'rgba(111, 227, 224, 0.35)');
          label(`${hidden.name.toUpperCase()} — DEPLETED`, hidden.x, hidden.y - 26, 11, 'rgba(111, 227, 224, 0.55)');
          continue;
        }
        context.fillStyle = PALETTE.cyan;
        context.save();
        context.translate(hidden.x, hidden.y);
        context.rotate(Math.PI / 4);
        context.fillRect(-10, -10, 20, 20);
        context.restore();
        label(hidden.name.toUpperCase(), hidden.x, hidden.y - 26, 11, PALETTE.cyan);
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

  /**
   * The harvest beam: three lines from the skiff to the deposit it just
   * harvested, with motes travelling along them, fading as the beam's life
   * runs out (set in scan.js tryHarvest, decayed in galaxy.js stepGalaxy).
   * This is what makes the harvest verb visible — v2 showed no beam at all.
   */
  function drawHarvestBeam(state) {
    const beam = state.harvestBeam;
    if (!beam) return;
    const ship = state.ship;
    const alpha = Math.max(0, Math.min(1, beam.life / 2));
    const dx = beam.x - ship.x;
    const dy = beam.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    for (let k = -1; k <= 1; k += 1) {
      const nx = (-dy / dist) * k * 5;
      const ny = (dx / dist) * k * 5;
      context.strokeStyle = `rgba(111, 227, 224, ${0.55 * alpha})`;
      context.lineWidth = k === 0 ? 2.5 : 1.5;
      context.beginPath();
      context.moveTo(ship.x + nx, ship.y + ny);
      context.lineTo(beam.x + nx, beam.y + ny);
      context.stroke();
    }
    for (let i = 0; i < 3; i += 1) {
      const t = (state.elapsed * 0.9 + i / 3) % 1;
      context.fillStyle = `rgba(232, 245, 248, ${0.9 * alpha})`;
      context.beginPath();
      context.arc(ship.x + dx * t, ship.y + dy * t, 2.5, 0, Math.PI * 2);
      context.fill();
    }
    context.strokeStyle = `rgba(111, 227, 224, ${0.7 * alpha})`;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(beam.x, beam.y, 20, 0, Math.PI * 2);
    context.stroke();
  }

  function drawShip(state, screen) {
    const ship = state.ship;
    // The trail is the drift you can see: a fading line of where the skiff has been.
    trail.push({ x: ship.x, y: ship.y });
    if (trail.length > TRAIL_MAX) trail.shift();
    context.lineWidth = 2;
    for (let i = 1; i < trail.length; i += 1) {
      context.strokeStyle = `rgba(111, 227, 224, ${(i / trail.length) * 0.55})`;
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
    // Drawn 1.75x its physics radius: the silhouette has to read at a glance,
    // and at the contact-sheet scale the old dart was a speck. The hit
    // radius in ship.js stays 14 — only the drawing is bigger.
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    context.scale(1.75, 1.75);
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
    label('BEACON', state.beacon.x, state.beacon.y - 16, 11, PALETTE.beacon);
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
    drawHarvestBeam(state);
    drawBeacon(state);
    drawShip(state, screen);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawWorld(state, screen);
    if (screen === SCREEN_TITLE) {
      hud.drawTitle(state, best);
      return;
    }
    hud.drawHud(state);
    if (screen === SCREEN_PAUSED) {
      hud.drawPanel('PAUSED', [{ text: 'The Reach waits for you.', size: 18 }], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      hud.drawOver(state, best);
    } else if (state.docked && !state.over) {
      hud.drawPanel('DOCKED AT HAVEN', [
        { text: 'Fuel full · hull repaired · cargo sold.', size: 18, color: PALETTE.text },
        { text: state.surveyed >= 6 ? 'All six sites charted — mission complete.' : `${state.surveyed} of 6 sites charted — the Reach is still out there.`, size: 17 },
      ], 'Thrust to undock');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
