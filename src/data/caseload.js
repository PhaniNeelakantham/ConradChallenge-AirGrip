import { MOTIONS, activeTargets } from "./clinic";
import { countSessions } from "./scoring";
import { weeklyGoalOf } from "./profiles";

// Turns each patient's session history into what the therapist dashboard shows
const DAY_MS = 24 * 60 * 60 * 1000;
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

// Average of `key` over the first / last few sessions that recorded it
export function startAndNow(sessions, pick, n = 5) {
  const values = sessions.map(pick).filter(Number.isFinite);
  if (values.length < 2) return { start: values[0] ?? null, now: values[0] ?? null, count: values.length };
  const k = Math.min(n, Math.floor(values.length / 2));
  return { start: avg(values.slice(0, k)), now: avg(values.slice(-k)), count: values.length };
}

// Recent 14 days vs the 14 before, for alerts
function recentChange(sessions, pick, now) {
  const recent = sessions.filter((s) => s.timestamp >= now - 14 * DAY_MS).map(pick).filter(Number.isFinite);
  const prior = sessions
    .filter((s) => s.timestamp < now - 14 * DAY_MS && s.timestamp >= now - 28 * DAY_MS)
    .map(pick)
    .filter(Number.isFinite);
  if (recent.length < 2 || prior.length < 2) return null;
  const a = avg(recent);
  const b = avg(prior);
  return b ? ((a - b) / b) * 100 : null;
}

export const pctChange = (now, start) => (now === null || start === null || !start ? null : ((now - start) / start) * 100);

export function patientSummary(profile, sessions, plan, now = Date.now()) {
  const sorted = [...sessions].sort((a, b) => a.timestamp - b.timestamp);
  const last = sorted[sorted.length - 1] ?? null;
  const daysSinceLast = last ? Math.floor((now - last.timestamp) / DAY_MS) : null;
  const weekCount = countSessions(sorted.filter((s) => s.timestamp >= now - 7 * DAY_MS));
  const activeDays30 = new Set(sorted.filter((s) => s.timestamp >= now - 30 * DAY_MS).map((s) => dayKey(s.timestamp))).size;
  const firstAt = sorted[0]?.timestamp ?? null;

  // Range of motion per clinical motion: best reach in a session
  const rom = MOTIONS.map((m) => {
    const { start, now: current, count } = startAndNow(sorted, (s) => s.romPeaks?.[m.id]);
    return { ...m, start, current, count, target: plan?.targets?.[m.id] ?? null };
  });

  const tremorPts = sorted
    .filter((s) => Number.isFinite(s.tremorDeg))
    .map((s) => ({ id: s.id, timestamp: s.timestamp, value: s.tremorDeg }));
  const tremor = startAndNow(sorted, (s) => s.tremorDeg);
  const tremorHz = avg(sorted.slice(-10).map((s) => s.tremorHz).filter(Number.isFinite));

  const gripPts = sorted
    .filter((s) => Number.isFinite(s.avgForcePsi) && s.avgForcePsi > 0)
    .map((s) => ({ id: s.id, timestamp: s.timestamp, value: s.avgForcePsi }));
  const grip = startAndNow(sorted, (s) => (s.avgForcePsi > 0 ? s.avgForcePsi : null));

  // How often target reps were reached, last 14 days
  const withGoal = sorted.filter((s) => s.timestamp >= now - 14 * DAY_MS && s.romReps && s.romRepGoal);
  const targetHitPct = withGoal.length
    ? Math.round(
        avg(withGoal.map((s) => Math.min(1, Object.values(s.romReps).reduce((a, v) => a + v, 0) / s.romRepGoal))) * 100
      )
    : null;

  // Daily activity for the last 28 days (oldest first)
  const byDay = new Map();
  for (const s of sorted) byDay.set(dayKey(s.timestamp), (byDay.get(dayKey(s.timestamp)) ?? 0) + 1);
  const days28 = Array.from({ length: 28 }, (_, i) => {
    const t = now - (27 - i) * DAY_MS;
    return { t, count: byDay.get(dayKey(t)) ?? 0 };
  });

  // Alerts: things a therapist would want to act on, worst first
  const alerts = [];
  if (!last) alerts.push({ tone: "warn", text: "No sessions yet" });
  else if (daysSinceLast >= 4) alerts.push({ tone: "bad", text: `No sessions in ${daysSinceLast} days` });
  const gripTrend = recentChange(sorted, (s) => (s.avgForcePsi > 0 ? s.avgForcePsi : null), now);
  if (gripTrend !== null && gripTrend <= -12) alerts.push({ tone: "bad", text: `Grip down ${Math.round(-gripTrend)}% in 2 weeks` });
  const tremorTrend = recentChange(sorted, (s) => s.tremorDeg, now);
  if (tremorTrend !== null && tremorTrend >= 20) alerts.push({ tone: "bad", text: `Tremor up ${Math.round(tremorTrend)}% in 2 weeks` });
  for (const t of activeTargets(plan)) {
    const r = rom.find((m) => m.id === t.id);
    if (r.current !== null && r.current < t.target * 0.85) {
      alerts.push({ tone: "warn", text: `${t.label}: ${Math.round(r.current)}° of ${t.target}° target` });
    }
  }
  const tremorChange = pctChange(tremor.now, tremor.start);
  if (tremor.count >= 6 && tremorChange !== null && tremorChange <= -15) {
    alerts.push({ tone: "good", text: `Tremor down ${Math.round(-tremorChange)}% since starting` });
  }
  if (weekCount >= weeklyGoalOf(profile)) alerts.push({ tone: "good", text: "Weekly goal met" });

  return {
    profile,
    plan,
    sessions: sorted,
    count: countSessions(sorted),
    firstAt,
    lastAt: last?.timestamp ?? null,
    daysSinceLast,
    weekCount,
    weeklyGoal: weeklyGoalOf(profile),
    activeDays30,
    rom,
    tremor: { ...tremor, change: tremorChange, hz: tremorHz, points: tremorPts },
    grip: { ...grip, change: pctChange(grip.now, grip.start), points: gripPts },
    targetHitPct,
    days28,
    alerts,
    needsAttention: alerts.some((a) => a.tone === "bad"),
  };
}

export function relativeDay(t, now = Date.now()) {
  if (!t) return "Never";
  const days = Math.floor((now - t) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
