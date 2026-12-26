import { ChangeEvent, FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Mic, MicOff, Plus, X } from 'lucide-react';
import { DatePicker } from './DatePicker';
import {
  CATEGORY_COLOR_OPTIONS,
  resolveCategoryId,
} from '../constants/categories';
import {
  parseVoiceExpense,
  prepareReceiptImageForUpload,
  scanReceiptImage,
} from '../services/aiApi';
import { UnauthorizedError } from '../services/apiClient';
import {
  ACCOUNT_TYPE_OPTIONS,
  INCOME_CATEGORIES,
} from '../constants/finance';
import {
  AccountType,
  Category,
  Expense,
  FinancialAccount,
  FinancialGoal,
  Income,
  LoanItem,
  RecurringFrequency,
  RecurringItem,
  RecurringKind,
} from '../types/expense';
import { calculateMonthlyEmi } from '../utils/analytics';
import {
  formatDisplayDate,
  formatINR,
  formatMonthLabel,
  getTodayISO,
  shiftDaysISO,
} from '../utils/formatters';

interface ModalBackdropProps {
  isOpen: boolean;
  labelledBy: string;
  maxWidthClass?: string;
  isBusy?: boolean;
  onClose: () => void;
  children: ReactNode;
}

function ModalBackdrop({
  isOpen,
  labelledBy,
  maxWidthClass = 'max-w-md',
  isBusy = false,
  onClose,
  children,
}: ModalBackdropProps) {
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div
        className={`max-h-[90vh] w-full ${maxWidthClass} overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-xl`}
      >
        {children}
      </div>
    </div>
  );
}

export interface ExpenseDraft {
  name: string;
  amount: number;
  categoryId: string;
  date?: string;
  accountId?: string | null;
}

interface ExpenseFormModalProps {
  isOpen: boolean;
  editingExpense: Expense | null;
  initialDraft?: ExpenseDraft | null;
  autoStartVoice?: boolean;
  categories: Category[];
  accounts?: FinancialAccount[];
  onClose: () => void;
  onUnauthorized?: () => void;
  onSave: (data: {
    name: string;
    amount: number;
    categoryId: string;
    date: string;
    accountId: string | null;
  }) => Promise<void>;
  onQuickAddCategory: (
    name: string,
    color: string
  ) =>
    | Promise<{ ok: boolean; category?: Category; error?: string }>
    | { ok: boolean; category?: Category; error?: string };
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const QUICK_AMOUNTS = [100, 250, 500, 1000];

export function ExpenseFormModal({
  isOpen,
  editingExpense,
  initialDraft = null,
  autoStartVoice = false,
  categories,
  accounts = [],
  onClose,
  onUnauthorized,
  onSave,
  onQuickAddCategory,
}: ExpenseFormModalProps) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 'food');
  const [date, setDate] = useState(getTodayISO());
  const [accountId, setAccountId] = useState<string>('');
  const [error, setError] = useState('');
  const [smartHint, setSmartHint] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isParsingVoice, setIsParsingVoice] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef('');
  const voiceHandledRef = useRef(false);
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_OPTIONS[0].value);
  const [newCatError, setNewCatError] = useState('');
  const [isCreatingCat, setIsCreatingCat] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const latestCategories = categoriesRef.current;
    const catMap = new Map(latestCategories.map((c) => [c.id, c]));
    if (editingExpense) {
      setName(editingExpense.name);
      setAmount(String(editingExpense.amount));
      setCategoryId(resolveCategoryId(editingExpense.categoryId, catMap));
      setDate(editingExpense.date);
      setAccountId(editingExpense.accountId ?? '');
    } else if (initialDraft) {
      setName(initialDraft.name);
      setAmount(String(initialDraft.amount));
      setCategoryId(resolveCategoryId(initialDraft.categoryId, catMap));
      setDate(initialDraft.date ?? getTodayISO());
      setAccountId(initialDraft.accountId ?? '');
    } else {
      setName('');
      setAmount('');
      setCategoryId(latestCategories[0]?.id ?? 'food');
      setDate(getTodayISO());
      setAccountId('');
    }
    setError('');
    setSmartHint('');
    setIsSubmitting(false);
    setIsScanningReceipt(false);
    setIsListening(false);
    setIsParsingVoice(false);
    setLiveTranscript('');
    transcriptRef.current = '';
    voiceHandledRef.current = false;
    setShowNewCat(false);
    setNewCatName('');
    setNewCatError('');
  }, [isOpen, editingExpense, initialDraft]);

  const stopVoiceListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
    }
  }, []);

  const submitVoiceTranscript = useCallback(
    async (spokenText: string) => {
      const cleaned = spokenText.trim();
      if (!cleaned || voiceHandledRef.current) return;
      voiceHandledRef.current = true;
      setIsParsingVoice(true);
      setError('');
      setSmartHint(`Parsing "${cleaned}" with Gemini AI...`);
      try {
        const result = await parseVoiceExpense({
          transcript: cleaned,
          categories: categoriesRef.current.map((c) => ({ id: c.id, name: c.name })),
          accounts: accountsRef.current.map((a) => ({ id: a.id, name: a.name })),
        });
        setName(result.draft.name);
        setAmount(String(result.draft.amount));
        const catMap = new Map(categoriesRef.current.map((c) => [c.id, c]));
        setCategoryId(resolveCategoryId(result.draft.categoryId, catMap));
        if (result.draft.date) {
          setDate(result.draft.date);
        }
        if (result.draft.accountId) {
          setAccountId(result.draft.accountId);
        }
        setSmartHint(
          `Heard: "${cleaned}" — ${result.note || 'Review details before saving.'}`
        );
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          onUnauthorized?.();
          return;
        }
        setSmartHint('');
        setError(
          err instanceof Error
            ? err.message
            : 'Could not parse voice expense.'
        );
      } finally {
        setIsParsingVoice(false);
        setLiveTranscript('');
      }
    },
    [onUnauthorized]
  );

  const startVoiceListening = useCallback(() => {
    if (isListening || isParsingVoice || isScanningReceipt || isSubmitting) {
      return;
    }
    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (!SpeechRecognitionCtor) {
      setError(
        'Voice input is not supported in this browser. Try Chrome, Edge, or Safari, or enter details manually.'
      );
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    transcriptRef.current = '';
    voiceHandledRef.current = false;
    setError('');
    setSmartHint('');
    setLiveTranscript('');
    setIsListening(true);

    recognition.onresult = (event) => {
      let combined = '';
      let hasFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        combined += res[0]?.transcript ?? '';
        if (res.isFinal) {
          hasFinal = true;
        }
      }
      const trimmed = combined.trim();
      transcriptRef.current = trimmed;
      setLiveTranscript(trimmed);
      if (hasFinal && trimmed) {
        recognition.stop();
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      recognitionRef.current = null;
      const code = event.error ?? '';
      if (code === 'aborted') return;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setError(
          'Microphone access was denied. Please allow microphone permission in your browser.'
        );
      } else if (code === 'no-speech') {
        setError('No speech detected. Please tap Speak Expense and try again.');
      } else {
        setError('Voice recognition encountered an error. Please try again.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      const finalSpoken = transcriptRef.current.trim();
      if (finalSpoken && !voiceHandledRef.current) {
        void submitVoiceTranscript(finalSpoken);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setError('Could not start microphone. Please try again.');
    }
  }, [
    isListening,
    isParsingVoice,
    isScanningReceipt,
    isSubmitting,
    submitVoiceTranscript,
  ]);

  useEffect(() => {
    if (!isOpen) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }
      return;
    }
    if (autoStartVoice && !editingExpense) {
      startVoiceListening();
    }
  }, [isOpen, autoStartVoice, editingExpense, startVoiceListening]);

  if (!isOpen) return null;

  async function handleReceiptFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isScanningReceipt) return;

    setIsScanningReceipt(true);
    setError('');
    setSmartHint('Scanning receipt with Gemini AI...');
    try {
      const prepared = await prepareReceiptImageForUpload(file);
      const result = await scanReceiptImage({
        ...prepared,
        categories: categories.map((c) => ({ id: c.id, name: c.name })),
      });
      setName(result.draft.name);
      setAmount(String(result.draft.amount));
      const catMap = new Map(categoriesRef.current.map((c) => [c.id, c]));
      setCategoryId(resolveCategoryId(result.draft.categoryId, catMap));
      if (result.draft.date) {
        setDate(result.draft.date);
      }
      setSmartHint(result.note || 'Receipt extracted. Review details before saving.');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setSmartHint('');
      setError(
        err instanceof Error ? err.message : 'Could not scan receipt image.'
      );
    } finally {
      setIsScanningReceipt(false);
    }
  }

  async function handleCreateQuickCategory() {
    if (isCreatingCat) return;
    setIsCreatingCat(true);
    try {
      const result = await onQuickAddCategory(newCatName, newCatColor);
      if (!result.ok || !result.category) {
        setNewCatError(result.error ?? 'Please enter a valid category name.');
        return;
      }
      setCategoryId(result.category.id);
      setNewCatName('');
      setNewCatError('');
      setShowNewCat(false);
    } finally {
      setIsCreatingCat(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting || isScanningReceipt) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter an expense name (for example: Lunch or Bus Ticket).');
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Please enter an amount greater than ₹0.');
      return;
    }

    if (!date) {
      setError('Please choose a valid expense date.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      await onSave({
        name: trimmedName,
        amount: Math.round(numericAmount * 100) / 100,
        categoryId,
        date,
        accountId: accountId || null,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save expense to the database. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const todayISO = getTodayISO();
  const yesterdayISO = shiftDaysISO(todayISO, -1);

  return (
      <ModalBackdrop
      isOpen={isOpen}
      labelledBy="expense-modal-title"
      maxWidthClass="max-w-lg"
      isBusy={isSubmitting || isScanningReceipt || isParsingVoice}
      onClose={() => {
        if (isListening) stopVoiceListening();
        onClose();
      }}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2
            id="expense-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {editingExpense
              ? 'Edit Expense'
              : initialDraft
                ? 'Log Expense Again'
                : 'Add Daily Expense'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            All amounts are recorded in Indian Rupees (₹)
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (isListening) stopVoiceListening();
            onClose();
          }}
          disabled={isSubmitting || isScanningReceipt || isParsingVoice}
          aria-label="Close expense dialog"
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        {!editingExpense && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleReceiptFileChange(e)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isScanningReceipt || isSubmitting || isListening || isParsingVoice}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50"
              >
                {isScanningReceipt ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                )}
                <span>{isScanningReceipt ? 'Scanning...' : 'Scan Receipt'}</span>
              </button>

              <button
                type="button"
                onClick={isListening ? stopVoiceListening : startVoiceListening}
                disabled={isScanningReceipt || isSubmitting || isParsingVoice}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:opacity-50 ${
                  isListening
                    ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                {isParsingVoice ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
                ) : isListening ? (
                  <MicOff className="h-3.5 w-3.5 animate-pulse text-red-600" aria-hidden="true" />
                ) : (
                  <Mic className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                )}
                <span>
                  {isParsingVoice
                    ? 'Parsing Voice...'
                    : isListening
                      ? 'Stop Listening'
                      : 'Speak Expense'}
                </span>
              </button>
            </div>

            {isListening && (
              <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-900">
                <div className="flex items-center gap-2 font-medium">
                  <span className="h-2 w-2 animate-ping rounded-full bg-red-600" />
                  <span>
                    Listening... Say something like &ldquo;Lunch 250 rupees today&rdquo;
                  </span>
                </div>
                {liveTranscript && (
                  <p className="mt-1 italic text-slate-700">
                    &ldquo;{liveTranscript}&rdquo;
                  </p>
                )}
              </div>
            )}

            {smartHint && (
              <p className="rounded-lg border border-teal-100 bg-teal-50/70 px-3 py-1.5 text-xs text-teal-900">
                {smartHint}
              </p>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="expense-name-input"
            className="block text-xs font-medium text-slate-700"
          >
            Expense Name
          </label>
          <input
            id="expense-name-input"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g., Morning Groceries, Metro Card, Electricity Bill"
            maxLength={80}
            autoFocus
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="expense-amount-input"
              className="block text-xs font-medium text-slate-700"
            >
              Amount (INR)
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-slate-500"
              >
                ₹
              </span>
              <input
                id="expense-amount-input"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (error) setError('');
                }}
                placeholder="0"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3.5 font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>
            {!editingExpense && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_AMOUNTS.map((presetAmt) => (
                  <button
                    key={presetAmt}
                    type="button"
                    onClick={() => {
                      setAmount(String(presetAmt));
                      if (error) setError('');
                    }}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors tabular-nums ${
                      amount === String(presetAmt)
                        ? 'border-teal-700 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    ₹{presetAmt}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="expense-date-input"
                className="block text-xs font-medium text-slate-700"
              >
                Date
              </label>
              <div className="flex items-center gap-2 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setDate(todayISO);
                    if (error) setError('');
                  }}
                  className={
                    date === todayISO
                      ? 'text-teal-800 underline'
                      : 'text-slate-500 hover:text-slate-900'
                  }
                >
                  Today
                </button>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDate(yesterdayISO);
                    if (error) setError('');
                  }}
                  className={
                    date === yesterdayISO
                      ? 'text-teal-800 underline'
                      : 'text-slate-500 hover:text-slate-900'
                  }
                >
                  Yesterday
                </button>
              </div>
            </div>
            <DatePicker
              id="expense-date-input"
              value={date}
              onChange={(next) => {
                setDate(next);
                if (error) setError('');
              }}
              ariaLabel="Expense Date"
              className="mt-1.5 h-11 rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/15"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="expense-category-select"
              className="block text-xs font-medium text-slate-700"
            >
              Category
            </label>
            <button
              type="button"
              onClick={() => {
                setShowNewCat((prev) => !prev);
                setNewCatError('');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:text-teal-900"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showNewCat ? 'Cancel New Category' : 'New Category'}</span>
            </button>
          </div>

          <select
            id="expense-category-select"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          {showNewCat && (
            <div className="mt-3 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-700">
                Create a custom category
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => {
                    setNewCatName(e.target.value);
                    if (newCatError) setNewCatError('');
                  }}
                  placeholder="Category name (e.g., Rent)"
                  maxLength={40}
                  className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCreateQuickCategory()}
                  disabled={isCreatingCat}
                  className="h-9 shrink-0 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {isCreatingCat ? 'Saving...' : 'Create & Select'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_COLOR_OPTIONS.slice(0, 8).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setNewCatColor(opt.value)}
                    aria-label={`Color ${opt.label}`}
                    className={`h-5 w-5 rounded ${
                      newCatColor === opt.value
                        ? 'ring-2 ring-slate-900 ring-offset-1'
                        : ''
                    }`}
                    style={{ backgroundColor: opt.value }}
                  />
                ))}
              </div>
              {newCatError && (
                <p className="text-xs font-medium text-red-700">{newCatError}</p>
              )}
            </div>
          )}
        </div>

        {accounts.length > 0 && (
          <div>
            <label
              htmlFor="expense-account-select"
              className="block text-xs font-medium text-slate-700"
            >
              Paid From Account / Card (Optional)
            </label>
            <select
              id="expense-account-select"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="">Not linked to an account</option>
              {accounts.map((acc) => {
                const typeLabel =
                  ACCOUNT_TYPE_OPTIONS.find((t) => t.id === acc.accountType)
                    ?.shortLabel ?? acc.accountType;
                return (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({typeLabel})
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting || isScanningReceipt}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isScanningReceipt}
            className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
          >
            {isSubmitting
              ? 'Saving...'
              : editingExpense
                ? 'Save Changes'
                : 'Save Expense'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

interface BudgetModalProps {
  isOpen: boolean;
  monthKey: string;
  currentBudget: number | null;
  categoryName?: string | null;
  onClose: () => void;
  onSaveBudget: (amount: number) => Promise<void> | void;
  onRemoveBudget?: () => Promise<void> | void;
}

export function BudgetModal({
  isOpen,
  monthKey,
  currentBudget,
  categoryName = null,
  onClose,
  onSaveBudget,
  onRemoveBudget,
}: BudgetModalProps) {
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAmount(currentBudget ? String(currentBudget) : '');
    setError('');
    setIsSaving(false);
  }, [isOpen, currentBudget]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    const numeric = Number(amount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError('Please enter a budget greater than ₹0.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      await onSaveBudget(Math.round(numeric * 100) / 100);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save budget right now.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemove() {
    if (!onRemoveBudget || isSaving) return;
    setIsSaving(true);
    setError('');
    try {
      await onRemoveBudget();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to remove budget right now.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  const modalTitle = categoryName
    ? `${categoryName} Budget`
    : 'Monthly Budget';

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="budget-modal-title"
      isBusy={isSaving}
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2
            id="budget-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {modalTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {categoryName
              ? `Category spending limit for ${formatMonthLabel(monthKey)}`
              : `Target spending limit for ${formatMonthLabel(monthKey)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSaving}
          aria-label="Close budget dialog"
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="budget-amount-input"
            className="block text-xs font-medium text-slate-700"
          >
            {categoryName ? `${categoryName} Limit (INR)` : 'Monthly Budget Amount (INR)'}
          </label>
          <div className="relative mt-1.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-slate-500"
            >
              ₹
            </span>
            <input
              id="budget-amount-input"
              type="number"
              step="0.01"
              min="1"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (error) setError('');
              }}
              placeholder={categoryName ? 'e.g., 5000' : 'e.g., 25000'}
              autoFocus
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3.5 font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Synced to your Supabase account. Alerts trigger at 80% and 100%.
          </p>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          {currentBudget && onRemoveBudget ? (
            <button
              type="button"
              onClick={() => void handleRemove()}
              disabled={isSaving}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
            >
              Remove
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              {isSaving ? 'Saving...' : 'Save Budget'}
            </button>
          </div>
        </div>
      </form>
    </ModalBackdrop>
  );
}

interface DeleteConfirmModalProps {
  expense: Expense | null;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function DeleteConfirmModal({
  expense,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setIsDeleting(false);
    setError('');
  }, [expense]);

  if (!expense) return null;

  async function handleConfirmClick() {
    if (isDeleting) return;
    setIsDeleting(true);
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to delete expense from the database. Please try again.'
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={Boolean(expense)}
      labelledBy="delete-modal-title"
      isBusy={isDeleting}
      onClose={onCancel}
    >
      <h2
        id="delete-modal-title"
        className="text-lg font-semibold text-slate-900"
      >
        Delete Expense?
      </h2>
      <p className="mt-2 text-sm text-slate-600">
        Are you sure you want to delete{' '}
        <strong className="font-semibold text-slate-900">
          {expense.name}
        </strong>{' '}
        (<span className="font-mono tabular-nums">{formatINR(expense.amount)}</span>{' '}
        on {formatDisplayDate(expense.date)})? This cannot be undone.
      </p>

      {error && (
        <p role="alert" className="mt-3 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={isDeleting}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleConfirmClick}
          disabled={isDeleting}
          className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60 whitespace-nowrap"
        >
          {isDeleting ? 'Deleting...' : 'Delete Expense'}
        </button>
      </div>
    </ModalBackdrop>
  );
}

interface BalanceModalProps {
  isOpen: boolean;
  currentBalance: number | null;
  onClose: () => void;
  onSaveBalance: (amount: number | null) => Promise<void> | void;
}

export function BalanceModal({
  isOpen,
  currentBalance,
  onClose,
  onSaveBalance,
}: BalanceModalProps) {
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAmount(currentBalance !== null ? String(currentBalance) : '');
    setError('');
    setIsSaving(false);
  }, [isOpen, currentBalance]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    const trimmed = amount.trim();
    let nextValue: number | null = null;
    if (trimmed) {
      const numeric = Number(trimmed);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setError('Please enter a valid non-negative amount in INR.');
        return;
      }
      nextValue = Math.round(numeric * 100) / 100;
    }

    setIsSaving(true);
    setError('');
    try {
      await onSaveBalance(nextValue);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save balance to Supabase.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleClear() {
    if (isSaving) return;
    setIsSaving(true);
    setError('');
    try {
      await onSaveBalance(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not clear balance in Supabase.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="balance-modal-title"
      isBusy={isSaving}
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2
            id="balance-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            Opening Balance / Allocation
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Set your starting funds or monthly allowance in INR to track remaining balance
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSaving}
          aria-label="Close balance dialog"
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="balance-amount-input"
            className="block text-xs font-medium text-slate-700"
          >
            Total Available Funds (INR)
          </label>
          <div className="relative mt-1.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-slate-500"
            >
              ₹
            </span>
            <input
              id="balance-amount-input"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., 100000"
              autoFocus
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3.5 font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Synced to your Supabase account. Leave blank to clear.
          </p>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          {currentBalance !== null ? (
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={isSaving}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
            >
              Clear Balance
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              {isSaving ? 'Saving...' : 'Save Balance'}
            </button>
          </div>
        </div>
      </form>
    </ModalBackdrop>
  );
}

interface AccountFormModalProps {
  isOpen: boolean;
  editingAccount: FinancialAccount | null;
  onClose: () => void;
  onSave: (data: {
    name: string;
    accountType: AccountType;
    openingBalance: number;
    creditLimit: number | null;
    billingDay: number | null;
    dueDay: number | null;
  }) => Promise<void>;
}

export function AccountFormModal({
  isOpen,
  editingAccount,
  onClose,
  onSave,
}: AccountFormModalProps) {
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('bank');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [creditLimit, setCreditLimit] = useState('');
  const [billingDay, setBillingDay] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingAccount) {
      setName(editingAccount.name);
      setAccountType(editingAccount.accountType);
      setOpeningBalance(String(editingAccount.openingBalance));
      setCreditLimit(
        editingAccount.creditLimit !== null
          ? String(editingAccount.creditLimit)
          : ''
      );
      setBillingDay(
        editingAccount.billingDay !== null
          ? String(editingAccount.billingDay)
          : ''
      );
      setDueDay(
        editingAccount.dueDay !== null ? String(editingAccount.dueDay) : ''
      );
    } else {
      setName('');
      setAccountType('bank');
      setOpeningBalance('0');
      setCreditLimit('');
      setBillingDay('');
      setDueDay('');
    }
    setError('');
    setIsSubmitting(false);
  }, [isOpen, editingAccount]);

  if (!isOpen) return null;

  const isCard = accountType === 'credit_card';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter an account or card name.');
      return;
    }

    const numericOpening =
      openingBalance.trim() === '' ? 0 : Number(openingBalance);
    if (!Number.isFinite(numericOpening)) {
      setError('Opening balance must be a valid number.');
      return;
    }
    if (isCard && numericOpening < 0) {
      setError('Starting unpaid card balance cannot be negative.');
      return;
    }

    let parsedLimit: number | null = null;
    let parsedBillingDay: number | null = null;
    let parsedDueDay: number | null = null;

    if (isCard) {
      if (creditLimit.trim() !== '') {
        const limitNum = Number(creditLimit);
        if (!Number.isFinite(limitNum) || limitNum < 0) {
          setError('Credit limit must be ₹0 or greater.');
          return;
        }
        parsedLimit = Math.round(limitNum * 100) / 100;
      }

      if (billingDay.trim() !== '') {
        const bDay = Number(billingDay);
        if (!Number.isInteger(bDay) || bDay < 1 || bDay > 31) {
          setError('Billing day must be between 1 and 31.');
          return;
        }
        parsedBillingDay = bDay;
      }

      if (dueDay.trim() !== '') {
        const dDay = Number(dueDay);
        if (!Number.isInteger(dDay) || dDay < 1 || dDay > 31) {
          setError('Payment due day must be between 1 and 31.');
          return;
        }
        parsedDueDay = dDay;
      }
    }

    setIsSubmitting(true);
    setError('');
    try {
      await onSave({
        name: trimmed,
        accountType,
        openingBalance: Math.round(numericOpening * 100) / 100,
        creditLimit: parsedLimit,
        billingDay: parsedBillingDay,
        dueDay: parsedDueDay,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save account details. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="account-modal-title"
      maxWidthClass="max-w-lg"
      isBusy={isSubmitting}
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2
            id="account-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {editingAccount ? 'Edit Financial Account' : 'Add Account or Card'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Track bank balances, cash, UPI wallets, or credit card limits
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close account dialog"
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <span className="block text-xs font-medium text-slate-700">
            Account Type
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {ACCOUNT_TYPE_OPTIONS.map((opt) => {
              const selected = accountType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAccountType(opt.id);
                    if (error) setError('');
                  }}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    selected
                      ? 'border-teal-700 bg-teal-50/70 text-teal-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="account-name-input"
              className="block text-xs font-medium text-slate-700"
            >
              {isCard ? 'Credit Card Name' : 'Account Name'}
            </label>
            <input
              id="account-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder={
                isCard
                  ? 'e.g., HDFC Millennia Card'
                  : 'e.g., SBI Savings, Paytm Wallet'
              }
              maxLength={80}
              autoFocus
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
          </div>

          <div>
            <label
              htmlFor="account-opening-input"
              className="block text-xs font-medium text-slate-700"
            >
              {isCard ? 'Initial Unpaid Due (INR)' : 'Opening Balance (INR)'}
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-slate-500"
              >
                ₹
              </span>
              <input
                id="account-opening-input"
                type="number"
                step="0.01"
                min={isCard ? '0' : undefined}
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) => {
                  setOpeningBalance(e.target.value);
                  if (error) setError('');
                }}
                placeholder="0"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>
          </div>
        </div>

        {isCard && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="card-limit-input"
                className="block text-xs font-medium text-slate-700"
              >
                Credit Limit (₹)
              </label>
              <input
                id="card-limit-input"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={creditLimit}
                onChange={(e) => {
                  setCreditLimit(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., 100000"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="card-billing-day-input"
                className="block text-xs font-medium text-slate-700"
              >
                Statement Day
              </label>
              <input
                id="card-billing-day-input"
                type="number"
                min="1"
                max="31"
                step="1"
                value={billingDay}
                onChange={(e) => {
                  setBillingDay(e.target.value);
                  if (error) setError('');
                }}
                placeholder="1–31"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="card-due-day-input"
                className="block text-xs font-medium text-slate-700"
              >
                Payment Due Day
              </label>
              <input
                id="card-due-day-input"
                type="number"
                min="1"
                max="31"
                step="1"
                value={dueDay}
                onChange={(e) => {
                  setDueDay(e.target.value);
                  if (error) setError('');
                }}
                placeholder="1–31"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting
              ? 'Saving...'
              : editingAccount
                ? 'Save Account'
                : 'Create Account'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

const INCOME_QUICK_AMOUNTS = [5000, 15000, 50000];

interface IncomeFormModalProps {
  isOpen: boolean;
  editingIncome: Income | null;
  accounts: FinancialAccount[];
  onClose: () => void;
  onSave: (data: {
    source: string;
    amount: number;
    category: string;
    date: string;
    accountId: string | null;
  }) => Promise<void>;
}

export function IncomeFormModal({
  isOpen,
  editingIncome,
  accounts,
  onClose,
  onSave,
}: IncomeFormModalProps) {
  const [source, setSource] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('salary');
  const [date, setDate] = useState(getTodayISO());
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingIncome) {
      setSource(editingIncome.source);
      setAmount(String(editingIncome.amount));
      setCategory(editingIncome.category || 'salary');
      setDate(editingIncome.date);
      setAccountId(editingIncome.accountId ?? '');
    } else {
      setSource('');
      setAmount('');
      setCategory('salary');
      setDate(getTodayISO());
      setAccountId('');
    }
    setError('');
    setIsSubmitting(false);
  }, [isOpen, editingIncome]);

  if (!isOpen) return null;

  const todayISO = getTodayISO();
  const yesterdayISO = shiftDaysISO(todayISO, -1);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedSource = source.trim();
    if (!trimmedSource) {
      setError('Please enter an income source (e.g., Monthly Salary).');
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Please enter an income amount greater than ₹0.');
      return;
    }

    if (!date) {
      setError('Please choose a valid date.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      await onSave({
        source: trimmedSource,
        amount: Math.round(numericAmount * 100) / 100,
        category,
        date,
        accountId: accountId || null,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save income entry. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="income-modal-title"
      maxWidthClass="max-w-lg"
      isBusy={isSubmitting}
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2
            id="income-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {editingIncome ? 'Edit Income Entry' : 'Record Income'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Track salary, freelance payouts, refunds, or card bill credits in ₹
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close income dialog"
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="income-source-input"
            className="block text-xs font-medium text-slate-700"
          >
            Income Source / Description
          </label>
          <input
            id="income-source-input"
            type="text"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g., Monthly Salary, Client Invoice, Cashback"
            maxLength={120}
            autoFocus
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="income-amount-input"
              className="block text-xs font-medium text-slate-700"
            >
              Amount (INR)
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-slate-500"
              >
                ₹
              </span>
              <input
                id="income-amount-input"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (error) setError('');
                }}
                placeholder="0"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>
            {!editingIncome && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {INCOME_QUICK_AMOUNTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAmount(String(preset));
                      if (error) setError('');
                    }}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                      amount === String(preset)
                        ? 'border-teal-700 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    ₹{preset.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="income-date-input"
                className="block text-xs font-medium text-slate-700"
              >
                Date Received
              </label>
              <div className="flex items-center gap-2 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setDate(todayISO);
                    if (error) setError('');
                  }}
                  className={
                    date === todayISO
                      ? 'text-teal-800 underline'
                      : 'text-slate-500 hover:text-slate-900'
                  }
                >
                  Today
                </button>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDate(yesterdayISO);
                    if (error) setError('');
                  }}
                  className={
                    date === yesterdayISO
                      ? 'text-teal-800 underline'
                      : 'text-slate-500 hover:text-slate-900'
                  }
                >
                  Yesterday
                </button>
              </div>
            </div>
            <DatePicker
              id="income-date-input"
              value={date}
              onChange={(next) => {
                setDate(next);
                if (error) setError('');
              }}
              ariaLabel="Income Date"
              className="mt-1.5 h-11 rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/15"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="income-category-select"
              className="block text-xs font-medium text-slate-700"
            >
              Income Category
            </label>
            <select
              id="income-category-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              {INCOME_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="income-account-select"
              className="block text-xs font-medium text-slate-700"
            >
              Deposited To Account (Optional)
            </label>
            <select
              id="income-account-select"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="">Not linked to an account</option>
              {accounts.map((acc) => {
                const typeLabel =
                  ACCOUNT_TYPE_OPTIONS.find((t) => t.id === acc.accountType)
                    ?.shortLabel ?? acc.accountType;
                return (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({typeLabel})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting
              ? 'Saving...'
              : editingIncome
                ? 'Save Income'
                : 'Add Income'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmActionModal({
  isOpen,
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: ConfirmActionModalProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setIsDeleting(false);
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleConfirm() {
    if (isDeleting) return;
    setIsDeleting(true);
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Action failed. Please try again.'
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="confirm-action-title"
      maxWidthClass="max-w-sm"
      isBusy={isDeleting}
      onClose={onCancel}
    >
      <h2
        id="confirm-action-title"
        className="text-base font-semibold text-slate-900"
      >
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
      {error && (
        <p role="alert" className="mt-3 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={isDeleting}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={isDeleting}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
        >
          {isDeleting ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </ModalBackdrop>
  );
}

const RECURRING_KINDS: {
  id: RecurringKind;
  label: string;
  desc: string;
}[] = [
  { id: 'bill', label: 'Bill Reminder', desc: 'Rent, electricity, Wi-Fi, insurance' },
  {
    id: 'recurring_expense',
    label: 'Recurring Expense',
    desc: 'Subscriptions, SIPs, memberships',
  },
  {
    id: 'recurring_income',
    label: 'Recurring Income',
    desc: 'Salary, pension, rental inflow',
  },
];

interface RecurringFormModalProps {
  isOpen: boolean;
  editingItem: RecurringItem | null;
  categories: Category[];
  accounts: FinancialAccount[];
  onClose: () => void;
  onSave: (data: {
    kind: RecurringKind;
    title: string;
    amount: number;
    category: string;
    frequency: RecurringFrequency;
    nextDueDate: string;
    accountId: string | null;
    autoLog: boolean;
    isActive: boolean;
  }) => Promise<void>;
}

export function RecurringFormModal({
  isOpen,
  editingItem,
  categories,
  accounts,
  onClose,
  onSave,
}: RecurringFormModalProps) {
  const [kind, setKind] = useState<RecurringKind>('bill');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('other');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(getTodayISO());
  const [accountId, setAccountId] = useState('');
  const [autoLog, setAutoLog] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const recurringCategoriesRef = useRef(categories);
  recurringCategoriesRef.current = categories;

  useEffect(() => {
    if (!isOpen) return;
    const latestCategories = recurringCategoriesRef.current;
    const catMap = new Map(latestCategories.map((c) => [c.id, c]));
    const defaultBillCat = catMap.has('electricity')
      ? 'electricity'
      : catMap.has('other')
        ? 'other'
        : latestCategories[0]?.id ?? 'other';

    if (editingItem) {
      setKind(editingItem.kind);
      setTitle(editingItem.title);
      setAmount(String(editingItem.amount));
      if (editingItem.kind === 'recurring_income') {
        const validIncome = INCOME_CATEGORIES.some((c) => c.id === editingItem.category);
        setCategory(validIncome ? editingItem.category : 'salary');
      } else {
        setCategory(resolveCategoryId(editingItem.category, catMap));
      }
      setFrequency(editingItem.frequency);
      setNextDueDate(editingItem.nextDueDate);
      setAccountId(editingItem.accountId ?? '');
      setAutoLog(editingItem.autoLog);
      setIsActive(editingItem.isActive);
    } else {
      setKind('bill');
      setTitle('');
      setAmount('');
      setCategory(defaultBillCat);
      setFrequency('monthly');
      setNextDueDate(getTodayISO());
      setAccountId('');
      setAutoLog(false);
      setIsActive(true);
    }
    setError('');
    setIsSubmitting(false);
  }, [isOpen, editingItem]);

  if (!isOpen) return null;

  const isIncomeKind = kind === 'recurring_income';
  const categoryOptions = isIncomeKind
    ? INCOME_CATEGORIES.map((c) => ({ id: c.id, name: c.name }))
    : categories.map((c) => ({ id: c.id, name: c.name }));

  function handleKindSwitch(nextKind: RecurringKind) {
    setKind(nextKind);
    if (nextKind === 'recurring_income') {
      setCategory('salary');
    } else if (nextKind === 'bill') {
      setCategory(
        categories.some((c) => c.id === 'electricity')
          ? 'electricity'
          : categories.some((c) => c.id === 'other')
            ? 'other'
            : categories[0]?.id ?? 'other'
      );
    } else {
      setCategory(categories[0]?.id ?? 'other');
    }
    if (error) setError('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Please enter a title (e.g., Apartment Rent or Internet Bill).');
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Amount must be greater than ₹0.');
      return;
    }
    if (!nextDueDate) {
      setError('Please choose the next due date.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      await onSave({
        kind,
        title: trimmed,
        amount: Math.round(amt * 100) / 100,
        category,
        frequency,
        nextDueDate,
        accountId: accountId || null,
        autoLog,
        isActive,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save recurring item.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="recurring-modal-title"
      maxWidthClass="max-w-lg"
      isBusy={isSubmitting}
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2
            id="recurring-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {editingItem ? 'Edit Recurring / Bill' : 'Add Recurring or Bill Reminder'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Track repeating bills, subscriptions, or salary inflows in ₹
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close recurring dialog"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {RECURRING_KINDS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleKindSwitch(opt.id)}
              className={`rounded-lg border p-2.5 text-left transition-colors ${
                kind === opt.id
                  ? 'border-teal-700 bg-teal-50/70 text-teal-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <p className="text-xs font-semibold">{opt.label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                {opt.desc}
              </p>
            </button>
          ))}
        </div>

        <div>
          <label
            htmlFor="rec-title-input"
            className="block text-xs font-medium text-slate-700"
          >
            Title
          </label>
          <input
            id="rec-title-input"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g., Jio Fiber Wi-Fi, House Rent, Netflix"
            maxLength={120}
            autoFocus
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="rec-amount-input"
              className="block text-xs font-medium text-slate-700"
            >
              Amount (INR)
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-slate-500"
              >
                ₹
              </span>
              <input
                id="rec-amount-input"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (error) setError('');
                }}
                placeholder="0"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="rec-frequency-select"
              className="block text-xs font-medium text-slate-700"
            >
              Frequency
            </label>
            <select
              id="rec-frequency-select"
              value={frequency}
              onChange={(e) =>
                setFrequency(e.target.value as RecurringFrequency)
              }
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="rec-due-date-input"
              className="block text-xs font-medium text-slate-700"
            >
              Next Due Date
            </label>
            <DatePicker
              id="rec-due-date-input"
              value={nextDueDate}
              onChange={(next) => {
                setNextDueDate(next);
                if (error) setError('');
              }}
              ariaLabel="Next Due Date"
              className="mt-1.5 h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:border-teal-700 focus-visible:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="rec-category-select"
              className="block text-xs font-medium text-slate-700"
            >
              Category
            </label>
            <select
              id="rec-category-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {categoryOptions.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rec-account-select"
              className="block text-xs font-medium text-slate-700"
            >
              Account / Card (Optional)
            </label>
            <select
              id="rec-account-select"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              <option value="">Not linked to an account</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>Reminder active</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoLog}
              onChange={(e) => setAutoLog(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>Marked as auto-debit</span>
          </label>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : editingItem ? 'Save Changes' : 'Save Item'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

interface GoalFormModalProps {
  isOpen: boolean;
  editingGoal: FinancialGoal | null;
  onClose: () => void;
  onSave: (data: {
    title: string;
    targetAmount: number;
    currentAmount: number;
    targetDate: string | null;
  }) => Promise<void>;
}

export function GoalFormModal({
  isOpen,
  editingGoal,
  onClose,
  onSave,
}: GoalFormModalProps) {
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('0');
  const [targetDate, setTargetDate] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingGoal) {
      setTitle(editingGoal.title);
      setTargetAmount(String(editingGoal.targetAmount));
      setCurrentAmount(String(editingGoal.currentAmount));
      setTargetDate(editingGoal.targetDate ?? '');
    } else {
      setTitle('');
      setTargetAmount('');
      setCurrentAmount('0');
      setTargetDate('');
    }
    setError('');
    setIsSubmitting(false);
  }, [isOpen, editingGoal]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmed = title.trim();
    if (!trimmed) {
      setError('Please enter a goal title (e.g., Emergency Fund).');
      return;
    }
    const targetNum = Number(targetAmount);
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setError('Target amount must be greater than ₹0.');
      return;
    }
    const currentNum = currentAmount.trim() === '' ? 0 : Number(currentAmount);
    if (!Number.isFinite(currentNum) || currentNum < 0) {
      setError('Saved amount cannot be negative.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      await onSave({
        title: trimmed,
        targetAmount: Math.round(targetNum * 100) / 100,
        currentAmount: Math.round(currentNum * 100) / 100,
        targetDate: targetDate.trim() || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save goal.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="goal-modal-title"
      maxWidthClass="max-w-md"
      isBusy={isSubmitting}
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2 id="goal-modal-title" className="text-lg font-semibold text-slate-900">
            {editingGoal ? 'Edit Financial Goal' : 'Create Savings Goal'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Set a clear target in INR and track your progress
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close goal dialog"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="goal-title-input"
            className="block text-xs font-medium text-slate-700"
          >
            Goal Title
          </label>
          <input
            id="goal-title-input"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g., Emergency Fund, New Laptop, Goa Trip"
            maxLength={100}
            autoFocus
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="goal-target-input"
              className="block text-xs font-medium text-slate-700"
            >
              Target Amount (₹)
            </label>
            <input
              id="goal-target-input"
              type="number"
              step="0.01"
              min="1"
              inputMode="decimal"
              value={targetAmount}
              onChange={(e) => {
                setTargetAmount(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., 100000"
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="goal-saved-input"
              className="block text-xs font-medium text-slate-700"
            >
              Saved So Far (₹)
            </label>
            <input
              id="goal-saved-input"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={currentAmount}
              onChange={(e) => {
                setCurrentAmount(e.target.value);
                if (error) setError('');
              }}
              placeholder="0"
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="goal-date-input"
            className="block text-xs font-medium text-slate-700"
          >
            Target Date (Optional)
          </label>
          <DatePicker
            id="goal-date-input"
            value={targetDate}
            allowClear
            placeholder="Optional target date"
            onChange={(next) => setTargetDate(next)}
            ariaLabel="Target Date"
            className="mt-1.5 h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:border-teal-700 focus-visible:outline-none"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : editingGoal ? 'Save Goal' : 'Create Goal'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

const GOAL_CONTRIBUTE_CHIPS = [1000, 5000, 10000];

interface GoalContributeModalProps {
  goal: FinancialGoal | null;
  onClose: () => void;
  onContribute: (goalId: string, amount: number) => Promise<void>;
}

export function GoalContributeModal({
  goal,
  onClose,
  onContribute,
}: GoalContributeModalProps) {
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!goal) return;
    setAmount('');
    setError('');
    setIsSubmitting(false);
  }, [goal]);

  if (!goal) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!goal || isSubmitting) return;
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a contribution amount greater than ₹0.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    try {
      await onContribute(goal.id, Math.round(num * 100) / 100);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to add contribution.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={Boolean(goal)}
      labelledBy="goal-contrib-title"
      maxWidthClass="max-w-sm"
      isBusy={isSubmitting}
      onClose={onClose}
    >
      <h2 id="goal-contrib-title" className="text-base font-semibold text-slate-900">
        Add Savings to &ldquo;{goal.title}&rdquo;
      </h2>
      <p className="mt-1 text-xs text-slate-500 tabular-nums">
        Current: {formatINR(goal.currentAmount)} of {formatINR(goal.targetAmount)}
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label
            htmlFor="goal-contrib-input"
            className="block text-xs font-medium text-slate-700"
          >
            Contribution Amount (₹)
          </label>
          <input
            id="goal-contrib-input"
            type="number"
            step="0.01"
            min="1"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g., 5000"
            autoFocus
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {GOAL_CONTRIBUTE_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setAmount(String(chip));
                  if (error) setError('');
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                +₹{chip.toLocaleString('en-IN')}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Add Savings'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

interface LoanFormModalProps {
  isOpen: boolean;
  editingLoan: LoanItem | null;
  accounts: FinancialAccount[];
  onClose: () => void;
  onSave: (data: {
    title: string;
    lender: string;
    principal: number;
    interestRate: number;
    emiAmount: number;
    remainingBalance: number;
    tenureMonths: number;
    paidEmis: number;
    nextDueDate: string | null;
    accountId: string | null;
  }) => Promise<void>;
}

export function LoanFormModal({
  isOpen,
  editingLoan,
  accounts,
  onClose,
  onSave,
}: LoanFormModalProps) {
  const [title, setTitle] = useState('');
  const [lender, setLender] = useState('');
  const [principal, setPrincipal] = useState('');
  const [interestRate, setInterestRate] = useState('9.5');
  const [tenureMonths, setTenureMonths] = useState('24');
  const [emiAmount, setEmiAmount] = useState('');
  const [remainingBalance, setRemainingBalance] = useState('');
  const [paidEmis, setPaidEmis] = useState('0');
  const [nextDueDate, setNextDueDate] = useState(getTodayISO());
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingLoan) {
      setTitle(editingLoan.title);
      setLender(editingLoan.lender);
      setPrincipal(String(editingLoan.principal));
      setInterestRate(String(editingLoan.interestRate));
      setTenureMonths(String(editingLoan.tenureMonths));
      setEmiAmount(String(editingLoan.emiAmount));
      setRemainingBalance(String(editingLoan.remainingBalance));
      setPaidEmis(String(editingLoan.paidEmis));
      setNextDueDate(editingLoan.nextDueDate ?? '');
      setAccountId(editingLoan.accountId ?? '');
    } else {
      setTitle('');
      setLender('');
      setPrincipal('');
      setInterestRate('9.5');
      setTenureMonths('24');
      setEmiAmount('');
      setRemainingBalance('');
      setPaidEmis('0');
      setNextDueDate(getTodayISO());
      setAccountId('');
    }
    setError('');
    setIsSubmitting(false);
  }, [isOpen, editingLoan]);

  if (!isOpen) return null;

  function handleAutoCalculateEmi() {
    const p = Number(principal);
    const r = interestRate.trim() === '' ? 0 : Number(interestRate);
    const n = Number(tenureMonths);
    if (!Number.isFinite(p) || p <= 0 || !Number.isInteger(n) || n <= 0) {
      setError('Enter valid Principal and Tenure (months) to calculate EMI.');
      return;
    }
    if (!Number.isFinite(r) || r < 0 || r > 100) {
      setError('Interest rate must be between 0% and 100% to calculate EMI.');
      return;
    }
    const calculated = calculateMonthlyEmi(p, r, n);
    setEmiAmount(String(calculated));
    if (!remainingBalance.trim()) {
      setRemainingBalance(String(p));
    }
    setError('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter a loan title (e.g., Car Loan, Bike EMI).');
      return;
    }
    const pNum = Number(principal);
    if (!Number.isFinite(pNum) || pNum <= 0) {
      setError('Principal amount must be greater than ₹0.');
      return;
    }
    const rNum = interestRate.trim() === '' ? 0 : Number(interestRate);
    if (!Number.isFinite(rNum) || rNum < 0 || rNum > 100) {
      setError('Interest rate must be between 0% and 100%.');
      return;
    }
    const tNum = Number(tenureMonths);
    if (!Number.isInteger(tNum) || tNum <= 0 || tNum > 600) {
      setError('Tenure must be an integer between 1 and 600 months.');
      return;
    }
    const eNum = Number(emiAmount);
    if (!Number.isFinite(eNum) || eNum <= 0) {
      setError('Monthly EMI amount must be greater than ₹0.');
      return;
    }
    const remNum =
      remainingBalance.trim() === '' ? pNum : Number(remainingBalance);
    if (!Number.isFinite(remNum) || remNum < 0) {
      setError('Remaining balance cannot be negative.');
      return;
    }
    const paidNum = paidEmis.trim() === '' ? 0 : Number(paidEmis);
    if (!Number.isInteger(paidNum) || paidNum < 0 || paidNum > tNum) {
      setError('Paid EMIs must be between 0 and total tenure months.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      await onSave({
        title: trimmedTitle,
        lender: lender.trim(),
        principal: Math.round(pNum * 100) / 100,
        interestRate: Math.round(rNum * 100) / 100,
        emiAmount: Math.round(eNum * 100) / 100,
        remainingBalance: Math.round(remNum * 100) / 100,
        tenureMonths: tNum,
        paidEmis: paidNum,
        nextDueDate: nextDueDate.trim() || null,
        accountId: accountId || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save loan.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ModalBackdrop
      isOpen={isOpen}
      labelledBy="loan-modal-title"
      maxWidthClass="max-w-lg"
      isBusy={isSubmitting}
      onClose={onClose}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h2 id="loan-modal-title" className="text-lg font-semibold text-slate-900">
            {editingLoan ? 'Edit Loan / EMI' : 'Add Loan or EMI Tracker'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Track principal, interest, remaining balance, and monthly EMI payments
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close loan dialog"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="loan-title-input"
              className="block text-xs font-medium text-slate-700"
            >
              Loan Name
            </label>
            <input
              id="loan-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., Bike Loan, Education Loan"
              maxLength={100}
              autoFocus
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="loan-lender-input"
              className="block text-xs font-medium text-slate-700"
            >
              Lender / Bank (Optional)
            </label>
            <input
              id="loan-lender-input"
              type="text"
              value={lender}
              onChange={(e) => setLender(e.target.value)}
              placeholder="e.g., SBI, HDFC, Bajaj Finserv"
              maxLength={100}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="loan-principal-input"
              className="block text-xs font-medium text-slate-700"
            >
              Principal (₹)
            </label>
            <input
              id="loan-principal-input"
              type="number"
              step="0.01"
              min="1"
              value={principal}
              onChange={(e) => {
                setPrincipal(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., 200000"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="loan-rate-input"
              className="block text-xs font-medium text-slate-700"
            >
              Interest (% p.a.)
            </label>
            <input
              id="loan-rate-input"
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={interestRate}
              onChange={(e) => setInterestRate(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="loan-tenure-input"
              className="block text-xs font-medium text-slate-700"
            >
              Tenure (Months)
            </label>
            <input
              id="loan-tenure-input"
              type="number"
              step="1"
              min="1"
              max="600"
              value={tenureMonths}
              onChange={(e) => setTenureMonths(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="loan-emi-input"
                className="text-xs font-medium text-slate-700"
              >
                Monthly EMI (₹)
              </label>
              <button
                type="button"
                onClick={handleAutoCalculateEmi}
                className="text-[11px] font-semibold text-teal-800 hover:underline"
              >
                Calculate
              </button>
            </div>
            <input
              id="loan-emi-input"
              type="number"
              step="0.01"
              min="1"
              value={emiAmount}
              onChange={(e) => {
                setEmiAmount(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., 9183"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="loan-remaining-input"
              className="block text-xs font-medium text-slate-700"
            >
              Remaining (₹)
            </label>
            <input
              id="loan-remaining-input"
              type="number"
              step="0.01"
              min="0"
              value={remainingBalance}
              onChange={(e) => setRemainingBalance(e.target.value)}
              placeholder="Same as principal"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="loan-paid-input"
              className="block text-xs font-medium text-slate-700"
            >
              Paid EMIs
            </label>
            <input
              id="loan-paid-input"
              type="number"
              step="1"
              min="0"
              value={paidEmis}
              onChange={(e) => setPaidEmis(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="loan-due-date-input"
              className="block text-xs font-medium text-slate-700"
            >
              Next EMI Due Date (Optional)
            </label>
            <DatePicker
              id="loan-due-date-input"
              value={nextDueDate}
              allowClear
              placeholder="Optional EMI due date"
              onChange={(next) => setNextDueDate(next)}
              ariaLabel="Next EMI Due Date"
              className="mt-1.5 h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:border-teal-700 focus-visible:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="loan-account-select"
              className="block text-xs font-medium text-slate-700"
            >
              Auto-Debit Account (Optional)
            </label>
            <select
              id="loan-account-select"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              <option value="">Not linked to an account</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : editingLoan ? 'Save Changes' : 'Save Loan'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}
