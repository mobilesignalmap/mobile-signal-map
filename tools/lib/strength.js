// How strong 4G should be at a place, estimated from the antennas that phones recorded. Every number of the estimate is here and nowhere else. proof/
// has the tests that they come from, and the page "How this map is made" explains them in plain words.

/** What a phone measures, in dBm (RSRP), best first. The limits are the ones a standard Android phone uses to draw 4, 3, 2 and 1 signal bars:
 *  lte_rsrp_thresholds_int_array in Android's CarrierConfigManager.java. A network can choose other ones for its phones. */
export const LEVELS = [
  { id: 'strong', from: -98 },
  { id: 'good', from: -108 },
  { id: 'fair', from: -118 },
  { id: 'weak', from: -128 },
];

/** What the estimate says, best first: "Good signal likely" and "4G likely". `from` is on the line below, which comes from tests in France. Phones in
 *  the Philippines measured 7 dB less in the middle place, so every word is one step lower than the line: where the line says strong we say good, and
 *  where it says good we only say that there is 4G. */
export const ANSWERS = [
  { id: 'good', from: -98 },
  { id: '4g', from: -108 },
];

/** Strength falls in a straight line with the logarithm of the distance (the log-distance path loss model). */
export const LINE = { at1km: -99, tenTimesFarther: -17.6 };

const HEXAGON_KM = 0.35; // how far places in a small hexagon (resolution 8) are from its middle
const MAST_KM = 4; // how far off a mast may be on our map if phones heard it once. It shrinks with the square root of the times
const SPREAD = 0.2; // and grows with the distance between its antennas and the point we found, by this share of it

/** The distance to a mast in km, with everything we do not know exactly added to it. */
export const distance = (km, { samples, spread }) => Math.sqrt(km ** 2 + HEXAGON_KM ** 2 + MAST_KM ** 2 / samples + (SPREAD * spread) ** 2);

/** Whole dBm, because the levels are whole numbers. */
export const strengthAt = (km) => Math.round(LINE.at1km + LINE.tenTimesFarther * Math.log10(km));

export const levelOf = (dbm) => LEVELS.find(({ from }) => dbm >= from)?.id ?? 'none';

/** 'good', '4g', or 'unknown' for "not enough records". */
export const answerOf = (dbm) => (dbm === null ? 'unknown' : ANSWERS.find(({ from }) => dbm >= from).id);

/** Farther than this the line would say "fair". That was wrong more often than right, so there we say nothing. */
export const REACH_KM = 10 ** ((ANSWERS[1].from - LINE.at1km) / LINE.tenTimesFarther);

/** The estimate for a place, in dBm on the line from France, or null for "not enough records". It is good for shades and for answerOf, but never show the
 *  number: in the Philippines it is too high. `masts` are those of one network near the place: [{ km, samples, spread }], where `samples` is how often
 *  phones heard the mast. */
export function estimate(masts) {
  const far = Math.min(Infinity, ...masts.map((mast) => distance(mast.km, mast)));
  return far <= REACH_KM ? strengthAt(far) : null;
}
