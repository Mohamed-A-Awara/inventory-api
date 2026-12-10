/**
 * Attendance and leave work on whole days, so they use plain yyyy-mm-dd keys in
 * the server's own local time. Storing a Date at midnight would drag the timezone
 * question into every comparison.
 */
export function dayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isDayKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00`);
  return !Number.isNaN(parsed.getTime()) && dayKey(parsed) === value;
}

/** Inclusive count of days between two yyyy-mm-dd keys. */
export function daysBetween(from: string, to: string): number {
  const start = new Date(`${from}T00:00:00`).getTime();
  const end = new Date(`${to}T00:00:00`).getTime();
  return Math.floor((end - start) / 86_400_000) + 1;
}

/** Every yyyy-mm-dd key from `from` to `to`, inclusive. */
export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  const total = daysBetween(from, to);
  const start = new Date(`${from}T00:00:00`);
  for (let index = 0; index < total; index += 1) {
    const cursor = new Date(start.getTime() + index * 86_400_000);
    days.push(dayKey(cursor));
  }
  return days;
}

/** "09:15" -> 555. */
export function minutesOfDay(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function minutesOfDate(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}
