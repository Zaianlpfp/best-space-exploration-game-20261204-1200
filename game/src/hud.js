// The fiction's own instruments, and the full-screen panels: the top
// instrument bar (fuel, hull, clock, cargo, credits, survey, score), the
// six-site objective list, the ship's log, the minimap of the whole Reach,
// the discovery banner, and the title / paused / docked / mission-over
// panels. Drawing only — it reads the galaxy's state and paints pixels.
// One clear job: everything the player reads, nothing the world simulates.
import { FIELD, FONT, HAVEN, MONO, PALETTE, SHIP, WORLD } from './config.js';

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

export function createHud(canvas, view) {
  const context = canvas.getContext('2d');
  const fuelLabel = cachedLabel('FUEL ');
  const hullLabel = cachedLabel('HULL ');
  const timeLabel = cachedLabel('TIME ');
  const cargoLabel = cachedLabel('CARGO ');
  const creditsLabel = cachedLabel('CR ');
  const surveyLabel = cachedLabel('SURVEY ');
  const scoreLabel = cachedLabel('SCORE ');
  const fonts = new Map();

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

    // Minimap, bottom right. v3: bigger (260x168) with bigger dots, so it
    // reads at the contact-sheet scale instead of clumping into noise.
    const mapW = 260;
    const mapH = 168;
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
    for (const site of state.sites) dot(site.x, site.y, site.surveyed ? PALETTE.hull : site.color, 4);
    for (const node of state.deposits) if (node.chunks > 0) dot(node.x, node.y, PALETTE.cyan, 3);
    for (const hidden of state.hidden) if (hidden.revealed) dot(hidden.x, hidden.y, PALETTE.beacon, 3);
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

  /**
   * The mission-over result as a compact banner at the TOP RIGHT of the
   * frame. v2's centred 640x400 panel hid the world, the ship and Haven in
   * the end shot; a top-centre banner still covered Haven's label and the
   * top of its wheel (Haven docks at screen centre-left). Right-aligned, the
   * banner sits over empty sky and Haven + the ship stay fully visible.
   */
  function drawOverBanner(title, lines, prompt, accent) {
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const width = 700;
    const x = FIELD.width - width - 16;
    const y = 56;
    const height = 80 + lines.length * 24 + 40;
    const cx = x + width / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, cx, y + 44, 34, PALETTE.text, 'center');
    lines.forEach((line, i) => {
      text(line.text, cx, y + 80 + i * 24, line.size || 18, line.color || PALETTE.muted, 'center');
    });
    text(prompt, cx, y + height - 20, 16, PALETTE.amber, 'center');
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawOver(state, best) {
    if (state.won) {
      const timeBonus = Math.round(state.clock) * 2;
      drawOverBanner('MISSION COMPLETE', [
        { text: 'All six sites charted. The Wren is home.', size: 18, color: PALETTE.hull },
        { text: `Survey  ${state.surveyed} / 6 sites    ·    Credits  ${state.ship.credits} cr    ·    Time bonus  +${timeBonus}`, size: 17, color: PALETTE.text },
        { text: `Final score  ${state.score}`, size: 22, color: PALETTE.amber },
        { text: best > 0 ? `Best score: ${best}` : '', size: 15, color: PALETTE.muted },
      ], 'Press ENTER or click to fly again', PALETTE.hull);
    } else {
      drawOverBanner('MISSION FAILED', [
        { text: state.overReason, size: 18, color: PALETTE.danger },
        { text: `Sites charted  ${state.surveyed} / 6      Credits  ${state.ship.credits} cr`, size: 17, color: PALETTE.text },
        { text: `Score  ${state.score}`, size: 22, color: PALETTE.amber },
        { text: best > 0 ? `Best score: ${best}` : '', size: 15, color: PALETTE.muted },
      ], 'Press ENTER or click to try again', PALETTE.danger);
    }
  }

  return { drawHud, drawPanel, drawTitle, drawOver };
}
