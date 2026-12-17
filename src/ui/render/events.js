// Detecta "qué ha pasado" entre dos estados consecutivos, para efectos visuales y sonido.
// Es una función pura que solo compara: así funciona igual en local, en el anfitrión
// y en el invitado (que no simula, solo recibe estados).

import { PLAYERS, ROWS } from '../../game/constants.js';
import { toXY } from '../../game/board.js';

export function detectEvents(prev, curr) {
  const events = [];
  if (!prev || !curr || prev === curr) return events;

  for (let i = 0; i < curr.bricks.length; i++) {
    if (curr.bricks[i] !== prev.bricks[i]) {
      events.push({ type: curr.bricks[i] === 0 ? 'break' : 'hit', ...toXY(i), hp: prev.bricks[i] });
    }
  }

  for (const player of PLAYERS) {
    const lost = prev.lives[player] - curr.lives[player];
    if (lost > 0) events.push({ type: curr.ball.waitUntil > curr.tick ? 'goal' : 'damage', player, lost });
    if (curr.inv[player].length > prev.inv[player].length) events.push({ type: 'pickup', player });
    if (curr.fx[player].shield > prev.fx[player].shield) events.push({ type: 'shield', player });
  }

  if (curr.shots.length > prev.shots.length) events.push({ type: 'shoot' });

  // Rebote en una plataforma: cambia la dirección vertical cerca de una fila de plataforma.
  const nearPaddle = curr.ball.y <= 2 || curr.ball.y >= ROWS - 3;
  if (curr.ball.dy !== prev.ball.dy && nearPaddle && curr.ball.waitUntil <= curr.tick) {
    events.push({ type: 'bounce' });
  }

  if (curr.status === 'finished' && prev.status !== 'finished') {
    events.push({ type: 'end', winner: curr.winner });
  }
  return events;
}
