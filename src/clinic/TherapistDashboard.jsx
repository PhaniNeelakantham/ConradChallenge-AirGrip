import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowLeft, Building2, CloudOff, Lock, Plus, RefreshCw, Stethoscope, Users, X } from "lucide-react";
import { getPlan, savePlan, useClinicVersion } from "../data/clinic";
import { patientSummary, relativeDay } from "../data/caseload";
import { getSampleCaseload } from "../data/sampleCaseload";
import { AVATAR_COLORS, sessionOwner, useProfiles } from "../data/profiles";
import { useScrollLock } from "../hooks/useScrollLock";
import { backendEnabled } from "../backend/client";
import { addPatient, loadCaseload, savePlanRemote, signOut, useStaff, watchSessions } from "../backend/staff";
import { getDevice } from "../backend/sync";
import Avatar from "../profiles/Avatar";
import PinGate from "./PinGate";
import StaffGate from "./StaffGate";
import FacilityPanel from "./FacilityPanel";
import PatientDetail from "./PatientDetail";

function PatientRow({ summary: s, selected, onSelect }) {
  const flag = s.alerts.find((a) => a.tone === "bad") ?? s.alerts.find((a) => a.tone === "warn");
  return (
    <button className={`clinic-row${selected ? " is-selected" : ""}`} onClick={onSelect} aria-current={selected || undefined}>
      <Avatar profile={s.profile} size={44} />
      <span className="clinic-row-main">
        <strong>
          {s.profile.name}
          {s.needsAttention && <span className="clinic-row-dot" aria-label="Needs attention" />}
        </strong>
        <span className="clinic-row-sub">{s.plan?.condition || `${s.profile.hand === "left" ? "Left" : "Right"} hand`}</span>
        {flag && <span className={`clinic-row-flag clinic-row-flag--${flag.tone}`}>{flag.text}</span>}
      </span>
      <span className="clinic-row-side">
        <span className="clinic-row-week">
          {s.weekCount}/{s.weeklyGoal}
        </span>
        <span className="clinic-row-last">{relativeDay(s.lastAt)}</span>
      </span>
    </button>
  );
}

function AddResident({ onAdd }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [hand, setHand] = useState("right");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!open) {
    return (
      <button className="btn btn-secondary btn-block clinic-add" onClick={() => setOpen(true)}>
        <Plus size={18} aria-hidden="true" /> Add a resident
      </button>
    );
  }
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onAdd({ name, hand });
      setName("");
      setOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="clinic-add-form" onSubmit={submit}>
      <label className="form-label" htmlFor="add-name">
        Name <small>(first name and initial is enough)</small>
      </label>
      <input id="add-name" className="form-input" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rose T." />
      <div className="chip-row">
        {["right", "left"].map((h) => (
          <button key={h} type="button" className="chip-btn" aria-pressed={hand === h} onClick={() => setHand(h)}>
            {h === "right" ? "Right hand" : "Left hand"}
          </button>
        ))}
      </div>
      {error && <p className="pin-error">{error}</p>}
      <div className="clinic-add-actions">
        <button className="btn btn-primary" disabled={busy}>
          Add
        </button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// The facility's caseload from the server, kept live while the dashboard is open
function useRemoteCaseload(orgId) {
  const [state, setState] = useState({ key: null, data: null, error: null });
  const [version, setVersion] = useState(0); // bump to reload
  const key = orgId ? `${orgId}:${version}` : null;

  useEffect(() => {
    if (!orgId) return undefined;
    let alive = true;
    loadCaseload(orgId).then(
      (data) => alive && setState({ key, data, error: null }),
      (e) => alive && setState((s) => ({ ...s, key, error: e.message }))
    );
    const stop = watchSessions(orgId, (session) =>
      setState((s) =>
        s.data && !s.data.sessions.some((x) => x.uid === session.uid)
          ? { ...s, data: { ...s.data, sessions: [...s.data.sessions, session] } }
          : s
      )
    );
    return () => {
      alive = false;
      stop();
    };
  }, [orgId, key]);

  const status = state.key !== key ? "loading" : state.error ? "error" : "ready";
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const update = useCallback((fn) => setState((s) => (s.data ? { ...s, data: fn(s.data) } : s)), []);
  // Another facility's data never shows while switching
  const data = state.data && state.key?.startsWith(`${orgId}:`) ? state.data : null;
  return { status, data, error: state.error, reload, update };
}

// Therapist tools, full screen: caseload on the left, one patient on the right.
// Three sources: the sample caseload (Demo mode), the facility's server
// (signed in), or the profiles on this device (no backend, or PIN-only).
export default function TherapistDashboard({ demoMode, savedSessions, onClose }) {
  const [localOnly, setLocalOnly] = useState(!backendEnabled);
  const remote = !demoMode && !localOnly;
  const staff = useStaff();
  const org = staff.memberships.find((m) => m.orgId === staff.orgId) ?? null;
  const signedIn = remote && staff.user && org && !staff.recovering;

  const [unlocked, setUnlocked] = useState(demoMode); // PIN mode only
  // Side-by-side screens open on the first patient; phones start at the list
  const [selectedId, setSelectedId] = useState(() =>
    window.matchMedia("(orientation: landscape) and (min-width: 720px)").matches ? "first" : null
  );
  const { profiles } = useProfiles();
  const planVersion = useClinicVersion();
  const server = useRemoteCaseload(signedIn ? org.orgId : null);
  useScrollLock(true);

  // A shared tablet shouldn't stay signed in to a therapist's account
  const close = useCallback(() => {
    if (remote && getDevice()) signOut();
    onClose();
  }, [remote, onClose]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const source = useMemo(() => {
    if (demoMode) {
      const sample = getSampleCaseload();
      return { ...sample, planOf: getPlan, ownerOf: (s) => s.profileId };
    }
    if (remote) {
      if (!server.data) return null;
      return { ...server.data, planOf: (id) => server.data.plans[id] ?? null, ownerOf: (s) => s.profileId };
    }
    return { profiles, sessions: savedSessions, planOf: getPlan, ownerOf: (s) => sessionOwner(s, profiles) };
    // planVersion: recompute after a local plan is saved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoMode, remote, server.data, profiles, savedSessions, planVersion]);

  const summaries = useMemo(() => {
    if (!source) return [];
    const now = Date.now();
    const byOwner = new Map();
    for (const s of source.sessions) {
      const id = source.ownerOf(s);
      if (!byOwner.has(id)) byOwner.set(id, []);
      byOwner.get(id).push(s);
    }
    const list = source.profiles.map((p) => patientSummary(p, byOwner.get(p.id) ?? [], source.planOf(p.id), now));
    // Who needs attention first, then most recently active
    return list.sort((a, b) => b.needsAttention - a.needsAttention || (b.lastAt ?? 0) - (a.lastAt ?? 0));
  }, [source]);

  const onSavePlan = useCallback(
    async (profileId, plan) => {
      if (!remote) return savePlan(profileId, plan);
      const saved = await savePlanRemote(org.orgId, profileId, plan);
      server.update((d) => ({ ...d, plans: { ...d.plans, [profileId]: saved } }));
      return saved;
    },
    [remote, org, server]
  );

  const onAddResident = async (fields) => {
    const color = AVATAR_COLORS[(server.data?.profiles.length ?? 0) % AVATAR_COLORS.length];
    const profile = await addPatient(org.orgId, { ...fields, color });
    server.update((d) => ({ ...d, profiles: [...d.profiles, profile] }));
    setSelectedId(profile.id);
  };

  const showFacility = selectedId === "facility" && signedIn;
  const selected = showFacility
    ? null
    : selectedId === "first"
      ? (summaries[0] ?? null)
      : (summaries.find((s) => s.profile.id === selectedId) ?? null);
  const attention = summaries.filter((s) => s.needsAttention).length;
  const gated = remote ? !signedIn : !unlocked;

  let body;
  if (gated) {
    body = remote ? (
      <StaffGate onLocalOnly={getDevice() ? null : () => setLocalOnly(true)} />
    ) : (
      <PinGate onUnlock={() => setUnlocked(true)} onCancel={close} />
    );
  } else if (remote && !server.data) {
    body = (
      <div className="clinic-empty">
        {server.status === "error" ? (
          <>
            <span className="clinic-empty-icon" aria-hidden="true">
              <CloudOff size={34} />
            </span>
            <h2>Couldn't load the caseload</h2>
            <p>{server.error}</p>
            <button className="btn btn-primary" onClick={server.reload}>
              Try again
            </button>
          </>
        ) : (
          <p>Loading the caseload…</p>
        )}
      </div>
    );
  } else {
    body = (
      <div className="clinic-body">
        <aside className="clinic-roster no-print" aria-label="Caseload">
          <div className="clinic-roster-head">
            <h2>
              <Users size={18} aria-hidden="true" /> {remote ? "Residents" : "Caseload"}
              <span className="clinic-count">{summaries.length}</span>
              {remote && (
                <button className="icon-btn clinic-refresh" onClick={server.reload} aria-label="Refresh" title="Refresh">
                  <RefreshCw size={16} aria-hidden="true" className={server.status === "loading" ? "spin" : ""} />
                </button>
              )}
            </h2>
            {attention > 0 && (
              <p className="clinic-attention">
                <AlertTriangle size={15} aria-hidden="true" /> {attention} need{attention === 1 ? "s" : ""} attention
              </p>
            )}
          </div>
          <div className="clinic-rows">
            {summaries.map((s) => (
              <PatientRow key={s.profile.id} summary={s} selected={s === selected} onSelect={() => setSelectedId(s.profile.id)} />
            ))}
          </div>
          {remote && <AddResident onAdd={onAddResident} />}
          {remote && summaries.length === 0 && (
            <p className="clinic-fine">
              Add residents here, or pair a device: everyone on it joins {org.orgName} with their history.
            </p>
          )}
          {!demoMode && !remote && (
            <p className="clinic-fine">Everyone with a profile on this device. Turn on Demo mode to see a sample caseload.</p>
          )}
        </aside>

        <main className="clinic-detail">
          {showFacility ? (
            <FacilityPanel org={org} />
          ) : selected ? (
            <PatientDetail summary={selected} onSavePlan={onSavePlan} />
          ) : (
            <div className="clinic-empty">
              <span className="clinic-empty-icon" aria-hidden="true">
                <Users size={34} />
              </span>
              <h2>Choose a patient</h2>
              <p>See their range of motion, tremor and activity, and set their goals.</p>
            </div>
          )}
        </main>
      </div>
    );
  }

  return createPortal(
    <div
      className={`clinic${selected || showFacility ? " has-selection" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Therapist dashboard"
    >
      <header className="clinic-bar no-print">
        {(selected || showFacility) && !gated ? (
          <button className="icon-btn clinic-back" onClick={() => setSelectedId(null)} aria-label="Back to caseload">
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
        ) : null}
        <div className="clinic-bar-title">
          <span className="clinic-bar-icon" aria-hidden="true">
            <Stethoscope size={20} />
          </span>
          Therapist dashboard
          {demoMode && <span className="clinic-sample">Sample caseload</span>}
        </div>
        {signedIn && (
          <button
            className="btn btn-secondary clinic-org"
            onClick={() => setSelectedId("facility")}
            aria-pressed={showFacility}
          >
            <Building2 size={16} aria-hidden="true" /> <span>{org.orgName}</span>
          </button>
        )}
        {unlocked && !demoMode && !remote && (
          <button className="btn btn-secondary clinic-lock" onClick={close}>
            <Lock size={16} aria-hidden="true" /> Lock
          </button>
        )}
        <button className="icon-btn" onClick={close} aria-label="Close therapist dashboard">
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      {body}
    </div>,
    document.body
  );
}
