// The 4G estimate, with all of its constants. proof/ has the tests behind them, and docs/method.md explains the model.

/** Measured strength in dBm (RSRP), best first. The limits are Android's defaults for 4, 3, 2 and 1 signal bars:
 *  lte_rsrp_thresholds_int_array in CarrierConfigManager.java. Networks can set different ones for their phones. */
export const LEVELS = [
  { id: 'strong', from: -98 },
  { id: 'good', from: -108 },
  { id: 'fair', from: -118 },
  { id: 'weak', from: -128 },
];

/** The labels of the estimate, best first: "Good signal likely" and "4G likely". `from` is a value on LINE, which was fitted in France.
 *  Phones in the Philippines measured a median of 7 dB less, so the labels are one step lower: "strong" on the line becomes "Good signal
 *  likely", and "good" only "4G likely". */
export const ANSWERS = [
  { id: 'good', from: -98 },
  { id: '4g', from: -108 },
];

/** The log-distance path loss model: strength in dBm falls linearly with the logarithm of the distance. */
export const LINE = { at1km: -99, tenTimesFarther: -17.6 };

const HEXAGON_KM = 0.35; // how far places in a hexagon (resolution 8) are from its center
const MAST_KM = 4; // position error of a tower that was heard once. It shrinks with the square root of `samples`
const SPREAD = 0.2; // and grows with the distance of the antennas from the calculated position, by this share of it

/** The distance to a tower in km, including the uncertainty of both positions. */
export const distance = (km, { samples, spread }) => Math.sqrt(km ** 2 + HEXAGON_KM ** 2 + MAST_KM ** 2 / samples + (SPREAD * spread) ** 2);

/** Rounded to whole dBm, like the limits. */
export const strengthAt = (km) => Math.round(LINE.at1km + LINE.tenTimesFarther * Math.log10(km));

export const levelOf = (dbm) => LEVELS.find(({ from }) => dbm >= from)?.id ?? 'none';

/** 'good', '4g', or 'unknown' for "Not enough data". */
export const answerOf = (dbm) => (dbm === null ? 'unknown' : ANSWERS.find(({ from }) => dbm >= from).id);

/** The outer limit. Farther away the line says "fair", which was wrong more often than right, so there's no label for it. */
export const REACH_KM = 10 ** ((ANSWERS[1].from - LINE.at1km) / LINE.tenTimesFarther);

/** The estimate for a place in dBm on LINE, or null for "Not enough data". Use it for colors and answerOf, but don't show the number, which
 *  is too high for the Philippines. masts: the towers of one network near the place, [{ km, samples, spread }]. samples is how often phones
 *  heard the tower. */
export function estimate(masts) {
  const far = Math.min(Infinity, ...masts.map((mast) => distance(mast.km, mast)));
  return far <= REACH_KM ? strengthAt(far) : null;
}
