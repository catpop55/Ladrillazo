// Página principal: lobby (partidas esperando rival) + ranking.
// El lobby se actualiza por polling REST cada 3 s (no gasta cuota de Realtime).

import { escapeHtml, poll, withBusy, timeAgo } from '../dom.js';

const LOBBY_MS = 3000;
const RANKING_MS = 15000;

function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}

export function mountHome(root, { api, navigate }) {
  const me = api.session.getSession().user;

  root.innerHTML = `
    <div class="home-grid">
      <section class="card">
        <header class="card-head">
          <h2>Partidas</h2>
          <button class="btn btn-primary" data-action="create">+ Crear partida</button>
        </header>
        <p class="form-error" role="alert" hidden></p>
        <ul class="lobby"><li class="muted">Cargando...</li></ul>
        <p class="muted small">Se actualiza cada 3 s · ¿Sin rival? Prueba el <a href="/local" data-link>modo local</a>.</p>
      </section>
      <section class="card">
        <header class="card-head"><h2>Ranking</h2></header>
        <table class="ranking">
          <thead><tr><th>#</th><th>Jugador</th><th title="Puntos">Pts</th><th title="Ganadas">G</th><th title="Empatadas">E</th><th title="Perdidas">P</th></tr></thead>
          <tbody><tr><td colspan="6" class="muted">Cargando...</td></tr></tbody>
        </table>
        <p class="muted small">Victoria +3 · Empate +1 · Derrota 0</p>
      </section>
    </div>`;

  const lobby = root.querySelector('.lobby');
  const errorBox = root.querySelector('.form-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  function gameItem(game) {
    const mine = game.player_a === me.id;
    const host = escapeHtml(game.host?.username ?? '¿?');
    const action = mine
      ? `<a class="btn" href="/juego/${game.id}" data-link>Volver</a>`
      : `<button class="btn btn-primary" data-action="join" data-id="${game.id}">Unirse</button>`;
    return `
      <li class="lobby-item${mine ? ' mine' : ''}">
        <span><b>${host}</b>${mine ? ' (tú)' : ''}<br /><small class="muted">${timeAgo(game.created_at)}</small></span>
        ${action}
      </li>`;
  }

  async function loadLobby() {
    try {
      const games = await api.db.listWaitingGames();
      lobby.innerHTML = games.length
        ? games.map(gameItem).join('')
        : '<li class="muted">No hay partidas esperando. ¡Crea una!</li>';
    } catch (error) {
      showError(error.message);
    }
  }

  async function loadRanking() {
    try {
      const rows = await api.db.getRanking(20);
      const body = root.querySelector('.ranking tbody');
      body.innerHTML = rows.length
        ? rows
            .map(
              (r, i) => `
          <tr class="${r.username === me.username ? 'me' : ''}">
            <td>${i + 1}</td><td>${escapeHtml(r.username)}</td>
            <td><b>${r.points}</b></td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
          </tr>`,
            )
            .join('')
        : '<tr><td colspan="6" class="muted">Todavía no hay jugadores</td></tr>';
    } catch (error) {
      showError(error.message);
    }
  }

  // Delegación de eventos: un solo listener para todos los botones de la página.
  root.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    showError('');
    try {
      if (button.dataset.action === 'create') {
        const game = await withBusy(button, () => api.db.createGame(randomSeed()));
        navigate(`/juego/${game.id}`);
      } else if (button.dataset.action === 'join') {
        await withBusy(button, () => api.db.joinGame(button.dataset.id));
        navigate(`/juego/${button.dataset.id}`);
      }
    } catch (error) {
      showError(error.message);
      loadLobby();
    }
  });

  const stopLobby = poll(loadLobby, LOBBY_MS);
  const stopRanking = poll(loadRanking, RANKING_MS);
  return () => {
    stopLobby();
    stopRanking();
  };
}
