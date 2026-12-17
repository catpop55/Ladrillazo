// Bots para pruebas: siguen la bola (con fallos) usando el estado que ve cada jugador.
// El invitado ve el tablero girado, así que su dirección de teclado va invertida.
import { createRng } from '../../src/game/rng.js';

export function makeBots(seed) {
  const rng = createRng(seed);
  const sessions = {};
  const bot = (player) => () => {
    const state = sessions[player]?.getState();
    if (!state || rng.next() < 0.2) return { dir: 0, fire: false };
    const boardDir = Math.sign(state.ball.x - state.paddles[player]);
    return { dir: player === 'A' ? boardDir : -boardDir, fire: rng.next() < 0.03 };
  };
  return { sessions, bot };
}
