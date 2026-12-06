import { useCallback, useEffect, useState } from "react";
import { Building2, LoaderCircle, LogOut, MonitorSmartphone, Trash2, UserPlus } from "lucide-react";
import { createJoinCode, listDevices, listMembers, revokeDevice, setActiveOrg, signOut, useStaff } from "../backend/staff";
import { getDevice, pairDevice, useSync } from "../backend/sync";
import { relativeDay } from "../data/caseload";

const ROLE = { admin: "Admin", therapist: "Therapist" };

function CodeCard({ code, minutes, onClose, children }) {
  return (
    <div className="facility-code" role="status">
      <span className="facility-code-digits" aria-label={code.split("").join(" ")}>
        {code.slice(0, 3)} {code.slice(3)}
      </span>
      <span className="clinic-fine">Works once, for the next {minutes}.</span>
      {children}
      <button className="link-btn" onClick={onClose}>
        Done
      </button>
    </div>
  );
}

// The facility: pair tablets, invite colleagues, see who's in
export default function FacilityPanel({ org }) {
  const { memberships } = useStaff();
  const sync = useSync();
  const isAdmin = org.role === "admin";
  const [devices, setDevices] = useState(null);
  const [members, setMembers] = useState(null);
  const [deviceCode, setDeviceCode] = useState(null);
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    Promise.all([listDevices(org.orgId), listMembers(org.orgId)]).then(
      ([d, m]) => {
        if (!alive) return;
        setDevices(d);
        setMembers(m);
      },
      (e) => alive && setError(e.message)
    );
    return () => {
      alive = false;
    };
  }, [org.orgId, version]);

  const act = (name, fn) => async () => {
    setBusy(name);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const thisDevicePaired = Boolean(getDevice());

  return (
    <article className="clinic-patient facility">
      <header className="clinic-patient-head">
        <span className="facility-icon" aria-hidden="true">
          <Building2 size={30} />
        </span>
        <div className="clinic-patient-id">
          <h2>{org.orgName}</h2>
          <p>You're {org.role === "admin" ? "an admin" : "a therapist"} here.</p>
        </div>
        <button className="btn btn-secondary no-print" onClick={signOut}>
          <LogOut size={18} aria-hidden="true" /> Sign out
        </button>
      </header>

      {memberships.length > 1 && (
        <div className="chip-row">
          {memberships.map((m) => (
            <button key={m.orgId} className="chip-btn" aria-pressed={m.orgId === org.orgId} onClick={() => setActiveOrg(m.orgId)}>
              {m.orgName}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="pin-error" role="alert">
          {error}
        </p>
      )}

      <div className="clinic-grid">
        <section className="card clinic-card">
          <h3 className="clinic-card-title">
            <MonitorSmartphone size={18} aria-hidden="true" /> Residents' devices
          </h3>
          <p className="card-sub">
            A paired device uploads residents' games here and gets their plans. Residents just tap their name: no
            passwords.
          </p>
          {deviceCode ? (
            <CodeCard code={deviceCode} minutes="15 minutes" onClose={() => setDeviceCode(null)}>
              <span className="clinic-fine">
                On the device: Settings, then <strong>Connect to a facility</strong>, and enter this code.
              </span>
            </CodeCard>
          ) : (
            <div className="facility-actions">
              <button className="btn btn-primary" disabled={!!busy} onClick={act("code", async () => setDeviceCode(await createJoinCode(org.orgId, "device")))}>
                {busy === "code" && <LoaderCircle size={18} className="spin" aria-hidden="true" />} Pair a device
              </button>
              {!thisDevicePaired && (
                <button
                  className="btn btn-secondary"
                  disabled={!!busy}
                  onClick={act("here", async () => {
                    await pairDevice(await createJoinCode(org.orgId, "device"), "Device");
                    load();
                  })}
                >
                  {busy === "here" && <LoaderCircle size={18} className="spin" aria-hidden="true" />} Pair this device
                </button>
              )}
            </div>
          )}
          {thisDevicePaired && sync.device?.orgId === org.orgId && (
            <p className="clinic-fine">This device is one of them.</p>
          )}
          <ul className="facility-list">
            {devices === null ? (
              <li className="clinic-fine">Loading…</li>
            ) : devices.length === 0 ? (
              <li className="clinic-fine">No devices yet.</li>
            ) : (
              devices.map((d) => (
                <li key={d.id}>
                  <MonitorSmartphone size={18} aria-hidden="true" />
                  <span>
                    <strong>{d.name || "Device"}</strong>
                    <small>Last synced: {d.last_seen_at ? relativeDay(Date.parse(d.last_seen_at)) : "not yet"}</small>
                  </span>
                  <button
                    className="icon-btn"
                    aria-label={`Unpair ${d.name || "device"}`}
                    title="Unpair"
                    disabled={!!busy}
                    onClick={act(`rm-${d.id}`, async () => {
                      await revokeDevice(d.id);
                      load();
                    })}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="card clinic-card">
          <h3 className="clinic-card-title">
            <UserPlus size={18} aria-hidden="true" /> Team
          </h3>
          <ul className="facility-list">
            {(members ?? []).map((m) => (
              <li key={m.user_id}>
                <span>
                  <strong>{m.display_name || "Colleague"}</strong>
                  <small>{ROLE[m.role]}</small>
                </span>
              </li>
            ))}
          </ul>
          {isAdmin &&
            (invite ? (
              <CodeCard code={invite} minutes="3 days" onClose={() => setInvite(null)}>
                <span className="clinic-fine">
                  Your colleague creates an account in the therapist dashboard, then picks <strong>I have an invite</strong>.
                </span>
              </CodeCard>
            ) : (
              <button className="btn btn-secondary" disabled={!!busy} onClick={act("invite", async () => setInvite(await createJoinCode(org.orgId, "therapist")))}>
                {busy === "invite" && <LoaderCircle size={18} className="spin" aria-hidden="true" />} Invite a therapist
              </button>
            ))}
        </section>
      </div>
    </article>
  );
}
