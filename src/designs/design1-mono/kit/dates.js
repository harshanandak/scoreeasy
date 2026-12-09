// Day labels shared by Kit list rows (Home's Recent, History).
const DAY_MS = 864e5;

/** "18.05.26" (DD.MM.YY), or "--" when the value has no date. The one short-date shape Kit list/detail screens share. */
export function formatShortDate(value) {
  if (value == null || value === '') return '--';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '--';
  const day = parsed.getDate().toString().padStart(2, '0');
  const month = (parsed.getMonth() + 1).toString().padStart(2, '0');
  const year = parsed.getFullYear().toString().slice(-2);
  return `${day}.${month}.${year}`;
}

/** "Today", "Yesterday", a weekday inside the week, else "12 Oct". */
export function relativeDay(time, now = Date.now()) {
  if (time === null) return '';
  const startOf = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((startOf(now) - startOf(time)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(time).toLocaleDateString('en-GB', { weekday: 'short' });
  return new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
