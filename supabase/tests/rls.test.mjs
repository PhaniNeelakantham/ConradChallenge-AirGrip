// Access-rule tests: runs the migrations in an in-memory Postgres (PGlite)
// with a stand-in for Supabase's auth schema, then acts as different users.
// npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
const db = new PGlite();
// Runs every migration in order, as Supabase would
const dir = new URL("../migrations/", import.meta.url);
const migration = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(new URL(f, dir), "utf8"))
  .join("\n");
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
`);
await db.exec(migration);
const U = { t1: "11111111-1111-1111-1111-111111111111", t2: "22222222-2222-2222-2222-222222222222", t3: "33333333-3333-3333-3333-333333333333", d1: "dddddddd-dddd-dddd-dddd-dddddddddddd", d2: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee" };
for (const id of Object.values(U)) await db.query("insert into auth.users values ($1)", [id]);
const anon = new Set(["d1", "d2"]);
async function as(who, sql, params = []) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [U[who], JSON.stringify({ is_anonymous: anon.has(who) })]);
  await db.exec("set role authenticated");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role"); }
}
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };
const throws = async (fn, msg) => { try { await fn(); ok(false, msg + " (no error)"); } catch (e) { ok(true, `${msg}  [${e.message.split("\n")[0]}]`); } };

const [{ create_organization: orgA }] = await as("t1", "select create_organization('Maple Grove', 'Dr. A')");
const [{ create_organization: orgB }] = await as("t2", "select create_organization('Other Clinic')");
await throws(() => as("d1", "select create_organization('Sneaky')"), "anonymous tablet cannot create an organization");
const [{ create_join_code: code }] = await as("t1", "select create_join_code($1, 'device')", [orgA]);
ok(/^\d{6}$/.test(code), "pairing code is 6 digits");
await throws(() => as("t2", "select create_join_code($1, 'device')", [orgA]), "other org cannot make codes for A");
const [{ redeem_join_code: r }] = await as("d1", "select redeem_join_code($1, 'Lounge tablet')", [code]);
ok(r.org_id === orgA && r.kind === "device", "tablet pairs with A");
ok((await as("d2", "select redeem_join_code($1)", [code]))[0].redeem_join_code.error, "a used code cannot be reused");
ok((await as("d1", "select * from organizations")).length === 1, "tablet sees only its organization");
const [{ device_checkin: chk }] = await as("d1", "select device_checkin()");
ok(chk?.org_name === "Maple Grove", "device check-in returns the org");

const [pa] = await as("d1", "insert into patients (org_id, display_name, hand) values ($1, 'Margaret E.', 'left') returning id", [orgA]);
ok(!!pa.id, "tablet adds a resident to A");
await throws(() => as("d1", "insert into patients (org_id, display_name) values ($1, 'X')", [orgB]), "tablet cannot add a patient to B");
const [pb] = await as("t2", "insert into patients (org_id, display_name) values ($1, 'Bob B.') returning id", [orgB]);

const sid = "aaaaaaaa-0000-0000-0000-000000000001";
await as("d1", "insert into sessions (id, org_id, patient_id, game_id, played_at, data) values ($1, $2, $3, 'fishing', now(), '{}')", [sid, orgB, pa.id]);
const [srow] = await db.query("select org_id from sessions where id = $1", [sid]).then((x) => x.rows);
ok(srow.org_id === orgA, "session org comes from the patient, not the client");
await as("d1", "insert into sessions (id, org_id, patient_id, game_id, played_at) values ($1, $2, $3, 'fishing', now()) on conflict (id) do nothing", [sid, orgA, pa.id]);
ok(true, "re-uploading a session is harmless");
await throws(() => as("d1", "insert into sessions (id, org_id, patient_id, game_id, played_at) values (gen_random_uuid(), $1, $2, 'x', now())", [orgB, pb.id]), "tablet cannot record a session for B's patient");
await throws(() => as("d1", "update sessions set game_id = 'garden'"), "sessions cannot be edited");
await throws(() => as("t1", "delete from sessions"), "sessions cannot be deleted");
await throws(() => as("t1", "select * from join_codes"), "nobody reads pairing codes directly");

await throws(() => as("d1", "insert into plans (patient_id, org_id, targets) values ($1, $2, '{\"flexion\":30}')", [pa.id, orgA]), "tablet cannot write a plan");
await as("t1", "insert into plans (patient_id, org_id, targets, rep_goal) values ($1, $2, '{\"flexion\":30}', 10)", [pa.id, orgA]);
await as("t1", "update plans set rep_goal = 15 where patient_id = $1", [pa.id]);
ok((await as("t1", "select * from plan_history where patient_id = $1", [pa.id])).length === 2, "plan changes are kept in history");
ok((await as("d1", "select targets from plans")).length === 1, "tablet reads the plan");
ok((await as("d1", "select * from plan_history")).length === 0, "tablet cannot read plan history");
await as("t1", "insert into clinical_notes (patient_id, org_id, condition) values ($1, $2, 'Post-stroke')", [pa.id, orgA]);
ok((await as("d1", "select * from clinical_notes")).length === 0, "tablet cannot read clinical notes");
await throws(() => as("d1", "insert into clinical_notes (patient_id, org_id, condition) values ($1, $2, 'x')", [pa.id, orgA]), "tablet cannot write clinical notes");
ok((await as("t1", "select condition from clinical_notes")).length === 1, "therapist reads clinical notes");

ok((await as("t2", "select * from patients")).length === 1, "B sees only its own patient");
ok((await as("t2", "select * from sessions")).length === 0, "B cannot see A's sessions");
ok((await as("t2", "select * from plans")).length === 0, "B cannot see A's plans");
await throws(() => as("t2", "insert into plans (patient_id, org_id, targets) values ($1, $2, '{}')", [pa.id, orgB]), "B cannot write a plan for A's patient");
await throws(() => as("t1", "update patients set org_id = $1 where id = $2 returning id", [orgB, pa.id]), "a patient cannot be moved to another org");

const [{ create_join_code: invite }] = await as("t1", "select create_join_code($1, 'therapist')", [orgA]);
await throws(() => as("d1", "select redeem_join_code($1)", [invite]), "a tablet cannot accept a therapist invite");
await as("t3", "select redeem_join_code($1, 'Dr. C')", [invite]);
ok((await as("t3", "select * from patients")).length === 1, "invited therapist sees A's patients");
await throws(() => as("t3", "select create_join_code($1, 'therapist')", [orgA]), "therapists cannot invite (admins only)");
ok((await as("t3", "select * from audit_log")).length === 0, "therapists cannot read the audit log");
ok((await as("t1", "select * from audit_log")).length > 0, "admin reads the audit log");

for (let i = 0; i < 9; i++) await as("d2", "select redeem_join_code('000000')");
const [{ redeem_join_code: tooMany }] = await as("d2", "select redeem_join_code('000000')");
ok(/Too many/.test(tooMany.error), "guessing codes is throttled");

// Messages
await as("d1", "insert into messages (org_id, patient_id, body, from_staff) values ($1, $2, 'My wrist feels better', true)", [orgB, pa.id]);
const [m1] = await db.query("select org_id, from_staff, sender_name from messages where body = 'My wrist feels better'").then((x) => x.rows);
ok(m1.org_id === orgA && m1.from_staff === false, "a device always writes as the resident, in the patient's org");
await as("t1", "insert into messages (org_id, patient_id, body) values ($1, $2, 'Great, keep going!')", [orgA, pa.id]);
const [m2] = await db.query("select from_staff, sender_name from messages where body = 'Great, keep going!'").then((x) => x.rows);
ok(m2.from_staff === true && m2.sender_name === "Dr. A", "staff messages are marked as staff, with their name");
ok((await as("d1", "select * from messages where patient_id = $1", [pa.id])).length === 2, "the device sees the resident's thread");
ok((await as("t2", "select * from messages")).length === 0, "another organization sees no messages");
await throws(() => as("t2", "insert into messages (org_id, patient_id, body) values ($1, $2, 'hi')", [orgB, pa.id]), "another organization cannot message A's patient");
await throws(() => as("d1", "insert into messages (org_id, patient_id, body) values ($1, $2, '   ')", [orgA, pa.id]), "empty messages are refused");
await throws(() => as("d1", "update messages set body = 'edited'"), "messages cannot be edited");
const [{ mark_messages_read: readByStaff }] = await as("t1", "select mark_messages_read($1)", [pa.id]);
ok(readByStaff === 1, "a therapist marks the resident's message read (not their own)");
const [{ mark_messages_read: readByDevice }] = await as("d1", "select mark_messages_read($1)", [pa.id]);
ok(readByDevice === 1, "the device marks the therapist's message read");
await throws(() => as("t2", "select mark_messages_read($1)", [pa.id]), "another organization cannot mark A's messages");

// Notification subscriptions
const ep = "https://push.example.com/abc";
await as("t1", "select save_push_subscription($1, 'k', 'a', $2, 'Laptop')", [ep, orgA]);
ok((await as("t1", "select * from push_subscriptions")).length === 1, "a therapist saves a notification subscription");
ok((await as("t3", "select * from push_subscriptions")).length === 0, "colleagues can't see each other's subscriptions");
await throws(() => as("d1", "select save_push_subscription('https://push.example.com/d', 'k', 'a', $1)", [orgA]), "a device can't subscribe to therapist notifications");
await throws(() => as("t2", "select save_push_subscription('https://push.example.com/x', 'k', 'a', $1)", [orgA]), "another organization can't subscribe to A's notifications");
await throws(() => as("t1", "insert into push_subscriptions (endpoint, user_id, org_id, p256dh, auth) values ('https://push.example.com/y', $1, $2, 'k', 'a')", [U.t3, orgA]), "nobody inserts subscriptions directly (or for someone else)");
await throws(() => as("t1", "update messages set notified_at = now()"), "the app can't mark messages as notified");
ok((await as("t1", "delete from push_subscriptions where endpoint = $1 returning endpoint", [ep])).length === 1, "a therapist removes their subscription");

await as("t1", "update devices set revoked_at = now() where org_id = $1", [orgA]);
ok((await as("d1", "select * from patients")).length === 0, "an unpaired tablet sees nothing");
ok((await as("d1", "select device_checkin()"))[0].device_checkin === null, "unpaired tablet check-in says so");

await db.exec("reset role; set role anon");
await throws(() => db.query("select * from patients"), "signed-out visitors are refused");
console.log(fails ? `\n${fails} FAILED` : "\nAll passed");
process.exit(fails ? 1 : 0);
