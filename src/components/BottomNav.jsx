import { Gamepad2, House, MessageCircle, TrendingUp } from "lucide-react";
import { useSync } from "../backend/sync";
import { useUnreadCounts } from "../backend/residentInbox";
import { useProfiles } from "../data/profiles";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";

const ITEMS = [
  { id: "home", label: "Home", icon: House },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "progress", label: "Progress", icon: TrendingUp },
];

// The patient's navigation: a bar along the bottom in portrait, a rail down the
// left in landscape. Therapist tools live in their own workspace (/therapist).
// Messages appears on a facility device, where residents have a therapist to talk to.
export default function BottomNav({ tab, onChange, demoMode }) {
  const { device } = useSync();
  const { active } = useProfiles();
  const unread = useUnreadCounts()[active?.patientId] ?? 0;
  const { containerRef, indicatorRef } = useSlidingIndicator(); // the highlight slides to the tab you pick
  const items = device && !demoMode ? [...ITEMS, { id: "messages", label: "Messages", icon: MessageCircle }] : ITEMS;

  return (
    <nav className="bottom-nav" aria-label="Main">
      {/* Only shown when the nav becomes a side rail (landscape) */}
      <img className="nav-brand" src="/favicon.svg" alt="" aria-hidden="true" />
      <div className="nav-tabs" ref={containerRef}>
        <span className="nav-indicator" ref={indicatorRef} aria-hidden="true" />
        {items.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className="nav-item"
            aria-current={tab === id ? "page" : undefined}
            data-active={tab === id}
            onClick={() => onChange(id)}
          >
            <span className="nav-icon">
              <Icon size={22} strokeWidth={2.2} aria-hidden="true" />
              {id === "messages" && unread > 0 && (
                <span className="nav-badge" aria-label={`${unread} unread`}>
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </span>
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}
