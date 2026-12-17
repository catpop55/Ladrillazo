// Protocolo del juego sobre el canal de Broadcast "game-<id>".
//
// | Evento | Quién   | Payload                                   | Cuándo                         |
// |--------|---------|-------------------------------------------|--------------------------------|
// | hello  | invitado| {}                                        | al unirse / reconectar / desincronizado |
// | snap   | anfitrión| { state: snapshot }                      | respuesta a hello              |
// | d      | anfitrión| { f, t, b, s } (diff de 2 ticks)         | 5 veces por segundo            |
// | in     | invitado| { d: -1|0|1 } o { f: 1 }                  | al cambiar la tecla / disparar |
// | ping   | invitado| {}                                        | cada 3 s si no ha enviado nada |
// | end    | anfitrión| { winner, reason, lives, broken }        | una vez, al terminar           |
//
// `f` (from) es el tick desde el que se calculó el diff: si no coincide con el tick
// del invitado es que se ha perdido algún mensaje, y el invitado pide un snapshot nuevo.
// Todo lo que llega se valida: un mensaje malformado se ignora sin romper el juego.

import { COLS, ROWS } from '../game/constants.js';
import { STATE_KEYS } from '../game/diff.js';

export const EVENTS = { HELLO: 'hello', SNAP: 'snap', DIFF: 'd', INPUT: 'in', PING: 'ping', END: 'end' };

export const NET_EVERY = 2; // ticks por mensaje de diff (10 Hz de simulación → 5 Hz de red)
export const CHECKPOINT_EVERY = 50; // ticks entre checkpoints del tablero en la BD (5 s)

const CELLS = COLS * ROWS;
const isInt = Number.isInteger;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function validCell(cell) {
  return Array.isArray(cell) && isInt(cell[0]) && cell[0] >= 0 && cell[0] < CELLS && isInt(cell[1]) && cell[1] >= 0 && cell[1] <= 3;
}

export function validDiff(p) {
  return (
    isObject(p) &&
    isInt(p.f) &&
    isInt(p.t) &&
    Array.isArray(p.b) &&
    p.b.every(validCell) &&
    isObject(p.s) &&
    Object.keys(p.s).every((key) => STATE_KEYS.includes(key))
  );
}

export function validSnapshot(p) {
  return isObject(p) && isObject(p.state) && isInt(p.state.tick) && Array.isArray(p.state.bricks) && p.state.bricks.length === CELLS;
}

export function validInput(p) {
  return isObject(p) && ([-1, 0, 1].includes(p.d) || p.f === 1);
}

export function validEnd(p) {
  return isObject(p) && ['A', 'B', null].includes(p.winner) && typeof p.reason === 'string' && isObject(p.lives) && isObject(p.broken);
}

/** Resultado final en el formato que espera db.finishGame y el evento end. */
export function toResult(state) {
  return { winner: state.winner, reason: state.reason, lives: { ...state.lives }, broken: { ...state.broken } };
}
