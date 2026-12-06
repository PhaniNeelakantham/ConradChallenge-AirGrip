import { useState } from "react";
import { Check, LoaderCircle, Minus, Plus, Sparkles } from "lucide-react";
import { DEFAULT_REP_GOAL, MOTIONS, REP_GOALS, TARGET_MAX, TARGET_MIN, savePlan } from "../data/clinic";
import { PLAYABLE_GAMES } from "../session/plan";

const STEP = 5;
const roundTo5 = (v) => Math.round(v / 5) * 5;

// Suggested next target: a little past their current best (progressive loading)
const suggestFor = (m) => {
  if (m.current === null) return null;
  return Math.max(TARGET_MIN, Math.min(TARGET_MAX, roundTo5(m.current + 5)));
};

function planFields(plan) {
  return {
    targets: Object.fromEntries(MOTIONS.map((m) => [m.id, plan?.targets?.[m.id] ?? null])),
    repGoal: plan?.repGoal ?? DEFAULT_REP_GOAL,
    games: plan?.games ?? [],
    note: plan?.note ?? "",
    condition: plan?.condition ?? "",
  };
}

// The therapist's prescription for one patient
// onSave(profileId, fields): saves on this device or the facility's server
export default function PlanEditor({ profileId, plan, rom, onSave = savePlan }) {
  const [fields, setFields] = useState(() => planFields(plan));
  const [savedAt, setSavedAt] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch) => {
    setFields((f) => ({ ...f, ...patch }));
    setSavedAt(null);
  };
  const setTarget = (id, value) => set({ targets: { ...fields.targets, [id]: value } });
  const toggleGame = (id) =>
    set({ games: fields.games.includes(id) ? fields.games.filter((g) => g !== id) : [...fields.games, id] });

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await onSave(profileId, { ...fields, games: fields.games.length ? fields.games : null });
      setSavedAt(Date.now());
    } catch (e) {
      setError(e.message || "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="plan-editor">
      <label className="form-label" htmlFor={`cond-${profileId}`}>
        Condition / focus <small>(only you see this)</small>
      </label>
      <input
        id={`cond-${profileId}`}
        className="form-input"
        value={fields.condition}
        maxLength={80}
        placeholder="e.g. Post-stroke, right hand"
        onChange={(e) => set({ condition: e.target.value })}
      />

      <div className="form-label">Range-of-motion targets</div>
      <p className="plan-help">
        A rep only counts in the games when the wrist reaches the target, and the games need the target angle for full
        speed.
      </p>
      <div className="plan-targets">
        {MOTIONS.map((m) => {
          const value = fields.targets[m.id];
          const on = value !== null;
          const r = rom.find((x) => x.id === m.id);
          const suggestion = suggestFor(r);
          return (
            <div key={m.id} className={`plan-target${on ? " is-on" : ""}`}>
              <button
                className="plan-target-toggle"
                role="switch"
                aria-checked={on}
                onClick={() => setTarget(m.id, on ? null : (suggestion ?? 30))}
              >
                <span className="plan-check" aria-hidden="true">
                  {on && <Check size={14} strokeWidth={3} />}
                </span>
                <span>
                  <strong>{m.label}</strong>
                  <small>
                    {m.plain}
                    {r?.current !== null && r?.current !== undefined && ` · now ${Math.round(r.current)}°`}
                  </small>
                </span>
              </button>
              {on && (
                <div className="plan-stepper">
                  <button
                    aria-label={`Lower ${m.label} target`}
                    onClick={() => setTarget(m.id, Math.max(TARGET_MIN, value - STEP))}
                  >
                    <Minus size={18} aria-hidden="true" />
                  </button>
                  <strong>{value}°</strong>
                  <button
                    aria-label={`Raise ${m.label} target`}
                    onClick={() => setTarget(m.id, Math.min(TARGET_MAX, value + STEP))}
                  >
                    <Plus size={18} aria-hidden="true" />
                  </button>
                  {suggestion !== null && suggestion !== value && (
                    <button className="plan-suggest" onClick={() => setTarget(m.id, suggestion)} title="Current best + 5°">
                      <Sparkles size={14} aria-hidden="true" /> {suggestion}°
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="form-label">Target reps per game</div>
      <div className="chip-row">
        {REP_GOALS.map((n) => (
          <button key={n} className="chip-btn" aria-pressed={fields.repGoal === n} onClick={() => set({ repGoal: n })}>
            {n} reps
          </button>
        ))}
      </div>

      <div className="form-label">Assigned games</div>
      <p className="plan-help">These become the patient's daily session, in this order. Leave empty to let them choose.</p>
      <div className="chip-row">
        {PLAYABLE_GAMES.map((g) => {
          const index = fields.games.indexOf(g.id);
          return (
            <button key={g.id} className="chip-btn" aria-pressed={index >= 0} onClick={() => toggleGame(g.id)}>
              {index >= 0 && <span className="plan-order">{index + 1}</span>}
              {g.name}
            </button>
          );
        })}
      </div>

      <label className="form-label" htmlFor={`note-${profileId}`}>
        Note to patient <small>(shown on their Home screen)</small>
      </label>
      <textarea
        id={`note-${profileId}`}
        className="form-input plan-note"
        rows={3}
        maxLength={280}
        value={fields.note}
        placeholder="e.g. Keep your forearm resting on the table."
        onChange={(e) => set({ note: e.target.value })}
      />

      <div className="plan-save">
        <button className="btn btn-primary" onClick={save} disabled={saving}>
          {saving && <LoaderCircle size={18} className="spin" aria-hidden="true" />} Save plan
        </button>
        {error && (
          <span className="pin-error" role="alert">
            {error}
          </span>
        )}
        {savedAt && (
          <span className="plan-saved" role="status">
            <Check size={16} aria-hidden="true" /> Saved. It applies from their next game.
          </span>
        )}
      </div>
    </div>
  );
}
