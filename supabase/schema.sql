create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  split_id text unique not null,
  created_at timestamptz default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz default now()
);

create table public.group_members (
  group_id uuid references public.groups(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  role text default 'member',
  joined_at timestamptz default now(),
  primary key (group_id, user_id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade,
  paid_by uuid references public.profiles(id),
  title text not null,
  amount numeric(12,2) not null check (amount > 0),
  receipt_path text,
  created_at timestamptz default now()
);

create table public.expense_splits (
  expense_id uuid references public.expenses(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  amount numeric(12,2) not null,
  primary key (expense_id, user_id)
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade,
  from_user uuid references public.profiles(id),
  to_user uuid references public.profiles(id),
  amount numeric(12,2) not null,
  status text default 'pending',
  created_at timestamptz default now()
);

-- -------------------------------------------------------------
-- Helper Functions
-- -------------------------------------------------------------

-- Split ID generator
create or replace function public.generate_split_id()
returns text
language plpgsql
as $$
declare
  new_id text;
begin
  loop
    new_id := 'GS-' || upper(substring(md5(random()::text) from 1 for 6));
    exit when not exists (select 1 from public.profiles where split_id = new_id);
  end loop;
  return new_id;
end;
$$;

-- Security Definer to prevent RLS recursion
create or replace function public.is_group_member(group_uuid uuid, user_uuid uuid)
returns boolean
security definer -- Bypasses RLS recursion by running as database owner
stable
language plpgsql
as $$
begin
  return exists (
    select 1 from public.group_members
    where group_id = group_uuid and user_id = user_uuid
  );
end;
$$;

-- New User Profile Generator
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.profiles(id, display_name, split_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    public.generate_split_id()
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;

-- Setup RLS Policies (using helper function to prevent infinite recursion)
create policy "Users can read own profile"
on public.profiles for select
using (auth.uid() = id);

create policy "Users can update own profile"
on public.profiles for update
using (auth.uid() = id);

create policy "Users can find others by split id"
on public.profiles for select
using (true);

create policy "Members can read groups"
on public.groups for select
using (
  auth.uid() = created_by
  or
  public.is_group_member(id, auth.uid())
);

create policy "Authenticated users can create groups"
on public.groups for insert
with check (auth.uid() = created_by);

create policy "Members can read group members"
on public.group_members for select
using (public.is_group_member(group_id, auth.uid()));

create policy "Group creator can add members"
on public.group_members for insert
with check (
  exists (
    select 1 from public.groups g
    where g.id = group_id and g.created_by = auth.uid()
  )
  or auth.uid() = user_id
);

create policy "Members can read expenses"
on public.expenses for select
using (public.is_group_member(group_id, auth.uid()));

create policy "Members can create expenses"
on public.expenses for insert
with check (public.is_group_member(group_id, auth.uid()));

create policy "Members can read splits"
on public.expense_splits for select
using (
  exists (
    select 1 from public.expenses e
    where e.id = expense_splits.expense_id
    and public.is_group_member(e.group_id, auth.uid())
  )
);

create policy "Members can create splits"
on public.expense_splits for insert
with check (
  exists (
    select 1 from public.expenses e
    where e.id = expense_splits.expense_id
    and public.is_group_member(e.group_id, auth.uid())
  )
);

create policy "Members can read settlements"
on public.settlements for select
using (public.is_group_member(group_id, auth.uid()));
