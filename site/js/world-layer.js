// Draws the files of the world on the map: the land, the squares with speeds, and the smooth grid of one network. The graphics chip gets one small picture
// for each file and draws it at any zoom. While a file is on its way, its place shows the coarser one that is already here.

import { EDGE_METRES, between, tint } from './layer.js';
import { toMap } from './projection.js';
import { LIMITS } from './strength.js';
import { MOST_FILES, inView, placeOf, tileNow } from './world-tiles.js';

/** From this zoom on the background map is there. Farther out we do without it: its few tiles for the whole world have 2.6 megabytes. */
export const STREETS = 3.5;

const VERTEX = `#version 300 es
uniform vec4 box;  // where the file is on the screen
uniform vec4 part; // and which of its dots are there
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(mix(box.xy, box.zw, corner), 0., 1.);
  at = mix(part.xy, part.zw, corner);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp usampler2D;
in vec2 at;
uniform vec3 colors[6]; // the land, and the steps
uniform float tint;     // how strong the colours are
out vec4 color;`;

const FRAGMENTS = {
  // One bit for each square.
  land: `${HEAD}
uniform usampler2D dots;
uniform bool whole;
bool land(ivec2 cell) {
  ivec2 all = ivec2(textureSize(dots, 0).x * 8, textureSize(dots, 0).y);
  cell = ivec2((cell.x + all.x) % all.x, clamp(cell.y, 0, all.y - 1));
  return (texelFetch(dots, ivec2(cell.x >> 3, cell.y), 0).r >> uint(cell.x & 7) & 1u) == 1u;
}
void main() {
  ivec2 cell = ivec2(floor(at));
  if (!land(cell)) discard;
  // The file has one square too many along every coast. While no water of the background map covers it, we take it away.
  if (whole) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (!land(cell + ivec2(x, y))) discard;
  color = vec4(colors[0], 1.);
}`,
  // 1 to 5 is the step of the colour. 6 to 10 the same from few phones: close by, such a square is half as wide. All other numbers have no colour.
  squares: `${HEAD}
uniform usampler2D dots;
uniform bool whole;
void main() {
  int step = int(texelFetch(dots, ivec2(floor(at)), 0).r);
  if (step == 0 || step > 10) discard;
  if (step > 5) {
    vec2 away = abs(fract(at) - .5);
    if (!whole && max(away.x, away.y) > .25) discard;
    step -= 5;
  }
  color = vec4(mix(colors[0], colors[step], tint), 1.);
}`,
  // The same curve and the same edges as in layer.js.
  grid: `${HEAD}
uniform sampler2D dots;
uniform float soft;
uniform vec2 outline;
uniform float many; // dots of the grid for each pixel of the screen
vec4 spline(float f) {
  float g = 1. - f;
  return vec4(g * g * g, 3. * f * f * f - 6. * f * f + 4., 3. * g * g * g - 6. * g * g + 4., f * f * f) / 6.;
}
float look(vec2 place) {
  vec2 all = vec2(textureSize(dots, 0));
  vec2 p = place - .5;
  vec4 x = spline(fract(p.x)), y = spline(fract(p.y));
  vec4 s = vec4(x.x + x.y, x.z + x.w, y.x + y.y, y.z + y.w);
  vec4 o = floor(p).xxyy + vec4(-.5, 1.5, -.5, 1.5) + vec4(x.y, x.w, y.y, y.w) / s;
  o /= all.xxyy;
  return (texture(dots, o.xz).r * s.x + texture(dots, o.yz).r * s.y) * s.z + (texture(dots, o.xw).r * s.x + texture(dots, o.yw).r * s.y) * s.w;
}
// From far away a pixel stands for several dots: then it is the average of those with a colour, if they are at least two of four, as in half() of layer.js.
float around() {
  float count = 0., sum = 0.;
  for (int i = 0; i < 4; i++) {
    float one = look(at + many * (vec2(i & 1, i >> 1) - .5) * .5) * 255.;
    if (one >= ${LIMITS[0].toFixed(1)}) { count++; sum += one; }
  }
  return count > 1. ? sum / count : 0.;
}
void main() {
  float here = many > 1.2 ? around() : look(at) * 255.;
  float edge = clamp(fwidth(here) * soft, .2, 25.);
  float first = smoothstep(-edge, edge, here - ${LIMITS[0].toFixed(1)});
  vec3 paint = mix(colors[0], mix(colors[0], colors[1], tint), first);
  paint = mix(paint, mix(colors[0], colors[2], tint), smoothstep(-edge, edge, here - ${LIMITS[1].toFixed(1)}));
  float line = 1. - smoothstep(outline.x - .5, outline.x + .5, abs(here - ${LIMITS[0].toFixed(1)}) / max(fwidth(here), .0001));
  paint = mix(paint, colors[2], line * outline.y);
  float seen = max(first, line * outline.y);
  color = vec4(paint, 1.) * seen;
}`,
};

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

export class WorldLayer {
  type = 'custom';
  id = 'world';
  programs = {};
  pictures = new Map(); // bytes -> picture on the graphics chip, the one used last at the end
  shown = null;
  land = null; // { bytes, width }, as soon as it is there. Until then the colours lie on white, so no sea ever looks like land
  isBare = true; // no water of the background map lies on ours yet

  /** colors: { land: [1], mobile: [5], home: [5], signal: [2] }. */
  constructor(colors) {
    this.colors = Object.fromEntries(Object.entries(colors).map(([name, some]) => [name, some.map(rgb)]));
  }

  /** What to draw on the land: { levels, look: 'squares', set } or { levels, look: 'grid', network }, or null for the land alone. world.js explains the levels. */
  show(shown) {
    this.shown = shown;
    this.map?.triggerRepaint();
  }

  onAdd(map, gl) {
    this.map = map;
    this.pictures.clear(); // those of a graphics chip that was gone for a moment are gone too
    for (const [name, code] of Object.entries(FRAGMENTS)) {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, code]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      const at = Object.fromEntries(['box', 'part', 'colors', 'tint', 'dots', 'whole', 'soft', 'outline', 'many'].map((one) => [one, gl.getUniformLocation(program, one)]));
      this.programs[name] = { program, at };
    }
    this.vertices = gl.createVertexArray();
  }

  onRemove(map, gl) {
    Object.values(this.programs).forEach(({ program }) => gl.deleteProgram(program));
    gl.deleteVertexArray(this.vertices);
    this.pictures.forEach((picture) => gl.deleteTexture(picture));
    this.pictures.clear();
    this.map = null;
  }

  /** Puts a file on the graphics chip the first time it is needed, and takes the oldest away when there are many. smooth: read between the dots. */
  use(gl, bytes, width, height, smooth) {
    gl.activeTexture(gl.TEXTURE0);
    const known = this.pictures.get(bytes);
    if (known) {
      this.pictures.delete(bytes);
      this.pictures.set(bytes, known);
      return gl.bindTexture(gl.TEXTURE_2D, known);
    }
    const picture = gl.createTexture();
    this.pictures.set(bytes, picture);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    for (const [name, value] of [[gl.UNPACK_ALIGNMENT, 1], [gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false]]) gl.pixelStorei(name, value);
    if (smooth) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, width, height, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, bytes);
    const filter = smooth ? gl.LINEAR : gl.NEAREST;
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    for (const [old, one] of this.pictures) {
      if (this.pictures.size <= MOST_FILES) break;
      if (old === this.land?.bytes) continue;
      gl.deleteTexture(one);
      this.pictures.delete(old);
    }
  }

  /** The corners of the screen in parts of the world: west, north, east, south. West of 0 and east of 1 the world begins again. */
  view() {
    const { clientWidth, clientHeight } = this.map.getCanvas();
    const [[west, north], [east, south]] = [[0, 0], [clientWidth, clientHeight]].map((corner) => { const { lng, lat } = this.map.unproject(corner); return toMap(lng, lat); });
    return [west, north, east, south];
  }

  render(gl) {
    const view = this.view();
    const zoom = this.map.getZoom();
    gl.bindVertexArray(this.vertices);
    if (this.land) this.drawLand(gl, view, zoom);
    if (this.shown) this.drawShown(gl, view, zoom);
    gl.bindVertexArray(null);
  }

  drawLand(gl, view, zoom) {
    const { bytes, width } = this.land;
    this.start(gl, 'land', this.colors.land, zoom);
    gl.uniform1i(this.programs.land.at.whole, this.isBare || zoom < STREETS ? 1 : 0);
    for (const { column } of inView(view, 0)) this.draw(gl, 'land', view, { column, row: 0, file: 0 }, bytes, width / 8, width, { width, edge: 0, left: 0, top: 0 });
  }

  drawShown(gl, view, zoom) {
    const { levels, look, set, network } = this.shown;
    const now = levels.findLastIndex(({ from }) => zoom >= from);
    const level = levels[now];
    const { at } = this.programs[look];
    this.start(gl, look, [...this.colors.land, ...this.colors[set ?? 'signal']], zoom);
    const pixels = gl.drawingBufferWidth / (view[2] - view[0]); // of the whole world
    if (look === 'grid') {
      const sharp = gl.drawingBufferWidth / this.map.getCanvas().clientWidth;
      const metres = (40075017 / pixels) * Math.cos((this.map.getCenter().lat * Math.PI) / 180);
      gl.uniform1f(at.soft, Math.max(0.75, EDGE_METRES / metres));
      gl.uniform2f(at.outline, 0.5 * sharp, between(zoom, [6.5, 0], [8.5, 0.8]));
    }
    for (const place of inView(view, level.file)) {
      if (!level.exists(place.name)) continue;
      // Its own file, or the one around it while it is on its way.
      const found = levels.slice(0, now + 1).reverse().map((one) => ({ one, tile: tileNow(one.path(place.name.slice(0, one.file))) })).find(({ tile }) => tile);
      if (!found) continue;
      const { one: { width, size, file, edge }, tile } = found;
      const wide = width + 2 * edge;
      const bytes = look === 'grid' ? gridOf(tile, network, wide) : mapOf(tile, width);
      if (!bytes) continue;
      const [column, row] = placeOf(place.name.slice(file) || '0'); // the place may be a small part of a file from farther away
      const share = width / 2 ** (level.file - file);
      if (look === 'grid') gl.uniform1f(at.many, 2 ** size / pixels);
      else gl.uniform1i(at.whole, size < 16 ? 1 : 0);
      this.draw(gl, look, view, { ...place, file: level.file }, bytes, wide, wide, { width: share, edge, left: column * share, top: row * share }, look === 'grid');
    }
  }

  start(gl, look, colors, zoom) {
    const { program, at } = this.programs[look];
    gl.useProgram(program);
    gl.uniform3fv(at.colors, colors.flat());
    gl.uniform1f(at.tint, tint(zoom));
    gl.uniform1i(at.dots, 0);
  }

  /** One file, or a part of it, cut at the edge of the screen: far beyond it the numbers of a graphics chip are no longer exact. */
  draw(gl, look, [west, north, east, south], { column, row, file }, bytes, wide, high, { width, edge, left, top }, smooth = false) {
    const count = 2 ** file;
    const [x0, x1] = [Math.max(west, column / count), Math.min(east, (column + 1) / count)];
    const [y0, y1] = [Math.max(north, row / count), Math.min(south, (row + 1) / count)];
    if (x0 >= x1 || y0 >= y1) return;
    const { at } = this.programs[look];
    this.use(gl, bytes, wide, high, smooth);
    const [across, down] = [(x) => (2 * (x - west)) / (east - west) - 1, (y) => 1 - (2 * (y - north)) / (south - north)];
    gl.uniform4f(at.box, across(x0), down(y0), across(x1), down(y1));
    const [dotX, dotY] = [(x) => (x * count - column) * width + left + edge, (y) => (y * count - row) * width + top + edge];
    gl.uniform4f(at.part, dotX(x0), dotY(y0), dotX(x1), dotY(y1));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

/** The squares of a file, without the numbers behind them. The same object every time: it is the name of the picture on the graphics chip. */
export const mapOf = (tile, width) => (tile.map ??= tile.bytes.subarray(0, width ** 2));

/** The grid of one network in a file, or undefined when it has none there. A file from farther away has only one network and does not name it. */
export function gridOf(tile, network, wide) {
  const n = (tile.head.networks ?? [network]).indexOf(network);
  return n < 0 ? undefined : ((tile.grids ??= {})[network] ??= tile.bytes.subarray(n * wide ** 2, (n + 1) * wide ** 2));
}
