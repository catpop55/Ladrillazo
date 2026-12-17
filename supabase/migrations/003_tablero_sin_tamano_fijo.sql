-- =====================================================================
-- Ladrillazo · Migración 003: el checkpoint no depende del tamaño del tablero
-- Antes, save_board creaba el array con un tamaño fijo (315, luego 520).
-- Ahora lo crea con el tamaño que manda el juego (el índice más alto + 1),
-- así se puede cambiar el tamaño de los campos sin tocar la base de datos.
-- Se ejecuta DESPUÉS de 001 y 002. Se puede ejecutar varias veces.
-- =====================================================================

comment on column public.games.board is
  'Checkpoint de la matriz: campo de A y después campo de B (2 × COLS × ROWS celdas)';

create or replace function public.save_board(p_game uuid, p_idx int[], p_vals smallint[], p_tick int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  g public.games;
  b smallint[];
  size int;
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

  -- Primer checkpoint: array de ceros tan grande como el índice más alto recibido.
  -- (El anfitrión siempre manda primero el tablero completo.)
  size := coalesce((select max(i) from unnest(p_idx) as i), -1) + 1;
  b := coalesce(g.board, array_fill(0::smallint, array[size]));
  for i in 1 .. coalesce(array_length(p_idx, 1), 0) loop
    b[p_idx[i] + 1] := p_vals[i];   -- los arrays de SQL empiezan en 1
  end loop;

  update public.games set board = b, board_tick = p_tick where id = p_game;
end;
$$;

revoke execute on function public.save_board(uuid, int[], smallint[], int) from public, anon, authenticated;
grant execute on function public.save_board(uuid, int[], smallint[], int) to authenticated;
