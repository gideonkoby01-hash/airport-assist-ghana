// The two 12-hour shifts, in Ghana time (= UTC): morning 06:00 to 18:00, night 18:00 to 06:00 the next morning.
// A night shift belongs to the day it STARTS on, so 02:00 on the 30th is still the night shift of the 29th.
export const SHIFT_HOURS = {
  morning: { start: "06:00", end: "18:00", name: "Morning shift" },
  night: { start: "18:00", end: "06:00", name: "Night shift" },
};

const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** The shift a moment falls in, and the day that shift belongs to. */
export function currentShift(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const hour = now.getUTCHours();
  if (hour >= 6 && hour < 18) return { period: day, shift: "morning" };
  return { period: hour >= 18 ? day : addDays(day, -1), shift: "night" };
}

/** First and last moment of a shift as { startDate, startTime, endDate, endTime }. Uses the times the report carries
 *  ("YYYY-MM-DDTHH:MM") when it has them, otherwise the standard hours. */
export function shiftSpan({ shift, period, start, end }) {
  const hours = SHIFT_HOURS[shift];
  if (start && end && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(end)) {
    return { startDate: start.slice(0, 10), startTime: start.slice(11, 16), endDate: end.slice(0, 10), endTime: end.slice(11, 16) };
  }
  if (!hours || !period) return null;
  return { startDate: period, startTime: hours.start, endDate: shift === "night" ? addDays(period, 1) : period, endTime: hours.end };
}

const dayName = (date, withYear) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).replace(",", "");

/** "Tue 29 Dec 2026, 06:00 to 18:00", or across midnight "Tue 29 Dec 18:00 to Wed 30 Dec 06:00". */
export function formatShiftRange(span) {
  if (!span) return "—";
  if (span.startDate === span.endDate) return `${dayName(span.startDate, true)}, ${span.startTime} to ${span.endTime}`;
  return `${dayName(span.startDate)} ${span.startTime} to ${dayName(span.endDate)} ${span.endTime}`;
}

/** What to call a report or a choice of shift: "Night shift · Tue 29 Dec 18:00 to Wed 30 Dec 06:00". Reads the fields of a stored
 *  report (reporting_period_start / shift_start / shift_end), of a built one, or of the review list (period). */
export function shiftLabel(r) {
  if (!r) return "—";
  const shift = r.shift_type || r.shift;
  const name = SHIFT_HOURS[shift]?.name || shift || "Shift";
  const span = shiftSpan({ shift, period: r.reporting_period_start || r.period || r.shift_date, start: r.shift_start, end: r.shift_end });
  return span ? `${name} · ${formatShiftRange(span)}` : name;
}

/** True once the shift's last moment has passed (a report for a shift still running is only a running total). */
export function shiftHasEnded(span, now = new Date()) {
  if (!span) return true;
  return now.toISOString().slice(0, 16) >= `${span.endDate}T${span.endTime}`;
}
