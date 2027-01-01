// The buttons at the top: the networks around the center of the map, then Speed. They stay on one line, so the map doesn't
// jump when they change. A long row scrolls sideways, with Speed always visible. Only a few names in large text can wrap.

import { h, icon, refill } from './dom.js';
import { t } from './words.js';

const FEW = 3;
const LETTERS = 15; // px, same as --text-m in css/tokens.css

/** choose(i) is called with the index of a button. */
export function networkRow(choose) {
  const row = h('fieldset', { class: 'networks', onscroll: mark });

  /** choices: [{ id, name }], with Speed last. hint: text to show if there are no networks. */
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

  // Only for touch and mouse, because the keyboard already moves through all buttons.
  const more = h('button', { type: 'button', class: 'icon more', tabindex: '-1', 'aria-hidden': 'true', onclick: (event) => {
    event.preventDefault();
    row.scrollTo({ left: atEnd() ? 0 : row.scrollLeft + 0.6 * row.clientWidth, behavior: 'smooth' });
  } }, icon('more'));

  const atEnd = () => row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
  const isLong = () => row.scrollWidth > row.clientWidth + 2;

  /** Slightly less space between the names is often enough. Otherwise an arrow before Speed shows that there are more. */
  function fit() {
    row.classList.remove('tight', 'long', 'lines');
    const isLarge = parseFloat(getComputedStyle(row).fontSize) > LETTERS;
    for (const less of ['tight', isLarge && row.querySelectorAll('label').length <= FEW + 1 ? 'lines' : 'long']) if (isLong()) row.classList.add(less);
    mark();
  }

  function mark() {
    row.classList.toggle('end', atEnd());
  }

  /** Scrolls the selected network into view. */
  function show() {
    fit();
    const chosen = row.querySelector(':checked')?.parentElement;
    if (!chosen || chosen.classList.contains('apart')) return;
    const room = row.clientWidth - row.querySelector('.apart').offsetWidth;
    if (chosen.offsetLeft < row.scrollLeft || chosen.offsetLeft + chosen.offsetWidth > row.scrollLeft + room) row.scrollLeft = chosen.offsetLeft - (room - chosen.offsetWidth) / 2;
  }

  new ResizeObserver(show).observe(row); // also when the page gets wider or the font loads
  return { element: row, draw, choose(i) { row.querySelectorAll('[name=network]')[i].checked = true; show(); } };
}
