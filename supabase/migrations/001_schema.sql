create extension if not exists pgcrypto;
create type public.room_status as enum ('lobby','live','paused','sold_break','round2','finished');
create type public.lot_status as enum ('available','live','sold','unsold');
create table public.rooms (
 id uuid primary key default gen_random_uuid(),
 code text not null unique check (length(code)=6),
 host_id uuid not null,
 status public.room_status not null default 'lobby',
 created_at timestamptz not null default now()
);
create table public.players (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id) on delete cascade,
 user_id uuid not null,
 display_name text not null,
 house_name text not null,
 budget numeric(8,2) not null default 150 check (budget>=0),
 created_at timestamptz not null default now(),
 unique(room_id,user_id),
 unique(room_id,id)
);
create table public.movies (
 id text primary key,
 title text not null,
 year int not null check(year between 2006 and 2025),
 genre text not null default 'TBA',
 game_rating int not null default 70 check(game_rating between 1 and 100)
);
create table public.room_movies (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id) on delete cascade,
 movie_id text not null references public.movies(id),
 category text not null default 'Other',
 base_price numeric(8,2) not null default 1 check(base_price>0),
 status public.lot_status not null default 'available',
 sale_price numeric(8,2),
 sold_to uuid references public.players(id),
 unique(room_id,movie_id)
);
create table public.auction_state (
 room_id uuid primary key references public.rooms(id) on delete cascade,
 current_room_movie_id uuid references public.room_movies(id),
 current_bid numeric(8,2) not null default 0,
 current_bidder uuid references public.players(id),
 increment numeric(5,2) not null default 0.5,
 timer_seconds int not null default 20,
 ends_at timestamptz,
 round int not null default 1
);
create table public.bids (
 id bigint generated always as identity primary key,
 room_id uuid not null references public.rooms(id) on delete cascade,
 room_movie_id uuid not null references public.room_movies(id),
 player_id uuid not null references public.players(id),
 amount numeric(8,2) not null,
 created_at timestamptz not null default now()
);
create table public.portfolios (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id) on delete cascade,
 room_movie_id uuid not null unique references public.room_movies(id),
 player_id uuid not null references public.players(id),
 price numeric(8,2) not null,
 created_at timestamptz not null default now()
);
create index on public.players(room_id);
create index on public.room_movies(room_id,status);
create index on public.bids(room_id,created_at desc);
