// Simple view: one big tile per action, like an app icon with its name underneath
export default function SimpleTile({ icon: Icon, label, note, art, onClick, disabled = false }) {
  return (
    <button className={`simple-tile ${art}`} onClick={onClick} disabled={disabled}>
      <span className="simple-art" aria-hidden="true">
        <Icon size={46} strokeWidth={2.2} />
      </span>
      <span className="simple-label">{label}</span>
      {note && <span className="simple-note">{note}</span>}
    </button>
  );
}
