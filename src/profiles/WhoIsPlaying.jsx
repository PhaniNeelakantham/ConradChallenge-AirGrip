import { Plus, UserRound, X } from "lucide-react";
import { setActiveProfile, useProfiles } from "../data/profiles";
import { setGuest } from "../data/guest";
import Avatar from "./Avatar";

// "Who's playing?": pick yourself, add someone, or play as a guest
export default function WhoIsPlaying({ onDone, onAdd, onClose }) {
  const { profiles, active } = useProfiles();

  const pick = (id) => {
    setActiveProfile(id);
    setGuest(false);
    onDone();
  };
  const guest = () => {
    setGuest(true);
    onDone();
  };

  return (
    <div className="people">
      {onClose && (
        <div className="game-bar">
          <button className="icon-btn" onClick={onClose} aria-label="Back">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      )}
      <h1 className="title people-title">Who's playing?</h1>
      <div className="people-grid">
        {profiles.map((p) => (
          <button
            key={p.id}
            className={`people-tile${active?.id === p.id ? " is-current" : ""}`}
            onClick={() => pick(p.id)}
          >
            <Avatar profile={p} size={76} />
            <strong>{p.name}</strong>
          </button>
        ))}
        <button className="people-tile people-tile--add" onClick={onAdd}>
          <span className="people-icon" aria-hidden="true">
            <Plus size={34} />
          </span>
          <strong>Add person</strong>
        </button>
        <button className="people-tile people-tile--guest" onClick={guest}>
          <span className="people-icon" aria-hidden="true">
            <UserRound size={34} />
          </span>
          <strong>Guest</strong>
          <span>Nothing is saved</span>
        </button>
      </div>
    </div>
  );
}
