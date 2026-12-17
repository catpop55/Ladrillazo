import { describe, it, expect, vi } from 'vitest';
import { createDb } from '../../src/api/db.js';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const setup = (result = []) => {
  const http = { request: vi.fn().mockResolvedValue(result) };
  return { http, db: createDb({ http, now: () => NOW }) };
};
const call = (http) => http.request.mock.calls[0];

describe('db: perfiles y ranking', () => {
  it('getProfile devuelve la fila o null', async () => {
    let { http, db } = setup([{ id: 'u1' }]);
    expect(await db.getProfile('u1')).toEqual({ id: 'u1' });
    expect(call(http)[0]).toBe('/rest/v1/profiles?id=eq.u1&select=*');
    ({ db } = setup([]));
    expect(await db.getProfile('u1')).toBeNull();
  });

  it('updateUsername hace PATCH y devuelve la fila o null', async () => {
    let { http, db } = setup([{ username: 'nuevo' }]);
    expect(await db.updateUsername('u1', 'nuevo')).toEqual({ username: 'nuevo' });
    expect(call(http)[1]).toEqual({
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: { username: 'nuevo' },
    });
    ({ db } = setup([]));
    expect(await db.updateUsername('u1', 'x')).toBeNull();
  });

  it('isUsernameAvailable llama a la RPC sin sesión', async () => {
    const { http, db } = setup(true);
    expect(await db.isUsernameAvailable('ana')).toBe(true);
    expect(call(http)).toEqual([
      '/rest/v1/rpc/username_available',
      { method: 'POST', auth: false, body: { p_username: 'ana' } },
    ]);
  });

  it('getRanking ordena por puntos y limita', async () => {
    const { http, db } = setup([]);
    await db.getRanking();
    expect(call(http)[0]).toContain('order=points.desc,wins.desc&limit=20');
    await db.getRanking(5);
    expect(http.request.mock.calls[1][0]).toContain('limit=5');
  });
});

describe('db: partidas', () => {
  it('listWaitingGames filtra por estado y antigüedad (10 min)', async () => {
    const { http, db } = setup([]);
    await db.listWaitingGames();
    const url = call(http)[0];
    expect(url).toContain('status=eq.waiting');
    expect(url).toContain(`created_at=gt.${encodeURIComponent('2026-12-17T11:50:00.000Z')}`);
    expect(url).toContain('host:profiles!games_player_a_fkey(username)');
  });

  it('getGame devuelve la partida con los nombres o null', async () => {
    let { http, db } = setup([{ id: 'g1' }]);
    expect(await db.getGame('g1')).toEqual({ id: 'g1' });
    expect(call(http)[0]).toContain('guest:profiles!games_player_b_fkey(username)');
    ({ db } = setup([]));
    expect(await db.getGame('g1')).toBeNull();
  });

  it('createGame solo envía la semilla', async () => {
    const { http, db } = setup([{ id: 'g1', seed: 7 }]);
    expect(await db.createGame(7)).toEqual({ id: 'g1', seed: 7 });
    expect(call(http)).toEqual([
      '/rest/v1/games',
      { method: 'POST', headers: { Prefer: 'return=representation' }, body: { seed: 7 } },
    ]);
  });

  it('cancelGame hace DELETE', async () => {
    const { http, db } = setup(null);
    await db.cancelGame('g1');
    expect(call(http)).toEqual(['/rest/v1/games?id=eq.g1', { method: 'DELETE' }]);
  });

  it('joinGame llama a la RPC atómica', async () => {
    const { http, db } = setup({ id: 'g1', status: 'playing' });
    expect(await db.joinGame('g1')).toMatchObject({ status: 'playing' });
    expect(call(http)).toEqual(['/rest/v1/rpc/join_game', { method: 'POST', body: { p_game: 'g1' } }]);
  });

  it('saveBoard separa el diff en índices y valores', async () => {
    const { http, db } = setup(null);
    await db.saveBoard('g1', [[10, 2], [11, 0]], 150);
    expect(call(http)[1].body).toEqual({ p_game: 'g1', p_idx: [10, 11], p_vals: [2, 0], p_tick: 150 });
  });

  it('finishGame envía el resultado', async () => {
    const { http, db } = setup({ status: 'finished' });
    await db.finishGame('g1', { winner: 'A', lives: { A: 40, B: 0 }, broken: { A: 9, B: 7 }, reason: 'ko' });
    expect(call(http)[1].body).toEqual({
      p_game: 'g1',
      p_winner: 'A',
      p_life_a: 40,
      p_life_b: 0,
      p_broken_a: 9,
      p_broken_b: 7,
      p_reason: 'ko',
    });
  });
});
