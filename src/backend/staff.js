import { useSyncExternalStore } from "react";
import { friendlyError, staffClient } from "./client";
import { cleanPlan } from "../data/clinic";
import { patientToProfile, planToRow, profileToPatient, rowToPlan, rowToSession } from "./mappers";

// Therapist and admin accounts, for the dashboard. Separate from the tablet's
// own sign-in (sync.js), so a therapist can sign in on a resident's tablet
// without unpairing it.

const ORG_KEY = "airgrip.staff.org";
const PAGE = 1000;

let state = {
  ready: !staffClient, // false until the saved sign-in has been read
  user: null,
  memberships: [], // [{ orgId, orgName, role, displayName }]
  orgId: null,
  recovering: false, // opened a password reset link
};
const listeners = new Set();
const set = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useStaff = () => useSyncExternalStore(subscribe, () => state);

const must = ({ data, error }) => {
  if (error) throw new Error(friendlyError(error));
  return data;
};

async function loadMemberships(user) {
  if (!user) {
    set({ ready: true, user: null, memberships: [], orgId: null });
    return;
  }
  try {
    const rows = must(
      await staffClient
        .from("memberships")
        .select("org_id, role, display_name, organizations(name)")
        .eq("user_id", user.id)
    );
    const memberships = rows.map((r) => ({
      orgId: r.org_id,
      orgName: r.organizations?.name ?? "Your facility",
      role: r.role,
      displayName: r.display_name,
    }));
    let saved = null;
    try {
      saved = localStorage.getItem(ORG_KEY);
    } catch {
      // no saved choice
    }
    const orgId = memberships.find((m) => m.orgId === saved)?.orgId ?? memberships[0]?.orgId ?? null;
    set({ ready: true, user, memberships, orgId, loadError: null });
  } catch (e) {
    set({ ready: true, user, loadError: e.message });
  }
}

if (staffClient) {
  staffClient.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") set({ recovering: true });
    const user = session?.user ?? null;
    if (event === "TOKEN_REFRESHED" && user?.id === state.user?.id) return;
    // Supabase asks not to await its calls inside this callback
    setTimeout(() => loadMemberships(user), 0);
  });
}

export const refreshMemberships = () => loadMemberships(state.user);

export function setActiveOrg(orgId) {
  try {
    localStorage.setItem(ORG_KEY, orgId);
  } catch {
    // not remembered
  }
  set({ orgId });
}

// --- Accounts ------------------------------------------------------------------
const redirectTo = () => `${window.location.origin}${window.location.pathname}`;

export async function signIn(email, password) {
  must(await staffClient.auth.signInWithPassword({ email: email.trim(), password }));
}

// Returns true when the account needs an email confirmation first
export async function signUp(email, password, name) {
  const data = must(
    await staffClient.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: redirectTo(), data: { display_name: name?.trim() || null } },
    })
  );
  return !data.session;
}

export async function sendPasswordReset(email) {
  must(await staffClient.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectTo() }));
}

export async function setNewPassword(password) {
  must(await staffClient.auth.updateUser({ password }));
  set({ recovering: false });
}

export async function signOut() {
  await staffClient?.auth.signOut().catch(() => {});
  set({ user: null, memberships: [], orgId: null, recovering: false });
}

// --- Organization ----------------------------------------------------------------
export async function createOrganization(name, myName) {
  const orgId = must(await staffClient.rpc("create_organization", { org_name: name.trim(), my_name: myName || null }));
  setActiveOrg(orgId);
  await refreshMemberships();
  return orgId;
}

export async function joinWithInvite(code, myName) {
  const res = must(
    await staffClient.rpc("redeem_join_code", { join_code: String(code).replace(/\D/g, ""), label: myName || null })
  );
  if (res?.error) throw new Error(res.error);
  if (res.kind === "device") throw new Error("That's a tablet pairing code. Ask your admin for a therapist invite.");
  setActiveOrg(res.org_id);
  await refreshMemberships();
  return res;
}

// kind: "device" (pair a tablet, 15 minutes) or "therapist" / "admin" (invite, 3 days)
export async function createJoinCode(orgId, kind = "device") {
  return must(await staffClient.rpc("create_join_code", { org: orgId, code_kind: kind }));
}

export async function listDevices(orgId) {
  return must(
    await staffClient
      .from("devices")
      .select("id, name, created_at, last_seen_at")
      .eq("org_id", orgId)
      .is("revoked_at", null)
      .order("created_at")
  );
}

export async function revokeDevice(id) {
  must(await staffClient.from("devices").update({ revoked_at: new Date().toISOString() }).eq("id", id));
}

export async function listMembers(orgId) {
  return must(await staffClient.from("memberships").select("user_id, role, display_name, created_at").eq("org_id", orgId));
}

// --- Caseload --------------------------------------------------------------------

// Everything the dashboard shows for one organization, in the app's own shapes
export async function loadCaseload(orgId) {
  const [patients, plans, notes] = await Promise.all([
    staffClient.from("patients").select("*").eq("org_id", orgId).is("archived_at", null).order("display_name").then(must),
    staffClient.from("plans").select("*").eq("org_id", orgId).then(must),
    staffClient.from("clinical_notes").select("patient_id, condition").eq("org_id", orgId).then(must),
  ]);
  const conditionOf = new Map(notes.map((n) => [n.patient_id, n.condition]));
  const sessions = [];
  for (let from = 0; ; from += PAGE) {
    const rows = must(
      await staffClient
        .from("sessions")
        .select("*")
        .eq("org_id", orgId)
        .order("played_at")
        .range(from, from + PAGE - 1)
    );
    sessions.push(...rows.map((r) => rowToSession(r)));
    if (rows.length < PAGE) break;
  }
  return {
    profiles: patients.map(patientToProfile),
    sessions,
    plans: Object.fromEntries(
      [...new Set([...plans.map((r) => r.patient_id), ...conditionOf.keys()])].map((id) => [
        id,
        rowToPlan(plans.find((r) => r.patient_id === id) ?? { patient_id: id, targets: {}, rep_goal: 10, updated_at: new Date(0).toISOString() }, conditionOf.get(id)),
      ])
    ),
  };
}

export async function savePlanRemote(orgId, patientId, plan) {
  const clean = cleanPlan(plan);
  const [row] = await Promise.all([
    staffClient
      .from("plans")
      .upsert(planToRow(patientId, orgId, clean), { onConflict: "patient_id" })
      .select()
      .single()
      .then(must),
    staffClient
      .from("clinical_notes")
      .upsert({ patient_id: patientId, org_id: orgId, condition: clean.condition }, { onConflict: "patient_id" })
      .then(must),
  ]);
  return rowToPlan(row, clean.condition);
}

export async function addPatient(orgId, fields) {
  const row = must(await staffClient.from("patients").insert(profileToPatient(fields, orgId)).select().single());
  return patientToProfile(row);
}

// New sessions as residents play, on any of the facility's tablets
export function watchSessions(orgId, onSession) {
  const channel = staffClient
    .channel(`sessions-${orgId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "sessions", filter: `org_id=eq.${orgId}` },
      (payload) => onSession(rowToSession(payload.new))
    )
    .subscribe();
  return () => staffClient.removeChannel(channel);
}
