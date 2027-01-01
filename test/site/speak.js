// Loads the page texts in Node, without a server.
import { cutWords } from '../../tools/site.js';
import { addWords, readWords } from '../../site/js/words.js';

const parts = cutWords();

/** Makes t() use the texts of these parts, such as speak('map', 'about'). */
export async function speak(page, ...more) {
  const { document, fetch } = globalThis;
  globalThis.document = {}; // for the page title
  globalThis.fetch = async (path) => Response.json(parts[/^i18n\/(\w+)\.json$/.exec(path)[1]]);
  try {
    await readWords(page);
    for (const part of more) await addWords(part);
  } finally {
    Object.assign(globalThis, { document, fetch });
  }
}
