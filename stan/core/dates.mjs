// Stan Core: calendar-date validation shared by metric, adapter,
// and deletion contracts. A regex alone accepts impossible dates.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isoDateToUtcMs(value) {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function daysBetween(start, end) {
  return Math.round((isoDateToUtcMs(end) - isoDateToUtcMs(start)) / 86_400_000);
}

export function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}
