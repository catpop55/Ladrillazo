# 🧱 Ladrillazo

**Rompeladrillos 1 contra 1 en tiempo real** sobre un tablero matricial. Los dos jugadores juegan a la vez, sin turnos: el más rápido gana.

Proyecto de *Desarrollo Web en Entorno Cliente* (2º DAW): JavaScript Vanilla + Supabase (sin SDK) + Vitest + Vercel.

- 🎮 **Demo:** <https://ladrillazo.vercel.app>
- 📦 **Repositorio:** <https://github.com/catpop55/Ladrillazo>

| Tests | Cobertura (`src/game`, `src/api`, `src/net`) |
|---|---|
| 244 tests, 23 archivos | **100%** en líneas, ramas, funciones y sentencias |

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

Cada jugador defiende su lado del tablero con una plataforma. En el centro hay un muro de **ladrillos numerados**. Una bola rebota entre los dos, y al romper ladrillos salen **poderes** para fastidiar al rival.

### Tablero
- Cuadrícula de **15 × 21** celdas. El jugador A (anfitrión) está abajo y el B (invitado) arriba. **Cada uno ve su plataforma abajo**: la vista del invitado está girada 180°, pero la lógica no cambia.
- **Ladrillos** en las filas 8-12. El número de cada ladrillo son los golpes que aguanta: 1 en las filas exteriores, 2 en las intermedias y 3 en la central. Se generan con un RNG con semilla y son **simétricos por espejo**, así que nadie tiene ventaja.
- Todo ocupa celdas: plataformas (3 celdas de ancho), bola, poderes y proyectiles.
- El juego avanza en **ticks de 100 ms**. Una partida dura **3 minutos** (1800 ticks), más 3 s de cuenta atrás.

### Bola
- Se mueve **en diagonal, 1 celda cada 2 ticks** (5 celdas/s). En el **último minuto acelera** a 1 celda por tick (muerte súbita).
- Rebotes deterministas, resueltos en este orden:
  1. **Pared lateral** → se invierte `dx`.
  2. **Ladrillos**: se miran el vecino horizontal `(x+dx, y)` y el vertical `(x, y+dy)`. Cada uno que tenga ladrillo recibe un golpe e invierte su componente. Si no hay ninguno pero hay ladrillo en la diagonal, se golpea y se invierten las dos componentes.
     > Mirar los vecinos ortogonales es necesario: una bola en diagonal pura conserva la paridad de `x+y` (como un alfil), así que si solo mirase la diagonal nunca tocaría la mitad de los ladrillos.
  3. **Plataforma**: si la toca con la celda izquierda, `dx = -1`; con la derecha, `dx = +1`; con la central, `dx` no cambia. Después se invierte `dy`. Si la plataforma está encogida, cuenta como centro.
  4. Si entra en la fila de una plataforma sin tocarla, es **gol**.
- **Gol:** quien lo recibe **pierde 20 de vida** y **saca él**: la bola aparece sobre su plataforma, espera 1 s y sale hacia el rival.

### Poderes
- Al romper un ladrillo hay un **50%** de probabilidad de que suelte un poder, que **cae hacia el último jugador que tocó la bola**.
- Se recoge con la plataforma. El inventario tiene **2 huecos como máximo** y los poderes se usan **en orden de llegada**.
- Al disparar sale un **proyectil** que avanza 2 celdas/tick, **atraviesa los ladrillos** y **se puede esquivar**.

| Poder | Efecto | Duración |
|---|---|---|
| ❄️ Congelar | La plataforma rival no se mueve | 2 s |
| 🐢 Ralentizar | El rival solo se mueve 1 de cada 2 ticks | 4 s |
| 🔄 Invertir | Izquierda y derecha cambiadas | 5 s |
| 📏 Encoger | La plataforma rival mide 1 celda | 5 s |
| 💥 Disparo directo | −10 de vida | instantáneo |
| 🛡️ Escudo | **Sobre ti:** bloquea el siguiente proyectil | hasta 10 s |

Si el mismo efecto te vuelve a alcanzar, **su duración se reinicia** (no se suma). Efectos distintos sí se combinan.

### Victoria y ranking
- **KO:** quien llega a 0 de vida pierde (se empieza con 100).
- **Tiempo:** gana quien tenga más vida; si empatan, quien haya roto más ladrillos; si siguen empatados, es empate.
- **Abandono:** si un jugador desaparece más de 10 s, gana el otro.
- **Ranking:** victoria +3, empate +1, derrota 0.

### Controles
| | Online | Local (2 jugadores, mismo teclado) |
|---|---|---|
| Moverse | ← → o A D | Abajo: ← → · Arriba: A D |
| Disparar | Espacio | Abajo: ↑ · Arriba: S |
| Silenciar | M | M (y R reinicia) |

### Cómo se equilibró
Los valores salen de **simular 200 partidas** entre bots con 300 ms de reacción. Con el diseño inicial (bola a 1 celda/tick y 30% de poderes), las partidas duraban **~25 s** y apenas salían poderes. Con la bola a media velocidad y un 50% de poderes, duran **85-133 s** (1,4-2,2 min) y tienen 5-6 goles. Todos los números están en [`src/game/constants.js`](src/game/constants.js), y la página de reglas los lee de ahí.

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
| **Matriz de ladrillos** | `Uint8Array(15 × 21)` | `0` = vacío, `1-3` = golpes que quedan |
| **Entidades** | objeto `state` | bola, plataformas, vidas, efectos, inventarios, poderes cayendo y proyectiles |

```js
// Índice plano: la celda (x, y) está en la posición y * COLS + x
bricks[idx(x, y)]           // acceso O(1)
```

### Por qué es rápida
- **Un array plano en vez de un array de arrays:** una sola reserva de memoria contigua, acceso con una multiplicación y una suma, y sin crear sub-arrays.
- **`Uint8Array`:** 1 byte por celda, 315 bytes en total. Copiarla (`structuredClone`) cuesta microsegundos.
- **Dos capas:** un poder que cae *atraviesa* ladrillos. Con una sola matriz habría que codificar "ladrillo con poder encima" y restaurar lo que había debajo. Separando las entidades, la matriz **solo cambia cuando un ladrillo recibe un golpe**.

### Por qué se puede modificar parcialmente
Cada tick genera un **diff** con solo lo que ha cambiado:
```js
diff = {
  t: 1234,                     // tick
  b: [[158, 2], [159, 0]],     // celdas de la matriz cambiadas: [índice, valor nuevo]
  s: { ball: {...}, lives: {...} }  // solo los campos del estado que han cambiado
}
```
- Normalmente `b` tiene 0 o 1 celdas por tick, y un diff ocupa unos 200 bytes.
- **Por la red solo viajan diffs.** El estado completo (snapshot) solo se envía al empezar, al reconectar o si se pierde un mensaje.
- En la base de datos, el **checkpoint** también aplica el diff celda a celda sobre un array de Postgres (ver sección 4).
- Está **probado**: simular 600 ticks y aplicar sus diffs sobre el estado inicial da exactamente el mismo estado (`tests/game/step.test.js`).

### Lógica pura y reproducible
- `step(state, inputs)` **no modifica** el estado que recibe: lo clona y devuelve uno nuevo junto con el diff.
- Toda la aleatoriedad (el muro de ladrillos, los poderes y el primer saque) usa **mulberry32 con semilla**, y el estado del generador se guarda en `state.rngState`. Con la misma semilla y los mismos inputs, la partida es idéntica, y eso hace los tests deterministas.

---

## 4. Base de datos y cómo se guardan las partidas

Migración: [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql).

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
      smallint_array board "checkpoint de la matriz"
      int board_tick
      int life_a
      int life_b
      uuid winner
      text end_reason "ko | time | draw | abandon"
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
- Esto **se ha probado con 25 casos** ejecutando la migración en un PostgreSQL real (PGlite) como distintos usuarios. Ejemplos: un anónimo no puede leer perfiles, nadie puede subirse los puntos, un tercero no puede unirse a una partida llena y el invitado no puede guardar el tablero.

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
| `in` | invitado | `{ d: -1\|0\|1 }` o `{ f: 1 }` | al cambiar de tecla o disparar |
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
| Por partida | **~17-18 mensajes/s**: 5 diffs/s y ~3,7 inputs/s, cada uno contado al enviarse y al entregarse |
| 10 partidas a la vez (test de carga) | **178 mensajes/s**, todas sincronizadas y sin mezclarse |
| Plan Free de Supabase | **100 mensajes/s por proyecto** → unas 5 partidas a la vez |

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
| **Lógica** (`tests/game`) | Funciones puras con estados construidos a mano: cada rebote y caso límite (esquinas, golpe de canto, pared tras un ladrillo, plataforma encogida), golpes y roturas de ladrillos, caída y recogida de poderes, cada efecto y su caducidad, escudo, goles, saque, victoria, empate y abandono. RNG falso para forzar cada resultado. **Propiedad clave:** aplicar los diffs reproduce exactamente el estado, también agrupados de 2 en 2 |
| **HTTP / Auth / Sesión / BD** (`tests/api`) | `fetch` falso con objetos `Response` reales: éxito, errores de Auth y de PostgREST, sin conexión, JSON malformado, **token caducado → refresco y reintento**, dos refrescos a la vez, localStorage corrupto, registro con o sin confirmación de email. Temporizadores falsos para el refresco programado |
| **WebSocket** (`tests/api/realtime.test.js`) | WebSocket falso que simula el servidor: unión, errores de unión, broadcasts, mensajes `system`, `phx_error`/`phx_close`, heartbeat sin respuesta, reconexión con esperas crecientes, tramas malformadas y salir/volver a entrar |
| **Online** (`tests/net`) | Anfitrión e invitado por separado con un canal falso, **una partida completa** entre los dos (también con pérdida de mensajes), y pruebas **de extremo a extremo** con el cliente WebSocket real sobre un servidor Realtime simulado: partidas simultáneas, caída y reconexión, consumo de mensajes y **10 partidas a la vez** |
| **Interfaz** (`tests/ui`) | No es obligatoria, pero el router y la detección de eventos para efectos y sonido también tienen tests |

Además, durante el desarrollo:
- **SQL:** 25 pruebas de RLS y RPC sobre PostgreSQL real (PGlite).
- **Interfaz:** pruebas de humo con jsdom (formularios, redirecciones, XSS, partida online con dos jugadores y modo local).
- **Equilibrio:** simulación de 200 partidas por configuración.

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
- Ejecutar la migración.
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
- **Límite de mensajes de Supabase Free:** unas 5 partidas simultáneas (ver sección 5).
- **El anfitrión no debe cambiar de pestaña:** los navegadores ralentizan los temporizadores de las pestañas en segundo plano, y la partida iría a cámara lenta. El juego lo avisa.
- **Latencia del invitado:** como no hay predicción local, ve su propia plataforma con el retraso de la red (normalmente 50-150 ms).
- **Canales públicos:** quien conozca el UUID de una partida podría escuchar su canal. Los mensajes del juego no tienen datos sensibles, y la mejora sería usar canales privados con políticas RLS sobre `realtime.messages`.
