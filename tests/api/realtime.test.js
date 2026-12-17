import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createRealtime,
  backoff,
  toWebSocketUrl,
  parseFrame,
  HEARTBEAT_MS,
} from '../../src/api/realtime.js';
import { FakeWebSocket } from './fakeWebSocket.js';

const TOPIC = 'realtime:game-1';
const flush = () => vi.advanceTimersByTimeAsync(0); // deja terminar las promesas pendientes

function setup({ getToken = vi.fn().mockResolvedValue('tok') } = {}) {
  const realtime = createRealtime({
    url: 'https://x.supabase.co',
    apiKey: 'anon key',
    WebSocket: FakeWebSocket,
    timers: { setTimeout, clearTimeout, setInterval, clearInterval },
    getToken,
  });
  return { realtime, getToken };
}

/** Canal unido: abre el socket, espera el phx_join y responde ok. */
async function joined(realtime, name = 'game-1') {
  const ch = realtime.channel(name).join();
  const ws = FakeWebSocket.last();
  ws.open();
  await flush();
  const [joinRef, ref] = ws.lastSent();
  ws.receive([joinRef, ref, `realtime:${name}`, 'phx_reply', { status: 'ok', response: {} }]);
  return { ch, ws, joinRef };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
});
afterEach(() => vi.useRealTimers());

describe('realtime: utilidades', () => {
  it('backoff crece hasta 10 s', () => {
    expect([0, 1, 2, 3, 9].map(backoff)).toEqual([1000, 2000, 5000, 10000, 10000]);
  });

  it('toWebSocketUrl: https → wss, apikey codificada y vsn 2.0.0', () => {
    expect(toWebSocketUrl('https://x.supabase.co', 'a b')).toBe(
      'wss://x.supabase.co/realtime/v1/websocket?apikey=a%20b&vsn=2.0.0',
    );
  });

  it('parseFrame acepta tramas válidas y rechaza las malformadas', () => {
    expect(parseFrame('["1","2","t","e",{"a":1}]')).toEqual({ joinRef: '1', ref: '2', topic: 't', event: 'e', payload: { a: 1 } });
    expect(parseFrame('[null,null,"t","e",null]').payload).toEqual({});
    expect(parseFrame('{no json')).toBeNull();
    expect(parseFrame('{"topic":"t"}')).toBeNull();
    expect(parseFrame('[1,2,3]')).toBeNull();
    expect(parseFrame('[1,2,3,"e",{}]')).toBeNull();
    expect(parseFrame('[1,2,"t",4,{}]')).toBeNull();
  });
});

describe('realtime: unirse a un canal', () => {
  it('abre el socket y no envía nada hasta que está abierto', async () => {
    const { realtime } = setup();
    const ch = realtime.channel('game-1').join();
    const ws = FakeWebSocket.last();
    expect(ws.url).toContain('wss://x.supabase.co/realtime/v1/websocket');
    await flush();
    expect(ws.sent).toEqual([]);
    expect(ch.getState()).toBe('closed');
    expect(realtime.isConnected()).toBe(false);
  });

  it('al abrir envía phx_join con la configuración y el token; ok → joined', async () => {
    const { realtime } = setup();
    const statuses = [];
    const ch = realtime.channel('game-1');
    ch.onStatus((s) => statuses.push(s));
    ch.join();
    const ws = FakeWebSocket.last();
    ws.open();
    await flush();
    const [joinRef, ref, topic, event, payload] = ws.lastSent();
    expect(joinRef).toBe(ref);
    expect([topic, event]).toEqual([TOPIC, 'phx_join']);
    expect(payload).toEqual({
      config: { broadcast: { self: false, ack: false }, presence: { enabled: false }, private: false },
      access_token: 'tok',
    });
    ws.receive([joinRef, ref, TOPIC, 'phx_reply', { status: 'ok', response: {} }]);
    expect(ch.getState()).toBe('joined');
    expect(statuses).toEqual(['joining', 'joined']);
    expect(realtime.isConnected()).toBe(true);
  });

  it('sin token (o si falla obtenerlo) se une sin access_token', async () => {
    for (const getToken of [vi.fn().mockResolvedValue(null), vi.fn().mockRejectedValue(new Error('x'))]) {
      FakeWebSocket.instances = [];
      const { realtime } = setup({ getToken });
      realtime.channel('game-1').join();
      FakeWebSocket.last().open();
      await flush();
      expect(FakeWebSocket.last().lastSent()[4]).not.toHaveProperty('access_token');
    }
  });

  it('con el socket ya abierto, un segundo canal se une al momento y reutiliza el socket', async () => {
    const { realtime } = setup();
    await joined(realtime, 'a');
    realtime.channel('b', { self: true }).join();
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(1);
    const [, , topic, event, payload] = FakeWebSocket.last().lastSent();
    expect([topic, event, payload.config.broadcast.self]).toEqual(['realtime:b', 'phx_join', true]);
  });

  it('si se sale mientras espera el token, no se une', async () => {
    let resolveToken;
    const getToken = vi.fn(() => new Promise((r) => (resolveToken = r)));
    const { realtime } = setup({ getToken });
    const ch = realtime.channel('game-1').join();
    const ws = FakeWebSocket.last();
    ws.open();
    ch.leave();
    resolveToken('tok');
    await flush();
    expect(ws.sent).toEqual([]);
  });

  it('ignora respuestas que no son de su phx_join', async () => {
    const { realtime } = setup();
    const ch = realtime.channel('game-1').join();
    const ws = FakeWebSocket.last();
    ws.open();
    await flush();
    ws.receive(['x', '999', TOPIC, 'phx_reply', { status: 'ok' }]);
    expect(ch.getState()).toBe('joining');
  });

  it('error al unirse: estado errored con el motivo y reintento con espera', async () => {
    const { realtime } = setup();
    const details = [];
    const ch = realtime.channel('game-1');
    ch.onStatus((s, d) => details.push([s, d]));
    ch.join();
    const ws = FakeWebSocket.last();
    ws.open();
    await flush();
    let [j, r] = ws.lastSent();
    ws.receive([j, r, TOPIC, 'phx_reply', { status: 'error', response: { reason: 'InvalidJWTExpiration: Token has expired' } }]);
    expect(details.at(-1)).toEqual(['errored', 'InvalidJWTExpiration: Token has expired']);

    await vi.advanceTimersByTimeAsync(999);
    expect(ws.sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(ws.sent).toHaveLength(2); // segundo phx_join

    [j, r] = ws.lastSent();
    ws.receive([j, r, TOPIC, 'phx_reply', { status: 'error', response: 'Unknown Error on Channel' }]);
    expect(details.at(-1)[1]).toBe('Unknown Error on Channel');
    await vi.advanceTimersByTimeAsync(2000); // la espera crece
    [j, r] = ws.lastSent();
    ws.receive([j, r, TOPIC, 'phx_reply', { status: 'error' }]);
    expect(details.at(-1)[1]).toBe('Error al unirse al canal');
  });
});

describe('realtime: mensajes', () => {
  it('recibe broadcasts y los entrega al handler del evento', async () => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    const fn = vi.fn();
    const off = ch.on('d', fn);
    ws.receive([null, null, TOPIC, 'broadcast', { type: 'broadcast', event: 'd', payload: { t: 1 } }]);
    ws.receive([null, null, TOPIC, 'broadcast', { type: 'broadcast', event: 'd' }]);
    ws.receive([null, null, TOPIC, 'broadcast', { type: 'broadcast', event: 'otro', payload: {} }]);
    expect(fn.mock.calls).toEqual([[{ t: 1 }], [{}]]);
    off();
    ws.receive([null, null, TOPIC, 'broadcast', { type: 'broadcast', event: 'd', payload: {} }]);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('send solo funciona con el canal unido', async () => {
    const { realtime } = setup();
    expect(realtime.channel('game-1').send('in', { d: 1 })).toBe(false);
    const { ch, ws, joinRef } = await joined(realtime);
    expect(ch.send('in', { d: 1 })).toBe(true);
    const [j, , topic, event, payload] = ws.lastSent();
    expect([j, topic, event]).toEqual([joinRef, TOPIC, 'broadcast']);
    expect(payload).toEqual({ type: 'broadcast', event: 'in', payload: { d: 1 } });
  });

  it('send con el socket cerrándose devuelve false; varios handlers y bajas de estado', async () => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    const a = vi.fn();
    const b = vi.fn();
    ch.on('x', a);
    ch.on('x', b);
    ws.receive([null, null, TOPIC, 'broadcast', { type: 'broadcast', event: 'x', payload: {} }]);
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1]);

    const status = vi.fn();
    const off = ch.onStatus(status);
    off();
    ws.close(); // cerrándose: onclose aún no ha llegado
    expect(ch.send('in', { d: 1 })).toBe(false);
    ws.fireClose();
    expect(status).not.toHaveBeenCalled();
  });

  it('ignora tramas malformadas y de otros topics', async () => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    ws.receive('basura');
    ws.receive([null, null, 'realtime:otro', 'broadcast', {}]);
    ws.receive([null, null, TOPIC, 'evento_raro', {}]);
    expect(ch.getState()).toBe('joined');
  });

  it('mensajes system: error → errored; ok → se ignoran', async () => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    ws.receive([null, null, TOPIC, 'system', { status: 'ok', message: 'Subscribed' }]);
    expect(ch.getState()).toBe('joined');
    ws.receive([null, null, TOPIC, 'system', { status: 'error', message: 'Too many messages per second' }]);
    expect(ch.getState()).toBe('errored');
  });

  it.each(['phx_error', 'phx_close'])('%s del servidor → errored y se vuelve a unir', async (event) => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    ws.receive([null, null, TOPIC, event, {}]);
    expect(ch.getState()).toBe('errored');
    await vi.advanceTimersByTimeAsync(1000);
    expect(ws.lastSent()[3]).toBe('phx_join');
  });

  it('updateToken envía access_token solo con el canal unido', async () => {
    const { realtime } = setup();
    realtime.channel('game-1').updateToken('x'); // sin unir: no hace nada
    const { ch, ws } = await joined(realtime);
    ch.updateToken('nuevo');
    expect(ws.lastSent().slice(3)).toEqual(['access_token', { access_token: 'nuevo' }]);
  });
});

describe('realtime: heartbeat y reconexión', () => {
  it('heartbeat cada 25 s; con respuesta, la conexión sigue', async () => {
    const { realtime } = setup();
    const { ws } = await joined(realtime);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    const hb = ws.lastSent();
    expect(hb).toEqual([null, hb[1], 'phoenix', 'heartbeat', {}]);
    ws.receive([null, 'otro-ref', 'phoenix', 'phx_reply', { status: 'ok' }]); // no es la respuesta
    ws.receive([null, hb[1], 'phoenix', 'phx_reply', { status: 'ok' }]);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(ws.closeCalled).toBe(false);
    expect(ws.lastSent()[3]).toBe('heartbeat');
  });

  it('heartbeat sin respuesta → cierra y reconecta; al abrir se vuelve a unir', async () => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 2);
    expect(ws.closeCalled).toBe(true);
    ws.fireClose();
    expect(ch.getState()).toBe('reconnecting');

    await vi.advanceTimersByTimeAsync(1000);
    const ws2 = FakeWebSocket.last();
    expect(ws2).not.toBe(ws);
    ws2.open();
    await flush();
    expect(ws2.lastSent()[3]).toBe('phx_join');
  });

  it('caídas seguidas: la espera crece y se reinicia al conectar', async () => {
    const { realtime } = setup();
    const { ws } = await joined(realtime);
    ws.fireClose();
    await vi.advanceTimersByTimeAsync(1000);
    FakeWebSocket.last().fireClose(); // falla otra vez
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeWebSocket.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWebSocket.instances).toHaveLength(3);
    FakeWebSocket.last().open();
    FakeWebSocket.last().fireClose();
    await vi.advanceTimersByTimeAsync(1000); // vuelve a 1 s
    expect(FakeWebSocket.instances).toHaveLength(4);
  });

  it('una caída cancela un reintento de unión pendiente', async () => {
    const { realtime } = setup();
    const { ws } = await joined(realtime);
    ws.receive([null, null, TOPIC, 'phx_error', {}]);
    ws.fireClose();
    await vi.advanceTimersByTimeAsync(999);
    expect(ws.sent.filter((f) => f[3] === 'phx_join')).toHaveLength(1);
  });
});

describe('realtime: salir', () => {
  it('leave con el canal unido envía phx_leave y cierra el socket sin reconectar', async () => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    ch.leave();
    expect(ws.lastSent()[3]).toBe('phx_leave');
    expect(ch.getState()).toBe('closed');
    expect(ws.closeCalled).toBe(true);
    ws.fireClose();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('leave sin estar unido no envía nada', async () => {
    const { realtime } = setup();
    const ch = realtime.channel('game-1').join();
    ch.leave();
    expect(FakeWebSocket.last().sent).toEqual([]);
  });

  it('con otro canal abierto, leave no cierra el socket', async () => {
    const { realtime } = setup();
    await joined(realtime, 'a');
    const b = realtime.channel('b').join();
    b.leave();
    expect(FakeWebSocket.last().closeCalled).toBe(false);
  });

  it('salir y volver a entrar mientras el socket se cierra: reconecta', async () => {
    const { realtime } = setup();
    const { ch, ws } = await joined(realtime);
    ch.leave();
    ch.join(); // el socket viejo aún no ha terminado de cerrarse
    ws.fireClose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('disconnect sin socket no falla', () => {
    const { realtime } = setup();
    expect(() => realtime.disconnect()).not.toThrow();
  });
});
