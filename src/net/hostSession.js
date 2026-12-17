// Anfitrión (jugador A): es la AUTORIDAD de la partida.
// - Ejecuta la simulación (step) 10 veces por segundo con su input y el del invitado.
// - Envía los diffs agrupados de 2 en 2 (5 mensajes/s) y un snapshot cuando el invitado lo pide.
// - Cada 5 s guarda un checkpoint del tablero en la BD y, al acabar, el resultado.
// - Si el invitado no da señales durante 10 s (o no llega a conectarse en 20 s), gana por abandono.
// - Si se pasa initialState (recarga de la página), la partida continúa desde ahí.

import { TICK_MS } from '../game/constants.js';
import { createGame, forfeit } from '../game/state.js';
import { step } from '../game/step.js';
import { mergeDiffs, toSnapshot } from '../game/diff.js';
import { EVENTS, NET_EVERY, CHECKPOINT_EVERY, validInput, toResult } from './protocol.js';

/** Todas las celdas del tablero como diff (para el primer checkpoint). */
export function fullBoard(state) {
  return Array.from(state.bricks, (value, i) => [i, value]);
}

export function createHostSession({
  channel,
  gameId,
  seed,
  db,
  timers,
  now,
  getLocalInput,
  onState,
  onEnd,
  guestTimeoutMs = 10_000,
  startTimeoutMs = 20_000,
  initialState = null, // estado guardado si el anfitrión ha recargado la página
}) {
  let state = initialState ?? createGame(seed);
  let guestReady = false; // ¿ha llegado el primer hello?
  let finished = false;
  let guestSeenAt = now();
  let guestDir = 0;
  let guestFire = false;
  let pending = null; // diff acumulado pendiente de enviar
  let pendingFrom = state.tick;
  let boardChanges = []; // celdas cambiadas desde el último checkpoint
  let loop = null;
  const offs = [];

  const ignore = () => {}; // los fallos de red de la BD no deben parar la partida

  function sendSnapshot() {
    channel.send(EVENTS.SNAP, { state: toSnapshot(state) });
  }

  function flush() {
    channel.send(EVENTS.DIFF, { f: pendingFrom, ...pending });
    pending = null;
    pendingFrom = state.tick;
  }

  function checkpoint() {
    if (boardChanges.length > 0) db.saveBoard(gameId, boardChanges, state.tick).catch(ignore);
    boardChanges = [];
  }

  function finish(final) {
    finished = true;
    state = final;
    timers.clearInterval(loop);
    checkpoint();
    const result = toResult(state);
    channel.send(EVENTS.END, result);
    db.finishGame(gameId, result).catch(ignore);
    onState(state, state);
    onEnd(state);
  }

  function tick() {
    const timeout = guestReady ? guestTimeoutMs : startTimeoutMs;
    if (now() - guestSeenAt > timeout) {
      finish(forfeit(state, 'B'));
      return;
    }
    if (!guestReady) return; // esperando a que el invitado se conecte

    const prev = state;
    const result = step(state, { A: getLocalInput(), B: { dir: guestDir, fire: guestFire } });
    guestFire = false;
    state = result.state;
    pending = pending ? mergeDiffs(pending, result.diff) : result.diff;
    boardChanges.push(...result.diff.b);
    onState(prev, state);

    const over = state.status === 'finished';
    if (over || state.tick % NET_EVERY === 0) flush();
    if (state.tick % CHECKPOINT_EVERY === 0) checkpoint();
    if (over) finish(state);
  }

  function onHello() {
    guestSeenAt = now();
    if (finished) {
      channel.send(EVENTS.END, toResult(state));
      return;
    }
    sendSnapshot();
    if (!guestReady) {
      guestReady = true;
      db.saveBoard(gameId, fullBoard(state), state.tick).catch(ignore);
    }
  }

  function onInput(payload) {
    guestSeenAt = now();
    if (!validInput(payload)) return;
    if (payload.d !== undefined) guestDir = payload.d;
    if (payload.f === 1) guestFire = true;
  }

  return {
    start() {
      offs.push(
        channel.on(EVENTS.HELLO, onHello),
        channel.on(EVENTS.INPUT, onInput),
        channel.on(EVENTS.PING, () => {
          guestSeenAt = now();
        }),
        // Tras una reconexión del anfitrión, el invitado puede haberse perdido diffs.
        channel.onStatus((status) => {
          if (status === 'joined' && guestReady && !finished) sendSnapshot();
        }),
      );
      channel.join();
      onState(state, state);
      loop = timers.setInterval(tick, TICK_MS);
    },

    stop() {
      timers.clearInterval(loop);
      for (const off of offs) off();
      channel.leave();
    },

    getState: () => state,
    isWaitingGuest: () => !guestReady && !finished,
  };
}
