// Draws the land and, on top of it, the grid of one network in one flat color per level. This is done for every pixel, so the
// edges stay sharp at any zoom. Where the network has no color, small dots show that mobile data works on some network.

import { dot, HERE, LIMITS } from './strength.js';

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`; // one triangle that covers the whole screen

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D land;
uniform sampler2D grid;   // of the network
uniform sampler2D works;
uniform bool sea;      // draw the sea instead of the land
uniform bvec2 has;     // whether to draw a network, and the dots
uniform vec4 view;     // grid position of the lower left corner of the screen, and grid cells per pixel
uniform vec3 colors[4]; // land, level 1, level 2, dots
uniform float soft;    // edge width in pixels
uniform float far;     // how much coarser the grid is read than the screen resolution
uniform float tint;    // opacity of the colors
uniform vec2 outline;  // half its width in pixels, and its opacity
uniform float sharp;   // device pixel ratio
uniform float least;   // minimum space between the dots of the pattern, in CSS pixels
out vec4 color;

vec4 spline(float f) {
  float g = 1. - f;
  return vec4(g * g * g, 3. * f * f * f - 6. * f * f + 4., 3. * g * g * g - 6. * g * g + 4., f * f * f) / 6.;
}

// Cubic B-spline over 4 x 4 cells, in four bilinear lookups.
float look(sampler2D dots, vec2 at, int size) {
  vec2 all = vec2(textureSize(dots, size));
  vec2 p = at / float(1 << size) - .5;
  vec4 x = spline(fract(p.x)), y = spline(fract(p.y));
  vec4 s = vec4(x.x + x.y, x.z + x.w, y.x + y.y, y.z + y.w);
  vec4 o = floor(p).xxyy + vec4(-.5, 1.5, -.5, 1.5) + vec4(x.y, x.w, y.y, y.w) / s;
  o /= all.xxyy;
  float z = float(size);
  return (textureLod(dots, o.xz, z).r * s.x + textureLod(dots, o.yz, z).r * s.y) * s.z
       + (textureLod(dots, o.xw, z).r * s.x + textureLod(dots, o.yw, z).r * s.y) * s.w;
}

float between(sampler2D dots, vec2 at) {
  float size = clamp(log2(view.z) + far, 0., 5.);
  float fine = look(dots, at, int(size));
  return fract(size) > 0. ? mix(fine, look(dots, at, int(size) + 1), fract(size)) : fine;
}

// Dots at fixed positions on the map. Each one is drawn completely or not at all, based on its center.
float pattern(vec2 at, float gap, float shift, float radius) {
  vec2 middle = (floor(at / gap - shift + .5) + shift) * gap;
  float area = max(0., log2(view.z * 1.5 * sharp)); // zoomed out, use the majority of the cells around it
  vec2 place = area > 0. ? middle : floor(middle) + .5;
  float share = textureLod(works, place / vec2(textureSize(works, 0)), area).r;
  return step(.5, share) * (1. - smoothstep(radius - .5, radius + .5, distance(at, middle) / view.z));
}

void main() {
  vec2 at = view.xy + gl_FragCoord.xy * view.zw;
  vec3 paint = colors[0];
  if (has.y) {
    // Zooming adds or removes every second dot, which keeps the space between them between least and 1.4 times least.
    float rows = ceil(2. * log2(least * sharp * view.z));
    bool shifted = mod(rows, 2.) > .5;
    float gap = exp2((shifted ? rows + 1. : rows) / 2.);
    float radius = (.5 + least * .09) * sharp;
    float dots = max(pattern(at, gap, 0., radius), shifted ? pattern(at, gap, .5, radius) : 0.);
    paint = mix(paint, colors[3], dots);
  }
  if (has.x) {
    float here = between(grid, at) * 255.;
    float edge = clamp(fwidth(here) * soft, .2, 25.);
    paint = mix(paint, mix(colors[0], colors[1], tint), smoothstep(-edge, edge, here - ${LIMITS[0].toFixed(1)}));
    paint = mix(paint, mix(colors[0], colors[2], tint), smoothstep(-edge, edge, here - ${LIMITS[1].toFixed(1)}));
    // A thin line where the signal ends, because the lighter color is too close to the gray of the land.
    float line = 1. - smoothstep(outline.x - .5, outline.x + .5, abs(here - ${LIMITS[0].toFixed(1)}) / max(fwidth(here), .0001));
    paint = mix(paint, colors[2], line * outline.y);
  }
  float coast = between(land, at);
  float shore = clamp(fwidth(coast) * .75, .002, .5);
  float dry = smoothstep(-shore, shore, coast - .5);
  color = vec4(paint, 1) * (sea ? 1. - dry : dry);
}`;

/** Interpolates between two values over a range of zooms. */
export const between = (at, [a, from], [b, to]) => from + (to - from) * Math.max(0, Math.min(1, (at - a) / (b - a)));

/**
 * Strength of the colors by zoom: [zoom, strength]. Paler at street level, where one level often fills the whole screen.
 * The legend does the same.
 */
export const FADE = [[9, 1], [12, 0.8]];
export const tint = (zoom) => between(zoom, ...FADE);

const SMALLEST = 6; // number of smaller sizes of a grid, each half as wide
export const EDGE_METRES = 60; // edges are at least this soft when zoomed in, because the estimate isn't exact to a street
const UNIFORMS = ['land', 'grid', 'works', 'sea', 'has', 'view', 'colors', 'soft', 'far', 'tint', 'outline', 'sharp', 'least'];

export class StrengthLayer {
  type = 'custom';
  textures = new Map(); // grid -> texture

  /**
   * colors: land, level 1, level 2 and dots. The layer with the ID 'sea' covers everything that isn't land, in its only
   * color.
   */
  constructor(id, frame, land, colors) {
    this.id = id;
    this.frame = frame;
    this.land = land;
    this.colors = colors.flatMap((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255));
    this.shown = {};
  }

  /**
   * The grid of a network, and the squares where mobile data works. Both are optional. oneColor: show where, but not how
   * strong.
   */
  show({ grid, works, oneColor } = {}) {
    this.shown = { grid, works, oneColor };
    this.map?.triggerRepaint();
  }

  onAdd(map, gl) {
    this.map = map;
    const program = this.program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    this.at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
    this.vertices = gl.createVertexArray();
  }

  onRemove(map, gl) {
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vertices);
    this.textures.forEach((texture) => gl.deleteTexture(texture));
    this.textures.clear();
    this.map = null;
  }

  /** Binds the texture of a grid. The first time, it's uploaded in full and in smaller sizes. */
  use(gl, place, bytes) {
    gl.activeTexture(gl.TEXTURE0 + place);
    if (this.textures.has(bytes)) return gl.bindTexture(gl.TEXTURE_2D, this.textures.get(bytes));
    const { width, height } = this.frame;
    const texture = gl.createTexture();
    this.textures.set(bytes, texture);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [[gl.UNPACK_ALIGNMENT, 1], [gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false]]) gl.pixelStorei(name, value);
    const dots = bytes === this.shown.works?.bytes;
    let grid = { width, height, bytes: dots ? bytes.map((value) => (value === HERE ? 255 : 0)) : bytes };
    const put = (size) => gl.texImage2D(gl.TEXTURE_2D, size, gl.R8, grid.width, grid.height, 0, gl.RED, gl.UNSIGNED_BYTE, grid.bytes);
    put(0);
    for (const [name, value] of [[gl.TEXTURE_MAX_LEVEL, SMALLEST], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    if (dots) return gl.generateMipmap(gl.TEXTURE_2D); // plain average: a dot is drawn if mobile data works in more than half of the area around it
    for (let size = 1; size <= SMALLEST; size++) {
      grid = half(grid);
      put(size);
    }
  }

  render(gl) {
    const { clientWidth, clientHeight } = this.map.getCanvas();
    const [from, to] = [[0, clientHeight], [clientWidth, 0]].map((corner) => {
      const { lng, lat } = this.map.unproject(corner);
      return dot(this.frame, lng, lat);
    });
    const [across, up] = [(to[0] - from[0]) / gl.drawingBufferWidth, (to[1] - from[1]) / gl.drawingBufferHeight];
    const metres = (40075017 / this.frame.world) * across; // per pixel, accurate enough for a country near the equator
    const sharp = gl.drawingBufferWidth / clientWidth;
    const { grid, works, oneColor } = this.shown;
    gl.useProgram(this.program);
    [this.land, grid ?? this.land, works?.bytes ?? this.land].forEach((bytes, place) => this.use(gl, place, bytes));
    gl.uniform1i(this.at.land, 0);
    gl.uniform1i(this.at.grid, 1);
    gl.uniform1i(this.at.works, 2);
    gl.uniform1i(this.at.sea, this.id === 'sea' ? 1 : 0);
    gl.uniform2i(this.at.has, grid ? 1 : 0, works ? 1 : 0);
    gl.uniform4f(this.at.view, ...from, across, up);
    const [land, first, second, dots] = [0, 3, 6, 9].map((at) => this.colors.slice(at, at + 3));
    gl.uniform3fv(this.at.colors, [...land, ...first, ...(oneColor ? first : second), ...dots]);
    gl.uniform1f(this.at.soft, Math.max(0.75, EDGE_METRES / metres));
    gl.uniform1f(this.at.far, between(this.map.getZoom(), [5.5, 0.4], [9, 0]));
    gl.uniform1f(this.at.tint, tint(this.map.getZoom()));
    gl.uniform2f(this.at.outline, 0.5 * sharp, between(this.map.getZoom(), [6.5, 0], [8.5, 0.8]));
    gl.uniform1f(this.at.sharp, sharp);
    gl.uniform1f(this.at.least, between(this.map.getZoom(), [5.5, 3.5], [10, 8]));
    gl.bindVertexArray(this.vertices);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

/**
 * The grid at half the size: of each four cells, the average of the colored ones, if there are at least two. Using the
 * strongest would color far too much. When zoomed out, Globe would be strong on 6 to 12% of the land instead of 1.4%.
 */
function half({ width, height, bytes }) {
  const small = { width: width >> 1, height: height >> 1 };
  small.bytes = new Uint8Array(small.width * small.height);
  for (let row = 0, to = 0; row < small.height; row++) {
    for (let column = 0; column < small.width; column++, to++) {
      const from = (row * width + column) * 2;
      let [count, sum] = [0, 0];
      for (const at of [from, from + 1, from + width, from + width + 1]) {
        if (bytes[at] < LIMITS[0]) continue;
        count++;
        sum += bytes[at];
      }
      if (count > 1) small.bytes[to] = sum / count;
    }
  }
  return small;
}
