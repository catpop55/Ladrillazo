// Bots para pruebas: siguen SU bola (con fallos) usando el estado que ve cada jugador.
import { createRng } from '../../src/game/rng.js';

export function makeBots(seed) {
  const rng = createRng(seed);
  const sessions = {};
  const bot = (player) => () => {
    const state = sessions[player]?.getState();
    if (!state || rng.next() < 0.2) return { dir: 0, fire: false };
    return { dir: Math.sign(state.balls[player].x - state.paddles[player]), fire: rng.next() < 0.03 };
  };
  return { sessions, bot };
}
