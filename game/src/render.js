// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Floodlit night match: stands and a bouncing crowd
// around a striped pitch, players as numbered discs, the ball with its shadow.
// The scoreboard and clock are DOM, updated here only when they change.
import { BALL, FIELD, FONT, GOAL, PALETTE, PITCH, PLAYER, TEAM } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const CX = PITCH.x + PITCH.width / 2;
const CY = PITCH.y + PITCH.height / 2;

/** Crowd dots, placed once on a fixed grid so every frame draws the same crowd. */
function buildCrowd() {
  const dots = [];
  const colours = [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD];
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let y = 26; y < PITCH.y - 12; y += 17) {
    for (let x = 24; x < FIELD.width - 24; x += 15) dots.push({ x, y, c: colours[Math.floor(rnd() * 4)], p: rnd() * 6.28 });
  }
  for (let y = PITCH.y + PITCH.height + 16; y < FIELD.height - 12; y += 17) {
    for (let x = 24; x < FIELD.width - 24; x += 15) dots.push({ x, y, c: colours[Math.floor(rnd() * 4)], p: rnd() * 6.28 });
  }
  for (let y = PITCH.y + 8; y < PITCH.y + PITCH.height - 8; y += 17) {
    for (let x = 24; x < PITCH.x - 16; x += 15) dots.push({ x, y, c: colours[Math.floor(rnd() * 4)], p: rnd() * 6.28 });
    for (let x = PITCH.x + PITCH.width + 18; x < FIELD.width - 24; x += 15) dots.push({ x, y, c: colours[Math.floor(rnd() * 4)], p: rnd() * 6.28 });
  }
  return dots;
}

export function createRenderer(canvas, board) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const crowd = buildCrowd();
  const fonts = new Map();
  let lastBoard = '';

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

  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function circle(x, y, radius, colour) {
    context.fillStyle = colour;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  function drawCrowd(now, bounce) {
    for (const dot of crowd) {
      const lift = bounce > 0
        ? Math.abs(Math.sin(now * 9 + dot.p)) * 11
        : Math.abs(Math.sin(now * 1.4 + dot.p)) * 1.5;
      circle(dot.x, dot.y - lift, 4.5, dot.c);
    }
  }

  function drawPitch() {
    for (let stripe = 0; stripe < 10; stripe += 1) {
      context.fillStyle = stripe % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.x + (stripe * PITCH.width) / 10, PITCH.y, PITCH.width / 10, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    context.beginPath();
    context.moveTo(CX, PITCH.y);
    context.lineTo(CX, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(CX, CY, 78, 0, Math.PI * 2);
    context.stroke();
    // Penalty boxes.
    context.strokeRect(PITCH.x, CY - 130, 120, 260);
    context.strokeRect(PITCH.x + PITCH.width - 120, CY - 130, 120, 260);
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + 78, CY, 4, 0, Math.PI * 2);
    context.arc(PITCH.x + PITCH.width - 78, CY, 4, 0, Math.PI * 2);
    context.fill();
    // Goals: a white frame and a net behind each line.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? -1 : 1;
      context.fillStyle = 'rgba(255,255,255,0.16)';
      context.fillRect(Math.min(gx, gx + dir * GOAL.depth), CY - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
      context.strokeStyle = '#ffffff';
      context.lineWidth = 4;
      context.strokeRect(Math.min(gx, gx + dir * GOAL.depth), CY - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
      context.lineWidth = 1;
      context.strokeStyle = 'rgba(255,255,255,0.45)';
      for (let i = 1; i < 4; i += 1) {
        const y = CY - GOAL.mouth / 2 + (i * GOAL.mouth) / 4;
        context.beginPath();
        context.moveTo(gx, y);
        context.lineTo(gx + dir * GOAL.depth, y);
        context.stroke();
      }
    }
  }

  function drawPlayers(state, screen) {
    const ball = state.ball;
    for (const player of state.players) {
      const team = player.team === 0 ? TEAM.home : TEAM.away;
      context.fillStyle = 'rgba(0,0,0,0.35)';
      context.beginPath();
      context.ellipse(player.x + 3, player.y + 9, 13, 5, 0, 0, Math.PI * 2);
      context.fill();
      circle(player.x, player.y, PLAYER.radius, team.colour);
      context.strokeStyle = team.dark;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.radius, 0, Math.PI * 2);
      context.stroke();
      text(String(player.index + 1), player.x, player.y + 5, 13, '#ffffff', 'center');
      if (player === state.controlled && screen === SCREEN_PLAY) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(player.x, player.y, PLAYER.radius + 6, 0, Math.PI * 2);
        context.stroke();
      }
      if (player.role === 'GK') {
        text('GK', player.x, player.y - PLAYER.radius - 6, 11, '#ffffff', 'center');
      }
    }
    if (ball.owner === null) {
      context.fillStyle = 'rgba(0,0,0,0.35)';
      context.beginPath();
      context.ellipse(ball.x + 2, ball.y + 6, 8, 3.5, 0, 0, Math.PI * 2);
      context.fill();
      circle(ball.x, ball.y, BALL.radius, PALETTE.ball);
      context.fillStyle = '#222222';
      context.beginPath();
      context.arc(ball.x, ball.y, 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawGoalBanner(state) {
    const scorer = state.goalTeam === 0 ? TEAM.home : TEAM.away;
    context.fillStyle = 'rgba(10,14,26,0.72)';
    context.fillRect(0, 250, FIELD.width, 110);
    text(`GOAL! ${scorer.name}`, FIELD.width / 2, 306, 52, PALETTE.gold, 'center');
    text(`${TEAM.home.short} ${state.score[0]}  —  ${state.score[1]} ${TEAM.away.short}`, FIELD.width / 2, 340, 24, PALETTE.text, 'center');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(16,21,39,0.94)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 24, PALETTE.gold, 'center');
  }

  function formatClock(seconds) {
    const total = Math.floor(seconds);
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  /** The DOM scoreboard and clock, rebuilt only when something changed. */
  function drawBoard(state, screen) {
    if (board === null) return;
    const key = `${state.score[0]}|${state.score[1]}|${formatClock(state.clock)}|${screen}|${Math.round(state.controlled.stamina)}`;
    if (key === lastBoard) return;
    lastBoard = key;
    board.score.textContent = `${state.score[0]} — ${state.score[1]}`;
    board.clock.textContent = formatClock(state.clock);
    board.stamina.style.width = `${Math.round(state.controlled.stamina)}%`;
    board.stamina.style.background = state.controlled.stamina < 25 ? '#e5534b' : PALETTE.gold;
  }

  const TITLE_LINES = [
    'Ember Rovers vs Tide United — three minutes under the floodlights.',
    'Move with arrows or WASD. Shift to sprint.',
    'Space to pass, Enter to shoot, click a teammate to pass to them.',
    '',
  ];
  const PAUSED_LINES = ['The floodlights will wait for you.'];
  const OVER_LINES = ['', ''];

  /** Paint one frame: stands, crowd, pitch, players, then the panel for the screen. */
  function draw(state, screen, best) {
    const now = performance.now() / 1000;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.fillStyle = PALETTE.stands;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Floodlight glow from the top corners.
    const glow = context.createRadialGradient(90, 20, 10, 90, 20, 420);
    glow.addColorStop(0, 'rgba(255,244,200,0.20)');
    glow.addColorStop(1, 'rgba(255,244,200,0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const glow2 = context.createRadialGradient(FIELD.width - 90, 20, 10, FIELD.width - 90, 20, 420);
    glow2.addColorStop(0, 'rgba(255,244,200,0.20)');
    glow2.addColorStop(1, 'rgba(255,244,200,0)');
    context.fillStyle = glow2;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    drawCrowd(now, state.crowd);
    drawPitch();
    drawPlayers(state, screen);
    if (state.phase === 'goal') drawGoalBanner(state);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[3] = best === null || best === '' ? '' : `Best result: ${best}`;
      drawPanel('Derby Under Lights', TITLE_LINES, 'Press Space or click to kick off');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const home = state.score[0];
      const away = state.score[1];
      const result = home > away ? 'Ember Rovers win the derby!' : away > home ? 'Tide United win the derby!' : 'A derby draw under the lights.';
      OVER_LINES[0] = `${TEAM.home.name} ${home} — ${away} ${TEAM.away.name}`;
      OVER_LINES[1] = result;
      drawPanel('Full time', OVER_LINES, 'Press Space or click to play again');
    }
    drawBoard(state, screen);
  }

  /** Convert a point in the canvas's CSS pixels to field coordinates. */
  function toField(clientX, clientY) {
    const ratio = window.devicePixelRatio || 1;
    return {
      x: (clientX * ratio - view.x) / view.scale,
      y: (clientY * ratio - view.y) / view.scale,
    };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
