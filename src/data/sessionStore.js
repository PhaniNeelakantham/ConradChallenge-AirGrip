import { useSyncExternalStore } from "react";
import { getHand } from "./hand";
import { getGuest } from "./guest";
import { getActiveId, getProfiles } from "./profiles";
import { emit, on } from "../backend/events";
import { uuid } from "../backend/ids";

// Real session history, saved in this browser (and, on a tablet paired with a
// facility, copied to the server by backend/sync.js)
const STORAGE_KEY = "airgrip.sessions.v1";
const listeners = new Set();
let cache = null;

// Each game records only what it measures
const numberOrNull = (v) => v === null || Number.isFinite(v);
const isValidSession = (s) =>
  s &&
  Number.isFinite(s.timestamp) &&
  Number.isFinite(s.durationS) &&
  numberOrNull(s.rotationRangeDeg) &&
  numberOrNull(s.peakForcePsi) &&
  numberOrNull(s.avgForcePsi) &&
  numberOrNull(s.reps);

function read() {
  getProfiles(); // first, let older data move into its profile
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter(isValidSession).sort((a, b) => a.timestamp - b.timestamp)
      : [];
  } catch {
    return [];
  }
}

function write(sessions) {
  cache = sessions;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Storage blocked or full -- keep the in-memory copy for this visit
  }
  listeners.forEach((fn) => fn());
}

function getSnapshot() {
  if (cache === null) cache = read();
  return cache;
}

function subscribe(fn) {
  listeners.add(fn);
  const onStorage = (e) => {
    if (e.key === STORAGE_KEY) {
      cache = read();
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

const nextId = (list) => list.reduce((max, s) => Math.max(max, Number.isFinite(s.id) ? s.id : 0), 0) + 1;

// Called by games when a session ends
export function addSession(session) {
  if (getGuest()) return; // Guest mode keeps nothing
  const current = getSnapshot();
  const id = nextId(current);
  write(
    [...current, { profileId: getActiveId(), hand: getHand(), ...session, id, uid: uuid() }].sort(
      (a, b) => a.timestamp - b.timestamp
    )
  );
  emit("sessionAdded");
}

// --- For the sync engine ---------------------------------------------------

// Every session, each with a uid (older ones get one now)
export function getSessionsForSync() {
  const current = getSnapshot();
  if (current.every((s) => s.uid)) return current;
  const withIds = current.map((s) => (s.uid ? s : { ...s, uid: uuid() }));
  write(withIds);
  return withIds;
}

export function markSessionsSynced(uids, at = Date.now()) {
  const done = new Set(uids);
  if (!done.size) return;
  write(getSnapshot().map((s) => (done.has(s.uid) ? { ...s, syncedAt: at } : s)));
}

// Sessions played on the facility's other tablets
export function mergeRemoteSessions(list) {
  const current = getSnapshot();
  const known = new Set(current.map((s) => s.uid));
  const fresh = list.filter((s) => isValidSession(s) && !known.has(s.uid));
  if (!fresh.length) return 0;
  let id = nextId(current);
  write([...current, ...fresh.map((s) => ({ ...s, id: id++ }))].sort((a, b) => a.timestamp - b.timestamp));
  return fresh.length;
}

// profiles.js removes a person's sessions straight from storage
on("profileDeleted", () => {
  cache = read();
  listeners.forEach((fn) => fn());
});

export function clearSessions() {
  write([]);
}

export function useSavedSessions() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
