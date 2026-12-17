// Monta todas las piezas de la capa de comunicación (inyección de dependencias):
//   config → http → auth → session → (http con tokens) → db, realtime
// En la app se llama con las dependencias reales; en los tests, con mocks.

import { getConfig } from './config.js';
import { createHttp } from './http.js';
import { createAuth } from './auth.js';
import { createSession } from './session.js';
import { createDb } from './db.js';
import { createRealtime } from './realtime.js';

export function createApi({ env, fetch, storage, now, timers, WebSocket }) {
  const { url, anonKey } = getConfig(env);

  // http "público": para Auth (login, registro) no hace falta token de usuario.
  const publicHttp = createHttp({ fetch, baseUrl: url, anonKey });
  const auth = createAuth(publicHttp);
  const session = createSession({ auth, storage, now, timers });

  // http "con sesión": añade el token y lo refresca si caduca.
  const http = createHttp({
    fetch,
    baseUrl: url,
    anonKey,
    tokens: { get: session.getAccessToken, refresh: session.refresh },
  });
  const db = createDb({ http, now });

  // Realtime: WebSocket nativo. El token del usuario se pasa al unirse a cada canal.
  const realtime = createRealtime({ url, apiKey: anonKey, WebSocket, timers, getToken: session.getAccessToken });

  return { config: { url, anonKey }, session, db, realtime };
}
