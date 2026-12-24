-- =============================================================================
-- LifeOS — Initial Supabase PostgreSQL Schema
-- Migration: 001_initial_schema.sql
-- Created & Developed by Jeevan Kumar
--
-- Target: Supabase PostgreSQL 15+
-- Scope:  profiles, subjects, tasks, schedule_blocks, goals, reminders,
--         habits, habit_logs
-- Notes:
--   - All user-owned tables enforce Row Level Security (RLS) scoped to
--     authenticated users (`auth.uid()`).
--   - Explicit least-privilege grants restrict `authenticated` to DML only
--     (SELECT, INSERT, UPDATE, DELETE) — never TRUNCATE, REFERENCES, TRIGGER,
--     or BYPASSRLS — and revoke all table/function access from PUBLIC and anon.
--   - Profile creation uses a SECURITY INVOKER RPC (`public.ensure_profile`)
--     invoked after signup/login instead of an `auth.users` SECURITY DEFINER
--     trigger or service-role credentials.
--   - Composite foreign keys guarantee cross-table links (e.g. task -> subject,
--     habit_log -> habit) cannot reference another user's records.
--   - Wrapped in a transaction so any failure rolls back cleanly.
-- =============================================================================

begin;

-- Required for gen_random_uuid() on older setups; built-in on PostgreSQL 13+.
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Shared trigger function: keep updated_at current on row updates
-- Explicit empty search_path follows Supabase Security Advisor best practices.
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users; uses id = auth.uid() in RLS)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Student' check (char_length(btrim(display_name)) >= 1),
  semester_label text not null default '',
  daily_focus_target_minutes integer not null default 240
    check (daily_focus_target_minutes >= 15 and daily_focus_target_minutes <= 960),
  monthly_budget_limit numeric(12, 2) not null default 12000.00
    check (monthly_budget_limit >= 0),
  currency text not null default 'INR'
    check (currency in ('INR', 'USD')),
  timezone text not null default 'UTC'
    check (char_length(btrim(timezone)) >= 1),
  -- Smart Planner user preferences
  planner_work_start_minutes integer not null default 480
    check (planner_work_start_minutes >= 0 and planner_work_start_minutes <= 1424),
  planner_work_end_minutes integer not null default 1320
    check (planner_work_end_minutes >= 15 and planner_work_end_minutes <= 1440),
  planner_break_duration_minutes integer not null default 15
    check (planner_break_duration_minutes >= 0 and planner_break_duration_minutes <= 60),
  planner_min_slot_minutes integer not null default 15
    check (planner_min_slot_minutes >= 5 and planner_min_slot_minutes <= 120),
  planner_auto_insert_breaks boolean not null default true,
  planner_respect_past_time boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_profiles_planner_window
    check (planner_work_end_minutes - planner_work_start_minutes >= 60)
);

-- -----------------------------------------------------------------------------
-- 2. subjects (enrolled courses; referenced optionally by tasks & schedule_blocks)
-- -----------------------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null check (char_length(btrim(code)) >= 1),
  name text not null check (char_length(btrim(name)) >= 1),
  credits smallint not null default 3 check (credits >= 0 and credits <= 30),
  attendance_percent numeric(5, 2) not null default 100.00
    check (attendance_percent >= 0 and attendance_percent <= 100),
  next_milestone text,
  milestone_date date,
  accent_color text not null default '#7c8cff'
    check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_subjects_id_user unique (id, user_id)
);

create unique index if not exists idx_subjects_user_code_unique
  on public.subjects (user_id, lower(btrim(code)));

create index if not exists idx_subjects_user_milestone_date
  on public.subjects (user_id, milestone_date);

-- -----------------------------------------------------------------------------
-- 3. tasks
-- Canonical deadline column: `due_at` (timestamptz).
-- Legacy columns `due_date` and `due_time` are preserved for Phase 1 backward
-- compatibility and marked deprecated via SQL comments below.
-- -----------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  subject_label text not null default 'General',
  title text not null check (char_length(btrim(title)) >= 1),
  description text,
  priority text not null default 'medium'
    check (priority in ('urgent', 'high', 'medium', 'low')),
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'completed')),
  due_date date,
  due_time time,
  due_at timestamptz,
  estimated_minutes integer not null default 30
    check (estimated_minutes >= 5 and estimated_minutes <= 480),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_tasks_id_user unique (id, user_id),
  -- PostgreSQL 15+ column-list SET NULL preserves NOT NULL user_id.
  constraint fk_tasks_subject_owner
    foreign key (subject_id, user_id)
    references public.subjects (id, user_id)
    on delete set null (subject_id)
);

comment on column public.tasks.due_at is
  'Canonical deadline timestamp (UTC timestamptz). Use for overdue checks, sorting, reminders, and Smart Planner prioritization.';
comment on column public.tasks.due_date is
  'DEPRECATED: Legacy date-only deadline retained for Phase 1 compatibility. Write tasks.due_at instead and derive local date via profiles.timezone.';
comment on column public.tasks.due_time is
  'DEPRECATED: Legacy wall-clock time retained for Phase 1 compatibility. Write tasks.due_at instead and derive local time via profiles.timezone.';

create index if not exists idx_tasks_user_status_priority
  on public.tasks (user_id, status, priority);

create index if not exists idx_tasks_user_status_due_at
  on public.tasks (user_id, status, due_at nulls last);

create index if not exists idx_tasks_user_due_date
  on public.tasks (user_id, due_date);

create index if not exists idx_tasks_user_due_at
  on public.tasks (user_id, due_at)
  where due_at is not null;

create index if not exists idx_tasks_subject_id
  on public.tasks (subject_id)
  where subject_id is not null;

-- -----------------------------------------------------------------------------
-- 4. schedule_blocks
-- -----------------------------------------------------------------------------
create table if not exists public.schedule_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  linked_task_id uuid,
  title text not null check (char_length(btrim(title)) >= 1),
  subject_label text,
  location text,
  block_date date not null default current_date,
  start_minutes integer not null
    check (start_minutes >= 0 and start_minutes <= 1439),
  end_minutes integer not null
    check (end_minutes >= 1 and end_minutes <= 1440),
  category text not null default 'study'
    check (category in ('lecture', 'study', 'lab', 'fitness', 'personal', 'break')),
  completed boolean not null default false,
  is_fixed boolean not null default false,
  is_planner_generated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_schedule_blocks_time_order
    check (end_minutes > start_minutes),
  constraint uq_schedule_blocks_id_user unique (id, user_id),
  constraint fk_schedule_blocks_subject_owner
    foreign key (subject_id, user_id)
    references public.subjects (id, user_id)
    on delete set null (subject_id),
  constraint fk_schedule_blocks_task_owner
    foreign key (linked_task_id, user_id)
    references public.tasks (id, user_id)
    on delete set null (linked_task_id)
);

create index if not exists idx_schedule_blocks_user_date_start
  on public.schedule_blocks (user_id, block_date, start_minutes);

create index if not exists idx_schedule_blocks_subject_id
  on public.schedule_blocks (subject_id)
  where subject_id is not null;

create index if not exists idx_schedule_blocks_linked_task_id
  on public.schedule_blocks (linked_task_id)
  where linked_task_id is not null;

-- -----------------------------------------------------------------------------
-- 5. goals
-- -----------------------------------------------------------------------------
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) >= 1),
  description text,
  scope text not null default 'weekly'
    check (scope in ('daily', 'weekly', 'long_term')),
  status text not null default 'active'
    check (status in ('active', 'completed', 'paused', 'archived')),
  progress_percent smallint not null default 0
    check (progress_percent >= 0 and progress_percent <= 100),
  target_label text not null default '',
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_goals_user_scope_status
  on public.goals (user_id, scope, status);

create index if not exists idx_goals_user_due_date
  on public.goals (user_id, due_date);

-- -----------------------------------------------------------------------------
-- 6. reminders
-- -----------------------------------------------------------------------------
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) >= 1),
  trigger_at timestamptz not null,
  channel text not null default 'in_app'
    check (channel in ('in_app', 'push', 'email')),
  related_module text not null default 'tasks'
    check (related_module in ('tasks', 'schedule', 'study', 'fitness', 'expenses')),
  priority text not null default 'medium'
    check (priority in ('urgent', 'high', 'medium', 'low')),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'sent', 'snoozed', 'dismissed')),
  related_task_id uuid,
  related_schedule_block_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fk_reminders_task_owner
    foreign key (related_task_id, user_id)
    references public.tasks (id, user_id)
    on delete set null (related_task_id),
  constraint fk_reminders_schedule_block_owner
    foreign key (related_schedule_block_id, user_id)
    references public.schedule_blocks (id, user_id)
    on delete set null (related_schedule_block_id)
);

create index if not exists idx_reminders_user_status_trigger
  on public.reminders (user_id, status, trigger_at);

create index if not exists idx_reminders_task_id
  on public.reminders (related_task_id)
  where related_task_id is not null;

create index if not exists idx_reminders_schedule_block_id
  on public.reminders (related_schedule_block_id)
  where related_schedule_block_id is not null;

-- -----------------------------------------------------------------------------
-- 7. habits
-- Summary/definition rows. Daily completion history is stored in `habit_logs`.
-- -----------------------------------------------------------------------------
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) >= 1),
  category text not null default 'routine'
    check (category in ('fitness', 'wellness', 'learning', 'routine')),
  target_label text not null default '',
  streak_days integer not null default 0 check (streak_days >= 0),
  completed_today boolean not null default false,
  last_completed_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_habits_id_user unique (id, user_id)
);

comment on column public.habits.completed_today is
  'Convenience summary flag kept for Phase 1 compatibility. Authoritative daily completion history lives in public.habit_logs.';
comment on column public.habits.last_completed_date is
  'Convenience summary date kept for Phase 1 compatibility. Derive historical streaks from public.habit_logs.';

create index if not exists idx_habits_user_active_category
  on public.habits (user_id, is_active, category);

-- -----------------------------------------------------------------------------
-- 8. habit_logs (daily habit completion history, owner-scoped)
-- -----------------------------------------------------------------------------
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  habit_id uuid not null,
  completed_date date not null,
  status text not null default 'completed'
    check (status in ('completed', 'skipped', 'missed')),
  completed_at timestamptz,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_habit_logs_habit_date unique (habit_id, completed_date),
  constraint chk_habit_logs_completed_at
    check (status = 'completed' or completed_at is null),
  -- Composite FK guarantees a user can only log history for their own habit.
  constraint fk_habit_logs_habit_owner
    foreign key (habit_id, user_id)
    references public.habits (id, user_id)
    on delete cascade
);

comment on table public.habit_logs is
  'Authoritative daily completion history for public.habits (one record per habit per calendar day).';

create index if not exists idx_habit_logs_user_date
  on public.habit_logs (user_id, completed_date desc);

create index if not exists idx_habit_logs_habit_date_desc
  on public.habit_logs (habit_id, completed_date desc);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subjects_updated_at on public.subjects;
create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

drop trigger if exists trg_schedule_blocks_updated_at on public.schedule_blocks;
create trigger trg_schedule_blocks_updated_at
  before update on public.schedule_blocks
  for each row execute function public.set_updated_at();

drop trigger if exists trg_goals_updated_at on public.goals;
create trigger trg_goals_updated_at
  before update on public.goals
  for each row execute function public.set_updated_at();

drop trigger if exists trg_reminders_updated_at on public.reminders;
create trigger trg_reminders_updated_at
  before update on public.reminders
  for each row execute function public.set_updated_at();

drop trigger if exists trg_habits_updated_at on public.habits;
create trigger trg_habits_updated_at
  before update on public.habits
  for each row execute function public.set_updated_at();

drop trigger if exists trg_habit_logs_updated_at on public.habit_logs;
create trigger trg_habit_logs_updated_at
  before update on public.habit_logs
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Secure idempotent profile bootstrap RPC (NO SECURITY DEFINER, NO auth trigger)
-- Runs strictly as the calling `authenticated` user (`security invoker`), so
-- RLS on `public.profiles` (`id = auth.uid()`) is always enforced and no
-- privileged credentials or untrusted `auth.users` metadata are needed.
-- Call once after signup/login (via FastAPI or Supabase client).
-- -----------------------------------------------------------------------------
create or replace function public.ensure_profile(p_display_name text default null)
returns public.profiles
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_display_name text;
  v_profile public.profiles;
begin
  if v_user_id is null then
    raise exception 'Authentication required to initialize profile.'
      using errcode = '42501';
  end if;

  v_display_name := coalesce(
    nullif(pg_catalog.left(pg_catalog.btrim(p_display_name), 80), ''),
    'Student'
  );

  insert into public.profiles (id, display_name)
  values (v_user_id, v_display_name)
  on conflict (id) do nothing;

  select *
  into strict v_profile
  from public.profiles
  where id = v_user_id;

  return v_profile;
end;
$$;

comment on function public.ensure_profile(text) is
  'Idempotently initializes the caller''s own public.profiles row under SECURITY INVOKER and RLS. Never accepts a user_id parameter.';

-- -----------------------------------------------------------------------------
-- Explicit least-privilege schema, table, and function grants
-- Note: `authenticated` does NOT hold BYPASSRLS, and omitting TRUNCATE avoids
-- bypassing row-level DELETE policies. All table privileges are still enforced
-- row-by-row through the RLS policies defined below.
-- -----------------------------------------------------------------------------
grant usage on schema public to authenticated;

revoke all on table public.profiles from public, anon, authenticated;
grant select, insert, update, delete on table public.profiles to authenticated;

revoke all on table public.subjects from public, anon, authenticated;
grant select, insert, update, delete on table public.subjects to authenticated;

revoke all on table public.tasks from public, anon, authenticated;
grant select, insert, update, delete on table public.tasks to authenticated;

revoke all on table public.schedule_blocks from public, anon, authenticated;
grant select, insert, update, delete on table public.schedule_blocks to authenticated;

revoke all on table public.goals from public, anon, authenticated;
grant select, insert, update, delete on table public.goals to authenticated;

revoke all on table public.reminders from public, anon, authenticated;
grant select, insert, update, delete on table public.reminders to authenticated;

revoke all on table public.habits from public, anon, authenticated;
grant select, insert, update, delete on table public.habits to authenticated;

revoke all on table public.habit_logs from public, anon, authenticated;
grant select, insert, update, delete on table public.habit_logs to authenticated;

-- Trigger helper should never be invoked directly over RPC.
revoke all on function public.set_updated_at() from public, anon, authenticated;

-- Profile bootstrap RPC is callable only by authenticated users.
revoke all on function public.ensure_profile(text) from public, anon;
grant execute on function public.ensure_profile(text) to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- Wrapping auth.uid() in (select auth.uid()) lets PostgreSQL cache the UID
-- once per statement rather than re-evaluating per row.
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.tasks enable row level security;
alter table public.schedule_blocks enable row level security;
alter table public.goals enable row level security;
alter table public.reminders enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;

-- profiles (uses id = auth.uid())
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete
  to authenticated
  using ((select auth.uid()) = id);

-- subjects
drop policy if exists "subjects_select_own" on public.subjects;
create policy "subjects_select_own"
  on public.subjects for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "subjects_insert_own" on public.subjects;
create policy "subjects_insert_own"
  on public.subjects for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "subjects_update_own" on public.subjects;
create policy "subjects_update_own"
  on public.subjects for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "subjects_delete_own" on public.subjects;
create policy "subjects_delete_own"
  on public.subjects for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- tasks
drop policy if exists "tasks_select_own" on public.tasks;
create policy "tasks_select_own"
  on public.tasks for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "tasks_insert_own" on public.tasks;
create policy "tasks_insert_own"
  on public.tasks for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "tasks_update_own" on public.tasks;
create policy "tasks_update_own"
  on public.tasks for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "tasks_delete_own" on public.tasks;
create policy "tasks_delete_own"
  on public.tasks for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- schedule_blocks
drop policy if exists "schedule_blocks_select_own" on public.schedule_blocks;
create policy "schedule_blocks_select_own"
  on public.schedule_blocks for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "schedule_blocks_insert_own" on public.schedule_blocks;
create policy "schedule_blocks_insert_own"
  on public.schedule_blocks for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "schedule_blocks_update_own" on public.schedule_blocks;
create policy "schedule_blocks_update_own"
  on public.schedule_blocks for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "schedule_blocks_delete_own" on public.schedule_blocks;
create policy "schedule_blocks_delete_own"
  on public.schedule_blocks for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- goals
drop policy if exists "goals_select_own" on public.goals;
create policy "goals_select_own"
  on public.goals for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "goals_insert_own" on public.goals;
create policy "goals_insert_own"
  on public.goals for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "goals_update_own" on public.goals;
create policy "goals_update_own"
  on public.goals for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "goals_delete_own" on public.goals;
create policy "goals_delete_own"
  on public.goals for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- reminders
drop policy if exists "reminders_select_own" on public.reminders;
create policy "reminders_select_own"
  on public.reminders for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "reminders_insert_own" on public.reminders;
create policy "reminders_insert_own"
  on public.reminders for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "reminders_update_own" on public.reminders;
create policy "reminders_update_own"
  on public.reminders for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "reminders_delete_own" on public.reminders;
create policy "reminders_delete_own"
  on public.reminders for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- habits
drop policy if exists "habits_select_own" on public.habits;
create policy "habits_select_own"
  on public.habits for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "habits_insert_own" on public.habits;
create policy "habits_insert_own"
  on public.habits for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "habits_update_own" on public.habits;
create policy "habits_update_own"
  on public.habits for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "habits_delete_own" on public.habits;
create policy "habits_delete_own"
  on public.habits for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- habit_logs
drop policy if exists "habit_logs_select_own" on public.habit_logs;
create policy "habit_logs_select_own"
  on public.habit_logs for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "habit_logs_insert_own" on public.habit_logs;
create policy "habit_logs_insert_own"
  on public.habit_logs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "habit_logs_update_own" on public.habit_logs;
create policy "habit_logs_update_own"
  on public.habit_logs for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "habit_logs_delete_own" on public.habit_logs;
create policy "habit_logs_delete_own"
  on public.habit_logs for delete
  to authenticated
  using ((select auth.uid()) = user_id);

commit;
