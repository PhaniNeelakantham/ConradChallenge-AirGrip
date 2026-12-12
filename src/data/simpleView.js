import { getActiveId, updateProfile, useProfiles } from "./profiles";

// Simple view: only the essentials, per person (kept on this device, not synced)
export function useSimpleView() {
  const { active } = useProfiles();
  return active?.view === "simple";
}

export function setSimpleView(on) {
  const id = getActiveId();
  if (id) updateProfile(id, { view: on ? "simple" : "full" });
}
