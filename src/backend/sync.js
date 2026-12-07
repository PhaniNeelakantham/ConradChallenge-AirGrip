import { useSyncExternalStore } from "react";
import { deviceClient, friendlyError, liveChannel } from "./client";
import { on } from "./events";
import { uuid } from "./ids";
import { baselineToRow, profileToPatient, rowToPlan, rowToSession, sessionToRow } from "./mappers";
import { applyRemotePatients, deleteProfile, getProfiles, markProfileSynced, sessionOwner } from "../data/profiles";
import { getSessionsForSync, markSessionsSynced, mergeRemoteSessions } from "../data/sessionStore";
import { applyRemotePlan } from "../data/clinic";
import { applyRemoteBaseline } from "../data/baseline";

// A tablet paired with a facility. Play always works offline from this
// device's storage; this copies it to the server when there's a connection
// and brings back the facility's residents, plans and other tablets' play.
//   up:   new residents, profile edits, sessions, baselines, removals
//   down: residents, plans, latest baselines, sessions from other tablets
// Sessions and baselines have ids made here, so retrying never duplicates.

const DEVICE_KEY = "airgrip.device";
const OUTBOX_KEY = "airgrip.outbox.v1"; // baselines and removals waiting to upload
const CURSOR_KEY = "airgrip.sync.cursor"; // newest server session already pulled
const LAST_KEY = "airgrip.sync.last";
const NOTICE_KEY = "airgrip.sync.notice"; // why the device was disconnected, until it pairs again
const PERIOD_MS = 2 * 60 * 1000;
const PAGE = 1000; // Supabase's default row limit per request

const readJson = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: kept for this visit only
  }
};

// --- State the UI shows ------------------------------------------------------
let device = readJson(DEVICE_KEY, null); // { orgId, orgName, name, pairedAt }
let status = { state: "idle", lastSyncAt: readJson(LAST_KEY, null), error: readJson(NOTICE_KEY, null), waiting: 0 };
const listeners = new Set();
let snapshot = null;
const notify = () => {
  snapshot = null;
  listeners.forEach((fn) => fn());
};
const setStatus = (patch) => {
  status = { ...status, ...patch };
  notify();
};

export const getDevice = () => device;

function getSnapshot() {
  if (!snapshot) snapshot = { device, ...status };
  return snapshot;
}
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// { device, state: idle | syncing | offline | error, lastSyncAt, error, waiting }
export const useSync = () => useSyncExternalStore(subscribe, getSnapshot);

// --- Outbox ------------------------------------------------------------------
const outbox = () => readJson(OUTBOX_KEY, []);
const setOutbox = (items) => writeJson(OUTBOX_KEY, items.length ? items : null);

on("baselineSaved", ({ profileId, hand, baseline }) => {
  if (!device || !profileId) return;
  setOutbox([...outbox(), { type: "baseline", uid: uuid(), profileId, hand, baseline }]);
  schedule();
});

on("profileDeleted", ({ patientId, remote }) => {
  if (!device || !patientId || remote) return;
  setOutbox([...outbox(), { type: "archive", patientId }]);
  schedule();
});

on("sessionAdded", () => schedule());
on("profileChanged", () => schedule());

// --- Pairing -------------------------------------------------------------------

// Uses a 6-digit code from the therapist dashboard
export async function pairDevice(code, name) {
  if (!deviceClient) throw new Error("No server is set up for this app.");
  const { data: current } = await deviceClient.auth.getSession();
  if (!current.session) {
    const { error } = await deviceClient.auth.signInAnonymously();
    if (error) throw new Error(friendlyError(error));
  }
  const { data, error } = await deviceClient.rpc("redeem_join_code", {
    join_code: String(code).replace(/\D/g, ""),
    label: name || null,
  });
  if (error) throw new Error(friendlyError(error));
  if (data?.error) throw new Error(data.error);
  if (data?.kind !== "device") throw new Error("That's an invite for a therapist, not a device pairing code.");
  device = { orgId: data.org_id, orgName: data.org_name, name: name || null, pairedAt: Date.now() };
  writeJson(DEVICE_KEY, device);
  writeJson(CURSOR_KEY, null);
  writeJson(NOTICE_KEY, null);
  setStatus({ error: null });
  startSync();
  await syncNow();
  return device;
}

// Stops syncing. Everything already on this tablet stays here.
export async function unpairDevice() {
  stopSync();
  device = null;
  writeJson(DEVICE_KEY, null);
  writeJson(CURSOR_KEY, null);
  setOutbox([]);
  setStatus({ state: "idle", error: null, waiting: 0 });
  await deviceClient?.auth.signOut().catch(() => {});
}

// --- Syncing -------------------------------------------------------------------
let running = null;
let again = false;
let timer = null;
let debounce = null;
let stopChannel = null;

export function schedule(delay = 1500) {
  if (!device) return;
  clearTimeout(debounce);
  debounce = setTimeout(syncNow, delay);
}

// One sync at a time; a request during one runs once more afterwards
export function syncNow() {
  if (!device || !deviceClient) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await syncOnce();
    } while (again && device);
    running = null;
  })();
  return running;
}

async function syncOnce() {
  if (!navigator.onLine) {
    setStatus({ state: "offline", waiting: countWaiting() });
    return;
  }
  setStatus({ state: "syncing" });
  try {
    const { data: check, error } = await deviceClient.rpc("device_checkin");
    if (error) throw error;
    if (!check) {
      // The facility unpaired this tablet
      await unpairDevice();
      const notice = "The facility disconnected this device. Everything played here is still on it. Pair again to keep syncing.";
      writeJson(NOTICE_KEY, notice);
      setStatus({ state: "error", error: notice });
      return;
    }
    if (check.org_name !== device.orgName) {
      device = { ...device, orgName: check.org_name };
      writeJson(DEVICE_KEY, device);
    }
    await pushPatients();
    await pushSessions();
    await pushOutbox();
    await pullAll();
    const now = Date.now();
    writeJson(LAST_KEY, now);
    setStatus({ state: "idle", lastSyncAt: now, error: null, waiting: countWaiting() });
  } catch (e) {
    setStatus({
      state: navigator.onLine ? "error" : "offline",
      error: friendlyError(e),
      waiting: countWaiting(),
    });
  }
}

const must = ({ data, error }) => {
  if (error) throw error;
  return data;
};

function playedProfiles() {
  const list = getProfiles();
  return new Set(getSessionsForSync().map((s) => sessionOwner(s, list)));
}

// New people on this tablet become residents; edits go up
async function pushPatients() {
  const played = playedProfiles();
  for (const p of getProfiles()) {
    const row = profileToPatient(p, device.orgId);
    if (!p.patientId) {
      // The untouched starter profile isn't a resident
      if (p.needsSetup && !played.has(p.id)) continue;
      const created = must(await deviceClient.from("patients").insert(row).select("id").single());
      markProfileSynced(p.id, created.id, Date.now());
    } else if ((p.updatedAt ?? 0) > (p.syncedAt ?? 0)) {
      const { org_id: _org, ...patch } = row;
      must(await deviceClient.from("patients").update(patch).eq("id", p.patientId));
      markProfileSynced(p.id, p.patientId, Date.now());
    }
  }
}

async function pushSessions() {
  const list = getProfiles();
  const patientOf = new Map(list.filter((p) => p.patientId).map((p) => [p.id, p.patientId]));
  const pending = getSessionsForSync().filter((s) => !s.syncedAt && patientOf.has(sessionOwner(s, list)));
  for (let i = 0; i < pending.length; i += 200) {
    const chunk = pending.slice(i, i + 200);
    const rows = chunk.map((s) => sessionToRow(s, patientOf.get(sessionOwner(s, list)), device.orgId));
    must(await deviceClient.from("sessions").upsert(rows, { onConflict: "id", ignoreDuplicates: true }));
    markSessionsSynced(chunk.map((s) => s.uid));
  }
}

async function pushOutbox() {
  const patientOf = new Map(getProfiles().map((p) => [p.id, p.patientId]));
  let items = outbox();
  for (const item of [...items]) {
    if (item.type === "baseline") {
      const patientId = patientOf.get(item.profileId);
      if (patientId === undefined) {
        items = items.filter((x) => x !== item); // that person was removed
        continue;
      }
      if (!patientId) continue; // waits until they're a resident on the server
      must(
        await deviceClient
          .from("baselines")
          .upsert(baselineToRow(item, patientId, device.orgId), { onConflict: "id", ignoreDuplicates: true })
      );
    } else if (item.type === "archive") {
      must(
        await deviceClient.from("patients").update({ archived_at: new Date().toISOString() }).eq("id", item.patientId)
      );
    }
    items = items.filter((x) => x !== item);
    setOutbox(items);
  }
  setOutbox(items);
}

async function pullAll() {
  const patients = must(await deviceClient.from("patients").select("*").eq("org_id", device.orgId));
  const toRemove = applyRemotePatients(patients, playedProfiles());

  // Residents removed at the facility: leave once nothing of theirs is waiting
  const before = getProfiles();
  const waiting = new Set(getSessionsForSync().filter((s) => !s.syncedAt).map((s) => sessionOwner(s, before)));
  for (const id of toRemove) if (!waiting.has(id)) deleteProfile(id, { remote: true });

  const profiles = getProfiles();
  const profileOf = new Map(profiles.filter((p) => p.patientId).map((p) => [p.patientId, p.id]));

  const plans = must(await deviceClient.from("plans").select("*").eq("org_id", device.orgId));
  const planOf = new Map(plans.map((r) => [r.patient_id, r]));
  for (const [patientId, profileId] of profileOf) applyRemotePlan(profileId, rowToPlan(planOf.get(patientId)));

  // Newest baseline per person and hand
  const baselines = must(
    await deviceClient
      .from("baselines")
      .select("patient_id, hand, data, taken_at")
      .eq("org_id", device.orgId)
      .order("taken_at", { ascending: false })
      .limit(500)
  );
  const seen = new Set();
  for (const b of baselines) {
    const k = `${b.patient_id}:${b.hand}`;
    if (seen.has(k) || !profileOf.has(b.patient_id)) continue;
    seen.add(k);
    applyRemoteBaseline(profileOf.get(b.patient_id), b.hand, b.data);
  }

  // Sessions from the facility's other tablets, a page at a time
  const { data: auth } = await deviceClient.auth.getUser();
  let cursor = readJson(CURSOR_KEY, null);
  for (;;) {
    let q = deviceClient
      .from("sessions")
      .select("*")
      .eq("org_id", device.orgId)
      .order("created_at", { ascending: true })
      .limit(PAGE);
    if (cursor) q = q.gt("created_at", cursor);
    const rows = must(await q);
    if (!rows.length) break;
    mergeRemoteSessions(
      rows
        .filter((r) => r.recorded_by !== auth.user?.id && profileOf.has(r.patient_id))
        .map((r) => rowToSession(r, profileOf.get(r.patient_id)))
    );
    cursor = rows[rows.length - 1].created_at;
    writeJson(CURSOR_KEY, cursor);
    if (rows.length < PAGE) break;
  }
}

function countWaiting() {
  const list = getProfiles();
  const sessions = getSessionsForSync().filter((s) => !s.syncedAt && list.some((p) => p.id === sessionOwner(s, list))).length;
  return sessions + outbox().length;
}

// --- Background --------------------------------------------------------------
const onOnline = () => syncNow();
const onOffline = () => setStatus({ state: "offline" });
const onVisible = () => document.visibilityState === "visible" && syncNow();

export function startSync() {
  if (!device || !deviceClient || timer) return;
  timer = setInterval(syncNow, PERIOD_MS);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  document.addEventListener("visibilitychange", onVisible);
  // A therapist's change shows up right away
  stopChannel = liveChannel(deviceClient, "device", (channel) =>
    channel
      .on("postgres_changes", { event: "*", schema: "public", table: "plans" }, () => schedule(300))
      .on("postgres_changes", { event: "*", schema: "public", table: "patients" }, () => schedule(300))
  );
  syncNow();
}

function stopSync() {
  clearInterval(timer);
  clearTimeout(debounce);
  timer = null;
  window.removeEventListener("online", onOnline);
  window.removeEventListener("offline", onOffline);
  document.removeEventListener("visibilitychange", onVisible);
  stopChannel?.();
  stopChannel = null;
}
