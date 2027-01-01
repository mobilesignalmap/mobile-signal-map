// Weeks are whole numbers: week 0 starts on Monday 29 December 1969. We store the week of a visit, never the day.

const DAY = 86400000;

/** Day number of a calendar date, 'YYYY-MM-DD', where 1970-01-01 is 0. */
export function dayNumber(date) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date);
  const ms = m ? Date.UTC(+m[1], m[2] - 1, +m[3]) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) throw new Error(`not a date: ${date}`);
  return ms / DAY;
}

export const weekOfDay = (day) => Math.floor((day + 3) / 7);
export const weekOf = (date) => weekOfDay(dayNumber(date));

/** The month most of the week lies in, 'YYYY-MM'. This is all we show in public. */
export const monthOfWeek = (week) => new Date((week * 7) * DAY).toISOString().slice(0, 7);

/** Today's date where the reader is, 'YYYY-MM-DD'. */
export function localDate(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
