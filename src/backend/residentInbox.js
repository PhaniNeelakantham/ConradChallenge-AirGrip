import { useSyncExternalStore } from "react";
import { deviceClient } from "./client";
import { getDevice } from "./sync";
import { loadUnreadFromStaff, watchMessages } from "./messages";

// On a facility device: how many unread therapist messages each resident has,
// kept live so the Messages tab can show a badge
let counts = {};
let stop = null;
let watchingOrg = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

async function refresh() {
  const device = getDevice();
  if (!device) return;
  try {
    counts = await loadUnreadFromStaff(deviceClient, device.orgId);
    notify();
  } catch {
    // Offline: keep the last counts
  }
}

// Call when pairing changes; safe to call repeatedly
export function syncInbox() {
  const device = getDevice();
  const org = device?.orgId ?? null;
  if (org === watchingOrg) return;
  stop?.();
  stop = null;
  watchingOrg = org;
  counts = {};
  notify();
  if (!org || !deviceClient) return;
  refresh();
  const stopWatch = watchMessages(deviceClient, org, refresh);
  // Belt and braces: also check when the app comes back into view, and every minute
  const onVisible = () => document.visibilityState === "visible" && refresh();
  document.addEventListener("visibilitychange", onVisible);
  const timer = setInterval(refresh, 60 * 1000);
  stop = () => {
    stopWatch();
    document.removeEventListener("visibilitychange", onVisible);
    clearInterval(timer);
  };
}

export const refreshInbox = refresh;

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useUnreadCounts = () => useSyncExternalStore(subscribe, () => counts);
