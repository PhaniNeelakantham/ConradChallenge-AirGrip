// Converting between the app's records and the database's rows.
// The app's own shapes stay the same everywhere, so the dashboard and the
// charts work on server data without changes.

const LOCAL_ONLY = new Set(["id", "uid", "profileId", "syncedAt"]);
const iso = (ms) => new Date(ms).toISOString();
const num = (v) => (Number.isFinite(v) ? v : null);

export function sessionToRow(s, patientId, orgId) {
  const data = Object.fromEntries(Object.entries(s).filter(([k]) => !LOCAL_ONLY.has(k)));
  return {
    id: s.uid,
    org_id: orgId, // the server sets it from the patient anyway
    patient_id: patientId,
    game_id: String(s.game ?? "unknown"),
    played_at: iso(s.timestamp),
    hand: s.hand === "left" || s.hand === "right" ? s.hand : null,
    duration_s: num(s.durationS),
    tremor_deg: num(s.tremorDeg),
    avg_force_psi: num(s.avgForcePsi),
    data,
  };
}

// profileId: whose profile it belongs to in the app
export function rowToSession(row, profileId = row.patient_id) {
  return {
    ...row.data,
    game: row.game_id,
    timestamp: Date.parse(row.played_at),
    hand: row.hand ?? row.data?.hand,
    uid: row.id,
    id: row.id,
    profileId,
    syncedAt: Date.parse(row.created_at),
  };
}

export function profileToPatient(p, orgId) {
  return {
    org_id: orgId,
    display_name: (p.name ?? "").trim().slice(0, 40) || "Resident",
    hand: p.hand === "left" ? "left" : "right",
    color: /^#[0-9a-fA-F]{6}$/.test(p.color ?? "") ? p.color : null,
    weekly_goal: Math.max(1, Math.min(14, p.weeklyGoal ?? 5)),
    age_range: p.ageRange ?? null,
  };
}

// For the dashboard: a patient row as an app profile (id = the patient's id)
export function patientToProfile(row) {
  return {
    id: row.id,
    patientId: row.id,
    name: row.display_name,
    color: row.color ?? "#5b6cf0",
    hand: row.hand,
    weeklyGoal: row.weekly_goal,
    ageRange: row.age_range,
    createdAt: Date.parse(row.created_at),
  };
}

// condition comes from clinical_notes, which only staff can read
export function rowToPlan(row, condition = "") {
  if (!row) return null;
  return {
    targets: row.targets ?? {},
    repGoal: row.rep_goal,
    games: row.games?.length ? row.games : null,
    note: row.note ?? "",
    condition: condition ?? "",
    updatedAt: Date.parse(row.updated_at),
  };
}

export function planToRow(patientId, orgId, plan) {
  return {
    patient_id: patientId,
    org_id: orgId,
    targets: plan.targets,
    rep_goal: plan.repGoal,
    games: plan.games,
    note: plan.note,
  };
}

export const baselineToRow = (item, patientId, orgId) => ({
  id: item.uid,
  org_id: orgId,
  patient_id: patientId,
  hand: item.hand,
  taken_at: iso(item.baseline.at),
  data: item.baseline,
});
