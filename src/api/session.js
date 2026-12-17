// Sesión del usuario: se guarda en localStorage y el token se refresca solo
// un minuto antes de caducar (los access token de Supabase duran 1 hora).
//
// session = { accessToken, refreshToken, expiresAt (ms), user: { id, email, username } }

const STORAGE_KEY = 'ladrillazo.session';
const REFRESH_MARGIN_MS = 60_000;

/** Convierte la respuesta de Supabase Auth en nuestro objeto de sesión. */
export function toSession(response, now) {
  return {
    accessToken: response.access_token,
    refreshToken: response.refresh_token,
    expiresAt: now + response.expires_in * 1000,
    user: {
      id: response.user.id,
      email: response.user.email,
      username: response.user.user_metadata?.username ?? null,
    },
  };
}

/** Valida lo leído de localStorage: si está corrupto o incompleto, no hay sesión. */
function parseStored(raw) {
  try {
    const data = JSON.parse(raw);
    const valid = data?.accessToken && data.refreshToken && data.expiresAt && data.user?.id;
    return valid ? data : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} deps
 * @param {object} deps.auth      módulo auth.js
 * @param {Storage} deps.storage  localStorage (o un mock)
 * @param {() => number} deps.now Date.now
 * @param {{ setTimeout: Function, clearTimeout: Function }} deps.timers
 */
export function createSession({ auth, storage, now, timers }) {
  let session = parseStored(storage.getItem(STORAGE_KEY));
  let timer = null;
  let refreshing = null; // promesa en curso: evita refrescar dos veces a la vez
  const listeners = new Set();

  function notify() {
    for (const fn of listeners) fn(session);
  }

  function scheduleRefresh() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    if (!session) return;
    const delay = Math.max(0, session.expiresAt - now() - REFRESH_MARGIN_MS);
    timer = timers.setTimeout(() => {
      refresh();
    }, delay);
  }

  function set(next) {
    session = next;
    if (session) storage.setItem(STORAGE_KEY, JSON.stringify(session));
    else storage.removeItem(STORAGE_KEY);
    scheduleRefresh();
    notify();
  }

  /** Pide un token nuevo con el refresh token. Si falla, se cierra la sesión. */
  function refresh() {
    if (!session) return Promise.resolve(null);
    if (refreshing) return refreshing;
    refreshing = auth
      .refresh(session.refreshToken)
      .then((response) => {
        set(toSession(response, now()));
        return session.accessToken;
      })
      .catch(() => {
        set(null);
        return null;
      })
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  }

  scheduleRefresh();

  return {
    getSession: () => session,
    isLoggedIn: () => session !== null,

    async login(email, password) {
      set(toSession(await auth.signIn(email, password), now()));
      return session;
    },

    /**
     * Si en Supabase está desactivada la confirmación por email, el registro
     * devuelve ya una sesión. Si está activada, solo devuelve el usuario.
     */
    async register(email, password, username) {
      const response = await auth.signUp(email, password, username);
      if (!response.access_token) return { needsConfirmation: true };
      set(toSession(response, now()));
      return { needsConfirmation: false };
    },

    async logout() {
      const token = session?.accessToken;
      set(null);
      if (token) {
        try {
          await auth.signOut(token);
        } catch {
          // Aunque falle en el servidor, localmente la sesión ya está cerrada.
        }
      }
    },

    /** Token válido para usar ahora: si está a punto de caducar, lo refresca antes. */
    async getAccessToken() {
      if (!session) return null;
      if (session.expiresAt - now() < REFRESH_MARGIN_MS) return refresh();
      return session.accessToken;
    },

    refresh,

    /** Suscribirse a cambios de sesión (login, logout, refresco). Devuelve la función para darse de baja. */
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
