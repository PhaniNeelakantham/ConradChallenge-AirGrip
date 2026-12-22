import { useSyncExternalStore } from "react";
import { emit } from "../backend/events";
import { getGuest, getGuestRun, subscribeGuest } from "./guest";

// People who use AirGrip on this device

const PROFILES_KEY = "airgrip.profiles.v1";
const ACTIVE_KEY = "airgrip.activeProfile";

export const AVATAR_COLORS = ["#5b6cf0", "#12b3a5", "#f2994a", "#e85d8a", "#8b5cf6", "#2f9e44"];
export const AGE_RANGES = ["Under 50", "50–64", "65–79", "80+"];
export const WEEKLY_GOALS = [3, 5, 7];
export const DEFAULT_WEEKLY_GOAL = 5;

let profiles; // undefined = not loaded yet
let activeId = null;
const listeners = new Set();
let snapshot = null;
const notify = () => {
  snapshot = null;
  listeners.forEach((fn) => fn());
};

// A guest stands in for the active person: blank, memory only, new for each guest.
// The saved profiles and activeId underneath are never touched.
let guestProfile = null;
let guestProfileRun = -1;
function currentGuest() {
  if (!getGuest()) return null;
  if (guestProfileRun !== getGuestRun()) {
    guestProfileRun = getGuestRun();
    guestProfile = {
      id: `guest-${guestProfileRun}`,
      name: "Guest",
      color: "#64748b",
      hand: "right",
      weeklyGoal: DEFAULT_WEEKLY_GOAL,
      ageRange: null,
      isGuest: true,
    };
  }
  return guestProfile;
}
subscribeGuest(notify);

const newId = () => `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function save() {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // Storage blocked: kept for this visit only
  }
}

function load() {
  if (profiles !== undefined) return;
  try {
    const parsed = JSON.parse(localStorage.getItem(PROFILES_KEY));
    if (Array.isArray(parsed)) {
      profiles = parsed;
      activeId = localStorage.getItem(ACTIVE_KEY);
    } else {
      profiles = []; // a brand-new install
    }
  } catch {
    profiles = [];
  }
  if (!profiles.some((p) => p.id === activeId)) activeId = profiles[0]?.id ?? null;
}

// First launch: a ready-to-use profile, so people can explore (and keep their
// progress) right away. Home invites them to add their name when they're ready.
export function ensureProfile() {
  load();
  if (profiles.length) return;
  const p = {
    id: newId(),
    name: "Me",
    color: AVATAR_COLORS[0],
    hand: "right",
    weeklyGoal: DEFAULT_WEEKLY_GOAL,
    ageRange: null,
    createdAt: Date.now(),
    needsSetup: true, // cleared once they set it up; see welcomeDue
  };
  profiles = [p];
  activeId = p.id;
  save();
  notify();
}

// Is "Tell us about you" still to do on the Home setup checklist?
export const welcomeDue = (profile) => Boolean(profile?.needsSetup && !profile.welcomeDismissed);

export function getProfiles() {
  load();
  return profiles;
}

// Whoever is playing now, including a guest
export function getActiveId() {
  return getActiveProfile()?.id ?? null;
}

export function getActiveProfile() {
  load();
  return currentGuest() ?? profiles.find((p) => p.id === activeId) ?? null;
}

// Storage key for one person's own data, e.g. their right-hand baseline
export function profileKey(id, name) {
  return `airgrip.p.${id ?? "none"}.${name}`;
}
export const activeKey = (name) => profileKey(getActiveId(), name);

export function setActiveProfile(id) {
  load();
  if (!profiles.some((p) => p.id === id)) return;
  activeId = id;
  save();
  notify();
}

export function addProfile(fields) {
  load();
  const p = {
    id: newId(),
    name: (fields.name ?? "").trim() || "Me",
    color: fields.color ?? AVATAR_COLORS[profiles.length % AVATAR_COLORS.length],
    hand: fields.hand === "left" ? "left" : "right",
    weeklyGoal: fields.weeklyGoal ?? DEFAULT_WEEKLY_GOAL,
    ageRange: fields.ageRange ?? null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  profiles = [...profiles, p];
  activeId = p.id;
  save();
  notify();
  emit("profileChanged");
  return p.id;
}

export function updateProfile(id, patch) {
  load();
  if (currentGuest()?.id === id) {
    guestProfile = { ...guestProfile, ...patch }; // hand or layout, until the next guest
    notify();
    return;
  }
  profiles = profiles.map((p) =>
    p.id === id ? { ...p, ...patch, name: (patch.name ?? p.name).trim() || p.name, updatedAt: Date.now() } : p
  );
  save();
  notify();
  emit("profileChanged");
}

// Removes the person and everything saved for them on this device.
// remote: the facility removed them, so there's nothing to tell the server.
export function deleteProfile(id, { remote = false } = {}) {
  load();
  const gone = profiles.find((p) => p.id === id);
  profiles = profiles.filter((p) => p.id !== id);
  try {
    const prefix = profileKey(id, "");
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix)) localStorage.removeItem(k);
    }
    const sessions = JSON.parse(localStorage.getItem("airgrip.sessions.v1") ?? "[]");
    if (Array.isArray(sessions)) {
      localStorage.setItem("airgrip.sessions.v1", JSON.stringify(sessions.filter((s) => s.profileId !== id)));
    }
  } catch {
    // Storage blocked: nothing saved to remove
  }
  if (activeId === id) activeId = profiles[0]?.id ?? null;
  save();
  notify();
  emit("profileDeleted", { id, patientId: gone?.patientId ?? null, remote });
}

// --- For the sync engine (a tablet paired with a facility) -----------------
// A profile linked to the server has patientId. syncedAt is when it last
// matched the server; an updatedAt after that means a local edit to upload.

export function markProfileSynced(id, patientId, at) {
  load();
  profiles = profiles.map((p) => (p.id === id ? { ...p, patientId, syncedAt: at } : p));
  save();
  notify();
}

const fromPatient = (row) => ({
  name: row.display_name,
  color: row.color ?? AVATAR_COLORS[0],
  hand: row.hand === "left" ? "left" : "right",
  weeklyGoal: row.weekly_goal ?? DEFAULT_WEEKLY_GOAL,
  ageRange: row.age_range ?? null,
});

// The facility's residents, from the server. Returns the profiles to remove
// (archived there), which the caller deletes once their sessions are uploaded.
// played: ids of profiles with sessions on this device.
export function applyRemotePatients(rows, played = new Set()) {
  load();
  const byPatient = new Map(profiles.map((p) => [p.patientId, p]));
  const archived = [];
  let next = [...profiles];
  for (const row of rows) {
    const local = byPatient.get(row.id);
    const at = Date.parse(row.updated_at);
    if (row.archived_at) {
      if (local) archived.push(local.id);
      continue;
    }
    if (!local) {
      next.push({ id: newId(), patientId: row.id, ...fromPatient(row), createdAt: Date.parse(row.created_at), updatedAt: at, syncedAt: at });
    } else if (!(local.updatedAt > (local.syncedAt ?? 0)) && at > (local.syncedAt ?? 0)) {
      // unchanged here, newer there
      next = next.map((p) => (p.id === local.id ? { ...p, ...fromPatient(row), needsSetup: false, updatedAt: at, syncedAt: at } : p));
    }
  }
  // The ready-made "Me" profile is no use on a facility tablet once residents arrive
  next = next.filter((p) => !(p.needsSetup && !p.patientId && next.some((q) => q.patientId) && !played.has(p.id)));
  if (next.length !== profiles.length || next.some((p, i) => p !== profiles[i])) {
    profiles = next;
    if (!profiles.some((p) => p.id === activeId)) activeId = profiles[0]?.id ?? null;
    save();
    notify();
  }
  return archived;
}

export function subscribeProfiles(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getSnapshot() {
  load();
  if (!snapshot) snapshot = { profiles, active: getActiveProfile() };
  return snapshot;
}

// { profiles, active }
export function useProfiles() {
  return useSyncExternalStore(subscribeProfiles, getSnapshot);
}

export const weeklyGoalOf = (profile) => profile?.weeklyGoal ?? DEFAULT_WEEKLY_GOAL;
// Sessions saved before profiles existed belong to the first profile
export const sessionOwner = (s, list) => s.profileId ?? list[0]?.id ?? null;

export const initialsOf = (name) =>
  (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
