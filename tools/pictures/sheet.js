// node tools/pictures/sheet.js   Puts the finished logo files and the marks of the levels on one sheet, in every size: build/shots/logo-sheet.png
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open } from './browser.js';

const path = (file) => join(import.meta.dirname, '../..', file);
const logo = (name, height, extra = '') => `<img src="../../brand/logo/${name}.svg" style="height:${height}px;${extra}">`;
const icon = (name, size, extra = '') => `<img src="../../brand/icon/${name}" style="width:${size}px;height:${size}px;${extra}">`;
const android = (size, corner) => `<span class="android" style="width:${size}px;height:${size}px;border-radius:${corner}"><img src="../../brand/icon/android-background.svg"><img src="../../brand/icon/android-foreground.svg"></span>`;
const part = (title, body, name = '') => `<section class="${name}"><h2>${title}</h2><div>${body}</div></section>`;
const sized = (list) => list.map(([size, body]) => `<figure>${body}<figcaption>${size}</figcaption></figure>`).join('');
const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="../../site/css/tokens.css"><style>
@font-face{font-family:P;src:url(../../site/fonts/public-sans-latin-wght-normal.woff2);font-weight:100 900}
body{margin:0;padding:40px 48px;width:1344px;font:400 13px/1.4 P;color:var(--ink);display:grid;grid-template-columns:repeat(12,1fr);gap:36px 32px}
section{grid-column:span 6}h2{font-size:13px;font-weight:600;color:var(--grey);margin:0 0 16px;padding-top:12px;border-top:1px solid var(--line)}
section>div{display:flex;align-items:flex-end;gap:28px;flex-wrap:wrap}img{display:block}figure{margin:0}figcaption{color:var(--grey);margin-top:8px;font-size:12px}
.wide{grid-column:span 12}.dark>div{background:var(--ink);padding:28px;border-radius:8px;align-items:center}
.android{position:relative;display:block;overflow:hidden}.android img{position:absolute;inset:-25%;width:150%;height:150%}
.tab{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:8px 8px 0 0;background:#fff;box-shadow:0 0 0 1px var(--line);font-size:12px}.tab.night{background:#2b2c2f;color:#e8eaed;box-shadow:none}
</style>
${part('The mark', sized([[200, logo('mark', 200)], [96, logo('mark', 96)], [48, logo('mark', 48)], [32, logo('mark', 32)], [24, logo('mark', 24)], ['16, own drawing', logo('mark-16px', 16)]]))}
${part('With the name', `<div style="display:grid;gap:26px">${logo('lockup', 48)}${logo('lockup', 24)}<div style="display:flex;gap:44px">${logo('lockup-philippines', 44)}${logo('lockup-two-lines', 44)}</div></div>`)}
${part('White on ink', logo('mark-white', 72) + logo('lockup-white', 36) + logo('lockup-philippines-white', 40), 'dark')}
${part('One colour, black', logo('mark-black', 72) + logo('lockup-black', 36) + logo('lockup-two-lines-black', 40))}
${part('App icon', sized([['512, here 160', icon('app-icon-512.png', 160, 'border-radius:36px')], ['Android, round', android(96, '50%')], ['Android, square', android(96, '24px')], [48, android(48, '50%')], ['one colour', `<span class="android" style="width:96px;height:96px;border-radius:50%;background:#d7e3ea"><img src="../../brand/icon/android-monochrome.svg"></span>`]]))}
${part('Levels', ['none', 'calls', 'weak', 'good'].map((name) => sized([24, 16].map((size) => [size, `<img src="../../brand/levels/${name}.svg" width="${size}" height="${size}">`]))).join(''))}
${part('Browser tab', `<span class="tab">${icon('favicon.svg', 16)}Mobile Signal Map Philippines</span><span class="tab night"><img src="../../brand/logo/mark-white.svg" width="16" height="16">Mobile Signal Map Philippines</span>${sized([['32 px PNG', icon('favicon-32.png', 32)], ['32 px PNG, four times', icon('favicon-32.png', 128, 'image-rendering:pixelated')]])}`)}
`;
mkdirSync(path('build/shots'), { recursive: true });
writeFileSync(path('build/shots/sheet.html'), html);
const browser = await open();
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
await page.goto(`file://${path('build/shots/sheet.html')}`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path('build/shots/logo-sheet.png'), fullPage: true });
await browser.close();
