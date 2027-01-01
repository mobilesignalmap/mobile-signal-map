// Every number the project uses to turn reports into an answer. Change them here and nowhere else.
// docs/reports.md explains each one. The Android app has the same numbers, and spec/vectors.json tests both.

export const METHOD = 2; // goes up when a change here can change an answer

export const LEVELS = ['none', 'calls', 'weak', 'good']; // worst to best; stored as 0 to 3

export const GOOD_DBM = -108; // 4G RSRP or 5G SS-RSRP at or above this is "good", below it is "weak"

export const MIN_PHONES = 5; // fewer than this and we publish no answer
export const FRESH_WEEKS = 26; // a vote counts fully this long
export const KEEP_WEEKS = 52; // then half, and after this it is deleted
export const VISIT_DAYS = 30; // a vote is the middle of the visits in the 30 days up to the latest one

export const CLEAR_SHARE = [2, 3]; // this share must agree for a clear answer
export const DOUBT_SHARE = [1, 5]; // with this share of "none" we never call a place good, unless it looks like an outage
export const MOST_SHARE = [1, 2]; // more than this share is "most"

export const MAX_FIX_ERROR_M = 50; // positions less exact than this are not used
export const SIM_ALIVE_DAYS = 7; // "none" counts only if this SIM worked this recently, before or after
