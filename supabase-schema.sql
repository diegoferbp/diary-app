-- =============================================
-- SMART DIARY — Supabase Schema
-- Run in: Supabase > SQL Editor > New query
-- =============================================

-- Diary entries table
create table entries (
  id               uuid        default gen_random_uuid() primary key,
  user_id          uuid        references auth.users(id) on delete cascade not null,
  content          text        not null,
  mood_score       integer     check (mood_score >= 1 and mood_score <= 10),
  themes           text[],
  emotional_tone   text,
  claude_response  text,
  reflection_question text,
  hidden           boolean     default false not null,
  created_at       timestamptz default now() not null
);

-- Index for per-user queries
create index entries_user_id_idx on entries(user_id, created_at desc);

-- =============================================
-- Row Level Security (RLS)
-- Each user can ONLY see and create their own entries
-- =============================================
alter table entries enable row level security;

create policy "read_own_entries" on entries
  for select using (auth.uid() = user_id);

create policy "insert_own_entries" on entries
  for insert with check (auth.uid() = user_id);

create policy "delete_own_entries" on entries
  for delete using (auth.uid() = user_id);

-- =============================================
-- Migration: add `hidden` to an already-provisioned DB
-- Run this instead of the CREATE TABLE above if `entries` already exists.
-- =============================================
-- alter table entries add column hidden boolean default false not null;
