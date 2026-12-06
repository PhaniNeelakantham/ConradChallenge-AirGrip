import { useSyncExternalStore } from "react";
import { getDevice, useSync } from "../backend/sync";

// People using AirGrip on their own can hide the Therapist button in the nav.
// It always shows on a tablet paired with a facility, where staff need it.
const KEY = "airgrip.hideTherapistButton";
let hidden; // undefined = not loaded yet
const listeners = new Set();

function getHidden() {
  if (hidden === undefined) {
    try {
      hidden = localStorage.getItem(KEY) === "on";
    } catch {
      hidden = false;
    }
  }
  return hidden;
}

export function setTherapistButtonShown(show) {
  hidden = !show;
  try {
    if (hidden) localStorage.setItem(KEY, "on");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: remembered for this visit only
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// { shown, canHide }
export function useTherapistButton() {
  const prefHidden = useSyncExternalStore(subscribe, getHidden);
  const { device } = useSync();
  const paired = Boolean(device ?? getDevice());
  return { shown: paired || !prefHidden, canHide: !paired };
}
