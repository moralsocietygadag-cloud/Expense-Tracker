import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDisplayDate, getTodayISO } from '../utils/formatters';

interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (nextDate: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
  min?: string;
  max?: string;
  ariaLabel?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toISO(year: number, monthZeroBased: number, day: number): string {
  const dt = new Date(Date.UTC(year, monthZeroBased, day));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYearMonth(iso: string): { year: number; month: number } {
  const fallback = getTodayISO();
  const target = ISO_DATE_RE.test(iso) ? iso : fallback;
  const year = Number(target.slice(0, 4));
  const month = Number(target.slice(5, 7)) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 0 || month > 11) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }
  return { year, month };
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = 'Select date',
  allowClear = false,
  disabled = false,
  className = '',
  min,
  max,
  ariaLabel,
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const initialYM = parseYearMonth(value);
  const [viewYear, setViewYear] = useState(initialYM.year);
  const [viewMonth, setViewMonth] = useState(initialYM.month);
  const [popoverPos, setPopoverPos] = useState<{
    top: number;
    left: number;
    openUpward: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const todayISO = getTodayISO();

  const syncViewToValue = useCallback(() => {
    const next = parseYearMonth(value);
    setViewYear(next.year);
    setViewMonth(next.month);
  }, [value]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const popoverWidth = 280;
    const popoverHeight = 332;
    const margin = 8;

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < popoverHeight && spaceAbove > spaceBelow;

    let top = openUpward
      ? Math.max(margin, rect.top - popoverHeight - 6)
      : Math.min(window.innerHeight - popoverHeight - margin, rect.bottom + 6);
    if (top < margin) top = margin;

    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popoverWidth - margin);
    }
    if (left < margin) left = margin;

    setPopoverPos({ top, left, openUpward });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setIsOpen(false);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handleViewportChange() {
      updatePosition();
    }

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [isOpen, updatePosition]);

  const yearOptions = useMemo(() => {
    const currentYear = Number(todayISO.slice(0, 4));
    const minYear = Math.min(currentYear - 15, viewYear - 5);
    const maxYear = Math.max(currentYear + 20, viewYear + 5);
    const list: number[] = [];
    for (let y = minYear; y <= maxYear; y++) {
      list.push(y);
    }
    return list;
  }, [todayISO, viewYear]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: { iso: string; day: number; inMonth: boolean }[] = [];

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const dt = new Date(Date.UTC(viewYear, viewMonth, -i));
      cells.push({
        iso: toISO(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()),
        day: dt.getUTCDate(),
        inMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toISO(viewYear, viewMonth, d),
        day: d,
        inMonth: true,
      });
    }

    const remainder = cells.length % 7;
    const trailing = remainder === 0 ? 0 : 7 - remainder;
    const total = cells.length + trailing < 42 ? trailing + 7 : trailing;
    for (let d = 1; d <= total; d++) {
      const dt = new Date(Date.UTC(viewYear, viewMonth + 1, d));
      cells.push({
        iso: toISO(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()),
        day: dt.getUTCDate(),
        inMonth: false,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  function handlePrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleSelectDate(iso: string) {
    if (min && iso < min) return;
    if (max && iso > max) return;
    onChange(iso);
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function handleToggle() {
    if (disabled) return;
    if (!isOpen) {
      syncViewToValue();
    }
    setIsOpen((prev) => !prev);
  }

  const displayText = ISO_DATE_RE.test(value) ? formatDisplayDate(value) : '';
  const isTodayDisabled = Boolean((min && todayISO < min) || (max && todayISO > max));

  return (
    <>
      <div className="relative flex w-full items-center">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-label={ariaLabel}
          onClick={handleToggle}
          className={`flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${className} ${
            isOpen ? 'border-teal-700 ring-2 ring-teal-700/15' : ''
          }`}
        >
          <span
            className={`truncate font-mono tabular-nums ${
              displayText ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            {displayText || placeholder}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {allowClear && displayText && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear date"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('');
                  setIsOpen(false);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
            <Calendar
              className="h-4 w-4 shrink-0 text-slate-500"
              aria-hidden="true"
            />
          </span>
        </button>
      </div>

      {isOpen &&
        popoverPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose date"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${popoverPos.top}px`,
              left: `${popoverPos.left}px`,
              width: '280px',
            }}
            className="z-[70] rounded-xl border border-slate-200 bg-white p-3 shadow-2xl shadow-slate-900/15"
          >
            <div className="mb-2.5 flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex min-w-0 flex-1 items-center gap-1">
                <select
                  aria-label="Calendar month"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none"
                >
                  {MONTH_NAMES.map((mName, idx) => (
                    <option key={mName} value={idx}>
                      {mName}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Calendar year"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="h-8 w-[74px] shrink-0 rounded-lg border border-slate-200 bg-white px-1.5 font-mono text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none"
                >
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAYS.map((dayLabel) => (
                <span
                  key={dayLabel}
                  className="py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400"
                >
                  {dayLabel}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {calendarCells.map((cell) => {
                const isSelected = value === cell.iso;
                const isToday = todayISO === cell.iso;
                const isDisabled = Boolean(
                  (min && cell.iso < min) || (max && cell.iso > max)
                );

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelectDate(cell.iso)}
                    aria-label={formatDisplayDate(cell.iso)}
                    aria-pressed={isSelected}
                    className={`flex h-8 w-full items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-teal-700 font-semibold text-white hover:bg-teal-800'
                        : isToday
                          ? 'bg-teal-50 font-semibold text-teal-800 ring-1 ring-teal-500/60 hover:bg-teal-100'
                          : cell.inMonth
                            ? 'text-slate-800 hover:bg-slate-100'
                            : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                    } disabled:cursor-not-allowed disabled:opacity-35`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
              {allowClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setIsOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                >
                  Clear
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">
                  {displayText || 'Pick a day'}
                </span>
              )}
              <button
                type="button"
                disabled={isTodayDisabled}
                onClick={() => handleSelectDate(todayISO)}
                className="rounded-md bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 disabled:opacity-40"
              >
                Today
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
