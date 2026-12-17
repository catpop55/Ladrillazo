// Integración: anfitrión e invitado conectados por un "canal" en memoria.
// Se juega una partida completa con inputs aleatorios (incluida una pérdida de mensajes)
// y se comprueba que el invitado termina viendo EXACTAMENTE el mismo estado que el anfitrión.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHostSession } from '../../src/net/hostSession.js';
import { createGuestSession } from '../../src/net/guestSession.js';
import { createRng } from '../../src/game/rng.js';
import { fakeChannel, fakeDb, timers } from './fakeChannel.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function link({ dropEvery = 0 } = {}) {
  const hostCh = fakeChannel();
  const guestCh = fakeChannel();
  let count = 0;
  // Lo que envía uno lo recibe el otro (con pérdida opcional de diffs, como si fallase la red).
  hostCh.onSend = (event, payload) => {
    count++;
    if (dropEvery && event === 'd' && count % dropEvery === 0) return;
    guestCh.emit(event, payload);
  };
  guestCh.onSend = (event, payload) => hostCh.emit(event, payload);
  return { hostCh, guestCh };
}

function play({ dropEvery } = {}) {
  const { hostCh, guestCh } = link({ dropEvery });
  const rng = createRng(99);
  const randomInput = () => ({ dir: [-1, 0, 1][Math.floor(rng.next() * 3)], fire: rng.next() < 0.05 });
  const db = fakeDb();
  const hostEnd = vi.fn();
  const guestEnd = vi.fn();
  const common = { gameId: 'g1', db, timers: timers(), now: () => Date.now(), onState: () => {} };
  const host = createHostSession({ ...common, channel: hostCh, seed: 1234, getLocalInput: randomInput, onEnd: hostEnd });
  const guest = createGuestSession({ ...common, channel: guestCh, getLocalInput: randomInput, onEnd: guestEnd });
  host.start();
  guest.start();
  guestCh.status('joined'); // el invitado entra al canal → hello → snapshot
  return { host, guest, hostEnd, guestEnd, db };
}

describe('partida online completa (anfitrión + invitado)', () => {
  it('el invitado ve exactamente el mismo estado que el anfitrión hasta el final', async () => {
    const { host, guest, hostEnd, guestEnd, db } = play();
    await vi.advanceTimersByTimeAsync(1000);
    expect(guest.getState()).toEqual(host.getState());

    await vi.advanceTimersByTimeAsync(200_000);
    expect(hostEnd).toHaveBeenCalledTimes(1);
    expect(guestEnd).toHaveBeenCalledTimes(1);
    const final = host.getState();
    expect(['ko', 'time', 'draw']).toContain(final.reason);
    expect(guest.getState()).toMatchObject({ status: 'finished', winner: final.winner, lives: final.lives });
    expect(db.finishGame).toHaveBeenCalledTimes(1); // solo el anfitrión guarda el resultado
    expect(db.saveBoard.mock.calls.length).toBeGreaterThan(1); // checkpoints durante la partida
  });

  it('con pérdida de mensajes, el invitado se resincroniza con snapshots', async () => {
    const { host, guest } = play({ dropEvery: 7 });
    await vi.advanceTimersByTimeAsync(30_000);
    // Tras la última resincronización puede ir como mucho un mensaje por detrás.
    expect(host.getState().tick - guest.getState().tick).toBeLessThanOrEqual(2);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(guest.getState()).toMatchObject({ status: 'finished', winner: host.getState().winner });
  });
});
