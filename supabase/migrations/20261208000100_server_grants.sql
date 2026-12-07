-- The server's notify function (secret / service_role key) needs these, and
-- only these. Spelled out because this project doesn't grant new tables
-- automatically. The service role bypasses row-level security, so the grants
-- are the only limit: keep them narrow.
grant select, update (notified_at) on public.messages to service_role;
grant select on public.patients to service_role;
grant select, delete on public.push_subscriptions to service_role;
