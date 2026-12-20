import { Check, Gamepad2, Play, ScanLine, UserRound } from "lucide-react";
import { welcomeDue } from "../data/profiles";
import Illustration from "../components/Illustration";

// Brand-new Home: one card, three steps, and only the next step has a button
export default function SetupChecklist({ profile, hasBaseline, onAbout, onBaseline, onPlay }) {
  const steps = [
    {
      id: "about",
      icon: UserRound,
      title: "Tell us about you",
      text: "Your name and which hand you're working on.",
      action: "Get started",
      onClick: onAbout,
      done: !welcomeDue(profile),
    },
    {
      id: "check",
      icon: ScanLine,
      title: "Find your starting point",
      text: "A 1-minute check of your grip and wrist, so every game matches what you can do.",
      action: "Start the check",
      onClick: onBaseline,
      done: hasBaseline,
    },
    {
      id: "play",
      icon: Gamepad2,
      title: "Play your first games",
      text: "Pick two or more short games. Each takes a few minutes.",
      action: "Play my first games",
      onClick: onPlay,
      done: false,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const current = steps.find((s) => !s.done);

  return (
    <section className="today-card today-card--first setup-card" aria-labelledby="setup-title">
      {/* A friendly wave for brand-new people, peeking over the card's top edge */}
      <Illustration name="hand" size={64} className="setup-hand" />
      <div className="setup-head">
        <div>
          <div className="today-label">Get started</div>
          <h2 id="setup-title" className="today-title">
            {doneCount === 0 ? "Three quick steps" : doneCount === 1 ? "Nice! Two steps to go" : "Last step!"}
          </h2>
        </div>
        <div className="setup-count">
          {doneCount} of {steps.length}
        </div>
      </div>
      <div
        className="setup-bar"
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
      >
        <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>

      <ol className="setup-steps">
        {steps.map((s, i) => {
          const isCurrent = s === current;
          const Icon = s.icon;
          return (
            <li
              key={s.id}
              className={`setup-step${s.done ? " is-done" : ""}${isCurrent ? " is-current" : ""}`}
              aria-current={isCurrent ? "step" : undefined}
            >
              <span className="setup-mark" aria-hidden="true">
                {s.done ? <Check size={20} strokeWidth={3} /> : isCurrent ? <Icon size={20} /> : i + 1}
              </span>
              <div className="setup-step-body">
                <div className="setup-step-title">
                  {s.title}
                  {s.done && <span className="sr-only"> (done)</span>}
                </div>
                {isCurrent && (
                  <>
                    <p className="setup-step-text">{s.text}</p>
                    <button className="btn btn-block btn-big today-first-btn" onClick={s.onClick}>
                      {s.id === "play" && <Play size={20} fill="currentColor" aria-hidden="true" />}
                      {s.action}
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
