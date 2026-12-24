const viDays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const enWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const enMonth = new Intl.DateTimeFormat('en-US', { month: 'short' });
const enMonthYear = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const enDate = new Intl.DateTimeFormat('en-US');

type TimelineLanguage = 'vi' | 'en';

export function toSafeDate(rawDate: any): Date {
  if (rawDate && typeof rawDate.toDate === 'function') {
    return rawDate.toDate();
  }
  return rawDate instanceof Date ? rawDate : new Date(rawDate);
}

export function formatMinorLabel(rawDate: any, scale: string, language: TimelineLanguage = 'vi'): string {
  const d = toSafeDate(rawDate);
  if (scale === 'minute' || scale === 'hour') {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (scale === 'day' || scale === 'weekday') {
    if (language === 'en') return `${enWeekday.format(d)} ${d.getMonth() + 1}/${d.getDate()}`;
    return `${viDays[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
  }
  if (scale === 'week') {
    return `${language === 'en' ? 'W' : 'T'}${Math.ceil(d.getDate() / 7)}`;
  }
  if (scale === 'month') {
    if (language === 'en') return `${enMonth.format(d)} ${d.getFullYear()}`;
    return `Th${d.getMonth() + 1}/${d.getFullYear()}`;
  }
  return String(d.getFullYear());
}

export function formatMajorLabel(rawDate: any, scale: string, language: TimelineLanguage = 'vi'): string {
  const d = toSafeDate(rawDate);
  if (scale === 'minute') {
    if (language === 'en') return enDate.format(d);
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  }
  if (scale === 'hour') {
    if (language === 'en') return `${enWeekday.format(d)}, ${d.getMonth() + 1}/${d.getDate()}`;
    return `${viDays[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}`;
  }
  if (scale === 'day' || scale === 'weekday' || scale === 'week') {
    if (language === 'en') return enMonthYear.format(d);
    return `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`;
  }
  if (scale === 'month') {
    return String(d.getFullYear());
  }
  return '';
}
