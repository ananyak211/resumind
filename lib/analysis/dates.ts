/** Entry dates are "YYYY-MM" or "present" (resume-content.ts's own convention). Returns a
 * sortable number of months since year 0, or null if the string isn't parseable - callers
 * should skip, not guess, when a date is missing or free text. */
export function monthsSinceEpoch(date: string, today: Date = new Date()): number | null {
  if (date.trim().toLowerCase() === "present") {
    return today.getFullYear() * 12 + today.getMonth();
  }
  const match = date.match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  return Number(match[1]) * 12 + (Number(match[2]) - 1);
}

export function monthsBetween(start: string, end: string, today: Date = new Date()): number | null {
  const startMonths = monthsSinceEpoch(start, today);
  const endMonths = monthsSinceEpoch(end, today);
  if (startMonths === null || endMonths === null) return null;
  return endMonths - startMonths;
}
