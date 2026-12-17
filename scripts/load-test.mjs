// Prueba de carga contra TU proyecto de Supabase (Realtime real).
// Lanza N partidas de bots (anfitrión + invitado) durante S segundos y mide:
//   - mensajes por segundo (enviados + recibidos por los clientes)
//   - si cada invitado sigue sincronizado con su anfitrión
//   - errores del servidor (p. ej. "Too many messages per second") y desconexiones
// No escribe nada en la base de datos (usa una BD falsa) ni necesita usuarios.
//
// Uso:  npm run load-test -- --games=3 --seconds=30
// ⚠️ Con el plan Free (100 mensajes/s) más de ~5 partidas superará el límite:
//    es justo lo que se quiere comprobar, pero hazlo cuando nadie más esté jugando.

import { createRealtime } from '../src/api/realtime.js';
import { getConfig } from '../src/api/config.js';
import { createHostSession } from '../src/net/hostSession.js';
import { createGuestSession } from '../src/net/guestSession.js';
import { createRng } from '../src/game/rng.js';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, Number(v)]),
);
const GAMES = args.games || 3;
const SECONDS = args.seconds || 30;

let config;
try {
  config = getConfig(process.env);
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exit(1);
}
const { url, anonKey } = config;
const timers = { setTimeout, clearTimeout, setInterval, clearInterval };
const stats = { sent: 0, received: 0, errors: [], disconnects: 0 };

// WebSocket que cuenta los mensajes de broadcast (lo que Supabase cobra).
class CountingWebSocket extends WebSocket {
  constructor(u) {
    super(u);
    this.addEventListener('message', (e) => {
      if (String(e.data).includes('"broadcast"')) stats.received++;
    });
    this.addEventListener('close', () => stats.disconnects++);
  }
  send(data) {
    if (data.includes('"broadcast"')) stats.sent++;
    super.send(data);
  }
}

const fakeDb = { saveBoard: async () => null, finishGame: async () => null };
const runId = Date.now().toString(36);

function bots(seed) {
  const rng = createRng(seed);
  const sessions = {};
  const bot = (player) => () => {
    const state = sessions[player]?.getState();
    if (!state || rng.next() < 0.2) return { dir: 0, fire: false };
    // Cada bot sigue SU bola, en su campo.
    return { dir: Math.sign(state.balls[player].x - state.paddles[player]), fire: rng.next() < 0.03 };
  };
  return { sessions, bot };
}

function newChannel(name) {
  const rt = createRealtime({ url, apiKey: anonKey, WebSocket: CountingWebSocket, timers, getToken: async () => null });
  const channel = rt.channel(name);
  channel.onStatus((status, detail) => {
    if (status === 'errored') stats.errors.push(`${name}: ${detail}`);
  });
  return channel;
}

console.log(`Lanzando ${GAMES} partidas (${GAMES * 2} conexiones) durante ${SECONDS} s contra ${url} ...`);
const games = [];
for (let i = 0; i < GAMES; i++) {
  const { sessions, bot } = bots(i + 1);
  const name = `game-loadtest-${runId}-${i}`;
  const common = { gameId: name, db: fakeDb, timers, now: Date.now, onState: () => {}, onEnd: () => {} };
  sessions.A = createHostSession({ ...common, channel: newChannel(name), seed: 1000 + i, getLocalInput: bot('A') });
  sessions.B = createGuestSession({ ...common, channel: newChannel(name), getLocalInput: bot('B') });
  sessions.A.start();
  sessions.B.start();
  games.push(sessions);
}

await new Promise((r) => setTimeout(r, 5000)); // calentamiento: conexiones y cuenta atrás
const start = { ...stats };
await new Promise((r) => setTimeout(r, SECONDS * 1000));
const perSecond = (stats.sent - start.sent + stats.received - start.received) / SECONDS;

console.log('\n=== Resultado ===');
games.forEach((g, i) => {
  const host = g.A.getState();
  const guest = g.B.getState();
  const lag = guest ? host.tick - guest.tick : '∞';
  const ok = guest && guest.seed === 1000 + i && lag <= 4;
  console.log(`Partida ${i + 1}: anfitrión tick ${host.tick}, invitado ${guest ? `tick ${guest.tick}` : 'SIN DATOS'} → ${ok ? '✓ sincronizada' : '✗ PROBLEMA'}`);
});
console.log(`\nMensajes Realtime: ${perSecond.toFixed(1)}/s en total (${(perSecond / GAMES).toFixed(1)} por partida)`);
console.log(`Desconexiones: ${stats.disconnects}`);
console.log(stats.errors.length ? `Errores del servidor:\n  ${[...new Set(stats.errors)].join('\n  ')}` : 'Sin errores del servidor');

for (const g of games) {
  g.A.stop();
  g.B.stop();
}
setTimeout(() => process.exit(0), 500);
