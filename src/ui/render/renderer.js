// Dibuja el estado del juego en un <canvas> con estética pixel-art.
// No contiene lógica de juego: solo lee el estado.
// Los dos campos se dibujan uno al lado del otro: `left` es el jugador que va a la
// izquierda (en online, siempre tú).
// Efectos (solo visuales): partículas al romper ladrillos, temblor y destello rojo
// al perder vida, y estela de la bola.

import {
  COLS,
  ROWS,
  PADDLE_ROW,
  COUNTDOWN_TICKS,
  TICK_MS,
  BALL_SKIP_EVERY,
  SPEEDUP_TICK,
  PLAYERS,
} from '../../game/constants.js';
import { idx } from '../../game/board.js';
import { paddleHalf, isActive } from '../../game/paddle.js';
import { DEBUFF_INFO, PLAYER_COLORS } from './debuffInfo.js';

const CELL = 24;
const GAP = 28; // separación entre los dos campos
const FIELD_W = COLS * CELL;
const BRICK_COLORS = { 1: '#4fc36b', 2: '#f2a541', 3: '#e2484d' };

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift) => Math.min(255, Math.max(0, ((n >> shift) & 255) + amount));
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

const lerp = (a, b, t) => a + (b - a) * t;

export function createRenderer(canvas, { left = 'A' } = {}) {
  const ctx = canvas.getContext('2d');
  canvas.width = FIELD_W * 2 + GAP;
  canvas.height = ROWS * CELL;

  const originX = left === 'A' ? { A: 0, B: FIELD_W + GAP } : { B: 0, A: FIELD_W + GAP };
  const px = (player, x) => originX[player] + x * CELL;
  const py = (y) => y * CELL;

  function block(player, x, y, color, inset = 2) {
    const X = px(player, x) + inset;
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
    ctx.fillStyle = '#0a0a1c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const player of PLAYERS) {
      ctx.fillStyle = '#12122a';
      ctx.fillRect(originX[player], 0, FIELD_W, canvas.height);
      ctx.fillStyle = '#1d1d3d';
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) ctx.fillRect(px(player, x) + CELL / 2 - 1, py(y) + CELL / 2 - 1, 2, 2);
      }
      // Zona de la plataforma y borde del campo con el color del jugador.
      ctx.fillStyle = PLAYER_COLORS[player] + '22';
      ctx.fillRect(originX[player], py(PADDLE_ROW), FIELD_W, CELL);
      ctx.strokeStyle = PLAYER_COLORS[player] + '66';
      ctx.lineWidth = 2;
      ctx.strokeRect(originX[player] + 1, 1, FIELD_W - 2, canvas.height - 2);
    }
  }

  function drawBricks(bricks) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '9px "Press Start 2P", monospace';
    for (const player of PLAYERS) {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const hp = bricks[idx(player, x, y)];
          if (hp === 0) continue;
          block(player, x, y, BRICK_COLORS[hp]);
          // El número de golpes que le quedan (el "tablero de números").
          ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          ctx.fillText(String(hp), px(player, x) + CELL / 2 + 1, py(y) + CELL / 2 + 2);
        }
      }
    }
  }

  // ---------- Efectos ----------
  let particles = []; // { x, y, vx, vy, born, life, color } en píxeles
  let shake = { until: 0, power: 0 };
  const flashes = { A: 0, B: 0 }; // momento hasta el que se ilumina el campo de cada jugador
  const trails = { A: [], B: [] }; // últimas posiciones dibujadas de cada bola

  function burst(player, x, y, color, count, now) {
    const cx = px(player, x) + CELL / 2;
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
      if (e.type === 'break') burst(e.player, e.x, e.y, BRICK_COLORS[e.hp], 12, now);
      else if (e.type === 'hit') burst(e.player, e.x, e.y, BRICK_COLORS[e.hp], 4, now);
      else if (e.type === 'rebuild') burst(e.player, e.x, e.y, DEBUFF_INFO.rebuild.color, 8, now);
      else if (e.type === 'lost' || e.type === 'damage' || e.type === 'debuff') {
        const strong = e.type === 'lost';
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
    for (const player of PLAYERS) {
      if (now >= flashes[player]) continue;
      ctx.globalAlpha = ((flashes[player] - now) / 450) * 0.35;
      ctx.fillStyle = '#ff3b3b';
      ctx.fillRect(originX[player], 0, FIELD_W, canvas.height);
    }
    ctx.globalAlpha = 1;
  }

  function drawTrail(player, x, y, color) {
    const trail = trails[player];
    trail.push({ x, y });
    if (trail.length > 6) trail.shift();
    trail.forEach((t, i) => {
      ctx.globalAlpha = (i / trail.length) * 0.35;
      ctx.fillStyle = color;
      ctx.fillRect(px(player, t.x) + 8, py(t.y) + 8, CELL - 16, CELL - 16);
    });
    ctx.globalAlpha = 1;
  }

  function drawPaddle(state, player, x) {
    const fx = state.fx[player];
    const half = paddleHalf(fx, state.tick);
    const frozen = isActive(fx.freeze, state.tick);
    const color = frozen ? DEBUFF_INFO.freeze.color : PLAYER_COLORS[player];
    const leftX = px(player, x - half);
    const width = (half * 2 + 1) * CELL;
    const y = py(PADDLE_ROW);
    ctx.fillStyle = shade(color, -60);
    ctx.fillRect(leftX + 1, y + 5, width - 2, CELL - 10);
    ctx.fillStyle = color;
    ctx.fillRect(leftX + 1, y + 5, width - 2, CELL - 14);
  }

  function drawBall(player, x, y, fast) {
    const X = px(player, x);
    const Y = py(y);
    ctx.fillStyle = fast ? DEBUFF_INFO.fast.color : '#ffffff';
    ctx.fillRect(X + 6, Y + 6, CELL - 12, CELL - 12);
    ctx.fillStyle = '#b9b9ff';
    ctx.fillRect(X + 6, Y + CELL - 10, CELL - 12, 4);
  }

  function drawDrop(drop) {
    const info = DEBUFF_INFO[drop.kind];
    const X = px(drop.to, drop.x);
    const Y = py(drop.y);
    ctx.fillStyle = info.color;
    ctx.fillRect(X + 2, Y + 2, CELL - 4, CELL - 4);
    ctx.font = `${CELL - 8}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.icon, X + CELL / 2, Y + CELL / 2 + 1);
  }

  function drawOverlay(text, sub = '') {
    ctx.fillStyle = 'rgba(10, 10, 30, 0.75)';
    ctx.fillRect(0, canvas.height / 2 - 60, canvas.width, 120);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 36px "Press Start 2P", monospace';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 - 10);
    ctx.font = '12px "Press Start 2P", monospace';
    ctx.fillText(sub, canvas.width / 2, canvas.height / 2 + 32);
  }

  // La bola no se mueve en todos los ticks: se anima durante todo el intervalo
  // entre dos movimientos para que el desplazamiento sea continuo.
  const ballAnim = { A: null, B: null }; // { from: {x, y}, to: {x, y}, start }

  function ballPosition(state, player, now) {
    const { x, y } = state.balls[player];
    let anim = ballAnim[player];
    if (!anim || anim.to.x !== x || anim.to.y !== y) {
      const from = anim ? anim.to : { x, y };
      // Si la bola ha "saltado" (nuevo saque), no se interpola.
      const jumped = Math.abs(x - from.x) > 1 || Math.abs(y - from.y) > 1;
      anim = { from: jumped ? { x, y } : from, to: { x, y }, start: now };
      ballAnim[player] = anim;
    }
    const fast = state.tick >= SPEEDUP_TICK || isActive(state.fx[player].fast, state.tick);
    // Media de ticks entre pasos: 1 si va rápida; si no, N/(N-1) porque se salta 1 de cada N.
    const ticksPerMove = fast ? 1 : BALL_SKIP_EVERY / (BALL_SKIP_EVERY - 1);
    const t = Math.min(1, (now - anim.start) / (ticksPerMove * TICK_MS));
    return { x: lerp(anim.from.x, x, t), y: lerp(anim.from.y, y, t), fast };
  }

  /**
   * prev/curr: estados de dos ticks consecutivos. alpha (0..1): fracción del tick
   * transcurrida, para interpolar las plataformas y que el movimiento sea suave.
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
    for (const drop of curr.drops) drawDrop(drop);
    for (const player of PLAYERS) {
      drawPaddle(curr, player, lerp(prev.paddles[player], curr.paddles[player], t));
      const ball = ballPosition(curr, player, now);
      drawTrail(player, ball.x, ball.y, ball.fast ? DEBUFF_INFO.fast.color : '#b9b9ff');
      drawBall(player, ball.x, ball.y, ball.fast);
    }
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
