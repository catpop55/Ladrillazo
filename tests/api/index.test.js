import { describe, it, expect } from 'vitest';
import { createApi } from '../../src/api/index.js';
import { respond, fakeFetch, memoryStorage, authResponse } from './helpers.js';

const env = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'anon' };
const deps = (fetch) => ({
  env,
  fetch,
  storage: memoryStorage(),
  now: () => Date.now(),
  timers: { setTimeout: () => 1, clearTimeout: () => {} },
});

describe('createApi (integración de la capa de comunicación)', () => {
  it('login y después una consulta lleva el token del usuario', async () => {
    const fetch = fakeFetch(respond(200, authResponse()), respond(200, [{ username: 'ana' }]));
    const api = createApi(deps(fetch));
    expect(api.config).toEqual({ url: 'https://x.supabase.co', anonKey: 'anon' });

    await api.session.login('ana@test.com', 'secret');
    expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();

    await api.db.getRanking();
    expect(fetch.mock.calls[1][0]).toMatch(/^https:\/\/x\.supabase\.co\/rest\/v1\/ranking/);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer access-1');
  });

  it('token caducado en una consulta: refresca y reintenta', async () => {
    const fetch = fakeFetch(
      respond(200, authResponse()),
      respond(401, { message: 'JWT expired' }),
      respond(200, authResponse({ access_token: 'access-2' })),
      respond(200, []),
    );
    const api = createApi(deps(fetch));
    await api.session.login('a', 'b');
    expect(await api.db.listWaitingGames()).toEqual([]);
    expect(fetch.mock.calls[3][1].headers.Authorization).toBe('Bearer access-2');
  });

  it('sin variables de entorno falla al arrancar', () => {
    expect(() => createApi({ ...deps(fakeFetch()), env: {} })).toThrow();
  });
});
