// HUD en HTML: vida, inventario y efectos activos de un jugador, más el reloj.

import { START_LIFE, END_TICK, COUNTDOWN_TICKS, TICK_MS } from '../../game/constants.js';
import { isActive } from '../../game/paddle.js';
import { POWER_INFO, PLAYER_COLORS } from './powerInfo.js';

export function playerHudHTML(player, name) {
  return `
    <div class="hud" data-player="${player}" style="--pc:${PLAYER_COLORS[player]}">
      <span class="hud-name">${name}</span>
      <div class="life"><div class="life-fill"></div><span class="life-text"></span></div>
      <div class="inv"></div>
      <div class="fx"></div>
    </div>`;
}

export function updatePlayerHud(root, state, player) {
  const hud = root.querySelector(`.hud[data-player="${player}"]`);
  const life = state.lives[player];
  hud.querySelector('.life-fill').style.width = `${(life / START_LIFE) * 100}%`;
  hud.querySelector('.life-text').textContent = life;

  const slots = [0, 1].map((i) => {
    const kind = state.inv[player][i];
    const next = i === 0 && kind ? ' next' : '';
    return kind
      ? `<span class="slot${next}" title="${POWER_INFO[kind].label}">${POWER_INFO[kind].icon}</span>`
      : '<span class="slot empty"></span>';
  });
  hud.querySelector('.inv').innerHTML = slots.join('');

  const effects = Object.entries(state.fx[player])
    .filter(([, end]) => isActive(end, state.tick))
    .map(([kind, end]) => {
      const secs = (((end - state.tick) * TICK_MS) / 1000).toFixed(1);
      return `<span class="effect" style="--ec:${POWER_INFO[kind].color}">${POWER_INFO[kind].icon} ${secs}s</span>`;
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
