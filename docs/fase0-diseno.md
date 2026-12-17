# Fase 0 – Diseño

> ⚠️ **Documento histórico.** Este es el diseño original (un tablero compartido con los ladrillos en medio). Tras probarlo se rediseñó: ahora **cada jugador tiene su propio campo** y romper ladrillos envía debuffs al rival. Las reglas actuales están en el [README](../README.md#1-el-juego-y-sus-reglas).

> Documento de trabajo. Cuando se apruebe, su contenido pasará al README.md y a DEFENSA.md.
> Nombre provisional del juego: **Ladrillazo** (pendiente de confirmar).

---

## 1. Estructura de carpetas

```
juego/
├─ index.html
├─ package.json
├─ vite.config.js            # incluye la config de Vitest y del coverage (umbral 100%)
├─ vercel.json               # rewrite de todas las rutas a index.html (SPA)
├─ .env.example              # VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (sin valores)
├─ .gitignore                # .env, node_modules, coverage, dist
├─ .husky/pre-push           # npm run test:ci
├─ .github/workflows/ci.yml  # tests + coverage en cada push y PR
├─ supabase/migrations/
│  └─ 001_init.sql           # tablas, RLS, trigger, vista y funciones RPC
├─ docs/                     # este diseño, capturas de tests y coverage
├─ README.md
├─ DEFENSA.md
├─ src/
│  ├─ main.js                # punto de entrada: arranca el router
│  ├─ game/                  # LÓGICA PURA (sin DOM, sin red) → cobertura 100%
│  │  ├─ constants.js        # todos los valores numéricos del reglamento
│  │  ├─ rng.js              # mulberry32 con semilla
│  │  ├─ board.js            # matriz de ladrillos (Uint8Array) + idx(x,y) + generación
│  │  ├─ ball.js             # movimiento y rebotes de la bola
│  │  ├─ paddle.js           # movimiento de plataformas (con efectos)
│  │  ├─ powers.js           # caída, recogida, disparo y efectos de poderes
│  │  ├─ step.js             # step(state, inputs) → { state, diff }
│  │  ├─ diff.js             # applyDiff, snapshot / fromSnapshot
│  │  └─ state.js            # createGame(seed), getWinner(state)
│  ├─ api/                   # COMUNICACIÓN CON SUPABASE → cobertura 100%
│  │  ├─ config.js           # lee import.meta.env
│  │  ├─ http.js             # wrapper de fetch (cabeceras, errores, JSON)
│  │  ├─ auth.js             # signUp, signIn, refresh, signOut
│  │  ├─ session.js          # sesión en localStorage + refresco programado
│  │  ├─ db.js               # perfiles, partidas, ranking, RPCs
│  │  ├─ realtime.js         # cliente Phoenix sobre WebSocket nativo
│  │  └─ protocol.js         # codificar/decodificar mensajes del juego
│  ├─ net/                   # ORQUESTACIÓN ONLINE → cobertura 100%
│  │  ├─ hostSession.js      # bucle del anfitrión: simula, emite diffs, persiste
│  │  └─ guestSession.js     # invitado: envía inputs, aplica diffs, detecta caídas
│  ├─ ui/                    # INTERFAZ (fuera del coverage)
│  │  ├─ router.js
│  │  ├─ pages/              # login, registro, inicio, juego, local, reglas
│  │  ├─ render/             # canvas, sprites pixel-art, HUD, interpolación
│  │  └─ input/              # teclado y táctil
│  └─ styles/
└─ tests/                    # misma estructura que src/game, src/api, src/net
```

**Dependencias:** solo de desarrollo (`vite`, `vitest`, `@vitest/coverage-v8`, `husky`). **Ninguna librería en tiempo de ejecución.**

---

## 2. Estructura de datos del tablero

### 2.1 Dos capas

| Capa | Tipo | Contenido | Por qué |
|---|---|---|---|
| **Matriz de ladrillos** | `Uint8Array(15*21)` | 0 = vacío, 1-3 = golpes que quedan | Es lo que cambia "parcialmente": solo las celdas golpeadas |
| **Entidades** | objeto `state` | bola, plataformas, poderes cayendo, proyectiles, vidas, efectos, inventarios | Son pocas y se mueven en cada tick |

**Por qué no un solo array con un código por tipo de celda:** un poder que cae *atraviesa* ladrillos y la bola puede estar junto a uno. Con una sola capa habría que guardar "ladrillo-con-poder-encima" y restaurar lo que había debajo al moverse. Con dos capas, la matriz solo cambia cuando un ladrillo pierde vida, que es justo el cambio parcial interesante. El renderizado combina las dos capas.

### 2.2 Por qué es rápida

- **Índice plano** `i = y * COLS + x`: acceso O(1) y sin arrays anidados.
- **`Uint8Array`**: memoria contigua, 1 byte por celda (315 bytes en total). Se copia con `slice()` en microsegundos y se serializa en base64 (unos 420 caracteres).
- **Diff por tick**: `[[i, valor], ...]`. Normalmente hay 0 o 1 celdas cambiadas por tick.

### 2.3 Estado y diff

```js
state = {
  tick, seed, rngState,
  bricks: Uint8Array,
  ball:   { x, y, dx, dy, owner: 'A'|'B', waitUntil },   // dx, dy ∈ {-1, +1}
  paddles: { A: { x, dir }, B: { x, dir } },            // x = celda central
  lives:   { A: 100, B: 100 },
  broken:  { A: 0, B: 0 },
  inv:     { A: [], B: [] },                            // máximo 2, FIFO
  fx:      { A: { freeze: 0, slow: 0, invert: 0, shrink: 0, shield: 0 }, B: {...} }, // tick de fin
  drops:   [{ x, y, kind, to }],                        // poderes cayendo
  shots:   [{ x, y, kind, from }],                      // proyectiles
  status:  'countdown' | 'playing' | 'finished', winner, reason
}

diff = { t, b: [[i, v], ...], s: { /* solo campos de state que han cambiado */ } }
```

Funciones puras: `step(state, inputs) → { state, diff }`, `applyDiff(state, diff) → state` y `snapshot(state) / fromSnapshot(obj)`.
Test clave: **simular N ticks y aplicar sus diffs sobre el estado inicial debe dar exactamente el mismo estado.**

---

## 3. Reglamento completo

### 3.1 Tablero (coordenadas: x = 0..14, y = 0..20)
- Fila **y=0**: plataforma de B (arriba). Fila **y=20**: plataforma de A (abajo).
- Ladrillos en las filas **8 a 12**, generados con el RNG y **simétricos por espejo** (la fila 8 refleja la 12 y la 9 refleja la 11) para que sea justo. Ocupan alrededor del 75% de las celdas.
- Vida de los ladrillos: fila 10 → 3; filas 9 y 11 → 2; filas 8 y 12 → 1.
- Paredes laterales: fuera de x = 0..14.
- Cada jugador ve su plataforma abajo: a B se le rota la vista 180°. **Esto es solo dibujo, la lógica no cambia.**

### 3.2 Tiempo
- Tick = **100 ms**. Partida = **3 min = 1800 ticks**. Cuenta atrás inicial de 3 s.

### 3.3 Plataformas
- Ancho **3** (la celda central y una a cada lado). No pueden salirse del tablero.
- Input por **estado de tecla**: `dir ∈ {-1, 0, +1}`. Mientras se mantiene pulsada, se mueve 1 celda por tick.

### 3.4 Bola (diagonal pura, 1 celda/tick)
Orden de resolución en cada tick, de forma determinista:
1. **Pared**: si `x+dx` sale del tablero → `dx = -dx`.
2. **Ladrillos**: se miran el vecino horizontal `(x+dx, y)` y el vertical `(x, y+dy)`.
   - Si hay ladrillo en el horizontal → golpe y `dx = -dx`.
   - Si hay ladrillo en el vertical → golpe y `dy = -dy` (pueden ser los dos a la vez, y entonces rebota en esquina).
   - Si no hay ninguno pero hay ladrillo en la diagonal `(x+dx, y+dy)` → golpe y se invierten `dx` y `dy`.
   - *Nota técnica:* mirar los vecinos ortogonales es necesario. Una bola en diagonal pura conserva la paridad de `x+y`, así que, si solo se mirase la diagonal, nunca podría tocar la mitad de los ladrillos (como en un tablero de ajedrez).
3. **Plataforma**: si la siguiente fila es la de una plataforma y la x destino está cubierta:
   - celda izquierda → `dx = -1`; celda derecha → `dx = +1`; celda central → `dx` se mantiene; y `dy = -dy`.
   - Con la plataforma encogida (1 celda), cuenta como centro.
   - La bola pasa a ser del jugador que la ha tocado (`owner`).
4. Se mueve. Si entra en la fila de la plataforma sin rebotar → **gol**.

### 3.5 Goles y saque
- Quien recibe el gol **pierde 20 de vida**.
- ⚠️ **Cambio respecto a tu propuesta:** la bola no sale del centro, porque el centro está lleno de ladrillos. **Saca el jugador que ha perdido el punto**: la bola aparece encima de su plataforma, espera **1 s** y sale hacia el rival con una `dx` elegida por el RNG. Así quien acaba de encajar el gol tiene un momento para recolocarse, y no hay que decidir qué pasa si la bola aparece dentro de un ladrillo.
- El primer saque de la partida lo hace A o B según el RNG.

### 3.6 Ladrillos y poderes
- Cada golpe resta 1. Al llegar a 0, el ladrillo se rompe y cuenta en `broken[owner]`.
- Al romperse, hay un **30%** de probabilidad de que suelte un poder, que **cae hacia el `owner` de la bola** (el último que la tocó). Es la recompensa por romperlo.
- Tipo de poder, elegido con el RNG y estos pesos: congelar 15 · ralentizar 20 · invertir 15 · encoger 20 · disparo directo 15 · escudo 15.
- Caída: 1 celda/tick. **Atraviesa los ladrillos.** Si la plataforma está en esa x al llegar a su fila, el jugador lo recoge. Si no, se pierde.
- Inventario de **2 como máximo**. Si está lleno, el poder se pierde.

### 3.7 Disparo
- La tecla de disparo usa el **primer poder del inventario** (FIFO). El HUD muestra cuál es el siguiente.
- Sale un proyectil desde la celda central de la plataforma que avanza **2 celdas/tick** hacia el rival y **atraviesa los ladrillos**.
  - ⚠️ **Cambio respecto a tu propuesta:** a 1 celda/tick tardaría 2 s en cruzar y esquivarlo sería trivial (basta con moverse 2 celdas en 0,2 s). A 2 celdas/tick tarda ~1 s: se puede esquivar si estás atento.
- Impacto = el proyectil llega a la fila rival y su x está dentro de la plataforma (con el ancho actual, así que estar encogido ayuda a esquivar).
- **Escudo**: no se dispara, se activa sobre ti al pulsar. Bloquea el siguiente proyectil que te alcance, con una duración máxima de **10 s**.

### 3.8 Efectos (en ticks)
| Poder | Efecto | Duración |
|---|---|---|
| ❄️ Congelar | la plataforma no se mueve | 20 ticks (2 s) |
| 🐢 Ralentizar | solo se mueve en los ticks pares | 40 ticks (4 s) |
| 🔄 Invertir | `dir = -dir` | 50 ticks (5 s) |
| 📏 Encoger | ancho 1 | 50 ticks (5 s) |
| 💥 Directo | −10 de vida | instantáneo |
| 🛡️ Escudo | bloquea 1 proyectil | hasta 100 ticks |

- **Si llega el mismo efecto otra vez, se reinicia la duración (no se acumula).** Efectos distintos sí se combinan.
- Cada efecto guarda su *tick de fin* (`fx.A.freeze = tick + 20`). Está activo si `tick < fin`, así que no hace falta "desactivar" nada.

### 3.9 Fin de partida
1. Vida ≤ 0 → gana el otro (`reason: 'ko'`).
2. Tick 1800 → gana quien tenga más vida; si empatan, quien haya roto más ladrillos. Si siguen empatados → **empate** (`reason: 'time'`).
3. Desconexión de cualquiera de los dos durante más de **10 s** → gana el otro (`reason: 'abandon'`).

### 3.10 Ranking
Victoria **+3**, empate **+1**, derrota **0**. Se guardan ganadas, perdidas, empatadas y jugadas. El orden es por puntos y luego por victorias.

### 3.11 Revisión de equilibrio y ambigüedades resueltas
| Problema detectado en la propuesta | Decisión |
|---|---|
| "La bola vuelve a salir desde el centro", pero el centro tiene ladrillos | Saca quien pierde el punto (3.5) |
| "El poder cae hacia uno de los jugadores": ¿cuál? | Hacia el último que tocó la bola (3.6) |
| ¿Los proyectiles chocan con los ladrillos? Si chocasen, al principio los poderes no servirían de nada | Atraviesan (3.7) |
| Un proyectil a 1 celda/tick es demasiado fácil de esquivar | 2 celdas/tick (3.7) |
| Con 2 poderes, ¿cuál se dispara? | FIFO (3.7) |
| ¿Los efectos iguales se acumulan? | Se reinicia la duración (3.8) |
| El escudo podría guardarse para siempre | Máximo 10 s activo (3.7) |
| La bola en diagonal no llega a la mitad de las celdas | Mirar los vecinos ortogonales (3.4) |
| Partida lenta si el muro es grueso | 5 filas al 75%, pero hay que **ajustarlo en la Fase 1** con el modo local |
| Rebote con la plataforma de 1 celda | Cuenta como centro (3.4) |
| No había empate en el ranking | +1 cada uno (3.10) |

---

### 3.12 Ajustes de equilibrio tras la Fase 1 (simulación de 200 partidas por configuración)
Bots que siguen la bola con 300 ms de reacción:

| Configuración | Duración media | Primer gol | Goles | Poderes recogidos |
|---|---|---|---|---|
| Bola 1 celda/tick (diseño original) | 17-28 s | 5 s | 5 | 0,5 |
| Bola 2 de cada 3 ticks | 20-23 s | 5 s | 5 | 0,5 |
| **Bola 1 de cada 2 ticks + 50% de poder** | **85-133 s** | **15-58 s** | **5-6** | **1,8-2,7** |

Cambios aplicados:
- **La bola se mueve 1 de cada 2 ticks** (5 celdas/s) y en el **último minuto acelera** a todos los ticks (muerte súbita).
- **Probabilidad de poder: 50%** (antes 30%). Los bots no intentan cogerlos, así que una persona recogerá más.

---

## 4. Base de datos (Supabase / PostgreSQL)

```sql
profiles (
  id uuid PK → auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL CHECK (char_length BETWEEN 3 AND 16),
  points int DEFAULT 0, wins int DEFAULT 0, losses int DEFAULT 0, draws int DEFAULT 0,
  created_at timestamptz DEFAULT now()
)
-- trigger AFTER INSERT ON auth.users → crea el perfil con el username de raw_user_meta_data

games (
  id uuid PK DEFAULT gen_random_uuid(),
  player_a uuid NOT NULL → profiles DEFAULT auth.uid(),   -- anfitrión, abajo
  player_b uuid NULL → profiles,                          -- invitado, arriba
  status text CHECK (status IN ('waiting','playing','finished')) DEFAULT 'waiting',
  seed int NOT NULL,
  board smallint[],          -- checkpoint de la matriz de ladrillos (ver 4.2)
  board_tick int DEFAULT 0,
  life_a int, life_b int, broken_a int, broken_b int,
  winner uuid NULL, end_reason text,                      -- 'ko' | 'time' | 'abandon' | 'draw'
  created_at, started_at, finished_at timestamptz
)
-- índice parcial: ON games(created_at) WHERE status = 'waiting'

VIEW ranking (security_invoker) → username, points, wins, losses, draws, played (= wins+losses+draws)
```

### 4.1 RLS y funciones RPC
| Tabla | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | autenticados | solo el trigger | propio perfil y **solo la columna `username`** (GRANT por columna) | — |
| games | autenticados | `player_a = auth.uid()` y `status = 'waiting'` | **nadie directamente**: solo mediante RPC | el creador, si está en `waiting` (cancelar) |

**RPCs** (`SECURITY DEFINER`, `search_path` fijado, validan `auth.uid()`):
- `join_game(id)`: `UPDATE ... SET player_b = auth.uid(), status = 'playing' WHERE status = 'waiting' AND player_a <> auth.uid()`. Es **atómico**: si dos usuarios pulsan "Unirse" a la vez, solo entra uno.
- `save_board(id, idx[], vals[], tick)`: aplica un diff a `board` **elemento a elemento** (`board[i] = v`). Solo puede llamarla el anfitrión.
- `finish_game(id, winner, lifes, broken, reason)`: solo pueden llamarla los jugadores y solo si `status = 'playing'`, así que es idempotente. Actualiza la partida **y las estadísticas de los dos perfiles**.
  - *Por qué es necesaria:* con RLS, el anfitrión no puede modificar el perfil del rival. La RPC lo hace de forma controlada.

### 4.2 Cómo se guardan las partidas
- **Durante la partida**, el estado vivo está en la memoria del anfitrión y viaja por Realtime como diffs. Escribir en Postgres 10 veces por segundo sería lento e innecesario.
- **Cada 5 s** el anfitrión hace un *checkpoint*: envía a `save_board` el diff acumulado desde el anterior, y Postgres actualiza **solo esos elementos** del array `board`. Así la matriz también se modifica parcialmente en el servidor, como pide el enunciado, y sirve para reconectar.
- **Al acabar**, `finish_game` guarda el resultado. Con la `seed` se puede regenerar el tablero inicial.
- **Partidas `waiting` abandonadas:** el lobby solo muestra las de los últimos 10 minutos, y el creador la borra al salir de la página.

---

## 5. Tiempo real y protocolo

### 5.1 ⚠️ Límites de Supabase Realtime (plan gratuito) — RIESGO PRINCIPAL
Según la documentación oficial: **100 mensajes/s por proyecto** (500 en Pro), 200 clientes concurrentes y 100 uniones a canal por segundo. Si se superan, Supabase **desconecta** a los clientes. La documentación no deja claro si un broadcast cuenta una vez o una vez por cada receptor, así que calculo el peor caso.

| Diseño | Mensajes/s por partida (peor caso) | Partidas simultáneas con 100 msg/s |
|---|---|---|
| Diff cada tick (10 Hz) + inputs | ~28 | **~3** ❌ |
| Diff cada 2 ticks (5 Hz) + inputs solo al cambiar | ~14 | ~7 |
| Igual, pero contando solo los envíos | ~7 | ~14 |

En una clase de 20-30 alumnos hay entre 10 y 15 partidas a la vez. **Con el plan gratuito y 10 Hz, la demo fallaría.** Propuesta:
1. **La simulación va a 10 Hz en el anfitrión, pero la red envía a 5 Hz:** un mensaje agrupa 2 ticks de diff. El invitado **interpola** al dibujar para que se vea fluido (es código de UI, solo un `lerp`). La frecuencia de red es una constante configurable.
2. **Inputs solo cuando cambian** (pulsar o soltar una tecla), no en cada tick.
3. **Lobby con polling REST cada 3 s**, no con cambios de Postgres, porque así no gasta cuota de Realtime.
4. **Para el día de la demo:** medirlo en *Realtime Reports* durante la Fase 6 y, si hace falta, pedir a soporte un aumento del límite (la documentación dice que se puede) o activar Pro solo durante ese mes (25 $).

**Medida real (Fase 4):** unos 17 mensajes/s por partida, con el cliente WebSocket real contra un servidor simulado y bots que siguen la bola. Caben unas 5 partidas en el plan Free. Ver `docs/fase2-supabase.md`, sección 7.

### 5.2 Protocolo Phoenix (WebSocket nativo, vsn 2.0.0)
- URL: `wss://<proyecto>.supabase.co/realtime/v1/websocket?apikey=<anon>&vsn=2.0.0`
- Trama = array JSON `[join_ref, ref, topic, event, payload]`.
- **Unirse:** `[ "1", "1", "realtime:game-<uuid>", "phx_join", { config: { broadcast: { self: false, ack: false }, presence: { enabled: false }, private: false }, access_token } ]`
- **Heartbeat** cada 25 s: `[null, ref, "phoenix", "heartbeat", {}]`. Sin respuesta → reconexión.
- **Enviar:** `[join_ref, ref, topic, "broadcast", { type: "broadcast", event: "<evento>", payload: {...} }]`
- **Token renovado** → evento `access_token` en el canal.
- **Reconexión** con backoff (1 s, 2 s, 4 s… hasta 10 s) y nuevo `phx_join`.
- *Esto lo verificaré con la documentación y una prueba real al empezar la Fase 4, antes de cerrar los tests.*

### 5.3 Eventos del juego (canal `game-<uuid>`, uno por partida)
| Evento | Quién lo envía | Payload | Frecuencia |
|---|---|---|---|
| `hello` | invitado | `{ uid }` | al entrar o reconectar |
| `snap` | anfitrión | `{ t, b: base64(bricks), s: state }` | al recibir `hello` |
| `d` | anfitrión | `{ t, b: [[i,v]...], s: {...} }` (2 ticks agrupados) | 5 Hz |
| `in` | invitado | `{ d: -1\|0\|1 }` o `{ f: 1 }` | al cambiar |
| `ping` | invitado | `{}` | cada 3 s si no ha enviado nada |
| `end` | anfitrión | `{ winner, reason }` | una vez |

- **Desconexión:** si el invitado no recibe nada en 10 s, el anfitrión ha abandonado, así que el invitado llama a `finish_game` y gana. El anfitrión aplica la misma regla con los `in`/`ping` del invitado.
- **Mensajes malformados:** `protocol.js` los valida y los descarta sin romper el juego.
- **Seguridad:** canales públicos con un UUID imposible de adivinar. La limitación (la lógica la valida el cliente, así que un anfitrión tramposo podría mentir) irá documentada en el README.

---

## 6. Tests y CI/CD
- Vitest + coverage v8 con umbral **100%** (líneas, ramas, funciones y sentencias) en `src/game/**`, `src/api/**` y `src/net/**`.
- `fetch`, `WebSocket`, `localStorage` y los temporizadores se **inyectan**, así que en los tests se usan versiones falsas y `vi.useFakeTimers()`.
- Husky `pre-push` → `npm run test:ci`. GitHub Actions en cada push y PR. Build de Vercel: `npm run test:ci && vite build`.

---

## 7. Decisiones pendientes (para el alumno)
1. Nombre del juego.
2. Idioma del README (castellano / valenciano).
3. Idioma de los identificadores del código (propuesta: **inglés en el código, comentarios en castellano**).
4. ¿Aceptas los cambios de reglas de la sección 3.11?
5. ¿Aceptas la estrategia de red de la sección 5.1 (5 Hz + interpolación) y tener previsto el plan B para la demo?
