import { useState } from "react";
import { Delete } from "lucide-react";
import Illustration from "../components/Illustration";
import { checkPin, clearPin, hasPin, setPin } from "../data/clinic";

const LENGTH = 4;

// Keeps patients out of the therapist tools on a shared tablet
export default function PinGate({ onUnlock, onCancel }) {
  const creating = !hasPin();
  const [pin, setPinValue] = useState("");
  const [first, setFirst] = useState(null); // creating: the PIN to confirm
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const submit = async (value) => {
    if (creating) {
      if (first === null) {
        setFirst(value);
        setPinValue("");
        return;
      }
      if (value !== first) {
        setError("Those didn't match. Let's start again.");
        setFirst(null);
        setPinValue("");
        return;
      }
      await setPin(value);
      onUnlock();
      return;
    }
    if (await checkPin(value)) onUnlock();
    else {
      setError("Wrong PIN. Try again.");
      setPinValue("");
    }
  };

  const press = (d) => {
    setError("");
    const next = (pin + d).slice(0, LENGTH);
    setPinValue(next);
    if (next.length === LENGTH) submit(next);
  };

  const title = creating ? (first === null ? "Create a therapist PIN" : "Enter it once more") : "Therapist PIN";
  const sub = creating
    ? "Patients won't be able to change their goals without it."
    : "Enter your 4-digit PIN to open the dashboard.";

  return (
    <div className="pin">
      <Illustration name="shield" size={88} className="pin-shield" />
      <h1 className="pin-title">{title}</h1>
      <p className="pin-sub">{sub}</p>
      <div className="pin-dots" aria-label={`${pin.length} of ${LENGTH} digits entered`}>
        {Array.from({ length: LENGTH }, (_, i) => (
          <span key={i} className={i < pin.length ? "is-on" : ""} />
        ))}
      </div>
      <p className="pin-error" role="alert">
        {error}
      </p>
      <div className="pin-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button className="pin-text" onClick={onCancel}>
          Cancel
        </button>
        <button onClick={() => press("0")}>0</button>
        <button aria-label="Delete" onClick={() => setPinValue(pin.slice(0, -1))}>
          <Delete size={24} aria-hidden="true" />
        </button>
      </div>
      {!creating &&
        (confirmReset ? (
          <div className="pin-reset">
            <p>Remove the PIN? Goals and plans are kept. You'll create a new PIN next.</p>
            <button
              className="btn btn-secondary"
              onClick={() => {
                clearPin();
                setConfirmReset(false);
                setPinValue("");
                setError(""); // re-renders as "Create a therapist PIN"
              }}
            >
              Remove PIN
            </button>
            <button className="link-btn" onClick={() => setConfirmReset(false)}>
              Keep it
            </button>
          </div>
        ) : (
          <button className="link-btn pin-forgot" onClick={() => setConfirmReset(true)}>
            Forgot PIN?
          </button>
        ))}
    </div>
  );
}
