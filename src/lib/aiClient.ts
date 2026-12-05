import type {
  AiMatchState,
  AiTask,
  Delivery,
  Language,
  MatchData,
  ReasonCode,
  UserPrefs,
} from '../types';
import { getStakeHash } from './tensionEngine';

type CacheMap = Record<string, string>;

let staticCachePromise: Promise<CacheMap> | null = null;
const memoryCache = new Map<string, { text: string; source: 'cache' | 'gemini' | 'fallback' }>();

export async function loadStaticAiCache(): Promise<CacheMap> {
  if (!staticCachePromise) {
    staticCachePromise = fetch('/data/ai-cache.json')
      .then((r) => (r.ok ? (r.json() as Promise<CacheMap>) : {}))
      .catch(() => ({}));
  }
  return staticCachePromise;
}

export function buildAiMatchState(
  match: MatchData,
  deliveriesSeen: Delivery[],
  currentBall: Delivery | null,
  tensionScore: number
): AiMatchState {
  const chasing = match.teams.chasing;
  const bowling = match.teams.bowling;
  const first = match.firstInnings;

  const firstSummary = `${first.teamShort} posted ${first.runs}/${first.wickets} in ${first.overs} overs (Powerplay ${first.powerplay}, Death ${first.death}).`;

  if (!currentBall) {
    return {
      matchTitle: `${chasing.short} vs ${bowling.short} (${match.season})`,
      target: match.target,
      firstInningsSummary: firstSummary,
      overBall: '0.0',
      score: '0/0',
      runsNeeded: match.target,
      ballsLeft: 120,
      rrr: Math.round((match.target / 20) * 100) / 100,
      crr: 0,
      chasingTeam: chasing.name,
      chasingShort: chasing.short,
      bowlingTeam: bowling.name,
      bowlingShort: bowling.short,
      winProbChasingPct: Math.round(match.initialWinProb * 100),
      winProbSwingPct: 0,
      batter: match.squads[chasing.name]?.[0] ?? 'Opener',
      batterRuns: 0,
      batterBalls: 0,
      nonStriker: match.squads[chasing.name]?.[1] ?? 'Partner',
      bowler: match.squads[bowling.name]?.[0] ?? 'Opening bowler',
      bowlerWickets: 0,
      lastBallEvent: 'Chase about to begin',
      recentEvents: [],
      tensionScore,
      isMatchComplete: false,
      resultText: match.resultText,
    };
  }

  const formatBallDesc = (b: Delivery): string => {
    if (b.wicket) {
      return `${b.overBall}: WICKET ${b.wicket.playerOut} (${b.wicket.kind}) off ${b.bowler}`;
    }
    if (b.runsBatter >= 6) return `${b.overBall}: SIX by ${b.batter} off ${b.bowler}`;
    if (b.runsBatter === 4) return `${b.overBall}: FOUR by ${b.batter} off ${b.bowler}`;
    return `${b.overBall}: ${b.runsTotal} run(s), ${b.batter} off ${b.bowler}`;
  };

  const recentEvents = deliveriesSeen.slice(-6).map(formatBallDesc);
  const isComplete = currentBall.index >= match.deliveries.length - 1;

  return {
    matchTitle: `${chasing.short} vs ${bowling.short} (${match.season})`,
    target: match.target,
    firstInningsSummary: firstSummary,
    overBall: currentBall.overBall,
    score: `${currentBall.runningScore}/${currentBall.wicketsLost}`,
    runsNeeded: currentBall.runsNeeded,
    ballsLeft: currentBall.ballsLeft,
    rrr: currentBall.rrr,
    crr: currentBall.crr,
    chasingTeam: chasing.name,
    chasingShort: chasing.short,
    bowlingTeam: bowling.name,
    bowlingShort: bowling.short,
    winProbChasingPct: Math.round(currentBall.winProbAfter * 100),
    winProbSwingPct: Math.round(currentBall.swing * 100),
    batter: currentBall.batter,
    batterRuns: currentBall.batterRuns,
    batterBalls: currentBall.batterBalls,
    nonStriker: currentBall.nonStriker,
    bowler: currentBall.bowler,
    bowlerWickets: currentBall.bowlerWickets,
    lastBallEvent: formatBallDesc(currentBall),
    recentEvents,
    tensionScore,
    isMatchComplete: isComplete,
    resultText: match.resultText,
  };
}

function buildFallbackText(
  task: AiTask,
  language: Language,
  state: AiMatchState,
  prefs: UserPrefs,
  reasonCode?: ReasonCode,
  question?: string
): string {
  const ch = state.chasingShort;
  const bw = state.bowlingShort;
  const wp = state.winProbChasingPct;
  const bwWp = 100 - wp;
  const batterLast = state.batter.split(' ').slice(-1)[0];
  const nonStrikerLast = state.nonStriker.split(' ').slice(-1)[0];
  const bowlerLast = state.bowler.split(' ').slice(-1)[0];
  const myActive = prefs.myPlayers.find(
    (p) => p === state.batter || p === state.nonStriker || p === state.bowler
  );
  const myActiveLast = myActive ? myActive.split(' ').slice(-1)[0] : null;
  const supportingChaser = prefs.supportedTeam === state.chasingTeam;
  const supportingBowler = prefs.supportedTeam === state.bowlingTeam;
  const latestEvent = state.recentEvents[state.recentEvents.length - 1] ?? state.lastBallEvent;

  if (task === 'alert' || task === 'moment') {
    if (reasonCode === 'STAKE_PLAYER' && myActiveLast) {
      if (language === 'Hinglish') {
        return `Bhai dekh! ${myActiveLast} action mein hai — ${ch} ko ${state.runsNeeded} chahiye ${state.ballsLeft} balls mein.`;
      }
      if (language === 'Hindi') {
        return `आपके खिलाड़ी ${myActiveLast} मैदान में सक्रिय! ${ch} को ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन चाहिए।`;
      }
      return `Your pick ${myActiveLast} is right in the fire — ${state.runsNeeded} needed off ${state.ballsLeft}.`;
    }

    if (language === 'Hinglish') {
      return `Over ${state.overBall}: ${state.runsNeeded} off ${state.ballsLeft}, ${ch} ${wp}% pe — ${batterLast} vs ${bowlerLast}.`;
    }
    if (language === 'Hindi') {
      return `ओवर ${state.overBall}: ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन, ${ch} की जीत ${wp}%।`;
    }
    return `Over ${state.overBall}: ${state.runsNeeded} needed off ${state.ballsLeft} (${wp}% ${ch}) — ${batterLast} vs ${bowlerLast}.`;
  }

  if (task === 'catchup') {
    if (state.overBall === '0.0') {
      if (language === 'Hinglish') {
        return `${state.firstInningsSummary} Ab ${ch} ko ${state.target} chase karna hai aur initial win prob ${wp}% pe khuli hai. Press 20x, main tab tap karunga jab scene garam hoga.`;
      }
      if (language === 'Hindi') {
        return `${state.firstInningsSummary} अब ${ch} के सामने ${state.target} रन का लक्ष्य है और शुरुआती जीत की संभावना ${wp}% है। रिप्ले शुरू करें, बड़े मोड़ पर अलर्ट मिलेगा।`;
      }
      return `${state.firstInningsSummary} ${ch} are about to begin their chase of ${state.target} starting at ${wp}% win probability. Hit Play or 20x and LookUp will stay quiet until momentum swings.`;
    }

    if (state.isMatchComplete) {
      if (language === 'Hinglish') {
        return `${state.firstInningsSummary} End tak full rollercoaster chala aur finally ${state.resultText}. ${myActiveLast ? `Tera pick ${myActiveLast} bhi is drama ke beech raha.` : `${batterLast} (${state.batterRuns}*) aur ${bowlerLast} (${state.bowlerWickets}w) ne aakhri tak jaan lagayi.`}`;
      }
      if (language === 'Hindi') {
        return `${state.firstInningsSummary} इस रोमांचक पीछा करने में आखिरकार ${state.resultText}। ${batterLast} (${state.batterRuns}) और ${bowlerLast} (${state.bowlerWickets} विकेट) के बीच कड़ा मुकाबला रहा।`;
      }
      return `${state.firstInningsSummary} After a wild chase, ${state.resultText}. ${batterLast} finished on ${state.batterRuns} while ${bowlerLast} ended with ${state.bowlerWickets} wicket(s).`;
    }

    const teamAngleEn = supportingChaser
      ? `Your side ${ch} sit at ${wp}% win probability.`
      : supportingBowler
        ? `Your bowlers ${bw} hold ${bwWp}% win probability.`
        : `${ch} sit at ${wp}% win probability against ${bw}.`;

    const playerAngleEn = myActive
      ? ` Your pick ${myActive} is right in the middle (${batterLast} ${state.batterRuns} off ${state.batterBalls}, ${bowlerLast} ${state.bowlerWickets}w).`
      : ` ${batterLast} (${state.batterRuns} off ${state.batterBalls}) is facing ${bowlerLast} after "${latestEvent}".`;

    if (language === 'Hinglish') {
      const stakeHi = myActiveLast ? ` Tera player ${myActiveLast} abhi maidan mein hai.` : '';
      return `Chasing ${state.target}, ${ch} abhi ${state.score} pe hai at ${state.overBall} overs (${state.runsNeeded} chahiye ${state.ballsLeft} balls mein). ${supportingChaser ? `Teri team ${ch} ${wp}% pe hai` : supportingBowler ? `Tere bowlers ${bw} ${bwWp}% pe aage hain` : `${ch} ${wp}% pe hai`} aur abhi-abhi "${latestEvent}" hua.${stakeHi}`;
    }
    if (language === 'Hindi') {
      const stakeDeva = myActive ? ` आपके चुने खिलाड़ी ${myActive} अभी मैदान में सक्रिय हैं।` : '';
      return `${state.target} के लक्ष्य का पीछा करते हुए ${ch} का स्कोर ${state.overBall} ओवर में ${state.score} है। अब ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन चाहिए और ${ch} की जीत की संभावना ${wp}% है।${stakeDeva}`;
    }
    return `Chasing ${state.target}, ${ch} are ${state.score} after ${state.overBall} overs, needing ${state.runsNeeded} off ${state.ballsLeft} (RRR ${state.rrr}). ${teamAngleEn}${playerAngleEn}`;
  }

  // task === 'ask' — handle chips & custom questions cleanly
  const q = (question ?? '').toLowerCase();

  if (q.includes('start watching') || q.includes('watch') || q.includes('look up')) {
    const verdict =
      state.tensionScore >= 65
        ? 'Yes — look up right now.'
        : state.tensionScore >= 40
          ? 'Worth a quick glance.'
          : 'Not yet — keep your eyes on your work.';
    if (language === 'Hinglish') {
      return `${state.tensionScore >= 65 ? 'Haan bhai, abhi screen khol!' : 'Abhi chill maar, main tap karunga.'} ${ch} ko ${state.ballsLeft} ball mein ${state.runsNeeded} chahiye (Tension ${Math.round(state.tensionScore)}/100, ${wp}% win prob).`;
    }
    if (language === 'Hindi') {
      return `${state.tensionScore >= 65 ? 'हाँ, अभी देखना बनता है।' : 'अभी शांत रहें, बड़े मोड़ पर अलर्ट मिलेगा।'} ${ch} को ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन चाहिए (टेंशन ${Math.round(state.tensionScore)}/100)।`;
    }
    return `${verdict} Tension is ${Math.round(state.tensionScore)}/100 with ${ch} needing ${state.runsNeeded} off ${state.ballsLeft} at ${wp}% win probability.`;
  }

  if (q.includes('over') || q.includes('matter') || q.includes('swing') || q.includes('last ball')) {
    if (language === 'Hinglish') {
      return `Abhi "${state.lastBallEvent}" hua, jisse win prob ${state.winProbSwingPct >= 0 ? '+' : ''}${state.winProbSwingPct}% hila. Ab ${state.runsNeeded} off ${state.ballsLeft} bache hain aur RRR ${state.rrr} hai.`;
    }
    if (language === 'Hindi') {
      return `ताज़ा गेंद (${state.lastBallEvent}) से जीत की संभावना ${state.winProbSwingPct}% बदली। अब ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन चाहिए।`;
    }
    return `The latest delivery (${state.lastBallEvent}) shifted win probability by ${state.winProbSwingPct >= 0 ? '+' : ''}${state.winProbSwingPct}%. ${ch} now need ${state.runsNeeded} off ${state.ballsLeft} with RRR at ${state.rrr}.`;
  }

  if (q.includes('bat') || q.includes('striker') || q.includes(batterLast.toLowerCase()) || q.includes(nonStrikerLast.toLowerCase())) {
    if (language === 'Hinglish') {
      return `Strike pe ${state.batter} (${state.batterRuns} off ${state.batterBalls} balls) aur non-striker pe ${state.nonStriker} hai. ${ch} ka score ${state.score} hai at ${state.overBall} overs.`;
    }
    if (language === 'Hindi') {
      return `स्ट्राइक पर ${state.batter} (${state.batterRuns} रन, ${state.batterBalls} गेंद) और दूसरे छोर पर ${state.nonStriker} हैं। स्कोर ${state.score} (${state.overBall} ओवर) है।`;
    }
    return `${state.batter} is on strike with ${state.batterRuns} off ${state.batterBalls} balls alongside ${state.nonStriker}. ${ch} are ${state.score} in ${state.overBall} overs.`;
  }

  if (q.includes('bowl') || q.includes('wicket') || q.includes(bowlerLast.toLowerCase())) {
    if (language === 'Hinglish') {
      return `Abhi ${state.bowler} bowling kar raha hai (${state.bowlerWickets} wicket(s) ab tak). ${ch} ne ${state.score.split('/')[1] ?? 0} wickets khoye hain aur ${state.runsNeeded} off ${state.ballsLeft} chahiye.`;
    }
    if (language === 'Hindi') {
      return `${state.bowler} गेंदबाज़ी कर रहे हैं (${state.bowlerWickets} विकेट)। ${ch} का स्कोर ${state.score} है और ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन चाहिए।`;
    }
    return `${state.bowler} is currently bowling (${state.bowlerWickets} wicket(s) in the spell). ${ch} are ${state.score} at ${state.overBall} overs, needing ${state.runsNeeded} off ${state.ballsLeft}.`;
  }

  if (q.includes('rate') || q.includes('rrr') || q.includes('crr') || q.includes('need') || q.includes('target')) {
    if (language === 'Hinglish') {
      return `Target ${state.target} hai — abhi ${ch} ko ${state.runsNeeded} runs chahiye ${state.ballsLeft} balls mein. Required rate ${state.rrr} hai jabki current rate ${state.crr} chal raha hai.`;
    }
    if (language === 'Hindi') {
      return `लक्ष्य ${state.target} रन का है — अब ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन चाहिए। आवश्यक रन रेट ${state.rrr} और वर्तमान रन रेट ${state.crr} है।`;
    }
    return `Chasing ${state.target}, ${ch} need ${state.runsNeeded} off ${state.ballsLeft}. Required run rate is ${state.rrr} compared to current run rate ${state.crr}.`;
  }

  if (q.includes('first') || q.includes('1st') || q.includes('earlier')) {
    if (language === 'Hinglish') {
      return `Pehli innings mein ${state.firstInningsSummary} Ab ${ch} ${state.score} pe hai (${state.overBall} ov).`;
    }
    return `${state.firstInningsSummary} Right now ${ch} are ${state.score} at ${state.overBall} overs.`;
  }

  // Default: Who's winning / general match pulse
  const leader = wp >= 55 ? ch : bwWp >= 55 ? bw : 'Dead even';
  if (language === 'Hinglish') {
    return `${leader === 'Dead even' ? 'Match bilkul 50-50 pe atka hai!' : `${leader} thoda aage hai`} (${ch} ${wp}% vs ${bw} ${bwWp}%). ${state.runsNeeded} off ${state.ballsLeft}, ${batterLast} (${state.batterRuns}*) vs ${bowlerLast}.`;
  }
  if (language === 'Hindi') {
    return `${leader === 'Dead even' ? 'मुकाबला बिल्कुल बराबरी पर है।' : `${leader} फिलहाल बढ़त में है।`} ${ch} की जीत की संभावना ${wp}% है और ${state.ballsLeft} गेंदों में ${state.runsNeeded} रन चाहिए।`;
  }
  return `${leader === 'Dead even' ? 'It is dead level right now' : `${leader} hold the edge`} (${ch} ${wp}% vs ${bw} ${bwWp}%). ${ch} need ${state.runsNeeded} off ${state.ballsLeft} with ${batterLast} on ${state.batterRuns}.`;
}

export async function requestAiNarration(params: {
  task: AiTask;
  matchId: string;
  ballIndex: number;
  language: Language;
  prefs: UserPrefs;
  matchState: AiMatchState;
  reasonCode?: ReasonCode;
  question?: string;
}): Promise<{ text: string; source: 'cache' | 'gemini' | 'fallback' }> {
  const { task, matchId, ballIndex, language, prefs, matchState, reasonCode, question } = params;
  const stakeHash = getStakeHash(prefs);
  const qKey = question ? `:${question.trim().toLowerCase()}` : '';
  const fullKey = `${task}:${matchId}:${ballIndex}:${language}:${stakeHash}${qKey}`;

  const memHit = memoryCache.get(fullKey);
  if (memHit) return memHit;

  // Check build-time pre-generated cache for alerts (unless user's personal stake specifically triggered a STAKE_PLAYER alert)
  if (task === 'alert') {
    const staticCache = await loadStaticAiCache();
    const defaultKey = `alert:${matchId}:${ballIndex}:${language}:default`;
    if (staticCache[defaultKey] && reasonCode !== 'STAKE_PLAYER') {
      const hit = { text: staticCache[defaultKey], source: 'cache' as const };
      memoryCache.set(fullKey, hit);
      return hit;
    }
  }

  // Call live /api/ai endpoint (returns 200 { fallback: true } if no key is configured)
  try {
    const resp = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task,
        language,
        reasonCode,
        question,
        userStake: {
          supportedTeam: prefs.supportedTeam,
          myPlayers: prefs.myPlayers,
          mode: prefs.mode,
        },
        matchState,
      }),
    });

    if (resp.ok) {
      const data = (await resp.json()) as { text?: string; fallback?: boolean };
      if (data.text && !data.fallback) {
        const res = { text: data.text, source: 'gemini' as const };
        memoryCache.set(fullKey, res);
        return res;
      }
    }
  } catch {
    // Fall through to deterministic cache/fallback
  }

  // If alert had a static cache entry even on STAKE_PLAYER, prefer static cache if not personalized
  if (task === 'alert') {
    const staticCache = await loadStaticAiCache();
    const defaultKey = `alert:${matchId}:${ballIndex}:${language}:default`;
    if (staticCache[defaultKey] && reasonCode !== 'STAKE_PLAYER') {
      const hit = { text: staticCache[defaultKey], source: 'cache' as const };
      memoryCache.set(fullKey, hit);
      return hit;
    }
  }

  // Brief realistic shimmer beat on Catch Up & Ask so the demo feels responsive like a live AI call
  if (task === 'catchup' || task === 'ask') {
    await new Promise((r) => setTimeout(r, 300));
  }

  const fallback = buildFallbackText(task, language, matchState, prefs, reasonCode, question);
  const res = { text: fallback, source: 'fallback' as const };
  memoryCache.set(fullKey, res);
  return res;
}
