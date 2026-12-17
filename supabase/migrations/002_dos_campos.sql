-- =====================================================================
-- Ladrillazo · Migración 002: un campo para cada jugador
-- - Nuevo motivo de victoria: 'clear' (romper todos tus ladrillos).
-- - La matriz pasa a tener los dos campos seguidos: 2 × (13 × 20) = 520 celdas.
-- Se ejecuta DESPUÉS de 001_init.sql. Se puede ejecutar varias veces.
-- =====================================================================

-- 1. Motivo de fin de partida: se añade 'clear'.
alter table public.games drop constraint if exists games_end_reason_check;
alter table public.games add constraint games_end_reason_check
  check (end_reason in ('ko', 'clear', 'time', 'draw', 'abandon'));

comment on column public.games.board is
  'Checkpoint de la matriz: campo de A (celdas 0-259) y campo de B (260-519)';

-- 2. Checkpoint de la matriz con el nuevo tamaño (520 celdas).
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

  b := coalesce(g.board, array_fill(0::smallint, array[520]));
  for i in 1 .. coalesce(array_length(p_idx, 1), 0) loop
    b[p_idx[i] + 1] := p_vals[i];   -- los arrays de SQL empiezan en 1
  end loop;

  update public.games set board = b, board_tick = p_tick where id = p_game;
end;
$$;

-- Los permisos se mantienen al reemplazar la función, pero se repiten por claridad.
revoke execute on function public.save_board(uuid, int[], smallint[], int) from public, anon, authenticated;
grant execute on function public.save_board(uuid, int[], smallint[], int) to authenticated;
