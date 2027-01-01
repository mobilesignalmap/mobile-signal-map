// The projection of web maps (Mercator). In it the world is 1 wide and 1 high, and 0, 0 is the upper left corner.

export const toMap = (lon, lat) => [lon / 360 + 0.5, 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)];

/** The way back: longitude and latitude. */
export const toEarth = (x, y) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
