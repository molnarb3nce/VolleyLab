/**
 * VolleyLab demo seed.
 *
 *   cd backend && npm run db:seed        (or: npx prisma db seed)
 *
 * Creates a full demo season: 3 coaches, 12 teams with 13-14 players each,
 * ~45 finished matches with realistic rally-by-rally events, live matches,
 * upcoming fixtures (lineups ready, so they can be started live in the demo)
 * and ~20 tactics in 5-1 / 6-2 / 4-2.
 *
 * Re-runnable: it first removes the demo accounts (and every match that uses
 * their teams), then recreates them. Other users' data is left alone.
 * Content is deterministic (fixed random seed); dates are relative to "now",
 * so the season always ends this week and the live matches are from today.
 */
import {
  ActorSide,
  EventAction,
  EventResult,
  Formation,
  MatchStatus,
  PlayerRole,
  PrismaClient,
  Slot,
  TacticAction,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';
import { validateLineup } from '../src/formations/lineup';
import { validateBasePositions, validatePlay, validateSteps } from '../src/tactics/tactic-rules';

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'password123';
const COACH = 'coach@volleylab.local';
const RIVAL = 'rival@volleylab.local';
const ASSISTANT = 'assistant@volleylab.local';
const DEMO_EMAILS = [COACH, RIVAL, ASSISTANT];

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------

let rngState = 20261209;
function rand(): number {
  // mulberry32
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const chance = (p: number) => rand() < p;
const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)];
function weighted<T>(options: [T, number][]): T {
  const total = options.reduce((sum, [, w]) => sum + Math.max(w, 0), 0);
  let r = rand() * total;
  for (const [value, w] of options) {
    r -= Math.max(w, 0);
    if (r <= 0) return value;
  }
  return options[options.length - 1][0];
}
function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------------------
// Teams and players
// ---------------------------------------------------------------------------

type P = [name: string, jersey: number, role: PlayerRole];

/** Role counts: 5-1 teams have 2 setters + 2 opposites; 6-2 / 4-2 teams carry 3 setters. */
const ROSTER_5_1: PlayerRole[] = [
  'SETTER', 'SETTER', 'OPPOSITE', 'OPPOSITE',
  'OUTSIDE_HITTER', 'OUTSIDE_HITTER', 'OUTSIDE_HITTER', 'OUTSIDE_HITTER',
  'MIDDLE_BLOCKER', 'MIDDLE_BLOCKER', 'MIDDLE_BLOCKER', 'LIBERO', 'LIBERO',
];
const ROSTER_TWO_SETTERS: PlayerRole[] = [
  'SETTER', 'SETTER', 'SETTER', 'OPPOSITE',
  'OUTSIDE_HITTER', 'OUTSIDE_HITTER', 'OUTSIDE_HITTER', 'OUTSIDE_HITTER',
  'MIDDLE_BLOCKER', 'MIDDLE_BLOCKER', 'MIDDLE_BLOCKER', 'LIBERO', 'LIBERO',
];

const NAMES = {
  huWomen: {
    first: ['Anna', 'Dóra', 'Fanni', 'Hanna', 'Kitti', 'Lilla', 'Réka', 'Vivien', 'Boglárka', 'Zsófia', 'Noémi', 'Emese', 'Csenge', 'Laura', 'Panna', 'Bianka', 'Flóra', 'Kinga', 'Nikolett', 'Orsolya', 'Viktória', 'Eszter', 'Petra', 'Luca'],
    last: ['Kovács', 'Szabó', 'Németh', 'Farkas', 'Balogh', 'Papp', 'Takács', 'Juhász', 'Mészáros', 'Oláh', 'Rácz', 'Fekete', 'Szilágyi', 'Török', 'Fehér', 'Balázs', 'Gál', 'Kocsis', 'Pintér', 'Fodor', 'Szalai', 'Sipos', 'Magyar', 'Gulyás', 'Bíró', 'Király', 'Katona', 'Jakab', 'Vass', 'Hegedűs'],
  },
  huMen: {
    first: ['Ádám', 'Bence', 'Dávid', 'Gergő', 'Levente', 'Máté', 'Norbert', 'Péter', 'Zoltán', 'Kristóf', 'Botond', 'Marcell', 'Barnabás', 'Dominik', 'Olivér', 'Zalán', 'Benedek', 'Áron', 'Richárd', 'Krisztián', 'Tamás', 'Gábor', 'Márk', 'Bálint'],
    last: ['Horváth', 'Tóth', 'Nagy', 'Kiss', 'Molnár', 'Varga', 'Lakatos', 'Simon', 'Lukács', 'Illés', 'Sándor', 'Bogdán', 'László', 'Fazekas', 'Antal', 'Orbán', 'Vincze', 'Hajdú', 'Szűcs', 'Kelemen', 'Pásztor', 'Bakos', 'Kozma', 'Deák', 'Somogyi', 'Csonka', 'Major', 'Pap', 'Halász', 'Bozsó'],
  },
  at: {
    first: ['Lukas', 'Jonas', 'Elias', 'Paul', 'Jakob', 'Niklas', 'Moritz', 'Florian', 'Sebastian', 'Tobias', 'Fabian', 'Simon', 'Dominik', 'Matthias', 'Stefan', 'Raphael', 'Philipp', 'Julian'],
    last: ['Gruber', 'Huber', 'Bauer', 'Wagner', 'Müller', 'Pichler', 'Steiner', 'Moser', 'Mayer', 'Hofer', 'Leitner', 'Berger', 'Fuchs', 'Eder', 'Fischer', 'Schmid', 'Winkler', 'Weber', 'Schwarz', 'Maier'],
  },
  sk: {
    first: ['Lucia', 'Simona', 'Natália', 'Kristína', 'Veronika', 'Michaela', 'Zuzana', 'Barbora', 'Dominika', 'Katarína', 'Petra', 'Monika', 'Ivana', 'Adriana', 'Laura', 'Nikola', 'Tereza', 'Sára'],
    last: ['Horváthová', 'Kováčová', 'Varga', 'Tóthová', 'Nagyová', 'Baláž', 'Szabóová', 'Molnárová', 'Lukáčová', 'Kollár', 'Novák', 'Hudák', 'Krajčírová', 'Polák', 'Oravcová', 'Kráľová', 'Bartošová', 'Šimková', 'Mráz', 'Gajdošová'],
  },
  hr: {
    first: ['Luka', 'Ivan', 'Marko', 'Josip', 'Filip', 'Karlo', 'Matej', 'Ante', 'Domagoj', 'Tomislav', 'Petar', 'Nikola', 'Leon', 'Fran', 'Toni', 'Mateo', 'Dino', 'Roko'],
    last: ['Horvat', 'Kovačević', 'Babić', 'Marić', 'Jurić', 'Novak', 'Kovačić', 'Knežević', 'Vuković', 'Marković', 'Petrović', 'Matić', 'Tomić', 'Pavlović', 'Božić', 'Grgić', 'Perić', 'Radić', 'Šarić', 'Lovrić'],
  },
  si: {
    first: ['Nina', 'Eva', 'Maja', 'Lara', 'Ana', 'Tjaša', 'Urška', 'Katja', 'Špela', 'Nika', 'Zala', 'Tina', 'Neža', 'Manca', 'Lea', 'Ajda', 'Pia', 'Klara'],
    last: ['Novak', 'Horvat', 'Krajnc', 'Kovačič', 'Zupančič', 'Potočnik', 'Kos', 'Vidmar', 'Golob', 'Turk', 'Mlakar', 'Kralj', 'Božič', 'Zorko', 'Bizjak', 'Hribar', 'Kavčič', 'Rozman', 'Oblak', 'Petek'],
  },
};
type NamePool = keyof typeof NAMES;

interface TeamDef {
  name: string;
  owner: string;
  formation: Formation;
  /** 0..1, used to bias rally outcomes so the table looks believable. */
  strength: number;
  pool: NamePool;
  /** Hand-picked players kept from the original seed; the rest of the roster is generated. */
  fixed?: P[];
}

const TEAMS: TeamDef[] = [
  {
    name: 'Budapest Eagles', owner: COACH, formation: 'FIVE_ONE', strength: 0.62, pool: 'huWomen',
    fixed: [
      ['Eszter Horváth', 3, 'SETTER'], ['Bálint Tóth', 7, 'OPPOSITE'], ['Luca Nagy', 11, 'OUTSIDE_HITTER'],
      ['Márk Szabó', 9, 'OUTSIDE_HITTER'], ['Petra Varga', 15, 'MIDDLE_BLOCKER'], ['Gábor Kiss', 18, 'MIDDLE_BLOCKER'],
      ['Júlia Molnár', 1, 'LIBERO'],
    ],
  },
  {
    name: 'Danube Spikers', owner: COACH, formation: 'FIVE_ONE', strength: 0.55, pool: 'huMen',
    fixed: [
      ['Kata Balogh', 5, 'SETTER'], ['Dániel Farkas', 12, 'OPPOSITE'], ['Réka Papp', 8, 'OUTSIDE_HITTER'],
      ['Tamás Illés', 14, 'OUTSIDE_HITTER'], ['Nóra Lukács', 16, 'MIDDLE_BLOCKER'], ['Ádám Takács', 19, 'MIDDLE_BLOCKER'],
      ['Zsófia Simon', 2, 'LIBERO'],
    ],
  },
  { name: 'Debrecen Thunder', owner: COACH, formation: 'SIX_TWO', strength: 0.52, pool: 'huMen' },
  { name: 'Szeged Sunrise', owner: COACH, formation: 'FIVE_ONE', strength: 0.48, pool: 'huWomen' },
  { name: 'Győr Ironblock', owner: COACH, formation: 'FIVE_ONE', strength: 0.58, pool: 'huMen' },
  { name: 'Pécs Panthers', owner: COACH, formation: 'FOUR_TWO', strength: 0.4, pool: 'huWomen' },
  { name: 'Miskolc Miners', owner: ASSISTANT, formation: 'FIVE_ONE', strength: 0.45, pool: 'huMen' },
  { name: 'Veszprém Volley Academy', owner: ASSISTANT, formation: 'SIX_TWO', strength: 0.43, pool: 'huWomen' },
  {
    name: 'Vienna Blockers', owner: RIVAL, formation: 'FIVE_ONE', strength: 0.6, pool: 'at',
    fixed: [
      ['Lea Brunner', 4, 'SETTER'], ['Max Gruber', 10, 'OPPOSITE'], ['Sara Huber', 6, 'OUTSIDE_HITTER'],
      ['Felix Mayer', 13, 'OUTSIDE_HITTER'], ['Anna Berger', 17, 'MIDDLE_BLOCKER'], ['Tim Wagner', 20, 'MIDDLE_BLOCKER'],
      ['Lena Fischer', 1, 'LIBERO'],
    ],
  },
  { name: 'Bratislava Falcons', owner: RIVAL, formation: 'FIVE_ONE', strength: 0.5, pool: 'sk' },
  { name: 'Zagreb Waves', owner: RIVAL, formation: 'FIVE_ONE', strength: 0.54, pool: 'hr' },
  { name: 'Ljubljana Lynx', owner: RIVAL, formation: 'FOUR_TWO', strength: 0.46, pool: 'si' },
];

interface SeedPlayer {
  id: number;
  name: string;
  role: PlayerRole;
  /** Index among players of the same role (0 = first choice). */
  depth: number;
  /** Injured players are only picked before this date and soft-deleted at the end. */
  availableUntil?: Date;
}

interface SeedTeam {
  def: TeamDef;
  id: number;
  players: SeedPlayer[];
}

function generatePlayers(def: TeamDef): P[] {
  const roles = def.formation === 'FIVE_ONE' ? ROSTER_5_1 : ROSTER_TWO_SETTERS;
  const players: P[] = [...(def.fixed ?? [])];
  const usedNumbers = new Set(players.map(([, n]) => n));
  const usedNames = new Set(players.map(([n]) => n));
  const missing = [...roles];
  for (const [, , role] of players) missing.splice(missing.indexOf(role), 1);

  const pool = NAMES[def.pool];
  const numbers = shuffle([...Array(25)].map((_, i) => i + 1)).filter((n) => !usedNumbers.has(n));
  for (const role of missing) {
    let name: string;
    do name = `${pick(pool.first)} ${pick(pool.last)}`;
    while (usedNames.has(name));
    usedNames.add(name);
    players.push([name, numbers.shift()!, role]);
  }
  return players;
}

async function createTeam(def: TeamDef, ownerId: number, createdAt: Date): Promise<SeedTeam> {
  const team = await prisma.team.create({ data: { ownerId, name: def.name, createdAt } });
  const depthCounter: Partial<Record<PlayerRole, number>> = {};
  const players: SeedPlayer[] = [];
  for (const [name, jerseyNumber, role] of generatePlayers(def)) {
    const p = await prisma.player.create({ data: { teamId: team.id, name, jerseyNumber, role } });
    const depth = depthCounter[role] ?? 0;
    depthCounter[role] = depth + 1;
    players.push({ id: p.id, name, role, depth });
  }
  return { def, id: team.id, players };
}

// ---------------------------------------------------------------------------
// Lineups
// ---------------------------------------------------------------------------

type Lineup = Partial<Record<Slot, SeedPlayer>>;

function available(team: SeedTeam, role: PlayerRole, date: Date): SeedPlayer[] {
  return team.players
    .filter((p) => p.role === role && (!p.availableUntil || date < p.availableUntil))
    .sort((a, b) => a.depth - b.depth);
}

/** Starters most of the time, with realistic bench rotation. */
function chooseLineup(team: SeedTeam, date: Date): Lineup {
  const setters = available(team, 'SETTER', date);
  const opps = available(team, 'OPPOSITE', date);
  const ohs = available(team, 'OUTSIDE_HITTER', date);
  const mbs = available(team, 'MIDDLE_BLOCKER', date);
  const libs = available(team, 'LIBERO', date);
  const swap = <T>(list: T[], i: number, j: number, p: number) => {
    if (list[j] && chance(p)) [list[i], list[j]] = [list[j], list[i]];
  };
  swap(ohs, 1, 2, 0.25);
  swap(ohs, 0, 3, 0.05);
  swap(mbs, 1, 2, 0.25);
  swap(libs, 0, 1, 0.12);

  const lineup: Lineup = {
    OUTSIDE_1: ohs[0],
    OUTSIDE_2: ohs[1],
    MIDDLE_1: mbs[0],
    MIDDLE_2: mbs[1],
    LIBERO: libs[0],
  };
  if (team.def.formation === 'FIVE_ONE') {
    swap(setters, 0, 1, 0.1);
    swap(opps, 0, 1, 0.15);
    lineup.SETTER_1 = setters[0];
    lineup.OPPOSITE = opps[0];
  } else {
    swap(setters, 1, 2, 0.2);
    lineup.SETTER_1 = setters[0];
    lineup.SETTER_2 = setters[1];
  }
  return lineup;
}

async function saveLineup(matchTeamId: number, team: SeedTeam, lineup: Lineup) {
  const entries = (Object.entries(lineup) as [Slot, SeedPlayer][]).map(([slot, p]) => ({ slot, playerId: p.id }));
  const problems = validateLineup(team.def.formation, entries, team.players);
  if (problems.length) throw new Error(`Invalid seed lineup for ${team.def.name}: ${problems.join('; ')}`);
  await prisma.matchLineupSlot.createMany({ data: entries.map((e) => ({ matchTeamId, ...e })) });
}

// ---------------------------------------------------------------------------
// Rally simulation -> match events
// ---------------------------------------------------------------------------

interface Side {
  team: SeedTeam;
  lineup: Lineup;
  /** Serving order of the six court players (the libero never serves). */
  rotation: SeedPlayer[];
  rotIdx: number;
}

type Ev = { playerId: number; action: EventAction; result: EventResult };

function makeSide(team: SeedTeam, lineup: Lineup): Side {
  const order: Slot[] =
    team.def.formation === 'FIVE_ONE'
      ? ['SETTER_1', 'OUTSIDE_1', 'MIDDLE_1', 'OPPOSITE', 'OUTSIDE_2', 'MIDDLE_2']
      : ['SETTER_1', 'OUTSIDE_1', 'MIDDLE_1', 'SETTER_2', 'OUTSIDE_2', 'MIDDLE_2'];
  return { team, lineup, rotation: order.map((s) => lineup[s]!), rotIdx: 0 };
}

const L = (side: Side, slot: Slot) => side.lineup[slot]!;
const twoSetters = (side: Side) => side.team.def.formation !== 'FIVE_ONE';

/** The setter running the offence (6-2 / 4-2: the two setters alternate by rotation). */
function setterOf(side: Side): SeedPlayer {
  if (!twoSetters(side)) return L(side, 'SETTER_1');
  return side.rotIdx % 6 < 3 ? L(side, 'SETTER_1') : L(side, 'SETTER_2');
}
/** The right-side hitter: the opposite, or the front-row setter in a two-setter system. */
function rightSide(side: Side): SeedPlayer {
  if (!twoSetters(side)) return L(side, 'OPPOSITE');
  return setterOf(side) === L(side, 'SETTER_1') ? L(side, 'SETTER_2') : L(side, 'SETTER_1');
}

function receiver(side: Side): SeedPlayer {
  return weighted<SeedPlayer>([
    [L(side, 'LIBERO'), 0.46],
    [L(side, 'OUTSIDE_1'), 0.26],
    [L(side, 'OUTSIDE_2'), 0.24],
    [rightSide(side), 0.04],
  ]);
}
function digger(side: Side): SeedPlayer {
  return weighted<SeedPlayer>([
    [L(side, 'LIBERO'), 0.38],
    [L(side, 'OUTSIDE_1'), 0.18],
    [L(side, 'OUTSIDE_2'), 0.18],
    [rightSide(side), 0.1],
    [setterOf(side), 0.08],
    [pick([L(side, 'MIDDLE_1'), L(side, 'MIDDLE_2')]), 0.08],
  ]);
}
function blocker(side: Side): SeedPlayer {
  return weighted<SeedPlayer>([
    [L(side, 'MIDDLE_1'), 0.3],
    [L(side, 'MIDDLE_2'), 0.3],
    [rightSide(side), 0.2],
    [pick([L(side, 'OUTSIDE_1'), L(side, 'OUTSIDE_2')]), 0.2],
  ]);
}
function attacker(side: Side, goodSet: boolean): SeedPlayer {
  return weighted<SeedPlayer>([
    [L(side, 'OUTSIDE_1'), goodSet ? 0.27 : 0.38],
    [L(side, 'OUTSIDE_2'), goodSet ? 0.24 : 0.3],
    [rightSide(side), goodSet ? 0.24 : 0.3],
    [L(side, 'MIDDLE_1'), goodSet ? 0.12 : 0.01],
    [L(side, 'MIDDLE_2'), goodSet ? 0.11 : 0.01],
    [setterOf(side), 0.02], // setter dump
  ]);
}

/** Plays one rally and returns its events and the winning side. */
function playRally(serving: Side, receiving: Side): { events: Ev[]; winner: Side } {
  const events: Ev[] = [];
  const push = (p: SeedPlayer, action: EventAction, result: EventResult) =>
    events.push({ playerId: p.id, action, result });
  const edge = serving.team.def.strength - receiving.team.def.strength;

  const server = serving.rotation[serving.rotIdx % 6];
  const serve = weighted<EventResult>([
    ['ACE', 0.06 + edge * 0.08],
    ['ERROR', 0.1],
    ['IN_PLAY', 0.84],
  ]);
  push(server, 'SERVE', serve);
  if (serve === 'ERROR') return { events, winner: receiving };
  if (serve === 'ACE') {
    if (chance(0.7)) push(receiver(receiving), 'RECEPTION', 'ERROR');
    return { events, winner: serving };
  }

  let quality = weighted<EventResult>([
    ['PERFECT', 0.3 - edge * 0.2],
    ['GOOD', 0.42],
    ['POOR', 0.24 + edge * 0.2],
  ]);
  push(receiver(receiving), 'RECEPTION', quality);

  let attacking = receiving;
  let defending = serving;
  for (let possession = 0; possession < 8; possession++) {
    const strengthDiff = attacking.team.def.strength - defending.team.def.strength;
    const setResult = weighted<EventResult>([
      ['GOOD', quality === 'POOR' ? 0.55 : 0.84],
      ['POOR', quality === 'POOR' ? 0.41 : 0.14],
      ['ERROR', quality === 'POOR' ? 0.04 : 0.02],
    ]);
    push(setterOf(attacking), 'SET', setResult);
    if (setResult === 'ERROR') return { events, winner: defending };

    const hitter = attacker(attacking, setResult === 'GOOD');
    const isMiddle = hitter.role === 'MIDDLE_BLOCKER';
    const kill = 0.4 + strengthDiff * 0.6 + (setResult === 'GOOD' ? 0.06 : -0.12) + (isMiddle ? 0.08 : 0) + (possession >= 6 ? 0.5 : 0);
    const result = weighted<EventResult>([
      ['KILL', kill],
      ['ERROR', 0.1],
      ['BLOCKED', 0.08 - strengthDiff * 0.1],
      ['IN_PLAY', 0.42],
    ]);
    push(hitter, 'ATTACK', result);
    if (result === 'KILL') return { events, winner: attacking };
    if (result === 'ERROR') return { events, winner: defending };
    if (result === 'BLOCKED') {
      push(blocker(defending), 'BLOCK', 'POINT');
      return { events, winner: defending };
    }

    // Ball in play: maybe a block touch (or a net fault), then a dig.
    if (chance(0.03)) {
      push(blocker(defending), 'BLOCK', 'ERROR');
      return { events, winner: attacking };
    }
    if (chance(0.32)) push(blocker(defending), 'BLOCK', 'TOUCH');
    const dig = weighted<EventResult>([
      ['GOOD', 0.5 - strengthDiff * 0.3],
      ['POOR', 0.36],
      ['ERROR', 0.14 + strengthDiff * 0.3],
    ]);
    push(digger(defending), 'DIG', dig);
    if (dig === 'ERROR') return { events, winner: attacking };

    quality = dig;
    [attacking, defending] = [defending, attacking];
  }
  return { events, winner: attacking };
}

interface PlayedSet {
  homeScore: number;
  awayScore: number;
  finished: boolean;
  rallies: Ev[][];
}

/** Plays a set to 25 (15 in the 5th), win by two; `stopAt` leaves it in progress. */
function playSet(home: Side, away: Side, setNumber: number, stopAt?: number): PlayedSet {
  const target = setNumber === 5 ? 15 : 25;
  let serving = setNumber % 2 === 1 ? home : away;
  let h = 0;
  let a = 0;
  const rallies: Ev[][] = [];
  for (;;) {
    if (stopAt !== undefined && Math.max(h, a) >= stopAt) {
      return { homeScore: h, awayScore: a, finished: false, rallies };
    }
    if ((h >= target || a >= target) && Math.abs(h - a) >= 2) {
      return { homeScore: h, awayScore: a, finished: true, rallies };
    }
    const receiving = serving === home ? away : home;
    const { events, winner } = playRally(serving, receiving);
    rallies.push(events);
    if (winner === home) h++;
    else a++;
    if (winner !== serving) {
      winner.rotIdx++; // side-out: the receiving team rotates and serves
      serving = winner;
    }
  }
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
/** A date `days` from today at the given local hour, rounded to the quarter hour. */
function dayAt(days: number, hour: number, minute = 0): Date {
  const d = new Date(NOW.getTime() + days * DAY);
  d.setHours(hour, minute, 0, 0);
  return d;
}

interface Fixture {
  owner: string;
  home: SeedTeam;
  away: SeedTeam;
  playedAt: Date;
  status: MatchStatus;
  /** For IN_PROGRESS: completed sets before the live one, and the score to stop at. */
  liveAfterSets?: number;
  liveStopAt?: number;
  /** PLANNED fixtures can come with lineups so they are ready to start in the demo. */
  withLineups?: boolean;
}

let eventCount = 0;

async function createMatch(f: Fixture, userIds: Record<string, number>) {
  const match = await prisma.match.create({
    data: {
      ownerId: userIds[f.owner],
      playedAt: f.playedAt,
      status: f.status,
      teams: {
        create: [
          { teamId: f.home.id, side: 'HOME', formation: f.home.def.formation },
          { teamId: f.away.id, side: 'AWAY', formation: f.away.def.formation },
        ],
      },
    },
    include: { teams: true },
  });
  if (f.status === 'PLANNED' && !f.withLineups) return { match, sets: [] as PlayedSet[] };

  const homeLineup = chooseLineup(f.home, f.playedAt);
  const awayLineup = chooseLineup(f.away, f.playedAt);
  await saveLineup(match.teams.find((t) => t.side === 'HOME')!.id, f.home, homeLineup);
  await saveLineup(match.teams.find((t) => t.side === 'AWAY')!.id, f.away, awayLineup);
  if (f.status === 'PLANNED') return { match, sets: [] as PlayedSet[] };

  const home = makeSide(f.home, homeLineup);
  const away = makeSide(f.away, awayLineup);
  const sets: PlayedSet[] = [];
  let homeWins = 0;
  let awayWins = 0;
  for (let n = 1; homeWins < 3 && awayWins < 3; n++) {
    const live = f.status === 'IN_PROGRESS' && n === (f.liveAfterSets ?? 0) + 1;
    const set = playSet(home, away, n, live ? f.liveStopAt : undefined);
    sets.push(set);
    if (!set.finished) break;
    if (set.homeScore > set.awayScore) homeWins++;
    else awayWins++;
  }

  // Timestamps: ~25 s per rally, 2-4 s between touches, 3 min between sets.
  let clock = f.playedAt.getTime() + 5 * 60 * 1000;
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    const row = await prisma.matchSet.create({
      data: {
        matchId: match.id,
        setNumber: i + 1,
        homeScore: s.homeScore,
        awayScore: s.awayScore,
        status: s.finished ? 'FINISHED' : 'IN_PROGRESS',
      },
    });
    const data: { matchId: number; setId: number; playerId: number; action: EventAction; result: EventResult; createdAt: Date }[] = [];
    for (const rally of s.rallies) {
      for (const ev of rally) {
        clock += 2000 + Math.floor(rand() * 2000);
        data.push({ matchId: match.id, setId: row.id, ...ev, createdAt: new Date(clock) });
      }
      clock += 15_000 + Math.floor(rand() * 15_000);
    }
    clock += 3 * 60 * 1000;
    for (let k = 0; k < data.length; k += 2000) {
      await prisma.matchEvent.createMany({ data: data.slice(k, k + 2000) });
    }
    eventCount += data.length;
  }
  return { match, sets };
}

function roundRobin(teams: SeedTeam[]): [SeedTeam, SeedTeam][] {
  const games: [SeedTeam, SeedTeam][] = [];
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      games.push(chance(0.5) ? [teams[i], teams[j]] : [teams[j], teams[i]]);
    }
  }
  return shuffle(games);
}

// ---------------------------------------------------------------------------
// Tactics
// ---------------------------------------------------------------------------

type SeedStep = {
  actorSide: ActorSide;
  slot?: Slot | null;
  targetSlot?: Slot | null;
  action: TacticAction;
  x: number;
  y: number;
  duration: number;
  delay?: number;
  parallelWithPrevious?: boolean;
};

interface SeedTactic {
  owner: string;
  name: string;
  description: string;
  formation: Formation;
  opponentFormation: Formation;
  rotation?: number;
  opponentRotation?: number;
  liberoReplaces?: Slot | null;
  basePositions?: Record<string, { x: number; y: number }>;
  steps: SeedStep[];
}

const own = (slot: Slot, action: TacticAction, x: number, y: number, duration: number, extra: Partial<SeedStep> = {}): SeedStep =>
  ({ actorSide: 'OWN', slot, action, x, y, duration, ...extra });
const opp = (slot: Slot, action: TacticAction, x: number, y: number, duration: number, extra: Partial<SeedStep> = {}): SeedStep =>
  ({ actorSide: 'OPPONENT', slot, action, x, y, duration, ...extra });
const ball = (x: number, y: number, duration: number): SeedStep => ({ actorSide: 'BALL', action: 'MOVE', x, y, duration });

const TACTICS: SeedTactic[] = [
  // --- original seed tactics (README refers to the first one) ---
  {
    owner: COACH, name: 'Quick middle after pipe receive',
    description: 'Libero passes left; setter pushes a quick to MB1; opponent middle blocks.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, opponentRotation: 1, liberoReplaces: 'MIDDLE_1',
    basePositions: { 'OWN:LIBERO': { x: 3, y: 16.5 }, BALL: { x: 4.5, y: 7 } },
    steps: [
      own('LIBERO', 'RECEIVE', 2, 14, 700),
      own('SETTER_1', 'SET', 4.5, 10, 600, { targetSlot: 'MIDDLE_1', delay: 100 }),
      own('MIDDLE_1', 'ATTACK', 5, 9, 500),
      opp('MIDDLE_2', 'BLOCK', 5, 8, 450),
    ],
  },
  {
    owner: COACH, name: 'K1 high ball outside',
    description: 'Classic in-system pass; setter releases a high ball to OH1; block on the pin.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_2',
    steps: [
      own('LIBERO', 'RECEIVE', 3, 15.5, 720),
      own('SETTER_1', 'SET', 4.4, 10.2, 620, { targetSlot: 'OUTSIDE_1', delay: 80 }),
      own('OUTSIDE_1', 'ATTACK', 1.2, 8.5, 520),
      opp('OUTSIDE_2', 'BLOCK', 1.5, 9.5, 480),
    ],
  },
  {
    owner: COACH, name: 'Back-row attack option',
    description: 'High ball to opposite after in-system receive.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 2, liberoReplaces: 'OUTSIDE_2',
    steps: [
      own('OUTSIDE_1', 'RECEIVE', 1.5, 15, 750),
      own('SETTER_1', 'SET', 4.2, 10.5, 650, { targetSlot: 'OPPOSITE', delay: 50 }),
      own('OPPOSITE', 'ATTACK', 4.8, 9.2, 550),
    ],
  },
  {
    owner: COACH, name: 'Setter hides, then releases',
    description: 'Setter moves into position after pass, then sets opposite for a pipe attack.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 3, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 6.5, 14.8, 700),
      own('SETTER_1', 'MOVE', 4.6, 10.8, 500, { delay: 120 }),
      own('SETTER_1', 'SET', 4.5, 10.5, 550, { targetSlot: 'OPPOSITE' }),
      own('OPPOSITE', 'ATTACK', 5.2, 14.2, 580),
      opp('MIDDLE_1', 'BLOCK', 5, 10.5, 450),
    ],
  },
  {
    owner: COACH, name: '6-2 push to pin',
    description: '6-2 formation: back-row setter delivers a high ball to OH2.',
    formation: 'SIX_TWO', opponentFormation: 'FIVE_ONE', rotation: 4, opponentRotation: 2, liberoReplaces: 'MIDDLE_2',
    steps: [
      own('LIBERO', 'RECEIVE', 7, 15, 710),
      own('SETTER_2', 'SET', 5.5, 10, 600, { targetSlot: 'OUTSIDE_2', delay: 90 }),
      own('OUTSIDE_2', 'ATTACK', 7.8, 8.8, 530),
      opp('OUTSIDE_1', 'BLOCK', 7.2, 9.2, 460),
    ],
  },
  {
    owner: COACH, name: '4-2 quick middle',
    description: '4-2 system: front-row setter runs a one-ball to MB1.',
    formation: 'FOUR_TWO', opponentFormation: 'FOUR_TWO', rotation: 1, opponentRotation: 1, liberoReplaces: 'OUTSIDE_2',
    steps: [
      own('OUTSIDE_1', 'RECEIVE', 2, 15.2, 740),
      own('SETTER_1', 'SET', 4.3, 9.8, 580, { targetSlot: 'MIDDLE_1', delay: 70 }),
      own('MIDDLE_1', 'ATTACK', 4.6, 8.6, 500),
      opp('MIDDLE_2', 'BLOCK', 4.5, 9.8, 440),
    ],
  },
  {
    owner: COACH, name: 'Slide + block read',
    description: 'Outside pipe receive; setter moves; MB1 attacks short as middles commit.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 5, opponentRotation: 4, liberoReplaces: 'MIDDLE_2',
    basePositions: {
      BALL: { x: 4.5, y: 17 },
      'OPPONENT:MIDDLE_1': { x: 3.5, y: 9.5 },
      'OPPONENT:MIDDLE_2': { x: 5.5, y: 9.5 },
    },
    steps: [
      own('LIBERO', 'RECEIVE', 5.5, 15, 680),
      own('SETTER_1', 'MOVE', 3.8, 10.2, 480, { delay: 100 }),
      own('SETTER_1', 'SET', 3.9, 10, 520, { targetSlot: 'MIDDLE_1' }),
      own('MIDDLE_1', 'ATTACK', 3.5, 8.8, 510),
      opp('MIDDLE_1', 'BLOCK', 3.6, 9.2, 420),
    ],
  },
  // --- new demo tactics ---
  {
    owner: COACH, name: 'Serve receive: float serve to zone 5',
    description: 'Opponent float serve into zone 5; libero passes, setter runs a 4-ball to OH1, double block arrives late.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    basePositions: { BALL: { x: 7.5, y: 0.5 } },
    steps: [
      ball(1.8, 15.8, 1100),
      own('LIBERO', 'RECEIVE', 1.8, 15.8, 650),
      own('SETTER_1', 'SET', 5.8, 9.8, 600, { targetSlot: 'OUTSIDE_1', delay: 80 }),
      own('OUTSIDE_1', 'MOVE', 0.8, 11, 450, { parallelWithPrevious: true }),
      own('OUTSIDE_1', 'ATTACK', 1, 9.3, 480),
      opp('MIDDLE_2', 'BLOCK', 7.8, 8.6, 420),
    ],
  },
  {
    owner: COACH, name: 'Pipe from zone 6',
    description: 'Perfect pass lets the setter deliver a back-row pipe to OH2 between the middle and the right-side block.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 4.5, 15.5, 700),
      own('SETTER_1', 'SET', 5.2, 10, 620, { targetSlot: 'OUTSIDE_2', delay: 60 }),
      own('OUTSIDE_2', 'MOVE', 4.6, 13, 420, { parallelWithPrevious: true }),
      own('OUTSIDE_2', 'ATTACK', 4.5, 12.2, 520),
      opp('MIDDLE_2', 'BLOCK', 4.5, 8.4, 450),
    ],
  },
  {
    owner: COACH, name: 'Decoy middle, shoot to opposite',
    description: 'MB2 jumps a quick as a decoy while the setter back-sets a fast shoot to the opposite.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 3.5, 15, 700),
      own('MIDDLE_2', 'MOVE', 4.8, 9.6, 450, { parallelWithPrevious: true, delay: 200 }),
      own('SETTER_1', 'SET', 5.6, 9.8, 520, { targetSlot: 'OPPOSITE' }),
      own('OPPOSITE', 'ATTACK', 8, 9.4, 450),
      opp('OUTSIDE_1', 'BLOCK', 7.4, 8.6, 380),
    ],
  },
  {
    owner: COACH, name: 'Block, dig and counter',
    description: 'Opponent outside attacks; MB1 gets a block touch, libero digs, setter counters to OH1.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 4, liberoReplaces: 'MIDDLE_2',
    basePositions: { BALL: { x: 7.5, y: 7.5 } },
    steps: [
      opp('OUTSIDE_1', 'ATTACK', 7.8, 8.5, 480),
      own('MIDDLE_1', 'BLOCK', 7.3, 9.4, 400),
      own('LIBERO', 'RECEIVE', 5, 15.2, 650),
      own('SETTER_1', 'SET', 5.5, 10.2, 620, { targetSlot: 'OUTSIDE_1', delay: 80 }),
      own('OUTSIDE_1', 'ATTACK', 1.4, 9.3, 520),
      opp('MIDDLE_1', 'BLOCK', 1.6, 8.6, 430),
    ],
  },
  {
    owner: COACH, name: 'Setter dump on overpass',
    description: 'A tight pass gives the front-row setter a second-ball dump over the block.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 4, liberoReplaces: 'MIDDLE_2',
    steps: [
      own('LIBERO', 'RECEIVE', 5.5, 13.5, 700),
      own('SETTER_1', 'ATTACK', 5, 9.3, 420, { delay: 60 }),
      opp('OPPOSITE', 'BLOCK', 4.6, 8.7, 380),
    ],
  },
  {
    owner: COACH, name: '6-2 slide behind the setter',
    description: '6-2: MB2 runs a slide behind the front-row setter; the back-row setter sets.',
    formation: 'SIX_TWO', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 4, 15.5, 700),
      own('MIDDLE_2', 'MOVE', 7.2, 10.5, 520, { parallelWithPrevious: true }),
      own('SETTER_1', 'SET', 5.4, 10, 560, { targetSlot: 'MIDDLE_2' }),
      own('MIDDLE_2', 'ATTACK', 8, 9.3, 420),
      opp('OUTSIDE_1', 'BLOCK', 7.6, 8.6, 380),
    ],
  },
  {
    owner: COACH, name: '4-2 free ball high outside',
    description: '4-2: free ball to OH1, front-row setter sets a safe high ball to OH2 on the left.',
    formation: 'FOUR_TWO', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    basePositions: { BALL: { x: 3, y: 4 } },
    steps: [
      ball(3.5, 14.5, 900),
      own('OUTSIDE_1', 'RECEIVE', 3.5, 14.5, 650),
      own('SETTER_2', 'SET', 5.8, 9.8, 650, { targetSlot: 'OUTSIDE_2', delay: 80 }),
      own('OUTSIDE_2', 'ATTACK', 1.2, 9.2, 560),
      opp('OPPOSITE', 'BLOCK', 1.5, 8.6, 450),
    ],
  },
  {
    owner: ASSISTANT, name: 'Academy basics: pass-set-hit',
    description: 'Teaching drill for juniors: reception, high set to the outside, single block.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 4.5, 15, 800),
      own('SETTER_1', 'SET', 5.8, 10, 750, { targetSlot: 'OUTSIDE_2', delay: 100 }),
      own('OUTSIDE_2', 'ATTACK', 1.5, 9.5, 600),
      opp('OPPOSITE', 'BLOCK', 1.5, 8.5, 500),
    ],
  },
  {
    owner: ASSISTANT, name: 'Academy 6-2 right-side set',
    description: 'Two-setter system: back-row setter sets the front-row setter on the right side.',
    formation: 'SIX_TWO', opponentFormation: 'SIX_TWO', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 3, 15, 720),
      own('SETTER_1', 'SET', 5.5, 10, 620, { targetSlot: 'SETTER_2', delay: 80 }),
      own('SETTER_2', 'ATTACK', 8, 9.4, 520),
      opp('OUTSIDE_1', 'BLOCK', 7.6, 8.6, 440),
    ],
  },
  {
    owner: RIVAL, name: 'Vienna counter: high ball OH',
    description: 'Simple receive–set–attack template for the Vienna roster.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 4, 15, 700),
      own('SETTER_1', 'SET', 4.5, 10, 600, { targetSlot: 'OUTSIDE_1' }),
      own('OUTSIDE_1', 'ATTACK', 2, 9, 520),
    ],
  },
  {
    owner: RIVAL, name: 'Vienna quick-31 combination',
    description: 'MB1 hits a 31 in front of the setter while OH2 runs behind as an option.',
    formation: 'FIVE_ONE', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 5, 15.2, 680),
      own('OUTSIDE_2', 'MOVE', 6.5, 10.8, 500, { parallelWithPrevious: true }),
      own('SETTER_1', 'SET', 5.5, 10, 520, { targetSlot: 'MIDDLE_1', delay: 60 }),
      own('MIDDLE_1', 'ATTACK', 3.6, 9.3, 420),
      opp('MIDDLE_1', 'BLOCK', 3.6, 8.6, 380),
    ],
  },
  {
    owner: RIVAL, name: 'Ljubljana 4-2 outside tip',
    description: '4-2 system: OH1 tips over the block from a high set.',
    formation: 'FOUR_TWO', opponentFormation: 'FIVE_ONE', rotation: 1, liberoReplaces: 'MIDDLE_1',
    steps: [
      own('LIBERO', 'RECEIVE', 4, 15.5, 720),
      own('SETTER_2', 'SET', 5.8, 9.8, 640, { targetSlot: 'OUTSIDE_1', delay: 80 }),
      own('OUTSIDE_1', 'ATTACK', 1.4, 9.3, 520),
    ],
  },
];

async function createTactic(t: SeedTactic, ownerId: number, createdAt: Date) {
  const problems = [
    ...validateBasePositions(t.basePositions ?? {}),
    ...validateSteps(t.formation, t.opponentFormation, t.steps),
    ...validatePlay(t.steps),
  ];
  if (problems.length) throw new Error(`Invalid seed tactic "${t.name}": ${problems.join('; ')}`);
  await prisma.tactic.create({
    data: {
      ownerId,
      name: t.name,
      description: t.description,
      formation: t.formation,
      opponentFormation: t.opponentFormation,
      rotation: t.rotation ?? 1,
      opponentRotation: t.opponentRotation ?? 1,
      liberoReplaces: t.liberoReplaces ?? null,
      basePositions: t.basePositions ?? {},
      createdAt,
      steps: {
        create: t.steps.map((s, i) => ({
          stepNumber: i + 1,
          actorSide: s.actorSide,
          slot: s.slot ?? null,
          targetSlot: s.targetSlot ?? null,
          action: s.action,
          x: s.x,
          y: s.y,
          duration: s.duration,
          delay: s.delay ?? 0,
          parallelWithPrevious: s.parallelWithPrevious ?? false,
        })),
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/** Removes the demo accounts and every match that involves their teams. */
async function removeDemoData() {
  const users = await prisma.user.findMany({ where: { email: { in: DEMO_EMAILS } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  if (!ids.length) return;
  const teamIds = (await prisma.team.findMany({ where: { ownerId: { in: ids } }, select: { id: true } })).map((t) => t.id);
  await prisma.match.deleteMany({
    where: { OR: [{ ownerId: { in: ids } }, { teams: { some: { teamId: { in: teamIds } } } }] },
  });
  await prisma.user.deleteMany({ where: { id: { in: ids } } }); // cascades to teams, players, tactics
  console.log('Removed previous demo data.');
}

async function main() {
  await removeDemoData();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const userIds: Record<string, number> = {};
  for (const email of DEMO_EMAILS) {
    const user = await prisma.user.create({ data: { email, passwordHash, createdAt: dayAt(-120, 9) } });
    userIds[email] = user.id;
  }

  const teams: SeedTeam[] = [];
  for (const def of TEAMS) teams.push(await createTeam(def, userIds[def.owner], dayAt(-110, 10)));
  const byName = (name: string) => teams.find((t) => t.def.name === name)!;

  // An injured Eagles outside hitter: played early in the season, then removed
  // from the roster (soft delete, because she has events).
  const injured = byName('Budapest Eagles').players.find((p) => p.role === 'OUTSIDE_HITTER' && p.depth === 2)!;
  injured.availableUntil = dayAt(-45, 0);

  // --- Season fixtures ---
  const coachTeams = teams.filter((t) => t.def.owner === COACH);
  const rivalTeams = teams.filter((t) => t.def.owner === RIVAL);
  const assistantTeams = teams.filter((t) => t.def.owner === ASSISTANT);

  const finished: Fixture[] = [];
  const schedule = (owner: string, games: [SeedTeam, SeedTeam][], firstDay: number, lastDay: number) => {
    games.forEach(([home, away], i) => {
      const day = Math.round(firstDay + ((lastDay - firstDay) * i) / Math.max(games.length - 1, 1));
      finished.push({ owner, home, away, playedAt: dayAt(day, pick([17, 18, 19]), pick([0, 30])), status: 'FINISHED' });
    });
  };
  // Coach: full round robin of the home league + cross-border friendlies.
  schedule(COACH, roundRobin(coachTeams), -92, -3);
  const friendlies: [SeedTeam, SeedTeam][] = [];
  for (const t of coachTeams) {
    const opponents = shuffle([...rivalTeams, ...assistantTeams]).slice(0, 2);
    for (const o of opponents) friendlies.push(chance(0.5) ? [t, o] : [o, t]);
  }
  schedule(COACH, shuffle(friendlies), -85, -6);
  // Rival and assistant keep their own match books.
  schedule(RIVAL, roundRobin(rivalTeams), -80, -4);
  schedule(RIVAL, [[byName('Vienna Blockers'), byName('Győr Ironblock')], [byName('Zagreb Waves'), byName('Budapest Eagles')]], -40, -10);
  schedule(ASSISTANT, [[assistantTeams[0], assistantTeams[1]], [assistantTeams[1], assistantTeams[0]], [assistantTeams[0], byName('Pécs Panthers')]], -60, -12);

  const live: Fixture[] = [
    // Set 4 under way after 2-1 / 1-2: whoever opens the demo sees a live board.
    { owner: COACH, home: byName('Budapest Eagles'), away: byName('Vienna Blockers'), playedAt: new Date(NOW.getTime() - 80 * 60 * 1000), status: 'IN_PROGRESS', liveAfterSets: 3, liveStopAt: 17 },
    { owner: COACH, home: byName('Danube Spikers'), away: byName('Debrecen Thunder'), playedAt: new Date(NOW.getTime() - 25 * 60 * 1000), status: 'IN_PROGRESS', liveAfterSets: 1, liveStopAt: 11 },
    { owner: RIVAL, home: byName('Bratislava Falcons'), away: byName('Ljubljana Lynx'), playedAt: new Date(NOW.getTime() - 50 * 60 * 1000), status: 'IN_PROGRESS', liveAfterSets: 2, liveStopAt: 8 },
  ];

  const planned: Fixture[] = [
    { owner: COACH, home: byName('Budapest Eagles'), away: byName('Danube Spikers'), playedAt: dayAt(1, 18), status: 'PLANNED', withLineups: true },
    { owner: COACH, home: byName('Győr Ironblock'), away: byName('Szeged Sunrise'), playedAt: dayAt(3, 19), status: 'PLANNED', withLineups: true },
    { owner: COACH, home: byName('Pécs Panthers'), away: byName('Debrecen Thunder'), playedAt: dayAt(5, 17, 30), status: 'PLANNED', withLineups: true },
    { owner: COACH, home: byName('Budapest Eagles'), away: byName('Zagreb Waves'), playedAt: dayAt(10, 18), status: 'PLANNED' },
    { owner: COACH, home: byName('Danube Spikers'), away: byName('Miskolc Miners'), playedAt: dayAt(17, 18, 30), status: 'PLANNED' },
    { owner: COACH, home: byName('Szeged Sunrise'), away: byName('Budapest Eagles'), playedAt: dayAt(24, 19), status: 'PLANNED' },
    { owner: RIVAL, home: byName('Vienna Blockers'), away: byName('Zagreb Waves'), playedAt: dayAt(4, 19), status: 'PLANNED', withLineups: true },
    { owner: RIVAL, home: byName('Ljubljana Lynx'), away: byName('Budapest Eagles'), playedAt: dayAt(12, 18), status: 'PLANNED' },
    { owner: ASSISTANT, home: byName('Veszprém Volley Academy'), away: byName('Miskolc Miners'), playedAt: dayAt(6, 17), status: 'PLANNED', withLineups: true },
  ];

  const all = [...finished, ...live, ...planned].sort((a, b) => a.playedAt.getTime() - b.playedAt.getTime());
  const standings = new Map<string, { w: number; l: number }>();
  for (const f of all) {
    const { sets } = await createMatch(f, userIds);
    if (f.status === 'FINISHED') {
      const homeSets = sets.filter((s) => s.homeScore > s.awayScore).length;
      const homeWon = homeSets === 3;
      for (const [team, won] of [[f.home, homeWon], [f.away, !homeWon]] as const) {
        const row = standings.get(team.def.name) ?? { w: 0, l: 0 };
        if (won) row.w++;
        else row.l++;
        standings.set(team.def.name, row);
      }
    }
  }

  // Soft-delete the injured player now that her events exist.
  await prisma.player.update({ where: { id: injured.id }, data: { isActive: false } });

  for (const [i, t] of TACTICS.entries()) await createTactic(t, userIds[t.owner], dayAt(-100 + i * 4, 21));

  // --- Summary ---
  const count = (owner: string, status: MatchStatus) => all.filter((f) => f.owner === owner && f.status === status).length;
  console.log('\nDatabase seeded successfully.\n');
  console.log(`  ${teams.length} teams, ${teams.reduce((n, t) => n + t.players.length, 0)} players, ${all.length} matches, ${eventCount} match events, ${TACTICS.length} tactics\n`);
  console.log(`Demo logins (password for all: ${DEMO_PASSWORD})`);
  for (const email of DEMO_EMAILS) {
    console.log(
      `  ${email.padEnd(26)} ${teams.filter((t) => t.def.owner === email).length} teams, ` +
        `${count(email, 'FINISHED')} finished / ${count(email, 'IN_PROGRESS')} live / ${count(email, 'PLANNED')} planned matches, ` +
        `${TACTICS.filter((t) => t.owner === email).length} tactics`,
    );
  }
  console.log('\nSeason record (all finished matches):');
  for (const [name, r] of [...standings.entries()].sort((a, b) => b[1].w - a[1].w || a[1].l - b[1].l)) {
    console.log(`  ${name.padEnd(26)} ${r.w}W ${r.l}L`);
  }
  console.log(`\nSoft-deleted (injured) player with history: ${injured.name} (Budapest Eagles)\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
