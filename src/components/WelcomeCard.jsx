import { Gamepad2, HeartHandshake, TrendingUp } from "lucide-react";
import { GAMES } from "../data/games";

const PERKS = [
  { icon: Gamepad2, label: `${GAMES.length} fun hand games` },
  { icon: TrendingUp, label: "Progress you can see" },
  { icon: HeartHandshake, label: "Easy to share with your therapist" },
];

// First launch: the app is already usable; this invites people to make it theirs
export default function WelcomeCard({ onSetup, onLater }) {
  return (
    <section className="welcome-card" aria-labelledby="welcome-title">
      <div className="welcome-main">
        <h1 id="welcome-title" className="welcome-title">
          Welcome to AirGrip
        </h1>
        <p className="welcome-text">
          Tell us your name and which hand you're working on. It takes about 30 seconds, and your progress stays on
          this device.
        </p>
        <div className="welcome-actions">
          <button className="btn welcome-btn" onClick={onSetup}>
            Set up my profile
          </button>
          <button className="link-btn welcome-later" onClick={onLater}>
            Maybe later
          </button>
        </div>
      </div>
      <ul className="welcome-perks">
        {PERKS.map(({ icon: Icon, label }) => (
          <li key={label}>
            <span className="welcome-perk-icon" aria-hidden="true">
              <Icon size={20} />
            </span>
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
