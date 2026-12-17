// Página de reglas. Los números salen de constants.js, así que si se reequilibra
// el juego, las reglas se actualizan solas.

import * as C from '../../game/constants.js';
import { POWER_INFO } from '../render/powerInfo.js';

const secs = (ticks) => `${(ticks * C.TICK_MS) / 1000} s`;
const pct = (n) => `${Math.round(n * 100)}%`;

const EFFECT_TEXT = {
  freeze: `La plataforma rival no se mueve durante ${secs(C.EFFECT_TICKS.freeze)}.`,
  slow: `El rival solo se mueve 1 de cada 2 ticks durante ${secs(C.EFFECT_TICKS.slow)}.`,
  invert: `Izquierda y derecha cambiadas durante ${secs(C.EFFECT_TICKS.invert)}.`,
  shrink: `La plataforma rival mide 1 celda durante ${secs(C.EFFECT_TICKS.shrink)}.`,
  direct: `Quita ${C.DIRECT_DAMAGE} de vida si impacta.`,
  shield: `Se usa sobre ti: bloquea el siguiente proyectil (máx. ${secs(C.EFFECT_TICKS.shield)}).`,
};

export function mountRules(root) {
  const powers = Object.entries(POWER_INFO)
    .map(([kind, info]) => `<li><span class="pw-icon">${info.icon}</span><b>${info.label}.</b> ${EFFECT_TEXT[kind]}</li>`)
    .join('');

  root.innerHTML = `
    <article class="card rules">
      <h1>Reglas</h1>
      <p>Rompeladrillos <b>1 contra 1</b> en tiempo real, sin turnos. Cada uno defiende su lado con una plataforma;
      en el centro hay un muro de ladrillos numerados. El que sea más rápido, gana.</p>

      <h2>Tablero</h2>
      <ul>
        <li>Cuadrícula de ${C.COLS} × ${C.ROWS} celdas. Tú siempre ves tu plataforma abajo.</li>
        <li>Plataforma de ${C.PADDLE_HALF * 2 + 1} celdas. Te mueves con <kbd>←</kbd> <kbd>→</kbd> (o <kbd>A</kbd> <kbd>D</kbd>) y disparas con <kbd>Espacio</kbd>.</li>
        <li>Los ladrillos aguantan 1, 2 o 3 golpes (el número que tienen). El muro es simétrico: nadie tiene ventaja.</li>
      </ul>

      <h2>La bola</h2>
      <ul>
        <li>Se mueve en diagonal, una celda cada ${secs(C.BALL_MOVE_EVERY)}. En el <b>último minuto acelera</b> al doble.</li>
        <li>Rebota en paredes y ladrillos. En tu plataforma: si la tocas con el lado izquierdo sale hacia la izquierda,
        con el derecho hacia la derecha, y con el centro mantiene la dirección.</li>
        <li>Si la bola pasa tu plataforma, <b>pierdes ${C.GOAL_DAMAGE} de vida</b> y sacas tú tras ${secs(C.SERVE_WAIT)}.</li>
      </ul>

      <h2>Poderes</h2>
      <ul>
        <li>Al romper un ladrillo, hay un ${pct(C.DROP_CHANCE)} de que suelte un poder, que cae hacia el último que tocó la bola.</li>
        <li>Recógelo con tu plataforma (máximo ${C.INVENTORY_MAX}). Se usan en orden de llegada.</li>
        <li>Al disparar sale un proyectil que atraviesa los ladrillos y avanza ${C.SHOT_SPEED} celdas por tick:
        <b>se puede esquivar</b>. Si el mismo efecto te vuelve a alcanzar, su duración se reinicia.</li>
      </ul>
      <ul class="powers">${powers}</ul>

      <h2>Cómo se gana</h2>
      <ul>
        <li>Empiezas con ${C.START_LIFE} de vida. Si llegas a 0, pierdes (<b>KO</b>).</li>
        <li>Si se acaban los ${secs(C.GAME_TICKS)}, gana quien tenga más vida; si empatan, quien haya roto más ladrillos.</li>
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
