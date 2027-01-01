// The introduction: a small sheet on phones, a dialog on computers. It opens by itself until somebody has closed it once.

import { h, icon, refill } from './dom.js';
import { logo, town } from './pictures.js';
import { t } from './words.js';

const KEY = 'mobile-signal-map-welcome';

/** Whether it may open by itself. Not where the browser keeps nothing: there it would come back on every visit. */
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
  try { localStorage.setItem(KEY, 'closed'); } catch { /* then it does not open by itself anyway */ }
}

/** locate() runs after "Use my location", and closed(byKeys) after every way out. shared: the reader came with a link to a place. Then the way there is the
 *  main one, and the introduction names the place once somebody calls the function that this gives back. world: the map begins with the world. Then
 *  philippines() leads to the country that it knows best. */
export function openWelcome({ networks, world, philippines, shared, locate, closed }) {
  let place = ''; // the name of the shared one, once we know it
  let isNear = false; // or that of the nearest town
  let byKeys = false;
  const leave = () => { keepClosed(); dialog.close(); }; // at once: the event 'close' comes a moment later, perhaps after a reload
  const dialog = h('dialog', {
    id: 'welcome', class: shared && 'shared', 'aria-labelledby': 'welcome-title',
    onclick: ({ target }) => target === dialog && leave(), // the click was beside the sheet
    onkeydown: () => { byKeys = true; },
    onpointerdown: () => { byKeys = false; },
  });

  function draw() {
    const names = networks?.map(({ name }) => name).join(', ');
    const own = (key, values) => t(`${world ? 'world.' : ''}welcome.${key}`, values); // what is different in the world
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
    keepClosed(); // after Escape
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
