# 🧱 Ladrillazo

**Carrera de rompeladrillos 1 contra 1 en tiempo real** sobre un tablero matricial de números. Cada jugador tiene su propio campo, su bola y sus ladrillos; romper ladrillos le envía **debuffs** al rival. Gana quien limpie antes su campo, o quien deje al otro sin vida.

Proyecto de *Desarrollo Web en Entorno Cliente* (2º DAW): JavaScript Vanilla + Supabase (sin SDK) + Vitest + Vercel.

- 🎮 **Demo:** <https://ladrillazo.vercel.app>
- 📦 **Repositorio:** <https://github.com/catpop55/Ladrillazo>

| Tests | Cobertura (`src/game`, `src/api`, `src/net`) |
|---|---|
| 243 tests, 23 archivos | **100%** en líneas, ramas, funciones y sentencias |

---

## Índice
1. [El juego y sus reglas](#1-el-juego-y-sus-reglas)
2. [Arquitectura](#2-arquitectura)
3. [Estructura de datos del tablero](#3-estructura-de-datos-del-tablero)
4. [Base de datos y cómo se guardan las partidas](#4-base-de-datos-y-cómo-se-guardan-las-partidas)
5. [Protocolo de tiempo real](#5-protocolo-de-tiempo-real)
6. [Tests](#6-tests)
7. [Instalación y despliegue](#7-instalación-y-despliegue)
8. [Limitaciones conocidas](#8-limitaciones-conocidas)

---

## 1. El juego y sus reglas

![Partida en modo local: dos campos, uno al lado del otro](docs/captura-juego.png)

### Los campos
- Cada jugador tiene **su propio campo de 13 × 16 celdas**, y los dos juegan **a la vez**. En pantalla, **tu campo está siempre a la izquierda** y el del rival a la derecha, para que veas cómo va.
- **Ladrillos numerados** en las filas 2-5: el número es los golpes que aguanta (2 arriba, 1 en el resto). Se generan con un RNG con semilla: en cada fila, los dos campos tienen **el mismo número de ladrillos** (así nadie tiene ventaja), pero **colocados en columnas distintas al azar**, para que cada uno juegue una partida diferente.
- Todo ocupa celdas: plataforma (3 celdas de ancho), bola y debuffs.
- El juego avanza en **ticks de 100 ms**. Una partida dura como mucho **3 minutos** (1800 ticks), más 3 s de cuenta atrás.

### La bola
- Cada jugador tiene la suya. Se mueve **en diagonal, en 4 de cada 5 ticks** (8 celdas/s). En el **último minuto acelera** a todos los ticks (10 celdas/s).
- Rebotes deterministas, resueltos en este orden:
  1. **Paredes**: laterales → se invierte `dx`; techo → se invierte `dy`.
  2. **Ladrillos**: se miran el vecino horizontal `(x+dx, y)` y el vertical `(x, y+dy)`. Cada uno que tenga ladrillo recibe un golpe e invierte su componente. Si no hay ninguno pero hay ladrillo en la diagonal, se golpea y se invierten las dos componentes.
     > Mirar los vecinos ortogonales es necesario: una bola en diagonal pura conserva la paridad de `x+y` (como un alfil), así que si solo mirase la diagonal nunca tocaría la mitad de los ladrillos.
  3. **Plataforma**: si la toca con la celda izquierda, `dx = -1`; con la derecha, `dx = +1`; con la central, `dx` no cambia. Después sube. Si la plataforma está encogida, cuenta como centro.
  4. Si llega a la fila de la plataforma sin tocarla, **se pierde**.
- **Bola perdida:** **−15 de vida** y vuelves a sacar: la bola espera 1 s sobre tu plataforma, o sale antes si pulsas **Espacio**.

### Debuffs
- Cada **5 ladrillos** que rompes, cae un debuff en el **campo rival**, desde la misma posición del ladrillo roto, a 1 celda por tick.
- Si toca la plataforma del rival, **le afecta**. Si la esquiva, se pierde. Hay que elegir entre ir a por la bola o apartarse.
- Si el mismo efecto le vuelve a alcanzar, **su duración se reinicia** (no se suma). Efectos distintos sí se combinan.

| Debuff | Efecto | Duración |
|---|---|---|
| ❄️ Congelar | Su plataforma no se mueve | 1,5 s |
| 🐢 Ralentizar | Su plataforma solo se mueve 1 de cada 2 ticks | 4 s |
| 🔄 Invertir | Izquierda y derecha cambiadas | 5 s |
| 📏 Encoger | Su plataforma mide 1 celda | 5 s |
| ⚡ Bola rápida | Su bola se mueve en todos los ticks (10 celdas/s) | 4 s |
| 🧱 Reconstruir | Le reaparecen 3 ladrillos de 1 golpe en su campo | instantáneo |
| 💥 Daño | −10 de vida | instantáneo |

### Victoria y ranking
- **Campo limpio:** gana quien rompa **todos sus ladrillos** primero.
- **KO:** quien llega a 0 de vida pierde (se empieza con 100).
- **Tiempo:** gana quien tenga **menos ladrillos** por romper; si empatan, quien tenga más vida; si siguen empatados, es empate.
- **Abandono:** si un jugador desaparece más de 10 s, gana el otro.
- **Ranking:** victoria +3, empate +1, derrota 0.

### Controles
| | Online | Local (2 jugadores, mismo teclado) |
|---|---|---|
| Moverse | ← → o A D | Izquierda: A D · Derecha: ← → |
| Sacar antes | Espacio | Izquierda: W · Derecha: ↑ |
| Silenciar | M | M (y R reinicia) |

### Cómo se equilibró
Los valores salen de **simular 150 partidas por configuración** entre bots con 300 ms de reacción que siguen su bola y esquivan los debuffs:

| Configuración | Ladrillos por campo | Duración media | Cómo acaban |
|---|---|---|---|
| 5 filas, 70% de relleno, −20 por bola | 45 | 130 s | 99% KO: nadie llega a limpiar |
| 4 filas, 60%, −15 por bola | 31 | 139 s | 83% KO, 15% campo limpio |
| 4 filas, 50%, −10 por bola (bola en 1 de cada 2 ticks) | 26 | 144 s | 58% campo limpio, 41% KO |
| Lo mismo, con la bola en 2 de cada 3 ticks y ladrillos distintos en cada campo | 26 | 125 s | 77% campo limpio, 23% KO |
| Campo más corto (20 → 16 filas), −10 por bola | 26 | 97 s | 91% campo limpio, 9% KO |
| Campo de 16 filas y −15 por bola | 26 | 95 s | 79% campo limpio, 21% KO |
| *A partir de aquí, bots que predicen dónde caerá la bola (como una persona), con 250-300 ms de reacción:* | | | |
| Bola a 6,7 celdas/s (2 de cada 3 ticks) | 26 | 94 s | 85% campo limpio, 15% KO |
| Bola a 10 celdas/s (todos los ticks) | 26 | 47 s | 31% campo limpio, 69% KO: demasiado difícil |
| **Bola a 8 celdas/s (4 de cada 5 ticks)** | **26** | **76 s** | **69% campo limpio, 31% KO** |

Se eligió la tercera. Después, al probarla con personas, se aceleró la bola y se acortó el campo para hacerlo más difícil: hay menos tiempo para reaccionar. Como eso hacía que casi nadie perdiera por KO, se subió el daño por bola perdida a 15. Por último se aceleró la bola: a 10 celdas/s la plataforma (que también va a 10) no llega a tiempo si reaccionas un poco tarde, así que se dejó en 8 (última fila). Todos los números están en [`src/game/constants.js`](src/game/constants.js), y la página de reglas los lee de ahí.

> **Historia del diseño:** la primera versión era un solo tablero con los ladrillos en medio y una bola compartida (ver [`docs/fase0-diseno.md`](docs/fase0-diseno.md)). Al probarla, la bola se quedaba casi siempre en un lado: mientras no se abría hueco en el muro, solo jugaba uno de los dos. Por eso se pasó a un campo por jugador.

---

## 2. Arquitectura

```mermaid
flowchart LR
    subgraph Navegador A [Navegador A · anfitrión]
      UA[UI: canvas + HUD] --> HA[hostSession<br/>simula con step]
    end
    subgraph Navegador B [Navegador B · invitado]
      UB[UI: canvas + HUD] --> GB[guestSession<br/>aplica diffs]
    end
    subgraph Supabase
      AUTH[Auth /auth/v1]
      REST[PostgREST /rest/v1<br/>tablas + RLS + RPC]
      RT[Realtime<br/>Broadcast]
    end
    HA -- "diffs 5/s, snapshot, end" --> RT
    RT -- "diffs" --> GB
    GB -- "inputs, hello, ping" --> RT
    RT -- "inputs" --> HA
    HA -- "checkpoint cada 5 s, resultado" --> REST
    UA & UB -- "login / registro" --> AUTH
    UA & UB -- "lobby (polling 3 s), ranking" --> REST
```

### Capas del código
```
src/
├─ game/   LÓGICA PURA: sin DOM ni red. step(state, inputs) → { state, diff }
├─ api/    COMUNICACIÓN: http (fetch), auth, session, db (PostgREST), realtime (WebSocket)
├─ net/    ONLINE: protocolo, anfitrión e invitado (unen game + api)
└─ ui/     INTERFAZ: router, páginas, canvas, HUD, teclado y sonido (fuera del coverage)
```
- **Sin SDK de Supabase.** Todo va con `fetch` y `WebSocket` nativos.
- **Inyección de dependencias:** `fetch`, `WebSocket`, `localStorage` y los temporizadores se pasan como parámetros ([`src/api/index.js`](src/api/index.js)). En los tests se sustituyen por versiones falsas.
- **Anfitrión autoritativo:** el creador de la partida es el único que ejecuta la simulación. El invitado solo envía inputs y dibuja lo que recibe. Así nunca hay dos versiones distintas de la partida.
- **Sin librerías en tiempo de ejecución.** Solo hay dependencias de desarrollo: Vite, Vitest, la cobertura v8 y husky.

### Rutas (SPA con History API)
| Ruta | Página | Acceso |
|---|---|---|
| `/login`, `/registro` | Entrar / crear cuenta | Solo sin sesión |
| `/` | Lobby (partidas esperando rival) + ranking | Privada |
| `/juego/:id` | Sala de espera → partida online → resultado | Privada |
| `/local` | 2 jugadores en el mismo teclado | Pública |
| `/reglas` | Reglas (los valores se leen de `constants.js`) | Pública |

Las rutas privadas redirigen a `/login?next=…`. En Vercel, [`vercel.json`](vercel.json) hace que cualquier ruta sirva `index.html`, para que recargar no dé 404.

---

## 3. Estructura de datos del tablero

Es la parte clave del proyecto. El estado se separa en **dos capas**:

| Capa | Tipo | Contenido |
|---|---|---|
| **Matriz de ladrillos** | `Uint8Array(2 × 13 × 16)` = 416 celdas | `0` = vacío, `1-3` = golpes que quedan |
| **Entidades** | objeto `state` | las dos bolas, plataformas, vidas, ladrillos rotos, efectos y debuffs que caen |

Los **dos campos van seguidos en el mismo array**: primero el de A (celdas 0-207) y después el de B (208-415).

```js
// Índice plano: la celda (x, y) del campo de un jugador
idx(player, x, y) = inicioDelCampo(player) + y * COLS + x   // acceso O(1)
bricks[idx('B', 4, 2)]   // → 208 + 2*13 + 4 = 238
```

Un solo array para los dos campos hace que todo lo demás (diffs, snapshots, checkpoints en la BD) funcione igual que con un tablero: una celda es siempre un número de 0 a 415.

### Por qué es rápida
- **Un array plano en vez de un array de arrays:** una sola reserva de memoria contigua, acceso con una multiplicación y una suma, y sin crear sub-arrays.
- **`Uint8Array`:** 1 byte por celda, 416 bytes en total. Copiarla (`structuredClone`) cuesta microsegundos.
- **Dos capas:** un debuff que cae *pasa por encima* de los ladrillos. Con una sola matriz habría que codificar "ladrillo con debuff encima" y restaurar lo que había debajo. Separando las entidades, la matriz **solo cambia cuando un ladrillo recibe un golpe o se reconstruye**.

### Por qué se puede modificar parcialmente
Cada tick genera un **diff** con solo lo que ha cambiado:
```js
diff = {
  t: 1234,                     // tick
  b: [[30, 1], [290, 0]],      // celdas cambiadas: [índice, valor nuevo] (aquí, una en cada campo)
  s: { balls: {...}, lives: {...} }  // solo los campos del estado que han cambiado
}
```
- Normalmente `b` tiene 0, 1 o 2 celdas por tick (una por campo). El debuff **🧱 Reconstruir** es otro ejemplo de modificación parcial: cambia exactamente 3 celdas.
- **Por la red solo viajan diffs.** El estado completo (snapshot) solo se envía al empezar, al reconectar o si se pierde un mensaje.
- En la base de datos, el **checkpoint** también aplica el diff celda a celda sobre un array de Postgres (ver sección 4).
- Está **probado**: simular 600 ticks y aplicar sus diffs sobre el estado inicial da exactamente el mismo estado (`tests/game/step.test.js`).

### Lógica pura y reproducible
- `step(state, inputs)` **no modifica** el estado que recibe: lo clona y devuelve uno nuevo junto con el diff.
- Toda la aleatoriedad (los ladrillos, los debuffs, los saques y qué ladrillos se reconstruyen) usa **mulberry32 con semilla**, y el estado del generador se guarda en `state.rngState`. Con la misma semilla y los mismos inputs, la partida es idéntica, y eso hace los tests deterministas.

---

## 4. Base de datos y cómo se guardan las partidas

Migraciones, que se ejecutan en orden:
- [`001_init.sql`](supabase/migrations/001_init.sql): tablas, RLS, ranking y RPC.
- [`002_dos_campos.sql`](supabase/migrations/002_dos_campos.sql): adapta la BD al rediseño (motivo de victoria `clear`).
- [`003_tablero_sin_tamano_fijo.sql`](supabase/migrations/003_tablero_sin_tamano_fijo.sql): el checkpoint crea el array con el tamaño que manda el juego, así que cambiar el tamaño de los campos ya no obliga a tocar la BD.

Todas se pueden ejecutar varias veces.

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "trigger al registrarse"
    PROFILES ||--o{ GAMES : "player_a (anfitrión)"
    PROFILES ||--o{ GAMES : "player_b (invitado)"
    PROFILES {
      uuid id PK
      text username "único, 3-16 caracteres"
      int points
      int wins
      int losses
      int draws
    }
    GAMES {
      uuid id PK
      uuid player_a FK
      uuid player_b FK
      text status "waiting | playing | finished"
      int seed "regenera el tablero inicial"
      smallint_array board "checkpoint de la matriz (416 celdas)"
      int board_tick
      int life_a
      int life_b
      uuid winner
      text end_reason "ko | clear | time | draw | abandon"
    }
```

### Ciclo de vida de una partida
1. **Crear** (`POST /rest/v1/games` con `{ seed }`): `status = 'waiting'`. Postgres pone `player_a = auth.uid()`.
2. **Unirse** (RPC `join_game`): un único `UPDATE ... WHERE status = 'waiting'`. Es **atómico**: si dos personas pulsan "Unirse" a la vez, solo entra una.
3. **Jugar:** el estado vivo está en la memoria del anfitrión y viaja por Realtime. Escribir en Postgres 10 veces por segundo sería lento e innecesario.
4. **Checkpoint cada 5 s** (RPC `save_board`): el anfitrión envía las celdas cambiadas desde el anterior como `[índices], [valores]`, y la función actualiza **solo esos elementos** del array `board`.
5. **Terminar** (RPC `finish_game`): guarda el resultado y actualiza las estadísticas de **los dos perfiles**. Es idempotente: si se llama dos veces, no suma dos veces.

### Seguridad (RLS)
| Tabla | Leer | Crear | Modificar | Borrar |
|---|---|---|---|---|
| `profiles` | autenticados | solo el trigger | el propio perfil y **solo la columna `username`** | — |
| `games` | autenticados | como `player_a` y solo la columna `seed` | **nadie directamente**: solo las RPC | el creador, si está en `waiting` |

- Las RPC son `SECURITY DEFINER`, es decir, se ejecutan con permisos del dueño. Por eso **cada una comprueba a mano** quién la llama (`auth.uid()`). Además tienen `search_path` vacío.
- `finish_game` es necesaria porque, con RLS, un jugador no puede modificar el perfil del rival.
- Esto **se ha probado con 25 casos (y 10 más para las migraciones 002 y 003)** ejecutando la migración en un PostgreSQL real (PGlite) como distintos usuarios. Ejemplos: un anónimo no puede leer perfiles, nadie puede subirse los puntos, un tercero no puede unirse a una partida llena y el invitado no puede guardar el tablero.

---

## 5. Protocolo de tiempo real

### Capa 1: Supabase Realtime sobre WebSocket nativo ([`src/api/realtime.js`](src/api/realtime.js))
Protocolo Phoenix `vsn=2.0.0`. Cada trama es un array JSON: `[join_ref, ref, topic, event, payload]`.

| Paso | Trama |
|---|---|
| Conectar | `wss://<proyecto>.supabase.co/realtime/v1/websocket?apikey=…&vsn=2.0.0` |
| Unirse | `["1","1","realtime:game-<id>","phx_join",{config:{broadcast:{self:false,ack:false},presence:{enabled:false},private:false},access_token}]` |
| Respuesta | `[..., "phx_reply", {status:"ok"}]`, o `"error"` con `response.reason` → se reintenta |
| Enviar | `[join_ref, ref, topic, "broadcast", {type:"broadcast", event, payload}]` |
| Heartbeat | `[null, ref, "phoenix", "heartbeat", {}]` cada 25 s; si no llega respuesta, la conexión se da por muerta |
| Reconexión | esperas de 1, 2, 5 y 10 s, y después vuelve a unirse a los canales |

### Capa 2: protocolo del juego ([`src/net/protocol.js`](src/net/protocol.js))
Un canal por partida: `game-<uuid>`. Las partidas no pueden mezclarse, y el UUID no se puede adivinar.

| Evento | Quién | Payload | Cuándo |
|---|---|---|---|
| `hello` | invitado | `{}` | al unirse, al reconectar o si detecta que le falta algo |
| `snap` | anfitrión | `{ state }` (estado completo) | en respuesta a `hello` |
| `d` | anfitrión | `{ f, t, b, s }` (2 ticks agrupados) | 5 veces por segundo |
| `in` | invitado | `{ d: -1\|0\|1 }` o `{ f: 1 }` | al cambiar de tecla o pulsar Espacio (sacar) |
| `ping` | invitado | `{}` | cada 3 s si no ha enviado nada |
| `end` | anfitrión | `{ winner, reason, lives, broken }` | al terminar |

- **`f` (from)** es el tick desde el que se calculó el diff. Si no coincide con el tick del invitado, se ha perdido un mensaje, así que el invitado envía `hello` y recibe un snapshot.
- **Todo lo que llega se valida** (tipos, rangos y campos permitidos). Los mensajes malformados se ignoran.
- **Abandono:** 10 s sin noticias del otro jugador, o 20 s si nunca llegó a conectarse.
- **El anfitrión recarga la página:** guarda su estado en `sessionStorage` y la partida continúa. El invitado, tras 2 s de silencio, vuelve a pedir el snapshot.
- **Fluidez:** la simulación va a 10 Hz y la red a 5 Hz. El canvas **interpola** las posiciones entre estados.

### Consumo de mensajes (medido)
| Medida | Resultado |
|---|---|
| Por partida | **~17-18 mensajes/s** en el test y **16,6 mensajes/s medidos contra el Supabase real**: 5 diffs/s y los inputs, cada uno contado al enviarse y al entregarse |
| 10 partidas a la vez (test de carga) | **178 mensajes/s**, todas sincronizadas y sin mezclarse |
| Plan Free de Supabase | **100 mensajes/s por proyecto** → unas 5-6 partidas a la vez |

Para la demo con toda la clase: plan Pro (500/s) o pedir a soporte que suba el límite. Antes de la demo se puede medir el proyecto real con `npm run load-test`.

---

## 6. Tests

```bash
npm test            # modo watch
npm run coverage    # una pasada con informe de cobertura (coverage/index.html)
```

Configuración en [`vite.config.js`](vite.config.js): cobertura v8 con **umbral del 100%** en `src/game/**`, `src/api/**` y `src/net/**`. La interfaz (`src/ui`) queda fuera, como permite el enunciado.

| Parte | Cómo se ha testeado |
|---|---|
| **Lógica** (`tests/game`) | Funciones puras con estados construidos a mano: cada rebote y caso límite (paredes, techo, golpe de canto, pared o techo tras un ladrillo, plataforma encogida), que cada bola solo toca su campo, golpes y roturas, el envío de un debuff cada 5 ladrillos, su caída y cómo se esquiva, cada efecto y su caducidad, la reconstrucción de ladrillos, bola perdida, saque anticipado, y todas las formas de acabar (KO, campo limpio, tiempo, empates y abandono). RNG falso para forzar cada resultado. **Propiedad clave:** aplicar los diffs reproduce exactamente el estado, también agrupados de 2 en 2 |
| **HTTP / Auth / Sesión / BD** (`tests/api`) | `fetch` falso con objetos `Response` reales: éxito, errores de Auth y de PostgREST, sin conexión, JSON malformado, **token caducado → refresco y reintento**, dos refrescos a la vez, localStorage corrupto, registro con o sin confirmación de email. Temporizadores falsos para el refresco programado |
| **WebSocket** (`tests/api/realtime.test.js`) | WebSocket falso que simula el servidor: unión, errores de unión, broadcasts, mensajes `system`, `phx_error`/`phx_close`, heartbeat sin respuesta, reconexión con esperas crecientes, tramas malformadas y salir/volver a entrar |
| **Online** (`tests/net`) | Anfitrión e invitado por separado con un canal falso, **una partida completa** entre los dos (también con pérdida de mensajes), y pruebas **de extremo a extremo** con el cliente WebSocket real sobre un servidor Realtime simulado: partidas simultáneas, caída y reconexión, consumo de mensajes y **10 partidas a la vez** |
| **Interfaz** (`tests/ui`) | No es obligatoria, pero el router y la detección de eventos para efectos y sonido también tienen tests |

Además, durante el desarrollo:
- **SQL:** 25 pruebas de RLS y RPC sobre PostgreSQL real (PGlite), más 10 de las migraciones 002 y 003.
- **Interfaz:** pruebas de humo con jsdom (formularios, redirecciones, XSS, partida online con dos jugadores y modo local).
- **Equilibrio:** simulación de 150-200 partidas por configuración.
- **Supabase real:** `npm run load-test` con 2 partidas durante 20 s: sincronizadas, 0 desconexiones.

---

## 7. Instalación y despliegue

### En local
```bash
npm install
cp .env.example .env        # y rellena la URL y la clave pública de Supabase
npm run check:supabase      # comprueba la conexión y la migración
npm run dev
```
| Variable | Dónde se saca |
|---|---|
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API |
| `VITE_SUPABASE_ANON_KEY` | La clave **pública** (*anon* / *publishable*), nunca la `service_role` |

`.env` está en `.gitignore`: **las claves no están en el repositorio**.

### Supabase
Paso a paso en [`docs/fase2-supabase.md`](docs/fase2-supabase.md). En resumen:
- Ejecutar las migraciones `001`, `002` y `003`, en ese orden, en el SQL Editor.
- **Desactivar "Confirm email"**: el correo gratuito solo permite unos pocos emails por hora.
- Permitir canales públicos en Realtime.

### CI/CD
Paso a paso en [`docs/fase5-despliegue.md`](docs/fase5-despliegue.md).

| Barrera | Qué hace |
|---|---|
| `husky` pre-push | `npm run test:ci` antes de cada `git push`. Si falla, el push se cancela |
| GitHub Actions | Tests, cobertura y build en cada push y PR, con el informe de cobertura como artifact |
| Vercel | `npm run test:ci && npm run build`. **Si los tests fallan, no se despliega** |

### Scripts
| Script | Para qué |
|---|---|
| `npm run dev` / `build` / `preview` | Vite |
| `npm test` / `npm run coverage` | Vitest |
| `npm run check:supabase` | Verifica el `.env` y la migración |
| `npm run load-test -- --games=5 --seconds=30` | Prueba de carga contra el Realtime real (no escribe en la BD) |

---

## 8. Limitaciones conocidas

- **Las reglas se validan en el cliente, no en el servidor.** El anfitrión simula la partida y envía el resultado, así que un anfitrión tramposo podría modificar el código y mentir. El enunciado lo acepta para no programar backend. Lo correcto sería validar en el servidor: por ejemplo, con una Edge Function que vuelva a simular la partida a partir de la semilla y los inputs, porque la lógica es determinista.
- **El RLS limita el daño:** nadie puede cambiar sus puntos directamente, unirse a partidas ajenas ni terminar partidas en las que no juega.
- **Límite de mensajes de Supabase Free:** unas 5-6 partidas simultáneas (ver sección 5).
- **El anfitrión no debe cambiar de pestaña:** los navegadores ralentizan los temporizadores de las pestañas en segundo plano, y la partida iría a cámara lenta. El juego lo avisa.
- **Latencia del invitado:** como no hay predicción local, ve su propia plataforma con el retraso de la red (normalmente 50-150 ms). Con un campo por jugador se nota más que antes, porque el invitado está jugando todo el rato. La mejora sería que el invitado moviera su plataforma al instante en su pantalla y la corrigiera con lo que manda el anfitrión.
- **Canales públicos:** quien conozca el UUID de una partida podría escuchar su canal. Los mensajes del juego no tienen datos sensibles, y la mejora sería usar canales privados con políticas RLS sobre `realtime.messages`.
