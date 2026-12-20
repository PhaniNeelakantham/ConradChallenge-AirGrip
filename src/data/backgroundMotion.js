import { useSyncExternalStore } from "react";

// The slow wave pattern behind the main screens: on unless turned off in Settings.
// Devices set to "reduce motion" always get still waves (see index.css).
const KEY = "airgrip.bgMotion";
let on; // undefined = not loaded yet
const listeners = new Set();

export function getBackgroundMotion() {
  if (on === undefined) {
    try {
      on = localStorage.getItem(KEY) !== "off";
    } catch {
      on = true;
    }
  }
  return on;
}

export function setBackgroundMotion(next) {
  on = Boolean(next);
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    // Storage blocked: remembered for this visit only
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useBackgroundMotion() {
  return useSyncExternalStore(subscribe, getBackgroundMotion);
}
