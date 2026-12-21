import { FormEvent, useEffect, useState } from 'react';
import { Bot, Loader2, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { askFinancialAssistant } from '../services/aiApi';
import { UnauthorizedError } from '../services/apiClient';
import { formatMonthLabel } from '../utils/formatters';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AssistantDrawerProps {
  isOpen: boolean;
  monthKey: string;
  onClose: () => void;
  onUnauthorized: () => void;
}

const SUGGESTED_PROMPTS = [
  'Summarize my spending this month',
  'Where can I save ₹2,000 this month?',
  'Am I on track with my budgets?',
];

export function AssistantDrawer({
  isOpen,
  monthKey,
  onClose,
  onUnauthorized,
}: AssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function sendQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || isLoading) return;

    const msgId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const userMsg: ChatMessage = {
      id: `u_${msgId}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setError('');
    setIsLoading(true);

    try {
      const answer = await askFinancialAssistant(trimmed, monthKey);
      setInput('');
      setMessages((prev) => [
        ...prev,
        { id: `a_${msgId}`, role: 'assistant', text: answer },
      ]);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the AI assistant right now.'
      );
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-assistant-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="ai-assistant-title"
                className="text-base font-semibold text-slate-900"
              >
                AI Financial Coach
              </h2>
              <p className="text-xs text-slate-500">
                Focused on {formatMonthLabel(monthKey)} · INR (₹)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Financial Coach"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-teal-100 bg-teal-50/70 p-4 text-sm text-slate-700">
                <div className="flex items-center gap-2 font-semibold text-teal-900">
                  <Bot className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  <span>Ask anything about your spending</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  I review your spending totals, categories, and budgets to give concise, practical INR suggestions.
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Try asking
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendQuestion(prompt)}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-teal-700 hover:bg-teal-50/40"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-teal-700 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))
          )}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
              <span>Analyzing your expenses...</span>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {error}
            </p>
          )}
        </div>

        <div className="border-t border-slate-200 p-4">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about budgets, trends, or savings..."
              maxLength={500}
              disabled={isLoading}
              className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              aria-label="Send question"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Your monthly summary, account/goal/loan labels &amp; recent titles are sent to Gemini AI via our backend.</span>
          </p>
        </div>
      </div>
    </div>
  );
}
