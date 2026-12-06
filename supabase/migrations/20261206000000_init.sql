-- AirGrip backend, first version.
--
-- Who can see what is enforced here, by Postgres row-level security, not by the
-- app. Three kinds of signed-in users:
--   * staff: a therapist or admin of an organization (memberships table)
--   * device: a facility tablet, signed in anonymously and paired to one
--     organization with a short code (devices table). It can record sessions
--     and read plans for that organization's residents, nothing else.
--   * anyone else sees nothing.
-- Organizations, memberships and devices are only created through the
-- functions at the bottom, so nobody can add themselves to a facility.

create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid not null references public.organizations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('admin', 'therapist')),
  display_name text check (char_length(display_name) <= 60),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on public.memberships (user_id);

-- A paired tablet. user_id is the tablet's anonymous sign-in.
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  user_id uuid not null unique references auth.users on delete cascade,
  name text check (char_length(name) <= 60),
  paired_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
create index on public.devices (org_id);

-- Short-lived codes to pair a tablet or invite a colleague
create table public.join_codes (
  code text primary key,
  org_id uuid not null references public.organizations on delete cascade,
  kind text not null check (kind in ('device', 'therapist', 'admin')),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users on delete set null
);
create index on public.join_codes (org_id);

-- Wrong codes, to slow down guessing
create table public.join_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index on public.join_attempts (user_id, at);

-- Residents / patients. Kept minimal on purpose: a display name (first name
-- and initial is enough), no date of birth, no contact details.
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  hand text not null default 'right' check (hand in ('left', 'right')),
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  weekly_goal int not null default 5 check (weekly_goal between 1 and 14),
  age_range text check (char_length(age_range) <= 20),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index on public.patients (org_id);

-- The therapist's current plan for a patient. Every change is copied to plan_history.
create table public.plans (
  patient_id uuid primary key references public.patients on delete cascade,
  org_id uuid not null references public.organizations on delete cascade,
  targets jsonb not null default '{}'::jsonb check (jsonb_typeof(targets) = 'object'),
  rep_goal int not null default 10 check (rep_goal between 1 and 100),
  games text[],
  note text not null default '' check (char_length(note) <= 280), -- shown to the resident
  updated_by uuid default auth.uid() references auth.users on delete set null,
  updated_at timestamptz not null default now()
);
create index on public.plans (org_id);

-- Therapist-only context, e.g. "Post-stroke, right hand". Its own table so
-- residents' tablets, which read plans, never receive it.
create table public.clinical_notes (
  patient_id uuid primary key references public.patients on delete cascade,
  org_id uuid not null references public.organizations on delete cascade,
  condition text not null default '' check (char_length(condition) <= 80),
  updated_by uuid default auth.uid() references auth.users on delete set null,
  updated_at timestamptz not null default now()
);

create table public.plan_history (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients on delete cascade,
  org_id uuid not null references public.organizations on delete cascade,
  plan jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index on public.plan_history (patient_id, changed_at desc);

-- One game played. id is made on the device, so uploading twice is harmless.
-- The full record is in data; the columns are copies for SQL trends.
create table public.sessions (
  id uuid primary key,
  org_id uuid not null references public.organizations on delete cascade,
  patient_id uuid not null references public.patients on delete cascade,
  game_id text not null check (char_length(game_id) <= 40),
  played_at timestamptz not null,
  hand text check (hand in ('left', 'right')),
  duration_s real,
  tremor_deg real,
  avg_force_psi real,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 16384),
  recorded_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index on public.sessions (patient_id, played_at);
create index on public.sessions (org_id, created_at);

-- Every baseline assessment, not just the latest
create table public.baselines (
  id uuid primary key,
  org_id uuid not null references public.organizations on delete cascade,
  patient_id uuid not null references public.patients on delete cascade,
  hand text not null check (hand in ('left', 'right')),
  taken_at timestamptz not null,
  data jsonb not null check (pg_column_size(data) < 4096),
  recorded_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index on public.baselines (patient_id, hand, taken_at desc);

-- Who changed what. Written by triggers only.
create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid, -- no foreign key: the log outlives what it describes
  actor uuid,
  action text not null,
  table_name text not null,
  row_id text,
  at timestamptz not null default now()
);
create index on public.audit_log (org_id, at desc);

-- ---------------------------------------------------------------------------
-- Access helpers (security definer so policies can use them without recursion)
-- ---------------------------------------------------------------------------

create function private.is_staff(org uuid, roles text[] default array['admin', 'therapist'])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = org and m.user_id = auth.uid() and m.role = any (roles)
  );
$$;

create function private.is_device(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.devices d
    where d.org_id = org and d.user_id = auth.uid() and d.revoked_at is null
  );
$$;

create function private.can_access(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_staff(org) or private.is_device(org);
$$;

create function private.is_anonymous()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Child rows always belong to their patient's organization, whatever the
-- client sends (runs before the row-level check)
create function private.org_from_patient()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.org_id := (select p.org_id from public.patients p where p.id = new.patient_id);
  return new;
end;
$$;

create trigger plans_org before insert or update on public.plans
  for each row execute function private.org_from_patient();
create trigger notes_org before insert or update on public.clinical_notes
  for each row execute function private.org_from_patient();
create trigger sessions_org before insert on public.sessions
  for each row execute function private.org_from_patient();
create trigger baselines_org before insert on public.baselines
  for each row execute function private.org_from_patient();

create function private.touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger patients_touch before update on public.patients
  for each row execute function private.touch();

create function private.plan_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger plans_touch before insert or update on public.plans
  for each row execute function private.plan_touch();
create trigger notes_touch before insert or update on public.clinical_notes
  for each row execute function private.plan_touch();

-- A patient stays in their organization
create function private.patient_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.org_id <> old.org_id then
    raise exception 'A patient cannot move to another organization';
  end if;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end;
$$;

create trigger patients_guard before update on public.patients
  for each row execute function private.patient_guard();

create function private.plan_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.plan_history (patient_id, org_id, plan, changed_by)
  values (
    new.patient_id, new.org_id,
    jsonb_build_object('targets', new.targets, 'rep_goal', new.rep_goal, 'games', new.games, 'note', new.note),
    auth.uid()
  );
  return null;
end;
$$;

create trigger plans_history after insert or update on public.plans
  for each row execute function private.plan_history();

create function private.audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.audit_log (org_id, actor, action, table_name, row_id)
  values (
    (r ->> 'org_id')::uuid, auth.uid(), lower(tg_op), tg_table_name,
    r ->> (case tg_table_name when 'plans' then 'patient_id' when 'clinical_notes' then 'patient_id' when 'memberships' then 'user_id' else 'id' end)
  );
  return null;
end;
$$;

create trigger patients_audit after insert or update or delete on public.patients
  for each row execute function private.audit();
create trigger plans_audit after insert or update or delete on public.plans
  for each row execute function private.audit();
create trigger notes_audit after insert or update or delete on public.clinical_notes
  for each row execute function private.audit();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function private.audit();
create trigger devices_audit after insert or update or delete on public.devices
  for each row execute function private.audit();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.devices enable row level security;
alter table public.join_codes enable row level security;
alter table public.join_attempts enable row level security;
alter table public.patients enable row level security;
alter table public.plans enable row level security;
alter table public.clinical_notes enable row level security;
alter table public.plan_history enable row level security;
alter table public.sessions enable row level security;
alter table public.baselines enable row level security;
alter table public.audit_log enable row level security;

-- Table privileges, spelled out rather than relying on the project's "grant API
-- access to new tables automatically" setting. Signed-out visitors get nothing;
-- signed-in users get only the verbs below, and the policies decide which rows.
revoke all on all tables in schema public from anon, authenticated;
grant select, update on public.organizations to authenticated;
grant select, update, delete on public.memberships to authenticated;
grant select, update on public.devices to authenticated;
grant select, insert, update on public.patients to authenticated;
grant select, insert, update on public.plans to authenticated;
grant select, insert, update, delete on public.clinical_notes to authenticated;
grant select on public.plan_history to authenticated;
grant select, insert on public.sessions to authenticated;
grant select, insert on public.baselines to authenticated;
grant select on public.audit_log to authenticated;
-- join_codes, join_attempts: no access at all; only the functions below use them

create policy "members and devices see their organization" on public.organizations
  for select to authenticated using (private.can_access(id));
create policy "admins rename their organization" on public.organizations
  for update to authenticated using (private.is_staff(id, array['admin']));

create policy "staff see colleagues; everyone sees themselves" on public.memberships
  for select to authenticated using (user_id = auth.uid() or private.is_staff(org_id));
create policy "admins remove members; members can leave" on public.memberships
  for delete to authenticated using (user_id = auth.uid() or private.is_staff(org_id, array['admin']));
create policy "admins change roles" on public.memberships
  for update to authenticated using (private.is_staff(org_id, array['admin']))
  with check (private.is_staff(org_id, array['admin']));

create policy "staff see tablets; a tablet sees itself" on public.devices
  for select to authenticated using (user_id = auth.uid() or private.is_staff(org_id));
create policy "staff unpair tablets" on public.devices
  for update to authenticated using (private.is_staff(org_id)) with check (private.is_staff(org_id));

-- join_codes and join_attempts: no policies, only the functions below touch them

create policy "see the organization's patients" on public.patients
  for select to authenticated using (private.can_access(org_id));
create policy "add patients to the organization" on public.patients
  for insert to authenticated with check (private.can_access(org_id));
create policy "edit the organization's patients" on public.patients
  for update to authenticated using (private.can_access(org_id)) with check (private.can_access(org_id));

create policy "see plans" on public.plans
  for select to authenticated using (private.can_access(org_id));
create policy "staff write plans" on public.plans
  for insert to authenticated with check (private.is_staff(org_id));
create policy "staff update plans" on public.plans
  for update to authenticated using (private.is_staff(org_id)) with check (private.is_staff(org_id));

create policy "staff only: clinical notes" on public.clinical_notes
  for all to authenticated using (private.is_staff(org_id)) with check (private.is_staff(org_id));

create policy "staff see plan history" on public.plan_history
  for select to authenticated using (private.is_staff(org_id));

-- Sessions and baselines are append-only: no update or delete policies
create policy "see sessions" on public.sessions
  for select to authenticated using (private.can_access(org_id));
create policy "record sessions" on public.sessions
  for insert to authenticated with check (private.can_access(org_id));

create policy "see baselines" on public.baselines
  for select to authenticated using (private.can_access(org_id));
create policy "record baselines" on public.baselines
  for insert to authenticated with check (private.can_access(org_id));

create policy "admins read the audit log" on public.audit_log
  for select to authenticated using (private.is_staff(org_id, array['admin']));

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- A therapist starts a new facility or clinic and becomes its admin
create function public.create_organization(org_name text, my_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_org uuid;
begin
  if auth.uid() is null or private.is_anonymous() then
    raise exception 'Sign in with an account first';
  end if;
  if (select count(*) from public.memberships where user_id = auth.uid()) >= 5 then
    raise exception 'You already belong to several organizations';
  end if;
  insert into public.organizations (name) values (trim(org_name)) returning id into new_org;
  insert into public.memberships (org_id, user_id, role, display_name)
  values (new_org, auth.uid(), 'admin', nullif(trim(my_name), ''));
  return new_org;
end;
$$;

-- A code to pair a tablet (any staff, valid 15 minutes) or invite a colleague
-- (admins only, valid 3 days)
create function public.create_join_code(org uuid, code_kind text default 'device')
returns text language plpgsql security definer set search_path = '' as $$
declare
  new_code text;
begin
  if code_kind = 'device' then
    if not private.is_staff(org) then raise exception 'Not allowed'; end if;
  elsif code_kind in ('therapist', 'admin') then
    if not private.is_staff(org, array['admin']) then raise exception 'Only admins can invite'; end if;
  else
    raise exception 'Unknown code kind';
  end if;
  if (select count(*) from public.join_codes
      where org_id = org and used_at is null and expires_at > now()) >= 20 then
    raise exception 'Too many open codes. Try again later.';
  end if;
  delete from public.join_codes where expires_at < now() - interval '1 day';
  loop
    new_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from public.join_codes where code = new_code);
  end loop;
  insert into public.join_codes (code, org_id, kind, created_by, expires_at)
  values (new_code, org, code_kind, auth.uid(),
          now() + case when code_kind = 'device' then interval '15 minutes' else interval '3 days' end);
  return new_code;
end;
$$;

-- Use a code: pairs this tablet, or adds a colleague to the organization.
-- A wrong code returns { error } instead of raising, so the failed attempt is
-- kept (raising would roll it back) and counts toward the limit.
create function public.redeem_join_code(join_code text, label text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.join_codes;
  org_name text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if (select count(*) from public.join_attempts
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('error', 'Too many tries. Wait an hour and try again.');
  end if;

  select * into c from public.join_codes
  where code = trim(join_code) and used_at is null and expires_at > now()
  for update;
  if not found then
    insert into public.join_attempts (user_id) values (auth.uid());
    return jsonb_build_object('error', 'That code did not work. Check it, or ask for a new one.');
  end if;

  if c.kind = 'device' then
    insert into public.devices (org_id, user_id, name, paired_by)
    values (c.org_id, auth.uid(), nullif(trim(label), ''), c.created_by)
    on conflict (user_id) do update
      set org_id = excluded.org_id, name = excluded.name, paired_by = excluded.paired_by,
          revoked_at = null, created_at = now();
  else
    if private.is_anonymous() then raise exception 'Sign in with an account to accept an invite'; end if;
    insert into public.memberships (org_id, user_id, role, display_name)
    values (c.org_id, auth.uid(), c.kind, nullif(trim(label), ''))
    on conflict (org_id, user_id) do nothing;
  end if;

  update public.join_codes set used_at = now(), used_by = auth.uid() where code = c.code;
  select name into org_name from public.organizations where id = c.org_id;
  return jsonb_build_object('org_id', c.org_id, 'org_name', org_name, 'kind', c.kind);
end;
$$;

-- A tablet checks in: still paired? which organization?
create function public.device_checkin()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
begin
  update public.devices set last_seen_at = now()
  where user_id = auth.uid() and revoked_at is null
  returning * into d;
  if not found then return null; end if;
  return jsonb_build_object(
    'org_id', d.org_id,
    'org_name', (select name from public.organizations where id = d.org_id),
    'device_id', d.id
  );
end;
$$;

revoke execute on function public.create_organization, public.create_join_code,
  public.redeem_join_code, public.device_checkin from public, anon;
grant execute on function public.create_organization, public.create_join_code,
  public.redeem_join_code, public.device_checkin to authenticated;

-- Live updates for the dashboard (new sessions) and tablets (plan changes)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.sessions, public.plans, public.patients;
  end if;
end;
$$;
