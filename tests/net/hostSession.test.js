import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHostSession, fullBoard } from '../../src/net/hostSession.js';
import { EVENTS } from '../../src/net/protocol.js';
import { createGame } from '../../src/game/state.js';
import { COUNTDOWN_TICKS, BOARD_CELLS } from '../../src/game/constants.js';
import { fakeChannel, fakeDb, timers } from './fakeChannel.js';

function setup(overrides = {}) {
  const channel = fakeChannel();
  const db = fakeDb();
  const onState = vi.fn();
  const onEnd = vi.fn();
  const localInput = { dir: 0, fire: false };
  const host = createHostSession({
    channel,
    gameId: 'g1',
    seed: 42,
    db,
    timers: timers(),
    now: () => Date.now(),
    getLocalInput: () => ({ ...localInput }),
    onState,
    onEnd,
    ...overrides,
  });
  return { channel, db, onState, onEnd, host, localInput };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('host: inicio y espera del invitado', () => {
  it('se une al canal, pinta el estado inicial y no simula hasta que llega el invitado', async () => {
    const { channel, host, onState } = setup();
    host.start();
    expect(channel.join).toHaveBeenCalled();
    expect(onState).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(host.getState().tick).toBe(0);
    expect(host.isWaitingGuest()).toBe(true);
  });

  it('hello → snapshot + checkpoint completo del tablero (solo la primera vez)', () => {
    const { channel, db, host } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    expect(channel.sentOf(EVENTS.SNAP)[0].state.bricks).toHaveLength(BOARD_CELLS);
    expect(db.saveBoard).toHaveBeenCalledWith('g1', fullBoard(createGame(42)), 0);
    channel.emit(EVENTS.HELLO, {}); // reconexión del invitado
    expect(channel.sentOf(EVENTS.SNAP)).toHaveLength(2);
    expect(db.saveBoard).toHaveBeenCalledTimes(1);
    expect(host.isWaitingGuest()).toBe(false);
  });

  it('fullBoard convierte todo el tablero en pares [índice, valor]', () => {
    const board = fullBoard(createGame(1));
    expect(board).toHaveLength(BOARD_CELLS);
    expect(board[5]).toEqual([5, 0]);
  });
});

describe('host: simulación y envío de diffs', () => {
  it('10 ticks/s y un diff cada 2 ticks con f (tick de origen) y t', async () => {
    const { channel, host } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    await vi.advanceTimersByTimeAsync(400);
    expect(host.getState().tick).toBe(4);
    const diffs = channel.sentOf(EVENTS.DIFF);
    expect(diffs.map((d) => [d.f, d.t])).toEqual([[0, 2], [2, 4]]);
  });

  it('aplica el input local (A) y los inputs del invitado (B)', async () => {
    const { channel, host, localInput } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    localInput.dir = -1;
    channel.emit(EVENTS.INPUT, { d: 1 });
    await vi.advanceTimersByTimeAsync(100);
    expect(host.getState().paddles).toEqual({ A: 5, B: 7 });
    channel.emit(EVENTS.INPUT, { d: 0 });
    channel.emit(EVENTS.INPUT, { d: 7 }); // inválido: se ignora
    await vi.advanceTimersByTimeAsync(100);
    expect(host.getState().paddles.B).toBe(7);
  });

  it('el saque (Espacio) del invitado se usa una sola vez', async () => {
    const { channel, host } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    host.getState().tick = 50;
    host.getState().balls.B.waitUntil = 60;
    channel.emit(EVENTS.INPUT, { f: 1 });
    await vi.advanceTimersByTimeAsync(100);
    expect(host.getState().balls.B.waitUntil).toBe(51); // saca ya
    host.getState().balls.B.waitUntil = 100;
    await vi.advanceTimersByTimeAsync(200);
    expect(host.getState().balls.B.waitUntil).toBe(100); // el saque ya se gastó
  });

  it('checkpoint del tablero cada 50 ticks si ha habido cambios', async () => {
    const { channel, db, host } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    db.saveBoard.mockClear();
    // Con las dos bolas paradas no puede haber cambios
    host.getState().balls.A.waitUntil = 1e9;
    host.getState().balls.B.waitUntil = 1e9;
    await vi.advanceTimersByTimeAsync(5000);
    expect(db.saveBoard).not.toHaveBeenCalled();
    // Bola de A pegada a un ladrillo (campo A, x=8, y=10 → índice 10*13+8 = 138) para que haya un cambio
    const s = host.getState();
    s.bricks[138] = 3;
    s.balls.A = { x: 7, y: 10, dx: 1, dy: 1, waitUntil: 0 };
    await vi.advanceTimersByTimeAsync(5000);
    const [gameId, changes, tick] = db.saveBoard.mock.calls[0];
    expect([gameId, changes[0], tick]).toEqual(['g1', [138, 2], 100]);
  });

  it('los errores de la BD no paran la partida', async () => {
    const db = fakeDb();
    db.saveBoard.mockRejectedValue(new Error('offline'));
    const { channel, host } = setup({ db });
    host.start();
    channel.emit(EVENTS.HELLO, {});
    await vi.advanceTimersByTimeAsync(500);
    expect(host.getState().tick).toBe(5);
  });
});

describe('host: fin de partida', () => {
  it('KO: último diff, evento end, resultado en la BD y onEnd', async () => {
    const { channel, db, host, onEnd } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    await vi.advanceTimersByTimeAsync(100);
    host.getState().lives.B = 0;
    await vi.advanceTimersByTimeAsync(100);
    const end = channel.sentOf(EVENTS.END)[0];
    expect(end).toMatchObject({ winner: 'A', reason: 'ko' });
    expect(channel.sentOf(EVENTS.DIFF).at(-1).s.status).toBe('finished');
    expect(db.finishGame).toHaveBeenCalledWith('g1', end);
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ status: 'finished' }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(host.getState().tick).toBe(2); // el bucle se ha parado
  });

  it('el invitado deja de dar señales 10 s → gana A por abandono', async () => {
    const { channel, host, onEnd } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    await vi.advanceTimersByTimeAsync(5000);
    channel.emit(EVENTS.PING, {});
    await vi.advanceTimersByTimeAsync(9900);
    expect(onEnd).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(onEnd.mock.calls[0][0]).toMatchObject({ winner: 'A', reason: 'abandon' });
  });

  it('el invitado no llega a conectarse en 20 s → gana A', async () => {
    const { host, onEnd } = setup();
    host.start();
    await vi.advanceTimersByTimeAsync(20_100);
    expect(onEnd.mock.calls[0][0]).toMatchObject({ winner: 'A', reason: 'abandon', tick: 0 });
  });

  it('hello después de terminar: reenvía el resultado', async () => {
    const { channel, host } = setup();
    host.start();
    await vi.advanceTimersByTimeAsync(20_100);
    channel.emit(EVENTS.HELLO, {});
    expect(channel.sentOf(EVENTS.END)).toHaveLength(2);
    expect(channel.sentOf(EVENTS.SNAP)).toHaveLength(0);
    expect(host.isWaitingGuest()).toBe(false);
  });
});

describe('host: reconexión y parada', () => {
  it('al reconectar el anfitrión reenvía el snapshot (solo si la partida está en marcha)', async () => {
    const { channel, host } = setup();
    host.start();
    channel.status('joined'); // primera unión: aún no hay invitado
    expect(channel.sentOf(EVENTS.SNAP)).toHaveLength(0);
    channel.emit(EVENTS.HELLO, {});
    channel.status('reconnecting');
    channel.status('joined');
    expect(channel.sentOf(EVENTS.SNAP)).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20_100); // termina por abandono
    channel.status('joined');
    expect(channel.sentOf(EVENTS.SNAP)).toHaveLength(2);
  });

  it('stop para el bucle, quita los listeners y sale del canal', async () => {
    const { channel, host } = setup();
    host.start();
    channel.emit(EVENTS.HELLO, {});
    host.stop();
    expect(channel.listenerCount()).toBe(0);
    expect(channel.leave).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(host.getState().tick).toBe(0);
  });

  it('la cuenta atrás está incluida en el estado inicial', () => {
    const { host } = setup();
    expect(host.getState().balls.A.waitUntil).toBe(COUNTDOWN_TICKS);
  });
});

describe('host: recarga de la página', () => {
  it('con initialState continúa la partida desde ese punto', async () => {
    const saved = { ...createGame(42), tick: 500 };
    const { channel, host } = setup({ initialState: saved });
    host.start();
    channel.emit(EVENTS.HELLO, {});
    expect(channel.sentOf(EVENTS.SNAP)[0].state.tick).toBe(500);
    await vi.advanceTimersByTimeAsync(200);
    expect(host.getState().tick).toBe(502);
  });
});
