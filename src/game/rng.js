// Generador de números aleatorios con semilla (mulberry32).
// Con la misma semilla siempre salen los mismos números, así que una partida
// es reproducible y los tests son deterministas. El estado del generador es
// un entero de 32 bits que se guarda dentro del estado del juego.

/** Avanza el generador: devuelve un número en [0, 1) y el nuevo estado. */
export function nextRandom(seedState) {
  const state = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state };
}

/** Crea un generador "con memoria" para usarlo cómodamente dentro de un tick. */
export function createRng(seedState) {
  let state = seedState | 0;
  return {
    next() {
      const r = nextRandom(state);
      state = r.state;
      return r.value;
    },
    getState() {
      return state;
    },
  };
}

/** Elige un elemento según su peso. entries = [[valor, peso], ...] */
export function pickWeighted(rng, entries) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng.next() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll < 0) return value;
  }
  // Solo se llega aquí por redondeo de coma flotante.
  return entries[entries.length - 1][0];
}
