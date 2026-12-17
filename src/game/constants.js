// Todos los valores numéricos del reglamento en un solo sitio.
// Para equilibrar el juego basta con tocar este archivo.

// Cada jugador tiene su propio campo de COLS × ROWS celdas.
export const COLS = 13;
export const ROWS = 20;
export const FIELD_CELLS = COLS * ROWS;
// La matriz guarda los dos campos seguidos: primero el de A y después el de B.
export const BOARD_CELLS = FIELD_CELLS * 2;

export const TICK_MS = 100;
export const COUNTDOWN_TICKS = 30; // 3 s antes del primer saque
export const GAME_TICKS = 1800; // 3 min de juego
export const END_TICK = COUNTDOWN_TICKS + GAME_TICKS;

export const START_LIFE = 100;
export const BALL_LOST_DAMAGE = 10; // se te cae la bola (10 bolas = KO)
export const DEBUFF_DAMAGE = 10; // debuff de daño

// La plataforma está en la última fila de cada campo.
export const PADDLE_ROW = ROWS - 1;
export const PADDLE_HALF = 1; // ancho 3 = centro + 1 a cada lado
export const SERVE_WAIT = 10; // 1 s con la bola parada antes de sacar (Espacio saca antes)

// Velocidad de la bola: se mueve 1 de cada BALL_MOVE_EVERY ticks (5 celdas/s),
// y en el último minuto se acelera a todos los ticks (10 celdas/s).
export const BALL_MOVE_EVERY = 2;
export const SPEEDUP_TICK = END_TICK - 600;

// Ladrillos: fila → golpes que aguanta. Los más duros, arriba.
// Valores elegidos simulando 150 partidas entre bots: ~58% se ganan limpiando el campo y ~41% por KO.
export const BRICK_HP_BY_ROW = { 2: 2, 3: 1, 4: 1, 5: 1 };
export const BRICK_FILL = 0.5; // probabilidad de ladrillo en cada celda (~26 por campo)

// Debuffs: cada DEBUFF_EVERY ladrillos rotos cae uno en el campo rival.
export const DEBUFF_EVERY = 5;
export const DROP_SPEED = 1; // celdas por tick
export const REBUILD_BRICKS = 3; // ladrillos que reaparecen con "reconstruir"

// Pesos para elegir qué debuff sale (suman 100).
export const DEBUFF_WEIGHTS = [
  ['freeze', 12],
  ['slow', 15],
  ['invert', 15],
  ['shrink', 15],
  ['fast', 15],
  ['rebuild', 13],
  ['damage', 15],
];

// Duración de cada efecto en ticks.
export const EFFECT_TICKS = { freeze: 15, slow: 40, invert: 50, shrink: 50, fast: 40 };

export const PLAYERS = ['A', 'B'];
