/** Time helpers. Everything persisted is ISO-8601 in UTC. */

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Formatters follow the app locale (`<html lang>`) but always use Latin
 * digits: dates/times then share one numeral system with IDs, counts, and
 * years instead of mixing Arabic-Indic digits into the same lines. Month
 * names stay localized (e.g. Arabic month names with Latin digits).
 */
function intlLocale(): string {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang : '';
  return lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
}

function timeFormat(): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(intlLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function dateTimeFormat(): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(intlLocale(), {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return timeFormat().format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeFormat().format(date);
}

/** `YYYY-MM-DD` in local time — used for export filenames. */
export function localDateStamp(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDuration(ms: number): string {
  if (ms < 0) return '—';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}