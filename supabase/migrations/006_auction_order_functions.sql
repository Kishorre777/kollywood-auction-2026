
CREATE OR REPLACE FUNCTION public.advance_to_next_lot(p_room_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_room public.rooms%rowtype;
  v_state public.auction_state%rowtype;
  v_next public.room_movies%rowtype;
BEGIN
  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = upper(trim(p_room_code))
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.status <> 'live' THEN
    RAISE EXCEPTION 'Auction is not live';
  END IF;

  SELECT * INTO v_state
  FROM public.auction_state
  WHERE room_id = v_room.id
  FOR UPDATE;

  IF v_state.phase <> 'result'
     OR v_state.result_until IS NULL
     OR v_state.result_until > now() THEN
    RAISE EXCEPTION 'Result announcement is still active';
  END IF;

  SELECT * INTO v_next
  FROM public.room_movies
  WHERE room_id = v_room.id
    AND status = 'available'
  ORDER BY auction_order ASC
  LIMIT 1
  FOR UPDATE;

  IF v_next.id IS NOT NULL THEN
    UPDATE public.room_movies
    SET status = 'live'
    WHERE id = v_next.id;

    UPDATE public.auction_state
    SET current_room_movie_id = v_next.id,
        current_bid = 0,
        current_bidder = NULL,
        ends_at = now() + make_interval(secs => timer_seconds),
        phase = 'bidding',
        result_status = NULL,
        result_player_id = NULL,
        result_price = NULL,
        result_until = NULL
    WHERE room_id = v_room.id;

  ELSE
    UPDATE public.auction_state
    SET current_room_movie_id = NULL,
        current_bid = 0,
        current_bidder = NULL,
        ends_at = NULL,
        phase = 'finished',
        result_until = NULL
    WHERE room_id = v_room.id;

    UPDATE public.rooms
    SET status = 'finished'
    WHERE id = v_room.id;
  END IF;
END;
$function$;


CREATE OR REPLACE FUNCTION public.start_auction(
  p_code text,
  p_timer_seconds integer DEFAULT 20
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_room public.rooms%rowtype;
  v_lot public.room_movies%rowtype;
BEGIN
  SELECT * INTO v_room
  FROM public.rooms
  WHERE code = upper(trim(p_code))
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the host can start the auction';
  END IF;

  IF v_room.status <> 'lobby' THEN
    RAISE EXCEPTION 'Auction cannot be started in this room';
  END IF;

  IF p_timer_seconds < 5 OR p_timer_seconds > 300 THEN
    RAISE EXCEPTION 'Timer must be between 5 and 300 seconds';
  END IF;

  SELECT * INTO v_lot
  FROM public.room_movies
  WHERE room_id = v_room.id
    AND status = 'available'
  ORDER BY auction_order ASC
  LIMIT 1
  FOR UPDATE;

  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION 'No movies available';
  END IF;

  UPDATE public.room_movies
  SET status = 'live'
  WHERE id = v_lot.id;

  UPDATE public.auction_state
  SET
    current_room_movie_id = v_lot.id,
    current_bid = 0,
    current_bidder = NULL,
    timer_seconds = p_timer_seconds,
    ends_at = now() + make_interval(secs => p_timer_seconds)
  WHERE room_id = v_room.id;

  UPDATE public.rooms
  SET status = 'live'
  WHERE id = v_room.id;
END;
$function$;
