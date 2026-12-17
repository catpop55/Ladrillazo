// Dibuja el estado del juego en un <canvas> con estética pixel-art.
// No contiene lógica de juego: solo lee el estado.
// `flip` rota la vista 180° para que el jugador B vea su plataforma abajo.
// Efectos (solo visuales): partículas al romper ladrillos, temblor de pantalla en los goles,
// destello en la zona del jugador que recibe daño y estela de la bola.

import {
  COLS,
  ROWS,
  PADDLE_ROW,
  COUNTDOWN_TICKS,
  TICK_MS,
  BALL_MOVE_EVERY,
  SPEEDUP_TICK,
} from '../../game/constants.js';
import { idx } from '../../game/board.js';
import { paddleHalf, isActive } from '../../game/paddle.js';
import { POWER_INFO, PLAYER_COLORS } from './powerInfo.js';

const CELL = 28;
const BRICK_COLORS = { 1: '#4fc36b', 2: '#f2a541', 3: '#e2484d' };

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift) => Math.min(255, Math.max(0, ((n >> shift) & 255) + amount));
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

const lerp = (a, b, t) => a + (b - a) * t;

export function createRenderer(canvas, { flip = false } = {}) {
  const ctx = canvas.getContext('2d');
  canvas.width = COLS * CELL;
  canvas.height = ROWS * CELL;

  // Convierte coordenadas del tablero a píxeles (con rotación si es el jugador B).
  const px = (x) => (flip ? COLS - 1 - x : x) * CELL;
  const py = (y) => (flip ? ROWS - 1 - y : y) * CELL;

  function block(x, y, color, inset = 2) {
    const X = px(x) + inset;
    const Y = py(y) + inset;
    const size = CELL - inset * 2;
    ctx.fillStyle = color;
    ctx.fillRect(X, Y, size, size);
    // Biselado pixel-art: luz arriba-izquierda, sombra abajo-derecha.
    ctx.fillStyle = shade(color, 60);
    ctx.fillRect(X, Y, size, 3);
    ctx.fillRect(X, Y, 3, size);
    ctx.fillStyle = shade(color, -70);
    ctx.fillRect(X, Y + size - 3, size, 3);
    ctx.fillRect(X + size - 3, Y, 3, size);
  }

  function drawBackground() {
    ctx.fillStyle = '#12122a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#1d1d3d';
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) ctx.fillRect(px(x) + CELL / 2 - 1, py(y) + CELL / 2 - 1, 2, 2);
    }
    // Zonas de gol de cada jugador.
    for (const player of ['A', 'B']) {
      ctx.fillStyle = PLAYER_COLORS[player] + '22';
      ctx.fillRect(0, py(PADDLE_ROW[player]), canvas.width, CELL);
    }
  }

  function drawBricks(bricks) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const hp = bricks[idx(x, y)];
        if (hp === 0) continue;
        block(x, y, BRICK_COLORS[hp]);
        // El número de golpes que le quedan (el "tablero de números").
        ctx.font = '10px "Press Start 2P", monospace';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillText(String(hp), px(x) + CELL / 2 + 1, py(y) + CELL / 2 + 2);
      }
    }
  }

  // ---------- Efectos ----------
  let particles = []; // { x, y, vx, vy, born, life, color } en píxeles
  let shake = { until: 0, power: 0 };
  const flashes = { A: 0, B: 0 }; // momento hasta el que se ilumina la zona de cada jugador
  const trail = []; // últimas posiciones dibujadas de la bola

  function burst(x, y, color, count, now) {
    const cx = px(x) + CELL / 2;
    const cy = py(y) + CELL / 2;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random();
      const speed = 0.05 + Math.random() * 0.15;
      particles.push({ x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, born: now, life: 400 + Math.random() * 300, color });
    }
  }

  /** Recibe los eventos de detectEvents() y lanza los efectos correspondientes. */
  function addEvents(events) {
    const now = performance.now();
    for (const e of events) {
      if (e.type === 'break') burst(e.x, e.y, BRICK_COLORS[e.hp], 12, now);
      else if (e.type === 'hit') burst(e.x, e.y, BRICK_COLORS[e.hp], 4, now);
      else if (e.type === 'goal' || e.type === 'damage') {
        const strong = e.type === 'goal';
        shake = { until: now + (strong ? 350 : 180), power: strong ? 7 : 3 };
        flashes[e.player] = now + 450;
      }
    }
  }

  function drawParticles(now) {
    particles = particles.filter((p) => now - p.born < p.life);
    for (const p of particles) {
      const age = now - p.born;
      ctx.globalAlpha = 1 - age / p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x + p.vx * age - 2, p.y + p.vy * age + 0.0002 * age * age - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawFlashes(now) {
    for (const player of ['A', 'B']) {
      if (now >= flashes[player]) continue;
      ctx.globalAlpha = ((flashes[player] - now) / 450) * 0.5;
      ctx.fillStyle = '#ff3b3b';
      const y = py(PADDLE_ROW[player]);
      ctx.fillRect(0, Math.min(y, canvas.height - CELL * 3), canvas.width, CELL * 3);
    }
    ctx.globalAlpha = 1;
  }

  function drawTrail(x, y) {
    trail.push({ x, y });
    if (trail.length > 6) trail.shift();
    trail.forEach((t, i) => {
      ctx.globalAlpha = (i / trail.length) * 0.35;
      ctx.fillStyle = '#b9b9ff';
      const X = (flip ? COLS - 1 - t.x : t.x) * CELL;
      const Y = (flip ? ROWS - 1 - t.y : t.y) * CELL;
      ctx.fillRect(X + 9, Y + 9, CELL - 18, CELL - 18);
    });
    ctx.globalAlpha = 1;
  }

  function drawPaddle(state, player, x) {
    const fx = state.fx[player];
    const half = paddleHalf(fx, state.tick);
    const frozen = isActive(fx.freeze, state.tick);
    const color = frozen ? POWER_INFO.freeze.color : PLAYER_COLORS[player];
    const y = PADDLE_ROW[player];
    const left = Math.min(px(x - half), px(x + half));
    const width = (half * 2 + 1) * CELL;
    ctx.fillStyle = shade(color, -60);
    ctx.fillRect(left + 1, py(y) + 6, width - 2, CELL - 12);
    ctx.fillStyle = color;
    ctx.fillRect(left + 1, py(y) + 6, width - 2, CELL - 16);
    if (isActive(fx.shield, state.tick)) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(left - 2, py(y) + 2, width + 4, CELL - 4);
    }
  }

  function drawBall(x, y) {
    const X = (flip ? COLS - 1 - x : x) * CELL;
    const Y = (flip ? ROWS - 1 - y : y) * CELL;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(X + 7, Y + 7, CELL - 14, CELL - 14);
    ctx.fillStyle = '#b9b9ff';
    ctx.fillRect(X + 7, Y + CELL - 11, CELL - 14, 4);
  }

  function drawIcon(x, y, kind, glow) {
    const info = POWER_INFO[kind];
    ctx.fillStyle = glow ? info.color : info.color + '55';
    ctx.fillRect(px(x) + 3, py(y) + 3, CELL - 6, CELL - 6);
    ctx.font = `${CELL - 10}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.icon, px(x) + CELL / 2, py(y) + CELL / 2 + 1);
  }

  function drawOverlay(text, sub = '') {
    ctx.fillStyle = 'rgba(10, 10, 30, 0.7)';
    ctx.fillRect(0, canvas.height / 2 - 60, canvas.width, 120);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px "Press Start 2P", monospace';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 - 10);
    ctx.font = '14px "Press Start 2P", monospace';
    ctx.fillText(sub, canvas.width / 2, canvas.height / 2 + 32);
  }

  // La bola solo se mueve cada BALL_MOVE_EVERY ticks: se anima durante todo ese
  // intervalo (no solo durante un tick) para que el movimiento sea continuo.
  let ballAnim = null; // { from: {x, y}, to: {x, y}, start }

  function ballPosition(state, now) {
    const { x, y } = state.ball;
    if (!ballAnim || ballAnim.to.x !== x || ballAnim.to.y !== y) {
      const from = ballAnim ? ballAnim.to : { x, y };
      // Si la bola ha "saltado" (saque tras gol), no se interpola.
      const jumped = Math.abs(x - from.x) > 1 || Math.abs(y - from.y) > 1;
      ballAnim = { from: jumped ? { x, y } : from, to: { x, y }, start: now };
    }
    const ticksPerMove = state.tick >= SPEEDUP_TICK ? 1 : BALL_MOVE_EVERY;
    const t = Math.min(1, (now - ballAnim.start) / (ticksPerMove * TICK_MS));
    return { x: lerp(ballAnim.from.x, x, t), y: lerp(ballAnim.from.y, y, t) };
  }

  /**
   * prev/curr: estados de dos ticks consecutivos. alpha (0..1): fracción del tick
   * transcurrida, para interpolar plataformas y bola y que el movimiento sea suave.
   */
  function draw(prev, curr, alpha, { endText } = {}) {
    const t = Math.min(1, Math.max(0, alpha));
    const now = performance.now();
    ctx.save();
    if (now < shake.until) {
      ctx.translate((Math.random() - 0.5) * shake.power * 2, (Math.random() - 0.5) * shake.power * 2);
    }
    drawBackground();
    drawFlashes(now);
    drawBricks(curr.bricks);
    for (const d of curr.drops) drawIcon(d.x, d.y, d.kind, false);
    for (const s of curr.shots) drawIcon(s.x, s.y, s.kind, true);
    for (const player of ['A', 'B']) {
      drawPaddle(curr, player, lerp(prev.paddles[player], curr.paddles[player], t));
    }
    const ball = ballPosition(curr, now);
    drawTrail(ball.x, ball.y);
    drawBall(ball.x, ball.y);
    drawParticles(now);
    ctx.restore();

    if (curr.tick < COUNTDOWN_TICKS) {
      const seconds = Math.ceil(((COUNTDOWN_TICKS - curr.tick) * TICK_MS) / 1000);
      drawOverlay(String(seconds), '¡Preparados!');
    } else if (curr.status === 'finished' && endText) {
      drawOverlay(endText.title, endText.subtitle);
    }
  }

  /** Mensaje centrado (esperando rival, conectando...). Si aún no hay estado, pinta el fondo. */
  let drawnOnce = false;
  function drawMessage(text) {
    if (!drawnOnce) drawBackground();
    ctx.fillStyle = 'rgba(10, 10, 30, 0.8)';
    ctx.fillRect(0, canvas.height / 2 - 30, canvas.width, 60);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '11px "Press Start 2P", monospace';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }

  return {
    draw(...args) {
      drawnOnce = true;
      draw(...args);
    },
    drawMessage,
    addEvents,
  };
}
