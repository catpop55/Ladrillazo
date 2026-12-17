// Plataformas: cada una se guarda solo como la x de su celda central.

import { COLS, PADDLE_HALF } from './constants.js';

/** Un efecto está activo mientras el tick actual sea menor que su tick de fin. */
export function isActive(endTick, tick) {
  return tick < endTick;
}

/** Celdas a cada lado del centro: 1 normalmente, 0 si está encogida. */
export function paddleHalf(fx, tick) {
  return isActive(fx.shrink, tick) ? 0 : PADDLE_HALF;
}

/** ¿La plataforma centrada en paddleX cubre la columna x? */
export function covers(paddleX, half, x) {
  return Math.abs(x - paddleX) <= half;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Calcula la nueva x de una plataforma.
 * dir: -1 izquierda, 0 quieta, +1 derecha (en coordenadas del tablero).
 * Efectos: congelar (no se mueve), ralentizar (solo en ticks pares)
 * e invertir (dirección cambiada). Siempre se ajusta a los bordes,
 * porque al acabar "encoger" la plataforma vuelve a medir 3.
 */
export function movePaddle(x, dir, fx, tick) {
  const half = paddleHalf(fx, tick);
  let next = x;
  const frozen = isActive(fx.freeze, tick);
  const slowSkip = isActive(fx.slow, tick) && tick % 2 === 1;
  if (dir !== 0 && !frozen && !slowSkip) {
    next += isActive(fx.invert, tick) ? -dir : dir;
  }
  return clamp(next, half, COLS - 1 - half);
}
