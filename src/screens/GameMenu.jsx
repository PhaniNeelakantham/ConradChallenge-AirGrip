import { Clock, Hand, Play } from "lucide-react";
import { GAMES } from "../data/games";
import DevicePanel from "../components/DevicePanel";
import SimpleTile from "../components/SimpleTile";
import { useSimpleView } from "../data/simpleView";

function GameCardBody({ game, locked }) {
  const { name, desc, trains, minutes, icon: Icon, playable } = game;
  return (
    <>
      <div className="game-art">
        <Icon size={34} strokeWidth={2} aria-hidden="true" />
      </div>
      <div className="game-body">
        <h3 className="game-name">{name}</h3>
        <p className="game-desc">{desc}</p>
        <div className="game-meta">
          <span className="chip">
            <Hand size={14} aria-hidden="true" /> {trains}
          </span>
          <span className="chip">
            <Clock size={14} aria-hidden="true" /> {minutes} min
          </span>
          {locked ? (
            <span className="soon">Needs the AirGrip</span>
          ) : playable ? (
            <span className="play-badge">
              <Play size={13} fill="currentColor" aria-hidden="true" /> Play
            </span>
          ) : (
            <span className="soon">Coming soon</span>
          )}
        </div>
      </div>
    </>
  );
}

const SECTIONS = [
  { level: "easy", title: "Easy", note: "a good place to start" },
  { level: "medium", title: "Medium", note: "grip and wrist together" },
  { level: "hard", title: "Hard", note: "for a bigger challenge" },
];

export default function GameMenu({ phoneMode = false, sensor, demoMode, onDemoModeChange, transport, onTransportChange, onPlay }) {
  const simple = useSimpleView();
  // With just a phone there's no grip sensor: grip games are locked
  const canPlay = (game) => game.playable && !(phoneMode && game.needsGrip);
  return (
    <>
      <header className="screen-header">
        {!simple && <div className="eyebrow">Games</div>}
        <h1 className="title">{simple ? "Games" : <>Play &amp; practice</>}</h1>
        <p className="subtitle">{simple ? "Connect your AirGrip, then tap a game." : "Short, fun exercises for your hand and wrist."}</p>
      </header>

      <DevicePanel
        sensor={sensor}
        demoMode={demoMode}
        onDemoModeChange={onDemoModeChange}
        transport={transport}
        onTransportChange={onTransportChange}
      />

      {simple ? (
        <div className="simple-grid">
          {SECTIONS.flatMap(({ level }) => GAMES.filter((g) => (g.level ?? "easy") === level)).map((game) => (
            <SimpleTile
              key={game.id}
              icon={game.icon}
              label={game.name}
              note={canPlay(game) ? null : game.playable ? "Needs the AirGrip" : "Coming soon"}
              art={`tint-${game.tint}`}
              disabled={!canPlay(game)}
              onClick={() => onPlay(game.id)}
            />
          ))}
        </div>
      ) : (
        SECTIONS.map(({ level, title, note }) => {
          const games = GAMES.filter((g) => (g.level ?? "easy") === level);
          if (!games.length) return null;
          return (
            <section key={level} className="game-section" aria-label={title}>
              <h2 className="section-title">
                {title}
                <span className="section-note">{note}</span>
              </h2>
              <div className="games">
                {games.map((game) =>
                  canPlay(game) ? (
                    <button key={game.id} className={`game-card tint-${game.tint}`} onClick={() => onPlay(game.id)}>
                      <GameCardBody game={game} />
                    </button>
                  ) : (
                    <article key={game.id} className={`game-card tint-${game.tint}`} aria-disabled="true">
                      <GameCardBody game={game} locked={game.playable} />
                    </article>
                  )
                )}
              </div>
            </section>
          );
        })
      )}
    </>
  );
}
