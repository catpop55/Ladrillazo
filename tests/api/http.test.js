import { describe, it, expect, vi } from 'vitest';
import { createHttp, ApiError, extractMessage } from '../../src/api/http.js';
import { respond, fakeFetch } from './helpers.js';

const BASE = 'https://x.supabase.co';
const make = (fetch, tokens) => createHttp({ fetch, baseUrl: BASE, anonKey: 'anon', tokens });
const sentHeaders = (fetch, call = 0) => fetch.mock.calls[call][1].headers;

describe('http: peticiones', () => {
  it('añade apikey y Content-Type; sin sesión no envía Authorization', async () => {
    const fetch = fakeFetch(respond(200, { ok: 1 }));
    const data = await make(fetch).request('/rest/v1/x');
    expect(data).toEqual({ ok: 1 });
    expect(fetch).toHaveBeenCalledWith(`${BASE}/rest/v1/x`, expect.objectContaining({ method: 'GET', body: undefined }));
    expect(sentHeaders(fetch)).toEqual({ apikey: 'anon', 'Content-Type': 'application/json' });
  });

  it('con sesión envía el token del usuario y las cabeceras extra', async () => {
    const fetch = fakeFetch(respond(201, [{ id: 1 }]));
    const tokens = { get: vi.fn().mockResolvedValue('tok'), refresh: vi.fn() };
    await make(fetch, tokens).request('/rest/v1/x', { method: 'POST', body: { a: 1 }, headers: { Prefer: 'p' } });
    expect(sentHeaders(fetch)).toMatchObject({ Authorization: 'Bearer tok', Prefer: 'p' });
    expect(fetch.mock.calls[0][1].body).toBe('{"a":1}');
  });

  it('auth: false no usa el token de sesión', async () => {
    const fetch = fakeFetch(respond(200, {}));
    const tokens = { get: vi.fn().mockResolvedValue('tok'), refresh: vi.fn() };
    await make(fetch, tokens).request('/auth/v1/token', { auth: false });
    expect(tokens.get).not.toHaveBeenCalled();
    expect(sentHeaders(fetch).Authorization).toBeUndefined();
  });

  it('token explícito: se usa ese y no el de sesión', async () => {
    const fetch = fakeFetch(respond(204));
    const tokens = { get: vi.fn(), refresh: vi.fn() };
    const data = await make(fetch, tokens).request('/auth/v1/logout', { method: 'POST', token: 'mine' });
    expect(data).toBeNull();
    expect(tokens.get).not.toHaveBeenCalled();
    expect(sentHeaders(fetch).Authorization).toBe('Bearer mine');
  });
});

describe('http: errores', () => {
  it('error de Auth (msg + error_code)', async () => {
    const fetch = fakeFetch(respond(400, { msg: 'Invalid login credentials', error_code: 'invalid_credentials' }));
    const error = await make(fetch).request('/x').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' });
  });

  it('error de PostgREST (message + code)', async () => {
    const fetch = fakeFetch(respond(409, { message: 'duplicate key', code: '23505' }));
    await expect(make(fetch).request('/x')).rejects.toMatchObject({ message: 'duplicate key', code: '23505' });
  });

  it('error sin cuerpo: mensaje genérico y code null', async () => {
    const fetch = fakeFetch(respond(500));
    await expect(make(fetch).request('/x')).rejects.toMatchObject({ message: 'Error HTTP 500', code: null });
  });

  it('error con un cuerpo que no es un objeto', async () => {
    const fetch = fakeFetch(respond(502, '"bad gateway"'));
    await expect(make(fetch).request('/x')).rejects.toMatchObject({ message: 'Error HTTP 502', code: null });
  });

  it('respuesta que no es JSON (mensaje malformado)', async () => {
    const fetch = fakeFetch(respond(200, '<html>'));
    await expect(make(fetch).request('/x')).rejects.toMatchObject({ code: 'bad_json', status: 200 });
  });

  it('sin conexión: ApiError con status 0', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(make(fetch).request('/x')).rejects.toMatchObject({ status: 0, code: 'network' });
  });

  it('extractMessage cubre todos los formatos', () => {
    expect(extractMessage({ error_description: 'a' }, 400)).toBe('a');
    expect(extractMessage({ error: 'b' }, 400)).toBe('b');
    expect(extractMessage({ message: '' }, 400)).toBe('Error HTTP 400');
    expect(extractMessage({ message: 5 }, 400)).toBe('Error HTTP 400');
    expect(extractMessage(null, 418)).toBe('Error HTTP 418');
  });
});

describe('http: token caducado (401)', () => {
  it('refresca el token y reintenta una vez', async () => {
    const fetch = fakeFetch(respond(401, { message: 'JWT expired' }), respond(200, [1]));
    const tokens = { get: vi.fn().mockResolvedValue('old'), refresh: vi.fn().mockResolvedValue('new') };
    expect(await make(fetch, tokens).request('/x')).toEqual([1]);
    expect(sentHeaders(fetch, 1).Authorization).toBe('Bearer new');
  });

  it('si el refresco falla, devuelve el error 401', async () => {
    const fetch = fakeFetch(respond(401, { message: 'JWT expired' }));
    const tokens = { get: vi.fn().mockResolvedValue('old'), refresh: vi.fn().mockResolvedValue(null) };
    await expect(make(fetch, tokens).request('/x')).rejects.toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sin sesión no intenta refrescar', async () => {
    const fetch = fakeFetch(respond(401, {}));
    const tokens = { get: vi.fn().mockResolvedValue(null), refresh: vi.fn() };
    await expect(make(fetch, tokens).request('/x')).rejects.toMatchObject({ status: 401 });
    expect(tokens.refresh).not.toHaveBeenCalled();
  });

  it('con token explícito no intenta refrescar', async () => {
    const fetch = fakeFetch(respond(401, {}));
    const tokens = { get: vi.fn(), refresh: vi.fn() };
    await expect(make(fetch, tokens).request('/x', { token: 't' })).rejects.toMatchObject({ status: 401 });
    expect(tokens.refresh).not.toHaveBeenCalled();
  });
});
