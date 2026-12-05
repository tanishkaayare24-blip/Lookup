export type Mode = 'full_sweat' | 'casual' | 'ghost';

export type Language = 'English' | 'Hinglish' | 'Hindi';

export type ReasonCode =
  | 'WICKET_SWING'
  | 'FINAL_OVER'
  | 'HATTRICK_THREAT'
  | 'MILESTONE'
  | 'STAKE_PLAYER'
  | 'BIG_SWING'
  | 'CLIMAX_CHASE';

export interface TeamMeta {
  name: string;
  short: string;
  color: string;
  accent: string;
}

export interface WicketInfo {
  kind: string;
  playerOut: string;
  fielders: string[];
}

export interface Delivery {
  index: number;
  over: number;
  ball: number;
  overBall: string;
  batter: string;
  bowler: string;
  nonStriker: string;
  runsBatter: number;
  runsExtras: number;
  runsTotal: number;
  extrasType: string | null;
  isLegal: boolean;
  wicket: WicketInfo | null;
  runningScore: number;
  wicketsLost: number;
  ballsBowled: number;
  ballsLeft: number;
  runsNeeded: number;
  crr: number;
  crrModel?: number;
  rrr: number;
  batterRuns: number;
  batterBalls: number;
  bowlerWickets: number;
  isHattrickBall: boolean;
  winProbBefore: number;
  winProbAfter: number;
  swing: number;
}

export interface FirstInningsSummary {
  team: string;
  teamShort: string;
  runs: number;
  wickets: number;
  overs: string;
  fours: number;
  sixes: number;
  powerplay: string;
  death: string;
  topBatters: Array<{
    name: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
  }>;
  topBowlers: Array<{
    name: string;
    wickets: number;
    runs: number;
    overs: string;
  }>;
}

export interface MatchSummaryItem {
  id: string;
  file: string;
  season: string;
  date: string;
  venue: string;
  city: string;
  chasing: TeamMeta;
  bowling: TeamMeta;
  target: number;
  resultText: string;
  dramaMetrics: {
    dramaScore: number;
    highSwingBalls: number;
    leadChanges: number;
    lateDrama: number;
  };
}

export interface MatchData {
  id: string;
  matchId: string;
  season: string;
  date: string;
  venue: string;
  city: string;
  event: string;
  resultText: string;
  winner: string;
  playerOfMatch: string[];
  target: number;
  initialWinProb: number;
  dramaMetrics: {
    dramaScore: number;
    highSwingBalls: number;
    leadChanges: number;
    lateDrama: number;
  };
  teams: {
    chasing: TeamMeta;
    bowling: TeamMeta;
  };
  squads: Record<string, string[]>;
  featuredPlayers: Record<string, string[]>;
  firstInnings: FirstInningsSummary;
  deliveries: Delivery[];
}

export interface WinProbModel {
  modelType: string;
  features: string[];
  mean: number[];
  std: number[];
  weights: number[];
  bias: number;
  metrics: {
    matchesTrained: number;
    deliveriesTrained: number;
    valAccuracy: number;
    valLogLoss: number;
    valBrierScore: number;
  };
}

export interface UserPrefs {
  supportedTeam: string; // team name or 'NEUTRAL'
  myPlayers: string[]; // up to 3
  mode: Mode;
  language: Language;
  hapticsEnabled: boolean;
  soundEnabled: boolean;
  onboardingComplete: boolean;
}

export interface TensionComponents {
  swing: number;
  closeness: number;
  stake: number;
}

export interface TensionEvaluation {
  ballIndex: number;
  tension: number;
  components: TensionComponents;
  threshold: number;
  triggered: boolean;
  suppressedByCooldown: boolean;
  reasonCode: ReasonCode;
  stakeDetail: string | null;
}

export interface AlertEvent {
  ballIndex: number;
  overBall: string;
  tension: number;
  components: TensionComponents;
  reasonCode: ReasonCode;
  stakeDetail: string | null;
  winProbBefore: number;
  winProbAfter: number;
  swing: number;
  score: string;
  runsNeeded: number;
  ballsLeft: number;
  batter: string;
  bowler: string;
  wicket: WicketInfo | null;
  runsTotal: number;
  aiLine: string;
}

export type AiTask = 'alert' | 'catchup' | 'ask' | 'moment';

export interface AiMatchState {
  matchTitle: string;
  target: number;
  firstInningsSummary: string;
  overBall: string;
  score: string;
  runsNeeded: number;
  ballsLeft: number;
  rrr: number;
  crr: number;
  chasingTeam: string;
  chasingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  winProbChasingPct: number;
  winProbSwingPct: number;
  batter: string;
  batterRuns: number;
  batterBalls: number;
  nonStriker: string;
  bowler: string;
  bowlerWickets: number;
  lastBallEvent: string;
  recentEvents: string[];
  tensionScore: number;
  isMatchComplete: boolean;
  resultText: string;
}
