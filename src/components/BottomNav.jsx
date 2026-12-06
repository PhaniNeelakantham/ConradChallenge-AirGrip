import { Gamepad2, House, Stethoscope, TrendingUp } from "lucide-react";
import { useTherapistButton } from "../data/therapistButton";

const ITEMS = [
  { id: "home", label: "Home", icon: House },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "progress", label: "Progress", icon: TrendingUp },
];

// Main navigation: a bar along the bottom in portrait, a rail down the left in
// landscape. The therapist dashboard sits apart from the patient's own tabs.
export default function BottomNav({ tab, onChange, onOpenClinic }) {
  const { shown } = useTherapistButton();
  return (
    <nav className="bottom-nav" aria-label="Main">
      {/* Only shown when the nav becomes a side rail (landscape) */}
      <img className="nav-brand" src="/favicon.svg" alt="" aria-hidden="true" />
      <div className="nav-tabs">
        {ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className="nav-item"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => onChange(id)}
          >
            <Icon size={22} strokeWidth={2.2} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {onOpenClinic && shown && (
        <button className="nav-item nav-clinic" onClick={onOpenClinic} aria-label="Therapist dashboard">
          <Stethoscope size={22} strokeWidth={2.2} aria-hidden="true" />
          Therapist
        </button>
      )}
    </nav>
  );
}
