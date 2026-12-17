// Sala de partida /juego/:id.
// - waiting:  sala de espera (el anfitrión espera rival; cualquiera con el enlace puede unirse).
// - playing:  si eres uno de los dos jugadores, arranca la partida online.
// - finished: muestra el resultado.

import { escapeHtml, poll, withBusy } from '../dom.js';
import { mountOnlineGame } from './onlineGame.js';

const WAIT_POLL_MS = 2000;

export function mountGameRoom(root, { api, navigate, params }) {
  const me = api.session.getSession().user;
  let game = null;
  let lastStatus = null;
  let stopPolling = () => {};
  let stopGame = null;

  root.innerHTML = `<section class="card room"><p class="muted">Cargando partida...</p></section>`;
  const card = root.querySelector('.room');

  function showError(message) {
    card.innerHTML = `
      <h1>Ups</h1>
      <p class="form-error">${escapeHtml(message)}</p>
      <a class="btn" href="/" data-link>Volver al inicio</a>`;
  }

  function renderWaitingHost() {
    const link = `${location.origin}/juego/${game.id}`;
    card.innerHTML = `
      <h1>Esperando rival<span class="dots"></span></h1>
      <p>Tu partida aparece en el lobby. También puedes pasar este enlace:</p>
      <div class="invite"><input readonly value="${escapeHtml(link)}" /><button class="btn" data-action="copy">Copiar</button></div>
      <button class="btn btn-danger" data-action="cancel">Cancelar partida</button>`;
  }

  function renderWaitingGuest() {
    card.innerHTML = `
      <h1>Partida de ${escapeHtml(game.host?.username ?? '¿?')}</h1>
      <p>Está esperando rival.</p>
      <button class="btn btn-primary" data-action="join">Unirme</button>
      <a class="btn" href="/" data-link>Volver</a>`;
  }

  function renderPlaying() {
    stopPolling();
    stopGame = mountOnlineGame(root, { api, game, me });
  }

  function renderFinished() {
    const winnerName = game.winner === game.player_a ? game.host?.username : game.guest?.username;
    const result = game.winner ? `Ganó <b>${escapeHtml(winnerName)}</b>` : 'Empate';
    card.innerHTML = `
      <h1>Partida terminada</h1>
      <p>${result} (${escapeHtml(game.end_reason ?? '')})</p>
      <a class="btn" href="/" data-link>Volver al inicio</a>`;
  }

  function render() {
    const isPlayer = game.player_a === me.id || game.player_b === me.id;
    if (game.status === 'waiting') {
      if (game.player_a === me.id) renderWaitingHost();
      else renderWaitingGuest();
    } else if (game.status === 'playing') {
      if (isPlayer) renderPlaying();
      else showError('Esta partida ya está en juego entre otros dos jugadores');
    } else {
      renderFinished();
    }
  }

  async function load() {
    try {
      const fresh = await api.db.getGame(params.id);
      if (!fresh) {
        stopPolling();
        showError('La partida no existe o ha sido cancelada');
        return;
      }
      // Solo se vuelve a pintar si cambia el estado (waiting → playing → finished).
      const changed = fresh.status !== lastStatus;
      lastStatus = fresh.status;
      game = fresh;
      if (changed) render();
      if (game.status !== 'waiting') stopPolling();
    } catch (error) {
      stopPolling();
      showError(error.message);
    }
  }

  card.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'copy') {
        await navigator.clipboard.writeText(card.querySelector('.invite input').value);
        button.textContent = '¡Copiado!';
      } else if (action === 'cancel') {
        await withBusy(button, () => api.db.cancelGame(game.id));
        game = null;
        navigate('/');
      } else if (action === 'join') {
        await withBusy(button, () => api.db.joinGame(game.id));
        await load();
      }
    } catch (error) {
      showError(error.message);
    }
  });

  stopPolling = poll(load, WAIT_POLL_MS);

  // Al salir de la página: si soy el anfitrión y nadie se ha unido, se cancela la partida
  // para que no quede "fantasma" en el lobby.
  return () => {
    stopPolling();
    if (stopGame) stopGame();
    if (game?.status === 'waiting' && game.player_a === me.id) {
      api.db.cancelGame(game.id).catch(() => {});
    }
  };
}
