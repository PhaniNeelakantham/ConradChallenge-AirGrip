// Sample conversations for the sample caseload: kept in memory for this visit
// only, so the therapist workspace can show messaging without a server (for
// demos, and for judges trying it out). Same shapes as backend/messages.js.

const MIN = 60 * 1000;
// Ages below are in minutes
const HOUR = 60;
const DAY = 24 * HOUR;

// [minutes ago, from staff?, text]
const SEED = {
  "demo-walter": [
    [3 * DAY + 40, true, "Hi Walter, we haven't seen you on the AirGrip this week. Is the AirGrip in the lounge working for you?"],
    [2 * DAY + 3 * HOUR, false, "Sorry, my hand was stiff. I will try tomorrow."],
    [2 * DAY + 2 * HOUR, true, "No problem at all. Even five minutes of Squeeze Pop helps. Warm water first can loosen it up."],
    [25, false, "My hand hurts today"],
    [24, false, "Can you call me?"],
  ],
  "demo-june": [
    [5 * DAY, true, "June, great work this week! You hit your wrist extension target 8 times yesterday."],
    [5 * DAY - 30, false, "Thank you! The fishing game is my favorite."],
    [6 * HOUR, false, "I did my exercises today"],
  ],
  "demo-margaret": [
    [2 * DAY, true, "Margaret, I've raised your wrist flexion goal to 35°. You've been reaching 33° easily."],
    [2 * DAY - 45, false, "Okay, I'll try my best"],
    [1 * DAY, true, "You got there twice today. Keep it up!"],
  ],
  "demo-harold": [
    [4 * DAY, false, "The shaking was better this morning"],
    [4 * DAY - 20, true, "That's good to hear, Harold. Your tremor readings have come down about 10% this month."],
  ],
};

let threads = null; // patientId -> [message]
const listeners = new Set();
const notify = (m) => listeners.forEach((fn) => fn(m));
let nextId = 1;

function ensure() {
  if (threads) return;
  const now = Date.now();
  threads = {};
  for (const [patientId, rows] of Object.entries(SEED)) {
    threads[patientId] = rows.map(([ago, fromStaff, body]) => {
      const at = now - ago * MIN;
      return {
        id: `sample-${nextId++}`,
        patientId,
        fromStaff,
        senderId: fromStaff ? "sample-me" : null,
        senderName: fromStaff ? "You" : null,
        body,
        at,
        // Older messages have been read; the last resident messages are new
        readAt: ago > 12 * 60 ? at + 30 * MIN : null,
      };
    });
  }
}

const later = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

export const sampleMessaging = {
  myId: "sample-me",

  loadThread(patientId) {
    ensure();
    return later([...(threads[patientId] ?? [])]);
  },

  sendMessage(patientId, body) {
    ensure();
    const text = body.trim();
    if (!text) return later(null);
    const m = { id: `sample-${nextId++}`, patientId, fromStaff: true, senderId: "sample-me", senderName: "You", body: text, at: Date.now(), readAt: null };
    threads[patientId] = [...(threads[patientId] ?? []), m];
    notify(m);
    return later(m);
  },

  markThreadRead(patientId) {
    ensure();
    const now = Date.now();
    threads[patientId] = (threads[patientId] ?? []).map((m) => (!m.fromStaff && !m.readAt ? { ...m, readAt: now } : m));
    notify({ patientId });
    return later(null);
  },

  loadInbox() {
    ensure();
    return later(
      Object.entries(threads)
        .filter(([, list]) => list.length)
        .map(([patientId, list]) => ({
          patientId,
          last: list[list.length - 1],
          unread: list.filter((m) => !m.fromStaff && !m.readAt).length,
        }))
    );
  },

  watch(onChange) {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  },
};
