import { useState } from "react";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import {
  Activity,
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Printer,
  Target,
  TrendingDown,
  TrendingUp,
  Waves,
} from "lucide-react";
import Avatar from "../profiles/Avatar";
import LineChart from "../components/LineChart";
import { relativeDay } from "../data/caseload";
import { GAMES } from "../data/games";
import { activeTargets } from "../data/clinic";
import RomBars from "./RomBars";
import PlanEditor from "./PlanEditor";

const fmtPct = (v) => (v === null ? "—" : `${v > 0 ? "+" : ""}${Math.round(v)}%`);
const ALERT_ICON = { bad: AlertTriangle, warn: Target, good: CheckCircle2 };

function Kpi({ icon: Icon, tint, label, value, sub }) {
  return (
    <div className={`clinic-kpi tint-${tint}`}>
      <span className="clinic-kpi-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className="clinic-kpi-label">{label}</span>
      <strong className="clinic-kpi-value">{value}</strong>
      {sub && <span className="clinic-kpi-sub">{sub}</span>}
    </div>
  );
}

// One patient: alerts, range of motion, tremor, grip, activity and their plan
// messages: the thread with this patient (a node), when messaging is available
export default function PatientDetail({ summary: s, onSavePlan, messages = null, unread = 0 }) {
  const { profile, plan } = s;
  const [tab, setTab] = useState("overview");
  const { containerRef: tabListRef, indicatorRef: tabLineRef } = useSlidingIndicator();
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "plan", label: "Plan" },
    ...(messages ? [{ id: "messages", label: unread ? `Messages (${unread})` : "Messages" }] : []),
  ];
  const tremorDown = s.tremor.change !== null && s.tremor.change < 0;
  const targets = activeTargets(plan);
  const since = s.firstAt
    ? new Date(s.firstAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : null;

  return (
    <article className="clinic-patient">
      <header className="clinic-patient-head">
        <Avatar profile={profile} size={64} />
        <div className="clinic-patient-id">
          <h2>{profile.name}</h2>
          <p>
            {profile.hand === "left" ? "Left" : "Right"} hand
            {profile.ageRange && ` · ${profile.ageRange}`}
            {plan?.condition && ` · ${plan.condition}`}
          </p>
          <p className="clinic-patient-meta">
            Last session: {relativeDay(s.lastAt)}
            {since && ` · Using AirGrip since ${since}`}
          </p>
        </div>
        <button className="btn btn-secondary clinic-print no-print" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" /> Print report
        </button>
      </header>

      <div
        className="ws-subtabs no-print"
        role="tablist"
        aria-label={`${profile.name}'s details`}
        ref={tabListRef}
      >
        <span className="ws-subtab-line" ref={tabLineRef} aria-hidden="true" />
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            data-active={tab === t.id}
            aria-selected={tab === t.id}
            className="ws-subtab"
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "messages" && messages}

      {tab === "overview" && s.alerts.length > 0 && (
        <ul className="clinic-alerts">
          {s.alerts.map((a) => {
            const Icon = ALERT_ICON[a.tone];
            return (
              <li key={a.text} className={`clinic-alert clinic-alert--${a.tone}`}>
                <Icon size={16} aria-hidden="true" /> {a.text}
              </li>
            );
          })}
        </ul>
      )}

      {tab !== "messages" && (
        <>
          <div className={`clinic-kpis${tab === "overview" ? "" : " print-only"}`}>
            <Kpi
              icon={CalendarCheck}
              tint="sky"
              label="This week"
              value={`${s.weekCount} / ${s.weeklyGoal}`}
              sub="sessions vs goal"
            />
            <Kpi icon={Activity} tint="mint" label="Active days" value={s.activeDays30} sub="in the last 30 days" />
            <Kpi
              icon={Target}
              tint="lavender"
              label="Target reps"
              value={s.targetHitPct === null ? "—" : `${s.targetHitPct}%`}
              sub="of goal, last 14 days"
            />
            <Kpi
              icon={tremorDown ? TrendingDown : TrendingUp}
              tint={tremorDown ? "mint" : "peach"}
              label="Tremor"
              value={fmtPct(s.tremor.change)}
              sub="since starting"
            />
          </div>

          <div className="clinic-grid">
            {tab === "overview" && (
              <>
                <section className="card clinic-card">
                  <h3 className="clinic-card-title">Range of motion</h3>
                  <p className="card-sub">Best reach per session: first sessions vs the latest ones.</p>
                  <RomBars rom={s.rom} />
                </section>

                <section className="card clinic-card">
                  <h3 className="clinic-card-title">
                    <Waves size={18} aria-hidden="true" /> Tremor during play
                  </h3>
                  <div className="clinic-big">
                    <strong>{s.tremor.now === null ? "—" : `±${s.tremor.now.toFixed(2)}°`}</strong>
                    {s.tremor.change !== null && (
                      <span className={`pill ${tremorDown ? "pill--good" : "pill--low"}`}>
                        {fmtPct(s.tremor.change)} from ±{s.tremor.start.toFixed(2)}°
                      </span>
                    )}
                    {s.tremor.hz && <span className="clinic-big-sub">~{s.tremor.hz.toFixed(1)} Hz rhythm</span>}
                  </div>
                  <LineChart
                    points={s.tremor.points}
                    valueLabel="Tremor"
                    unit="°"
                    valueFormat={(v) => v.toFixed(2)}
                    dataKey={profile.id}
                  />
                  <p className="clinic-fine">
                    Shaking in the 2.5 to 12 Hz band, measured by the AirGrip's motion sensor while playing. It's a
                    trend to watch, not a diagnosis.
                  </p>
                </section>

                <section className="card clinic-card">
                  <h3 className="clinic-card-title">Grip strength</h3>
                  <div className="clinic-big">
                    <strong>{s.grip.now === null ? "—" : `${s.grip.now.toFixed(1)} psi`}</strong>
                    {s.grip.change !== null && (
                      <span className={`pill ${s.grip.change >= 0 ? "pill--good" : "pill--low"}`}>
                        {fmtPct(s.grip.change)}
                      </span>
                    )}
                  </div>
                  <LineChart
                    points={s.grip.points}
                    valueLabel="Average squeeze"
                    unit="psi"
                    dataKey={`g-${profile.id}`}
                  />
                </section>

                <section className="card clinic-card">
                  <h3 className="clinic-card-title">Activity, last 4 weeks</h3>
                  <div className="clinic-heat" role="img" aria-label={`${s.activeDays30} active days in the last 30`}>
                    {s.days28.map((d) => (
                      <span
                        key={d.t}
                        className={`clinic-heat-day lv-${Math.min(3, d.count)}`}
                        title={`${new Date(d.t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}: ${d.count} game${d.count === 1 ? "" : "s"}`}
                      />
                    ))}
                  </div>
                  <div className="clinic-heat-legend">
                    <span>4 weeks ago</span>
                    <span>Today</span>
                  </div>
                  <p className="clinic-fine">{s.count} sessions in total.</p>
                </section>
              </>
            )}
            <section className={`card clinic-card clinic-card--plan${tab === "plan" ? "" : " print-only"}`}>
              <h3 className="clinic-card-title">Plan</h3>
              {/* Printed reports show the plan as text instead of the editor */}
              <div className="print-only">
                {targets.length ? (
                  <p>
                    Targets: {targets.map((t) => `${t.label} ${t.target}°`).join(", ")}. {plan.repGoal} reps per game.
                  </p>
                ) : (
                  <p>No range-of-motion targets set.</p>
                )}
                {plan?.games && <p>Games: {plan.games.map((id) => GAMES.find((g) => g.id === id)?.name).join(", ")}</p>}
                {plan?.note && <p>Note to patient: {plan.note}</p>}
              </div>
              {tab === "plan" && (
                <div className="no-print">
                  <PlanEditor key={profile.id} profileId={profile.id} plan={plan} rom={s.rom} onSave={onSavePlan} />
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </article>
  );
}
