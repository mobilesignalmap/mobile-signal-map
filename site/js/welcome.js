// The introduction: a sheet on phones, a dialog on computers. It opens by itself until it has been closed once.

import { h, icon, refill } from './dom.js';
import { logo, town } from './pictures.js';
import { t } from './words.js';

const KEY = 'mobile-signal-map-welcome';

/** Whether it may open by itself. Not without local storage, because it would come back on every visit. */
export function isNew() {
  try {
    if (localStorage.getItem(KEY) === 'closed') return false;
    localStorage.setItem(KEY, 'open');
    return true;
  } catch {
    return false;
  }
}

function keepClosed() {
  try { localStorage.setItem(KEY, 'closed'); } catch { /* without storage it doesn't open by itself anyway */ }
}

/**
 * locate() runs after "Use my location", and closed(byKeys) whenever the introduction closes.
 * shared: the visitor opened a link to a place. The button to that place is the main one then, and the returned function
 * sets the name of the place. world: the map starts with the world, and philippines() switches to the Philippine map.
 */
export function openWelcome({ networks, world, philippines, shared, locate, closed }) {
  let place = ''; // name of the shared place, once it's loaded
  let isNear = false; // whether that's the name of the nearest town
  let byKeys = false;
  const leave = () => { keepClosed(); dialog.close(); }; // right away, because the "close" event comes later, maybe after a reload
  const dialog = h('dialog', {
    id: 'welcome', class: shared && 'shared', 'aria-labelledby': 'welcome-title',
    onclick: ({ target }) => target === dialog && leave(), // a click next to the sheet
    onkeydown: () => { byKeys = true; },
    onpointerdown: () => { byKeys = false; },
  });

  function draw() {
    const names = networks?.map(({ name }) => name).join(', ');
    const own = (key, values) => t(`${world ? 'world.' : ''}welcome.${key}`, values); // texts that differ on the world map
    const row = (kind) => h('li', {}, town(kind === 'speed' ? 'mobile' : kind), h('div', {}, h('b', {}, kind === 'signal' ? own('signal.name', { names }) : t(`welcome.${kind}.name`)), h('p', {}, t(`welcome.${kind}.text`)),
      kind !== 'none' && h('p', { class: 'small' }, kind === 'signal' ? own('signal.more') : t(`welcome.${kind}.more`))));
    const way = (main, onclick, ...content) => h('button', { type: 'button', class: main ? 'button main' : 'button', onclick }, content);
    const look = way(shared, leave, !shared ? t('welcome.look') : place && !isNear ? t('welcome.see', { place }) : t('welcome.shared'));
    const mine = way(!shared, () => { leave(); locate(); }, icon('locate'), t('welcome.locate'));
    refill(dialog, h('div', { class: 'inside' },
      h('p', { class: 'brand' }, logo(), h('span', {}, t('name'), h('small', {}, t(world ? 'world.face' : 'country')))),
      h('h2', { id: 'welcome-title', tabindex: '-1', autofocus: true }, !shared ? own('title') : !place ? t('welcome.titleThere') : t(isNear ? 'world.welcome.titleNear' : 'welcome.titleOf', { place })),
      h('ul', {}, ['speed', 'signal', 'none'].map(row)),
      h('p', {}, own('tap')),
      h('div', { class: 'ways' }, shared ? [look, mine] : [mine, look]),
      world && h('p', { class: 'elsewhere' }, h('button', { type: 'button', class: 'link', onclick: () => { leave(); philippines(); } }, t('world.welcome.philippines'))),
      h('p', { class: 'small' }, t('welcome.note'))));
  }

  draw();
  dialog.addEventListener('close', () => {
    keepClosed(); // for the Escape key
    dialog.remove();
    closed(byKeys);
  });
  document.body.append(dialog);
  dialog.showModal();
  return shared && ((name, near = false) => {
    [place, isNear] = [name, near];
    draw();
  });
}
