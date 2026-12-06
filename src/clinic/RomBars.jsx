import { Check } from "lucide-react";

const SCALE_MAX = 90; // degrees shown across the full bar

const pos = (deg) => `${Math.max(0, Math.min(100, (deg / SCALE_MAX) * 100))}%`;

// Range of motion per motion: where they started, where they are now, and the goal
export default function RomBars({ rom }) {
  const shown = rom.filter((m) => m.current !== null || m.target !== null);
  if (!shown.length) {
    return <p className="card-sub">No wrist measurements yet. Range of motion appears after the first wrist game.</p>;
  }
  return (
    <div className="rom-bars">
      {shown.map((m) => {
        const met = m.target !== null && m.current !== null && m.current >= m.target;
        const gain = m.start !== null && m.current !== null ? Math.round(m.current - m.start) : null;
        return (
          <div key={m.id} className="rom-row">
            <div className="rom-row-head">
              <span className="rom-row-name">
                {m.label}
                <small>{m.plain}</small>
              </span>
              <span className="rom-row-value">
                {m.current === null ? "—" : `${Math.round(m.current)}°`}
                {gain !== null && gain !== 0 && (
                  <small className={gain > 0 ? "is-up" : "is-down"}>
                    {gain > 0 ? "+" : ""}
                    {gain}°
                  </small>
                )}
              </span>
            </div>
            <div
              className="rom-track"
              role="img"
              aria-label={`${m.label}: started at ${m.start === null ? "unknown" : Math.round(m.start) + "°"}, now ${
                m.current === null ? "unknown" : Math.round(m.current) + "°"
              }${m.target !== null ? `, target ${m.target}°` : ""}.`}
            >
              <span className="rom-normal" style={{ left: pos(m.normal) }} title={`Typical range ${m.normal}°`} />
              {m.current !== null && <span className={`rom-fill${met ? " is-met" : ""}`} style={{ width: pos(m.current) }} />}
              {m.start !== null && <span className="rom-start" style={{ left: pos(m.start) }} />}
              {m.target !== null && (
                <span className="rom-target" style={{ left: pos(m.target) }}>
                  <span className="rom-target-label">
                    {met && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                    {m.target}°
                  </span>
                </span>
              )}
            </div>
          </div>
        );
      })}
      <div className="rom-legend" aria-hidden="true">
        <span>
          <i className="rom-legend-start" /> Start
        </span>
        <span>
          <i className="rom-legend-now" /> Now
        </span>
        <span>
          <i className="rom-legend-target" /> Target
        </span>
        <span>
          <i className="rom-legend-normal" /> Typical adult range
        </span>
      </div>
    </div>
  );
}
