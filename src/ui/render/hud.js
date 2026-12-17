// HUD en HTML de cada jugador: vida, ladrillos que le quedan, progreso hacia el
// siguiente debuff y efectos activos. Más el reloj.

import { START_LIFE, END_TICK, COUNTDOWN_TICKS, TICK_MS, DEBUFF_EVERY } from '../../game/constants.js';
import { isActive } from '../../game/paddle.js';
import { countBricks } from '../../game/board.js';
import { DEBUFF_INFO, PLAYER_COLORS } from './debuffInfo.js';

export function playerHudHTML(player, name) {
  return `
    <div class="hud" data-player="${player}" style="--pc:${PLAYER_COLORS[player]}">
      <span class="hud-name">${name}</span>
      <div class="life"><div class="life-fill"></div><span class="life-text"></span></div>
      <div class="hud-stats">
        <span class="bricks-left" title="Ladrillos que le quedan"></span>
        <span class="charge" title="Ladrillos para enviar el siguiente debuff"></span>
      </div>
      <div class="fx"></div>
    </div>`;
}

export function updatePlayerHud(root, state, player) {
  const hud = root.querySelector(`.hud[data-player="${player}"]`);
  const life = state.lives[player];
  hud.querySelector('.life-fill').style.width = `${(life / START_LIFE) * 100}%`;
  hud.querySelector('.life-text').textContent = life;

  hud.querySelector('.bricks-left').textContent = `🧱 ${countBricks(state.bricks, player)}`;
  const charge = state.broken[player] % DEBUFF_EVERY;
  const pips = Array.from({ length: DEBUFF_EVERY }, (_, i) => `<i class="${i < charge ? 'on' : ''}"></i>`);
  hud.querySelector('.charge').innerHTML = `<span>debuff</span>${pips.join('')}`;

  const effects = Object.entries(state.fx[player])
    .filter(([, end]) => isActive(end, state.tick))
    .map(([kind, end]) => {
      const secs = (((end - state.tick) * TICK_MS) / 1000).toFixed(1);
      return `<span class="effect" style="--ec:${DEBUFF_INFO[kind].color}">${DEBUFF_INFO[kind].icon} ${secs}s</span>`;
    });
  hud.querySelector('.fx').innerHTML = effects.join('');
}

export function formatClock(state) {
  const ticksLeft = Math.max(0, END_TICK - Math.max(state.tick, COUNTDOWN_TICKS));
  const totalSecs = Math.ceil((ticksLeft * TICK_MS) / 1000);
  const m = Math.floor(totalSecs / 60);
  const s = String(totalSecs % 60).padStart(2, '0');
  return `${m}:${s}`;
}
