# Kollywood Auction 2026

A starter implementation for a Tamil-cinema fantasy auction. It includes a responsive local demo UI and a Supabase database foundation.

## Important status / limitations

This ZIP is a **starter prototype**, not a verified production multiplayer service. The browser demo stores its activity in local React state; different devices do not share bids yet. Supabase SQL currently provides room creation, joining and bid RPC foundations, but host auction lifecycle RPCs, realtime subscriptions, presence, full round management, and complete security review still need implementation and testing.

The included movie catalogue has **50 starter titles**, not 300. Titles, release years, categories and game ratings should be reviewed before a real game. No cast/director/poster metadata is fabricated.

## Requirements

- Node.js 20 LTS or newer
- A Supabase account (free tier can be used for initial testing)
- A terminal (PowerShell on Windows is fine)

## Run the local demo

1. Extract the ZIP.
2. Open the `kollywood-auction-2026` folder in VS Code.
3. Install Node.js if it is not installed.
4. In VS Code choose Terminal → New Terminal.
5. Run:

   ```bash
   npm install
   npm run dev
   ```

6. Open http://localhost:3000

The local demo lets you explore the interface. It is not yet multiplayer.

## Connect Supabase (database foundation)

1. Create a project at https://supabase.com.
2. In Supabase, open SQL Editor.
3. Run these files in order:
   - `supabase/migrations/001_schema.sql`
   - `supabase/migrations/002_security.sql`
   - `supabase/migrations/003_functions.sql`
   - `supabase/seed/movies.seed.sql`
4. In Project Settings → API, copy the Project URL and anon/public key.
5. Copy `.env.example` to `.env.local`, then fill in the two values.
6. Restart `npm run dev`.

**Do not put a Supabase service-role key in frontend environment variables or commit it to Git.**

## Next development tasks

- Implement Supabase anonymous sign-in in the client.
- Add complete host-only RPCs: start/pause/resume/skip/close lot, edit category and base price, round 2, finish.
- Add server-authoritative lot closing/timer advancement and test concurrent bids.
- Add realtime subscriptions and reconnect resync.
- Add complete 300-title verified Tamil movie catalogue (15 per year, 2006–2025).
- Add roster reservation logic based on the lowest available base price and ensure a player can still fill 15 slots.
- Add scoring attributes, history, leaderboard and tests.
- Perform RLS/security review before inviting friends.
- Deploy to Vercel only after live multiplayer tests.

## Deploy later

Push the project to a private GitHub repository, import it into Vercel, set the same `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` environment variables, and deploy. Configure Supabase Auth redirect URLs for the deployed domain when anonymous auth is added.

## Game defaults

- 10 production houses
- ₹150 crore starting budget
- 15 movie slots per house
- ₹0.5 crore bid increment
- 20-second bid timer (to be connected to server auction state)
- Suggested base prices: Iconic ₹8 Cr, Big Blockbuster ₹6 Cr, Popular Hit ₹4 Cr, Critically Acclaimed ₹3 Cr, Cult / Underrated ₹2 Cr, Other ₹1 Cr

All ratings and category labels are game configuration, not official industry measurements.
