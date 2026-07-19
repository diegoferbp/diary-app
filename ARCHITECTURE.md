# Architecture — Smart Diary

## Overview

Personal journaling web app with AI-powered emotional analysis. The user writes entries in natural language and Claude analyzes them to extract mood, recurring themes, and a reflection question. The user's history is used as context in each analysis, creating an experience that "remembers" the user without needing fine-tuning.

---

## Tech stack

| Layer | Technology | Role | Cost |
|------|-----------|-----|-------|
| Frontend | Next.js 14 (Pages Router) | UI + routing | Free (Vercel) |
| API | Next.js API Routes | Serverless endpoints | Free (Vercel) |
| Database | Supabase (PostgreSQL) | Entry persistence | Free up to 500 MB |
| Authentication | Supabase Auth | JWT + user management | Free up to 50K users |
| AI | Anthropic Claude Sonnet 4.6 | Emotional analysis | Pay-per-use |
| Hosting | Vercel | Frontend + serverless deploy | Free |

---

## Component diagram

```
┌─────────────────────────────────────────────────────────┐
│                         CLIENT                          │
│                    (Browser / App)                      │
│                                                         │
│  ┌─────────────┐        ┌──────────────────────────┐   │
│  │  index.js   │        │       diary.js            │   │
│  │             │        │                          │   │
│  │  Login      │──────► │  MoodOrb  EntryForm      │   │
│  │  Sign up    │  auth  │  Analysis  EntryHistory  │   │
│  └─────────────┘        └──────────┬───────────────┘   │
│                                    │                    │
└────────────────────────────────────┼────────────────────┘
                                     │
              ┌──────────────────────┤
              │                      │
              │ fetch POST           │ supabase client
              │ + Bearer JWT         │ (SELECT entries)
              ▼                      ▼
┌─────────────────────┐   ┌──────────────────────────┐
│  NEXT.JS API ROUTE  │   │      SUPABASE            │
│  /api/analyze       │   │                          │
│                     │   │  Auth  ──►  JWT tokens   │
│  1. Validates JWT   │◄──│                          │
│  2. Fetches context │   │  DB (PostgreSQL)          │
│  3. Calls Claude    │──►│   └── entries (RLS)      │
│  4. Saves entry     │──►│                          │
│  5. Returns analysis│   └──────────────────────────┘
└────────┬────────────┘
         │
         │ HTTPS + x-api-key
         ▼
┌──────────────────────┐
│   ANTHROPIC API      │
│   claude-sonnet-4-6  │
│                      │
│  Input:              │
│  - Today's entry     │
│  - Historical context│
│                      │
│  Output (JSON):      │
│  - mood_score        │
│  - themes[]          │
│  - emotional_tone    │
│  - claude_response   │
│  - reflection_question│
└──────────────────────┘
```

---

## Data flow — Entry analysis

```
User writes an entry
        │
        ▼
[diary.js] Gets JWT from the active session (Supabase)
        │
        ▼
[diary.js] POST /api/analyze
           headers: { Authorization: "Bearer <JWT>" }
           body:    { entry: "user text" }
        │
        ▼
[/api/analyze] Validates JWT with Supabase Service Role Key
        │
        ├── Invalid JWT ──► 401 Unauthorized
        │
        ▼
[/api/analyze] Fetches the user's last 5 entries
               (context for Claude — layered memory)
        │
        ▼
[/api/analyze] Builds prompt with entry + historical context
        │
        ▼
[Anthropic API] Processes and returns structured JSON
        │
        ▼
[/api/analyze] Saves entry + analysis to Supabase
        │
        ▼
[diary.js] Shows analysis in the UI + updates the entry list
```

---

## Security model

### Key separation

```
┌──────────────────┬───────────────────────────────────────┐
│ Variable         │ Where it lives                        │
├──────────────────┼───────────────────────────────────────┤
│ SUPABASE_URL     │ Client + Server (PUBLIC prefix)       │
│ SUPABASE_ANON_KEY│ Client + Server (PUBLIC prefix)       │
│ SERVICE_ROLE_KEY │ Server only — never sent to browser   │
│ ANTHROPIC_API_KEY│ Server only — never sent to browser   │
└──────────────────┴───────────────────────────────────────┘
```

Supabase's `anon key` is safe on the client because **Row Level Security (RLS)** filters every query by the authenticated user's JWT. The client can never read another user's data even with the key.

### Row Level Security (RLS)

```sql
-- Users can only read their own entries
create policy "read_own_entries" on entries
  for select using (auth.uid() = user_id);

-- Users can only insert with their own user_id
create policy "insert_own_entries" on entries
  for insert with check (auth.uid() = user_id);
```

### Authentication flow

Two entry paths, same result — both end with a Supabase JWT stored in the browser:

```
[User] ──► email + password ──────────────► [Supabase Auth]
                                                    │
[User] ──► "Continue with Google" ──► [Google OAuth consent]
                                                    │
                                          redirects to /auth/callback
                                          with the session in the URL
                                                    │
                                                    ▼
                                          generates signed JWT
                                                    │
                                                    ▼
                                          [Browser stores JWT]
                                                    │
                                        on every request to /api/*
                                                    │
                                                    ▼
                                          [API validates JWT]
                                          supabase.auth.getUser(token)
                                                    │
                                          extracts verified user.id
                                                    │
                                                    ▼
                                          operates only on that user_id
```

Google sign-in uses `supabase.auth.signInWithOAuth({ provider: 'google' })`, which redirects to Google, then back to `/auth/callback`. That page waits for `supabase-js` to pick up the session from the URL (via `onAuthStateChange`) before routing to `/diary`. The Google Client ID/Secret are configured in the Supabase dashboard (Authentication → Providers), not in this app's env vars — Supabase brokers the OAuth exchange itself.

---

## Database schema

```sql
table: entries
┌─────────────────────┬──────────────┬────────────────────────────┐
│ Column              │ Type         │ Description                │
├─────────────────────┼──────────────┼────────────────────────────┤
│ id                  │ uuid (PK)    │ Unique identifier          │
│ user_id             │ uuid (FK)    │ → auth.users(id)           │
│ content             │ text         │ Entry text                 │
│ mood_score          │ integer 1-10 │ Emotional state             │
│ themes              │ text[]       │ Themes detected by Claude   │
│ emotional_tone      │ text         │ Emotional tone (one word)   │
│ claude_response     │ text         │ Empathetic response         │
│ reflection_question │ text         │ Reflection question         │
│ hidden              │ boolean      │ Excluded from UI when true  │
│ created_at          │ timestamptz  │ Entry date                  │
└─────────────────────┴──────────────┴────────────────────────────┘

Index: entries(user_id, created_at DESC)
RLS:    enabled — policies based on auth.uid()
```

---

## Context management (layered memory)

Claude is stateless — it does not remember previous conversations. Context is built on every request:

```
Request to Claude
│
├── [Layer 1] Today's entry                   → full text
│
├── [Layer 2] Last 5 entries                  → compact summary per entry
│            date | mood_score | themes | first 150 chars
│
└── [Layer 3] (v2) Monthly summary generated  → condensed paragraph by Claude
             by Claude — for long history without spending tokens
```

This pattern enables deep personalization without fine-tuning or persistent model memory.

---

## File structure

```
diary-app/
│
├── lib/
│   └── supabase.js              # createClient with ANON_KEY (browser)
│
├── pages/
│   ├── _app.js                  # Global wrapper + styles
│   ├── index.js                 # Auth: login / sign up / Google OAuth
│   ├── diary.js                 # Main app
│   │                            #  - MoodOrb (visual emotional state)
│   │                            #  - EntryForm (textarea + analyze button)
│   │                            #  - AnalysisCard (Claude's result)
│   │                            #  - EntryHistory (past entries)
│   ├── auth/
│   │   └── callback.js          # Google OAuth redirect landing page
│   └── api/
│       └── analyze.js           # Serverless endpoint
│                                #  1. Validates JWT
│                                #  2. Fetches historical context
│                                #  3. Calls Anthropic API
│                                #  4. Saves to Supabase
│                                #  5. Returns analysis
│
├── styles/
│   └── globals.css              # Design tokens + CSS components
│                                # Palette: deep night + candlelight
│
├── supabase-schema.sql          # Schema + indexes + RLS
├── .env.example                 # Environment variable template
├── next.config.js
└── package.json
```

---

## Environment variables

```bash
# Supabase — public (safe to expose on client thanks to RLS)
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...

# Supabase — server only (full DB access, never to client)
SUPABASE_SERVICE_ROLE_KEY=eyJ...

# Anthropic — server only
ANTHROPIC_API_KEY=sk-ant-...
```

---

## Design decisions

**Why Next.js API Routes instead of a separate backend?**
For an MVP, putting server logic in API Routes removes the need to manage an additional server. Vercel deploys them as serverless functions, they scale automatically, and the free tier is enough for personal use.

**Why Supabase instead of Firebase?**
Supabase offers real PostgreSQL with declarative RLS in SQL, which makes security more explicit and auditable. Row Level Security is more granular than Firestore Security Rules for this kind of data model.

**Why dynamic context instead of fine-tuning?**
Anthropic doesn't offer fine-tuning for Claude. But more importantly: dynamic context is superior for this use case because it personalizes the model per user in real time, while fine-tuning would only change the model's global behavior.

**Why the last 5 entries as context?**
A balance between personalization and token cost. 5 compressed entries take up ~500 tokens, leaving plenty of room for the current entry and Claude's response within the response's 1000-token limit.

---

## Roadmap v2

- Automatic weekly summary generated by Claude (Vercel cron job)
- Mood score trend chart over time
- Export full diary as PDF
- Context layer 3: monthly summary for long history
- Daily email reminder (Resend + Vercel Cron)
- Voice mode with transcription (Whisper API)
