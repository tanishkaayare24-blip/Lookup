import { FastForward, Pause, Play, RotateCcw, Sparkles, X } from 'lucide-react';

export type ReplaySpeed = 1 | 5 | 20;

interface ReplayControlsProps {
  isPlaying: boolean;
  isComplete: boolean;
  speed: ReplaySpeed;
  currentIndex: number;
  totalDeliveries: number;
  nextMomentDelta: number | null;
  showHint: boolean;
  onDismissHint: () => void;
  onTogglePlay: () => void;
  onChangeSpeed: (s: ReplaySpeed) => void;
  onJumpNextMoment: () => void;
  onReset: () => void;
}

export function ReplayControls({
  isPlaying,
  isComplete,
  speed,
  currentIndex,
  totalDeliveries,
  nextMomentDelta,
  showHint,
  onDismissHint,
  onTogglePlay,
  onChangeSpeed,
  onJumpNextMoment,
  onReset,
}: ReplayControlsProps) {
  const progressPct =
    totalDeliveries > 0 ? Math.max(0, ((currentIndex + 1) / totalDeliveries) * 100) : 0;

  return (
    <section aria-label="Replay Controls" className="space-y-2.5">
      {showHint && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/8 px-3 py-2 text-xs text-[#E9FF99]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[#C8FF00] shrink-0" />
            <span>Press 20x and watch it stay quiet until it matters.</span>
          </div>
          <button
            type="button"
            onClick={onDismissHint}
            aria-label="Dismiss hint"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-white/10 bg-[#10141E] p-3 space-y-2.5">
        {/* Progress bar */}
        <div className="flex items-center gap-2.5">
          <div className="h-1.5 flex-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#C8FF00] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
            Ball {Math.max(0, currentIndex + 1)}/{totalDeliveries}
          </span>
        </div>

        {/* Main transport row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={isComplete ? onReset : onTogglePlay}
            aria-label={isComplete ? 'Replay chase' : isPlaying ? 'Pause replay' : 'Play replay'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] px-3.5 text-[#07090E] font-bold text-xs hover:brightness-105 active:scale-[0.98] transition"
          >
            {isComplete ? (
              <>
                <RotateCcw className="h-4 w-4" />
                <span>Replay</span>
              </>
            ) : isPlaying ? (
              <>
                <Pause className="h-4 w-4 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>

          {/* Speed pills */}
          <div
            role="group"
            aria-label="Replay speed"
            className="flex items-center rounded-xl bg-[#171D2B] p-1 border border-white/8"
          >
            {([1, 5, 20] as ReplaySpeed[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onChangeSpeed(s)}
                className={`min-h-[36px] px-2.5 rounded-lg font-mono-num text-xs font-semibold transition ${
                  speed === s
                    ? 'bg-white/15 text-[#C8FF00]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onReset}
            aria-label="Restart chase"
            title="Restart chase"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-white/10 bg-[#171D2B] text-slate-300 hover:text-white transition ml-auto"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        {/* Jump to next big moment */}
        <button
          type="button"
          onClick={onJumpNextMoment}
          disabled={nextMomentDelta === null}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#171D2B]/90 px-3 text-xs font-semibold text-slate-200 hover:border-[#C8FF00]/50 hover:text-white disabled:opacity-45 disabled:pointer-events-none transition"
        >
          <FastForward className="h-4 w-4 text-[#C8FF00]" />
          {nextMomentDelta !== null ? (
            <span>
              Jump to next big moment{' '}
              <span className="font-mono-num text-slate-400">
                (+{nextMomentDelta} ball{nextMomentDelta === 1 ? '' : 's'})
              </span>
            </span>
          ) : (
            <span>No more alerts ahead in this mode</span>
          )}
        </button>
      </div>
    </section>
  );
}
