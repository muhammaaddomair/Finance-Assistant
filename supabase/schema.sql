create extension if not exists pgcrypto;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  merchant text not null,
  amount numeric not null,
  category text,
  source text not null check (source in ('csv', 'receipt', 'manual')),
  raw jsonb,
  created_at timestamptz default now()
);

create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  monthly_limit numeric not null check (monthly_limit > 0),
  created_at timestamptz default now(),
  unique(user_id, category)
);

create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz default now()
);

create table if not exists user_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value text not null,
  created_at timestamptz default now()
);

create table if not exists receipt_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_url text not null,
  extracted jsonb,
  created_at timestamptz default now()
);

create index if not exists transactions_user_date_idx on transactions(user_id, date);
create index if not exists transactions_user_category_idx on transactions(user_id, category);
create index if not exists budgets_user_category_idx on budgets(user_id, category);

alter table profiles enable row level security;
alter table transactions enable row level security;
alter table budgets enable row level security;
alter table chat_messages enable row level security;
alter table user_memories enable row level security;
alter table receipt_uploads enable row level security;

create policy "profiles_select_own" on profiles for select using (auth.uid() = id);
create policy "profiles_insert_own" on profiles for insert with check (auth.uid() = id);
create policy "profiles_update_own" on profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "transactions_select_own" on transactions for select using (auth.uid() = user_id);
create policy "transactions_insert_own" on transactions for insert with check (auth.uid() = user_id);
create policy "transactions_update_own" on transactions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "transactions_delete_own" on transactions for delete using (auth.uid() = user_id);

create policy "budgets_select_own" on budgets for select using (auth.uid() = user_id);
create policy "budgets_insert_own" on budgets for insert with check (auth.uid() = user_id);
create policy "budgets_update_own" on budgets for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "budgets_delete_own" on budgets for delete using (auth.uid() = user_id);

create policy "chat_messages_select_own" on chat_messages for select using (auth.uid() = user_id);
create policy "chat_messages_insert_own" on chat_messages for insert with check (auth.uid() = user_id);

create policy "user_memories_select_own" on user_memories for select using (auth.uid() = user_id);
create policy "user_memories_insert_own" on user_memories for insert with check (auth.uid() = user_id);
create policy "user_memories_update_own" on user_memories for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "user_memories_delete_own" on user_memories for delete using (auth.uid() = user_id);

create policy "receipt_uploads_select_own" on receipt_uploads for select using (auth.uid() = user_id);
create policy "receipt_uploads_insert_own" on receipt_uploads for insert with check (auth.uid() = user_id);
create policy "receipt_uploads_update_own" on receipt_uploads for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "receipt_uploads_delete_own" on receipt_uploads for delete using (auth.uid() = user_id);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Create a public Supabase Storage bucket named "receipts" for receipt image URLs.
-- In production, prefer signed URLs and tighter storage policies.
