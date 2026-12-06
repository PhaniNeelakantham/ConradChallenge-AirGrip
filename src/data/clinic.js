import { useSyncExternalStore } from "react";
import { getActiveProfile, profileKey, subscribeProfiles } from "./profiles";

// Therapist tools: per-patient plans (range-of-motion targets, assigned games,
// a note) and the PIN that keeps patients out of the therapist dashboard.
// Plans are saved on this device; on a tablet paired with a facility they come
// from the server (backend/sync.js calls applyRemotePlan).

const PIN_KEY = "airgrip.clinic.pin";
const listeners = new Set();
let version = 0; // bumps on every plan change
const notify = () => {
  version++;
  listeners.forEach((fn) => fn());
};

// ---------------------------------------------------------------------------
// Motions. The baseline and games measure screen directions with the hand held
// palm-down: tilt up/down (pitch), turn right/left like a doorknob (roll) and
// wave right/left (yaw). Which clinical motion a turn or wave is depends on the
// hand: turning a right hand clockwise rotates the palm up (supination), and
// waving it right bends toward the little finger (ulnar deviation).
// ---------------------------------------------------------------------------
export const MOTIONS = [
  { id: "extension", label: "Wrist extension", plain: "Tilt hand up", axis: "pitch", group: "Flexion / extension", normal: 70 },
  { id: "flexion", label: "Wrist flexion", plain: "Tilt hand down", axis: "pitch", group: "Flexion / extension", normal: 80 },
  { id: "supination", label: "Supination", plain: "Turn palm up", axis: "roll", group: "Forearm rotation", normal: 80 },
  { id: "pronation", label: "Pronation", plain: "Turn palm down", axis: "roll", group: "Forearm rotation", normal: 80 },
  { id: "radial", label: "Radial deviation", plain: "Bend toward thumb", axis: "yaw", group: "Side bend", normal: 20 },
  { id: "ulnar", label: "Ulnar deviation", plain: "Bend toward little finger", axis: "yaw", group: "Side bend", normal: 30 },
];
// `normal`: typical healthy adult active range in degrees (AAOS reference values),
// shown to therapists for context only.

export const motionById = (id) => MOTIONS.find((m) => m.id === id);

// +1 when the motion reads as positive on its axis (up / right), -1 when negative
export function motionSign(id, hand = "right") {
  const flip = hand === "left" ? -1 : 1;
  switch (id) {
    case "extension":
      return 1;
    case "flexion":
      return -1;
    case "supination":
      return flip;
    case "pronation":
      return -flip;
    case "ulnar":
      return flip;
    case "radial":
      return -flip;
    default:
      return 1;
  }
}

// Screen direction a motion moves in (the names the games' tuning uses)
export function motionDirection(id, hand = "right") {
  const m = motionById(id);
  const positive = motionSign(id, hand) > 0;
  if (m.axis === "pitch") return positive ? "up" : "down";
  return positive ? "right" : "left";
}

// Which motions a game exercises
export const GAME_AXES = {
  "tilt-maze": ["pitch", "roll"],
  garden: ["pitch"],
  "balloon-rescue": ["roll"],
  fishing: ["pitch", "roll", "yaw"],
  "squeeze-pop": [],
};

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------
export const TARGET_MIN = 5;
export const TARGET_MAX = 90;
export const DEFAULT_REP_GOAL = 10;
export const REP_GOALS = [5, 10, 15, 20];

const planKey = (profileId) => profileKey(profileId, "clinicPlan");
const plans = {}; // profileId -> plan | null
const demoPlans = {}; // sample caseload, memory only

const isPlan = (p) => p && typeof p === "object" && p.targets && typeof p.targets === "object";

export function getPlan(profileId) {
  if (!profileId) return null;
  if (profileId in demoPlans) return demoPlans[profileId];
  if (!(profileId in plans)) {
    try {
      const parsed = JSON.parse(localStorage.getItem(planKey(profileId)));
      plans[profileId] = isPlan(parsed) ? parsed : null;
    } catch {
      plans[profileId] = null;
    }
  }
  return plans[profileId];
}

// Within the allowed ranges and lengths
export function cleanPlan(plan) {
  return {
    targets: Object.fromEntries(
      MOTIONS.map((m) => {
        const v = plan.targets?.[m.id];
        return [m.id, Number.isFinite(v) ? Math.max(TARGET_MIN, Math.min(TARGET_MAX, Math.round(v))) : null];
      })
    ),
    repGoal: plan.repGoal ?? DEFAULT_REP_GOAL,
    games: Array.isArray(plan.games) && plan.games.length ? plan.games : null,
    note: (plan.note ?? "").trim().slice(0, 280),
    condition: (plan.condition ?? "").trim().slice(0, 80), // therapist-only context, e.g. "Post-stroke"
    updatedAt: Date.now(),
  };
}

export function savePlan(profileId, plan) {
  const clean = cleanPlan(plan);
  if (profileId in demoPlans) {
    demoPlans[profileId] = clean;
  } else {
    plans[profileId] = clean;
    try {
      localStorage.setItem(planKey(profileId), JSON.stringify(clean));
    } catch {
      // Storage blocked: kept for this visit only
    }
  }
  notify();
  return clean;
}

// A plan from the server, kept as is (including when it was changed)
export function applyRemotePlan(profileId, plan) {
  const current = getPlan(profileId);
  if ((current?.updatedAt ?? 0) === (plan?.updatedAt ?? 0)) return;
  plans[profileId] = plan;
  try {
    if (plan) localStorage.setItem(planKey(profileId), JSON.stringify(plan));
    else localStorage.removeItem(planKey(profileId));
  } catch {
    // Storage blocked: kept for this visit only
  }
  notify();
}

// Sample caseload plans live in memory so Demo mode never touches real data
export function registerDemoPlan(profileId, plan) {
  if (!(profileId in demoPlans)) demoPlans[profileId] = plan;
}

export const activeTargets = (plan) =>
  plan ? MOTIONS.filter((m) => Number.isFinite(plan.targets?.[m.id])).map((m) => ({ ...m, target: plan.targets[m.id] })) : [];

// The plan for whoever is playing now
export const getActivePlan = () => getPlan(getActiveProfile()?.id);

export function subscribeClinic(fn) {
  listeners.add(fn);
  const off = subscribeProfiles(fn);
  return () => {
    listeners.delete(fn);
    off();
  };
}

export function useActivePlan() {
  return useSyncExternalStore(subscribeClinic, getActivePlan);
}

// Re-render when any plan changes (the dashboard shows many at once)
export function useClinicVersion() {
  return useSyncExternalStore(subscribeClinic, () => version);
}

export function usePlan(profileId) {
  return useSyncExternalStore(subscribeClinic, () => getPlan(profileId));
}

// ---------------------------------------------------------------------------
// Therapist PIN (a light lock for a shared tablet, not real security: that
// arrives with accounts on the backend)
// ---------------------------------------------------------------------------
async function hashPin(pin) {
  const data = new TextEncoder().encode(`airgrip-clinic:${pin}`);
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `plain:${pin}`; // insecure contexts (plain http on a LAN) have no subtle crypto
}

export function hasPin() {
  try {
    return Boolean(localStorage.getItem(PIN_KEY));
  } catch {
    return false;
  }
}

export async function setPin(pin) {
  const h = await hashPin(pin);
  try {
    localStorage.setItem(PIN_KEY, h);
  } catch {
    // Storage blocked: no PIN is kept
  }
}

export async function checkPin(pin) {
  try {
    return localStorage.getItem(PIN_KEY) === (await hashPin(pin));
  } catch {
    return false;
  }
}

export function clearPin() {
  try {
    localStorage.removeItem(PIN_KEY);
  } catch {
    // nothing to clear
  }
}
