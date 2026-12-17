// Comprueba que el .env apunta a un proyecto de Supabase con la migración aplicada.
// Uso: npm run check:supabase
import { createApi } from '../src/api/index.js';

try {
  const api = createApi({
    env: process.env,
    fetch,
    storage: { getItem: () => null, setItem() {}, removeItem() {} },
    now: Date.now,
    timers: { setTimeout, clearTimeout, setInterval, clearInterval },
    WebSocket,
  });
  console.log(`Conectando con ${api.config.url} ...`);
  const free = await api.db.isUsernameAvailable('nombre_de_prueba_xyz');
  console.log(`✓ Conexión correcta y migración aplicada (username_available → ${free})`);
} catch (error) {
  console.error('✗ Algo falla:', error.message);
  if (error.status === 404) console.error('  → ¿Has ejecutado supabase/migrations/001_init.sql en el SQL Editor?');
  if (error.status === 401) console.error('  → Revisa VITE_SUPABASE_ANON_KEY en el .env');
  process.exitCode = 1;
}
