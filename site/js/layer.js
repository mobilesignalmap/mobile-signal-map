// Draws the land and, on it, the grid of one network as flat areas of one colour per level. It does so for every pixel, so the edges stay clean at any
// zoom. Where the network has no colour, small dots show that mobile internet works there on some network.

import { dot, HERE, LIMITS } from './strength.js';

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`; // one triangle over the whole screen

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D land;
uniform sampler2D grid;   // of the network
uniform sampler2D works;
uniform bool sea;      // draw the sea and not the land
uniform bvec2 has;     // whether there is a network to show, and the dots
uniform vec4 view;     // the dot of the grid at the lower left corner of the screen, and the dots per pixel
uniform vec3 colors[4]; // land, level 1, level 2, dots
uniform float soft;    // pixels
uniform float far;     // how much coarser the grid is read than the screen could show
uniform float tint;    // how strong the colours are
uniform vec2 outline;  // half its width in pixels, and how strong it is
uniform float sharp;   // pixels of the screen per pixel of the page
uniform float least;   // space between the dots of the pattern, in pixels of the page
out vec4 color;

vec4 spline(float f) {
  float g = 1. - f;
  return vec4(g * g * g, 3. * f * f * f - 6. * f * f + 4., 3. * g * g * g - 6. * g * g + 4., f * f * f) / 6.;
}

// The smooth curve through 4 x 4 dots, read with four looks between dots.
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

// Dots that stand on the map and not on the screen. Each one is drawn whole or not at all: its middle decides.
float pattern(vec2 at, float gap, float shift, float radius) {
  vec2 middle = (floor(at / gap - shift + .5) + shift) * gap;
  float area = max(0., log2(view.z * 1.5 * sharp)); // from far away, what most of the few pixels around it say
  vec2 place = area > 0. ? middle : floor(middle) + .5;
  float share = textureLod(works, place / vec2(textureSize(works, 0)), area).r;
  return step(.5, share) * (1. - smoothstep(radius - .5, radius + .5, distance(at, middle) / view.z));
}

void main() {
  vec2 at = view.xy + gl_FragCoord.xy * view.zw;
  vec3 paint = colors[0];
  if (has.y) {
    // Closer or farther, every second dot goes or comes, so that the space between them stays between least and 1.4 times least.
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
    // A thin line where the signal ends. The paler colour alone is too close to the grey of the land.
    float line = 1. - smoothstep(outline.x - .5, outline.x + .5, abs(here - ${LIMITS[0].toFixed(1)}) / max(fwidth(here), .0001));
    paint = mix(paint, colors[2], line * outline.y);
  }
  float coast = between(land, at);
  float shore = clamp(fwidth(coast) * .75, .002, .5);
  float dry = smoothstep(-shore, shore, coast - .5);
  color = vec4(paint, 1) * (sea ? 1. - dry : dry);
}`;

/** A number that goes from one value to another between two zooms. */
export const between = (at, [a, from], [b, to]) => from + (to - from) * Math.max(0, Math.min(1, (at - a) / (b - a)));

/** Full colours from far away; paler among the streets, where one level often fills the whole screen: [zoom, how strong]. The key does the same. */
export const FADE = [[9, 1], [12, 0.8]];
export const tint = (zoom) => between(zoom, ...FADE);

const SMALLEST = 6; // how often a grid is halved
export const EDGE_METRES = 60; // close by, edges get as soft as this: the estimate cannot tell one street from the next
const UNIFORMS = ['land', 'grid', 'works', 'sea', 'has', 'view', 'colors', 'soft', 'far', 'tint', 'outline', 'sharp', 'least'];

export class StrengthLayer {
  type = 'custom';
  textures = new Map(); // from a grid to its picture on the graphics chip

  /** colors: of the land, of level 1 and 2, and of the dots. The layer with the id 'sea' covers what is not land, in its one color. */
  constructor(id, frame, land, colors) {
    this.id = id;
    this.frame = frame;
    this.land = land;
    this.colors = colors.flatMap((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255));
    this.shown = {};
  }

  /** The grid of a network and the squares where mobile internet works, each of them may be missing. oneColor: say only where, not how strong. */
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

  /** Puts a grid on the graphics chip, whole and in smaller sizes, the first time it is needed. */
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
    if (dots) return gl.generateMipmap(gl.TEXTURE_2D); // the plain average: a dot stands where more than half around it works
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
    const metres = (40075017 / this.frame.world) * across; // of one pixel; near enough in a country by the equator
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

/** The grid at half the size. Of four dots, the average of those with a colour, if they are at least two. The strongest of the
 *  four would paint far too much: seen from far away, Globe would be strong on 6 to 12% of the land, where the estimate says 1.4%. */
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
