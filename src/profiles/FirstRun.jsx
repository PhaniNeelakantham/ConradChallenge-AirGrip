import { useState } from "react";
import { ArrowLeft, Hand } from "lucide-react";
import { updateProfile } from "../data/profiles";

const HANDS = [
  { id: "left", label: "Left hand" },
  { id: "right", label: "Right hand" },
];

// Two quick questions to make the first-launch profile yours. onDone: back to Home
export default function FirstRun({ profile, onDone }) {
  const [step, setStep] = useState(0); // 0 name, 1 hand
  const [name, setName] = useState("");
  const [hand, setHand] = useState(null);

  const skip = () => {
    updateProfile(profile.id, { welcomeDismissed: true });
    onDone?.();
  };
  const finish = () => {
    updateProfile(profile.id, { name: name.trim() || profile.name, hand, needsSetup: false });
    onDone?.();
  };

  return (
    <div className="people first-run">
      <div className="game-bar">
        {step === 1 ? (
          <button className="icon-btn" onClick={() => setStep(0)} aria-label="Back">
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
        ) : (
          <span className="first-run-brand">AirGrip</span>
        )}
        <div className="form-steps" aria-label={`Step ${step + 1} of 2`}>
          <span className="is-done" />
          <span className={step === 1 ? "is-done" : ""} />
        </div>
        <button className="link-btn first-run-skip" onClick={skip}>
          Skip for now
        </button>
      </div>

      {step === 0 && (
        <form
          className="first-run-body"
          onSubmit={(e) => {
            e.preventDefault();
            setStep(1);
          }}
        >
          <div className="eyebrow">Welcome to AirGrip</div>
          <h1 className="title form-q">What should we call you?</h1>
          <p className="subtitle">Your first name or a nickname. It stays on this device.</p>
          <label className="form-label" htmlFor="first-run-name">
            Name
          </label>
          <input
            id="first-run-name"
            className="form-input"
            value={name}
            maxLength={24}
            autoComplete="given-name"
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-block btn-big form-next">
            {name.trim() ? "Continue" : "Continue without a name"}
          </button>
        </form>
      )}

      {step === 1 && (
        <div className="first-run-body">
          <h1 className="title form-q">Which hand are you working on?</h1>
          <p className="subtitle">You'll hold the AirGrip in this hand. You can change it later in Settings.</p>
          <div className="choice-grid choice-grid--big" role="radiogroup" aria-label="Hand">
            {HANDS.map((h) => (
              <button
                key={h.id}
                role="radio"
                aria-checked={hand === h.id}
                className={`choice${hand === h.id ? " is-on" : ""}`}
                onClick={() => setHand(h.id)}
              >
                <Hand size={30} aria-hidden="true" className={h.id === "left" ? "hand-flip" : undefined} />
                <span>{h.label}</span>
              </button>
            ))}
          </div>
          <button className="btn btn-primary btn-block btn-big form-next" onClick={finish} disabled={!hand}>
            Done
          </button>
        </div>
      )}
    </div>
  );
}
