# Defensa del proyecto: 20 preguntas probables

Respuestas cortas para explicar de palabra. Al lado de cada una está el archivo que conviene enseñar.

---

### 1. ¿Cómo has representado el tablero y por qué?
Con dos capas:
- **Ladrillos:** un `Uint8Array` plano con **los dos campos seguidos** (13×20 cada uno, 520 celdas). Cada celda guarda los golpes que quedan (0 = vacía). La celda `(x, y)` del campo de A está en `y * 13 + x`, y la del campo de B, 260 posiciones más allá.
- **Lo que se mueve:** las dos bolas, las plataformas y los debuffs que caen van en un objeto aparte.

Así la matriz solo cambia cuando se golpea (o se reconstruye) un ladrillo, y un debuff puede caer por encima de los ladrillos sin borrarlos.
→ `src/game/board.js`

### 2. ¿Por qué un array plano y no un array de arrays (`board[y][x]`)?
- Es un solo bloque de memoria y no 21 arrays sueltos.
- Acceder a una celda es una multiplicación y una suma.
- Copiarlo es instantáneo.
- Un `Uint8Array` usa 1 byte por celda (520 bytes en total).

Además, ese mismo índice es el que viaja en los diffs y el que se usa en el array de Postgres.

### 3. ¿Qué significa que se pueda "modificar parcialmente"?
Que no hace falta reenviar ni guardar el tablero entero. Cada tick produce un **diff** con solo lo que ha cambiado:
- `b: [[índice, valor]]` para las celdas.
- `s: {...}` para los campos del estado.

La red envía diffs, y la base de datos actualiza solo esas posiciones del array.
→ `src/game/diff.js`, función `save_board` en el SQL

### 4. ¿Cómo sabes que los diffs no pierden información?
Hay un test que simula cientos de ticks, aplica todos los diffs sobre el estado inicial y comprueba que sale **exactamente** el mismo estado. También lo comprueba con los diffs agrupados de 2 en 2, que es como viajan por la red.
→ `tests/game/step.test.js`, `tests/game/diff.test.js`

### 5. ¿Qué es `step` y por qué es una función pura?
`step(state, inputs)` avanza la partida un tick (100 ms) y devuelve `{ state, diff }` sin modificar el estado que recibe. Al ser pura:
- Se testea sin navegador ni red.
- La misma función sirve para el modo local y el online.
- Con la misma semilla y los mismos inputs, el resultado es siempre igual.

→ `src/game/step.js`

### 6. ¿Cómo haces que sea aleatorio pero testeable?
Con un generador con semilla (**mulberry32**). Su estado se guarda dentro de `state.rngState`, así que la partida es reproducible. En los tests se le pasa un RNG falso para forzar, por ejemplo, que salga un debuff concreto.
→ `src/game/rng.js`

### 7. ¿Por qué no usas el SDK de Supabase? ¿Cómo hablas con él?
Lo prohíbe el enunciado. Supabase son APIs HTTP normales:
- **Auth:** `fetch` a `/auth/v1/...`.
- **Base de datos:** `fetch` a PostgREST (`/rest/v1/tabla?filtros`).
- **Tiempo real:** `new WebSocket(...)` con el protocolo Phoenix.

En cada petición mando las cabeceras `apikey` y `Authorization: Bearer <token>`.
→ `src/api/http.js`, `src/api/realtime.js`

### 8. ¿Cómo funciona el WebSocket de Realtime?
- Cada mensaje es un array JSON: `[join_ref, ref, topic, event, payload]`.
- Para entrar en un canal mando `phx_join` y espero un `phx_reply` con `ok`.
- Para hablar mando `broadcast`.
- Cada 25 s envío un **heartbeat**. Si no responde, considero la conexión muerta y reconecto esperando 1, 2, 5 y 10 s, y después vuelvo a entrar en los canales.

### 9. ¿Quién decide lo que pasa en la partida? ¿No se pueden desincronizar?
El **anfitrión** (quien crea la partida) es el único que simula:
- El invitado solo manda sus teclas y dibuja lo que recibe, así que **no hay dos versiones de la partida** y no se pueden desincronizar.
- Cada diff lleva `f`, el tick desde el que se calculó. Si al invitado le falta uno, pide un snapshot completo (`hello` → `snap`).

→ `src/net/hostSession.js`, `src/net/guestSession.js`

### 10. ¿Cuántos mensajes envías y por qué no 10 por segundo?
- La simulación va a 10 ticks/s, pero el anfitrión **agrupa 2 diffs** y envía 5 por segundo.
- El invitado solo envía un mensaje cuando cambia de tecla.
- Medido: **~18 mensajes/s por partida**.

Supabase Free permite 100/s por proyecto (cuenta tanto los enviados como los entregados). Por eso hay que ahorrar mensajes. El movimiento se ve fluido porque el canvas **interpola** las posiciones entre dos estados.

### 11. ¿Y si juega toda la clase a la vez?
- Con el plan Free caben unas **5-6 partidas simultáneas** (medido contra el Supabase real: 16,6 mensajes/s por partida). Hay un test de carga con 10 partidas (178 mensajes/s, todas sincronizadas y sin mezclarse).
- Para la demo hace falta el plan Pro (500/s) o que soporte suba el límite.
- `npm run load-test` mide el proyecto real.
- Cada partida usa su propio canal `game-<uuid>`, así que no se pisan entre ellas.

→ `tests/net/load.test.js`, `scripts/load-test.mjs`

### 12. ¿Qué pasa si alguien se desconecta o recarga la página?
- **Corte de red:** el WebSocket reconecta solo y el invitado pide un snapshot.
- **Recarga del anfitrión:** su estado está en `sessionStorage`, así que continúa por donde iba.
- **Abandono:** si alguien no da señales en **10 s**, el otro gana. Para eso el invitado envía un `ping` cada 3 s aunque no pulse nada.

### 13. ¿Cómo se guardan las partidas en la base de datos?
Tabla `games`:
- `status`: waiting → playing → finished.
- `seed`: regenera el tablero inicial.
- `board`: checkpoint, un `smallint[]`.
- Además: vidas, ganador y motivo.

Cuándo se escribe:
- El estado vivo **no** se escribe en cada tick, porque va por Realtime.
- Cada 5 s se guarda un checkpoint de las celdas que han cambiado.
- Al final se llama a `finish_game`, que guarda el resultado y actualiza el ranking.

→ `supabase/migrations/001_init.sql`

### 14. ¿Cómo evitas que dos personas entren en la misma partida?
`join_game` es una función de Postgres que hace un único `UPDATE games SET player_b = yo, status = 'playing' WHERE id = ... AND status = 'waiting' AND player_a <> yo`. Postgres bloquea la fila durante el `UPDATE`:
- Si dos personas lo intentan a la vez, la primera la cambia a `playing`.
- La segunda ya no cumple `status = 'waiting'`, así que no actualiza nada y recibe "La partida ya no está disponible".
- Tampoco puedes unirte a tu propia partida.

### 15. ¿Qué es RLS y cómo lo usas?
*Row Level Security*: reglas en la base de datos que deciden qué filas puede leer o cambiar cada usuario. Aunque alguien use la clave pública desde la consola, no puede saltárselas.

| Puede | No puede |
|---|---|
| Cambiar **solo su `username`** | Tocar sus puntos |
| Crear una partida a su nombre | Modificar una partida directamente (solo mediante RPC que comprueban `auth.uid()`) |

Lo comprobé con 25 pruebas sobre un PostgreSQL real.

### 16. ¿La clave de Supabase no está a la vista en el navegador?
La clave *anon/publishable* es **pública por diseño**: identifica el proyecto, no da permisos, y quien protege los datos es RLS. La que nunca debe salir es la `service_role`, que no se usa en ningún sitio.

En el repositorio no hay ninguna clave: van en `.env` (está en `.gitignore`), y en Vercel como variables de entorno.

### 17. ¿Se puede hacer trampa?
Sí, el anfitrión podría modificar su JavaScript, porque las reglas se validan en el cliente. Es una limitación aceptada por el enunciado, y RLS limita el daño: nadie se suma puntos directamente ni termina partidas ajenas.

La solución sería validar en el servidor. Como la lógica es determinista, una Edge Function podría volver a simular la partida con la semilla y los inputs.

### 18. ¿Cómo has conseguido el 100% de cobertura en la comunicación con el servidor?
Con **inyección de dependencias**: `fetch`, `WebSocket`, `localStorage` y los temporizadores se pasan como parámetros. En los tests los sustituyo por versiones falsas:
- Un `fetch` que devuelve respuestas o errores a medida.
- Un WebSocket que se comporta como el servidor de Supabase.
- Temporizadores falsos de Vitest.

Así pruebo errores, caducidad del token, reconexiones y mensajes perdidos sin depender de internet. La UI queda fuera del coverage, como permite el enunciado.
→ `tests/api/fakeWebSocket.js`, `tests/net/fakeRealtimeServer.js`

### 19. ¿Cómo garantizas que no se despliega si fallan los tests?
Tres barreras:
1. **husky pre-push:** ejecuta los tests antes de `git push` y lo cancela si fallan.
2. **GitHub Actions:** tests, cobertura y build en cada push.
3. **Vercel:** el comando de build es `npm run test:ci && npm run build`. Si un test falla o la cobertura baja del 100%, el build falla y Vercel **mantiene la versión anterior**.

→ `vercel.json`, `.github/workflows/ci.yml`

### 20. ¿Cómo funcionan las rutas sin framework?
Un router propio con la **History API**:
- Los enlaces `data-link` hacen `history.pushState` en vez de recargar la página.
- `popstate` gestiona los botones atrás y adelante.
- Cada ruta (`/juego/:id`) se convierte en una expresión regular.
- Las rutas privadas redirigen a `/login?next=...`.
- Cada página devuelve una función de limpieza (para quitar listeners, temporizadores y el WebSocket) que se ejecuta al salir.

En Vercel, un *rewrite* sirve `index.html` en cualquier ruta.
→ `src/ui/router.js`, `vercel.json`

---

## Preguntas extra rápidas
- **¿Por qué ticks y no tiempo continuo?** Porque el juego es una matriz: todo ocupa celdas, las colisiones son comparaciones de enteros y es determinista.
- **¿Por qué la bola mira los vecinos ortogonales?** En diagonal, `x+y` siempre tiene la misma paridad (como el alfil en ajedrez). Si solo mirase la diagonal, nunca tocaría la mitad de los ladrillos.
- **¿Por qué cada uno ve su campo a la izquierda?** El renderer recibe `left: role` y dibuja ese campo primero. Solo cambia el dibujo: la lógica y los datos son los mismos para los dos.
- **¿Por qué cambiaste el diseño a mitad del proyecto?** Con un tablero compartido y los ladrillos en medio, la bola se quedaba en un lado hasta abrir hueco y el otro jugador no jugaba. Con un campo por jugador los dos juegan siempre. La arquitectura aguantó el cambio: la red, Supabase y los diffs no se tocaron, solo `src/game` y el dibujo.
- **¿Cómo se gana?** Rompiendo todos tus ladrillos antes que el rival, o dejándolo a 0 de vida. Si se acaba el tiempo, gana quien tenga menos ladrillos y, si empatan, más vida (`checkEnd` en `src/game/step.js`).
- **¿Cuándo cae un debuff?** Cada 5 ladrillos que rompes (`broken % 5 === 0`), en el campo rival y desde la misma posición del ladrillo. Se puede esquivar.
- **¿Cómo se protege contra XSS?** Los nombres de usuario pasan por `escapeHtml` antes de meterlos en `innerHTML`, y además la base de datos solo admite `[A-Za-z0-9_]`.
- **¿Por qué el lobby usa polling y no Realtime?** Una consulta cada 3 s es simple, no gasta mensajes de Realtime (que se reservan para las partidas) y aguanta a toda la clase.
