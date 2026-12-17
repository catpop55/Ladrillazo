// Diffs: lo único que viaja por la red en cada tick.
//   diff = { t: tick, b: [[índice, valor], ...], s: { campos del estado que han cambiado } }
// La matriz se manda celda a celda (b) y el resto del estado por campos (s).
// Snapshot: el estado completo, para el inicio y las reconexiones.

// Campos del estado (aparte de bricks y tick) que pueden aparecer en `s`.
export const STATE_KEYS = [
  'rngState',
  'ball',
  'paddles',
  'lives',
  'broken',
  'inv',
  'fx',
  'drops',
  'shots',
  'status',
  'winner',
  'reason',
];

/** Compara el estado anterior y el nuevo y devuelve solo los campos que han cambiado. */
export function changedFields(prev, next) {
  const s = {};
  for (const key of STATE_KEYS) {
    if (JSON.stringify(prev[key]) !== JSON.stringify(next[key])) {
      s[key] = structuredClone(next[key]);
    }
  }
  return s;
}

/** Aplica un diff sobre un estado y devuelve un estado nuevo (no modifica el original). */
export function applyDiff(state, diff) {
  const next = structuredClone(state);
  next.tick = diff.t;
  for (const [i, value] of diff.b) next.bricks[i] = value;
  for (const [key, value] of Object.entries(diff.s)) next[key] = structuredClone(value);
  return next;
}

/**
 * Junta dos diffs consecutivos en uno (para enviar a 5 Hz con 2 ticks por mensaje).
 * Los cambios de celdas se conservan en orden, así que el último valor es el que queda.
 */
export function mergeDiffs(first, second) {
  return {
    t: second.t,
    b: [...first.b, ...second.b],
    s: { ...first.s, ...second.s },
  };
}

/** ¿El diff no cambia nada aparte del tick? */
export function isEmptyDiff(diff) {
  return diff.b.length === 0 && Object.keys(diff.s).length === 0;
}

/** Estado completo serializable en JSON (el Uint8Array pasa a array normal). */
export function toSnapshot(state) {
  return { ...structuredClone(state), bricks: Array.from(state.bricks) };
}

export function fromSnapshot(snapshot) {
  return { ...structuredClone(snapshot), bricks: Uint8Array.from(snapshot.bricks) };
}
