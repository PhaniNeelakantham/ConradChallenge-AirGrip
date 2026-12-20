import { useMemo } from "react";
import { Hand, PartyPopper } from "lucide-react";
import { MOTIONS } from "../data/clinic";
import { startAndNow } from "../data/caseload";
import { DeltaChip } from "./StatTile";

const SCALE_MAX = 90; // degrees: the most a therapist can set, and above every typical value
const pos = (deg) => `${Math.min(100, Math.max(0, (deg / SCALE_MAX) * 100))}%`;

// One wrist motion: where you started, where you are, and what you're aiming for
function MotionRow({ m }) {
  const reached = m.target !== null && m.current >= m.target;
  const change = Math.round(m.current - m.start);
  let status;
  if (m.target !== null) {
    status = reached ? "Goal reached!" : `${Math.round(m.target - m.current)}° to go`;
  } else if (m.count < 2) {
    status = "Keep playing to see your change";
  } else {
    status = change > 0 ? `Up ${change}° since you started` : change < 0 ? `${change}° since you started` : "About the same as when you started";
  }

  const spoken =
    `${m.plain}: now ${Math.round(m.current)} degrees, started at ${Math.round(m.start)}.` +
    (m.target !== null ? ` Your therapist's goal is ${m.target}.` : "") +
    ` A healthy wrist usually reaches about ${m.normal}.`;

  return (
    <li className="goal-row">
      <div className="goal-head">
        <span className="goal-name">{m.plain}</span>
        <strong className="goal-now">{Math.round(m.current)}°</strong>
      </div>
      <div className="goal-track" role="img" aria-label={spoken}>
        <span className="goal-fill" style={{ width: pos(m.current) }} />
        {m.count >= 2 && <span className="goal-mark goal-mark--start" style={{ left: pos(m.start) }} />}
        {m.target !== null && <span className="goal-mark goal-mark--goal" style={{ left: pos(m.target) }} />}
        <span className="goal-mark goal-mark--healthy" style={{ left: pos(m.normal) }} />
      </div>
      <div className="goal-legend" aria-hidden="true">
        {m.count >= 2 && (
          <span>
            <i className="key key--start" /> Started {Math.round(m.start)}°
          </span>
        )}
        {m.target !== null && (
          <span>
            <i className="key key--goal" /> Goal {m.target}°
          </span>
        )}
        <span>
          <i className="key key--healthy" /> Healthy ~{m.normal}°
        </span>
      </div>
      <div className={`goal-status${reached ? " is-celebrate" : ""}`}>
        {reached && <PartyPopper size={16} aria-hidden="true" />}
        {status}
      </div>
    </li>
  );
}

// Progress: puts the numbers next to something to compare them with — the
// therapist's goal when there is one, your own start, and a typical healthy range
export default function ProgressGoals({ sessions, plan }) {
  const { motions, grip } = useMemo(() => {
    const sorted = [...sessions].sort((a, b) => a.timestamp - b.timestamp);
    const motions = MOTIONS.map((m) => {
      const { start, now, count } = startAndNow(sorted, (s) => s.romPeaks?.[m.id]);
      const target = plan?.targets?.[m.id];
      return { ...m, start, current: now, count, target: Number.isFinite(target) ? target : null };
    }).filter((m) => m.count > 0 || m.target !== null);
    const grip = startAndNow(sorted, (s) => (s.peakForcePsi > 0 ? s.peakForcePsi : null));
    return { motions, grip };
  }, [sessions, plan]);

  const measured = motions.filter((m) => m.count > 0);
  const waiting = motions.filter((m) => m.count === 0); // a goal, but no game has measured it yet
  const hasGoals = motions.some((m) => m.target !== null);
  if (!measured.length && grip.count < 2) return null;

  return (
    <section className="card goals-card" aria-labelledby="goals-title">
      <h2 className="goals-title" id="goals-title">
        {hasGoals ? "You and your goals" : "Compared with where you started"}
      </h2>
      <p className="card-sub">
        {hasGoals
          ? "Your recent best reach, next to the goal your therapist set for you."
          : "Your recent best reach, next to your first sessions."}
      </p>

      {grip.count >= 2 && (
        <div className="goal-grip tint-sky">
          <span className="goal-grip-icon" aria-hidden="true">
            <Hand size={20} />
          </span>
          <div className="goal-grip-text">
            <span className="goal-name">Squeeze strength</span>
            <span>
              Started at <strong>{grip.start.toFixed(1)} psi</strong>, now <strong>{grip.now.toFixed(1)} psi</strong>
            </span>
          </div>
          <DeltaChip value={((grip.now - grip.start) / grip.start) * 100} />
        </div>
      )}

      {measured.length > 0 && (
        <ul className="goal-list">
          {measured.map((m) => (
            <MotionRow key={m.id} m={m} />
          ))}
        </ul>
      )}

      {waiting.length > 0 && (
        <p className="goal-waiting">
          Also set by your therapist: {waiting.map((m) => `${m.plain.toLowerCase()} ${m.target}°`).join(", ")}. Play a game that
          uses {waiting.length === 1 ? "this move" : "these moves"} to see how you're doing.
        </p>
      )}

      <p className="goal-fine">
        "Started" is the average of your first few sessions, "now" of your last few. Healthy values are typical for adults and
        only a guide{hasGoals ? ": your therapist's goal is the one that fits you." : ". Your therapist can set a goal that fits you."}
      </p>
    </section>
  );
}
