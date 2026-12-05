import { motion } from 'framer-motion';
import { Cpu, Gauge, ShieldCheck, X } from 'lucide-react';
import type { WinProbModel } from '../types';

interface HowItWorksSheetProps {
  model: WinProbModel | null;
  onClose: () => void;
}

export function HowItWorksSheet({ model, onClose }: HowItWorksSheetProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="How LookUp works"
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-white/12 bg-[#10141E] p-5 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white">How LookUp Works</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close How LookUp Works"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 text-xs leading-relaxed text-slate-300">
          <div className="rounded-2xl border border-white/10 bg-[#0A0E16] p-3.5">
            <div className="flex items-center gap-2 font-semibold text-white mb-1">
              <Cpu className="h-4 w-4 text-[#C8FF00]" />
              1. Real IPL Win-Probability Model
            </div>
            <p>
              Trained at build time on Cricsheet ball-by-ball IPL second-innings chases using L2
              logistic regression across{' '}
              <span className="font-mono-num text-white">
                {model?.metrics.matchesTrained.toLocaleString() ?? '1,185'} matches
              </span>{' '}
              and{' '}
              <span className="font-mono-num text-white">
                {model?.metrics.deliveriesTrained.toLocaleString() ?? '137,887'} deliveries
              </span>{' '}
              ({Math.round((model?.metrics.valAccuracy ?? 0.787) * 1000) / 10}% validation accuracy).
              Inputs: runs needed, balls left, wickets lost, RRR, and CRR. Coefficients run locally
              in your browser with zero backend.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0A0E16] p-3.5">
            <div className="flex items-center gap-2 font-semibold text-white mb-1">
              <Gauge className="h-4 w-4 text-[#5EEAD4]" />
              2. Deterministic Tension Engine (0–100)
            </div>
            <p>
              Every ball gets a deterministic score combining{' '}
              <strong className="text-white">Win-Prob Swing</strong>,{' '}
              <strong className="text-white">Match Closeness</strong> (weighted higher in the final
              5 overs), and <strong className="text-white">Personal Stake</strong> (your 3 chosen
              players, 50/100 milestones, hat-trick threats). Modes set the noise floor: Full Sweat
              &ge; 40, Casual &ge; 65, Ghost &ge; 85, with a strict 3-ball cooldown so alerts never
              stack.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0A0E16] p-3.5">
            <div className="flex items-center gap-2 font-semibold text-white mb-1">
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              3. AI Only Narrates — Never Computes
            </div>
            <p>
              Gemini Flash receives only verified ball facts and your stake to write crisp alerts
              (&le;18 words), 3-sentence catch-ups, and Q&amp;A answers in English, Hinglish, or
              Hindi. Key alert lines are pre-cached at build time so the replay never stalls.
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
