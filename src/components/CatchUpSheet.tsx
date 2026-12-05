import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import type { AiMatchState, Language, UserPrefs } from '../types';
import { requestAiNarration } from '../lib/aiClient';

interface CatchUpSheetProps {
  matchId: string;
  ballIndex: number;
  matchState: AiMatchState;
  prefs: UserPrefs;
  onChangeLanguage: (lang: Language) => void;
  onClose: () => void;
}

const LANGUAGES: Language[] = ['English', 'Hinglish', 'Hindi'];

export function CatchUpSheet({
  matchId,
  ballIndex,
  matchState,
  prefs,
  onChangeLanguage,
  onClose,
}: CatchUpSheetProps) {
  const [text, setText] = useState<string>('');
  const [source, setSource] = useState<'cache' | 'gemini' | 'fallback'>('cache');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    requestAiNarration({
      task: 'catchup',
      matchId,
      ballIndex,
      language: prefs.language,
      prefs,
      matchState,
    })
      .then((res) => {
        if (cancelled) return;
        setText(res.text);
        setSource(res.source);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError('Could not load catch-up story right now.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchId, ballIndex, prefs, matchState, retryNonce]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Catch me up"
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-white/12 bg-[#10141E] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#C8FF00]/15 text-[#C8FF00]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Catch Me Up</h2>
              <p className="text-[11px] font-mono-num text-slate-400">
                {matchState.overBall} ov · {matchState.score} · {matchState.runsNeeded} off {matchState.ballsLeft}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close catch me up"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Language toggle */}
        <div
          role="group"
          aria-label="Language"
          className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#171D2B] p-1 border border-white/8 mb-4"
        >
          {LANGUAGES.map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => onChangeLanguage(lang)}
              className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
                prefs.language === lang
                  ? 'bg-[#C8FF00] text-[#07090E]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {lang}
            </button>
          ))}
        </div>

        {/* Story card */}
        <div className="min-h-[112px] rounded-2xl border border-white/10 bg-[#0A0E16] p-4 flex flex-col justify-center">
          {loading ? (
            <div className="flex items-center justify-center gap-2 text-xs text-slate-400 py-4">
              <Loader2 className="h-4 w-4 animate-spin text-[#C8FF00]" />
              <span>Summarizing the chase in {prefs.language}...</span>
            </div>
          ) : error ? (
            <div className="text-center space-y-2 py-2">
              <p className="text-xs text-rose-300">{error}</p>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : (
            <p className="text-sm sm:text-[15px] leading-relaxed text-slate-100">
              {text}
            </p>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
          <span>
            Grounded strictly in verified ball state
          </span>
          <span className="font-mono-num px-2 py-0.5 rounded bg-white/8 text-slate-300">
            {source === 'gemini' ? 'Gemini Flash' : 'Grounded Instant'}
          </span>
        </div>
      </motion.div>
    </div>
  );
}
