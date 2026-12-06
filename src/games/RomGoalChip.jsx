import { Target } from "lucide-react";

// In-game counter for the therapist's range-of-motion goal
export function RomGoalChip({ goal, reps, pulse }) {
  if (!goal?.targets.length) return null;
  const done = goal.repGoal > 0 && reps >= goal.repGoal;
  const what = goal.targets.map((t) => `${t.plain.toLowerCase()} ${t.target}°`).join(", ");
  return (
    <div className={`rom-chip${done ? " is-done" : ""}`} aria-live="polite" title={`Therapist goal: ${what}`}>
      <Target size={18} aria-hidden="true" />
      <span className="rom-chip-label">Goal</span>
      <strong key={pulse} className="rom-chip-count">
        {reps}
        {goal.repGoal > 0 && <small>/{goal.repGoal}</small>}
      </strong>
    </div>
  );
}

// One line for the results card
export function RomGoalResult({ goal, reps }) {
  if (!goal?.targets.length) return null;
  const met = goal.repGoal > 0 && reps >= goal.repGoal;
  return (
    <p className={`rom-result${met ? " is-met" : ""}`}>
      <Target size={16} aria-hidden="true" />
      {reps === 0
        ? "No target reps this time. Try moving a little further."
        : met
          ? `Goal met: ${reps} reps reached your therapist's target!`
          : `${reps} ${reps === 1 ? "rep" : "reps"} reached your therapist's target.`}
    </p>
  );
}
