import { friendlyError, liveChannel } from "./client";

// One message thread per resident, shared by the resident's facility device
// and the facility's therapists. The server decides who sent what.
// client: deviceClient (resident side) or staffClient (therapist side)

const must = ({ data, error }) => {
  if (error) throw new Error(friendlyError(error));
  return data;
};

export const toMessage = (r) => ({
  id: r.id,
  patientId: r.patient_id,
  fromStaff: r.from_staff,
  senderId: r.sender_id,
  senderName: r.sender_name,
  body: r.body,
  at: Date.parse(r.created_at),
  readAt: r.read_at ? Date.parse(r.read_at) : null,
});

export async function loadThread(client, patientId) {
  const rows = must(
    await client
      .from("messages")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: true })
      .limit(500)
  );
  return rows.map(toMessage);
}

export async function sendMessage(client, orgId, patientId, body) {
  const text = body.trim();
  if (!text) return null;
  const row = must(
    await client.from("messages").insert({ org_id: orgId, patient_id: patientId, body: text.slice(0, 1000) }).select().single()
  );
  return toMessage(row);
}

export async function markThreadRead(client, patientId) {
  must(await client.rpc("mark_messages_read", { thread: patientId }));
}

// Therapist inbox: every thread's newest message and how many are unread
export async function loadInbox(client, orgId) {
  const rows = must(
    await client
      .from("messages")
      .select("*")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(1000)
  );
  const threads = new Map();
  for (const r of rows) {
    const m = toMessage(r);
    const t = threads.get(m.patientId) ?? { patientId: m.patientId, last: m, unread: 0 };
    if (!m.fromStaff && !m.readAt) t.unread++;
    threads.set(m.patientId, t);
  }
  return [...threads.values()];
}

// Unread messages from therapists, per resident (for the device's badges)
export async function loadUnreadFromStaff(client, orgId) {
  const rows = must(
    await client
      .from("messages")
      .select("patient_id")
      .eq("org_id", orgId)
      .eq("from_staff", true)
      .is("read_at", null)
  );
  const counts = {};
  for (const r of rows) counts[r.patient_id] = (counts[r.patient_id] ?? 0) + 1;
  return counts;
}

// New messages and read receipts as they happen
export function watchMessages(client, orgId, onChange) {
  return liveChannel(client, `messages-${orgId}`, (channel) =>
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "messages", filter: `org_id=eq.${orgId}` },
      (payload) => onChange(toMessage(payload.new), payload.eventType)
    )
  );
}

// The same calls as data/sampleMessages.js, bound to a signed-in therapist
export function remoteMessaging(client, orgId, myId) {
  return {
    myId,
    loadThread: (patientId) => loadThread(client, patientId),
    sendMessage: (patientId, body) => sendMessage(client, orgId, patientId, body),
    markThreadRead: (patientId) => markThreadRead(client, patientId),
    loadInbox: () => loadInbox(client, orgId),
    watch: (onChange) => watchMessages(client, orgId, onChange),
  };
}

// After a resident's message: ask the server to notify the facility's
// therapists. Best effort; the message itself is already saved.
export async function notifyTherapists(client, messageId) {
  try {
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messageId }),
    });
  } catch {
    // Offline or not set up: therapists still see it in the Clinic
  }
}
