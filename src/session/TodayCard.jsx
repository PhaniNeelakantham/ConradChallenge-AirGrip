import { Check, Play } from "lucide-react";
import { MIN_PLAN_GAMES, PLAYABLE_GAMES, assignedPlanIds, isPlanDoneToday, planFrom, planMinutes } from "./plan";
import { useActivePlan } from "../data/clinic";
import { useSimpleView } from "../data/simpleView";

// Home screen's main action: build today's guided session
export default function TodayCard({ demoMode, onStart }) {
  const done = isPlanDoneToday(demoMode);
  const simple = useSimpleView();
  useActivePlan(); // a therapist's new plan can arrive while Home is open
  const assigned = demoMode ? null : assignedPlanIds();
  const games = assigned ? planFrom(assigned).map((s) => s.game) : PLAYABLE_GAMES;

  return (
    <section className={`today-card${done ? " is-done" : ""}`} aria-label="Today's session">
      <div className="today-top">
        <div>
          <div className="today-label">{done ? "Done for today" : "Today's session"}</div>
          <div className="today-title">
            {done
              ? "Nice work! You finished today's exercises."
              : assigned
                ? "Your therapist picked today's games"
                : "Choose your games for today"}
          </div>
        </div>
        {done && (
          <span className="today-check" aria-hidden="true">
            <Check size={22} strokeWidth={3} />
          </span>
        )}
      </div>

      <div className="today-steps" aria-hidden="true">
        {games.map((game) => {
          const Icon = game.icon;
          return (
            <span key={game.id} className={`today-step tint-${game.tint}`} title={game.name}>
              <Icon size={18} />
            </span>
          );
        })}
        <span className="today-time">
          {assigned ? `about ${planMinutes(planFrom(assigned))} min` : `pick ${MIN_PLAN_GAMES} or more`}
        </span>
      </div>

      <button className={`btn btn-block btn-big ${done ? "btn-secondary" : "btn-primary"}`} onClick={onStart}>
        <Play size={18} fill="currentColor" aria-hidden="true" /> {done ? (simple ? "Play again" : "Do another session") : simple ? "Start exercises" : assigned ? "Start today's session" : "Build today's session"}
      </button>
    </section>
  );
}
