-- Messages between a resident (on their facility's device) and the facility's
-- therapists. One thread per resident. Who sent a message is decided here,
-- from the sign-in, never by the app: a device always writes as the resident,
-- a staff account always as staff.

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  patient_id uuid not null references public.patients on delete cascade,
  from_staff boolean not null default false,
  sender_id uuid references auth.users on delete set null,
  sender_name text,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.messages (patient_id, created_at);
create index on public.messages (org_id, created_at desc);

-- Triggers run in name order: the organization first, then the sender
create trigger messages_a_org before insert on public.messages
  for each row execute function private.org_from_patient();

create function private.message_sender()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.sender_id := auth.uid();
  new.from_staff := private.is_staff(new.org_id);
  new.sender_name := case
    when new.from_staff then (
      select coalesce(m.display_name, 'Your therapist') from public.memberships m
      where m.org_id = new.org_id and m.user_id = auth.uid()
    )
    else null
  end;
  new.created_at := now();
  new.read_at := null;
  return new;
end;
$$;

create trigger messages_b_sender before insert on public.messages
  for each row execute function private.message_sender();

alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
grant select, insert on public.messages to authenticated;

create policy "see the organization's messages" on public.messages
  for select to authenticated using (private.can_access(org_id));
create policy "send messages in the organization" on public.messages
  for insert to authenticated with check (private.can_access(org_id));

-- Mark the other side's messages in a thread as read (the only change allowed)
create function public.mark_messages_read(thread uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  org uuid := (select p.org_id from public.patients p where p.id = thread);
  staff boolean;
  n int;
begin
  if org is null or not private.can_access(org) then
    raise exception 'Not allowed';
  end if;
  staff := private.is_staff(org);
  update public.messages set read_at = now()
  where patient_id = thread and read_at is null and from_staff = not staff;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.mark_messages_read from public, anon;
grant execute on function public.mark_messages_read to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;
