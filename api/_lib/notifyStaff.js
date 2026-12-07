import * as webpushModule from "web-push";
import { createClient } from "@supabase/supabase-js";

// Shared by the Vercel function and the local dev server.
// A resident's device calls this right after sending a message. It checks the
// caller can see that message (their own sign-in, under the access rules),
// claims it so it's only ever announced once, then notifies every therapist in
// the facility who turned notifications on.
//
// Privacy: the notification shows who wrote, not what they wrote, because it
// can appear on a locked phone. The text is one tap away in the Clinic.

const RECENT_MS = 10 * 60 * 1000;
// web-push is CommonJS: its functions sit on .default under some loaders
const webpush = webpushModule.default ?? webpushModule;

export async function notifyStaff({ method, authorization, body }, env) {
  if (method !== "POST") return { status: 405, body: { error: "Use POST." } };

  const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL; // the Supabase-Vercel integration adds SUPABASE_URL
  const anonKey = env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  // Either Supabase's newer secret key (sb_secret_...) or the legacy service_role key
  const serviceKey = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const vapidPublic = env.VITE_VAPID_PUBLIC_KEY;
  const vapidPrivate = env.VAPID_PRIVATE_KEY;
  if (!url || !anonKey || !serviceKey || !vapidPublic || !vapidPrivate) {
    return { status: 503, body: { error: "Notifications aren't set up on the server." } };
  }

  const token = String(authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return { status: 401, body: { error: "Sign in first." } };

  let messageId;
  try {
    messageId = JSON.parse(typeof body === "string" ? body || "{}" : JSON.stringify(body ?? {})).messageId;
  } catch {
    return { status: 400, body: { error: "Bad request." } };
  }
  if (!/^[0-9a-f-]{36}$/i.test(String(messageId))) return { status: 400, body: { error: "Bad request." } };

  // As the caller: the access rules decide whether they can see this message
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: msg } = await asCaller
    .from("messages")
    .select("id, org_id, patient_id, from_staff, created_at, notified_at")
    .eq("id", messageId)
    .maybeSingle();
  if (!msg) return { status: 404, body: { error: "No such message." } };
  if (msg.from_staff || msg.notified_at || Date.now() - Date.parse(msg.created_at) > RECENT_MS) {
    return { status: 200, body: { sent: 0 } };
  }

  // With the service key from here on (server only, never in the app)
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: claimed } = await admin
    .from("messages")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", msg.id)
    .is("notified_at", null)
    .select("id");
  if (!claimed?.length) return { status: 200, body: { sent: 0 } };

  const [{ data: patient }, { data: subs }] = await Promise.all([
    admin.from("patients").select("display_name").eq("id", msg.patient_id).single(),
    admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("org_id", msg.org_id),
  ]);
  if (!subs?.length) return { status: 200, body: { sent: 0 } };

  webpush.setVapidDetails(env.VAPID_SUBJECT || "mailto:notifications@airgrip.app", vapidPublic, vapidPrivate);
  const payload = JSON.stringify({
    title: patient?.display_name ?? "A resident",
    body: "Sent you a message. Tap to read it.",
    patientId: msg.patient_id,
    url: `/therapist?view=messages&patient=${msg.patient_id}`,
    at: Date.parse(msg.created_at),
  });
  const results = await Promise.allSettled(
    subs.map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        TTL: 60 * 60,
        urgency: "high",
      })
    )
  );

  // Browsers that were reset or uninstalled: forget them
  const gone = subs.filter((_, i) => results[i].status === "rejected" && [404, 410].includes(results[i].reason?.statusCode));
  if (gone.length) await admin.from("push_subscriptions").delete().in("endpoint", gone.map((s) => s.endpoint));

  return { status: 200, body: { sent: results.filter((r) => r.status === "fulfilled").length, removed: gone.length } };
}
