// Opens the locally installed Chrome, for the tests and for rendering images.
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const PLACES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
];

/** The path of Chrome, or undefined if it isn't found. CHROME_PATH overrides it. */
export const chrome = process.env.CHROME_PATH || PLACES.find(existsSync);

export async function open() {
  if (!chrome) throw new Error('Google Chrome or Chromium not found. Set CHROME_PATH if it\'s in a non-standard location.');
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, timeout: 120_000, protocolTimeout: 100_000, args: ['--enable-unsafe-swiftshader'] }); // SwiftShader draws the map without a GPU. The timeouts are long because Chrome can start slowly on a busy computer
  // Chrome's crash reporter and updater keep running for minutes after it closes, with the same outputs. Without unref(), Node would wait
  // for them.
  for (const output of [browser.process().stdout, browser.process().stderr]) output?.unref();
  return browser;
}

/** Renders an SVG to an image of width x height with a transparent background. */
export async function picture(browser, svg, file, width, height = width) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.setContent(`<!doctype html><style>*{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}
