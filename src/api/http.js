// Cliente HTTP mínimo sobre fetch para las APIs REST de Supabase (Auth y PostgREST).
// - Añade siempre la cabecera `apikey` (clave pública del proyecto).
// - Si hay sesión, añade `Authorization: Bearer <token del usuario>`: así el RLS sabe quién eres.
// - Si el servidor responde 401 (token caducado), refresca el token y reintenta UNA vez.
// - Convierte cualquier error en un ApiError con un mensaje legible.

export class ApiError extends Error {
  constructor(message, status, code = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 = no se pudo conectar
    this.code = code;
  }
}

/** Saca el mensaje de error de los distintos formatos de Supabase (Auth y PostgREST). */
export function extractMessage(data, status) {
  if (data && typeof data === 'object') {
    const message = data.msg ?? data.error_description ?? data.message ?? data.error;
    if (typeof message === 'string' && message) return message;
  }
  return `Error HTTP ${status}`;
}

function extractCode(data) {
  if (data && typeof data === 'object') return data.error_code ?? data.code ?? null;
  return null;
}

/**
 * @param {object} deps
 * @param {Function} deps.fetch   fetch real o un mock en los tests
 * @param {string} deps.baseUrl   https://<proyecto>.supabase.co
 * @param {string} deps.anonKey   clave pública (anon / publishable)
 * @param {{ get: () => Promise<string|null>, refresh: () => Promise<string|null> }} [deps.tokens]
 */
export function createHttp({ fetch, baseUrl, anonKey, tokens = null }) {
  async function send(path, { method, body, headers }, accessToken) {
    const allHeaders = { apikey: anonKey, 'Content-Type': 'application/json', ...headers };
    if (accessToken) allHeaders.Authorization = `Bearer ${accessToken}`;
    try {
      return await fetch(baseUrl + path, {
        method,
        headers: allHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError('No se puede conectar con el servidor', 0, 'network');
    }
  }

  async function parse(response) {
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new ApiError('Respuesta del servidor no válida', response.status, 'bad_json');
      }
    }
    if (!response.ok) {
      throw new ApiError(extractMessage(data, response.status), response.status, extractCode(data));
    }
    return data;
  }

  /**
   * opts.auth = false → no envía el token del usuario (login, registro...).
   * opts.token        → usa este token concreto (p. ej. logout).
   */
  async function request(path, { method = 'GET', body, headers = {}, auth = true, token } = {}) {
    const opts = { method, body, headers };
    const useSession = auth && !token && tokens !== null;
    let accessToken = token ?? null;
    if (useSession) accessToken = await tokens.get();

    let response = await send(path, opts, accessToken);

    // Token caducado: se refresca y se reintenta una sola vez.
    if (response.status === 401 && useSession && accessToken) {
      const fresh = await tokens.refresh();
      if (fresh) response = await send(path, opts, fresh);
    }
    return parse(response);
  }

  return { request };
}
