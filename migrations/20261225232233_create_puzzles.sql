-- Find-the-name puzzles: short links, counts, and a signed-in user's own designs.
--
-- Who can do what:
--   * Nobody reads puzzles or puzzle_visits directly, except owners, who see and delete their own puzzles.
--   * Players go through the functions below. They never receive the hidden name until they have
--     guessed it, or have asked to be shown after two tries.
--   * No photo is ever stored: `hand` holds 20 joint positions and 20 finger widths as whole numbers.

create table public.puzzles (
  code         text primary key,
  owner_id     text references auth."user"(id) on delete cascade,
  name         text not null check (name ~ '^[A-Z]{1,10}$'),
  petals       text not null check (petals ~ '^[A-Z.]{12}$'),   -- the letters as drawn, clockwise from the top
  seed         bigint not null check (seed between 0 and 2147483647),
  decoys       boolean not null default false,
  hand         jsonb not null check (
    coalesce(jsonb_typeof(hand) = 'object' and jsonb_typeof(hand -> 'j') = 'array' and jsonb_typeof(hand -> 'r') = 'array', false)
    and octet_length(hand::text) < 1200
  ),
  opens        integer not null default 0,
  solves       integer not null default 0,
  best_seconds integer,
  created_at   timestamptz not null default now()
);
create index puzzles_owner_idx on public.puzzles (owner_id, created_at desc);
create index puzzles_created_idx on public.puzzles (created_at);

alter table public.puzzles enable row level security;
create policy "puzzles_select_own" on public.puzzles for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "puzzles_delete_own" on public.puzzles for delete
  to authenticated using ((select auth.uid()) = owner_id);
grant select, delete on public.puzzles to authenticated;

-- One row per browser that opened a puzzle. `visitor` is a random id made in that browser, not a person.
create table public.puzzle_visits (
  code      text not null references public.puzzles(code) on delete cascade,
  visitor   uuid not null,
  tries     integer not null default 0,
  revealed  boolean not null default false,
  opened_at timestamptz not null default now(),
  solved_at timestamptz,
  primary key (code, visitor)
);
-- No grants and no policies on purpose: only the functions below touch it.
alter table public.puzzle_visits enable row level security;

create function public.create_puzzle(p_name text, p_petals text, p_seed bigint, p_decoys boolean, p_hand jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := '23456789abcdefghjkmnpqrstuvwxyz';   -- no 0/o, 1/i/l: codes get read aloud
  bytes bytea;
  new_code text;
begin
  -- A brake on floods. The app falls back to a self-contained link when this refuses.
  if (select count(*) from public.puzzles where created_at > now() - interval '1 hour') >= 500 then
    raise exception 'Too many new puzzles right now' using errcode = 'P0001';
  end if;
  loop
    bytes := uuid_send(gen_random_uuid());
    new_code := '';
    for i in 0..7 loop
      -- bytes 6 and 8 of a random uuid carry fixed bits, so skip them
      new_code := new_code || substr(alphabet, 1 + get_byte(bytes, (array[0, 1, 2, 3, 4, 5, 9, 10])[i + 1]) % 31, 1);
    end loop;
    insert into public.puzzles (code, owner_id, name, petals, seed, decoys, hand)
      values (new_code, auth.uid(), p_name, p_petals, p_seed, coalesce(p_decoys, false), p_hand)
      on conflict (code) do nothing;
    if found then return new_code; end if;
  end loop;
end $$;

create function public.open_puzzle(p_code text, p_visitor uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.puzzles;
  v public.puzzle_visits;
begin
  select * into p from public.puzzles where code = p_code;
  if not found then return null; end if;
  -- The maker's own visits don't count.
  if p_visitor is not null and (p.owner_id is null or p.owner_id is distinct from auth.uid()) then
    insert into public.puzzle_visits (code, visitor)
      select p.code, p_visitor where p.opens < 5000
      on conflict do nothing;
    if found then
      update public.puzzles set opens = opens + 1 where code = p.code returning * into p;
    end if;
    select * into v from public.puzzle_visits where code = p.code and visitor = p_visitor;
  end if;
  return jsonb_build_object(
    'petals', p.petals, 'letters', length(p.name), 'seed', p.seed, 'decoys', p.decoys, 'hand', p.hand,
    'opens', p.opens, 'solves', p.solves, 'best_seconds', p.best_seconds,
    'tries', coalesce(v.tries, 0), 'solved', v.solved_at is not null, 'revealed', coalesce(v.revealed, false),
    'name', case when v.solved_at is not null or v.revealed then p.name end
  );
end $$;

create function public.guess_name(p_code text, p_guess text, p_visitor uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.puzzles;
  v public.puzzle_visits;
  g text := upper(regexp_replace(left(coalesce(p_guess, ''), 60), '[^A-Za-z]', '', 'g'));
  hit boolean;
  took integer;
begin
  select * into p from public.puzzles where code = p_code for update;
  if not found then return null; end if;
  hit := g = p.name;
  if p_visitor is not null and g <> '' then
    update public.puzzle_visits set tries = tries + 1, solved_at = case when hit then now() end
      where code = p.code and visitor = p_visitor and solved_at is null and not revealed
      returning * into v;
    if found and hit then
      took := greatest(1, extract(epoch from now() - v.opened_at)::integer);
      update public.puzzles set solves = solves + 1, best_seconds = least(best_seconds, took)
        where code = p.code returning * into p;
    end if;
  end if;
  return jsonb_build_object('correct', hit, 'name', case when hit then p.name end, 'tries', v.tries, 'seconds', took,
    'opens', p.opens, 'solves', p.solves, 'best_seconds', p.best_seconds);
end $$;

-- Giving up is allowed after two wrong tries, and that visit then never counts as a find.
create function public.reveal_name(p_code text, p_visitor uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.puzzle_visits set revealed = true
    where code = p_code and visitor = p_visitor and tries >= 2 and solved_at is null;
  if not found then return null; end if;
  return (select name from public.puzzles where code = p_code);
end $$;

revoke execute on function public.create_puzzle(text, text, bigint, boolean, jsonb) from public;
revoke execute on function public.open_puzzle(text, uuid) from public;
revoke execute on function public.guess_name(text, text, uuid) from public;
revoke execute on function public.reveal_name(text, uuid) from public;
grant execute on function public.create_puzzle(text, text, bigint, boolean, jsonb) to anon, authenticated;
grant execute on function public.open_puzzle(text, uuid) to anon, authenticated;
grant execute on function public.guess_name(text, text, uuid) to anon, authenticated;
grant execute on function public.reveal_name(text, uuid) to anon, authenticated;
