import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, ChevronRight, Sparkles, Users, Zap, ShieldAlert, Ghost } from 'lucide-react';
import type { MatchData, Mode, UserPrefs } from '../types';
import { MODE_CONFIG, simulateTensionTimeline } from '../lib/tensionEngine';

interface OnboardingFlowProps {
  match: MatchData;
  initialPrefs: UserPrefs;
  isEditing?: boolean;
  onComplete: (prefs: UserPrefs) => void;
  onCancel?: () => void;
}

export function OnboardingFlow({
  match,
  initialPrefs,
  isEditing = false,
  onComplete,
  onCancel,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [supportedTeam, setSupportedTeam] = useState<string>(
    initialPrefs.supportedTeam || match.teams.chasing.name
  );
  const [myPlayers, setMyPlayers] = useState<string[]>(initialPrefs.myPlayers);
  const [mode, setMode] = useState<Mode>(initialPrefs.mode || 'casual');
  const [showAllSquad, setShowAllSquad] = useState(false);

  const chasing = match.teams.chasing;
  const bowling = match.teams.bowling;

  const displayedSquads = useMemo(() => {
    const chaseList = showAllSquad
      ? match.squads[chasing.name] ?? []
      : match.featuredPlayers[chasing.name] ?? (match.squads[chasing.name] ?? []).slice(0, 6);
    const bowlList = showAllSquad
      ? match.squads[bowling.name] ?? []
      : match.featuredPlayers[bowling.name] ?? (match.squads[bowling.name] ?? []).slice(0, 6);
    return [
      { team: chasing, players: chaseList },
      { team: bowling, players: bowlList },
    ];
  }, [match, chasing, bowling, showAllSquad]);

  const alertCountsByMode = useMemo(() => {
    const modes: Mode[] = ['full_sweat', 'casual', 'ghost'];
    const result: Record<Mode, number> = { full_sweat: 0, casual: 0, ghost: 0 };
    for (const m of modes) {
      const timeline = simulateTensionTimeline(match, {
        supportedTeam,
        myPlayers,
        mode: m,
      });
      result[m] = timeline.filter((t) => t.triggered).length;
    }
    return result;
  }, [match, supportedTeam, myPlayers]);

  const togglePlayer = (player: string) => {
    setMyPlayers((prev) => {
      if (prev.includes(player)) {
        return prev.filter((p) => p !== player);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), player];
      }
      return [...prev, player];
    });
  };

  const finish = () => {
    onComplete({
      ...initialPrefs,
      supportedTeam,
      myPlayers,
      mode,
      onboardingComplete: true,
    });
  };

  const modeIcons: Record<Mode, typeof Zap> = {
    full_sweat: Zap,
    casual: ShieldAlert,
    ghost: Ghost,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090E]/95 backdrop-blur-md p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="w-full max-w-md rounded-3xl border border-white/10 bg-[#10141E] p-5 sm:p-6 shadow-2xl my-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#C8FF00]" />
              <span className="font-display text-xl font-extrabold tracking-wide uppercase text-white">
                LookUp
              </span>
              <span className="text-xs font-mono-num text-slate-400">
                {step}/3
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Know when to look up. Setup in 3 quick taps.
            </p>
          </div>
          {isEditing && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] px-3 text-xs font-medium text-slate-400 hover:text-white transition-colors"
            >
              Close
            </button>
          )}
        </div>

        {/* Step progress bar */}
        <div className="grid grid-cols-3 gap-1.5 mb-6">
          {[1, 2, 3].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s as 1 | 2 | 3)}
              aria-label={`Go to step ${s}`}
              className={`h-1.5 rounded-full transition-colors ${
                s <= step ? 'bg-[#C8FF00]' : 'bg-white/10'
              }`}
            />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.18 }}
            >
              <h2 className="text-lg font-bold text-white mb-1">
                Who are you backing?
              </h2>
              <p className="text-xs text-slate-400 mb-4">
                {chasing.short} are chasing {match.target} against {bowling.short} ({match.season}).
              </p>

              <div className="space-y-2.5">
                {[chasing, bowling].map((team) => {
                  const selected = supportedTeam === team.name;
                  return (
                    <button
                      key={team.name}
                      type="button"
                      onClick={() => setSupportedTeam(team.name)}
                      className={`w-full min-h-[56px] flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all ${
                        selected
                          ? 'border-[#C8FF00] bg-[#C8FF00]/10'
                          : 'border-white/10 bg-[#171D2B]/70 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-10 w-10 items-center justify-center rounded-xl font-display text-base font-extrabold text-[#07090E]"
                          style={{ backgroundColor: team.color }}
                        >
                          {team.short}
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-white">
                            {team.name}
                          </div>
                          <div className="text-xs text-slate-400">
                            {team.name === chasing.name
                              ? `Chasing ${match.target}`
                              : `Defending ${match.target - 1}`}
                          </div>
                        </div>
                      </div>
                      {selected && (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#C8FF00] text-[#07090E]">
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setSupportedTeam('NEUTRAL')}
                  className={`w-full min-h-[52px] flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all ${
                    supportedTeam === 'NEUTRAL'
                      ? 'border-[#C8FF00] bg-[#C8FF00]/10'
                      : 'border-white/10 bg-[#171D2B]/40 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-slate-200">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-white">
                        Neutral Fan
                      </div>
                      <div className="text-xs text-slate-400">
                        Just alert me for pure match drama
                      </div>
                    </div>
                  </div>
                  {supportedTeam === 'NEUTRAL' && (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#C8FF00] text-[#07090E]">
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="mt-6 w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-[#07090E] font-bold text-sm hover:brightness-105 active:scale-[0.99] transition"
              >
                Pick My Players <ChevronRight className="h-4 w-4" />
              </button>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.18 }}
            >
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#C8FF00]" />
                  Pick up to 3 players
                </h2>
                <span className="font-mono-num text-xs px-2 py-0.5 rounded-full bg-white/10 text-[#C8FF00]">
                  {myPlayers.length}/3
                </span>
              </div>
              <p className="text-xs text-slate-400 mb-3">
                LookUp boosts tension when your picks bat, bowl, or get out.
              </p>

              <div className="space-y-3 max-h-[280px] overflow-y-auto pr-1">
                {displayedSquads.map(({ team, players }) => (
                  <div key={team.name}>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      {team.short} Squad
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {players.map((p) => {
                        const active = myPlayers.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => togglePlayer(p)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                              active
                                ? 'border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]'
                                : 'border-white/10 bg-[#171D2B] text-slate-200 hover:border-white/25'
                            }`}
                          >
                            {p}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowAllSquad((v) => !v)}
                className="mt-2 text-xs text-slate-400 hover:text-white underline underline-offset-4 py-1"
              >
                {showAllSquad ? 'Show key players only' : 'Show full playing XIs'}
              </button>

              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="min-h-[48px] px-4 rounded-2xl border border-white/10 text-sm font-semibold text-slate-300 hover:text-white"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-[#07090E] font-bold text-sm hover:brightness-105 active:scale-[0.99] transition"
                >
                  Choose Alert Mode <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.18 }}
            >
              <h2 className="text-lg font-bold text-white mb-1">
                How busy are you?
              </h2>
              <p className="text-xs text-slate-400 mb-4">
                Set your noise floor. Change anytime mid-chase.
              </p>

              <div className="space-y-2.5">
                {(['full_sweat', 'casual', 'ghost'] as Mode[]).map((m) => {
                  const cfg = MODE_CONFIG[m];
                  const Icon = modeIcons[m];
                  const selected = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`w-full min-h-[64px] flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all ${
                        selected
                          ? 'border-[#C8FF00] bg-[#C8FF00]/10'
                          : 'border-white/10 bg-[#171D2B]/70 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            selected
                              ? 'bg-[#C8FF00] text-[#07090E]'
                              : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {cfg.label}
                            </span>
                            <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                              &ge; {cfg.threshold}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {cfg.tagline}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        <div className="font-display text-lg font-extrabold text-[#C8FF00] leading-none">
                          ~{alertCountsByMode[m]}
                        </div>
                        <div className="text-[10px] text-slate-400">alerts</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[48px] px-4 rounded-2xl border border-white/10 text-sm font-semibold text-slate-300 hover:text-white"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={finish}
                  className="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-[#07090E] font-bold text-sm hover:brightness-105 active:scale-[0.99] transition"
                >
                  {isEditing ? 'Save & Resume' : 'Start Live Watch'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
