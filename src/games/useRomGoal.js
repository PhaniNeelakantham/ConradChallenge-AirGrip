import { useCallback, useMemo, useRef, useState } from "react";
import { useActivePlan } from "../data/clinic";
import { useHand } from "../data/hand";
import { createRomTracker } from "./romGoal";

// The therapist's range-of-motion goal for one game: what to show, plus a
// tracker to feed wrist angles (degrees from start, up/right positive)
export function useRomGoal(gameId) {
  const plan = useActivePlan();
  const hand = useHand();
  const tracker = useRef(null);
  const [reps, setReps] = useState(0);

  const goal = useMemo(() => {
    const t = createRomTracker({ plan, hand, gameId });
    return { targets: t.targets, repGoal: t.repGoal };
  }, [plan, hand, gameId]);

  const start = useCallback(() => {
    setReps(0);
    tracker.current = createRomTracker({
      plan,
      hand,
      gameId,
      onRep: (_id, total) => {
        setReps(total);
        // A little buzz on phones that support it (the AirGrip may get its own later)
        navigator.vibrate?.(40);
      },
    });
  }, [plan, hand, gameId]);

  const update = useCallback((angles) => tracker.current?.update(angles), []);
  const result = useCallback(() => tracker.current?.result() ?? {}, []);

  return { goal, reps, start, update, result };
}
