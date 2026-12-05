import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import type { Delivery, MatchData } from '../types';

interface ScoreboardCardProps {
  match: MatchData;
  currentBall: Delivery | null;
  myPlayers: string[];
  supportedTeam: string;
}

export function ScoreboardCard({
  match,
  currentBall,
  myPlayers,
  supportedTeam,
}: ScoreboardCardProps) {
  const chasing = match.teams.chasing;
  const bowling = match.teams.bowling;
  const mySet = new Set(myPlayers);

  const score = currentBall ? `${currentBall.runningScore}/${currentBall.wicketsLost}` : '0/0';
  const overs = currentBall ? currentBall.overBall : '0.0';
  const runsNeeded = currentBall ? currentBall.runsNeeded : match.target;
  const ballsLeft = currentBall ? currentBall.ballsLeft : 120;
  const rrr = currentBall ? currentBall.rrr.toFixed(2) : (match.target / 20).toFixed(2);
  const crr = currentBall ? currentBall.crr.toFixed(2) : '0.00';

  const wpAfter = currentBall ? currentBall.winProbAfter : match.initialWinProb;
  const wpPct = Math.round(wpAfter * 100);
  const bwPct = 100 - wpPct;
  const swingPct = currentBall ? Math.round(currentBall.swing * 1000) / 10 : 0;

  const batterName = currentBall?.batter ?? match.squads[chasing.name]?.[0] ?? '—';
  const nonStrikerName = currentBall?.nonStriker ?? match.squads[chasing.name]?.[1] ?? '—';
  const bowlerName = currentBall?.bowler ?? match.squads[bowling.name]?.[0] ?? '—';

  return (
    <section
      aria-label="Live Scoreboard"
      className="rounded-2xl border border-white/10 bg-[#10141E] p-3.5 sm:p-4 shadow-lg"
    >
      {/* Top match line */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-2">
        <span className="truncate font-medium">
          {match.season} IPL · {match.city || match.venue}
        </span>
        <span className="font-mono-num shrink-0 text-slate-300">
          {match.firstInnings.teamShort} {match.firstInnings.runs}/{match.firstInnings.wickets}
        </span>
      </div>

      {/* Main score + equation */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <span
            className="px-2 py-0.5 rounded-md font-display text-sm font-extrabold tracking-wide text-[#07090E]"
            style={{ backgroundColor: chasing.color }}
          >
            {chasing.short}
          </span>
          <span className="font-display text-4xl sm:text-[42px] font-extrabold leading-none tracking-tight text-white">
            {score}
          </span>
          <span className="font-mono-num text-xs text-slate-400">
            ({overs}/20)
          </span>
        </div>

        <div className="text-right">
          <div className="font-display text-lg sm:text-xl font-bold leading-none text-white">
            {runsNeeded === 0 ? (
              <span className="text-[#C8FF00]">TARGET HIT</span>
            ) : (
              <>
                Need <span className="text-[#C8FF00]">{runsNeeded}</span> off {ballsLeft}
              </>
            )}
          </div>
          <div className="font-mono-num text-[11px] text-slate-400 mt-1">
            RRR {rrr} · CRR {crr}
          </div>
        </div>
      </div>

      {/* Win Probability Bar */}
      <div className="mt-3.5">
        <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-white">{chasing.short}</span>
            {supportedTeam === chasing.name && (
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-[#C8FF00]">
                YOU
              </span>
            )}
            <span className="font-mono-num text-white">{wpPct}%</span>
            {Math.abs(swingPct) >= 2 && (
              <span
                className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded ${
                  swingPct > 0
                    ? 'bg-[#C8FF00]/15 text-[#C8FF00]'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {swingPct > 0 ? `+${swingPct}%` : `${swingPct}%`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <span className="font-mono-num">{bwPct}%</span>
            {supportedTeam === bowling.name && (
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-[#C8FF00]">
                YOU
              </span>
            )}
            <span>{bowling.short}</span>
          </div>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10 flex">
          <motion.div
            className="h-full rounded-l-full"
            style={{ backgroundColor: chasing.color }}
            animate={{ width: `${Math.max(3, Math.min(97, wpPct))}%` }}
            transition={{ type: 'spring', stiffness: 220, damping: 28 }}
          />
          <div
            className="h-full flex-1 opacity-70"
            style={{ backgroundColor: bowling.color }}
          />
        </div>
      </div>

      {/* Active Batters & Bowler */}
      <div className="mt-3 pt-2.5 border-t border-white/8 flex items-center justify-between gap-2 text-xs text-slate-300">
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="inline-flex items-center gap-1 font-medium text-white truncate">
            {mySet.has(batterName) && (
              <Star className="h-3 w-3 fill-[#C8FF00] text-[#C8FF00] shrink-0" />
            )}
            {batterName}*
            {currentBall && (
              <span className="font-mono-num text-slate-400">
                {currentBall.batterRuns}({currentBall.batterBalls})
              </span>
            )}
          </span>
          <span className="text-slate-600">·</span>
          <span className="inline-flex items-center gap-1 text-slate-400 truncate">
            {mySet.has(nonStrikerName) && (
              <Star className="h-3 w-3 fill-[#C8FF00] text-[#C8FF00] shrink-0" />
            )}
            {nonStrikerName}
          </span>
        </div>

        <div className="inline-flex items-center gap-1 shrink-0 text-slate-300">
          {mySet.has(bowlerName) && (
            <Star className="h-3 w-3 fill-[#C8FF00] text-[#C8FF00] shrink-0" />
          )}
          <span className="truncate max-w-[110px]">{bowlerName}</span>
          {currentBall && (
            <span className="font-mono-num text-slate-400">
              {currentBall.bowlerWickets}w
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
