// Invitado (jugador B): NO simula. Envía sus inputs y aplica lo que manda el anfitrión.
// - Al unirse al canal (o reconectar) envía hello → recibe un snapshot completo.
// - Aplica los diffs en orden; si detecta un hueco (f ≠ su tick) pide otro snapshot.
// - Envía su dirección solo cuando cambia, el disparo al pulsar y un ping cada 3 s si no envía nada.
// - Si el anfitrión calla 2 s, vuelve a pedir snapshot (por si ha recargado la página).
// - Si el anfitrión no da señales durante 10 s (20 s al empezar), gana por abandono.
//
// Coordenadas: el invitado ve el tablero girado 180°, así que su "derecha" es la
// izquierda del tablero. Aquí se invierte la dirección antes de enviarla.

import { TICK_MS } from '../game/constants.js';
import { applyDiff, fromSnapshot } from '../game/diff.js';
import { createGame, forfeit } from '../game/state.js';
import { EVENTS, validDiff, validSnapshot, validEnd, toResult } from './protocol.js';

const RESYNC_MIN_MS = 1000; // no pedir snapshots más de 1 vez por segundo
const SILENCE_MS = 2000; // sin noticias del anfitrión → quizá ha recargado: pedir snapshot

export function createGuestSession({
  channel,
  gameId,
  db,
  timers,
  now,
  getLocalInput,
  onState,
  onEnd,
  hostTimeoutMs = 10_000,
  startTimeoutMs = 20_000,
  pingMs = 3000,
}) {
  let state = null;
  let finished = false;
  let lastHostAt = now();
  let lastSentAt = now();
  let lastSnapRequestAt = -Infinity;
  let lastDir = 0;
  let loop = null;
  const offs = [];

  function send(event, payload) {
    const sent = channel.send(event, payload);
    if (sent) lastSentAt = now();
    return sent;
  }

  function requestSnapshot() {
    if (now() - lastSnapRequestAt < RESYNC_MIN_MS) return;
    if (send(EVENTS.HELLO, {})) lastSnapRequestAt = now();
  }

  function finish(final) {
    finished = true;
    state = final;
    timers.clearInterval(loop);
    onState(state, state);
    onEnd(state);
  }

  function hostGone() {
    const final = forfeit(state ?? createGame(0), 'A');
    db.finishGame(gameId, toResult(final)).catch(() => {});
    finish(final);
  }

  function tick() {
    const timeout = state ? hostTimeoutMs : startTimeoutMs;
    if (now() - lastHostAt > timeout) {
      hostGone();
      return;
    }
    if (!state) {
      requestSnapshot(); // el anfitrión quizá aún no estaba en el canal
      return;
    }
    if (now() - lastHostAt > SILENCE_MS) requestSnapshot(); // ¿ha recargado la página?
    const input = getLocalInput();
    const dir = -input.dir || 0; // vista girada 180° (|| 0 evita el -0)
    if (dir !== lastDir && send(EVENTS.INPUT, { d: dir })) lastDir = dir;
    if (input.fire) send(EVENTS.INPUT, { f: 1 });
    if (now() - lastSentAt >= pingMs) send(EVENTS.PING, {});
  }

  function onSnapshot(payload) {
    if (finished || !validSnapshot(payload)) return;
    lastHostAt = now();
    state = fromSnapshot(payload.state);
    onState(state, state);
  }

  function onDiff(payload) {
    if (finished || !validDiff(payload)) return;
    lastHostAt = now();
    if (!state || payload.t <= state.tick) return; // sin snapshot aún, o repetido
    if (payload.f !== state.tick) {
      requestSnapshot(); // se ha perdido algún diff: resincronizar
      return;
    }
    const prev = state;
    state = applyDiff(state, { t: payload.t, b: payload.b, s: payload.s });
    onState(prev, state);
  }

  function onEndMessage(payload) {
    if (finished || !validEnd(payload)) return;
    const base = state ?? createGame(0);
    finish({ ...base, status: 'finished', ...payload });
  }

  return {
    start() {
      offs.push(
        channel.on(EVENTS.SNAP, onSnapshot),
        channel.on(EVENTS.DIFF, onDiff),
        channel.on(EVENTS.END, onEndMessage),
        channel.onStatus((status) => {
          if (status === 'joined' && !finished) {
            lastSnapRequestAt = -Infinity;
            requestSnapshot();
          }
        }),
      );
      channel.join();
      loop = timers.setInterval(tick, TICK_MS);
    },

    stop() {
      timers.clearInterval(loop);
      for (const off of offs) off();
      channel.leave();
    },

    getState: () => state,
  };
}
