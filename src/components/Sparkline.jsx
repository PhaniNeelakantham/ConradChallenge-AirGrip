import { useId, useMemo, useRef, useState } from "react";
import { useElementWidth } from "../hooks/useElementWidth";

const HEIGHT = 56;
const PAD = { top: 8, right: 7, bottom: 8, left: 7 };
const DAY_MS = 24 * 60 * 60 * 1000;

const shortDate = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });

// Weekly averages of one session field, oldest first. A week without sessions is null.
export function weeklyAverages(sessions, key, weeks = 8, now = Date.now()) {
  return Array.from({ length: weeks }, (_, i) => {
    const start = now - (weeks - i) * 7 * DAY_MS;
    const end = start + 7 * DAY_MS;
    const values = sessions
      .filter((s) => s.timestamp >= start && s.timestamp < end && Number.isFinite(s[key]))
      .map((s) => s[key]);
    return { start, value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null };
  });
}

// Small trend under a stat: 2px line in the stat's own hue, a soft wash, and an
// 8px end dot. Hover, tap or arrow keys show each week's number.
export default function Sparkline({ points, label, unit = "", format = (v) => v.toFixed(1), start = null }) {
  const wrapRef = useRef(null);
  const width = useElementWidth(wrapRef);
  const gradientId = useId();
  const [hoverIndex, setHoverIndex] = useState(null);

  const geo = useMemo(() => {
    const known = points.map((p, i) => ({ ...p, i })).filter((p) => p.value !== null);
    if (known.length < 2 || width === 0) return null;
    const hasStart = Number.isFinite(start);
    const values = [...known.map((p) => p.value), ...(hasStart ? [start] : [])];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const spread = max - min || 1;
    const lo = min - spread * 0.15;
    const hi = max + spread * 0.15;
    const innerW = width - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const step = innerW / (points.length - 1);
    const scaled = known.map((p) => ({
      ...p,
      x: PAD.left + p.i * step,
      y: PAD.top + innerH - ((p.value - lo) / (hi - lo)) * innerH,
    }));
    const line = scaled.map((p, k) => `${k === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
    const base = HEIGHT - PAD.bottom;
    const area = `${line} L${scaled[scaled.length - 1].x},${base} L${scaled[0].x},${base} Z`;
    const startY = hasStart ? PAD.top + innerH - ((start - lo) / (hi - lo)) * innerH : null;
    return { scaled, line, area, base, startY };
  }, [points, width, start]);

  const pick = (clientX) => {
    if (!geo) return;
    const x = clientX - wrapRef.current.getBoundingClientRect().left;
    let best = 0;
    geo.scaled.forEach((p, k) => {
      if (Math.abs(p.x - x) < Math.abs(geo.scaled[best].x - x)) best = k;
    });
    setHoverIndex(best);
  };

  const onKeyDown = (e) => {
    if (!geo) return;
    const lastK = geo.scaled.length - 1;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setHoverIndex((k) => Math.max(0, (k ?? lastK) - 1));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setHoverIndex((k) => Math.min(lastK, (k ?? lastK) + 1));
    }
  };

  const first = geo?.scaled[0];
  const last = geo?.scaled[geo.scaled.length - 1];
  const hovered = geo && hoverIndex !== null ? geo.scaled[hoverIndex] : null;
  const summary = geo
    ? `${label}, weekly average over the last ${points.length} weeks: from ${format(first.value)} to ${format(last.value)} ${unit}.` +
      (Number.isFinite(start) ? ` You started at ${format(start)} ${unit}.` : "")
    : `${label}: not enough weeks yet for a trend.`;

  return (
    <div className="spark">
      <div className="spark-chart" ref={wrapRef}>
        {geo ? (
          <svg
            width={width}
            height={HEIGHT}
            tabIndex={0}
            role="img"
            aria-label={`${summary} Use left and right arrow keys to step through the weeks.`}
            style={{ touchAction: "pan-y" }}
            onPointerMove={(e) => pick(e.clientX)}
            onPointerDown={(e) => pick(e.clientX)}
            onPointerLeave={() => setHoverIndex(null)}
            onFocus={() => setHoverIndex(geo.scaled.length - 1)}
            onBlur={() => setHoverIndex(null)}
            onKeyDown={onKeyDown}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--icon)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--icon)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={geo.area} fill={`url(#${gradientId})`} className="spark-series" />
            {geo.startY !== null && (
              <line
                x1={0}
                x2={width}
                y1={geo.startY}
                y2={geo.startY}
                stroke="var(--ink-3)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
            )}
            <path
              d={geo.line}
              fill="none"
              stroke="var(--icon)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="spark-series spark-line"
            />
            {hovered && (
              <line x1={hovered.x} x2={hovered.x} y1={PAD.top - 4} y2={geo.base} stroke="var(--axis)" strokeWidth={1} />
            )}
            {(() => {
              const dot = hovered ?? last;
              return (
                <g className="spark-series">
                  <circle cx={dot.x} cy={dot.y} r={6} fill="var(--surface)" />
                  <circle cx={dot.x} cy={dot.y} r={4} fill="var(--icon)" />
                </g>
              );
            })()}
          </svg>
        ) : (
          <div className="spark-empty">
            <span className="spark-empty-line" aria-hidden="true" />
            Your trend line appears after two weeks of sessions.
          </div>
        )}
        {hovered && (
          <div
            className="chart-tooltip"
            style={{ left: Math.min(Math.max(hovered.x, 52), width - 52), top: hovered.y - 10 }}
          >
            <strong>
              {format(hovered.value)} {unit}
            </strong>
            Week of {shortDate(hovered.start)}
          </div>
        )}
      </div>
      {geo && (
        <div className="spark-caption" aria-hidden="true">
          Last {points.length} weeks
          {geo.startY !== null && (
            <>
              {" · "}
              <span className="spark-key" /> started at {format(start)}
              {unit === "°" ? "°" : ` ${unit}`}
            </>
          )}
        </div>
      )}
    </div>
  );
}
