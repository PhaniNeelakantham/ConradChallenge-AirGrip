import { useMemo, useState } from "react";
import { ChevronRight, Gamepad2, Hand, RotateCw, ScanLine, Settings, TrendingUp } from "lucide-react";
import { baselineForRange, improvementScore, percentChange, summarize } from "../data/scoring";
import { currentStreak, greeting, scoreBand, statusText, weekOverview } from "../data/insights";
import { useProfiles, weeklyGoalOf } from "../data/profiles";
import TherapistCard from "../components/TherapistCard";
import Avatar from "../profiles/Avatar";
import DemoBanner from "../components/DemoBanner";
import InstallCard from "../components/InstallCard";
import ScoreRing from "../components/ScoreRing";
import StatTile from "../components/StatTile";
import Sparkline, { weeklyAverages } from "../components/Sparkline";
import { startAndNow } from "../data/caseload";
import WeekStreak from "../components/WeekStreak";
import TodayCard from "../session/TodayCard";
import SetupChecklist from "../session/SetupChecklist";
import { useSimpleView } from "../data/simpleView";
import SimpleTile from "../components/SimpleTile";
import BaselineCard from "../baseline/BaselineCard";
import { useBaseline } from "../data/baseline";
import SettingsSheet from "../components/SettingsSheet";
import GuestBanner from "../components/GuestBanner";
import { useGuest } from "../data/guest";
import { setDevMode, useDevMode } from "../data/devMode";
import { Wrench } from "lucide-react";

// Greet by name, but never "Welcome back, Me", and not "back" before a first session
function homeTitle(active, sessions, guest) {
  if (guest) return "Welcome!";
  const named = active && active.name.trim().toLowerCase() !== "me";
  if (sessions.length === 0) return named ? `Hi, ${active.name}` : "Hi there";
  return named ? `Welcome back, ${active.name}` : "Welcome back";
}

export default function Home({
  sessions,
  onNavigate,
  onStartSession,
  onOpenBaseline,
  onSwitchPerson,
  onEditProfile,
  onSetupProfile,
  connectionState,
  demoMode,
  onDemoModeChange,
}) {
  const { active } = useProfiles();
  const WEEKLY_GOAL = weeklyGoalOf(active); // this person's goal
  const baseline = useBaseline(demoMode);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const guest = useGuest() && !demoMode;
  const devMode = useDevMode() && !demoMode;
  const simple = useSimpleView();
  // Before the first session, a setup checklist stands in for today's session
  const firstSession = sessions.length === 0 && !guest && !demoMode;
  const data = useMemo(() => {
    const { days, sessionsThisWeek } = weekOverview(sessions);
    const { current, baseline } = baselineForRange(sessions, 30);
    const now = summarize(current);
    const before = summarize(baseline);
    return {
      days,
      sessionsThisWeek,
      streak: currentStreak(sessions),
      now,
      before,
      score: improvementScore(now, before),
      gripWeeks: weeklyAverages(sessions, "peakForcePsi"),
      wristWeeks: weeklyAverages(sessions, "rotationRangeDeg"),
      // Where you started: your first few sessions (shown once there are enough to compare)
      ...(() => {
        const sorted = [...sessions].sort((a, b) => a.timestamp - b.timestamp);
        const g = startAndNow(sorted, (s) => (s.peakForcePsi > 0 ? s.peakForcePsi : null));
        const w = startAndNow(sorted, (s) => s.rotationRangeDeg);
        return { gripStart: g.count >= 4 ? g.start : null, wristStart: w.count >= 4 ? w.start : null };
      })(),
    };
  }, [sessions]);

  const grip = data.now.avgPeakForce;
  const wrist = data.now.avgRotationRange;

  const remaining = Math.max(0, WEEKLY_GOAL - data.sessionsThisWeek);
  const band = scoreBand(data.score);
  const connected = connectionState === "connected";

  // Shared by the full and simple layouts
  const today = firstSession ? (
    <SetupChecklist
      profile={active}
      hasBaseline={Boolean(baseline)}
      onAbout={onSetupProfile}
      onBaseline={onOpenBaseline}
      onPlay={onStartSession}
    />
  ) : (
    <>
      {!baseline && <BaselineCard demoMode={demoMode} onStart={onOpenBaseline} />}
      <TodayCard demoMode={demoMode} onStart={onStartSession} />
    </>
  );

  const weekHero = (
    <section className="hero" aria-label="This week">
      <div className="hero-text">
        <div className="hero-label">This week</div>
        <div className="hero-value">
          {data.sessionsThisWeek} of {WEEKLY_GOAL} sessions
        </div>
        <p className={`hero-note${remaining === 0 ? " is-celebrate" : ""}`}>
          {remaining === 0 ? "Weekly goal reached. Nice work!" : `${remaining} more to reach your weekly goal.`}
        </p>
      </div>
      <ScoreRing
        value={Math.min(data.sessionsThisWeek, WEEKLY_GOAL)}
        max={WEEKLY_GOAL}
        size={96}
        stroke={10}
        color="var(--hero-ring)"
        trackColor="var(--hero-track)"
      >
        <div className="ring-value" style={{ fontSize: 26 }}>
          {Math.round((Math.min(data.sessionsThisWeek, WEEKLY_GOAL) / WEEKLY_GOAL) * 100)}%
        </div>
      </ScoreRing>
    </section>
  );

  return (
    <>
      <div className="topbar">
        <div className="topbar-actions">
          <div className="topbar-left">
            {active && (
              <button className="topbar-avatar" onClick={onSwitchPerson} aria-label={`${active.name}. Switch person`}>
                <Avatar profile={active} size={40} />
              </button>
            )}
            <button className="status-chip" onClick={() => onNavigate("games")}>
              <span className={`status-dot${connected ? " is-on" : ""}`} aria-hidden="true" />
              {statusText(connectionState, demoMode)}
            </button>
          </div>
          <button className="icon-btn topbar-gear" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <Settings size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      {settingsOpen && (
        <SettingsSheet
          demoMode={demoMode}
          onDemoModeChange={onDemoModeChange}
          onClose={() => setSettingsOpen(false)}
          onOpenBaseline={onOpenBaseline}
          onSwitchPerson={onSwitchPerson}
          onEditProfile={onEditProfile}
        />
      )}

      {/* One thing at a time for newcomers: the install tip waits until after the first session */}
      {!firstSession && <InstallCard />}
      {demoMode && <DemoBanner onNavigate={onNavigate} />}
      {guest && <GuestBanner onOpenBaseline={onOpenBaseline} />}
      {devMode && (
        <div className="banner tint-butter" role="status">
          <Wrench size={18} aria-hidden="true" />
          <span>
            <strong>{'Developer mode  '}  </strong>
            <button className="link-btn" onClick={() => setDevMode(false)}>
              Turn off
            </button>
          </span>
        </div>
      )}

      <header className="screen-header">
        <div className="eyebrow">{greeting()}</div>
        <h1 className="title">{homeTitle(active, sessions, guest)}</h1>
      </header>

      {simple ? (
        <div className="simple-home">
          {today}
          {!guest && <TherapistCard />}
          {weekHero}
          <div className="simple-grid">
            <SimpleTile icon={Gamepad2} label="Games" art="art-games" onClick={() => onNavigate("games")} />
            <SimpleTile icon={TrendingUp} label="My progress" art="art-progress" onClick={() => onNavigate("progress")} />
            <SimpleTile icon={ScanLine} label="Hand check" art="art-check" onClick={onOpenBaseline} />
            <SimpleTile icon={Settings} label="Settings" art="art-settings" onClick={() => setSettingsOpen(true)} />
          </div>
        </div>
      ) : (
        /* Two panels: what to do today, and how the week is going (side by side in landscape) */
        <div className="home-grid">
          <div className="home-panel home-main home-today">
            {today}
            {!guest && <TherapistCard />}
            {baseline && <BaselineCard demoMode={demoMode} onStart={onOpenBaseline} />}
          </div>

          <section className="home-panel home-progress" aria-label="Your progress">
            {weekHero}

            <div className="panel-section">
              <h2 className="panel-head">Your week</h2>
              <WeekStreak days={data.days} streak={data.streak} />
            </div>

            <div className="panel-section">
              <h2 className="panel-head">
                This month
                <span className="section-note">vs previous 30 days</span>
              </h2>
              <div className="stats">
                <StatTile
                  icon={Hand}
                  tint="sky"
                  label="Grip strength"
                  value={grip === null ? "—" : grip.toFixed(1)}
                  unit={grip === null ? undefined : "psi"}
                  delta={percentChange(grip, data.before.avgPeakForce)}
                >
                  <Sparkline points={data.gripWeeks} label="Grip strength" unit="psi" start={data.gripStart} />
                </StatTile>
                <StatTile
                  icon={RotateCw}
                  tint="lavender"
                  label="Wrist motion"
                  value={wrist === null ? "—" : Math.round(wrist)}
                  unit={wrist === null ? undefined : "°"}
                  delta={percentChange(wrist, data.before.avgRotationRange)}
                >
                  <Sparkline points={data.wristWeeks} label="Wrist motion" unit="°" format={(v) => String(Math.round(v))} start={data.wristStart} />
                </StatTile>
              </div>
            </div>

            <button className="panel-link" onClick={() => onNavigate("progress")}>
              <span className="panel-link-icon" aria-hidden="true">
                <TrendingUp size={20} />
              </span>
              <span className="panel-link-text">
                <strong>See all my progress</strong>
                <span>{data.score === null ? "Charts and past sessions" : `Overall: ${band.label}`}</span>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </section>
        </div>
      )}
    </>
  );
}
