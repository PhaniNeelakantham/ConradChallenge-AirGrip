import { GAME_AXES, MOTIONS, registerDemoPlan } from "./clinic";

// Demo mode: a made-up caseload so the therapist dashboard has something to show.
// Each resident has a different story (improving, tremor-focused, slipping, new).
const DAY_MS = 24 * 60 * 60 * 1000;

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

const RESIDENTS = [
  {
    id: "demo-margaret",
    name: "Margaret E.",
    color: "#e85d8a",
    hand: "right",
    ageRange: "80+",
    weeklyGoal: 5,
    days: 70,
    activity: 0.78,
    idleDays: 0,
    rom: { extension: [22, 38], flexion: [28, 46], supination: [40, 55], pronation: [42, 58], radial: [8, 13], ulnar: [14, 22] },
    tremor: [1.25, 0.78],
    grip: [3.1, 4.6],
    plan: {
      condition: "Post-stroke, right hand",
      targets: { extension: 35, flexion: 40 },
      repGoal: 10,
      games: ["tilt-maze", "garden", "squeeze-pop"],
      note: "Keep your forearm resting on the table. Slow and steady beats fast!",
    },
  },
  {
    id: "demo-harold",
    name: "Harold K.",
    color: "#5b6cf0",
    hand: "right",
    ageRange: "80+",
    weeklyGoal: 5,
    days: 90,
    activity: 0.7,
    idleDays: 1,
    rom: { extension: [40, 44], flexion: [45, 48], supination: [34, 47], pronation: [38, 50], radial: [12, 14], ulnar: [18, 21] },
    tremor: [2.1, 1.55],
    tremorHz: 4.8,
    grip: [5.2, 5.6],
    plan: {
      condition: "Parkinson's, rest + action tremor",
      targets: { supination: 45, pronation: 45 },
      repGoal: 15,
      games: ["balloon-rescue", "fishing", "squeeze-pop"],
      note: "Big, deliberate turns, like opening a jar.",
    },
  },
  {
    id: "demo-dolores",
    name: "Dolores R.",
    color: "#12b3a5",
    hand: "left",
    ageRange: "65–79",
    weeklyGoal: 7,
    days: 42,
    activity: 0.9,
    idleDays: 0,
    rom: { extension: [18, 52], flexion: [20, 55], supination: [30, 66], pronation: [35, 68], radial: [6, 16], ulnar: [9, 26] },
    tremor: [0.6, 0.45],
    grip: [2.2, 5.1],
    plan: {
      condition: "Distal radius fracture, 8 wks post-cast",
      targets: { extension: 45, flexion: 45, radial: 15, ulnar: 20 },
      repGoal: 15,
      games: ["fishing", "tilt-maze", "garden"],
      note: "Great progress! Ice after sessions if it aches.",
    },
  },
  {
    id: "demo-walter",
    name: "Walter B.",
    color: "#f2994a",
    hand: "right",
    ageRange: "80+",
    weeklyGoal: 3,
    days: 56,
    activity: 0.5,
    idleDays: 6,
    rom: { extension: [33, 27], flexion: [38, 30], supination: [45, 43], pronation: [48, 45], radial: [10, 9], ulnar: [16, 14] },
    tremor: [0.9, 1.15],
    grip: [6.0, 4.9],
    gripDropLate: true,
    plan: {
      condition: "Osteoarthritis, both hands",
      targets: { extension: 30, flexion: 35 },
      repGoal: 10,
      games: ["squeeze-pop", "tilt-maze"],
      note: "Warm your hands in warm water first.",
    },
  },
  {
    id: "demo-june",
    name: "June P.",
    color: "#8b5cf6",
    hand: "left",
    ageRange: "65–79",
    weeklyGoal: 5,
    days: 11,
    activity: 0.85,
    idleDays: 0,
    rom: { extension: [24, 29], flexion: [22, 27], supination: [50, 54], pronation: [52, 55], radial: [9, 11], ulnar: [12, 15] },
    tremor: [0.7, 0.66],
    grip: [3.4, 3.8],
    plan: {
      condition: "Carpal tunnel release, 3 wks post-op",
      targets: { extension: 35, flexion: 35 },
      repGoal: 10,
      games: ["garden", "tilt-maze", "squeeze-pop"],
      note: "",
    },
  },
];

function generate(r, seed, now) {
  const rand = seeded(seed);
  const noise = () => (rand() - 0.5) * 2;
  const lerp = ([a, b], p) => a + (b - a) * p;
  const sessions = [];
  let id = seed * 1000;
  for (let day = r.days; day >= r.idleDays; day--) {
    if (rand() > r.activity) continue;
    const p = 1 - day / r.days;
    const t = now - day * DAY_MS - Math.floor((0.3 + rand() * 0.4) * DAY_MS * 0.5);
    const groupId = `g-${r.id}-${day}`;
    const games = r.plan.games.slice(0, 2 + Math.floor(rand() * 2));
    games.forEach((game, i) => {
      const axes = GAME_AXES[game];
      const romPeaks = {};
      const romReps = {};
      for (const m of MOTIONS) {
        if (!axes.includes(m.axis)) continue;
        romPeaks[m.id] = Math.max(3, Math.round(lerp(r.rom[m.id], p) + noise() * 4));
        const target = r.plan.targets[m.id];
        if (target) {
          // The per-game goal is shared by the targeted motions this game trains
          const share = r.plan.repGoal / Object.keys(r.plan.targets).filter((id) => axes.includes(MOTIONS.find((x) => x.id === id).axis)).length;
          const ratio = romPeaks[m.id] / target;
          romReps[m.id] = Math.max(0, Math.round((ratio >= 1 ? 0.6 + rand() * 0.45 : Math.max(0, ratio - 0.6) * 1.6) * share));
        }
      }
      const grip = r.gripDropLate && day < 18 ? lerp(r.grip, p) * 0.85 : lerp(r.grip, p);
      const avgForcePsi = game === "tilt-maze" ? null : Number(Math.max(0.5, grip + noise() * 0.4).toFixed(2));
      const tremorDeg = Number(Math.max(0.1, lerp(r.tremor, r.gripDropLate && day < 18 ? 1 : p) + noise() * 0.12).toFixed(2));
      const hasTargets = Object.keys(romReps).length > 0;
      sessions.push({
        id: id++,
        profileId: r.id,
        hand: r.hand,
        game,
        groupId,
        timestamp: t + i * 150_000,
        durationS: 100 + Math.round(rand() * 60),
        peakForcePsi: avgForcePsi === null ? null : Number((avgForcePsi * 1.6).toFixed(2)),
        avgForcePsi,
        reps: avgForcePsi === null ? null : 8 + Math.round(rand() * 8),
        rotationRangeDeg: axes.length ? Math.max(...Object.values(romPeaks)) * 2 : null,
        tremorDeg,
        tremorHz: Number(((r.tremorHz ?? 5.6) + noise() * 0.4).toFixed(1)),
        ...(axes.length && { romPeaks }),
        ...(hasTargets && { romReps, romTargets: r.plan.targets, romRepGoal: r.plan.repGoal }),
      });
    });
  }
  return sessions;
}

let cache = null;

// { profiles, sessions } for the sample caseload (built once per visit)
export function getSampleCaseload() {
  if (cache) return cache;
  const now = Date.now();
  const profiles = RESIDENTS.map((r) => ({
    id: r.id,
    name: r.name,
    color: r.color,
    hand: r.hand,
    ageRange: r.ageRange,
    weeklyGoal: r.weeklyGoal,
    createdAt: now - r.days * DAY_MS,
    sample: true,
  }));
  RESIDENTS.forEach((r) => {
    const targets = Object.fromEntries(MOTIONS.map((m) => [m.id, r.plan.targets[m.id] ?? null]));
    registerDemoPlan(r.id, { ...r.plan, targets, updatedAt: now - 5 * DAY_MS });
  });
  const sessions = RESIDENTS.flatMap((r, i) => generate(r, 101 + i * 17, now));
  cache = { profiles, sessions };
  return cache;
}
