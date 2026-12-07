import { useEffect, useSyncExternalStore } from "react";

// The therapist workspace's colour theme: "system" (follow the device),
// "light" or "dark". Saved on this device; applied as data-theme on <html>.
const KEY = "airgrip.ws.theme";
const THEMES = ["system", "light", "dark"];
let theme;
const listeners = new Set();

export function getWorkspaceTheme() {
  if (theme === undefined) {
    try {
      const saved = localStorage.getItem(KEY);
      theme = THEMES.includes(saved) ? saved : "system";
    } catch {
      theme = "system";
    }
  }
  return theme;
}

export function setWorkspaceTheme(next) {
  theme = THEMES.includes(next) ? next : "system";
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage blocked: kept for this visit only
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// Current theme, applied to the page while the workspace is open
export function useWorkspaceTheme() {
  const value = useSyncExternalStore(subscribe, getWorkspaceTheme);
  useEffect(() => {
    const root = document.documentElement;
    if (value === "system") delete root.dataset.theme;
    else root.dataset.theme = value;
    return () => {
      delete root.dataset.theme;
    };
  }, [value]);
  return value;
}
