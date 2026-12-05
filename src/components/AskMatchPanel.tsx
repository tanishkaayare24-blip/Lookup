import { useState } from 'react';
import { Loader2, MessageCircle, Send, X } from 'lucide-react';
import type { AiMatchState, Language, UserPrefs } from '../types';
import { requestAiNarration } from '../lib/aiClient';

interface AskMatchPanelProps {
  matchId: string;
  ballIndex: number;
  matchState: AiMatchState;
  prefs: UserPrefs;
  onChangeLanguage: (lang: Language) => void;
  onClose?: () => void;
  embedded?: boolean;
}

interface ChatItem {
  id: string;
  question: string;
  answer: string;
  source: 'cache' | 'gemini' | 'fallback';
}

const SUGGESTED_CHIPS = [
  'Should I start watching?',
  'Why did that over matter?',
  "Who's winning it?",
];

export function AskMatchPanel({
  matchId,
  ballIndex,
  matchState,
  prefs,
  onChangeLanguage,
  onClose,
  embedded = false,
}: AskMatchPanelProps) {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(false);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setInput('');
    try {
      const res = await requestAiNarration({
        task: 'ask',
        matchId,
        ballIndex,
        language: prefs.language,
        prefs,
        matchState,
        question: trimmed,
      });
      setMessages((prev) => [
        ...prev.slice(-4),
        {
          id: `${Date.now()}-${Math.random()}`,
          question: trimmed,
          answer: res.text,
          source: res.source,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const body = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#C8FF00]/15 text-[#C8FF00]">
            <MessageCircle className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-white">Ask the Match</h3>
            <p className="text-[11px] text-slate-400">
              Grounded only in ball {matchState.overBall} state
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Response language"
            value={prefs.language}
            onChange={(e) => onChangeLanguage(e.target.value as Language)}
            className="min-h-[34px] rounded-lg border border-white/10 bg-[#171D2B] px-2 text-[11px] font-medium text-slate-200"
          >
            <option value="English">English</option>
            <option value="Hinglish">Hinglish</option>
            <option value="Hindi">Hindi</option>
          </select>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ask the Match"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Suggested chips */}
      <div className="flex flex-wrap gap-1.5 mb-3">
        {SUGGESTED_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={loading}
            onClick={() => void ask(chip)}
            className="min-h-[36px] rounded-full border border-white/12 bg-[#171D2B] px-3 py-1 text-xs font-medium text-slate-200 hover:border-[#C8FF00]/60 hover:text-[#C8FF00] disabled:opacity-50 transition"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Messages area */}
      <div
        className={`flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-white/8 bg-[#0A0E16] p-3 mb-3 ${
          embedded ? 'min-h-[140px] max-h-[220px]' : 'min-h-[160px] max-h-[260px]'
        }`}
      >
        {messages.length === 0 && !loading && (
          <p className="text-xs text-slate-500 text-center py-6">
            Tap a question above or ask anything about the live chase.
          </p>
        )}
        {messages.map((m) => (
          <div key={m.id} className="space-y-1">
            <div className="text-[11px] font-semibold text-[#C8FF00]">
              You: {m.question}
            </div>
            <div className="rounded-xl bg-[#141A26] p-2.5 text-xs leading-relaxed text-slate-100 border border-white/6">
              {m.answer}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C8FF00]" />
            <span>Checking live match state...</span>
          </div>
        )}
      </div>

      {/* Input form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about win prob, batter, over..."
          aria-label="Ask a question about the match"
          className="min-h-[44px] flex-1 rounded-xl border border-white/12 bg-[#171D2B] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[#C8FF00] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          aria-label="Send question"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#C8FF00] text-[#07090E] disabled:opacity-40 hover:brightness-105 transition"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );

  if (embedded) {
    return (
      <section className="rounded-2xl border border-white/10 bg-[#10141E] p-4">
        {body}
      </section>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Ask the Match"
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-white/12 bg-[#10141E] p-5 shadow-2xl"
      >
        {body}
      </div>
    </div>
  );
}
