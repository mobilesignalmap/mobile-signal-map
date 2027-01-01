// The buttons at the top: the networks around the middle of the map, and Speed at the end. They stand in one line, however many networks there are, so the map does not
// jump when they change. A long row can be pushed sideways, and Speed always stays in sight. Only somebody who has larger letters gets a second line for a few names.

import { h, icon, refill } from './dom.js';
import { t } from './words.js';

const FEW = 3;
const LETTERS = 15; // pixels: --text-m in css/tokens.css

/** choose(i) is called with the place of a button in the row. */
export function networkRow(choose) {
  const row = h('fieldset', { class: 'networks', onscroll: mark });

  /** choices: [{ id, name }], the speed last. hint: words in place of the networks when there are none. */
  function draw(choices, chosen, hint) {
    const last = choices.length - 1;
    refill(row, h('legend', { class: 'hidden' }, t('networks')), hint && h('p', { class: 'hint' }, hint), choices.map(({ id, name }, i) => {
      const input = h('input', { type: 'radio', name: 'network', value: id, onchange: () => choose(i) });
      input.checked = i === chosen;
      return h('label', { class: i === last ? 'apart' : null }, input, i === last && last > 0 && more, h('span', {}, name));
    }));
    row.scrollLeft = 0;
    show();
  }

  // The keyboard walks through all buttons by itself, so this one is only for fingers and the mouse.
  const more = h('button', { type: 'button', class: 'icon more', tabindex: '-1', 'aria-hidden': 'true', onclick: (event) => {
    event.preventDefault();
    row.scrollTo({ left: atEnd() ? 0 : row.scrollLeft + 0.6 * row.clientWidth, behavior: 'smooth' });
  } }, icon('more'));

  const atEnd = () => row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
  const isLong = () => row.scrollWidth > row.clientWidth + 2;

  /** Often a little less space between the names is enough. Else an arrow before the speed says that there are more. */
  function fit() {
    row.classList.remove('tight', 'long', 'lines');
    const isLarge = parseFloat(getComputedStyle(row).fontSize) > LETTERS;
    for (const less of ['tight', isLarge && row.querySelectorAll('label').length <= FEW + 1 ? 'lines' : 'long']) if (isLong()) row.classList.add(less);
    mark();
  }

  function mark() {
    row.classList.toggle('end', atEnd());
  }

  /** Pushes the row until the chosen network is in sight. */
  function show() {
    fit();
    const chosen = row.querySelector(':checked')?.parentElement;
    if (!chosen || chosen.classList.contains('apart')) return;
    const room = row.clientWidth - row.querySelector('.apart').offsetWidth;
    if (chosen.offsetLeft < row.scrollLeft || chosen.offsetLeft + chosen.offsetWidth > row.scrollLeft + room) row.scrollLeft = chosen.offsetLeft - (room - chosen.offsetWidth) / 2;
  }

  new ResizeObserver(show).observe(row); // also when the page gets wider, or its letters arrive
  return { element: row, draw, choose(i) { row.querySelectorAll('[name=network]')[i].checked = true; show(); } };
}
