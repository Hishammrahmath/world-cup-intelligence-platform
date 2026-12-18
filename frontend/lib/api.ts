// When NEXT_PUBLIC_API_BASE_URL is set, the dashboard calls the FastAPI backend.
// Otherwise it reads the static JSON exported by backend/scripts/export_static.py.
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

export type Match = {
  match_id: number;
  date: string;
  kickoff_time_utc: string;
  stage_id: number;
  venue_id: number;
  home_team_id: number;
  away_team_id: number;
  home_score: number;
  away_score: number;
  status: string;
  result_type: string | null;
  home_xg: number;
  away_xg: number;
  home_penalty_score?: number | null;
  away_penalty_score?: number | null;
};

/** Display names from the static export; absent when reading the live API. */
export type MatchContext = {
  stage_name: string | null;
  venue: string | null;
  player_of_the_match: string | null;
  players: Record<string, string | null>;
};

export type Team = {
  team_id: number;
  team_name: string;
  fifa_code: string;
};

export type Event = {
  event_id?: number;
  match_id?: number;
  minute: number | string;
  event_type: string;
  team_id: number;
  player_id?: number;
};

export type TeamStats = {
  match_id: number;
  team_id: number;
  possession_pct: number;
  total_shots: number;
  shots_on_target: number;
  corners: number;
  fouls: number;
  offsides: number;
  saves: number;
};

export type MomentumPoint = {
  minute: number;
  team_id: number;
  event_score: number;
  momentum_score: number;
};

export type TurningPoint = {
  start_minute: number;
  end_minute: number;
  team_id: number;
  change_size: number;
  nearby_events: Event[];
};

export type MatchSummary = {
  facts: {
    match_id: number;
    status: string;
    result_type: string | null;
    date: string;
    home_team: Team;
    away_team: Team;
    score: { home: number; away: number };
    event_count: number;
    goal_count: number;
    card_count: number;
    turning_point_count: number;
    top_stat_notes: string[];
  };
  fan_explanation: string;
  player_explanation: string;
  coach_explanation: string;
  limits: string[];
};

export type MatchListItem = {
  match_id: number;
  date: string;
  stage_name?: string | null;
  home_team: string | null;
  home_code: string | null;
  away_team: string | null;
  away_code: string | null;
  home_score: number;
  away_score: number;
  turning_point_count: number;
};

export type MatchDashboardData = {
  match: Match;
  context: MatchContext | null;
  teams: Team[];
  events: Event[];
  stats: TeamStats[];
  momentum: MomentumPoint[];
  turningPoints: TurningPoint[];
  summary: MatchSummary;
};

async function fetchJson<T>(url: string): Promise<T> {
  // Static JSON uses normal HTTP caching so visitors get fresh data after a
  // redeploy ("force-cache" would keep serving the old copy indefinitely).
  const response = await fetch(url, { cache: API_BASE_URL ? "no-store" : "default" });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }

  return response.json() as Promise<T>;
}

export async function getMatchList(): Promise<MatchListItem[]> {
  if (!API_BASE_URL) {
    const data = await fetchJson<{ matches: MatchListItem[] }>("/data/matches.json");
    return data.matches;
  }

  const { matches } = await fetchJson<{ matches: Match[] }>(`${API_BASE_URL}/matches`);
  return matches.map((match) => ({
    match_id: match.match_id,
    date: match.date,
    home_team: null,
    home_code: null,
    away_team: null,
    away_code: null,
    home_score: match.home_score,
    away_score: match.away_score,
    turning_point_count: 0,
  }));
}

export async function getMatchDashboard(matchId: number): Promise<MatchDashboardData> {
  if (!API_BASE_URL) {
    const data = await fetchJson<{
      match: Match;
      context?: MatchContext;
      teams: Team[];
      events: Event[];
      stats: TeamStats[];
      momentum: MomentumPoint[];
      turning_points: TurningPoint[];
      summary: MatchSummary;
    }>(`/data/matches/${matchId}.json`);

    return {
      match: data.match,
      context: data.context ?? null,
      teams: data.teams,
      events: data.events,
      stats: data.stats,
      momentum: data.momentum,
      turningPoints: data.turning_points,
      summary: data.summary,
    };
  }

  const [match, teams, events, stats, momentum, turningPoints, summary] = await Promise.all([
    fetchJson<{ match: Match }>(`${API_BASE_URL}/matches/${matchId}`),
    fetchJson<{ teams: Team[] }>(`${API_BASE_URL}/matches/${matchId}/teams`),
    fetchJson<{ events: Event[] }>(`${API_BASE_URL}/matches/${matchId}/events`),
    fetchJson<{ stats: TeamStats[] }>(`${API_BASE_URL}/matches/${matchId}/stats`),
    fetchJson<{ momentum: MomentumPoint[] }>(`${API_BASE_URL}/matches/${matchId}/momentum`),
    fetchJson<{ turning_points: TurningPoint[] }>(`${API_BASE_URL}/matches/${matchId}/turning-points`),
    fetchJson<{ summary: MatchSummary }>(`${API_BASE_URL}/matches/${matchId}/summary`),
  ]);

  return {
    match: match.match,
    context: null,
    teams: teams.teams,
    events: events.events,
    stats: stats.stats,
    momentum: momentum.momentum,
    turningPoints: turningPoints.turning_points,
    summary: summary.summary,
  };
}


// ---------------------------------------------------------------------------
// Tournament, team, and player analytics
// ---------------------------------------------------------------------------

export type TeamRef = {
  team_id: number;
  team_name: string;
  fifa_code: string;
};

export type MatchCard = {
  match_id: number;
  date: string;
  stage_id: number;
  stage_name: string | null;
  home_team: TeamRef | null;
  away_team: TeamRef | null;
  home_score: number;
  away_score: number;
  home_penalty_score: number | null;
  away_penalty_score: number | null;
  result_type: string | null;
  winner_team_id: number | null;
};

export type GroupRow = TeamRef & {
  group: string;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
  advanced: boolean;
};

export type PlayerBrief = {
  player_id: number;
  player_name: string;
  team_id: number;
  fifa_code: string | null;
  position: string;
  goals: number;
  assists: number;
  minutes_played: number;
};

export type TournamentOverview = {
  totals: {
    matches_played: number;
    goals: number;
    goals_per_match: number | null;
    yellow_cards: number;
    red_cards: number;
    extra_time_matches: number;
    penalty_shootouts: number;
    own_goals: number;
    turning_points: number;
  };
  podium: {
    champion: TeamRef | null;
    runner_up: TeamRef | null;
    third_place: TeamRef | null;
    final_match_id?: number;
  };
  groups: Array<{ group: string; standings: GroupRow[] }>;
  knockout: Array<{ stage_id: number; stage_name: string | null; matches: MatchCard[] }>;
  highlights: {
    biggest_swings: Array<{
      match: MatchCard;
      team: TeamRef | null;
      start_minute: number;
      end_minute: number;
      change_size: number;
    }>;
    highest_scoring: MatchCard[];
    most_turning_points: Array<{ match: MatchCard; turning_point_count: number }>;
  };
  top_scorers: PlayerBrief[];
  top_assists: PlayerBrief[];
};

export type TeamMatch = {
  match_id: number;
  date: string;
  stage_name: string | null;
  opponent: TeamRef | null;
  goals_for: number;
  goals_against: number;
  penalties_for: number | null;
  penalties_against: number | null;
  result_type: string | null;
  result: "W" | "D" | "L";
  turning_points: number;
};

export type TeamProfile = TeamRef & {
  group: string;
  confederation: string;
  fifa_ranking: number | null;
  elo_rating: number | null;
  manager_name: string;
  stage_reached: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goals_per_match: number | null;
  conceded_per_match: number | null;
  xg_for: number | null;
  xg_against: number | null;
  goals_minus_xg: number | null;
  clean_sheets: number;
  turning_points: number;
  turning_points_per_match: number | null;
  biggest_swing: {
    match_id: number;
    opponent: TeamRef | null;
    start_minute: number;
    end_minute: number;
    change_size: number;
  } | null;
  per_match: Record<
    | "possession_pct"
    | "total_shots"
    | "shots_on_target"
    | "corners"
    | "fouls"
    | "offsides"
    | "saves"
    | "yellow_cards"
    | "red_cards",
    number | null
  >;
  momentum_by_period: Array<{ period: string; event_score_per_match: number; goals: number }>;
  matches: TeamMatch[];
};

export type PlayerProfile = {
  player_id: number;
  player_name: string;
  team_id: number;
  team_name: string | null;
  fifa_code: string | null;
  position: "GK" | "DEF" | "MID" | "FWD" | string;
  club_team: string | null;
  market_value_eur: number | null;
  caps: number | null;
  international_goals: number | null;
  age: number | null;
  height_cm: number | null;
  matches_played: number;
  matches_started: number;
  minutes_played: number;
  goals: number;
  assists: number;
  goal_contributions: number;
  penalty_goals: number;
  own_goals: number;
  yellow_cards: number;
  red_cards: number;
  player_of_the_match: number;
  goals_per_90: number | null;
  assists_per_90: number | null;
  contributions_per_90: number | null;
  clean_sheets: number | null;
  saves: number | null;
  goals_conceded: number | null;
};

export async function getTournament(): Promise<TournamentOverview> {
  const url = API_BASE_URL ? `${API_BASE_URL}/tournament` : "/data/tournament.json";
  const data = await fetchJson<{ tournament: TournamentOverview }>(url);
  return data.tournament;
}

export async function getTeams(): Promise<TeamProfile[]> {
  const url = API_BASE_URL ? `${API_BASE_URL}/teams` : "/data/teams.json";
  const data = await fetchJson<{ teams: TeamProfile[] }>(url);
  return data.teams;
}

export async function getPlayers(): Promise<PlayerProfile[]> {
  const url = API_BASE_URL ? `${API_BASE_URL}/players` : "/data/players.json";
  const data = await fetchJson<{ players: PlayerProfile[] }>(url);
  return data.players;
}

// ---------------------------------------------------------------------------
// Match Analyst (POST /api/ask on the separately hosted backend)
// ---------------------------------------------------------------------------

export const ANALYST_API_URL = process.env.NEXT_PUBLIC_ANALYST_API_URL?.replace(/\/$/, "") ?? "";

export type AnalystAnswer = {
  match_id: number;
  answer: string;
  answerable: boolean;
  cited_minutes: number[];
  turning_points: Array<{ team: string; start_minute: number; end_minute: number; momentum_change: number }>;
  tools_used: Array<{ name: string; input: Record<string, unknown> }>;
  usage: { input_tokens: number; output_tokens: number; model_calls: number; cost_usd: number };
  latency_ms: number;
  model: string;
};

export async function askAnalyst(matchId: number, question: string): Promise<AnalystAnswer> {
  const response = await fetch(`${ANALYST_API_URL}/api/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ match_id: matchId, question }),
  });

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // keep the status text
    }
    throw new Error(detail);
  }

  return response.json() as Promise<AnalystAnswer>;
}
