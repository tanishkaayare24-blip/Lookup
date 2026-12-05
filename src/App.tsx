import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  HelpCircle,
  MessageCircle,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AlertEvent,
  MatchData,
  MatchSummaryItem,
  UserPrefs,
  WinProbModel,
} from './types';
import {
  MODE_CONFIG,
  formatReasonLabel,
  simulateTensionTimeline,
} from './lib/tensionEngine';
import { computeWinProb } from './lib/winProb';
import { buildAiMatchState, loadStaticAiCache, requestAiNarration } from './lib/aiClient';
import { playLookUpChime, triggerHaptic } from './lib/sound';
import { OnboardingFlow } from './components/OnboardingFlow';
import { ScoreboardCard } from './components/ScoreboardCard';
import { TensionMeter } from './components/TensionMeter';
import { AttentionStage } from './components/AttentionStage';
import { ReplayControls, type ReplaySpeed } from './components/ReplayControls';
import { CatchUpSheet } from './components/CatchUpSheet';
import { AskMatchPanel } from './components/AskMatchPanel';
import { WhatYouMissedModal } from './components/WhatYouMissedModal';
import { HowItWorksSheet } from './components/HowItWorksSheet';

const PREFS_KEY = 'lookup_user_prefs_v1';

const DEFAULT_PREFS: UserPrefs = {
  supportedTeam: '',
  myPlayers: [],
  mode: 'casual',
  language: 'English',
  hapticsEnabled: true,
  soundEnabled: false,
  onboardingComplete: false,
};

function loadSavedPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

const SPEED_MS: Record<ReplaySpeed, number> = {
  1: 2000,
  5: 420,
  20: 110,
};

export function App() {
  const [matchesIndex, setMatchesIndex] = useState<MatchSummaryItem[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('primary');
  const [match, setMatch] = useState<MatchData | null>(null);
  const [model, setModel] = useState<WinProbModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<UserPrefs>(loadSavedPrefs);
  const [editingPrefs, setEditingPrefs] = useState(false);

  // Replay state
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(5);
  const [showHint, setShowHint] = useState(true);

  // Alert state
  const [activeAlert, setActiveAlert] = useState<AlertEvent | null>(null);
  const [triggeredAlerts, setTriggeredAlerts] = useState<AlertEvent[]>([]);
  const lastFiredBallRef = useRef<number>(-1);

  // Sheets / Modals
  const [showCatchUp, setShowCatchUp] = useState(false);
  const [showAskModal, setShowAskModal] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  // Persist prefs
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  // Initial load: matches index, model, static AI cache
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetch('/data/matches.json').then((r) => {
        if (!r.ok) throw new Error('Failed to load match index');
        return r.json() as Promise<MatchSummaryItem[]>;
      }),
      fetch('/data/win-prob-model.json').then((r) => {
        if (!r.ok) throw new Error('Failed to load win-prob model');
        return r.json() as Promise<WinProbModel>;
      }),
      loadStaticAiCache(),
    ])
      .then(([idx, mdl]) => {
        if (cancelled) return;
        setMatchesIndex(idx);
        setModel(mdl);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load data');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Load selected match JSON
  useEffect(() => {
    if (matchesIndex.length === 0) return;
    const item = matchesIndex.find((m) => m.id === selectedMatchId) ?? matchesIndex[0];
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    fetch(item.file)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to load ${item.file}`);
        return r.json() as Promise<MatchData>;
      })
      .then((data) => {
        if (cancelled) return;
        setMatch(data);
        setCurrentIndex(-1);
        setIsPlaying(false);
        setActiveAlert(null);
        setTriggeredAlerts([]);
        lastFiredBallRef.current = -1;
        setPrefs((prev) => {
          const teams = [data.teams.chasing.name, data.teams.bowling.name];
          const validTeam =
            prev.supportedTeam === 'NEUTRAL' || teams.includes(prev.supportedTeam)
              ? prev.supportedTeam
              : data.teams.chasing.name;
          const allSquad = new Set([
            ...(data.squads[data.teams.chasing.name] ?? []),
            ...(data.squads[data.teams.bowling.name] ?? []),
          ]);
          const validPlayers = prev.myPlayers.filter((p) => allSquad.has(p));
          return {
            ...prev,
            supportedTeam: validTeam,
            myPlayers: validPlayers,
          };
        });
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load match');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchesIndex, selectedMatchId]);

  // Deterministic tension timeline for the active match & user prefs
  const timeline = useMemo(() => {
    if (!match) return [];
    return simulateTensionTimeline(match, prefs);
  }, [match, prefs]);

  const alertIndicesSet = useMemo(() => {
    return new Set(timeline.filter((t) => t.triggered).map((t) => t.ballIndex));
  }, [timeline]);

  const currentBall = useMemo(() => {
    if (!match || currentIndex < 0) return null;
    return match.deliveries[currentIndex] ?? null;
  }, [match, currentIndex]);

  // Verify client-side win-prob computation stays in sync with model
  const liveClientWinProb = useMemo(() => {
    if (!match || !model || !currentBall) return match?.initialWinProb ?? 0.5;
    return computeWinProb(model, {
      runsNeeded: currentBall.runsNeeded,
      ballsLeft: currentBall.ballsLeft,
      wicketsLost: currentBall.wicketsLost,
      runsScored: currentBall.runningScore,
      ballsBowled: currentBall.ballsBowled,
      target: match.target,
    });
  }, [match, model, currentBall]);

  const currentEval = currentIndex >= 0 ? timeline[currentIndex] ?? null : null;
  const threshold = MODE_CONFIG[prefs.mode].threshold;
  const isComplete = Boolean(match && currentIndex >= match.deliveries.length - 1);

  const nextMomentIndex = useMemo(() => {
    const next = timeline.find((t) => t.ballIndex > currentIndex && t.triggered);
    return next ? next.ballIndex : null;
  }, [timeline, currentIndex]);

  const nextMomentDelta =
    nextMomentIndex !== null ? nextMomentIndex - currentIndex : null;

  const aiMatchState = useMemo(() => {
    if (!match) return null;
    const seen = currentIndex >= 0 ? match.deliveries.slice(0, currentIndex + 1) : [];
    const state = buildAiMatchState(match, seen, currentBall, currentEval?.tension ?? 0);
    state.winProbChasingPct = Math.round(liveClientWinProb * 100);
    return state;
  }, [match, currentIndex, currentBall, currentEval, liveClientWinProb]);

  const fireAlertForBall = useCallback(
    (ballIdx: number) => {
      if (!match) return;
      const evalRes = timeline[ballIdx];
      const ball = match.deliveries[ballIdx];
      if (!evalRes || !ball) return;

      if (prefs.soundEnabled) playLookUpChime();
      if (prefs.hapticsEnabled) triggerHaptic();

      const immediateLine = ball.wicket
        ? `OUT! ${ball.wicket.playerOut} (${ball.wicket.kind}) — ${ball.runsNeeded} needed off ${ball.ballsLeft}.`
        : `${ball.overBall} ov: ${ball.runsNeeded} off ${ball.ballsLeft} (${Math.round(ball.winProbAfter * 100)}% ${match.teams.chasing.short}).`;

      const alertObj: AlertEvent = {
        ballIndex: ballIdx,
        overBall: ball.overBall,
        tension: evalRes.tension,
        components: evalRes.components,
        reasonCode: evalRes.reasonCode,
        stakeDetail: evalRes.stakeDetail,
        winProbBefore: ball.winProbBefore,
        winProbAfter: ball.winProbAfter,
        swing: ball.swing,
        score: `${ball.runningScore}/${ball.wicketsLost}`,
        runsNeeded: ball.runsNeeded,
        ballsLeft: ball.ballsLeft,
        batter: ball.batter,
        bowler: ball.bowler,
        wicket: ball.wicket,
        runsTotal: ball.runsTotal,
        aiLine: immediateLine,
      };

      setActiveAlert(alertObj);
      setTriggeredAlerts((prev) => {
        if (prev.some((a) => a.ballIndex === ballIdx)) return prev;
        return [...prev, alertObj];
      });

      const seen = match.deliveries.slice(0, ballIdx + 1);
      const stateForAi = buildAiMatchState(match, seen, ball, evalRes.tension);
      void requestAiNarration({
        task: 'alert',
        matchId: match.id,
        ballIndex: ballIdx,
        language: prefs.language,
        prefs,
        matchState: stateForAi,
        reasonCode: evalRes.reasonCode,
      }).then((res) => {
        setActiveAlert((curr) =>
          curr && curr.ballIndex === ballIdx ? { ...curr, aiLine: res.text } : curr
        );
        setTriggeredAlerts((prev) =>
          prev.map((a) => (a.ballIndex === ballIdx ? { ...a, aiLine: res.text } : a))
        );
      });
    },
    [match, timeline, prefs]
  );

  // Replay timer loop
  useEffect(() => {
    if (!isPlaying || !match) return;
    if (currentIndex >= match.deliveries.length - 1) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setTimeout(() => {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);

      const evalNext = timeline[nextIdx];
      if (evalNext?.triggered && lastFiredBallRef.current !== nextIdx) {
        lastFiredBallRef.current = nextIdx;
        fireAlertForBall(nextIdx);
      } else if (activeAlert && nextIdx - activeAlert.ballIndex >= 6 && speed >= 5) {
        // Auto-settle back to quiet after 6 balls at fast speeds so quiet state shines too
        setActiveAlert(null);
      }

      if (nextIdx >= match.deliveries.length - 1) {
        setIsPlaying(false);
      }
    }, SPEED_MS[speed]);

    return () => window.clearTimeout(timer);
  }, [isPlaying, match, currentIndex, speed, timeline, fireAlertForBall, activeAlert]);

  const handleJumpNextMoment = () => {
    if (nextMomentIndex === null || !match) return;
    setIsPlaying(false);
    setCurrentIndex(nextMomentIndex);
    lastFiredBallRef.current = nextMomentIndex;
    fireAlertForBall(nextMomentIndex);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setCurrentIndex(-1);
    setActiveAlert(null);
    setTriggeredAlerts([]);
    lastFiredBallRef.current = -1;
  };

  const handleSpeedChange = (s: ReplaySpeed) => {
    setSpeed(s);
    if (s === 20) setShowHint(false);
    if (!isPlaying && !isComplete) {
      setIsPlaying(true);
    }
  };

  if (loading && !match) {
    return (
      <div className="min-h-screen bg-[#07090E] flex flex-col items-center justify-center p-6 text-center">
        <div className="h-10 w-10 rounded-full border-2 border-[#C8FF00] border-t-transparent animate-spin mb-3" />
        <p className="font-display text-xl font-bold tracking-wide text-white">
          Loading LookUp Engine...
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Preparing Cricsheet IPL chase &amp; logistic regression model
        </p>
      </div>
    );
  }

  if (loadError || !match || !aiMatchState) {
    return (
      <div className="min-h-screen bg-[#07090E] flex flex-col items-center justify-center p-6 text-center">
        <p className="text-sm text-rose-400 font-semibold mb-3">
          {loadError ?? 'Unable to load match data.'}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[44px] rounded-xl bg-[#C8FF00] px-5 text-xs font-bold text-[#07090E]"
        >
          Reload LookUp
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07090E] text-[#F1F5F9] pb-24 lg:pb-10">
      {/* Onboarding / Preferences Modal */}
      {(!prefs.onboardingComplete || editingPrefs) && (
        <OnboardingFlow
          match={match}
          initialPrefs={prefs}
          isEditing={editingPrefs}
          onComplete={(updated) => {
            setPrefs(updated);
            setEditingPrefs(false);
          }}
          onCancel={() => setEditingPrefs(false)}
        />
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#07090E]/90 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2.5 w-2.5 rounded-full bg-[#C8FF00] shrink-0" />
            <span className="font-display text-xl font-extrabold tracking-wider uppercase text-white">
              LookUp
            </span>
            {matchesIndex.length > 1 && (
              <select
                aria-label="Select IPL match"
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="ml-1 min-h-[34px] max-w-[140px] sm:max-w-[200px] truncate rounded-lg border border-white/10 bg-[#10141E] px-2 text-[11px] font-medium text-slate-200"
              >
                {matchesIndex.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.chasing.short} vs {item.bowling.short} ({item.season})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setPrefs((p) => ({ ...p, soundEnabled: !p.soundEnabled }))
              }
              aria-label={prefs.soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
              title={prefs.soundEnabled ? 'Sound On' : 'Sound Off'}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-white/10 bg-[#10141E] text-slate-300 hover:text-white"
            >
              {prefs.soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#C8FF00]" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setEditingPrefs(true)}
              aria-label="Edit team, players, and alert mode"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#10141E] px-2.5 text-xs font-semibold text-slate-200 hover:border-[#C8FF00]/50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#C8FF00]" />
              <span className="hidden xs:inline sm:inline">
                {MODE_CONFIG[prefs.mode].label}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowHowItWorks(true)}
              aria-label="How LookUp works"
              title="How LookUp works"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-white/10 bg-[#10141E] text-slate-300 hover:text-white"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Grid: Mobile centered column, Desktop phone column + side panel */}
      <main className="mx-auto max-w-5xl px-3 sm:px-5 pt-4 lg:grid lg:grid-cols-[420px_1fr] lg:gap-6 lg:items-start">
        {/* Core Phone-Style Live Column */}
        <div className="mx-auto w-full max-w-[420px] space-y-3">
          <ScoreboardCard
            match={match}
            currentBall={currentBall}
            myPlayers={prefs.myPlayers}
            supportedTeam={prefs.supportedTeam}
          />

          <AttentionStage
            activeAlert={activeAlert}
            currentBall={currentBall}
            tension={currentEval?.tension ?? 0}
            threshold={threshold}
            isPlaying={isPlaying}
            isComplete={isComplete}
            resultText={match.resultText}
            onDismissAlert={() => setActiveAlert(null)}
            onOpenCatchUp={() => setShowCatchUp(true)}
            onOpenSummary={() => setShowSummary(true)}
          />

          <TensionMeter
            currentEval={currentEval}
            threshold={threshold}
            timeline={timeline}
            deliveries={match.deliveries}
            currentIndex={currentIndex}
            alertIndices={alertIndicesSet}
            isAlertActive={Boolean(activeAlert)}
          />

          <ReplayControls
            isPlaying={isPlaying}
            isComplete={isComplete}
            speed={speed}
            currentIndex={currentIndex}
            totalDeliveries={match.deliveries.length}
            nextMomentDelta={nextMomentDelta}
            showHint={showHint}
            onDismissHint={() => setShowHint(false)}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onChangeSpeed={handleSpeedChange}
            onJumpNextMoment={handleJumpNextMoment}
            onReset={handleReset}
          />

          {/* Desktop Quick Actions Row */}
          <div className="hidden lg:grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setShowCatchUp(true)}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-4 text-xs font-bold text-[#07090E] hover:brightness-105 transition"
            >
              <Sparkles className="h-4 w-4" />
              Catch Me Up
            </button>
            <button
              type="button"
              onClick={() => setShowSummary(true)}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-[#10141E] px-4 text-xs font-semibold text-white hover:border-[#C8FF00]/50 transition"
            >
              <Trophy className="h-4 w-4 text-[#C8FF00]" />
              What You Missed
            </button>
          </div>
        </div>

        {/* Desktop Side Panel */}
        <aside className="hidden lg:flex flex-col gap-4">
          <AskMatchPanel
            embedded
            matchId={match.id}
            ballIndex={currentIndex}
            matchState={aiMatchState}
            prefs={prefs}
            onChangeLanguage={(lang) => setPrefs((p) => ({ ...p, language: lang }))}
          />

          {/* Alert Tap Log */}
          <section className="rounded-2xl border border-white/10 bg-[#10141E] p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#C8FF00]" />
                <h3 className="text-sm font-bold text-white">
                  LookUp Tap Log ({MODE_CONFIG[prefs.mode].label})
                </h3>
              </div>
              <span className="font-mono-num text-xs text-slate-400">
                {triggeredAlerts.length} alert{triggeredAlerts.length === 1 ? '' : 's'}
              </span>
            </div>

            {triggeredAlerts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No taps yet — LookUp stays quiet until tension crosses {threshold}.
              </p>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {[...triggeredAlerts].reverse().map((al) => (
                  <div
                    key={al.ballIndex}
                    className="rounded-xl border border-white/8 bg-[#0A0E16] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono-num font-semibold text-[#C8FF00]">
                        {al.overBall} ov · {formatReasonLabel(al.reasonCode)}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        T {Math.round(al.tension)}
                      </span>
                    </div>
                    <p className="text-slate-200 leading-snug">{al.aiLine}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Compact 1st Innings & Stake Summary */}
          <section className="rounded-2xl border border-white/10 bg-[#10141E] p-4 text-xs text-slate-300">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-semibold text-white">
                1st Innings: {match.firstInnings.teamShort} {match.firstInnings.runs}/
                {match.firstInnings.wickets} ({match.firstInnings.overs})
              </span>
              <span className="font-mono-num text-slate-400">
                PP {match.firstInnings.powerplay}
              </span>
            </div>
            <p className="text-slate-400">
              Top: {match.firstInnings.topBatters[0]?.name} (
              {match.firstInnings.topBatters[0]?.runs}) ·{' '}
              {match.firstInnings.topBowlers[0]?.name} (
              {match.firstInnings.topBowlers[0]?.wickets}w)
            </p>
            {prefs.myPlayers.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-white/8 flex flex-wrap gap-1.5">
                <span className="text-slate-400">My Players:</span>
                {prefs.myPlayers.map((p) => (
                  <span
                    key={p}
                    className="rounded-md bg-[#C8FF00]/12 px-2 py-0.5 text-[11px] font-medium text-[#C8FF00]"
                  >
                    {p}
                  </span>
                ))}
              </div>
            )}
          </section>
        </aside>
      </main>

      {/* Mobile Sticky Bottom Action Bar (Catch me up always visible!) */}
      <nav
        aria-label="Quick Match Actions"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#07090E]/95 backdrop-blur-md px-3 py-2.5"
      >
        <div className="mx-auto max-w-[420px] grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setShowCatchUp(true)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] px-2 text-xs font-bold text-[#07090E] active:scale-[0.98] transition"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Catch me up</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAskModal(true)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#10141E] px-2 text-xs font-semibold text-white"
          >
            <MessageCircle className="h-3.5 w-3.5 text-[#5EEAD4] shrink-0" />
            <span>Ask match</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSummary(true)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#10141E] px-2 text-xs font-semibold text-white"
          >
            <Trophy className="h-3.5 w-3.5 text-[#C8FF00] shrink-0" />
            <span>Missed ({triggeredAlerts.length})</span>
          </button>
        </div>
      </nav>

      {/* Modals / Sheets */}
      {showCatchUp && (
        <CatchUpSheet
          matchId={match.id}
          ballIndex={currentIndex}
          matchState={aiMatchState}
          prefs={prefs}
          onChangeLanguage={(lang) => setPrefs((p) => ({ ...p, language: lang }))}
          onClose={() => setShowCatchUp(false)}
        />
      )}

      {showAskModal && (
        <AskMatchPanel
          matchId={match.id}
          ballIndex={currentIndex}
          matchState={aiMatchState}
          prefs={prefs}
          onChangeLanguage={(lang) => setPrefs((p) => ({ ...p, language: lang }))}
          onClose={() => setShowAskModal(false)}
        />
      )}

      {showSummary && (
        <WhatYouMissedModal
          match={match}
          currentIndex={currentIndex}
          timeline={timeline}
          triggeredAlerts={triggeredAlerts}
          prefs={prefs}
          onClose={() => setShowSummary(false)}
        />
      )}

      {showHowItWorks && (
        <HowItWorksSheet
          model={model}
          onClose={() => setShowHowItWorks(false)}
        />
      )}
    </div>
  );
}

export default App;
