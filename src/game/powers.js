// Poderes: aparecen al romper ladrillos, caen, se recogen, se disparan e impactan.
// Todas las funciones modifican el estado que reciben, que ya es una copia
// (step() clona el estado antes de llamarlas).

import {
  DROP_CHANCE,
  POWER_WEIGHTS,
  INVENTORY_MAX,
  PADDLE_ROW,
  SHOT_SPEED,
  EFFECT_TICKS,
  DIRECT_DAMAGE,
} from './constants.js';
import { pickWeighted } from './rng.js';
import { covers, isActive, paddleHalf } from './paddle.js';
import { other, forwardDy } from './state.js';

/** Al romper un ladrillo: probabilidad de soltar un poder que cae hacia `to`. */
export function maybeSpawnDrop(state, x, y, to, rng) {
  if (rng.next() >= DROP_CHANCE) return;
  state.drops.push({ x, y, kind: pickWeighted(rng, POWER_WEIGHTS), to });
}

/** Mueve los poderes que caen; si llegan a la fila de su jugador, se recogen o se pierden. */
export function moveDrops(state, tick) {
  const remaining = [];
  for (const drop of state.drops) {
    const y = drop.y - forwardDy(drop.to); // cae hacia `to`: lo contrario de su avance
    if (y !== PADDLE_ROW[drop.to]) {
      remaining.push({ ...drop, y });
      continue;
    }
    const half = paddleHalf(state.fx[drop.to], tick);
    const inventory = state.inv[drop.to];
    if (covers(state.paddles[drop.to], half, drop.x) && inventory.length < INVENTORY_MAX) {
      inventory.push(drop.kind);
    }
  }
  state.drops = remaining;
}

/** Usar el primer poder del inventario (FIFO). El escudo se aplica sobre uno mismo. */
export function firePower(state, player, tick) {
  const kind = state.inv[player].shift();
  if (kind === undefined) return;
  if (kind === 'shield') {
    state.fx[player].shield = tick + EFFECT_TICKS.shield;
    return;
  }
  state.shots.push({ x: state.paddles[player], y: PADDLE_ROW[player], kind, from: player });
}

/** Aplica un poder al jugador alcanzado. El escudo lo bloquea y se gasta. */
export function applyImpact(state, target, kind, tick) {
  const fx = state.fx[target];
  if (isActive(fx.shield, tick)) {
    fx.shield = 0;
    return;
  }
  if (kind === 'direct') {
    state.lives[target] = Math.max(0, state.lives[target] - DIRECT_DAMAGE);
    return;
  }
  // El mismo efecto otra vez reinicia la duración (no se acumula).
  fx[kind] = tick + EFFECT_TICKS[kind];
}

/**
 * Mueve los proyectiles SHOT_SPEED celdas. Atraviesan los ladrillos.
 * Al llegar a la fila rival: si la plataforma lo cubre, impacta; si no, se pierde.
 */
export function moveShots(state, tick) {
  const remaining = [];
  for (const shot of state.shots) {
    const target = other(shot.from);
    const targetRow = PADDLE_ROW[target];
    const dy = forwardDy(shot.from);
    // Avanza sin pasarse de la fila rival.
    const y = dy > 0 ? Math.min(shot.y + dy * SHOT_SPEED, targetRow) : Math.max(shot.y + dy * SHOT_SPEED, targetRow);
    if (y !== targetRow) {
      remaining.push({ ...shot, y });
      continue;
    }
    const half = paddleHalf(state.fx[target], tick);
    if (covers(state.paddles[target], half, shot.x)) {
      applyImpact(state, target, shot.kind, tick);
    }
  }
  state.shots = remaining;
}
