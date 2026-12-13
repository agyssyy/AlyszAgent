-- AlyszAgent chat history, one row per conversation per account.
-- Run this once in the Supabase SQL editor (or psql) before deploying.
--
-- Access is server-side only: api/chats.js uses the service key and filters
-- every query by the Google account id from the signed session cookie.
-- RLS is on with no policies, so the anon/public key cannot touch the table.

create table if not exists public.chats (
  id         text primary key,
  user_id    text not null,
  title      text not null default 'Chat',
  convo      jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chats_user_idx on public.chats (user_id, updated_at desc);

alter table public.chats enable row level security;
