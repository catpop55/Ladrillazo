// Prueba de carga: 10 partidas simultáneas (20 jugadores) sobre el servidor Realtime simulado
// y el cliente WebSocket real. Comprueba que ninguna partida recibe mensajes de otra,
// que todos los invitados van sincronizados con su anfitrión y cuánto se gasta en total.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRealtime } from '../../src/api/realtime.js';
import { createHostSession } from '../../src/net/hostSession.js';
import { createGuestSession } from '../../src/net/guestSession.js';
import { createFakeRealtimeServer } from './fakeRealtimeServer.js';
import { fakeDb, timers } from './fakeChannel.js';
import { makeBots } from './bots.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const GAMES = 10;

function client(server) {
  return createRealtime({
    url: 'https://x.supabase.co',
    apiKey: 'anon',
    WebSocket: server.WebSocket,
    timers: timers(),
    getToken: async () => null,
  });
}

describe('carga: 10 partidas simultáneas', () => {
  it('todas sincronizadas, sin mezclarse, y consumo total medido', async () => {
    const server = createFakeRealtimeServer({ latencyMs: 40 });
    const games = [];
    for (let i = 0; i < GAMES; i++) {
      const { sessions, bot } = makeBots(i + 1);
      const common = { gameId: `g${i}`, db: fakeDb(), timers: timers(), now: () => Date.now(), onState: () => {}, onEnd: () => {} };
      sessions.A = createHostSession({ ...common, channel: client(server).channel(`game-g${i}`), seed: 1000 + i, getLocalInput: bot('A') });
      sessions.B = createGuestSession({ ...common, channel: client(server).channel(`game-g${i}`), getLocalInput: bot('B') });
      sessions.A.start();
      sessions.B.start();
      games.push(sessions);
    }

    await vi.advanceTimersByTimeAsync(5000);
    const before = server.stats.sent + server.stats.delivered;
    await vi.advanceTimersByTimeAsync(20_000);
    const total = (server.stats.sent + server.stats.delivered - before) / 20;
    console.log(`Carga: ${GAMES} partidas → ${total.toFixed(0)} mensajes/s en total (${(total / GAMES).toFixed(1)} por partida)`);

    expect(server.sockets.size).toBe(GAMES * 2);
    games.forEach((g, i) => {
      const host = g.A.getState();
      const guest = g.B.getState();
      expect(guest.seed).toBe(1000 + i); // cada invitado recibe SU partida
      expect(host.tick - guest.tick).toBeLessThanOrEqual(2); // va como mucho 1 mensaje por detrás
    });
    expect(total / GAMES).toBeLessThan(20);
  });
});
