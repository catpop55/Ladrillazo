// Prueba de extremo a extremo de la capa online:
//   hostSession ⇄ realtime.js (WebSocket, protocolo Phoenix) ⇄ servidor simulado ⇄ realtime.js ⇄ guestSession
// Valida que las tramas que construye el cliente son las que espera el protocolo,
// que dos partidas a la vez no se mezclan y cuántos mensajes por segundo gasta una partida.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRealtime } from '../../src/api/realtime.js';
import { createHostSession } from '../../src/net/hostSession.js';
import { createGuestSession } from '../../src/net/guestSession.js';
import { createRng } from '../../src/game/rng.js';
import { createFakeRealtimeServer } from './fakeRealtimeServer.js';
import { fakeDb, timers } from './fakeChannel.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function client(server) {
  return createRealtime({
    url: 'https://x.supabase.co',
    apiKey: 'anon',
    WebSocket: server.WebSocket,
    timers: timers(),
    getToken: async () => 'jwt',
  });
}

function startGame(server, gameId, seed) {
  // Bot "humano": sigue la bola (con fallos) usando el estado que ve cada uno.
  // El invitado ve el tablero girado, así que su dirección de teclado va invertida.
  const rng = createRng(seed);
  const sessions = {};
  const bot = (player) => () => {
    const state = sessions[player].getState();
    if (!state || rng.next() < 0.2) return { dir: 0, fire: false };
    const boardDir = Math.sign(state.ball.x - state.paddles[player]);
    return { dir: player === 'A' ? boardDir : -boardDir, fire: rng.next() < 0.03 };
  };
  const common = { gameId, db: fakeDb(), timers: timers(), now: () => Date.now(), onState: () => {} };
  const hostEnd = vi.fn();
  const guestEnd = vi.fn();
  const host = createHostSession({
    ...common,
    channel: client(server).channel(`game-${gameId}`),
    seed,
    getLocalInput: bot('A'),
    onEnd: hostEnd,
  });
  const guestRt = client(server);
  const guest = createGuestSession({
    ...common,
    channel: guestRt.channel(`game-${gameId}`),
    getLocalInput: bot('B'),
    onEnd: guestEnd,
  });
  sessions.A = host;
  sessions.B = guest;
  host.start();
  guest.start();
  return { host, guest, hostEnd, guestEnd };
}

describe('online de extremo a extremo con el cliente WebSocket real', () => {
  it('dos partidas simultáneas, sin interferencias, terminan igual en ambos lados', async () => {
    const server = createFakeRealtimeServer();
    const g1 = startGame(server, 'uno', 111);
    const g2 = startGame(server, 'dos', 222);
    await vi.advanceTimersByTimeAsync(2000);
    expect(g1.guest.getState().seed).toBe(111);
    expect(g2.guest.getState().seed).toBe(222);

    await vi.advanceTimersByTimeAsync(200_000);
    for (const g of [g1, g2]) {
      expect(g.hostEnd).toHaveBeenCalledTimes(1);
      expect(g.guestEnd).toHaveBeenCalledTimes(1);
      const final = g.host.getState();
      expect(g.guest.getState()).toMatchObject({ status: 'finished', winner: final.winner, lives: final.lives, bricks: final.bricks });
    }
  });

  it('consumo: mensajes por segundo de una partida (enviados + entregados)', async () => {
    const server = createFakeRealtimeServer();
    const g = startGame(server, 'medida', 333);
    await vi.advanceTimersByTimeAsync(5000);
    const before = { ...server.stats };
    await vi.advanceTimersByTimeAsync(20_000); // 20 s de juego
    const perSecond = (server.stats.sent - before.sent + server.stats.delivered - before.delivered) / 20;
    console.log(`Mensajes Realtime por partida: ${perSecond.toFixed(1)}/s → ~${Math.floor(100 / perSecond)} partidas a la vez en el plan Free`);
    // Medido: ~17/s = diffs 5/s ×2 (enviado + entregado) + inputs del invitado ~3,7/s ×2.
    // Con el límite Free (100/s) caben ~5 partidas a la vez. Este umbral evita empeorarlo sin darse cuenta.
    expect(perSecond).toBeLessThan(20);
    expect(g.guest.getState().status).toBe('playing');
  });

  it('el invitado pierde la conexión, reconecta y se resincroniza', async () => {
    const server = createFakeRealtimeServer();
    const g = startGame(server, 'caida', 444);
    await vi.advanceTimersByTimeAsync(10_000);
    // Se cae el socket del invitado (el segundo que se creó)
    [...server.sockets][1].drop();
    await vi.advanceTimersByTimeAsync(4000); // backoff 1 s + reconexión + snapshot
    const h = g.host.getState();
    const gs = g.guest.getState();
    expect(h.tick - gs.tick).toBeLessThanOrEqual(2);
    expect(gs.status).toBe('playing');
  });
});
