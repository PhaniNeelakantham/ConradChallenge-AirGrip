import { useCallback, useEffect, useMemo, useState } from "react";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CloudOff,
  FlaskConical,
  Bell,
  BellOff,
  Download,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { getPlan, savePlan, useClinicVersion } from "../data/clinic";
import { patientSummary, relativeDay } from "../data/caseload";
import { getSampleCaseload } from "../data/sampleCaseload";
import { AVATAR_COLORS, sessionOwner, useProfiles } from "../data/profiles";
import { useSavedSessions } from "../data/sessionStore";
import { backendEnabled, staffClient } from "../backend/client";
import { addPatient, loadCaseload, savePlanRemote, signOut, useStaff, watchSessions } from "../backend/staff";
import { remoteMessaging } from "../backend/messages";
import { sampleMessaging } from "../data/sampleMessages";
import "@fontsource-variable/inter";
import { getDevice } from "../backend/sync";
import Avatar from "../profiles/Avatar";
import PinGate from "./PinGate";
import StaffGate from "./StaffGate";
import FacilityPanel from "./FacilityPanel";
import PatientDetail from "./PatientDetail";
import StaffThread from "./StaffThread";
import MessagesPage from "./MessagesPage";
import {
  disableNotifications,
  enableNotifications,
  useNotificationState,
  useOpenFromNotification,
} from "./notifications";

// /therapist?view=messages&patient=<id>: where a tapped notification leads
function readLink(url) {
  const view = url.searchParams.get("view");
  return view ? { view, patient: url.searchParams.get("patient"), n: Date.now() } : null;
}

// Chrome and Edge offer "Install app"; keep the offer for our own button
function useInstallOffer() {
  const [offer, setOffer] = useState(null);
  useEffect(() => {
    const onOffer = (e) => {
      e.preventDefault();
      setOffer(e);
    };
    const onInstalled = () => setOffer(null);
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return offer
    ? async () => {
        await offer.prompt();
        setOffer(null);
      }
    : null;
}

const NOTIFY_LABEL = {
  checking: "Notifications",
  on: "Notifications on",
  off: "Turn on notifications",
  blocked: "Notifications blocked",
  "install-first": "Add to Home Screen for alerts",
  unsupported: "No notifications here",
};
const NOTIFY_HELP = {
  on: "You'll get an alert when a resident writes. Click to turn off.",
  off: "Get an alert on this device when a resident writes.",
  blocked: "Allow notifications for this site in your browser settings, then reload.",
  "install-first": "On iPhone and iPad: Share, then Add to Home Screen, and open AirGrip Clinic from there.",
  unsupported: "This browser can't show notifications.",
};

// The therapist workspace, at /therapist. Its own app shell, separate from the
// patient app: a sidebar for multi-patient work, cooler colours, and a
// "Clinician workspace" label so it's always clear which side you're on.
// Three data sources: the sample caseload, the facility's server (signed in),
// or the profiles on this device (no server, or PIN-only).

function PatientRow({ summary: s, selected, onSelect, index = 0 }) {
  const flag = s.alerts.find((a) => a.tone === "bad") ?? s.alerts.find((a) => a.tone === "warn");
  return (
    <button
      className={`clinic-row${selected ? " is-selected" : ""}`}
      onClick={onSelect}
      aria-current={selected || undefined}
      style={{ "--i": Math.min(index, 10) }}
    >
      <Avatar profile={s.profile} size={44} />
      <span className="clinic-row-main">
        <strong>
          {s.profile.name}
          {s.needsAttention && <span className="clinic-row-dot" aria-label="Needs attention" />}
        </strong>
        <span className="clinic-row-sub">
          {s.plan?.condition || `${s.profile.hand === "left" ? "Left" : "Right"} hand`}
        </span>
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
      <input
        id="add-name"
        className="form-input"
        required
        maxLength={40}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Rose T."
      />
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
      (e) => alive && setState((s) => ({ ...s, key, error: e.message })),
    );
    const stop = watchSessions(orgId, (session) =>
      setState((s) =>
        s.data && !s.data.sessions.some((x) => x.uid === session.uid)
          ? { ...s, data: { ...s.data, sessions: [...s.data.sessions, session] } }
          : s,
      ),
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

// Every thread's latest message and unread count, kept live
// Every thread's latest message and unread count, kept live
function useInbox(api) {
  const [threads, setThreads] = useState([]);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!api) return undefined;
    let alive = true;
    api.loadInbox().then(
      (t) => alive && setThreads(t),
      () => {},
    );
    const stop = api.watch(() => setVersion((v) => v + 1));
    return () => {
      alive = false;
      stop();
    };
  }, [api, version]);
  return { threads: api ? threads : [], refresh, loading: false };
}

const NAV = [
  { id: "caseload", label: "Caseload", icon: Users },
  { id: "alerts", label: "Alerts", icon: AlertTriangle },
  { id: "messages", label: "Messages", icon: MessageSquare, needsMessaging: true },
  { id: "facility", label: "Facility", icon: Building2, remoteOnly: true },
];

export default function TherapistWorkspace() {
  const [sample, setSample] = useState(false);
  const [localOnly, setLocalOnly] = useState(!backendEnabled);
  const remote = !sample && !localOnly;
  const staff = useStaff();
  const org = staff.memberships.find((m) => m.orgId === staff.orgId) ?? null;
  const signedIn = remote && staff.user && org && !staff.recovering;
  const [unlocked, setUnlocked] = useState(false); // PIN mode only
  // Opened from a notification? Start on that conversation
  const [link, setLink] = useState(() => readLink(new URL(window.location.href)));
  const [view, setView] = useState(() => (link?.view === "messages" ? "messages" : "caseload"));
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, "", "/therapist");
  }, []);
  useOpenFromNotification(
    useCallback((url) => {
      const next = readLink(url);
      if (!next) return;
      setLink(next);
      setView(next.view);
    }, []),
  );
  const [notify, refreshNotify] = useNotificationState();
  const [notifyBusy, setNotifyBusy] = useState(false);
  const install = useInstallOffer();
  const { containerRef: navRef, indicatorRef: navIndicatorRef } = useSlidingIndicator();
  const [selectedId, setSelectedId] = useState(() =>
    window.matchMedia("(min-width: 900px)").matches ? "first" : null,
  );
  const { profiles } = useProfiles();
  const savedSessions = useSavedSessions();
  const planVersion = useClinicVersion();
  const server = useRemoteCaseload(signedIn ? org.orgId : null);
  const myId = staff.user?.id ?? null;
  const orgId = org?.orgId ?? null;
  const api = useMemo(
    () => (sample ? sampleMessaging : signedIn ? remoteMessaging(staffClient, orgId, myId) : null),
    [sample, signedIn, orgId, myId],
  );
  const inbox = useInbox(api);

  useEffect(() => {
    document.title = "AirGrip Clinic";
    document.body.classList.add("is-workspace");
    return () => {
      document.title = "AirGrip";
      document.body.classList.remove("is-workspace");
    };
  }, []);

  const source = useMemo(() => {
    if (sample) {
      const data = getSampleCaseload();
      return { ...data, planOf: getPlan, ownerOf: (s) => s.profileId };
    }
    if (remote) {
      if (!server.data) return null;
      return { ...server.data, planOf: (id) => server.data.plans[id] ?? null, ownerOf: (s) => s.profileId };
    }
    return { profiles, sessions: savedSessions, planOf: getPlan, ownerOf: (s) => sessionOwner(s, profiles) };
    // planVersion: recompute after a local plan is saved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample, remote, server.data, profiles, savedSessions, planVersion]);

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
    return list.sort((a, b) => b.needsAttention - a.needsAttention || (b.lastAt ?? 0) - (a.lastAt ?? 0));
  }, [source]);

  const onSavePlan = useCallback(
    async (profileId, plan) => {
      if (!remote) return savePlan(profileId, plan);
      const saved = await savePlanRemote(org.orgId, profileId, plan);
      server.update((d) => ({ ...d, plans: { ...d.plans, [profileId]: saved } }));
      return saved;
    },
    [remote, org, server],
  );

  const onAddResident = async (fields) => {
    const color = AVATAR_COLORS[(server.data?.profiles.length ?? 0) % AVATAR_COLORS.length];
    const profile = await addPatient(org.orgId, { ...fields, color });
    server.update((d) => ({ ...d, profiles: [...d.profiles, profile] }));
    setSelectedId(profile.id);
  };

  // Back to the patient app; a shared device shouldn't stay signed in
  const leave = async (e) => {
    e.preventDefault();
    if (getDevice() && staff.user) await signOut();
    window.location.assign("/");
  };

  const gated = sample ? false : remote ? !signedIn : !unlocked;
  const unreadTotal = inbox.threads.reduce((n, t) => n + t.unread, 0);
  const unreadOf = (id) => inbox.threads.find((t) => t.patientId === id)?.unread ?? 0;
  const attention = summaries.filter((s) => s.needsAttention);
  const rosterFor = view === "alerts" ? attention : summaries;
  const selected =
    selectedId === "first" ? (rosterFor[0] ?? null) : (summaries.find((s) => s.profile.id === selectedId) ?? null);
  const messagesOn = Boolean(api);
  const counts = { alerts: attention.length, messages: unreadTotal };

  const thread = (s) => (api ? <StaffThread api={api} patient={s.profile} onChange={inbox.refresh} /> : null);

  let main;
  if (gated) {
    main = remote ? (
      <StaffGate onLocalOnly={getDevice() ? null : () => setLocalOnly(true)} onSample={() => setSample(true)} />
    ) : (
      <PinGate onUnlock={() => setUnlocked(true)} onCancel={() => window.location.assign("/")} />
    );
  } else if (remote && !server.data) {
    main = (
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
  } else if (view === "messages" && api) {
    main = (
      <MessagesPage
        key={link?.n ?? "messages"}
        initialOpenId={link?.patient ?? null}
        api={api}
        summaries={summaries}
        threads={inbox.threads}
        onChange={inbox.refresh}
        onRefresh={inbox.refresh}
        onViewProgress={(id) => {
          setView("caseload");
          setSelectedId(id);
        }}
      />
    );
  } else if (view === "facility" && signedIn) {
    main = (
      <div className="ws-page">
        <FacilityPanel org={org} />
      </div>
    );
  } else {
    const listTitle = view === "alerts" ? "Needs attention" : remote ? "Residents" : "Caseload";
    main = (
      <div className={`clinic-body${selected ? " has-selection" : ""}`}>
        <aside className="clinic-roster no-print" aria-label={listTitle}>
          <div className="clinic-roster-head">
            <h2>
              {listTitle}
              <span className="clinic-count">{view === "alerts" ? attention.length : summaries.length}</span>
              {remote && (
                <button
                  className="icon-btn clinic-refresh"
                  onClick={server.reload}
                  aria-label="Refresh"
                  title="Refresh"
                >
                  <RefreshCw size={16} aria-hidden="true" className={server.status === "loading" ? "spin" : ""} />
                </button>
              )}
            </h2>
          </div>
          <div className="clinic-rows">
            {rosterFor.map((s, i) => (
              <PatientRow
                index={i}
                key={s.profile.id}
                summary={s}
                selected={s === selected}
                onSelect={() => setSelectedId(s.profile.id)}
              />
            ))}
            {view === "alerts" && attention.length === 0 && (
              <p className="clinic-fine">Nobody needs attention right now.</p>
            )}
          </div>
          {remote && view === "caseload" && <AddResident onAdd={onAddResident} />}
          {!remote && !sample && view === "caseload" && (
            <p className="clinic-fine">Everyone with a profile on this device.</p>
          )}
        </aside>

        <section className="clinic-detail">
          <button className="ws-back no-print" onClick={() => setSelectedId(null)}>
            <ArrowLeft size={18} aria-hidden="true" /> {listTitle}
          </button>
          {selected ? (
            <PatientDetail
              key={selected.profile.id}
              summary={selected}
              onSavePlan={onSavePlan}
              messages={thread(selected)}
              unread={unreadOf(selected.profile.id)}
            />
          ) : (
            <div className="clinic-empty">
              <span className="clinic-empty-icon" aria-hidden="true">
                <Users size={34} />
              </span>
              <h2>Choose a resident</h2>
              <p>See their range of motion, tremor and activity, set their plan, and message them.</p>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className={`ws${gated ? " ws--gated" : ""}`}>
      {!gated && (
        <nav className="ws-side no-print" aria-label="Workspace">
          <div className="ws-brand">
            <img className="ws-brand-logo" src="/clinic-logo-96.png" alt="" aria-hidden="true" />
            <span>
              <strong>AirGrip</strong>
              <span className="ws-badge">Clinician workspace</span>
            </span>
          </div>
          {signedIn && <p className="ws-org">{org.orgName}</p>}
          {sample && <p className="ws-org ws-org--sample">Sample caseload</p>}
          <div className="ws-nav" ref={navRef}>
            <span className="ws-nav-indicator" ref={navIndicatorRef} aria-hidden="true" />
            {NAV.filter((n) => (n.needsMessaging ? messagesOn : !n.remoteOnly || signedIn)).map(
              ({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  className="ws-nav-item"
                  data-active={view === id}
                  aria-current={view === id ? "page" : undefined}
                  onClick={() => {
                    setView(id);
                    setSelectedId(
                      window.matchMedia("(min-width: 900px)").matches && id !== "facility" ? "first" : null,
                    );
                  }}
                >
                  <Icon size={19} aria-hidden="true" />
                  <span>{label}</span>
                  {counts[id] > 0 && (
                    <span key={counts[id]} className={`ws-pill${id === "messages" ? " ws-pill--alert" : ""}`}>
                      {counts[id]}
                    </span>
                  )}
                </button>
              ),
            )}
          </div>
          <div className="ws-side-foot">
            {install && (
              <button className="ws-nav-item" onClick={install}>
                <Download size={19} aria-hidden="true" />
                <span>Install AirGrip Clinic</span>
              </button>
            )}
            {signedIn && (
              <button
                className={`ws-nav-item ws-notify ws-notify--${notify}`}
                aria-pressed={notify === "on"}
                disabled={notifyBusy || ["checking", "blocked", "unsupported", "install-first"].includes(notify)}
                title={NOTIFY_HELP[notify]}
                onClick={async () => {
                  setNotifyBusy(true);
                  try {
                    if (notify === "on") await disableNotifications();
                    else await enableNotifications(org.orgId);
                  } catch {
                    // Dismissed or blocked: the state below says which
                  } finally {
                    setNotifyBusy(false);
                    refreshNotify();
                  }
                }}
              >
                {notify === "on" ? <Bell size={19} aria-hidden="true" /> : <BellOff size={19} aria-hidden="true" />}
                <span>{NOTIFY_LABEL[notify]}</span>
              </button>
            )}
            {signedIn && ["blocked", "install-first"].includes(notify) && (
              <p className="ws-notify-help">{NOTIFY_HELP[notify]}</p>
            )}
            <button
              className="ws-nav-item"
              aria-pressed={sample}
              onClick={() => {
                setSample(!sample);
                setView("caseload");
                setSelectedId(window.matchMedia("(min-width: 900px)").matches ? "first" : null);
              }}
            >
              <FlaskConical size={19} aria-hidden="true" />
              <span>{sample ? "Leave sample caseload" : "Sample caseload"}</span>
            </button>
            {signedIn && (
              <button className="ws-nav-item" onClick={signOut}>
                <LogOut size={19} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            )}
            <a className="ws-nav-item" href="/" onClick={leave}>
              <ArrowLeft size={19} aria-hidden="true" />
              <span>Patient app</span>
            </a>
          </div>
        </nav>
      )}
      {gated && (
        <header className="ws-gate-bar no-print">
          <img className="ws-brand-logo ws-brand-logo--small" src="/clinic-logo-96.png" alt="" aria-hidden="true" />
          <strong>AirGrip</strong>
          <span className="ws-badge">Clinician workspace</span>
          <a className="ws-gate-back" href="/" onClick={leave}>
            Patient app
          </a>
        </header>
      )}
      <main className="ws-main">
        <div key={gated ? "gate" : `${view}-${sample}`} className="ws-view">
          {main}
        </div>
      </main>
    </div>
  );
}
