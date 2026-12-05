import type {
  Delivery,
  MatchData,
  Mode,
  ReasonCode,
  TensionEvaluation,
  UserPrefs,
} from '../types';

export const MODE_CONFIG: Record<
  Mode,
  {
    label: string;
    threshold: number;
    tagline: string;
    detail: string;
  }
> = {
  full_sweat: {
    label: 'Full Sweat',
    threshold: 40,
    tagline: 'Every momentum shift & player moment.',
    detail: 'Alerts at tension >= 40',
  },
  casual: {
    label: 'Casual',
    threshold: 65,
    tagline: 'Only genuine turning points & death drama.',
    detail: 'Alerts at tension >= 65',
  },
  ghost: {
    label: 'Ghost',
    threshold: 85,
    tagline: 'Dead silent until the absolute edge.',
    detail: 'Alerts at tension >= 85',
  },
};

export const COOLDOWN_BALLS = 3;

export function getStakeHash(prefs: Pick<UserPrefs, 'supportedTeam' | 'myPlayers' | 'mode'>): string {
  const players = [...prefs.myPlayers].sort().join(',');
  return `${prefs.supportedTeam}|${players}|${prefs.mode}`;
}

export function evaluateBallTension(
  ball: Delivery,
  prefs: Pick<UserPrefs, 'supportedTeam' | 'myPlayers' | 'mode'>,
  match: MatchData,
  lastAlertBallIndex: number
): TensionEvaluation {
  const threshold = MODE_CONFIG[prefs.mode].threshold;

  // 1. Swing component (0..55)
  const swingComp = Math.min(55, Math.abs(ball.swing) * 360);

  // 2. Closeness component weighted higher in last 5 overs (0..44)
  const closenessRaw = Math.max(0, 1 - Math.abs(ball.winProbAfter - 0.5) * 2);
  let closenessWeight = 16;
  if (ball.ballsLeft <= 6) {
    closenessWeight = 44;
  } else if (ball.ballsLeft <= 18) {
    closenessWeight = 38;
  } else if (ball.ballsLeft <= 30) {
    closenessWeight = 32;
  }
  const closenessComp = closenessRaw * closenessWeight;

  // 3. Stake component: chosen players, milestones, hat-trick, death wickets, supported team pressure
  let stakeComp = 0;
  let stakeDetail: string | null = null;
  const mySet = new Set(prefs.myPlayers);

  const playerDismissed = ball.wicket && mySet.has(ball.wicket.playerOut);
  const playerBatting = mySet.has(ball.batter) || mySet.has(ball.nonStriker);
  const playerBowling = mySet.has(ball.bowler);

  if (playerDismissed) {
    stakeComp += 22;
    stakeDetail = `${ball.wicket!.playerOut} (your player) dismissed`;
  } else if (playerBatting && (ball.runsBatter >= 4 || ball.ballsLeft <= 18)) {
    stakeComp += 14;
    stakeDetail = `${ball.batter} / ${ball.nonStriker} at the crease`;
  } else if (playerBowling && (ball.wicket || ball.ballsLeft <= 18 || ball.runsTotal === 0)) {
    stakeComp += 14;
    stakeDetail = `${ball.bowler} (your bowler) in the spell`;
  } else if (playerBatting || playerBowling) {
    stakeComp += 6;
  }

  // Milestone proximity (within 10 of 50/100) or crossing 50/100
  const br = ball.batterRuns;
  const prevBr = br - ball.runsBatter;
  const crossed50 = br >= 50 && prevBr < 50;
  const crossed100 = br >= 100 && prevBr < 100;
  const near50 = br >= 40 && br < 50;
  const near100 = br >= 90 && br < 100;

  if (crossed50 || crossed100) {
    stakeComp += 18;
    stakeDetail = stakeDetail ?? `${ball.batter} reaches ${crossed100 ? 100 : 50}`;
  } else if (near50 || near100) {
    stakeComp += 14;
    stakeDetail = stakeDetail ?? `${ball.batter} on ${br}, closing on ${near100 ? 100 : 50}`;
  }

  if (ball.isHattrickBall) {
    stakeComp += 25;
    stakeDetail = `${ball.bowler} on a hat-trick ball`;
  }

  if (ball.wicket && ball.ballsLeft <= 36) {
    stakeComp += 10;
  }

  // Subtle supported team clutch factor in last 2 overs
  if (prefs.supportedTeam !== 'NEUTRAL' && ball.ballsLeft <= 12) {
    const isSupportingChaser = prefs.supportedTeam === match.teams.chasing.name;
    const teamWp = isSupportingChaser ? ball.winProbAfter : 1 - ball.winProbAfter;
    if (teamWp >= 0.25 && teamWp <= 0.75) {
      stakeComp += 5;
    }
  }

  const tension = Math.min(100, Math.round((swingComp + closenessComp + stakeComp) * 10) / 10);

  // Reason code classification
  let reasonCode: ReasonCode = 'CLIMAX_CHASE';
  if (ball.wicket) {
    reasonCode = 'WICKET_SWING';
  } else if (ball.isHattrickBall) {
    reasonCode = 'HATTRICK_THREAT';
  } else if (ball.over >= 19) {
    reasonCode = 'FINAL_OVER';
  } else if (crossed50 || crossed100 || ((near50 || near100) && ball.runsBatter > 0)) {
    reasonCode = 'MILESTONE';
  } else if ((playerDismissed || playerBatting || playerBowling) && stakeComp >= 14 && Math.abs(ball.swing) < 0.08) {
    reasonCode = 'STAKE_PLAYER';
  } else if (Math.abs(ball.swing) >= 0.08) {
    reasonCode = 'BIG_SWING';
  }

  const meetsThreshold = tension >= threshold;
  const inCooldown = ball.index - lastAlertBallIndex <= COOLDOWN_BALLS;

  return {
    ballIndex: ball.index,
    tension,
    components: {
      swing: Math.round(swingComp * 10) / 10,
      closeness: Math.round(closenessComp * 10) / 10,
      stake: Math.round(stakeComp * 10) / 10,
    },
    threshold,
    triggered: meetsThreshold && !inCooldown,
    suppressedByCooldown: meetsThreshold && inCooldown,
    reasonCode,
    stakeDetail,
  };
}

export function simulateTensionTimeline(
  match: MatchData,
  prefs: Pick<UserPrefs, 'supportedTeam' | 'myPlayers' | 'mode'>
): TensionEvaluation[] {
  const results: TensionEvaluation[] = [];
  let lastAlertIdx = -999;

  for (const ball of match.deliveries) {
    const evalRes = evaluateBallTension(ball, prefs, match, lastAlertIdx);
    if (evalRes.triggered) {
      lastAlertIdx = ball.index;
    }
    results.push(evalRes);
  }
  return results;
}

export function formatReasonLabel(code: ReasonCode): string {
  switch (code) {
    case 'WICKET_SWING':
      return 'Wicket Swing';
    case 'FINAL_OVER':
      return 'Final Over';
    case 'HATTRICK_THREAT':
      return 'Hat-Trick Ball';
    case 'MILESTONE':
      return 'Milestone Watch';
    case 'STAKE_PLAYER':
      return 'Your Player';
    case 'BIG_SWING':
      return 'Huge Swing';
    case 'CLIMAX_CHASE':
      return 'Knife-Edge';
  }
}
