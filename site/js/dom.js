// DOM helpers. Text is always added as text, never as HTML.

/** h('a', { href: '#' }, 'Home'). Attributes that start with "on" are listeners. null and false are skipped. */
export const h = (tag, attributes, ...children) => build(document.createElement(tag), attributes, children);

/** The same for SVG: s('svg', { viewBox: '0 0 32 32' }, s('path', { d })). */
export const s = (tag, attributes, ...children) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), attributes, children);

function build(element, attributes, children) {
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...real(children));
  return element;
}

/** Replaces the content of an element. Children can be lists. null and false are skipped. */
export const refill = (element, ...children) => element.replaceChildren(...real(children));

const real = (children) => children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false);

/** A color from css/tokens.css. */
export const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

const ICONS = {
  search: 'M9 3.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11ZM13 13l4 4',
  close: 'M5 5l10 10M15 5 5 15',
  locate: 'M10 5.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9ZM10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4',
  in: 'M10 4v12M4 10h12',
  out: 'M4 10h12',
  more: 'M8 5l5 5-5 5',
};

export const icon = (name) => s('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));
