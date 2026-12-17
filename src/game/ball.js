// Movimiento de la bola de cada jugador dentro de SU campo, con rebotes deterministas.
// Orden de resolución (documentado en el README):
//   1. Paredes: laterales → invierte dx; techo → invierte dy
//   2. Ladrillos (horizontal y vertical; si no, diagonal) → golpe + rebote
//   3. Plataforma → rebote según la celda tocada
//   4. Bola perdida → si entra en la fila de la plataforma sin tocarla

import { COLS, PADDLE_ROW, BALL_LOST_DAMAGE, SERVE_WAIT, BALL_SKIP_EVERY, SPEEDUP_TICK, DEBUFF_EVERY } from './constants.js';
import { idx, getCell } from './board.js';
import { covers, paddleHalf, isActive } from './paddle.js';
import { serveBall, randomDx } from './state.js';
import { sendDebuff } from './debuffs.js';

/**
 * Resta 1 golpe a un ladrillo del campo de `player` y anota el cambio en el diff.
 * Cada DEBUFF_EVERY ladrillos rotos, se envía un debuff al rival.
 */
export function hitBrick(state, player, x, y, changes, rng) {
  const i = idx(player, x, y);
  const value = state.bricks[i] - 1;
  state.bricks[i] = value;
  changes.push([i, value]);
  if (value !== 0) return;
  state.broken[player] += 1;
  if (state.broken[player] % DEBUFF_EVERY === 0) sendDebuff(state, player, x, y, rng);
}

/** ¿Va rápida? En el último minuto o con el debuff "bola rápida". */
export function isBallFast(state, player, tick) {
  return tick >= SPEEDUP_TICK || isActive(state.fx[player].fast, tick);
}

/** ¿Se mueve la bola en este tick? Rápida: siempre. Normal: se salta 1 de cada BALL_SKIP_EVERY. */
export function ballMovesThisTick(state, player, tick) {
  return isBallFast(state, player, tick) || tick % BALL_SKIP_EVERY !== 0;
}

function outsideColumns(x) {
  return x < 0 || x >= COLS;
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
  ball.dy = -1;
}

/**
 * Paso 2: rebotes con ladrillos. Se miran los vecinos ortogonales además del diagonal:
 * una bola en diagonal pura conserva la paridad de x+y, así que si solo mirase
 * la diagonal nunca tocaría la mitad de las celdas (como un alfil en el ajedrez).
 */
export function bounceOffBricks(state, player, changes, rng) {
  const ball = state.balls[player];
  const hx = ball.x + ball.dx;
  const vy = ball.y + ball.dy;
  const hitH = getCell(state.bricks, player, hx, ball.y) > 0;
  const hitV = getCell(state.bricks, player, ball.x, vy) > 0;
  if (hitH) hitBrick(state, player, hx, ball.y, changes, rng);
  if (hitV) hitBrick(state, player, ball.x, vy, changes, rng);
  if (hitH) ball.dx = -ball.dx;
  if (hitV) ball.dy = -ball.dy;
  if (!hitH && !hitV && getCell(state.bricks, player, hx, vy) > 0) {
    hitBrick(state, player, hx, vy, changes, rng);
    ball.dx = -ball.dx;
    ball.dy = -ball.dy;
  }
}

/** Pasos 3 y 4: la bola va a entrar en la fila de la plataforma: rebota o se pierde. */
function reachPaddleRow(state, player, nextX, tick, rng) {
  const ball = state.balls[player];
  const half = paddleHalf(state.fx[player], tick);
  const paddleX = state.paddles[player];
  const touches = covers(paddleX, half, nextX) || covers(paddleX, half, ball.x);
  if (!touches) {
    loseBall(state, player, tick, rng);
    return;
  }
  paddleBounce(ball, paddleX, half, nextX);
  // La fila de encima de la plataforma nunca tiene ladrillos,
  // así que tras el rebote solo hay que vigilar la pared.
  if (outsideColumns(ball.x + ball.dx)) ball.dx = -ball.dx;
  ball.x += ball.dx;
  ball.y += ball.dy;
}

/** Avanza la bola de `player` un tick. `changes` recibe las celdas de ladrillos modificadas. */
export function stepBall(state, player, tick, changes, rng) {
  const ball = state.balls[player];

  // Mientras espera el saque, la bola sigue a la plataforma.
  if (tick < ball.waitUntil) {
    ball.x = state.paddles[player];
    return;
  }
  if (!ballMovesThisTick(state, player, tick)) return;

  // 1. Paredes
  if (outsideColumns(ball.x + ball.dx)) ball.dx = -ball.dx;
  if (ball.y + ball.dy < 0) ball.dy = 1;

  // 2. Ladrillos
  bounceOffBricks(state, player, changes, rng);

  // Tras rebotar en un ladrillo la bola puede apuntar a una pared: entonces
  // solo avanza en vertical, o espera un tick si apunta al techo.
  let nextX = ball.x + ball.dx;
  if (outsideColumns(nextX)) nextX = ball.x;
  const nextY = ball.y + ball.dy;
  if (nextY < 0) return;

  // 3 y 4. Plataforma o bola perdida
  if (nextY === PADDLE_ROW) {
    reachPaddleRow(state, player, nextX, tick, rng);
    return;
  }

  // Si tras los rebotes la casilla destino sigue ocupada, la bola espera un tick.
  if (getCell(state.bricks, player, nextX, nextY) > 0) return;
  ball.x = nextX;
  ball.y = nextY;
}

/** Se le cae la bola a `player`: pierde vida y vuelve a sacar tras una pausa. */
export function loseBall(state, player, tick, rng) {
  state.lives[player] = Math.max(0, state.lives[player] - BALL_LOST_DAMAGE);
  serveBall(state, player, tick + SERVE_WAIT, randomDx(rng));
}
