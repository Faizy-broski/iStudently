// Dates in Jahbadh / exam-control screens (mirrors frontend/src/lib/jahbadh-dates.ts): dd/mm/yyyy in
// the app language with Latin digits, never the device default (mm/dd/yyyy, Arabic-Indic digits).
import i18n from '@/i18n';

const locale = () => (i18n.language === 'ar' ? 'ar-LY' : 'en-GB');

const parse = (v: string | number | Date | null | undefined) => {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00` : v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** 14/12/2026 */
export function jgDate(v: string | number | Date | null | undefined, loc = locale()): string {
  const d = parse(v);
  return d ? d.toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric', numberingSystem: 'latn' } as Intl.DateTimeFormatOptions) : '—';
}

/** 14/12/2026 09:30 */
export function jgDateTime(v: string | number | Date | null | undefined, loc = locale()): string {
  const d = parse(v);
  return d ? d.toLocaleString(loc, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' } as Intl.DateTimeFormatOptions) : '—';
}

/**
 * Keeps «2026-2027» in reading order inside Arabic sentences (the hyphen is neutral for bidi and
 * flipped it to «2027-2026»). LRI … PDI isolates.
 */
export const ltrIso = (v: string | null | undefined) => (v ? `⁦${v}⁩` : '');

/** 09:30 (Latin digits) */
export function jgTime(v: string | number | Date | null | undefined, loc = locale()): string {
  const d = parse(v);
  return d ? d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' } as Intl.DateTimeFormatOptions) : '—';
}
