import { motion, AnimatePresence } from 'framer-motion';
import { BellRing, EyeOff, MessageSquareText, X } from 'lucide-react';
import type { AlertEvent, Delivery } from '../types';
import { formatReasonLabel } from '../lib/tensionEngine';

interface AttentionStageProps {
  activeAlert: AlertEvent | null;
  currentBall: Delivery | null;
  tension: number;
  threshold: number;
  isPlaying: boolean;
  isComplete: boolean;
  resultText: string;
  onDismissAlert: () => void;
  onOpenCatchUp: () => void;
  onOpenSummary: () => void;
}

export function AttentionStage({
  activeAlert,
  currentBall,
  tension,
  threshold,
  isPlaying,
  isComplete,
  resultText,
  onDismissAlert,
  onOpenCatchUp,
  onOpenSummary,
}: AttentionStageProps) {
  const describeQuietBall = (b: Delivery | null) => {
    if (!b) return 'Chase ready · Press Play or 20x to begin';
    if (b.wicket) return `${b.overBall} · Wicket (${b.wicket.playerOut}) · Below threshold`;
    if (b.runsBatter === 4) return `${b.overBall} · Four by ${b.batter.split(' ').slice(-1)[0]} · Steady`;
    if (b.runsBatter >= 6) return `${b.overBall} · Six by ${b.batter.split(' ').slice(-1)[0]}`;
    if (b.runsTotal === 0) return `${b.overBall} · Dot ball · Routine`;
    return `${b.overBall} · ${b.runsTotal} run${b.runsTotal > 1 ? 's' : ''} · Routine rotation`;
  };

  return (
    <div className="relative">
      <AnimatePresence mode="wait">
        {activeAlert ? (
          <motion.section
            key={`alert-${activeAlert.ballIndex}`}
            aria-live="assertive"
            aria-label="Look Up Alert"
            initial={{ opacity: 0, y: 22, scale: 0.96 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              x: [0, -4, 4, -2, 2, 0],
            }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 26,
              x: { duration: 0.32, ease: 'easeOut' },
            }}
            className="w-full rounded-2xl border-2 border-[#C8FF00] bg-gradient-to-b from-[#1A2408] via-[#12180C] to-[#10141E] p-4 shadow-[0_0_40px_rgba(200,255,0,0.18)]"
          >
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C8FF00] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#07090E]">
                  <BellRing className="h-3.5 w-3.5" />
                  LOOK UP
                </span>
                <span className="rounded-full border border-[#C8FF00]/35 bg-[#C8FF00]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#E2FF70]">
                  {formatReasonLabel(activeAlert.reasonCode)}
                </span>
                <span className="font-mono-num text-xs text-slate-300">
                  {activeAlert.overBall} ov
                </span>
              </div>
              <button
                type="button"
                onClick={onDismissAlert}
                aria-label="Dismiss alert and return to quiet state"
                className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-base sm:text-lg font-bold leading-snug text-white mb-3">
              {activeAlert.aiLine}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/10 text-xs">
              <div className="flex items-center gap-2 font-mono-num text-slate-300">
                <span>Score {activeAlert.score}</span>
                <span className="text-slate-600">·</span>
                <span>
                  Swing{' '}
                  <strong className={activeAlert.swing >= 0 ? 'text-[#C8FF00]' : 'text-rose-400'}>
                    {activeAlert.swing >= 0 ? '+' : ''}
                    {Math.round(activeAlert.swing * 100)}%
                  </strong>
                </span>
                <span className="text-slate-600">·</span>
                <span>Tension {Math.round(activeAlert.tension)}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenCatchUp}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition"
                >
                  <MessageSquareText className="h-3.5 w-3.5 text-[#C8FF00]" />
                  Catch me up
                </button>
                <button
                  type="button"
                  onClick={onDismissAlert}
                  className="min-h-[38px] rounded-xl bg-[#C8FF00] px-3 py-1.5 text-xs font-bold text-[#07090E] hover:brightness-105 transition"
                >
                  Back to quiet
                </button>
              </div>
            </div>
          </motion.section>
        ) : isComplete ? (
          <motion.section
            key="complete-state"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full rounded-2xl border border-[#5EEAD4]/30 bg-gradient-to-b from-[#0E1821] to-[#10141E] p-5 text-center"
          >
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#5EEAD4]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#5EEAD4] mb-2">
              Chase Complete
            </div>
            <h3 className="text-lg font-bold text-white">{resultText}</h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              You stayed focused and only looked up when it swung.
            </p>
            <button
              type="button"
              onClick={onOpenSummary}
              className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-[#C8FF00] px-5 py-2.5 text-sm font-bold text-[#07090E] hover:brightness-105 transition"
            >
              See What You Missed
            </button>
          </motion.section>
        ) : (
          <motion.section
            key="quiet-state"
            aria-label="Quiet State"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="relative overflow-hidden w-full rounded-2xl border border-[#5EEAD4]/20 bg-gradient-to-b from-[#0D151E] via-[#0B111A] to-[#0A0E16] p-5 text-center"
          >
            {/* Subtle breathing halo */}
            <div className="relative mx-auto mb-3 flex h-14 w-14 items-center justify-center">
              {isPlaying && (
                <span className="animate-quiet-ring absolute inset-0 rounded-full border border-[#5EEAD4]/40" />
              )}
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-full bg-[#5EEAD4]/10 border border-[#5EEAD4]/25 text-[#5EEAD4] ${
                  isPlaying ? 'animate-quiet-breathe' : ''
                }`}
              >
                <EyeOff className="h-5 w-5" />
              </span>
            </div>

            <p className="text-sm sm:text-base font-semibold text-slate-100 tracking-tight">
              Nothing worth your eyes. I&apos;ll tap you.
            </p>

            <div className="mt-2 flex items-center justify-center gap-2 text-xs text-slate-400">
              <span className="font-mono-num text-[#5EEAD4] font-semibold">
                Tension {Math.round(tension)}
              </span>
              <span className="text-slate-600">/</span>
              <span className="font-mono-num">{threshold} threshold</span>
            </div>

            <div className="mt-2.5 text-[11px] font-mono-num text-slate-400 truncate">
              {describeQuietBall(currentBall)}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
