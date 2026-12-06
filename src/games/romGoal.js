import { GAME_AXES, MOTIONS, activeTargets, motionSign } from "../data/clinic";

// Therapist range-of-motion targets during a game.
// A rep only counts when the wrist reaches the target angle, then comes back
// at least halfway to neutral before the next one can count, so holding the
// hand at the target (or wobbling around it) doesn't run up the score.
const REARM_FRACTION = 0.5;
const TOLERANCE_DEG = 0.5; // below what the sensor can tell apart

// angles fed to update(): degrees from the starting position,
// pitch > 0 = tilted up, roll > 0 = turned right, yaw > 0 = waved right
export function createRomTracker({ plan, hand, gameId, onRep }) {
  const axes = GAME_AXES[gameId] ?? [];
  const motions = MOTIONS.filter((m) => axes.includes(m.axis));
  const targets = activeTargets(plan).filter((t) => axes.includes(t.axis));
  const state = Object.fromEntries(motions.map((m) => [m.id, { peak: 0, reps: 0, armed: true }]));
  let total = 0;

  return {
    targets, // [{ id, label, target, ... }] that this game can train
    repGoal: plan?.repGoal ?? 0,

    update(angles) {
      for (const m of motions) {
        const v = angles[m.axis];
        if (!Number.isFinite(v)) continue;
        const reach = v * motionSign(m.id, hand);
        const s = state[m.id];
        if (reach > s.peak) s.peak = reach;
        const target = plan?.targets?.[m.id];
        if (!Number.isFinite(target)) continue;
        if (s.armed && reach >= target - TOLERANCE_DEG) {
          s.reps++;
          total++;
          s.armed = false;
          onRep?.(m.id, total);
        } else if (!s.armed && reach < target * REARM_FRACTION) {
          s.armed = true;
        }
      }
    },

    total: () => total,

    // Saved with the session
    result() {
      if (!motions.length) return {};
      const romPeaks = Object.fromEntries(motions.map((m) => [m.id, Math.round(state[m.id].peak)]));
      if (!targets.length) return { romPeaks };
      return {
        romPeaks,
        romReps: Object.fromEntries(targets.map((t) => [t.id, state[t.id].reps])),
        romTargets: Object.fromEntries(targets.map((t) => [t.id, t.target])),
        romRepGoal: plan.repGoal,
      };
    },
  };
}
