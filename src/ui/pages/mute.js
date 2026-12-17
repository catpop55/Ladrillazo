// Botón y tecla M para silenciar el sonido (se recuerda en localStorage).

export function muteButtonHTML() {
  return '<button class="btn btn-small mute" data-action="mute" title="Silenciar (M)"></button>';
}

export function bindMute(root, sound) {
  const button = root.querySelector('[data-action="mute"]');
  const paint = () => {
    button.textContent = sound.isMuted() ? '🔇' : '🔊';
  };
  const toggle = () => {
    sound.toggle();
    paint();
    button.blur(); // que Espacio no vuelva a pulsar el botón
  };
  const onKey = (e) => {
    if (e.code === 'KeyM') toggle();
  };
  button.addEventListener('click', toggle);
  window.addEventListener('keydown', onKey);
  paint();
  return () => window.removeEventListener('keydown', onKey);
}
