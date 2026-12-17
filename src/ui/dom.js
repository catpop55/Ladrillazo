// Utilidades pequeñas para la interfaz.

/** Escapa texto antes de meterlo en innerHTML (evita XSS con nombres de usuario, etc.). */
export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Ejecuta fn ahora y después cada `ms` milisegundos (polling).
 * Si la pestaña está oculta no hace peticiones. Devuelve la función para pararlo.
 */
export function poll(fn, ms) {
  let stopped = false;
  const run = () => {
    if (!stopped && !document.hidden) fn();
  };
  run();
  const id = setInterval(run, ms);
  return () => {
    stopped = true;
    clearInterval(id);
  };
}

/** Hace que un formulario muestre "cargando" y bloquee el botón mientras dura `task`. */
export async function withBusy(button, task) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = '...';
  try {
    return await task();
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

/** Tiempo relativo corto: "hace 12 s", "hace 3 min". */
export function timeAgo(iso, now = Date.now()) {
  const secs = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (secs < 60) return `hace ${secs} s`;
  return `hace ${Math.floor(secs / 60)} min`;
}
