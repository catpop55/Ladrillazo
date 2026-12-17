// Todos los valores numéricos del reglamento en un solo sitio.
// Para equilibrar el juego basta con tocar este archivo.

export const COLS = 15;
export const ROWS = 21;

export const TICK_MS = 100;
export const COUNTDOWN_TICKS = 30; // 3 s antes del primer saque
export const GAME_TICKS = 1800; // 3 min de juego
export const END_TICK = COUNTDOWN_TICKS + GAME_TICKS;

export const START_LIFE = 100;
export const GOAL_DAMAGE = 20;
export const DIRECT_DAMAGE = 10;

// Fila de cada plataforma: A abajo, B arriba.
export const PADDLE_ROW = { A: ROWS - 1, B: 0 };
export const PADDLE_HALF = 1; // ancho 3 = centro + 1 a cada lado
export const SERVE_WAIT = 10; // 1 s con la bola parada antes de sacar

// Velocidad de la bola: se mueve 1 de cada BALL_MOVE_EVERY ticks (5 celdas/s),
// y en el último minuto se acelera a todos los ticks (10 celdas/s).
export const BALL_MOVE_EVERY = 2;
export const SPEEDUP_TICK = END_TICK - 600;

// Ladrillos: fila → golpes que aguanta. Las filas 8-9 se reflejan en 12-11.
export const BRICK_HP_BY_ROW = { 8: 1, 9: 2, 10: 3, 11: 2, 12: 1 };
export const BRICK_FILL = 0.75;

export const DROP_CHANCE = 0.5; // subido de 0,3 tras simular partidas (salían muy pocos poderes)
export const INVENTORY_MAX = 2;
export const SHOT_SPEED = 2; // celdas por tick

// Pesos para elegir qué poder sale de un ladrillo (suman 100).
export const POWER_WEIGHTS = [
  ['freeze', 15],
  ['slow', 20],
  ['invert', 15],
  ['shrink', 20],
  ['direct', 15],
  ['shield', 15],
];

// Duración de cada efecto en ticks.
export const EFFECT_TICKS = { freeze: 20, slow: 40, invert: 50, shrink: 50, shield: 100 };

export const PLAYERS = ['A', 'B'];
