// All limits for turning reports into results, explained in docs/reports.md. Change them only here.
// The Android app has the same numbers, and spec/vectors.json tests both.

export const METHOD = 2; // goes up with every change here that can change a result

export const LEVELS = ['none', 'calls', 'weak', 'good']; // worst to best, stored as 0 to 3

export const GOOD_DBM = -108; // 4G RSRP or 5G SS-RSRP: "good" from here, "weak" below

export const MIN_PHONES = 5; // no result is published below this
export const FRESH_WEEKS = 26; // votes count fully for this long
export const KEEP_WEEKS = 52; // then half, and are deleted after this
export const VISIT_DAYS = 30; // a vote is the median of the visits in the 30 days up to the latest one

export const CLEAR_SHARE = [2, 3]; // share needed for a clear result
export const DOUBT_SHARE = [1, 5]; // with this share of "none" a place is never "good", unless it looks like an outage
export const MOST_SHARE = [1, 2]; // "most" is more than this share

export const MAX_FIX_ERROR_M = 50; // positions with a larger error aren't used
export const SIM_ALIVE_DAYS = 7; // "none" only counts if the same SIM worked within this many days, before or after
