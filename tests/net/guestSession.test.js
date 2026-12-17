import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createGuestSession } from '../../src/net/guestSession.js';
import { EVENTS } from '../../src/net/protocol.js';
import { createGame } from '../../src/game/state.js';
import { step } from '../../src/game/step.js';
import { toSnapshot } from '../../src/game/diff.js';
import { fakeChannel, fakeDb, timers } from './fakeChannel.js';

function setup(overrides = {}) {
  const channel = fakeChannel();
  const db = fakeDb();
  const onState = vi.fn();
  const onEnd = vi.fn();
  const localInput = { dir: 0, fire: false };
  const guest = createGuestSession({
    channel,
    gameId: 'g1',
    db,
    timers: timers(),
    now: () => Date.now(),
    getLocalInput: () => {
      const input = { ...localInput };
      localInput.fire = false;
      return input;
    },
    onState,
    onEnd,
    ...overrides,
  });
  return { channel, db, onState, onEnd, guest, localInput };
}

/** Partida del anfitrión simulada para generar snapshots y diffs reales. */
function hostGame() {
  let state = createGame(5);
  return {
    snap: () => ({ state: toSnapshot(state) }),
    advance(ticks = 2) {
      const from = state.tick;
      let merged = null;
      for (let i = 0; i < ticks; i++) {
        const r = step(state, {});
        state = r.state;
        merged = merged ? { t: r.diff.t, b: [...merged.b, ...r.diff.b], s: { ...merged.s, ...r.diff.s } } : r.diff;
      }
      return { f: from, ...merged };
    },
    get state() {
      return state;
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('guest: conexión y snapshot', () => {
  it('se une al canal y al estar unido pide el snapshot (hello)', () => {
    const { channel, guest } = setup();
    guest.start();
    expect(channel.join).toHaveBeenCalled();
    channel.status('joining');
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(0);
    channel.status('joined');
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(1);
  });

  it('sin snapshot insiste con hello, como mucho 1 vez por segundo', async () => {
    const { channel, guest } = setup();
    guest.start();
    channel.canSend = false; // aún no unido: no se puede enviar
    await vi.advanceTimersByTimeAsync(300);
    channel.canSend = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(900); // 900 ms desde el primero: aún no
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(2);
  });

  it('aplica el snapshot y pinta; ignora snapshots inválidos', () => {
    const { channel, guest, onState } = setup();
    const host = hostGame();
    guest.start();
    channel.emit(EVENTS.SNAP, { state: { tick: 1 } });
    expect(guest.getState()).toBeNull();
    channel.emit(EVENTS.SNAP, host.snap());
    expect(guest.getState()).toEqual(host.state);
    expect(onState).toHaveBeenCalledTimes(1);
  });
});

describe('guest: diffs', () => {
  it('aplica los diffs en orden y queda igual que el anfitrión', () => {
    const { channel, guest } = setup();
    const host = hostGame();
    guest.start();
    channel.emit(EVENTS.SNAP, host.snap());
    for (let i = 0; i < 20; i++) channel.emit(EVENTS.DIFF, host.advance());
    expect(guest.getState()).toEqual(host.state);
  });

  it('ignora diffs antes del snapshot, repetidos o inválidos', () => {
    const { channel, guest } = setup();
    const host = hostGame();
    guest.start();
    const early = host.advance();
    channel.emit(EVENTS.DIFF, early); // aún no hay snapshot
    expect(guest.getState()).toBeNull();
    channel.emit(EVENTS.SNAP, host.snap());
    const d = host.advance();
    channel.emit(EVENTS.DIFF, d);
    channel.emit(EVENTS.DIFF, d); // repetido
    channel.emit(EVENTS.DIFF, { ...host.advance(), s: { hack: 1 } }); // inválido
    expect(guest.getState().tick).toBe(4);
  });

  it('si falta un diff (f no coincide) pide un snapshot nuevo, sin repetir en 1 s', async () => {
    const { channel, guest } = setup();
    const host = hostGame();
    guest.start();
    channel.emit(EVENTS.SNAP, host.snap());
    host.advance(); // este diff "se pierde"
    channel.emit(EVENTS.DIFF, host.advance());
    channel.emit(EVENTS.DIFF, host.advance());
    expect(guest.getState().tick).toBe(0);
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(1);
    channel.emit(EVENTS.SNAP, host.snap());
    expect(guest.getState()).toEqual(host.state);
  });
});

describe('guest: inputs', () => {
  async function ready() {
    const ctx = setup();
    const host = hostGame();
    ctx.guest.start();
    ctx.channel.emit(EVENTS.SNAP, host.snap());
    return { ...ctx, host };
  }

  it('envía la dirección invertida (vista girada) y solo cuando cambia', async () => {
    const { channel, localInput } = await ready();
    localInput.dir = 1;
    await vi.advanceTimersByTimeAsync(300);
    localInput.dir = 0;
    await vi.advanceTimersByTimeAsync(100);
    expect(channel.sentOf(EVENTS.INPUT)).toEqual([{ d: -1 }, { d: 0 }]);
  });

  it('si no se puede enviar, lo reintenta en el siguiente tick', async () => {
    const { channel, localInput } = await ready();
    localInput.dir = -1;
    channel.canSend = false;
    await vi.advanceTimersByTimeAsync(100);
    channel.canSend = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(channel.sentOf(EVENTS.INPUT)).toEqual([{ d: 1 }]);
  });

  it('disparo: un mensaje por pulsación', async () => {
    const { channel, localInput } = await ready();
    localInput.fire = true;
    await vi.advanceTimersByTimeAsync(300);
    expect(channel.sentOf(EVENTS.INPUT)).toEqual([{ f: 1 }]);
  });

  it('ping cada 3 s si no envía nada', async () => {
    const { channel, host } = await ready();
    // El anfitrión sigue enviando diffs (5 por segundo) mientras el invitado no toca nada.
    for (let i = 0; i < 14; i++) {
      await vi.advanceTimersByTimeAsync(200);
      channel.emit(EVENTS.DIFF, host.advance());
    }
    await vi.advanceTimersByTimeAsync(100); // 2900 ms
    expect(channel.sentOf(EVENTS.PING)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(channel.sentOf(EVENTS.PING)).toHaveLength(1);
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(0);
  });
});

describe('guest: fin de partida', () => {
  const END = { winner: 'A', reason: 'ko', lives: { A: 40, B: 0 }, broken: { A: 5, B: 3 } };

  it('evento end: termina con el resultado del anfitrión', () => {
    const { channel, guest, onEnd } = setup();
    guest.start();
    channel.emit(EVENTS.SNAP, hostGame().snap());
    channel.emit(EVENTS.END, { winner: 'Z' }); // inválido
    expect(onEnd).not.toHaveBeenCalled();
    channel.emit(EVENTS.END, END);
    expect(onEnd.mock.calls[0][0]).toMatchObject({ status: 'finished', ...END });
    // Después de terminar se ignora todo
    channel.emit(EVENTS.SNAP, hostGame().snap());
    channel.emit(EVENTS.DIFF, hostGame().advance());
    channel.emit(EVENTS.END, END);
    channel.status('joined');
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(guest.getState().status).toBe('finished');
  });

  it('end sin haber recibido snapshot', () => {
    const { channel, onEnd } = setup();
    channel.emit(EVENTS.END, END);
    expect(onEnd).not.toHaveBeenCalled(); // aún no ha empezado (sin listeners)
    const ctx = setup();
    ctx.guest.start();
    ctx.channel.emit(EVENTS.END, END);
    expect(ctx.onEnd.mock.calls[0][0]).toMatchObject({ winner: 'A', lives: { A: 40, B: 0 } });
  });

  it('el anfitrión deja de enviar 10 s → gana B por abandono y lo guarda en la BD', async () => {
    const { channel, db, guest, onEnd } = setup();
    guest.start();
    channel.emit(EVENTS.SNAP, hostGame().snap());
    await vi.advanceTimersByTimeAsync(10_100);
    const result = onEnd.mock.calls[0][0];
    expect(result).toMatchObject({ winner: 'B', reason: 'abandon' });
    expect(db.finishGame).toHaveBeenCalledWith('g1', expect.objectContaining({ winner: 'B', reason: 'abandon' }));
    expect(guest.getState()).toBe(result);
  });

  it('el anfitrión no aparece en 20 s → gana B; un fallo de la BD no rompe nada', async () => {
    const db = fakeDb();
    db.finishGame.mockRejectedValue(new Error('offline'));
    const { onEnd, guest } = setup({ db });
    guest.start();
    await vi.advanceTimersByTimeAsync(19_900);
    expect(onEnd).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(onEnd.mock.calls[0][0]).toMatchObject({ winner: 'B', reason: 'abandon' });
  });

  it('stop para el bucle, quita listeners y sale del canal', async () => {
    const { channel, guest, onEnd } = setup();
    guest.start();
    guest.stop();
    expect(channel.listenerCount()).toBe(0);
    expect(channel.leave).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onEnd).not.toHaveBeenCalled();
  });
});

describe('guest: el anfitrión recarga la página', () => {
  it('tras 2 s sin noticias vuelve a pedir el snapshot', async () => {
    const { channel, guest } = setup();
    guest.start();
    channel.emit(EVENTS.SNAP, hostGame().snap());
    await vi.advanceTimersByTimeAsync(2000);
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(channel.sentOf(EVENTS.HELLO)).toHaveLength(1);
    const reloaded = hostGame();
    reloaded.advance(10);
    channel.emit(EVENTS.SNAP, reloaded.snap());
    expect(guest.getState().tick).toBe(10);
  });
});
