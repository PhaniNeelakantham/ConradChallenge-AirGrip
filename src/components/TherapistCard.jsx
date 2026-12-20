import { Target } from "lucide-react";
import { activeTargets, useActivePlan } from "../data/clinic";
import Illustration from "./Illustration";

// Patient side: what their therapist set, in plain words
export default function TherapistCard() {
  const plan = useActivePlan();
  const targets = activeTargets(plan);
  if (!plan || (!targets.length && !plan.note)) return null;
  return (
    <section className="therapist-card" aria-label="From your therapist">
      <div className="therapist-card-head">
        <Illustration name="clipboard" size={34} className="therapist-card-art" />
        <strong>From your therapist</strong>
      </div>
      {plan.note && <p className="therapist-note">“{plan.note}”</p>}
      {targets.length > 0 && (
        <>
          <ul className="therapist-goals">
            {targets.map((t) => (
              <li key={t.id}>
                <Target size={16} aria-hidden="true" />
                <span>{t.plain}</span>
                <strong>{t.target}°</strong>
              </li>
            ))}
          </ul>
          <p className="therapist-fine">
            Reach these {plan.repGoal} times in each game. The goal counter lights up when you do.
          </p>
        </>
      )}
    </section>
  );
}
