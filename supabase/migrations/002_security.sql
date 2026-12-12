alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.movies enable row level security;
alter table public.room_movies enable row level security;
alter table public.auction_state enable row level security;
alter table public.bids enable row level security;
alter table public.portfolios enable row level security;

-- Prototype policies: room data is readable to authenticated anonymous sessions.
-- All financial mutations must be performed through checked database functions.
create policy "authenticated read rooms" on public.rooms for select to authenticated using (true);
create policy "authenticated read players" on public.players for select to authenticated using (true);
create policy "authenticated read movies" on public.movies for select to authenticated using (true);
create policy "authenticated read room movies" on public.room_movies for select to authenticated using (true);
create policy "authenticated read auction state" on public.auction_state for select to authenticated using (true);
create policy "authenticated read bids" on public.bids for select to authenticated using (true);
create policy "authenticated read portfolios" on public.portfolios for select to authenticated using (true);
