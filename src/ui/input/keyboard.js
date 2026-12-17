// Lectura de teclado para uno o varios jugadores.
// bindings = { A: { left: ['ArrowLeft'], right: ['ArrowRight'], fire: ['ArrowUp'] }, ... }
// La dirección es el estado de las teclas (se mantiene mientras están pulsadas).
// El disparo es un "evento": cada pulsación se consume una sola vez en el siguiente tick.

export function createKeyboard(bindings, target = window) {
  const pressed = new Set();
  const pendingFire = {};
  const allCodes = new Set(Object.values(bindings).flatMap((b) => [...b.left, ...b.right, ...b.fire]));

  function onDown(e) {
    if (!allCodes.has(e.code)) return;
    e.preventDefault(); // evita que las flechas o el espacio hagan scroll
    pressed.add(e.code);
    if (e.repeat) return;
    for (const [player, b] of Object.entries(bindings)) {
      if (b.fire.includes(e.code)) pendingFire[player] = true;
    }
  }

  function onUp(e) {
    pressed.delete(e.code);
  }

  function onBlur() {
    pressed.clear();
  }

  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  window.addEventListener('blur', onBlur);

  const isDown = (codes) => codes.some((c) => pressed.has(c));

  return {
    /** Devuelve { dir, fire } de un jugador y consume su disparo pendiente. */
    read(player) {
      const b = bindings[player];
      const dir = (isDown(b.right) ? 1 : 0) - (isDown(b.left) ? 1 : 0);
      const fire = Boolean(pendingFire[player]);
      pendingFire[player] = false;
      return { dir, fire };
    },
    destroy() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
