// Movimiento de la bola: 1 celda en diagonal por tick, con rebotes deterministas.
// Orden de resolución (documentado en el README):
//   1. Pared lateral          → invierte dx
//   2. Ladrillos (horizontal y vertical; si no, diagonal) → golpe + rebote
//   3. Plataforma             → rebote según la celda tocada
//   4. Gol                    → si entra en la fila de una plataforma sin rebotar

import {
  COLS,
  PADDLE_ROW,
  GOAL_DAMAGE,
  SERVE_WAIT,
  BALL_MOVE_EVERY,
  SPEEDUP_TICK,
} from './constants.js';
import { idx, getCell } from './board.js';
import { covers, paddleHalf } from './paddle.js';
import { serveBall } from './state.js';
import { maybeSpawnDrop } from './powers.js';

/** Resta 1 golpe a un ladrillo y anota el cambio en el diff. Si se rompe, puede soltar un poder. */
export function hitBrick(state, x, y, changes, rng) {
  const i = idx(x, y);
  const value = state.bricks[i] - 1;
  state.bricks[i] = value;
  changes.push([i, value]);
  if (value === 0) {
    state.broken[state.ball.owner] += 1;
    maybeSpawnDrop(state, x, y, state.ball.owner, rng);
  }
}

/** La bola va a media velocidad hasta el último minuto (muerte súbita). */
export function ballMovesThisTick(tick) {
  const every = tick >= SPEEDUP_TICK ? 1 : BALL_MOVE_EVERY;
  return tick % every === 0;
}

function outsideColumns(x) {
  return x < 0 || x >= COLS;
}

/** ¿De quién es la fila y (si es fila de plataforma)? */
function rowOwner(y) {
  if (y === PADDLE_ROW.A) return 'A';
  if (y === PADDLE_ROW.B) return 'B';
  return null;
}

/**
 * Rebote en la plataforma: celda izquierda → dx = -1, derecha → dx = +1,
 * centro (o plataforma encogida) → dx se mantiene.
 * Se usa la celda destino; si no está cubierta pero sí la de debajo de la bola
 * (golpe de canto), se usa esa.
 */
function paddleBounce(ball, paddleX, half, nextX) {
  const hitX = covers(paddleX, half, nextX) ? nextX : ball.x;
  const offset = hitX - paddleX;
  if (offset !== 0) ball.dx = Math.sign(offset);
  ball.dy = -ball.dy;
}

/**
 * Paso 2: rebotes con ladrillos. Se miran los vecinos ortogonales además del diagonal:
 * una bola en diagonal pura conserva la paridad de x+y, así que si solo mirase
 * la diagonal nunca tocaría la mitad de las celdas (como un alfil en el ajedrez).
 */
export function bounceOffBricks(state, changes, rng) {
  const ball = state.ball;
  const hx = ball.x + ball.dx;
  const vy = ball.y + ball.dy;
  const hitH = getCell(state.bricks, hx, ball.y) > 0;
  const hitV = getCell(state.bricks, ball.x, vy) > 0;
  if (hitH) hitBrick(state, hx, ball.y, changes, rng);
  if (hitV) hitBrick(state, ball.x, vy, changes, rng);
  if (hitH) ball.dx = -ball.dx;
  if (hitV) ball.dy = -ball.dy;
  if (!hitH && !hitV && getCell(state.bricks, hx, vy) > 0) {
    hitBrick(state, hx, vy, changes, rng);
    ball.dx = -ball.dx;
    ball.dy = -ball.dy;
  }
}

/** Pasos 3 y 4: la bola va a entrar en la fila de `player`: rebota en su plataforma o es gol. */
function reachPaddleRow(state, player, nextX, tick, rng) {
  const ball = state.ball;
  const half = paddleHalf(state.fx[player], tick);
  const paddleX = state.paddles[player];
  const touches = covers(paddleX, half, nextX) || covers(paddleX, half, ball.x);
  if (!touches) {
    scoreGoal(state, player, tick, rng);
    return;
  }
  paddleBounce(ball, paddleX, half, nextX);
  ball.owner = player;
  // Las filas junto a las plataformas nunca tienen ladrillos,
  // así que tras el rebote solo hay que vigilar la pared.
  if (outsideColumns(ball.x + ball.dx)) ball.dx = -ball.dx;
  ball.x += ball.dx;
  ball.y += ball.dy;
}

/** Avanza la bola un tick. `changes` recibe las celdas de ladrillos modificadas. */
export function stepBall(state, tick, changes, rng) {
  const ball = state.ball;

  // Mientras espera el saque, la bola sigue a la plataforma de quien saca.
  if (tick < ball.waitUntil) {
    ball.x = state.paddles[ball.owner];
    return;
  }
  if (!ballMovesThisTick(tick)) return;

  // 1. Pared lateral
  if (outsideColumns(ball.x + ball.dx)) ball.dx = -ball.dx;

  // 2. Ladrillos
  bounceOffBricks(state, changes, rng);

  // Tras rebotar en un ladrillo la bola puede apuntar a la pared: entonces solo avanza en vertical.
  let nextX = ball.x + ball.dx;
  if (outsideColumns(nextX)) nextX = ball.x;
  const nextY = ball.y + ball.dy;

  // 3 y 4. Plataforma o gol
  const player = rowOwner(nextY);
  if (player !== null) {
    reachPaddleRow(state, player, nextX, tick, rng);
    return;
  }

  // Si tras los rebotes la casilla destino sigue ocupada, la bola espera un tick.
  if (getCell(state.bricks, nextX, nextY) > 0) return;
  ball.x = nextX;
  ball.y = nextY;
}

/** Gol contra `player`: pierde vida y saca él tras una pausa. */
export function scoreGoal(state, player, tick, rng) {
  state.lives[player] = Math.max(0, state.lives[player] - GOAL_DAMAGE);
  serveBall(state, player, tick + SERVE_WAIT, rng);
}
