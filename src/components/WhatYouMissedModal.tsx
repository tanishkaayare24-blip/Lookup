import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { toPng } from 'html-to-image';
import { Check, Download, Share2, Trophy, X } from 'lucide-react';
import type { AlertEvent, Delivery, MatchData, TensionEvaluation, UserPrefs } from '../types';
import { MODE_CONFIG, formatReasonLabel } from '../lib/tensionEngine';
import { buildAiMatchState, requestAiNarration } from '../lib/aiClient';

interface WhatYouMissedModalProps {
  match: MatchData;
  currentIndex: number;
  timeline: TensionEvaluation[];
  triggeredAlerts: AlertEvent[];
  prefs: UserPrefs;
  onClose: () => void;
}

interface TopMoment {
  ball: Delivery;
  evalItem: TensionEvaluation;
  story: string;
}

export function WhatYouMissedModal({
  match,
  currentIndex,
  timeline,
  triggeredAlerts,
  prefs,
  onClose,
}: WhatYouMissedModalProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [stories, setStories] = useState<Record<number, string>>({});
  const [exportStatus, setExportStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const seenUpper = currentIndex >= 0 ? currentIndex + 1 : 0;

  const topMoments: TopMoment[] = useMemo(() => {
    if (seenUpper === 0) return [];
    const slice = timeline.slice(0, seenUpper);
    const ranked = [...slice]
      .sort((a, b) => b.tension - a.tension)
      .slice(0, 5)
      .sort((a, b) => a.ballIndex - b.ballIndex);

    return ranked.map((ev) => {
      const ball = match.deliveries[ev.ballIndex];
      const existingAlert = triggeredAlerts.find((a) => a.ballIndex === ev.ballIndex);
      const fallbackDesc = ball.wicket
        ? `${ball.wicket.playerOut} out (${ball.wicket.kind}) — ${ball.runsNeeded} needed off ${ball.ballsLeft}.`
        : `${ball.batter} scores ${ball.runsTotal} off ${ball.bowler} (${ball.runsNeeded} off ${ball.ballsLeft}).`;
      return {
        ball,
        evalItem: ev,
        story: stories[ev.ballIndex] ?? existingAlert?.aiLine ?? fallbackDesc,
      };
    });
  }, [timeline, seenUpper, match.deliveries, triggeredAlerts, stories]);

  useEffect(() => {
    let cancelled = false;
    const loadStories = async () => {
      for (const m of topMoments) {
        const existing = triggeredAlerts.find((a) => a.ballIndex === m.ball.index);
        if (existing) continue;
        const aiState = buildAiMatchState(
          match,
          match.deliveries.slice(0, m.ball.index + 1),
          m.ball,
          m.evalItem.tension
        );
        const res = await requestAiNarration({
          task: 'alert',
          matchId: match.id,
          ballIndex: m.ball.index,
          language: prefs.language,
          prefs,
          matchState: aiState,
          reasonCode: m.evalItem.reasonCode,
        });
        if (!cancelled) {
          setStories((prev) => ({ ...prev, [m.ball.index]: res.text }));
        }
      }
    };
    void loadStories();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id, seenUpper, prefs.language]);

  const peakTension = useMemo(() => {
    const vals = timeline.slice(0, seenUpper).map((t) => t.tension);
    return vals.length ? Math.round(Math.max(...vals)) : 0;
  }, [timeline, seenUpper]);

  const handleDownloadCard = async () => {
    if (!cardRef.current) return;
    setExportStatus('saving');
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#07090E',
      });
      const link = document.createElement('a');
      link.download = `lookup-${match.teams.chasing.short}-vs-${match.teams.bowling.short}.png`;
      link.href = dataUrl;
      link.click();
      setExportStatus('saved');
      setTimeout(() => setExportStatus('idle'), 2500);
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 2500);
    }
  };

  const handleShareText = async () => {
    const msg = `I looked up at the right time: ${triggeredAlerts.length} LookUp taps during ${match.teams.chasing.short} vs ${match.teams.bowling.short} (${MODE_CONFIG[prefs.mode].label} mode, peak tension ${peakTension}/100).`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'LookUp Match Recap', text: msg });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(msg);
      setExportStatus('saved');
      setTimeout(() => setExportStatus('idle'), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="What you missed summary"
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-white/12 bg-[#10141E] p-5 shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#C8FF00] text-[#07090E]">
              <Trophy className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">What You Missed</h2>
              <p className="text-xs text-slate-400">
                Top 5 moments ranked by deterministic tension
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close summary"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Shareable Card (rendered via html-to-image) */}
        <div
          ref={cardRef}
          className="rounded-2xl border border-[#C8FF00]/35 bg-gradient-to-br from-[#0F1624] via-[#090D15] to-[#11190A] p-4 mb-4"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#C8FF00]" />
              <span className="font-display text-lg font-extrabold tracking-wider uppercase text-white">
                LookUp
              </span>
            </div>
            <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
              {MODE_CONFIG[prefs.mode].label} Mode
            </span>
          </div>

          <p className="font-display text-2xl font-extrabold text-[#C8FF00] leading-tight">
            &ldquo;I looked up at the right time.&rdquo;
          </p>
          <p className="text-xs text-slate-300 mt-1">
            {match.teams.chasing.short} vs {match.teams.bowling.short} · {match.season} ·{' '}
            {currentIndex >= match.deliveries.length - 1 ? match.resultText : 'Live Chase'}
          </p>

          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/10 text-center">
            <div>
              <div className="font-display text-2xl font-extrabold text-white">
                {triggeredAlerts.length}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Alerts Fired
              </div>
            </div>
            <div>
              <div className="font-display text-2xl font-extrabold text-[#C8FF00]">
                {peakTension}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Peak Tension
              </div>
            </div>
            <div>
              <div className="font-display text-2xl font-extrabold text-[#5EEAD4]">
                {Math.max(0, seenUpper - triggeredAlerts.length)}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Balls Skipped
              </div>
            </div>
          </div>
        </div>

        {/* Share buttons */}
        <div className="flex gap-2 mb-5">
          <button
            type="button"
            onClick={() => void handleDownloadCard()}
            disabled={exportStatus === 'saving'}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#07090E] hover:brightness-105 transition"
          >
            {exportStatus === 'saved' ? (
              <>
                <Check className="h-4 w-4" /> Saved PNG!
              </>
            ) : (
              <>
                <Download className="h-4 w-4" /> Save Share Card
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleShareText()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#171D2B] px-4 text-xs font-semibold text-white hover:border-white/25 transition"
          >
            <Share2 className="h-4 w-4" /> Share
          </button>
        </div>

        {/* Top 5 moments list */}
        <div className="space-y-2.5">
          {topMoments.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#0A0E16] p-6 text-center text-xs text-slate-400">
              No balls bowled yet. Press <strong className="text-white">Play</strong> or{' '}
              <strong className="text-[#C8FF00]">20x</strong> to start the chase — LookUp will rank
              the top 5 moments here as they unfold.
            </div>
          ) : (
            topMoments.map((m, idx) => {
              const wpBefore = Math.round(m.ball.winProbBefore * 100);
              const wpAfter = Math.round(m.ball.winProbAfter * 100);
              return (
                <div
                  key={m.ball.index}
                  className="rounded-2xl border border-white/10 bg-[#0A0E16] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-[#C8FF00]">
                        #{idx + 1}
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-white">
                        {m.ball.overBall} ov
                      </span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                        {formatReasonLabel(m.evalItem.reasonCode)}
                      </span>
                    </div>
                    <div className="font-mono-num text-xs text-slate-300">
                      {wpBefore}% &rarr;{' '}
                      <span className={wpAfter >= wpBefore ? 'text-[#C8FF00]' : 'text-rose-400'}>
                        {wpAfter}%
                      </span>
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-snug">
                    {m.story}
                  </p>
                  <div className="mt-1.5 text-[11px] font-mono-num text-slate-500">
                    Tension {Math.round(m.evalItem.tension)}/100 · Score {m.ball.runningScore}/
                    {m.ball.wicketsLost}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </motion.div>
    </div>
  );
}
