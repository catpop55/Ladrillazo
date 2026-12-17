import { vi } from 'vitest';

/** Respuesta HTTP real (la clase Response de Node) con cuerpo JSON o texto. */
export function respond(status, body) {
  let text = null;
  if (body !== undefined) text = typeof body === 'string' ? body : JSON.stringify(body);
  return new Response(text, { status });
}

/** fetch falso que devuelve las respuestas indicadas en orden. */
export function fakeFetch(...responses) {
  const fn = vi.fn();
  for (const r of responses) fn.mockResolvedValueOnce(r);
  return fn;
}

/** localStorage en memoria. */
export function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
}

/** Respuesta típica de Supabase Auth al hacer login. */
export function authResponse(overrides = {}) {
  return {
    access_token: 'access-1',
    refresh_token: 'refresh-1',
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: 'user-1', email: 'ana@test.com', user_metadata: { username: 'ana' } },
    ...overrides,
  };
}
