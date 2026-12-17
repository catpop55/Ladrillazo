import { vi } from 'vitest';

/** Canal falso con la misma interfaz que realtime.channel(). */
export function fakeChannel() {
  const handlers = new Map();
  const statusFns = new Set();
  const ch = {
    sent: [],
    canSend: true,
    join: vi.fn(),
    leave: vi.fn(),
    send(event, payload) {
      if (!ch.canSend) return false;
      ch.sent.push([event, structuredClone(payload)]);
      ch.onSend?.(event, structuredClone(payload));
      return true;
    },
    on(event, fn) {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event).add(fn);
      return () => handlers.get(event).delete(fn);
    },
    onStatus(fn) {
      statusFns.add(fn);
      return () => statusFns.delete(fn);
    },
    // ---- control desde el test ----
    emit(event, payload) {
      for (const fn of handlers.get(event) ?? []) fn(payload);
    },
    status(value) {
      for (const fn of statusFns) fn(value);
    },
    sentOf(event) {
      return ch.sent.filter(([e]) => e === event).map(([, p]) => p);
    },
    listenerCount() {
      let n = statusFns.size;
      for (const set of handlers.values()) n += set.size;
      return n;
    },
  };
  return ch;
}

export function fakeDb() {
  return {
    saveBoard: vi.fn().mockResolvedValue(null),
    finishGame: vi.fn().mockResolvedValue(null),
  };
}

export const timers = () => ({ setTimeout, clearTimeout, setInterval, clearInterval });
