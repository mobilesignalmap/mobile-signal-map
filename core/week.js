// Weeks are whole numbers, and week 0 starts on Monday, December 29, 1969. Votes have the week of a visit, never the day.

const DAY = 86400000;

/** Day number of a 'YYYY-MM-DD' date. 1970-01-01 is 0. */
export function dayNumber(date) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date);
  const ms = m ? Date.UTC(+m[1], m[2] - 1, +m[3]) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) throw new Error(`not a date: ${date}`);
  return ms / DAY;
}

export const weekOfDay = (day) => Math.floor((day + 3) / 7);
export const weekOf = (date) => weekOfDay(dayNumber(date));

/** The month with most days of the week, 'YYYY-MM'. Nothing more exact is published. */
export const monthOfWeek = (week) => new Date((week * 7) * DAY).toISOString().slice(0, 7);

/** Today's date in the local time zone, 'YYYY-MM-DD'. */
export function localDate(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
