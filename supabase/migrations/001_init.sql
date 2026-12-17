-- =====================================================================
-- Ladrillazo · Migración inicial
-- Tablas, seguridad (RLS), trigger de perfiles, vista de ranking y RPCs.
-- Se ejecuta entera en el SQL Editor de Supabase (es idempotente en lo posible).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLAS
-- ---------------------------------------------------------------------

-- Perfil público de cada usuario (auth.users es la tabla interna de Supabase Auth).
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null
             check (char_length(username) between 3 and 16 and username ~ '^[A-Za-z0-9_]+$'),
  points     int not null default 0,
  wins       int not null default 0,
  losses     int not null default 0,
  draws      int not null default 0,
  created_at timestamptz not null default now()
);

-- Nombre único sin distinguir mayúsculas ("Pepe" y "pepe" son el mismo).
create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));

-- Partidas. El estado "vivo" viaja por Realtime; aquí se guardan los datos
-- de la partida, checkpoints de la matriz de ladrillos y el resultado final.
create table if not exists public.games (
  id          uuid primary key default gen_random_uuid(),
  player_a    uuid not null default auth.uid()
              constraint games_player_a_fkey references public.profiles (id) on delete cascade,
  player_b    uuid
              constraint games_player_b_fkey references public.profiles (id) on delete cascade,
  status      text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  seed        int not null,                 -- semilla del RNG: regenera el tablero inicial
  board       smallint[],                   -- checkpoint de la matriz (15*21 = 315 celdas)
  board_tick  int not null default 0,       -- tick del último checkpoint
  life_a      int,
  life_b      int,
  broken_a    int,
  broken_b    int,
  winner      uuid constraint games_winner_fkey references public.profiles (id) on delete set null,
  end_reason  text check (end_reason in ('ko', 'time', 'draw', 'abandon')),
  created_at  timestamptz not null default now(),
  started_at  timestamptz,
  finished_at timestamptz,
  constraint games_different_players check (player_b is null or player_b <> player_a)
);

-- El lobby solo consulta partidas en espera: índice parcial para que sea rápido.
create index if not exists games_waiting_idx on public.games (created_at desc) where status = 'waiting';

-- ---------------------------------------------------------------------
-- 2. TRIGGER: crear el perfil al registrarse
-- El username llega en los metadatos del registro (data.username).
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 3. SEGURIDAD: RLS + privilegios por columna
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.games    enable row level security;

-- Los anónimos no tocan las tablas (solo pueden usar username_available).
revoke all on public.profiles from anon;
revoke all on public.games    from anon;

-- Permiso de lectura explícito para los usuarios con sesión: no depende de la
-- opción "Grant API access to new tables automatically" del proyecto.
-- (RLS decide después QUÉ filas se ven.)
grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
grant select on public.games    to authenticated;

-- PROFILES: todos los usuarios autenticados ven los perfiles (ranking, rivales).
drop policy if exists "perfiles visibles" on public.profiles;
create policy "perfiles visibles" on public.profiles
  for select to authenticated using (true);

-- Cada uno solo puede modificar SU perfil...
drop policy if exists "editar mi perfil" on public.profiles;
create policy "editar mi perfil" on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ...y solo la columna username: los puntos solo cambian mediante finish_game().
revoke insert, update, delete on public.profiles from authenticated;
grant update (username) on public.profiles to authenticated;

-- GAMES: todos los autenticados ven las partidas (lobby).
drop policy if exists "partidas visibles" on public.games;
create policy "partidas visibles" on public.games
  for select to authenticated using (true);

-- Crear partida: solo como jugador A y solo indicando la semilla
-- (el resto de columnas toman su valor por defecto).
drop policy if exists "crear mi partida" on public.games;
create policy "crear mi partida" on public.games
  for insert to authenticated
  with check (player_a = auth.uid() and status = 'waiting' and player_b is null);

-- Cancelar: solo el creador y solo mientras nadie se ha unido.
drop policy if exists "cancelar mi partida" on public.games;
create policy "cancelar mi partida" on public.games
  for delete to authenticated
  using (player_a = auth.uid() and status = 'waiting');

-- No hay política de UPDATE: las partidas solo se modifican con las RPC de abajo.
revoke insert, update, delete on public.games from authenticated;
grant insert (seed) on public.games to authenticated;
grant delete on public.games to authenticated;

-- ---------------------------------------------------------------------
-- 4. VISTA DE RANKING
-- security_invoker: la vista respeta el RLS del usuario que la consulta.
-- ---------------------------------------------------------------------
create or replace view public.ranking with (security_invoker = true) as
  select id, username, points, wins, losses, draws,
         wins + losses + draws as played
  from public.profiles
  order by points desc, wins desc, username;

revoke all on public.ranking from anon;
grant select on public.ranking to authenticated;

-- ---------------------------------------------------------------------
-- 5. FUNCIONES RPC
-- SECURITY DEFINER: se ejecutan con permisos del dueño (saltan el RLS),
-- por eso cada una valida a mano quién la llama (auth.uid()).
-- search_path vacío: evita que alguien "suplante" tablas con otro esquema.
-- ---------------------------------------------------------------------

-- ¿Está libre un nombre de usuario? (se usa en el registro, sin sesión)
create or replace function public.username_available(p_username text)
returns boolean
language sql stable
security definer set search_path = ''
as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(p_username));
$$;

-- Unirse a una partida. Es ATÓMICO: el UPDATE solo afecta a la fila si sigue
-- en 'waiting', así que si dos usuarios se unen a la vez, solo entra uno.
create or replace function public.join_game(p_game uuid)
returns public.games
language plpgsql
security definer set search_path = ''
as $$
declare
  g public.games;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  update public.games
     set player_b = auth.uid(), status = 'playing', started_at = now()
   where id = p_game and status = 'waiting' and player_a <> auth.uid()
  returning * into g;

  if g.id is null then
    raise exception 'La partida ya no está disponible';
  end if;
  return g;
end;
$$;

-- Checkpoint de la matriz: aplica un diff [(índice, valor)] sobre el array.
-- Solo el anfitrión (player_a) y solo si la partida está en juego.
-- Si llega un checkpoint más antiguo que el guardado, se ignora.
create or replace function public.save_board(p_game uuid, p_idx int[], p_vals smallint[], p_tick int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  g public.games;
  b smallint[];
begin
  select * into g from public.games where id = p_game for update;

  if g.id is null or g.player_a <> auth.uid() or g.status <> 'playing' then
    raise exception 'No permitido';
  end if;
  if coalesce(array_length(p_idx, 1), 0) <> coalesce(array_length(p_vals, 1), 0) then
    raise exception 'Índices y valores no coinciden';
  end if;
  if p_tick < g.board_tick then
    return;
  end if;

  b := coalesce(g.board, array_fill(0::smallint, array[315]));
  for i in 1 .. coalesce(array_length(p_idx, 1), 0) loop
    b[p_idx[i] + 1] := p_vals[i];   -- los arrays de SQL empiezan en 1
  end loop;

  update public.games set board = b, board_tick = p_tick where id = p_game;
end;
$$;

-- Fin de partida: guarda el resultado y actualiza las estadísticas de AMBOS perfiles.
-- Con RLS, un jugador no puede modificar el perfil del rival: por eso es una RPC.
-- Idempotente: si ya estaba terminada, devuelve la partida sin tocar nada.
create or replace function public.finish_game(
  p_game uuid,
  p_winner text,        -- 'A', 'B' o null (empate)
  p_life_a int, p_life_b int,
  p_broken_a int, p_broken_b int,
  p_reason text
)
returns public.games
language plpgsql
security definer set search_path = ''
as $$
declare
  g public.games;
  winner_id uuid;
  loser_id uuid;
begin
  select * into g from public.games where id = p_game for update;

  if g.id is null or auth.uid() is null or auth.uid() not in (g.player_a, g.player_b) then
    raise exception 'No permitido';
  end if;
  if g.status = 'finished' then
    return g;
  end if;
  if g.status <> 'playing' then
    raise exception 'La partida no ha empezado';
  end if;

  winner_id := case p_winner when 'A' then g.player_a when 'B' then g.player_b else null end;
  loser_id  := case p_winner when 'A' then g.player_b when 'B' then g.player_a else null end;

  update public.games
     set status = 'finished', winner = winner_id, end_reason = p_reason,
         life_a = p_life_a, life_b = p_life_b,
         broken_a = p_broken_a, broken_b = p_broken_b,
         finished_at = now()
   where id = p_game
  returning * into g;

  if winner_id is null then
    update public.profiles set draws = draws + 1, points = points + 1
     where id in (g.player_a, g.player_b);
  else
    update public.profiles set wins = wins + 1, points = points + 3 where id = winner_id;
    update public.profiles set losses = losses + 1 where id = loser_id;
  end if;

  return g;
end;
$$;

-- Permisos de ejecución: por defecto PUBLIC (y en Supabase también anon y
-- authenticated) pueden ejecutar cualquier función; se quita todo y se da solo lo necesario.
revoke execute on function public.username_available(text) from public, anon, authenticated;
revoke execute on function public.join_game(uuid) from public, anon, authenticated;
revoke execute on function public.save_board(uuid, int[], smallint[], int) from public, anon, authenticated;
revoke execute on function public.finish_game(uuid, text, int, int, int, int, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

grant execute on function public.username_available(text) to anon, authenticated;
grant execute on function public.join_game(uuid) to authenticated;
grant execute on function public.save_board(uuid, int[], smallint[], int) to authenticated;
grant execute on function public.finish_game(uuid, text, int, int, int, int, text) to authenticated;
