// Detecta "qué ha pasado" entre dos estados consecutivos, para efectos visuales y sonido.
// Es una función pura que solo compara: así funciona igual en local, en el anfitrión
// y en el invitado (que no simula, solo recibe estados).
// Todos los eventos llevan `player`: el campo en el que ocurren.

import { PLAYERS, PADDLE_ROW, DEBUFF_EVERY } from '../../game/constants.js';
import { toCell } from '../../game/board.js';

function brickEvents(prev, curr, events) {
  for (let i = 0; i < curr.bricks.length; i++) {
    const before = prev.bricks[i];
    const after = curr.bricks[i];
    if (after === before) continue;
    let type = 'hit';
    if (after > before) type = 'rebuild';
    else if (after === 0) type = 'break';
    events.push({ type, ...toCell(i), hp: Math.max(before, after) });
  }
}

function playerEvents(prev, curr, player, events) {
  const ball = curr.balls[player];
  const waiting = ball.waitUntil > curr.tick;

  const lost = prev.lives[player] - curr.lives[player];
  if (lost > 0) events.push({ type: waiting ? 'lost' : 'damage', player, lost });

  for (const [kind, end] of Object.entries(curr.fx[player])) {
    if (end > prev.fx[player][kind]) events.push({ type: 'debuff', player, kind });
  }

  const broke = curr.broken[player] > prev.broken[player];
  if (broke && curr.broken[player] % DEBUFF_EVERY === 0) events.push({ type: 'send', player });

  // Rebote en la plataforma: la bola pasa a subir justo encima de ella.
  const nearPaddle = ball.y >= PADDLE_ROW - 2;
  if (!waiting && nearPaddle && prev.balls[player].dy === 1 && ball.dy === -1) {
    events.push({ type: 'bounce', player });
  }
}

export function detectEvents(prev, curr) {
  const events = [];
  if (!prev || !curr || prev === curr) return events;

  brickEvents(prev, curr, events);
  for (const player of PLAYERS) playerEvents(prev, curr, player, events);

  if (curr.status === 'finished' && prev.status !== 'finished') {
    events.push({ type: 'end', winner: curr.winner });
  }
  return events;
}
