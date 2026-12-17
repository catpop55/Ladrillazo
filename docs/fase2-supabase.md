# Fase 2 – Configurar Supabase paso a paso

Tiempo estimado: 10-15 minutos. Los nombres de los menús pueden cambiar un poco según la versión del panel.

## 1. Crear el proyecto
1. Entra en <https://supabase.com/dashboard> y pulsa **New project**.
2. Rellena:
   - **Name:** `ladrillazo`
   - **Database password:** genera una y guárdala (no la usarás en el código).
   - **Region:** la más cercana, por ejemplo *West EU (Paris)* o *Central EU (Frankfurt)*. Cuanto más cerca, menos latencia en el juego.
   - **Plan:** Free.
3. Espera 1-2 minutos a que termine de crearse.

## 2. Ejecutar la migración
1. Menú lateral → **SQL Editor** → **New query**.
2. Copia **todo** el contenido de `supabase/migrations/001_init.sql`, pégalo y pulsa **Run**.
3. Haz lo mismo con `supabase/migrations/002_dos_campos.sql` y después con `003_tablero_sin_tamano_fijo.sql` (adaptan la base de datos al juego con un campo por jugador).
4. Tiene que salir *"Success. No rows returned"*.
4. Compruébalo en **Table Editor**: deben aparecer `profiles` y `games`, las dos con la etiqueta **RLS enabled**. Por cómo están hechas las políticas, **no** debe salir ningún aviso de "RLS disabled".

## 3. Configurar la autenticación (IMPORTANTE para la demo)
1. **Authentication → Sign In / Providers → Email**: comprueba que está activado.
2. **Desactiva "Confirm email"** y guarda.
   - **Por qué:** el servidor de correo gratuito de Supabase solo envía unos pocos emails por hora. Si en la demo se registran 25 compañeros a la vez y hace falta confirmar el email, casi ninguno podrá entrar.
   - Con la confirmación desactivada, el registro devuelve la sesión directamente y el usuario entra al momento (`session.register()` ya contempla los dos casos).
3. **Authentication → URL Configuration → Site URL**: de momento `http://localhost:5173`. En la Fase 5 añadirás la URL de Vercel.

## 4. Copiar las claves al `.env`
1. **Project Settings → API Keys** (o **Data API**, según la versión).
2. Copia:
   - **Project URL** → `VITE_SUPABASE_URL`
   - La clave **pública**: *anon public* (formato JWT, `eyJ...`) o *publishable* (`sb_publishable_...`) → `VITE_SUPABASE_ANON_KEY`
3. En la carpeta del proyecto:
   ```bash
   cp .env.example .env
   ```
   Edita `.env` y pega los valores.

> ⚠️ **Nunca** uses la clave `service_role` / `secret` en el frontend: se salta el RLS y daría acceso total a la base de datos. La clave pública puede verse en el navegador sin problema, porque quien protege los datos es el RLS.

## 5. Comprobar que todo funciona
```bash
npm run check:supabase
```
Debe responder:
```
✓ Conexión correcta y migración aplicada (username_available → true)
```
- **404:** la migración no se ha ejecutado.
- **401:** la clave del `.env` está mal.

## 6. Qué hay en la base de datos (resumen para la defensa)

| Objeto | Para qué |
|---|---|
| `profiles` | username, puntos, ganadas, perdidas y empatadas. Se crea solo al registrarse (trigger `on_auth_user_created`) |
| `games` | jugadores, estado (`waiting` → `playing` → `finished`), semilla, checkpoint del tablero (`board smallint[]`) y resultado |
| `ranking` (vista) | perfiles ordenados por puntos y victorias, con `played` calculado |
| `username_available()` | comprobar el nombre antes de registrarse (sin sesión) |
| `join_game()` | unirse de forma **atómica**: si dos usuarios se unen a la vez, solo entra uno |
| `save_board()` | checkpoint: aplica un diff `[índice, valor]` al array del tablero. Solo el anfitrión |
| `finish_game()` | guarda el resultado y actualiza los dos perfiles. Es idempotente |

**Seguridad (verificada con 25 pruebas automáticas sobre PostgreSQL real):**
- Un anónimo no puede leer nada, salvo comprobar si un username está libre.
- Un usuario solo puede crear partidas a su nombre, solo puede cambiar su propio `username` (nunca sus puntos) y no puede hacer `UPDATE` directo de las partidas.
- Solo el creador puede cancelar una partida, y solo mientras está en espera.
- Solo los dos jugadores pueden terminar una partida, y repetir la llamada no suma puntos dos veces.

## 7. Realtime (Fase 4)
El juego usa canales de **Broadcast públicos** (`private: false`), uno por partida (`game-<uuid>`). El UUID es imposible de adivinar, así que nadie ajeno a la partida sabe a qué canal conectarse.

1. **Realtime → Settings**: comprueba que **no** está activado *"Private channels only"* (o que está permitido el acceso público, según la versión del panel). Si solo se permiten canales privados, el `phx_join` fallará con `Unauthorized`.
2. No hace falta crear nada más: los canales de Broadcast no necesitan tablas.
3. Para vigilar el consumo durante las pruebas: **Realtime → Reports** (mensajes por segundo y conexiones).

### Límite de mensajes (importante para la demo)
Medido con el test `tests/net/realtimeE2E.test.js`: **una partida gasta unos 17 mensajes/s**. Son 5 diffs/s del anfitrión y unos 3,7 inputs/s del invitado, y cada uno cuenta dos veces (al enviarse y al entregarse). El plan Free permite **100 mensajes/s para todo el proyecto**, es decir, **unas 5 partidas a la vez (10 jugadores)**. Si se supera, Supabase desconecta a los clientes.

Opciones para la demo con toda la clase:
- **Plan Pro** durante ese mes (500 mensajes/s → unas 29 partidas).
- **Pedir a soporte** que suba el límite del proyecto (la documentación de Supabase dice que se puede).
- **Bajar la frecuencia de red:** `NET_EVERY = 3` en `src/net/protocol.js` envía 3,3 diffs/s en vez de 5, unos 14 mensajes/s por partida. El movimiento se ve menos fluido.
- Que jueguen **por turnos de 5 parejas**.
