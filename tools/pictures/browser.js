// Opens the Chrome of this computer, for the tests and to turn drawings into pictures.
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const PLACES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
];

/** Where Chrome is on this computer, or undefined when we do not find it. CHROME_PATH can say it. */
export const chrome = process.env.CHROME_PATH || PLACES.find(existsSync);

export async function open() {
  if (!chrome) throw new Error('This needs Google Chrome or Chromium. If it is not in the usual place, write its path into CHROME_PATH.');
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, timeout: 120_000, protocolTimeout: 100_000, args: ['--enable-unsafe-swiftshader'] }); // draws the map also where there is no graphics chip. A busy computer may need long to start it
  // Chrome's crash reporter and updater live on for minutes after it, with the same outputs. Without this our program would wait for them.
  for (const output of [browser.process().stdout, browser.process().stderr]) output?.unref();
  return browser;
}

/** A picture of an SVG at width x height. What the drawing leaves open stays transparent. */
export async function picture(browser, svg, file, width, height = width) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.setContent(`<!doctype html><style>*{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}
