// Acceso a datos con PostgREST (/rest/v1/...). Cada petición lleva el token
// del usuario, así que el RLS de Postgres decide qué puede ver y modificar.
//
// Sintaxis de PostgREST usada:
//   ?columna=eq.valor           filtro "igual a"
//   ?select=*,alias:tabla!fk(c) incluir datos de otra tabla por su clave foránea
//   Prefer: return=representation  que INSERT/PATCH devuelvan la fila
//   /rpc/funcion                llamar a una función SQL

const WAITING_MAX_AGE_MS = 10 * 60 * 1000; // el lobby oculta partidas de más de 10 min
const RETURN_ROW = { Prefer: 'return=representation' };

const GAME_SELECT =
  '*,host:profiles!games_player_a_fkey(username),guest:profiles!games_player_b_fkey(username)';

const enc = encodeURIComponent;

export function createDb({ http, now }) {
  return {
    // ----- Perfiles y ranking -----

    async getProfile(userId) {
      const rows = await http.request(`/rest/v1/profiles?id=eq.${enc(userId)}&select=*`);
      return rows[0] ?? null;
    },

    async updateUsername(userId, username) {
      const rows = await http.request(`/rest/v1/profiles?id=eq.${enc(userId)}`, {
        method: 'PATCH',
        headers: RETURN_ROW,
        body: { username },
      });
      return rows[0] ?? null;
    },

    /** Se usa antes de registrarse (sin sesión). */
    isUsernameAvailable(username) {
      return http.request('/rest/v1/rpc/username_available', {
        method: 'POST',
        auth: false,
        body: { p_username: username },
      });
    },

    getRanking(limit = 20) {
      return http.request(
        `/rest/v1/ranking?select=username,points,wins,losses,draws,played&order=points.desc,wins.desc&limit=${limit}`,
      );
    },

    // ----- Partidas -----

    /** Partidas esperando rival, de los últimos 10 minutos, las más nuevas primero. */
    listWaitingGames() {
      const since = new Date(now() - WAITING_MAX_AGE_MS).toISOString();
      return http.request(
        `/rest/v1/games?status=eq.waiting&created_at=gt.${enc(since)}` +
          `&select=id,created_at,player_a,host:profiles!games_player_a_fkey(username)&order=created_at.desc`,
      );
    },

    async getGame(gameId) {
      const rows = await http.request(`/rest/v1/games?id=eq.${enc(gameId)}&select=${GAME_SELECT}`);
      return rows[0] ?? null;
    },

    /** player_a lo pone Postgres (default auth.uid()); el cliente solo envía la semilla. */
    async createGame(seed) {
      const rows = await http.request('/rest/v1/games', {
        method: 'POST',
        headers: RETURN_ROW,
        body: { seed },
      });
      return rows[0];
    },

    cancelGame(gameId) {
      return http.request(`/rest/v1/games?id=eq.${enc(gameId)}`, { method: 'DELETE' });
    },

    joinGame(gameId) {
      return http.request('/rest/v1/rpc/join_game', { method: 'POST', body: { p_game: gameId } });
    },

    /** Checkpoint: changes = [[índice, valor], ...] (el mismo formato que los diffs). */
    saveBoard(gameId, changes, tick) {
      return http.request('/rest/v1/rpc/save_board', {
        method: 'POST',
        body: {
          p_game: gameId,
          p_idx: changes.map(([i]) => i),
          p_vals: changes.map(([, v]) => v),
          p_tick: tick,
        },
      });
    },

    /** result = { winner: 'A'|'B'|null, lives: {A, B}, broken: {A, B}, reason } */
    finishGame(gameId, result) {
      return http.request('/rest/v1/rpc/finish_game', {
        method: 'POST',
        body: {
          p_game: gameId,
          p_winner: result.winner,
          p_life_a: result.lives.A,
          p_life_b: result.lives.B,
          p_broken_a: result.broken.A,
          p_broken_b: result.broken.B,
          p_reason: result.reason,
        },
      });
    },
  };
}
