-- Notifications for therapists (Web Push). One row per browser or phone a
-- therapist turned notifications on in. Only the owner can see or remove theirs;
-- the server's notify function (service key) reads them to send.

create table public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://'),
  user_id uuid not null references auth.users on delete cascade,
  org_id uuid not null references public.organizations on delete cascade,
  p256dh text not null check (char_length(p256dh) < 200),
  auth text not null check (char_length(auth) < 100),
  label text check (char_length(label) <= 120),
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (org_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

create policy "see your own subscriptions" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy "remove your own subscriptions" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

-- Saving goes through here: staff only, and always as yourself
create function public.save_push_subscription(
  sub_endpoint text, sub_p256dh text, sub_auth text, org uuid, label text default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.is_anonymous() or not private.is_staff(org) then
    raise exception 'Only therapists can turn on notifications';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, org_id, p256dh, auth, label)
  values (sub_endpoint, auth.uid(), org, sub_p256dh, sub_auth, left(label, 120))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, org_id = excluded.org_id, p256dh = excluded.p256dh,
        auth = excluded.auth, label = excluded.label, created_at = now();
end;
$$;

revoke execute on function public.save_push_subscription from public, anon;
grant execute on function public.save_push_subscription to authenticated;

-- So a message only ever triggers one round of notifications
alter table public.messages add column notified_at timestamptz;
