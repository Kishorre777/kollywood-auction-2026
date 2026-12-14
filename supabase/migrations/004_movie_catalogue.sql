-- 004: Movie catalogue, tiers, and per-room randomized order.
-- Existing historical rows remain in place and inactive by default.

ALTER TABLE public.movies
    ADD COLUMN IF NOT EXISTS auction_tier text,
    ADD COLUMN IF NOT EXISTS auction_category text,
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT false;

ALTER TABLE public.movies
    DROP CONSTRAINT IF EXISTS movies_year_check;
ALTER TABLE public.movies
    ADD CONSTRAINT movies_year_check CHECK (year BETWEEN 2006 AND 2026);

ALTER TABLE public.movies
    DROP CONSTRAINT IF EXISTS movies_auction_tier_check;
ALTER TABLE public.movies
    ADD CONSTRAINT movies_auction_tier_check
    CHECK (auction_tier IS NULL OR auction_tier IN ('Tier A', 'Tier B', 'Tier C'));

ALTER TABLE public.movies
    DROP CONSTRAINT IF EXISTS movies_auction_category_check;
ALTER TABLE public.movies
    ADD CONSTRAINT movies_auction_category_check
    CHECK (
        auction_category IS NULL
        OR auction_category IN (
            'Blockbuster / Major Hit',
            'Critically Acclaimed / Cult / Underperformed',
            'Flop / Poorly Received'
        )
    );

ALTER TABLE public.movies
    DROP CONSTRAINT IF EXISTS movies_active_catalogue_check;
ALTER TABLE public.movies
    ADD CONSTRAINT movies_active_catalogue_check
    CHECK (
        NOT is_active
        OR (
            year BETWEEN 2007 AND 2026
            AND auction_tier IS NOT NULL
            AND auction_category IS NOT NULL
        )
    );

-- Store a stable random position for every movie within each new room.
ALTER TABLE public.room_movies
    ADD COLUMN IF NOT EXISTS auction_order integer;

ALTER TABLE public.room_movies
    DROP CONSTRAINT IF EXISTS room_movies_auction_order_check;
ALTER TABLE public.room_movies
    ADD CONSTRAINT room_movies_auction_order_check
    CHECK (auction_order IS NULL OR auction_order >= 1);

CREATE UNIQUE INDEX IF NOT EXISTS room_movies_room_auction_order_uidx
    ON public.room_movies(room_id, auction_order)
    WHERE auction_order IS NOT NULL;

CREATE INDEX IF NOT EXISTS movies_active_year_idx
    ON public.movies(is_active, year);

-- Keep the original authentication and room setup behaviour.
CREATE OR REPLACE FUNCTION public.create_room(
    p_name text,
    p_house text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text;
    v_room uuid;
    v_user uuid := auth.uid();
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Sign in required';
    END IF;

    IF COALESCE(TRIM(p_name), '') = ''
       OR COALESCE(TRIM(p_house), '') = '' THEN
        RAISE EXCEPTION 'Name and production house are required';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.movies WHERE is_active = true) THEN
        RAISE EXCEPTION 'Movie catalogue is not ready';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.players p
        JOIN public.rooms r ON r.id = p.room_id
        WHERE p.user_id = v_user AND r.status <> 'finished'
    ) THEN
        RAISE EXCEPTION 'Already in an active room';
    END IF;

    LOOP
        v_code := UPPER(
            SUBSTR(ENCODE(extensions.gen_random_bytes(5), 'hex'), 1, 6)
        );
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public.rooms WHERE code = v_code
        );
    END LOOP;

    INSERT INTO public.rooms(code, host_id)
    VALUES(v_code, v_user)
    RETURNING id INTO v_room;

    INSERT INTO public.players(room_id, user_id, display_name, house_name)
    VALUES(v_room, v_user, LEFT(TRIM(p_name), 30), LEFT(TRIM(p_house), 40));

    INSERT INTO public.auction_state(room_id)
    VALUES(v_room);

    WITH shuffled_movies AS (
        SELECT
            id,
            auction_tier,
            auction_category,
            ROW_NUMBER() OVER (ORDER BY random())::integer AS lot_order
        FROM public.movies
        WHERE is_active = true
    )
    INSERT INTO public.room_movies(
        room_id, movie_id, category, base_price, auction_order
    )
    SELECT
        v_room,
        id,
        auction_category,
        CASE auction_tier
            WHEN 'Tier A' THEN 5
            WHEN 'Tier B' THEN 3
            WHEN 'Tier C' THEN 1
        END,
        lot_order
    FROM shuffled_movies;

    RETURN v_code;
END;
$$;
