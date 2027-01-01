// The words of a page for tests in Node, where no website gives them out.
import { cutWords } from '../../tools/site.js';
import { addWords, readWords } from '../../site/js/words.js';

const parts = cutWords();

/** From now on t() has the words of these parts: speak('map', 'about'). */
export async function speak(page, ...more) {
  const { document, fetch } = globalThis;
  globalThis.document = {}; // for the title
  globalThis.fetch = async (path) => Response.json(parts[/^i18n\/(\w+)\.json$/.exec(path)[1]]);
  try {
    await readWords(page);
    for (const part of more) await addWords(part);
  } finally {
    Object.assign(globalThis, { document, fetch });
  }
}
