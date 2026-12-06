import { useState } from "react";
import { Building2, CheckCircle2, ChevronRight, CloudOff, LoaderCircle, RefreshCw } from "lucide-react";
import { backendEnabled } from "../backend/client";
import { pairDevice, syncNow, unpairDevice, useSync } from "../backend/sync";
import { relativeDay } from "../data/caseload";

function SyncLine({ sync }) {
  if (sync.state === "syncing") {
    return (
      <span className="facility-sync">
        <LoaderCircle size={15} className="spin" aria-hidden="true" /> Syncing…
      </span>
    );
  }
  if (sync.state === "offline") {
    return (
      <span className="facility-sync facility-sync--warn">
        <CloudOff size={15} aria-hidden="true" /> Offline.{" "}
        {sync.waiting ? `${sync.waiting} waiting to upload, safe on this tablet.` : "Games still save on this tablet."}
      </span>
    );
  }
  if (sync.state === "error") {
    return (
      <span className="facility-sync facility-sync--warn">
        {sync.error}
        {sync.waiting > 0 && ` ${sync.waiting} waiting to upload, safe on this tablet.`}
      </span>
    );
  }
  return (
    <span className="facility-sync">
      <CheckCircle2 size={15} aria-hidden="true" /> Synced {sync.lastSyncAt ? relativeDay(sync.lastSyncAt).toLowerCase() : ""}
    </span>
  );
}

// Settings: pair this tablet with a facility, or see how syncing is going
export default function FacilityConnect() {
  const sync = useSync();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);

  if (!backendEnabled) return null;

  if (sync.device) {
    return (
      <div className="facility-connect">
        <span className="sheet-clinic-icon" aria-hidden="true">
          <Building2 size={20} />
        </span>
        <span className="sheet-clinic-text">
          <strong>{sync.device.orgName}</strong>
          <SyncLine sync={sync} />
        </span>
        <button className="icon-btn" onClick={syncNow} aria-label="Sync now" title="Sync now" disabled={sync.state === "syncing"}>
          <RefreshCw size={18} aria-hidden="true" />
        </button>
        {confirmLeave ? (
          <div className="facility-leave">
            <p>Stop syncing with {sync.device.orgName}? Everyone and their history stay on this tablet.</p>
            <button className="btn btn-secondary" onClick={() => unpairDevice().then(() => setConfirmLeave(false))}>
              Disconnect
            </button>
            <button className="link-btn" onClick={() => setConfirmLeave(false)}>
              Keep syncing
            </button>
          </div>
        ) : (
          <button className="link-btn facility-leave-btn" onClick={() => setConfirmLeave(true)}>
            Disconnect
          </button>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <button className="sheet-clinic" onClick={() => setOpen(true)}>
        <span className="sheet-clinic-icon" aria-hidden="true">
          <Building2 size={20} />
        </span>
        <span className="sheet-clinic-text">
          <strong>Connect to a facility</strong>
          {sync.error ? (
            <span className="facility-sync--warn">{sync.error}</span>
          ) : (
            <span>Share residents' progress with their therapists.</span>
          )}
        </span>
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await pairDevice(code, name.trim());
      setOpen(false);
      setCode("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="facility-pair" onSubmit={submit}>
      <strong>Connect to a facility</strong>
      <p className="sheet-note">
        A therapist gets a 6-digit code from their dashboard (Facility, then Pair a tablet). Everyone on this tablet and
        their history will be shared with the facility.
      </p>
      <label className="form-label" htmlFor="pair-code">
        Code
      </label>
      <input
        id="pair-code"
        className="form-input facility-pair-code"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="123 456"
      />
      <label className="form-label" htmlFor="pair-name">
        Name this tablet <small>(optional)</small>
      </label>
      <input id="pair-name" className="form-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lounge tablet" />
      {error && (
        <p className="pin-error" role="alert">
          {error}
        </p>
      )}
      <div className="clinic-add-actions">
        <button className="btn btn-primary" disabled={busy}>
          {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />} Connect
        </button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
