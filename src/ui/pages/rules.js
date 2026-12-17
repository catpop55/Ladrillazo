// Página de reglas. Los números salen de constants.js, así que si se reequilibra
// el juego, las reglas se actualizan solas.

import * as C from '../../game/constants.js';
import { DEBUFF_INFO } from '../render/debuffInfo.js';

const secs = (ticks) => `${(ticks * C.TICK_MS) / 1000} s`;

const DEBUFF_TEXT = {
  freeze: `Su plataforma no se mueve durante ${secs(C.EFFECT_TICKS.freeze)}.`,
  slow: `Su plataforma solo se mueve 1 de cada 2 ticks durante ${secs(C.EFFECT_TICKS.slow)}.`,
  invert: `Izquierda y derecha cambiadas durante ${secs(C.EFFECT_TICKS.invert)}.`,
  shrink: `Su plataforma mide 1 celda durante ${secs(C.EFFECT_TICKS.shrink)}.`,
  fast: `Su bola se mueve en todos los ticks (${1000 / C.TICK_MS} celdas por segundo) durante ${secs(C.EFFECT_TICKS.fast)}.`,
  rebuild: `Le reaparecen ${C.REBUILD_BRICKS} ladrillos en su campo.`,
  damage: `Le quita ${C.DEBUFF_DAMAGE} de vida.`,
};

export function mountRules(root) {
  const debuffs = Object.entries(DEBUFF_INFO)
    .map(([kind, info]) => `<li><span class="pw-icon">${info.icon}</span><b>${info.label}.</b> ${DEBUFF_TEXT[kind]}</li>`)
    .join('');

  root.innerHTML = `
    <article class="card rules">
      <h1>Reglas</h1>
      <p>Carrera de rompeladrillos <b>1 contra 1</b> en tiempo real. Cada uno juega en <b>su propio campo</b>,
      con su bola y sus ladrillos, y los dos a la vez. Romper ladrillos le envía <b>debuffs</b> al rival.</p>

      <h2>Tu campo</h2>
      <ul>
        <li>Cada campo mide ${C.COLS} × ${C.ROWS} celdas. El tuyo está a la izquierda y el del rival a la derecha.</li>
        <li>Los dos campos tienen <b>los mismos ladrillos en cada fila</b>, pero colocados en sitios distintos. Cada ladrillo aguanta 1 o 2 golpes (el número que tiene).</li>
        <li>Plataforma de ${C.PADDLE_HALF * 2 + 1} celdas. Te mueves con <kbd>←</kbd> <kbd>→</kbd> (o <kbd>A</kbd> <kbd>D</kbd>).</li>
      </ul>

      <h2>La bola</h2>
      <ul>
        <li>Se mueve en diagonal, ${((C.BALL_SKIP_EVERY - 1) / C.BALL_SKIP_EVERY) * (1000 / C.TICK_MS)} celdas por segundo, y rebota en las paredes, el techo y los ladrillos.
        En el <b>último minuto acelera</b> a ${1000 / C.TICK_MS} celdas por segundo.</li>
        <li>En tu plataforma: si la tocas con el lado izquierdo sale hacia la izquierda, con el derecho hacia la derecha,
        y con el centro mantiene la dirección.</li>
        <li>Si se te cae, <b>pierdes ${C.BALL_LOST_DAMAGE} de vida</b> y vuelves a sacar: sale sola en ${secs(C.SERVE_WAIT)},
        o antes si pulsas <kbd>Espacio</kbd>.</li>
      </ul>

      <h2>Debuffs</h2>
      <ul>
        <li>Cada <b>${C.DEBUFF_EVERY} ladrillos</b> que rompes, cae un debuff en el campo rival, desde la misma posición del ladrillo.</li>
        <li>Si le toca la plataforma, le afecta. <b>Se puede esquivar</b>. Si el mismo efecto le vuelve a alcanzar, su duración se reinicia.</li>
      </ul>
      <ul class="powers">${debuffs}</ul>

      <h2>Cómo se gana</h2>
      <ul>
        <li><b>Rompe todos tus ladrillos</b> antes que el rival.</li>
        <li>O deja al rival sin vida: empezáis con ${C.START_LIFE} (<b>KO</b>).</li>
        <li>Si se acaban los ${secs(C.GAME_TICKS)}, gana quien tenga menos ladrillos; si empatan, quien tenga más vida.</li>
        <li>Si un jugador se desconecta más de 10 s, gana el otro.</li>
        <li>Ranking: victoria +3, empate +1, derrota 0.</li>
      </ul>
      <a class="btn btn-primary" href="/local" data-link>Probar en local</a>
    </article>`;
}

export function mountNotFound(root) {
  root.innerHTML = `
    <section class="card">
      <h1>404</h1>
      <p>Esta página no existe.</p>
      <a class="btn" href="/" data-link>Volver al inicio</a>
    </section>`;
}

/** Se muestra en las páginas que necesitan Supabase si falta el .env. */
export function mountNeedsConfig(message) {
  return (root) => {
    root.innerHTML = `
      <section class="card">
        <h1>Falta configurar Supabase</h1>
        <p class="form-error">${message}</p>
        <ol>
          <li>Copia <code>.env.example</code> a <code>.env</code> y pon la URL y la clave pública.</li>
          <li>Reinicia <code>npm run dev</code>.</li>
        </ol>
        <p class="muted">Mientras tanto puedes jugar en <a href="/local" data-link>modo local</a>.</p>
      </section>`;
  };
}
