# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install      # install dependencies
npm run dev      # start dev server at http://localhost:3000
npm run build    # production build (next build)
npm run start    # serve the production build
```

There is no lint or test script configured in `package.json` — don't assume `npm test` or `npm run lint` exist.

Environment variables live in `.env.local` (copy from `.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`. The DB schema (`supabase-schema.sql`) must be run manually in the Supabase SQL Editor — there's no migration tooling.

## Architecture

Next.js 14 (Pages Router). Three external services do the heavy lifting: **Supabase** (Postgres DB + Auth), **Anthropic Claude** (entry analysis), **Vercel** (hosting). See `ARCHITECTURE.md` for full diagrams — the summary below covers what spans multiple files.

### Auth and security model

- `lib/supabase.js` creates a single browser Supabase client using the **anon key** — safe to expose because every table has Row Level Security scoped to `auth.uid()` (see `supabase-schema.sql`).
- Two sign-in paths, both converge on a Supabase JWT stored client-side:
  - Email/password: `pages/index.js` calls `supabase.auth.signInWithPassword` / `signUp` directly.
  - Google OAuth: `pages/index.js` calls `supabase.auth.signInWithOAuth({ provider: 'google' })`, which redirects through Google and back to `pages/auth/callback.js`. That page waits on `onAuthStateChange` (session lands in the URL asynchronously) before routing to `/diary`. Google's Client ID/Secret are configured in the Supabase dashboard (Authentication → Providers), not in this app's env vars.
- `pages/diary.js` and `pages/index.js` both gate on `supabase.auth.getSession()` in a `useEffect` and redirect (`/` ↔ `/diary`) depending on session presence — there's no shared auth guard/HOC, so any new page needs this same session check copied in.
- `pages/api/analyze.js` is the only API route. It re-validates the JWT server-side via the Supabase **service role key** (`supabase.auth.getUser(token)`) — never trust the client-supplied user id. The service role key must never reach the browser.

### Entry analysis data flow

`diary.js` → `POST /api/analyze` (JWT in `Authorization: Bearer`) → API validates JWT → fetches the user's **last 5 entries** from Supabase as compact context → builds a prompt (today's entry + historical context) → calls Claude → persists the result row to `entries` → returns analysis JSON → client prepends it to the in-memory entries list (no refetch).

This "layered context" approach (full text of today's entry + summarized history) is a deliberate substitute for fine-tuning — see the "Design decisions" section of `ARCHITECTURE.md` if extending it (a "Layer 3" monthly-summary is called out as a v2 roadmap item, not yet implemented).

### Styling

`styles/globals.css` is a single global stylesheet (no CSS modules/Tailwind) built on CSS custom properties defined in `:root` (`--bg`, `--surface`, `--accent`, etc. — "deep night + candlelight" palette). Follow the existing token variables rather than hardcoding colors when adding UI.
