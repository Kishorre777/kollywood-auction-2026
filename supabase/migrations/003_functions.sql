
-- 1. CREATE ROOM
create or replace function public.create_room(
  p_name text,
  p_house text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_room uuid;
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Sign in required';
  end if;

  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_house), '') = '' then
    raise exception 'Name and production house are required';
  end if;

  if exists (
    select 1 from public.players p
    join public.rooms r on r.id = p.room_id
    where p.user_id = v_user and r.status <> 'finished'
  ) then
    raise exception 'Already in an active room';
  end if;

  loop
    v_code := upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 6));
    exit when not exists (
      select 1 from public.rooms where code = v_code
    );
  end loop;

  insert into public.rooms(code, host_id)
  values(v_code, v_user)
  returning id into v_room;

  insert into public.players(room_id, user_id, display_name, house_name)
  values(v_room, v_user, left(trim(p_name), 30), left(trim(p_house), 40));

  insert into public.auction_state(room_id)
  values(v_room);

  insert into public.room_movies(room_id, movie_id, category, base_price)
  select
    v_room,
    id,
    case
      when game_rating >= 94 then 'Iconic'
      when game_rating >= 88 then 'Big Blockbuster'
      when game_rating >= 82 then 'Critically Acclaimed'
      else 'Other'
    end,
    case
      when game_rating >= 94 then 8
      when game_rating >= 88 then 6
      when game_rating >= 82 then 3
      else 1
    end
  from public.movies;

  return v_code;
end;
$$;


-- 2. JOIN ROOM
create or replace function public.join_room(
  p_code text,
  p_name text,
  p_house text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room uuid;
  v_player uuid;
  v_user uuid := auth.uid();
  v_status public.room_status;
begin
  if v_user is null then
    raise exception 'Sign in required';
  end if;

  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_house), '') = '' then
    raise exception 'Name and production house are required';
  end if;

  select id, status into v_room, v_status
  from public.rooms
  where code = upper(trim(p_code))
  for update;

  if v_room is null or v_status <> 'lobby' then
    raise exception 'Room not found or already started';
  end if;

  if exists (
    select 1 from public.players
    where room_id = v_room and user_id = v_user
  ) then
    raise exception 'You have already joined this room';
  end if;

  if exists (
    select 1 from public.players p
    join public.rooms r on r.id = p.room_id
    where p.user_id = v_user and r.status <> 'finished'
  ) then
    raise exception 'Already in an active room';
  end if;

  if (select count(*) from public.players where room_id = v_room) >= 10 then
    raise exception 'Room is full';
  end if;

  insert into public.players(room_id, user_id, display_name, house_name)
  values(v_room, v_user, left(trim(p_name), 30), left(trim(p_house), 40))
  returning id into v_player;

  return v_player;
end;
$$;


-- 3. PLACE BID
create or replace function public.place_bid(p_room_code text)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room rooms%rowtype;
  v_state auction_state%rowtype;
  v_player players%rowtype;
  v_lot room_movies%rowtype;
  v_next numeric;
  v_roster_count integer;
begin
  select * into v_room
  from public.rooms
  where code = upper(trim(p_room_code));

  if v_room.id is null then
    raise exception 'Room not found';
  end if;

  if v_room.status <> 'live' then
    raise exception 'Auction is not live';
  end if;

  select * into v_state
  from public.auction_state
  where room_id = v_room.id
  for update;

  if not found then
    raise exception 'Auction state not found';
  end if;

  select * into v_player
  from public.players
  where room_id = v_room.id
    and user_id = auth.uid();

  if v_player.id is null then
    raise exception 'You are not in this room';
  end if;

  if v_state.current_room_movie_id is null
     or v_state.ends_at is null
     or v_state.ends_at <= now() then
    raise exception 'No active lot or bidding time has expired';
  end if;

  select * into v_lot
  from public.room_movies
  where id = v_state.current_room_movie_id
    and room_id = v_room.id
    and status = 'live';

  if v_lot.id is null then
    raise exception 'Lot is closed';
  end if;

  v_roster_count := (
    select count(*) from public.portfolios
    where player_id = v_player.id
  );

  if v_roster_count >= 15 then
    raise exception 'Roster is full';
  end if;

  v_next := case
    when v_state.current_bid = 0 then v_lot.base_price
    else v_state.current_bid + v_state.increment
  end;

  if v_player.budget < v_next then
    raise exception 'Insufficient budget';
  end if;

  if v_player.budget - v_next < (14 - v_roster_count) * 1 then
    raise exception 'Reserve budget required for remaining roster slots';
  end if;

  update public.auction_state
  set
    current_bid = v_next,
    current_bidder = v_player.id,
    ends_at = now() + make_interval(secs => timer_seconds)
  where room_id = v_room.id;

  insert into public.bids(room_id, room_movie_id, player_id, amount)
  values(v_room.id, v_lot.id, v_player.id, v_next);

  return v_next;
end;
$$;


-- 4. CONTROL WHO CAN EXECUTE THESE FUNCTIONS
revoke all on function public.create_room(text,text) from public;
revoke all on function public.join_room(text,text,text) from public;
revoke all on function public.place_bid(text) from public;

grant execute on function public.create_room(text,text) to authenticated;
grant execute on function public.join_room(text,text,text) to authenticated;
grant execute on function public.place_bid(text) to authenticated;
