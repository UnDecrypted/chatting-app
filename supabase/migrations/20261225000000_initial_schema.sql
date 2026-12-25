create table if not exists public.profiles (
  id text primary key,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null,
  data jsonb not null default '{}'::jsonb
);

create table if not exists public.servers (
  id text primary key,
  data jsonb not null
);

create table if not exists public.messages (
  id text primary key,
  room_id text not null,
  sender_id text not null,
  data jsonb not null,
  created_at timestamptz not null
);

create index if not exists messages_room_created_at_idx
  on public.messages (room_id, created_at);

alter table public.profiles enable row level security;
alter table public.servers enable row level security;
alter table public.messages enable row level security;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_data jsonb := coalesce(new.raw_user_meta_data -> 'profile_data', '{}'::jsonb);
  profile_id text := coalesce(new.raw_user_meta_data ->> 'legacy_id', new.id::text);
begin
  insert into public.profiles (id, auth_user_id, email, name, data)
  values (
    profile_id,
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'name', profile_data ->> 'name', ''),
    profile_data
  )
  on conflict (id) do update
  set auth_user_id = excluded.auth_user_id,
      email = excluded.email,
      name = excluded.name,
      data = excluded.data;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

create or replace function public.handle_auth_email_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles
    set email = lower(new.email)
    where auth_user_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute procedure public.handle_auth_email_update();

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-uploads', 'chat-uploads', true, 10485760)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit;
