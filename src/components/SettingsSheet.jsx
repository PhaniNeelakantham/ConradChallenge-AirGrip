import { useEffect, useRef, useState } from "react";
import { useScrollLock } from "../hooks/useScrollLock";
import { createPortal } from "react-dom";
import { Check, ChevronRight, Hand, ScanLine, Stethoscope, X } from "lucide-react";
import { setHand, useHand } from "../data/hand";
import { useBaseline } from "../data/baseline";
import { useGuest } from "../data/guest";
import { setDevMode, useDevMode } from "../data/devMode";
import { useProfiles } from "../data/profiles";
import { setSimpleView, useSimpleView } from "../data/simpleView";
import LayoutPicker from "./LayoutPicker";
import Avatar from "../profiles/Avatar";
import FacilityConnect from "./FacilityConnect";
import { backendEnabled } from "../backend/client";
import { setBackgroundMotion, useBackgroundMotion } from "../data/backgroundMotion";

const HANDS = [
  { id: "left", label: "Left hand" },
  { id: "right", label: "Right hand" },
];

// Settings sheet: profile, hand, Developer mode
export default function SettingsSheet({ demoMode, onDemoModeChange, onClose, onOpenBaseline, onSwitchPerson, onEditProfile }) {
  const { active } = useProfiles();
  const hand = useHand();
  const baseline = useBaseline(demoMode);
  const bgMotion = useBackgroundMotion();
  const guest = useGuest();
  const devMode = useDevMode();
  const simple = useSimpleView();

  // Closing plays the slide-down first (see .sheet-backdrop.is-closing)
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(null);
  const closeSoftly = () => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = setTimeout(onClose, 200);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    // A dropdown that handles Escape itself marks it handled
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && closeSoftly();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const { backdropRef, panelRef: sheetRef } = useScrollLock(); // freeze the page behind the panel

  return createPortal(
    <div className={`sheet-backdrop${closing ? " is-closing" : ""}`} ref={backdropRef} onClick={closeSoftly}>
      <div
        className="sheet"
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2 id="settings-title">Settings</h2>
          <button className="icon-btn" onClick={closeSoftly} aria-label="Close settings">
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        {active && (
          <div className="sheet-profile">
            <Avatar profile={active} size={52} />
            <div className="sheet-profile-text">
              <strong>{active.name}</strong>
              <span>
                {guest
                  ? "Nothing is saved"
                  : `Goal: ${active.weeklyGoal} sessions a week${active.ageRange ? ` · ${active.ageRange}` : ""}`}
              </span>
            </div>
            <div className="sheet-profile-actions">
              {!guest && (
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    onClose();
                    onEditProfile();
                  }}
                >
                  Edit profile
                </button>
              )}
              <button
                className="btn btn-secondary"
                onClick={() => {
                  onClose();
                  onSwitchPerson();
                }}
              >
                Switch person
              </button>
            </div>
          </div>
        )}

        {active && (
          <>
            <h3 className="sheet-label" id="layout-label">
              Layout
            </h3>
            <LayoutPicker
              labelId="layout-label"
              value={simple ? "simple" : "full"}
              onChange={(v) => setSimpleView(v === "simple")}
            />
            <div className="sheet-divider" />
          </>
        )}

        <h3 className="sheet-label">Which hand are you training?</h3>
        <div className="hand-choice" role="radiogroup" aria-label="Training hand">
          {HANDS.map((h) => (
            <button
              key={h.id}
              role="radio"
              aria-checked={hand === h.id}
              className={`hand-option${hand === h.id ? " is-on" : ""}`}
              onClick={() => setHand(h.id)}
            >
              <Hand size={34} aria-hidden="true" className={h.id === "left" ? "hand-flip" : undefined} />
              <span>{h.label}</span>
              {hand === h.id && <Check size={18} className="hand-check" aria-hidden="true" />}
            </button>
          ))}
        </div>

        {!baseline && !guest && (
          <button
            className="btn btn-primary btn-block"
            onClick={() => {
              onClose();
              onOpenBaseline();
            }}
          >
            <ScanLine size={18} aria-hidden="true" /> Take the baseline for your {hand} hand
          </button>
        )}


        <div className="sheet-divider" />
        <label className="switch-row sheet-switch">
          <span>
            <strong>Moving background</strong>
            <small className="sheet-switch-note">Slow waves along the bottom of the screen.</small>
          </span>
          <button
            className="switch"
            role="switch"
            aria-label="Moving background"
            aria-checked={bgMotion}
            onClick={() => setBackgroundMotion(!bgMotion)}
          />
        </label>
        {onDemoModeChange && (
          <label className="switch-row sheet-switch">
            <span>
              <strong>Demo mode</strong>
              <small className="sheet-switch-note">Sample data and a pretend sensor. Nothing is saved.</small>
            </span>
            <button
              className="switch"
              role="switch"
              aria-label="Demo mode"
              aria-checked={demoMode}
              onClick={() => onDemoModeChange(!demoMode)}
            />
          </label>
        )}
        {!simple && (
          <label className="switch-row sheet-switch">
            <span>
              <strong>Developer mode</strong>
            </span>
            <button className="switch" role="switch" aria-label="Developer mode" aria-checked={devMode} onClick={() => setDevMode(!devMode)} />
          </label>
        )}

        {/* For staff, so it sits apart at the bottom. The therapist workspace
            is its own app at /therapist; patients never see it in their nav. */}
        {!guest && (
          <section className="sheet-section" aria-labelledby="facility-heading">
            <div className="sheet-divider" />
            <h3 id="facility-heading" className="sheet-section-title">
              For facilities
            </h3>
            {backendEnabled && !demoMode && <FacilityConnect />}
            <a className="sheet-workspace-link" href="/therapist">
              <Stethoscope size={18} aria-hidden="true" /> Therapist workspace
              <ChevronRight size={18} aria-hidden="true" />
            </a>
          </section>
        )}
      </div>
    </div>,
    document.body
  );
}
