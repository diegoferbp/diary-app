-- =============================================
-- DIARIO INTELIGENTE — Schema de Supabase
-- Ejecutar en: Supabase > SQL Editor > New query
-- =============================================

-- Tabla de entradas del diario
create table entries (
  id               uuid        default gen_random_uuid() primary key,
  user_id          uuid        references auth.users(id) on delete cascade not null,
  content          text        not null,
  mood_score       integer     check (mood_score >= 1 and mood_score <= 10),
  themes           text[],
  emotional_tone   text,
  claude_response  text,
  reflection_question text,
  created_at       timestamptz default now() not null
);

-- Índice para consultas por usuario
create index entries_user_id_idx on entries(user_id, created_at desc);

-- =============================================
-- Row Level Security (RLS)
-- Cada usuario SOLO puede ver y crear sus propias entradas
-- =============================================
alter table entries enable row level security;

create policy "read_own_entries" on entries
  for select using (auth.uid() = user_id);

create policy "insert_own_entries" on entries
  for insert with check (auth.uid() = user_id);

create policy "delete_own_entries" on entries
  for delete using (auth.uid() = user_id);
