// Lee la configuración de Supabase de las variables de entorno de Vite (.env).
// Las claves NUNCA se escriben en el código: están en .env (ignorado por git)
// y en las variables de entorno de Vercel.

export function getConfig(env) {
  const url = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY (copia .env.example a .env)');
  }
  return { url: url.replace(/\/+$/, ''), anonKey };
}
