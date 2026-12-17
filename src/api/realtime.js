// Cliente de Supabase Realtime con WebSocket nativo (protocolo Phoenix, vsn 2.0.0).
//
// Cada trama es un array JSON: [join_ref, ref, topic, event, payload]
//   join_ref  identifica la "unión" a un canal (se repite en todo lo que se envía a ese canal)
//   ref       identificador único de cada mensaje (las respuestas phx_reply lo devuelven)
//   topic     "realtime:<nombre>" o "phoenix" para el heartbeat
//
// Flujo:
//   1. Abrir wss://<proyecto>.supabase.co/realtime/v1/websocket?apikey=...&vsn=2.0.0
//   2. Unirse al canal: phx_join con la configuración → el servidor responde phx_reply {status: 'ok'}
//   3. Enviar/recibir eventos "broadcast" { type: 'broadcast', event, payload }
//   4. Heartbeat cada 25 s al topic "phoenix"; si no llega respuesta → conexión muerta → reconectar
//   5. Si se cae: reconexión con espera creciente (1, 2, 5, 10 s) y se vuelve a unir a los canales

const VSN = '2.0.0';
export const HEARTBEAT_MS = 25_000;
const BACKOFF_MS = [1000, 2000, 5000, 10_000];
const OPEN = 1; // WebSocket.OPEN

/** Espera antes del intento n de reconexión (máximo 10 s). */
export function backoff(attempt) {
  return BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
}

export function toWebSocketUrl(httpUrl, apiKey) {
  const base = httpUrl.replace(/^http/, 'ws');
  return `${base}/realtime/v1/websocket?apikey=${encodeURIComponent(apiKey)}&vsn=${VSN}`;
}

/** Valida y descompone una trama. Devuelve null si está malformada (se ignora). */
export function parseFrame(data) {
  let frame;
  try {
    frame = JSON.parse(data);
  } catch {
    return null;
  }
  if (!Array.isArray(frame) || frame.length !== 5) return null;
  const [joinRef, ref, topic, event, payload] = frame;
  if (typeof topic !== 'string' || typeof event !== 'string') return null;
  return { joinRef, ref, topic, event, payload: payload ?? {} };
}

/** Texto del error de una respuesta phx_reply fallida. */
function describeError(response) {
  if (typeof response === 'string') return response;
  return response?.reason ?? 'Error al unirse al canal';
}

/**
 * @param {object} deps
 * @param {string} deps.url        https://<proyecto>.supabase.co
 * @param {string} deps.apiKey     clave pública
 * @param {Function} deps.WebSocket clase WebSocket (la real o un mock)
 * @param {object} deps.timers     { setTimeout, clearTimeout, setInterval, clearInterval }
 * @param {() => Promise<string|null>} deps.getToken token del usuario (para el RLS de Realtime)
 */
export function createRealtime({ url, apiKey, WebSocket, timers, getToken }) {
  let ws = null;
  let refCounter = 0;
  let heartbeatTimer = null;
  let pendingHeartbeat = null; // ref del heartbeat sin respuesta
  let reconnectTimer = null;
  let attempts = 0;
  let manuallyClosed = false;
  const channels = new Map(); // topic → canal

  const nextRef = () => String(++refCounter);
  const isOpen = () => ws !== null && ws.readyState === OPEN;

  function push(frame) {
    if (!isOpen()) return false;
    ws.send(JSON.stringify(frame));
    return true;
  }

  function connect() {
    if (ws) return;
    manuallyClosed = false;
    ws = new WebSocket(toWebSocketUrl(url, apiKey));
    ws.onopen = onOpen;
    ws.onmessage = (event) => onFrame(event.data);
    ws.onclose = onClose;
  }

  function onOpen() {
    attempts = 0;
    pendingHeartbeat = null;
    heartbeatTimer = timers.setInterval(heartbeat, HEARTBEAT_MS);
    for (const ch of channels.values()) ch.socketOpened();
  }

  function heartbeat() {
    // Si el heartbeat anterior no tuvo respuesta, la conexión está muerta aunque no lo parezca.
    if (pendingHeartbeat !== null) {
      ws.close();
      return;
    }
    pendingHeartbeat = nextRef();
    push([null, pendingHeartbeat, 'phoenix', 'heartbeat', {}]);
  }

  function onClose() {
    timers.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    ws = null;
    for (const ch of channels.values()) ch.socketClosed();
    // Cierre voluntario sin canales pendientes: no se reconecta.
    // (Si mientras se cerraba alguien se ha unido a un canal, sí.)
    if (manuallyClosed && channels.size === 0) return;
    reconnectTimer = timers.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, backoff(attempts++));
  }

  function onFrame(data) {
    const frame = parseFrame(data);
    if (!frame) return;
    if (frame.topic === 'phoenix') {
      if (frame.ref === pendingHeartbeat) pendingHeartbeat = null;
      return;
    }
    channels.get(frame.topic)?.handle(frame);
  }

  function disconnect() {
    manuallyClosed = true;
    timers.clearTimeout(reconnectTimer);
    reconnectTimer = null;
    if (ws) ws.close();
  }

  /** Crea un canal. Nada se envía hasta llamar a join(). */
  function channel(name, { self = false } = {}) {
    const topic = `realtime:${name}`;
    const handlers = new Map(); // evento broadcast → Set de funciones
    const statusListeners = new Set();
    let state = 'closed'; // closed | joining | joined | errored | reconnecting
    let joinRef = null;
    let joinPushRef = null; // ref del phx_join en curso
    let rejoinTimer = null;
    let rejoinAttempts = 0;
    let wanted = false; // ¿queremos estar unidos? (false tras leave)

    function setState(next, detail) {
      state = next;
      for (const fn of statusListeners) fn(next, detail);
    }

    /** Nunca lanza: si no se puede obtener el token, se une sin él (el servidor usa la apikey). */
    async function sendJoin() {
      let token = null;
      try {
        token = await getToken();
      } catch {
        token = null;
      }
      if (!wanted || !isOpen()) return; // al abrir el socket se volverá a intentar
      joinRef = nextRef();
      joinPushRef = joinRef;
      setState('joining');
      const config = {
        broadcast: { self, ack: false },
        presence: { enabled: false },
        private: false,
      };
      push([joinRef, joinPushRef, topic, 'phx_join', token ? { config, access_token: token } : { config }]);
    }

    function scheduleRejoin() {
      timers.clearTimeout(rejoinTimer);
      rejoinTimer = timers.setTimeout(() => {
        rejoinTimer = null;
        void sendJoin();
      }, backoff(rejoinAttempts++));
    }

    /** Respuesta del servidor al phx_join: ok → unidos; error → reintentar con espera. */
    function onReply(ref, payload) {
      if (ref !== joinPushRef) return;
      joinPushRef = null;
      if (payload.status === 'ok') {
        rejoinAttempts = 0;
        setState('joined');
      } else {
        setState('errored', describeError(payload.response));
        scheduleRejoin();
      }
    }

    /** Mensaje broadcast recibido: { type: 'broadcast', event, payload }. */
    function onBroadcast(payload) {
      const fns = handlers.get(payload.event);
      if (fns) for (const fn of fns) fn(payload.payload ?? {});
    }

    const internals = {
      handle({ ref, event, payload }) {
        if (event === 'phx_reply') onReply(ref, payload);
        else if (event === 'broadcast') onBroadcast(payload);
        // Errores del servidor ("Too many messages per second"...). Siempre va seguido de phx_close.
        else if (event === 'system' && payload.status === 'error') setState('errored', payload.message);
        else if (event === 'phx_error' || event === 'phx_close') {
          setState('errored', event);
          scheduleRejoin();
        }
      },
      // Solo están en el mapa los canales unidos (leave los quita), así que siempre se quieren reunir.
      socketOpened() {
        void sendJoin();
      },
      socketClosed() {
        joinPushRef = null;
        timers.clearTimeout(rejoinTimer);
        rejoinTimer = null;
        setState('reconnecting');
      },
    };

    const api = {
      topic,
      getState: () => state,

      join() {
        wanted = true;
        channels.set(topic, internals);
        connect();
        if (isOpen()) void sendJoin();
        return api;
      },

      leave() {
        wanted = false;
        timers.clearTimeout(rejoinTimer);
        rejoinTimer = null;
        if (state === 'joined') push([joinRef, nextRef(), topic, 'phx_leave', {}]);
        channels.delete(topic);
        setState('closed');
        if (channels.size === 0) disconnect();
      },

      /** Envía un evento broadcast. Devuelve false si no se ha podido (canal no unido). */
      send(event, payload) {
        if (state !== 'joined') return false;
        return push([joinRef, nextRef(), topic, 'broadcast', { type: 'broadcast', event, payload }]);
      },

      /** Escucha un evento broadcast. Devuelve la función para dejar de escuchar. */
      on(event, fn) {
        if (!handlers.has(event)) handlers.set(event, new Set());
        handlers.get(event).add(fn);
        return () => handlers.get(event).delete(fn);
      },

      onStatus(fn) {
        statusListeners.add(fn);
        return () => statusListeners.delete(fn);
      },

      /** Token renovado (la sesión se refresca cada hora): se comunica al canal. */
      updateToken(token) {
        if (state === 'joined') push([joinRef, nextRef(), topic, 'access_token', { access_token: token }]);
      },
    };
    return api;
  }

  return { channel, disconnect, isConnected: isOpen };
}
