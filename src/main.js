// Punto de entrada: crea la capa de comunicación con las dependencias reales
// del navegador, define las rutas y arranca el router.

import './styles/main.css';
import { createApi } from './api/index.js';
import { createRouter } from './ui/router.js';
import { renderNav } from './ui/nav.js';
import { mountLogin, mountRegister } from './ui/pages/auth.js';
import { mountHome } from './ui/pages/home.js';
import { mountGameRoom } from './ui/pages/gameRoom.js';
import { mountLocalGame } from './ui/pages/localGame.js';
import { mountRules, mountNotFound, mountNeedsConfig } from './ui/pages/rules.js';

let api = null;
let configError = null;
try {
  api = createApi({
    env: import.meta.env,
    fetch: window.fetch.bind(window),
    storage: window.localStorage,
    now: Date.now,
    timers: {
      setTimeout: window.setTimeout.bind(window),
      clearTimeout: window.clearTimeout.bind(window),
      setInterval: window.setInterval.bind(window),
      clearInterval: window.clearInterval.bind(window),
    },
    WebSocket: window.WebSocket,
  });
} catch (error) {
  // Sin .env la web sigue funcionando: el modo local y las reglas no necesitan Supabase.
  configError = error.message;
}

// Las páginas que usan Supabase muestran un aviso si no está configurado.
const withApi = (page) => (api ? page : mountNeedsConfig(configError));
const online = Boolean(api);

const routes = [
  { path: '/', page: withApi(mountHome), private: online, title: 'Inicio' },
  { path: '/login', page: withApi(mountLogin), guestOnly: true, title: 'Entrar' },
  { path: '/registro', page: withApi(mountRegister), guestOnly: true, title: 'Registro' },
  { path: '/juego/:id', page: withApi(mountGameRoom), private: online, title: 'Partida' },
  { path: '/local', page: mountLocalGame, title: 'Modo local' },
  { path: '/reglas', page: mountRules, title: 'Reglas' },
];

const navEl = document.getElementById('nav');
const router = createRouter({
  routes,
  root: document.getElementById('view'),
  isLoggedIn: () => api?.session.isLoggedIn() ?? false,
  notFound: mountNotFound,
  context: { api },
});

const drawNav = () =>
  renderNav(navEl, { session: api?.session.getSession(), currentPath: window.location.pathname });

router.onRoute(drawNav);

navEl.addEventListener('click', async (event) => {
  if (!event.target.closest('[data-action="logout"]')) return;
  await api.session.logout();
});

// Si la sesión cambia (login, logout o caduca sin poder refrescarse), se actualiza el menú
// y, si ya no hay sesión, se vuelve al login.
api?.session.onChange((session) => {
  drawNav();
  if (!session) router.navigate('/login', { replace: true });
});

router.start();
