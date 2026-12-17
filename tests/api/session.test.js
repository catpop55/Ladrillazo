import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSession, toSession } from '../../src/api/session.js';
import { memoryStorage, authResponse } from './helpers.js';

const KEY = 'ladrillazo.session';

function fakeAuth(overrides = {}) {
  return {
    signIn: vi.fn().mockResolvedValue(authResponse()),
    signUp: vi.fn().mockResolvedValue(authResponse()),
    refresh: vi.fn().mockResolvedValue(authResponse({ access_token: 'access-2', refresh_token: 'refresh-2' })),
    signOut: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function setup({ auth = fakeAuth(), storage = memoryStorage() } = {}) {
  const session = createSession({
    auth,
    storage,
    now: () => Date.now(),
    timers: { setTimeout, clearTimeout },
  });
  return { auth, storage, session };
}

function storedSession(expiresInMs) {
  return JSON.stringify({
    accessToken: 'stored',
    refreshToken: 'stored-r',
    expiresAt: Date.now() + expiresInMs,
    user: { id: 'u1', email: 'a@b.c', username: 'ana' },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('toSession', () => {
  it('convierte la respuesta de Auth y calcula la caducidad', () => {
    const s = toSession(authResponse(), 1000);
    expect(s).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 1000 + 3600 * 1000,
      user: { id: 'user-1', email: 'ana@test.com', username: 'ana' },
    });
  });

  it('username null si no hay metadatos', () => {
    const r = authResponse({ user: { id: 'u', email: 'e' } });
    expect(toSession(r, 0).user.username).toBeNull();
  });
});

describe('session: carga desde localStorage', () => {
  it('sin nada guardado no hay sesión', () => {
    const { session } = setup();
    expect(session.isLoggedIn()).toBe(false);
    expect(session.getSession()).toBeNull();
  });

  it('recupera una sesión válida', () => {
    const { session } = setup({ storage: memoryStorage({ [KEY]: storedSession(3_600_000) }) });
    expect(session.getSession().user.username).toBe('ana');
  });

  it('ignora datos corruptos o incompletos', () => {
    expect(setup({ storage: memoryStorage({ [KEY]: '{no es json' }) }).session.isLoggedIn()).toBe(false);
    expect(setup({ storage: memoryStorage({ [KEY]: '{"accessToken":"x"}' }) }).session.isLoggedIn()).toBe(false);
    expect(setup({ storage: memoryStorage({ [KEY]: 'null' }) }).session.isLoggedIn()).toBe(false);
  });
});

describe('session: login, registro y logout', () => {
  it('login guarda la sesión y avisa a los suscriptores', async () => {
    const { session, storage } = setup();
    const listener = vi.fn();
    session.onChange(listener);
    await session.login('ana@test.com', 'secret');
    expect(session.isLoggedIn()).toBe(true);
    expect(JSON.parse(storage.getItem(KEY)).accessToken).toBe('access-1');
    expect(listener).toHaveBeenCalledWith(session.getSession());
  });

  it('login fallido no crea sesión', async () => {
    const auth = fakeAuth({ signIn: vi.fn().mockRejectedValue(new Error('mal')) });
    const { session } = setup({ auth });
    await expect(session.login('a', 'b')).rejects.toThrow('mal');
    expect(session.isLoggedIn()).toBe(false);
  });

  it('registro con confirmación desactivada: entra directamente', async () => {
    const { session } = setup();
    expect(await session.register('a@b.c', 'secret', 'ana')).toEqual({ needsConfirmation: false });
    expect(session.isLoggedIn()).toBe(true);
  });

  it('registro con confirmación por email: no hay sesión todavía', async () => {
    const auth = fakeAuth({ signUp: vi.fn().mockResolvedValue({ id: 'u1', email: 'a@b.c' }) });
    const { session } = setup({ auth });
    expect(await session.register('a@b.c', 'secret', 'ana')).toEqual({ needsConfirmation: true });
    expect(session.isLoggedIn()).toBe(false);
  });

  it('logout borra la sesión y avisa al servidor', async () => {
    const { session, storage, auth } = setup();
    await session.login('a', 'b');
    await session.logout();
    expect(session.isLoggedIn()).toBe(false);
    expect(storage.getItem(KEY)).toBeNull();
    expect(auth.signOut).toHaveBeenCalledWith('access-1');
  });

  it('logout cierra la sesión local aunque el servidor falle', async () => {
    const auth = fakeAuth({ signOut: vi.fn().mockRejectedValue(new Error('offline')) });
    const { session } = setup({ auth });
    await session.login('a', 'b');
    await expect(session.logout()).resolves.toBeUndefined();
    expect(session.isLoggedIn()).toBe(false);
  });

  it('logout sin sesión no llama al servidor', async () => {
    const { session, auth } = setup();
    await session.logout();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('onChange devuelve una función para darse de baja', async () => {
    const { session } = setup();
    const listener = vi.fn();
    const off = session.onChange(listener);
    off();
    await session.login('a', 'b');
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('session: tokens y refresco', () => {
  it('getAccessToken: null sin sesión; el actual si no va a caducar', async () => {
    const { session } = setup();
    expect(await session.getAccessToken()).toBeNull();
    await session.login('a', 'b');
    expect(await session.getAccessToken()).toBe('access-1');
  });

  it('getAccessToken refresca si queda menos de 1 minuto', async () => {
    const { session, auth } = setup({ storage: memoryStorage({ [KEY]: storedSession(30_000) }) });
    expect(await session.getAccessToken()).toBe('access-2');
    expect(auth.refresh).toHaveBeenCalledWith('stored-r');
  });

  it('el refresco se programa solo 1 minuto antes de caducar', async () => {
    const { session, auth } = setup();
    await session.login('a', 'b'); // caduca en 1 h
    await vi.advanceTimersByTimeAsync(3_600_000 - 60_000 - 1);
    expect(auth.refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(auth.refresh).toHaveBeenCalledTimes(1);
    expect(session.getSession().accessToken).toBe('access-2');
  });

  it('dos refrescos a la vez comparten la misma petición', async () => {
    const { session, auth } = setup({ storage: memoryStorage({ [KEY]: storedSession(3_600_000) }) });
    const [a, b] = await Promise.all([session.refresh(), session.refresh()]);
    expect(a).toBe('access-2');
    expect(b).toBe('access-2');
    expect(auth.refresh).toHaveBeenCalledTimes(1);
  });

  it('si el refresco falla, se cierra la sesión', async () => {
    const auth = fakeAuth({ refresh: vi.fn().mockRejectedValue(new Error('caducada')) });
    const { session } = setup({ auth, storage: memoryStorage({ [KEY]: storedSession(3_600_000) }) });
    expect(await session.refresh()).toBeNull();
    expect(session.isLoggedIn()).toBe(false);
  });

  it('refresh sin sesión devuelve null', async () => {
    const { session, auth } = setup();
    expect(await session.refresh()).toBeNull();
    expect(auth.refresh).not.toHaveBeenCalled();
  });
});
