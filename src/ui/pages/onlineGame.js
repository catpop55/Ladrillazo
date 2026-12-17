// Partida online: conecta el canal de Realtime con la sesión de anfitrión o de invitado
// y se encarga de dibujar. Toda la lógica de red está en src/net (testeada).

import { TICK_MS } from '../../game/constants.js';
import { toSnapshot, fromSnapshot } from '../../game/diff.js';
import { createHostSession } from '../../net/hostSession.js';
import { createGuestSession } from '../../net/guestSession.js';
import { createRenderer } from '../render/renderer.js';
import { createKeyboard } from '../input/keyboard.js';
import { playerHudHTML, updatePlayerHud, formatClock } from '../render/hud.js';
import { escapeHtml } from '../dom.js';
import { detectEvents } from '../render/events.js';
import { createSound, playEvents } from '../sound.js';
import { muteButtonHTML, bindMute } from './mute.js';

const BINDINGS = { me: { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], fire: ['Space'] } };
const SAVE_EVERY_MS = 1000;
const REASONS = { ko: 'por KO', clear: 'campo limpio', time: 'por tiempo', draw: 'empate', abandon: 'por abandono' };
const STATUS_TEXT = {
  joining: 'Conectando…',
  reconnecting: 'Reconectando…',
  errored: 'Problema de conexión, reintentando…',
};

const saveKey = (gameId) => `ladrillazo.host.${gameId}`;

/** Si el anfitrión recarga la página, recupera el estado guardado en sessionStorage. */
function loadSavedState(gameId) {
  try {
    const raw = sessionStorage.getItem(saveKey(gameId));
    return raw ? fromSnapshot(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function mountOnlineGame(root, { api, game, me }) {
  const role = game.player_a === me.id ? 'A' : 'B';
  const rival = role === 'A' ? 'B' : 'A';
  const names = { A: game.host?.username ?? 'Anfitrión', B: game.guest?.username ?? 'Invitado' };

  root.innerHTML = `
    <section class="game-page">
      <div class="huds">
        ${playerHudHTML(role, `${escapeHtml(names[role])} (tú)`)}
        <div class="clock">-:--</div>
        ${playerHudHTML(rival, escapeHtml(names[rival]))}
      </div>
      <div class="board-wrap">
        <canvas class="board"></canvas>
        <div class="net-status" hidden></div>
      </div>
      <p class="hint">← → o A D para moverte · Espacio para sacar · M silencia ${muteButtonHTML()}${
        role === 'A' ? '<br />Eres el anfitrión: no cambies de pestaña durante la partida' : ''
      }</p>
      <div class="end-actions" hidden><a class="btn btn-primary" href="/" data-link>Volver al inicio</a></div>
    </section>`;

  const canvas = root.querySelector('canvas');
  const clock = root.querySelector('.clock');
  const netStatus = root.querySelector('.net-status');
  const renderer = createRenderer(canvas, { left: role }); // tu campo, siempre a la izquierda
  const keyboard = createKeyboard(BINDINGS);
  const sound = createSound();
  const unbindMute = bindMute(root, sound);
  const channel = api.realtime.channel(`game-${game.id}`);

  let prev = null;
  let curr = null;
  let lastTickAt = performance.now();
  let lastSaveAt = 0;
  let frame;
  let waitingText = role === 'A' ? `Esperando a ${names.B}…` : `Conectando con ${names.A}…`;

  function onState(previous, state) {
    const events = detectEvents(previous, state);
    renderer.addEvents(events);
    playEvents(sound, events, role);
    prev = previous;
    curr = state;
    lastTickAt = performance.now();
    if (role === 'A' && performance.now() - lastSaveAt > SAVE_EVERY_MS) {
      lastSaveAt = performance.now();
      sessionStorage.setItem(saveKey(game.id), JSON.stringify(toSnapshot(state)));
    }
  }

  function endText(state) {
    if (state.winner === null) return { title: 'EMPATE', subtitle: 'Nadie gana esta vez' };
    const won = state.winner === role;
    return { title: won ? '¡GANASTE!' : 'PERDISTE', subtitle: REASONS[state.reason] ?? '' };
  }

  function onEnd(state) {
    if (role === 'A') sessionStorage.removeItem(saveKey(game.id));
    root.querySelector('.end-actions').hidden = false;
    netStatus.hidden = true;
    waitingText = null;
    curr = state;
  }

  const common = {
    channel,
    gameId: game.id,
    db: api.db,
    timers: { setTimeout, clearTimeout, setInterval, clearInterval },
    now: Date.now,
    getLocalInput: () => keyboard.read('me'),
    onState,
    onEnd,
  };
  const session =
    role === 'A'
      ? createHostSession({ ...common, seed: game.seed, initialState: loadSavedState(game.id) })
      : createGuestSession(common);

  channel.onStatus((status) => {
    netStatus.textContent = STATUS_TEXT[status] ?? '';
    netStatus.hidden = !STATUS_TEXT[status] || curr?.status === 'finished';
  });

  // El token de la sesión se renueva cada hora: se le pasa también al canal.
  const offSession = api.session.onChange((s) => {
    if (s) channel.updateToken(s.accessToken);
  });

  function render() {
    if (curr) {
      const alpha = (performance.now() - lastTickAt) / TICK_MS;
      renderer.draw(prev ?? curr, curr, alpha, { endText: endText(curr) });
      updatePlayerHud(root, curr, 'A');
      updatePlayerHud(root, curr, 'B');
      clock.textContent = formatClock(curr);
    }
    const waiting = role === 'A' ? session.isWaitingGuest() : !curr;
    if (waiting && waitingText) renderer.drawMessage(waitingText);
    frame = requestAnimationFrame(render);
  }

  // Aviso al cerrar la pestaña en mitad de la partida.
  function onBeforeUnload(event) {
    if (curr && curr.status !== 'finished') event.preventDefault();
  }

  window.addEventListener('beforeunload', onBeforeUnload);
  session.start();
  frame = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(frame);
    session.stop();
    keyboard.destroy();
    sound.destroy();
    unbindMute();
    offSession();
    window.removeEventListener('beforeunload', onBeforeUnload);
  };
}
